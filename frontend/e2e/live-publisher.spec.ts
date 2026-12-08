import { expect, test, type Page } from '@playwright/test';

async function installDelayedCamera(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('artbid-auth', JSON.stringify({
      state: { accessToken: 'fixture', member: { id: 41, role: 'CONSIGNOR' } }, version: 0,
    }));
    navigator.mediaDevices.getUserMedia = () => new Promise(resolve => {
      document.documentElement.dataset.camera = 'pending';
      window.addEventListener('fixture-camera-ready', () => {
        const track = document.createElement('canvas').captureStream().getVideoTracks()[0];
        Object.defineProperty(window, 'delayedCameraTrack', { value: track });
        resolve(new MediaStream([track]));
      }, { once: true });
    });
  });
}

test('카메라 권한 대기 중 목록으로 나가면 늦게 열린 카메라를 닫고 방송을 시작하지 않는다', async ({ page }) => {
  await installDelayedCamera(page);
  let starts = 0;
  await page.route('/api/live-shows/42/start', route => {
    starts++;
    return route.fulfill({ status: 409 });
  });
  await page.route('/api/live-shows/42', route => route.fulfill({
    json: { id: 42, hostId: 41, title: '테스트 방송', status: 'SCHEDULED', lots: [], currentLotId: null },
  }));
  await page.goto('/live/42/stream');
  await page.getByRole('button', { name: '방송 시작' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-camera', 'pending');
  await page.getByRole('link', { name: '라이브 목록으로' }).click();
  await expect(page).toHaveURL(/\/live$/);
  await page.evaluate(() => window.dispatchEvent(new Event('fixture-camera-ready')));
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'delayedCameraTrack')?.readyState)).toBe('ended');
  expect(starts).toBe(0);
});

test('경매 송출 토큰 발급 실패 시 카메라와 마이크 트랙을 모두 정지한다', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const canvas = document.createElement('canvas');
      const audio = new AudioContext().createMediaStreamDestination();
      const tracks = [...canvas.captureStream().getTracks(), ...audio.stream.getTracks()];
      Object.defineProperty(window, 'fixtureTracks', { value: tracks });
      return new MediaStream(tracks);
    };
  });
  await page.route('/api/auctions/42/stream/start', route => route.fulfill({ json: { status: 'LIVE' } }));
  await page.route('/api/auctions/42/stream/tokens', route => route.fulfill({
    status: 503, json: { message: '테스트 토큰 발급 실패' },
  }));
  await page.goto('/auctions/42/stream');
  await page.getByRole('button', { name: '방송 시작' }).click();
  await expect(page.getByText('테스트 토큰 발급 실패')).toBeVisible({ timeout: 15000 });
  const states = await page.evaluate(() =>
    (Reflect.get(window, 'fixtureTracks') as MediaStreamTrack[]).map(track => track.readyState),
  );
  expect(states).toEqual(['ended', 'ended']);
});

test('경매 송출 권한 요청 중 이탈하면 나중에 열린 영상 트랙도 정지한다', async ({ page }) => {
  await installDelayedCamera(page);
  await page.route('/api/auctions/42/stream/start', route => route.fulfill({ json: { status: 'LIVE' } }));
  await page.goto('/auctions/42/stream');
  await page.getByRole('button', { name: '방송 시작' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-camera', 'pending', { timeout: 15000 });
  await page.getByRole('link', { name: '검색', exact: true }).first().press('Enter');
  await expect(page.getByRole('searchbox', { name: '검색어' })).toBeVisible({ timeout: 15000 });
  await page.evaluate(() => window.dispatchEvent(new Event('fixture-camera-ready')));
  await expect.poll(() => page.evaluate(() => Reflect.get(window, 'delayedCameraTrack')?.readyState)).toBe('ended');
});
