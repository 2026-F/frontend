import { expect, test } from '@playwright/test';

test('검색어를 쿼리에서 읽어 검색창에 표시한다', async ({ page }) => {
  await page.goto('/search?q=%ED%92%8D%EA%B2%BD');
  await expect(page.getByRole('searchbox', { name: '검색어' })).toHaveValue('풍경');
});

test('정적으로 생성한 기획전 상세를 표시한다', async ({ page }) => {
  await page.goto('/promotions/k-rookie-2026');
  await expect(page.locator('article h1')).toBeVisible();
});

test('잘못된 작품과 경매 ID는 찾을 수 없음으로 처리한다', async ({ page }) => {
  for (const path of ['/artworks/not-a-number', '/auctions/not-a-number']) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(404);
  }
});

test('시작 전 라이브 화면에 방송 상태를 표시한다', async ({ page }) => {
  await page.route('/api/live-shows/42', (route) => route.fulfill({
    json: { id: 42, title: '테스트 방송', status: 'SCHEDULED', lots: [], currentLotId: null },
  }));
  await page.goto('/live/42');
  await expect(page.getByText('테스트 방송')).toBeVisible();
  await expect(page.getByText('아직 방송이 시작되지 않았습니다.')).toBeVisible();
});

test('시청 중 방송이 종료되면 연결 실패 안내를 종료 안내로 바꾼다', async ({ page }) => {
  let status = 'LIVE';
  await page.addInitScript(() => {
    class FixtureEvents extends EventTarget {
      private receive = (event: Event) => this.dispatchEvent(new MessageEvent('show-state', {
        data: JSON.stringify((event as CustomEvent).detail),
      }));
      constructor() {
        super();
        window.addEventListener('fixture-state', this.receive);
      }
      close() { window.removeEventListener('fixture-state', this.receive); }
    }
    Object.defineProperty(window, 'EventSource', { value: FixtureEvents });
  });
  await page.route('/api/live-shows/42', route => route.fulfill({
    json: { id: 42, title: '테스트 방송', status, lots: [], currentLotId: null },
  }));
  await page.route('/api/live-shows/42/stream/tokens', route => route.fulfill({ status: 503, json: {} }));
  await page.goto('/live/42');
  await expect(page.getByText('방송에 연결하지 못했습니다.')).toBeVisible();
  status = 'ENDED';
  await page.evaluate(() => window.dispatchEvent(new CustomEvent('fixture-state', {
    detail: { showId: 42, status: 'ENDED', currentLotId: null },
  })));
  await expect(page.getByText('방송이 끝났습니다.')).toBeVisible();
});
