import { expect, test, type Page } from '@playwright/test';
import type { LiveShowDetail, Livestream, Member } from '../src/types';

const host: Member = { id: 7, email: 'host@example.test', name: '진행자', nickname: '진행자', role: 'CONSIGNOR' };
const scheduled: LiveShowDetail = {
  id: 78, hostId: host.id, hostNickname: host.nickname ?? null, title: '작품 라이브', description: null,
  status: 'SCHEDULED', scheduledAt: null, startedAt: null, endedAt: null, currentLotId: null, lots: [],
};
const stream: Livestream = { id: 1, auctionId: 78, sessionId: 'old-session', status: 'LIVE', startedAt: '2026-12-22T10:00:00', endedAt: null };

async function mockCamera(page: Page, deny = false) {
  await page.addInitScript(({ account, deny }) => {
    const accessToken = 'e2e-host-token';
    localStorage.setItem('accessToken', accessToken);
    localStorage.setItem('artbid-auth', JSON.stringify({ state: { accessToken, member: account }, version: 0 }));
    const testWindow = window as unknown as { tracks: MediaStreamTrack[] };
    testWindow.tracks = [];
    navigator.mediaDevices.getUserMedia = async () => {
      if (deny) throw new DOMException('Denied', 'NotAllowedError');
      const video = document.createElement('canvas').captureStream();
      const audio = new AudioContext().createMediaStreamDestination().stream;
      testWindow.tracks = [...video.getTracks(), ...audio.getTracks()];
      return new MediaStream(testWindow.tracks);
    };
  }, { account: host, deny });
}

function trackStates(page: Page) {
  return page.evaluate(() => (window as unknown as { tracks: MediaStreamTrack[] }).tracks.map((track) => track.readyState));
}

test.use({ viewport: { width: 390, height: 844 } });

for (const mode of ['live', 'auctions'] as const) {
  const showMode = mode === 'live';
  const base = showMode ? '/api/live-shows/78' : '/api/auctions/78/stream';

  test(`${mode}: 권한 거절 시 서버 방송을 시작하지 않는다`, async ({ page }, testInfo) => {
    await mockCamera(page, true);
    let starts = 0;
    await page.route(base, (route) => route.fulfill({ json: scheduled }));
    await page.route(`${base}/start`, (route) => { starts++; return route.fulfill({ status: 500 }); });
    await page.goto(`/${mode}/78/stream`);
    await page.getByRole('button', { name: '방송 시작' }).click();
    await expect(page.getByText('카메라와 마이크 권한을 허용해 주세요.')).toBeVisible();
    expect(starts).toBe(0);
    if (showMode) await page.screenshot({ path: testInfo.outputPath('카메라-권한-거절.png') });
  });

  test(`${mode}: 토큰 발급 실패 후 방송을 종료하고 미디어를 해제한다`, async ({ page }, testInfo) => {
    await mockCamera(page);
    let detail = scheduled;
    let ends = 0;
    await page.route(base, (route) => route.fulfill({ json: showMode ? detail : stream }));
    await page.route(`${base}/start`, (route) => {
      detail = { ...scheduled, status: 'LIVE' };
      return route.fulfill({ json: showMode ? detail : stream });
    });
    await page.route(showMode ? `${base}/stream/tokens` : `${base}/tokens`, (route) => route.fulfill({ status: 503, json: {} }));
    await page.route(showMode ? `${base}/end` : `${base}/end-attempt?**`, (route) => {
      if (!showMode) expect(new URL(route.request().url()).searchParams.get('sessionId')).toBe(stream.sessionId);
      ends++;
      detail = { ...detail, status: 'ENDED' };
      return showMode ? route.fulfill({ json: detail }) : route.fulfill({ status: 204 });
    });
    await page.route(/\/api\/.+\/chat\/messages/, (route) => route.fulfill({ json: [] }));
    await page.goto(`/${mode}/78/stream`);
    await page.getByRole('button', { name: '방송 시작' }).click();
    await expect(page.getByText(/송출 참여 토큰을 발급받지 못했습니다. 방송을 종료했습니다./)).toBeVisible();
    await expect.poll(() => trackStates(page)).toEqual(['ended', 'ended']);
    expect(ends).toBe(1);
    if (showMode) await expect(page.getByRole('link', { name: '새 라이브 만들기' })).toBeVisible();
    else await expect(page.getByRole('button', { name: '방송 시작' })).toBeEnabled();
    await page.screenshot({ path: testInfo.outputPath(`${mode}-송출-실패-정리.png`) });
  });
}

test('기존 방송 재연결이 실패해도 방송을 종료하지 않는다', async ({ page }) => {
  await mockCamera(page);
  let ends = 0;
  await page.route('/api/live-shows/78', (route) => route.fulfill({ json: { ...scheduled, status: 'LIVE' } }));
  await page.route('/api/live-shows/78/stream/tokens', (route) => route.fulfill({ status: 503, json: {} }));
  await page.route('/api/live-shows/78/end', (route) => { ends++; return route.fulfill({ status: 500 }); });
  await page.route('/api/live-shows/78/chat/messages*', (route) => route.fulfill({ json: [] }));
  await page.goto('/live/78/stream');
  await page.getByRole('button', { name: '송출 다시 연결' }).click();
  await expect(page.getByText('송출 참여 토큰을 발급받지 못했습니다.')).toBeVisible();
  await expect.poll(() => trackStates(page)).toEqual(['ended', 'ended']);
  expect(ends).toBe(0);
  await expect(page.getByRole('button', { name: '송출 다시 연결' })).toBeEnabled();
});

