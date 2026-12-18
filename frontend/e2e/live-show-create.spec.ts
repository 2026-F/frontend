import { expect, test, type Page } from '@playwright/test';
import type { AuctionStatus, AuctionSummary, LiveShowCreateRequest, LiveShowDetail, Member, MyArtworkSummary } from '../src/types';

const accessToken = 'e2e-consignor-token';
const member: Member = { id: 7, email: 'consignor@example.test', name: '위탁자', nickname: '위탁자', role: 'CONSIGNOR' };

function artwork(id: number, auctionId: number | null): MyArtworkSummary {
  return {
    id,
    title: `작품 ${id}`,
    artistId: 1,
    artistName: '김작가',
    imageUrl: null,
    startPrice: 100_000,
    status: 'PREVIEW',
    auctionId,
  };
}

function auction(id: number, status: AuctionStatus): AuctionSummary {
  return {
    id,
    currentPrice: 100_000,
    startPrice: 100_000,
    minBidUnit: 10_000,
    previewStart: '2026-12-18T09:00:00',
    previewEnd: '2026-12-19T09:00:00',
    auctionEndAt: '2026-12-20T09:00:00',
    status,
    title: `경매 작품 ${id}`,
    imageUrl: null,
  };
}

const emptyGuide = '고를 수 있는 경매가 없습니다.';

// Next 라우트 안내 요소도 role=alert라 조회 실패 안내만 골라 본다.
const lookupAlert = (page: Page) => page.getByRole('alert').filter({ hasText: '불러오지 못' });

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ({ accessToken, member }) => {
      localStorage.setItem('accessToken', accessToken);
      localStorage.setItem('artbid-auth', JSON.stringify({ state: { accessToken, member }, version: 0 }));
    },
    { accessToken, member },
  );
  await page.route(/\/api\/live-shows\?/, (route) => route.fulfill({ json: [] }));
});

/** 경매 상세 응답. failing에 든 경매는 500으로 실패시킨다. */
async function mockAuctions(page: Page, artworks: MyArtworkSummary[], auctions: AuctionSummary[], failing: Set<number>) {
  await page.route(/\/api\/artworks\/mine/, (route) =>
    route.fulfill({ json: { content: artworks, totalElements: artworks.length, totalPages: 1, number: 0, size: 100 } }),
  );
  await page.route(/\/api\/auctions\/\d+$/, (route) => {
    const id = Number(new URL(route.request().url()).pathname.split('/').pop());
    const found = auctions.find((item) => item.id === id);
    if (failing.has(id) || !found) return route.fulfill({ status: 500, json: {} });
    return route.fulfill({ json: found });
  });
}

test('예정, 프리뷰 경매만 경매 상태와 함께 보여준다', async ({ page }) => {
  await mockAuctions(
    page,
    [artwork(1, 11), artwork(2, 12), artwork(3, 13), artwork(4, null)],
    [auction(11, 'PREVIEW'), auction(12, 'ONGOING'), auction(13, 'SCHEDULED')],
    new Set(),
  );

  await page.goto('/live/new');
  await expect(page.getByRole('button', { name: /경매 작품 11/ })).toContainText('경매 프리뷰');
  await expect(page.getByRole('button', { name: /경매 작품 13/ })).toContainText('경매 예정');
  await expect(page.getByRole('button', { name: /경매 작품 12/ })).toHaveCount(0);
  await expect(lookupAlert(page)).toHaveCount(0);
});

test('경매가 없거나 진행 중뿐이면 경매 생성과 편성 가능 상태를 안내한다', async ({ page }) => {
  await mockAuctions(page, [artwork(2, 12), artwork(4, null)], [auction(12, 'ONGOING')], new Set());

  await page.goto('/live/new');
  await expect(page.getByText(emptyGuide)).toBeVisible();
  await expect(page.getByText(/관리자가 경매 생성을 해야/)).toBeVisible();
  await expect(page.getByText(/경매 상태가 예정 또는 프리뷰일 때만/)).toBeVisible();
  await expect(lookupAlert(page)).toHaveCount(0);
});

