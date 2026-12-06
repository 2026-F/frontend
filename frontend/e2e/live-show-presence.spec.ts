import { expect, test, type Page } from '@playwright/test';
import type { LiveShowDetail, LiveShowState } from '../src/types';

const show: LiveShowDetail = {
  id: 181,
  hostId: 7,
  hostNickname: '진행자',
  title: '라이브 편성',
  description: null,
  status: 'LIVE',
  hostReconnecting: false,
  scheduledAt: null,
  startedAt: '2026-12-04T10:00:00',
  endedAt: null,
  currentLotId: null,
  lots: [],
};

const reconnectMessage = '진행자가 다시 연결 중이에요.';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    class ShowEventSource extends EventTarget {
      constructor() {
        super();
        window.addEventListener('test-show-state', this.emit);
      }

      private emit = (event: Event) => {
        this.dispatchEvent(new MessageEvent('show-state', { data: JSON.stringify((event as CustomEvent).detail) }));
      };

      close() {
        window.removeEventListener('test-show-state', this.emit);
      }
    }

    window.EventSource = ShowEventSource as unknown as typeof EventSource;
  });
  await page.route(`/api/live-shows/${show.id}/stream/tokens`, (route) => route.fulfill({ status: 503, json: {} }));
  await page.route(`/api/live-shows/${show.id}/chat/messages*`, (route) => route.fulfill({ json: [] }));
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

test('진행자 이탈, 복귀, 시간 초과 종료를 시청 화면에 반영한다', async ({ page }) => {
  let detail = show;
  await page.route(`/api/live-shows/${show.id}`, (route) => route.fulfill({ json: detail }));

  await page.goto(`/live/${show.id}`);
  await expect(page.getByText('방송에 연결하지 못했습니다.')).toBeVisible();

  detail = { ...detail, hostReconnecting: true };
  await sendShowState(page, detail);
  await expect(page.getByRole('status').filter({ hasText: reconnectMessage })).toBeVisible();

  detail = { ...detail, hostReconnecting: false };
  await sendShowState(page, detail);
  await expect(page.getByText(reconnectMessage)).toHaveCount(0);
  await expect(page.getByText('방송에 연결하지 못했습니다.')).toBeVisible();

  detail = { ...detail, status: 'ENDED' };
  await sendShowState(page, detail);
  await expect(page.getByText('방송이 끝났습니다.')).toBeVisible();
});

test('재연결 대기 중에 들어온 시청자는 최초 조회에서 안내를 본다', async ({ page }) => {
  await page.route(`/api/live-shows/${show.id}`, (route) =>
    route.fulfill({ json: { ...show, hostReconnecting: true } }),
  );

  await page.goto(`/live/${show.id}`);
  await expect(page.getByRole('status').filter({ hasText: reconnectMessage })).toBeVisible();
});