test('IVS 스테이지 연결 실패 시 종료를 재시도할 수 있다', async ({ page }, testInfo) => {
  await mockCamera(page);
  let detail = scheduled;
  let ends = 0;
  await page.route('/api/live-shows/78', (route) => route.fulfill({ json: detail }));
  await page.route('/api/live-shows/78/start', (route) => {
    detail = { ...scheduled, status: 'LIVE' };
    return route.fulfill({ json: detail });
  });
  // 형식이 잘못된 토큰으로 실제 SDK 초기화 실패 경로를 실행한다.
  await page.route('/api/live-shows/78/stream/tokens', (route) =>
    route.fulfill({ json: { token: 'invalid-token', role: 'PUBLISH', expiresAt: '' } }),
  );
  await page.route('/api/live-shows/78/end', (route) => {
    ends++;
    if (ends === 1) return route.fulfill({ status: 503, json: {} });
    detail = { ...detail, status: 'ENDED' };
    return route.fulfill({ json: detail });
  });
  await page.route('/api/live-shows/78/chat/messages*', (route) => route.fulfill({ json: [] }));
  await page.goto('/live/78/stream');
  await page.getByRole('button', { name: '방송 시작' }).click();
  await expect(page.getByText(/IVS 송출 연결에 실패했습니다. 방송 종료를 확인하지 못했습니다./)).toBeVisible();
  await expect.poll(() => trackStates(page)).toEqual(['ended', 'ended']);
  await expect(page.getByRole('button', { name: '송출 다시 연결' })).toHaveCount(0);
  await page.screenshot({ path: testInfo.outputPath('종료-실패-재시도.png') });
  await page.getByRole('button', { name: '방송 종료 다시 시도' }).click();
  await page.getByRole('alertdialog').getByRole('button', { name: '종료', exact: true }).click();
  await expect(page.getByText('방송을 종료했습니다.', { exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: '새 라이브 만들기' })).toBeVisible();
  expect(ends).toBe(2);
});

test('방송 시작 응답을 기다리는 동안 다른 화면으로 이동하면 늦게 생성된 방송을 종료한다', async ({ page }) => {
  await mockCamera(page);
  let ends = 0;
  let requested = false;
  let completeStart: () => void = () => {};
  const responseReady = new Promise<void>((resolve) => { completeStart = resolve; });
  await page.route('/api/live-shows/78', (route) => route.fulfill({ json: scheduled }));
  await page.route('/api/live-shows/78/start', async (route) => {
    requested = true;
    await responseReady;
    await route.fulfill({ json: { ...scheduled, status: 'LIVE' } });
  });
  await page.route('/api/live-shows/78/end', (route) => {
    ends++;
    return route.fulfill({ json: { ...scheduled, status: 'ENDED' } });
  });
  await page.goto('/live/78/stream');
  await page.getByRole('button', { name: '방송 시작' }).click();
  await expect.poll(() => requested).toBe(true);
  await page.getByRole('link', { name: '라이브 목록으로' }).click();
  await page.waitForURL('**/live');
  completeStart();
  await expect.poll(() => ends).toBe(1);
  await expect.poll(() => trackStates(page)).toEqual(['ended', 'ended']);
});

test('종료 응답이 유실되어도 상세 조회에서 종료를 확인하면 새 라이브를 안내한다', async ({ page }) => {
  await mockCamera(page);
  let detail = scheduled;
  await page.route('/api/live-shows/78', (route) => route.fulfill({ json: detail }));
  await page.route('/api/live-shows/78/start', (route) => {
    detail = { ...scheduled, status: 'LIVE' };
    return route.fulfill({ json: detail });
  });
  await page.route('/api/live-shows/78/stream/tokens', (route) => route.fulfill({ status: 503, json: {} }));
  await page.route('/api/live-shows/78/end', (route) => {
    detail = { ...detail, status: 'ENDED' };
    return route.fulfill({ status: 503, json: {} });
  });
  await page.goto('/live/78/stream');
  await page.getByRole('button', { name: '방송 시작' }).click();
  await expect(page.getByText(/송출 참여 토큰을 발급받지 못했습니다. 방송을 종료했습니다./)).toBeVisible();
  await expect(page.getByRole('link', { name: '새 라이브 만들기' })).toBeVisible();
  await expect.poll(() => trackStates(page)).toEqual(['ended', 'ended']);
});


test('이전 경매 송출 실패 정리가 새로운 방송을 종료하지 않는다', async ({ page }) => {
  await mockCamera(page);
  let current = stream;
  let unguardedEnds = 0;
  await page.route('/api/auctions/78/stream', (route) => route.fulfill({ json: current }));
  await page.route('/api/auctions/78/stream/start', (route) => route.fulfill({ json: current }));
  await page.route('/api/auctions/78/stream/tokens', (route) => {
    current = { ...stream, sessionId: 'new-session', startedAt: '2026-12-22T10:01:00' };
    return route.fulfill({ status: 503, json: {} });
  });
  await page.route('/api/auctions/78/stream/end', (route) => { unguardedEnds++; return route.fulfill({ status: 204 }); });
  await page.route('/api/auctions/78/stream/end-attempt?**', (route) => {
    expect(new URL(route.request().url()).searchParams.get('sessionId')).toBe('old-session');
    return route.fulfill({ status: 409, json: { code: 'STREAM_ATTEMPT_MISMATCH' } });
  });
  await page.route(/\/api\/.+\/chat\/messages/, (route) => route.fulfill({ json: [] }));
  await page.goto('/auctions/78/stream');
  await page.getByRole('button', { name: '방송 시작' }).click();
  await expect(page.getByText(/방송이 변경되었습니다/)).toBeVisible();
  await expect.poll(() => trackStates(page)).toEqual(['ended', 'ended']);
  expect(unguardedEnds).toBe(0);
  expect(current.status).toBe('LIVE');
});