test('일부 경매 조회가 실패해도 나머지는 고를 수 있고 실패를 알린다', async ({ page }) => {
  await mockAuctions(
    page,
    [artwork(1, 11), artwork(3, 13)],
    [auction(11, 'PREVIEW'), auction(13, 'SCHEDULED')],
    new Set([13]),
  );

  await page.goto('/live/new');
  await expect(lookupAlert(page)).toContainText('경매 1건의 정보를 불러오지 못해 목록에서 뺐습니다.');
  const candidate = page.getByRole('button', { name: /경매 작품 11/ });
  await candidate.click();
  await expect(candidate).toHaveAttribute('aria-pressed', 'true');
});

test('모든 경매 조회가 실패하면 빈 목록과 구분해 알리고 다시 불러올 수 있다', async ({ page }) => {
  const failing = new Set([11, 13]);
  await mockAuctions(page, [artwork(1, 11), artwork(3, 13)], [auction(11, 'PREVIEW'), auction(13, 'SCHEDULED')], failing);

  await page.goto('/live/new');
  await expect(lookupAlert(page)).toContainText('경매 2건의 정보를 불러오지 못했습니다.');
  await expect(page.getByText(emptyGuide)).toHaveCount(0);

  failing.clear();
  await page.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(page.getByRole('button', { name: /경매 작품 11/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /경매 작품 13/ })).toBeVisible();
  await expect(lookupAlert(page)).toHaveCount(0);
});

test('재조회 중 제출을 막고 편성 가능한 선택의 순서와 진행 시간만 유지한다', async ({ page }) => {
  const failing = new Set([14]);
  const auctions = [auction(11, 'PREVIEW'), auction(12, 'PREVIEW'), auction(13, 'SCHEDULED'), auction(14, 'SCHEDULED')];
  await mockAuctions(page, auctions.map((item) => artwork(item.id, item.id)), auctions, failing);
  const submitted: LiveShowCreateRequest[] = [];
  await page.route('/api/live-shows', (route) => {
    submitted.push(route.request().postDataJSON());
    return route.fulfill({ status: 409, json: {} });
  });

  await page.goto('/live/new');
  await page.getByPlaceholder('예: 2026 K-루키 컬렉션').fill('재조회 검증');
  await page.getByRole('button', { name: /경매 작품 13/ }).click();
  await page.getByRole('button', { name: /경매 작품 11/ }).click();
  await page.getByRole('button', { name: /경매 작품 12/ }).click();
  await page.getByRole('textbox', { name: '1번 작품 진행 시간(분)' }).fill('25');
  await page.getByRole('textbox', { name: '3번 작품 진행 시간(분)' }).fill('15');

  failing.clear();
  let releaseLookup!: () => void;
  const pendingLookup = new Promise<void>((resolve) => {
    releaseLookup = resolve;
  });
  await page.route('**/api/auctions/11', async (route) => {
    await pendingLookup;
    return route.fulfill({ json: auction(11, 'ONGOING') });
  });
  await page.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(page.getByText('불러오는 중...')).toBeVisible();
  await expect(page.getByRole('button', { name: /라이브 만들기/ })).toBeDisabled();
  await page.locator('form').evaluate((form) =>
    form.dispatchEvent(new SubmitEvent('submit', { bubbles: true, cancelable: true })),
  );
  releaseLookup();

  await expect(page.getByRole('button', { name: /경매 작품 14/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /경매 작품 11/ })).toHaveCount(0);
  const order = page.getByRole('region', { name: '진행 순서와 시간' });
  await expect(order.getByRole('listitem')).toHaveCount(2);
  await expect(order.getByRole('listitem').nth(0)).toContainText('경매 작품 13');
  await expect(order.getByRole('listitem').nth(1)).toContainText('경매 작품 12');
  await expect(page.getByRole('textbox', { name: '1번 작품 진행 시간(분)' })).toHaveValue('25');
  await expect(page.getByRole('textbox', { name: '2번 작품 진행 시간(분)' })).toHaveValue('15');

  await page.getByRole('button', { name: '라이브 만들기 (작품 2점)' }).click();
  await expect.poll(() => submitted.map((request) => request.lots)).toEqual([
    [
      { auctionId: 13, durationMinutes: 25 },
      { auctionId: 12, durationMinutes: 15 },
    ],
  ]);
});

