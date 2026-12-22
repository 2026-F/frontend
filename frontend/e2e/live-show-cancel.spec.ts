import { expect, test, type Page } from '@playwright/test';
import type { LiveShowDetail, LiveShowState, Member } from '../src/types';

const host: Member = { id: 7, email: 'host@example.test', name: '진행자', nickname: '진행자', role: 'CONSIGNOR' };
const show: LiveShowDetail = {
  id: 193, hostId: host.id, hostNickname: host.nickname ?? null, title: '주말 작품 라이브',
  description: null, status: 'SCHEDULED', scheduledAt: '2026-12-24T13:00:00',
  startedAt: null, endedAt: null, canceledAt: null, currentLotId: null,
  lots: [{
    lotId: 1, lotNo: 1, status: 'WAITING', durationMinutes: 10, openedAt: null,
    auctionId: 99, auctionStatus: 'PREVIEW', currentPrice: 100000, minBidUnit: 10000,
    auctionEndAt: null, artworkId: 1, artworkTitle: '편성 작품', artworkImageUrl: null,
    artistName: '작가', productionYear: null,
  }],
};
const canceled: LiveShowDetail = {
  ...show, status: 'ENDED', canceledAt: '2026-12-22T09:00:00',
  endedAt: '2026-12-22T09:00:00', lots: [],
};

async function signIn(page: Page, member = host) {
  await page.addInitScript((account) => {
    const accessToken = 'e2e-host-token';
    localStorage.setItem('accessToken', accessToken);
    localStorage.setItem('artbid-auth', JSON.stringify({ state: { accessToken, member: account }, version: 0 }));
  }, member);
}

test.use({ viewport: { width: 390, height: 844 } });

test('진행자가 확인 후 예약을 취소하고 새로고침해도 취소 상태를 본다', async ({ page }, testInfo) => {
  test.setTimeout(60_000);
  await signIn(page);
  let detail = show;
  let posts = 0;
  await page.route('/api/live-shows/193', (route) => route.fulfill({ json: detail }));
  await page.route('/api/live-shows/193/cancel', (route) => {
    expect(route.request().method()).toBe('POST');
    posts += 1;
    detail = canceled;
    return route.fulfill({ json: detail });
  });
  await page.goto('/live/193/stream');
  await expect(page.getByRole('button', { name: '방송 시작' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('예약-취소-버튼.png') });
  await page.getByRole('button', { name: '라이브 취소' }).click();
  const dialog = page.getByRole('alertdialog');
  await expect(dialog).toContainText('다른 라이브에 다시 넣을 수');
  await page.screenshot({ path: testInfo.outputPath('예약-취소-확인.png') });
  await dialog.getByRole('button', { name: '예약 유지' }).click();
  expect(posts).toBe(0);
  await page.getByRole('button', { name: '라이브 취소' }).click();
  await dialog.getByRole('button', { name: '라이브 취소' }).click();
  await expect(page.getByText('라이브 예약이 취소됐어요')).toBeVisible();
  await expect(page.getByRole('link', { name: '새 라이브 만들기' })).toHaveAttribute('href', '/live/new');
  expect(posts).toBe(1);
  await page.screenshot({ path: testInfo.outputPath('예약-취소-완료.png') });
  await page.reload();
  await expect(page.getByText('라이브 예약이 취소됐어요')).toBeVisible();

  await page.route('/api/live-shows?**', (route) => route.fulfill({ json: [] }));
  await page.route('/api/artworks/mine?**', (route) => route.fulfill({ json: {
    page: 0, size: 100, totalPages: 1, totalElements: 1,
    content: [{ id: 1, title: '편성 작품', artistName: '작가', auctionId: 99, status: 'PREVIEW', imageUrl: null }],
  } }));
  await page.route('/api/auctions/99', (route) => route.fulfill({ json: {
    id: 99, status: 'PREVIEW', title: '편성 작품', startPrice: 100000, imageUrl: null,
  } }));
  await page.getByRole('link', { name: '새 라이브 만들기' }).click();
  const candidate = page.getByRole('button', { name: /편성 작품/ });
  await expect(candidate).toBeEnabled();
  await candidate.click();
  await expect(candidate).toHaveAttribute('aria-pressed', 'true');
  await page.screenshot({ path: testInfo.outputPath('취소-작품-재편성.png') });
});

test('타인은 취소 버튼을 사용할 수 없다', async ({ page }) => {
  await signIn(page, { ...host, id: 8 });
  await page.route('/api/live-shows/193', (route) => route.fulfill({ json: show }));
  await page.goto('/live/193/stream');
  await expect(page.getByText('이 라이브의 진행자만 송출할 수 있습니다.')).toBeVisible();
  await expect(page.getByRole('button', { name: '라이브 취소' })).toHaveCount(0);
});

test('취소 요청 실패 시 재시도를 안내한다', async ({ page }) => {
  await signIn(page);
  await page.route('/api/live-shows/193', (route) => route.fulfill({ json: show }));
  await page.route('/api/live-shows/193/cancel', (route) => route.fulfill({ status: 409, json: { message: '상태가 변경되었습니다.' } }));
  await page.goto('/live/193/stream');
  await page.getByRole('button', { name: '라이브 취소' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '라이브 취소' }).click();
  await expect(page.getByText('상태가 변경되었습니다.')).toBeVisible();
  await expect(page.getByRole('button', { name: '라이브 취소' })).toBeEnabled();
});

test('시청자는 상세 재조회가 실패해도 취소 SSE를 즉시 반영한다', async ({ page }, testInfo) => {
  await page.addInitScript(() => {
    class ShowEventSource extends EventTarget {
      constructor() { super(); window.addEventListener('test-show-state', this.emit); }
      private emit = (event: Event) => this.dispatchEvent(new MessageEvent('show-state', { data: JSON.stringify((event as CustomEvent).detail) }));
      close() { window.removeEventListener('test-show-state', this.emit); }
    }
    window.EventSource = ShowEventSource as unknown as typeof EventSource;
  });
  let failed = false;
  await page.route('/api/live-shows/193', (route) => failed ? route.fulfill({ status: 503, json: {} }) : route.fulfill({ json: show }));
  await page.goto('/live/193');
  await expect(page.getByText('아직 방송이 시작되지 않았습니다.')).toBeVisible();
  failed = true;
  const state: LiveShowState = { showId: show.id, status: 'ENDED', canceled: true, currentLotId: null, currentLot: null };
  await page.evaluate((detail) => window.dispatchEvent(new CustomEvent('test-show-state', { detail })), state);
  await expect(page.getByText('라이브 예약이 취소됐어요')).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('시청자-취소-안내.png') });
  failed = false;
  await page.route('/api/live-shows/193', (route) => route.fulfill({ json: canceled }));
  await page.reload();
  await expect(page.getByText('라이브 예약이 취소됐어요')).toBeVisible();
});
