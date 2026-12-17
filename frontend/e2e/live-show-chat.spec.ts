import { expect, test, type Page } from '@playwright/test';
import type { LiveShowDetail, LiveShowState } from '../src/types';

const show: LiveShowDetail = {
  id: 144,
  hostId: 7,
  hostNickname: '진행자',
  title: '시작 전 라이브',
  description: null,
  status: 'SCHEDULED',
  hostReconnecting: false,
  scheduledAt: null,
  startedAt: null,
  endedAt: null,
  currentLotId: null,
  lots: [],
};

const chatEntry = '로그인하고 채팅에 참여하기';

test.beforeEach(async ({ page }) => {
  // 상태 SSE와 채팅 SSE는 같은 주소라 열린 연결 수로 채팅 구독 여부를 확인한다.
  await page.addInitScript(() => {
    const counter = window as unknown as { openSources: number };
    counter.openSources = 0;

    class ShowEventSource extends EventTarget {
      private closed = false;

      constructor() {
        super();
        counter.openSources += 1;
        window.addEventListener('test-show-state', this.emit);
      }

      private emit = (event: Event) => {
        this.dispatchEvent(new MessageEvent('show-state', { data: JSON.stringify((event as CustomEvent).detail) }));
      };

      close() {
        if (this.closed) return;
        this.closed = true;
        counter.openSources -= 1;
        window.removeEventListener('test-show-state', this.emit);
      }
    }

    window.EventSource = ShowEventSource as unknown as typeof EventSource;
  });
  await page.route(`/api/live-shows/${show.id}/stream/tokens`, (route) => route.fulfill({ status: 503, json: {} }));
});

async function sendShowState(page: Page, detail: LiveShowDetail) {
  const event: LiveShowState = {
    showId: detail.id,
    status: detail.status,
    hostReconnecting: detail.hostReconnecting,
    currentLotId: detail.currentLotId,
    currentLot: null,
  };
  await page.evaluate((state) => window.dispatchEvent(new CustomEvent('test-show-state', { detail: state })), event);
}

function openSources(page: Page) {
  return page.evaluate(() => (window as unknown as { openSources: number }).openSources);
}

test('시작 전에는 채팅을 열지 않고, 방송이 시작되면 열고, 끝나면 닫는다', async ({ page }) => {
  let detail = show;
  const chatRequests: string[] = [];
  await page.route(`/api/live-shows/${show.id}`, (route) => route.fulfill({ json: detail }));
  await page.route(`/api/live-shows/${show.id}/chat/messages*`, (route) => {
    chatRequests.push(route.request().method());
    return route.fulfill({ json: [] });
  });

  await page.goto(`/live/${show.id}`);
  await expect(page.getByText('아직 방송이 시작되지 않았습니다.')).toBeVisible();
  await expect.poll(() => openSources(page)).toBe(1);
  await expect(page.getByText(chatEntry)).toHaveCount(0);
  expect(chatRequests).toEqual([]);

  detail = { ...detail, status: 'LIVE', startedAt: '2026-12-18T10:00:00' };
  await sendShowState(page, detail);
  await expect(page.getByText(chatEntry)).toBeVisible();
  await expect.poll(() => openSources(page)).toBe(2);
  await expect.poll(() => chatRequests).toContain('GET');

  detail = { ...detail, status: 'ENDED', endedAt: '2026-12-18T11:00:00' };
  await sendShowState(page, detail);
  await expect(page.getByText('방송이 종료됐어요')).toBeVisible();
  await expect(page.getByText(chatEntry)).toHaveCount(0);
  await expect.poll(() => openSources(page)).toBe(0);
  expect(chatRequests).not.toContain('POST');
});

test('시작 전 라이브를 새로고침해도 채팅 요청이 생기지 않는다', async ({ page }) => {
  const chatRequests: string[] = [];
  await page.route(`/api/live-shows/${show.id}`, (route) => route.fulfill({ json: show }));
  await page.route(`/api/live-shows/${show.id}/chat/messages*`, (route) => {
    chatRequests.push(route.request().method());
    return route.fulfill({ json: [] });
  });

  await page.goto(`/live/${show.id}`);
  await expect(page.getByText('아직 방송이 시작되지 않았습니다.')).toBeVisible();
  await page.reload();
  await expect(page.getByText('아직 방송이 시작되지 않았습니다.')).toBeVisible();
  await expect.poll(() => openSources(page)).toBe(1);
  await expect(page.getByText(chatEntry)).toHaveCount(0);
  expect(chatRequests).toEqual([]);
});