test('재조회에서 이미 편성됐거나 조회에 실패한 경매는 선택에서 제거한다', async ({ page }) => {
  const failing = new Set([13]);
  await mockAuctions(
    page,
    [artwork(1, 11), artwork(2, 12), artwork(3, 13)],
    [auction(11, 'PREVIEW'), auction(12, 'SCHEDULED'), auction(13, 'PREVIEW')],
    failing,
  );
  await page.goto('/live/new');
  await page.getByRole('button', { name: /경매 작품 11/ }).click();
  await page.getByRole('button', { name: /경매 작품 12/ }).click();

  failing.delete(13);
  failing.add(12);
  const show: LiveShowDetail = {
    id: 17,
    hostId: member.id,
    hostNickname: member.nickname ?? null,
    title: '예정 라이브',
    description: null,
    status: 'SCHEDULED',
    scheduledAt: null,
    startedAt: null,
    endedAt: null,
    currentLotId: null,
    lots: [
      {
        lotId: 1,
        lotNo: 1,
        status: 'WAITING',
        durationMinutes: 10,
        openedAt: null,
        auctionId: 11,
        auctionStatus: 'PREVIEW',
        currentPrice: null,
        minBidUnit: null,
        auctionEndAt: null,
        artworkId: 1,
        artworkTitle: '작품 1',
        artworkImageUrl: null,
        artistName: null,
        productionYear: null,
      },
    ],
  };
  await page.route(/\/api\/live-shows\?/, (route) =>
    route.fulfill({
      json: new URL(route.request().url()).searchParams.get('status') === 'SCHEDULED'
        ? [{ ...show, lotCount: 1, currentLot: null }]
        : [],
    }),
  );
  await page.route('/api/live-shows/17', (route) => route.fulfill({ json: show }));
  await page.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(page.getByRole('button', { name: /경매 작품 13/ })).toBeVisible();
  const taken = page.getByRole('button', { name: /경매 작품 11/ });
  await expect(taken).toBeDisabled();
  await expect(taken).toHaveAttribute('aria-pressed', 'false');
  await expect(page.getByRole('button', { name: /경매 작품 12/ })).toHaveCount(0);
  await expect(page.getByRole('region', { name: '진행 순서와 시간' })).toHaveCount(0);
});

test('작품 목록 재조회가 실패해도 선택을 보존하고 다시 조회할 수 있다', async ({ page }) => {
  const failing = new Set([12]);
  const artworks = [artwork(1, 11), artwork(2, 12)];
  await mockAuctions(page, artworks, [auction(11, 'PREVIEW'), auction(12, 'SCHEDULED')], failing);
  await page.goto('/live/new');
  await page.getByRole('button', { name: /경매 작품 11/ }).click();
  await page.getByRole('textbox', { name: '1번 작품 진행 시간(분)' }).fill('20');

  let failList = true;
  await page.route(/\/api\/artworks\/mine/, (route) =>
    failList
      ? route.fulfill({ status: 500, json: {} })
      : route.fulfill({ json: { content: artworks, totalElements: 2, totalPages: 1, number: 0, size: 100 } }),
  );
  await page.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(lookupAlert(page)).toContainText('내 경매를 불러오지 못했습니다.');
  await expect(page.getByRole('button', { name: /라이브 만들기/ })).toBeDisabled();

  failList = false;
  failing.clear();
  await page.getByRole('button', { name: '다시 불러오기' }).click();
  await expect(page.getByRole('button', { name: /경매 작품 11/ })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('textbox', { name: '1번 작품 진행 시간(분)' })).toHaveValue('20');
  await expect(page.getByRole('button', { name: '라이브 만들기 (작품 1점)' })).toBeEnabled();
});
