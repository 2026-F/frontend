import { expect, test, type Page } from '@playwright/test';
import type { ArtworkDetail, Member, MyArtworkSummary } from '../src/types';

const seller: Member = { id: 7, email: 'seller@example.test', name: '테스트 판매자', role: 'CONSIGNOR' };
const picture = '/artworks/mock/paint-geometric.jpg';
const summary: MyArtworkSummary = {
  id: 129, title: '선과 면의 조화', artistId: 1, artistName: '검증 작가', imageUrl: picture,
  startPrice: 100000, status: 'PENDING_REVIEW', auctionId: null,
};
const detail: ArtworkDetail = {
  ...summary, consignorId: seller.id, artist: { id: 1, name: '검증 작가', profileImageUrl: null },
  description: null, category: 'PAINTING', medium: null, widthCm: null, heightCm: null, depthCm: null,
  productionYear: null, estimatedPrice: null, certificateUrl: null,
  media: [{ id: 1, mediaType: 'PHOTO', url: picture, sourceUrl: null, sortOrder: 0 }],
  createdAt: '2026-12-22T09:00:00', updatedAt: '2026-12-22T09:00:00',
};
const objectKey = 'artworks/129/media/test-photo';
const file = { name: 'photo.png', mimeType: 'image/png', buffer: Buffer.from('test media') };

test.use({ viewport: { width: 390, height: 844 } });

async function signIn(page: Page, account = seller) {
  await page.addInitScript((member) => {
    if (localStorage.getItem('accessToken')) return;
    const accessToken = `e2e-seller-${member.id}`;
    localStorage.setItem('accessToken', accessToken);
    localStorage.setItem('artbid-auth', JSON.stringify({ state: { accessToken, member }, version: 0 }));
  }, account);
}

async function mockUpload(page: Page, { failComplete = false, failPut = false } = {}) {
  let presigns = 0;
  let puts = 0;
  const completions: string[] = [];
  await page.route('/api/artworks/129/media/presigned-url?**', (route) => {
    presigns++;
    return route.fulfill({ json: {
      objectKey, mediaType: 'PHOTO', uploadUrl: `${new URL(route.request().url()).origin}/test-storage/photo?signature=example`,
    } });
  });
  await page.route('/test-storage/photo?**', (route) => {
    puts++;
    expect(route.request().method()).toBe('PUT');
    expect(route.request().headers().authorization).toBeUndefined();
    return route.fulfill({ status: failPut && puts === 1 ? 503 : 200, body: '' });
  });
  await page.route('/api/artworks/129/media/complete?**', (route) => {
    const params = new URL(route.request().url()).searchParams;
    completions.push(`${params.get('objectKey')}:${params.get('mediaType')}`);
    return route.fulfill({ status: failComplete && completions.length === 1 ? 503 : 204 });
  });
  return { presigns: () => presigns, puts: () => puts, completions };
}

test('내 작품의 다음 페이지와 비공개 상세에서 기존 미디어를 확인한다', async ({ page }, testInfo) => {
  await signIn(page);
  await page.route('/api/artworks/mine?**', (route) => {
    const pageNumber = Number(new URL(route.request().url()).searchParams.get('page'));
    const content = pageNumber === 0 ? [{ ...summary, id: 1, title: '첫 페이지 작품' }] : [summary];
    return route.fulfill({ json: { content, page: pageNumber, size: 20, totalPages: 2, totalElements: 21 } });
  });
  await page.route('/api/artworks/mine/129', (route) => route.fulfill({ json: detail }));
  await page.goto('/mypage/seller/artworks');
  await expect(page.getByText('총 21점')).toBeVisible();
  await page.getByRole('button', { name: '다음', exact: true }).click();
  await expect(page.getByText('2 / 2 페이지')).toBeVisible();
  await expect(page.getByText(summary.title)).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('seller-list.png') });
  await page.getByRole('link', { name: /선과 면의 조화/ }).click();
  await expect(page.getByText('등록된 미디어 (1개)')).toBeVisible();
  await expect(page.getByRole('link', { name: '사진 1 보기' })).toBeVisible();
  await page.screenshot({ path: testInfo.outputPath('seller-detail.png'), fullPage: true });
  await page.reload();
  await expect(page.getByText('등록된 미디어 (1개)')).toBeVisible();
});

test('PUT 성공 후 완료 응답이 유실되어도 새로고침한 뒤 동일 객체를 완료한다', async ({ page }, testInfo) => {
  await signIn(page);
  const upload = await mockUpload(page, { failComplete: true });
  await page.route('/api/artworks/mine/129', (route) => route.fulfill({ json: {
    ...detail,
    media: upload.completions.length >= 2 ? [...detail.media, { id: 2, mediaType: 'PHOTO', url: picture, sourceUrl: null, sortOrder: 1 }] : detail.media,
  } }));
  await page.goto('/mypage/seller/artworks/129');
  await page.getByLabel('파일 선택').setInputFiles(file);
  await expect(page.getByRole('button', { name: '업로드 완료 다시 시도' })).toBeVisible();
  await expect(page.getByLabel('파일 선택')).toBeDisabled();
  await page.reload();
  await expect(page.getByRole('button', { name: '업로드 완료 다시 시도' })).toBeVisible();
  await page.getByRole('button', { name: '업로드 완료 다시 시도' }).evaluate((element) => {
    document.documentElement.style.scrollBehavior = 'auto';
    element.scrollIntoView({ block: 'center' });
  });
  await page.screenshot({ path: testInfo.outputPath('completion-retry.png') });
  const pending = await page.evaluate(() => localStorage.getItem('artbid-media-pending:7:129:artworks/129/media/test-photo'));
  expect(JSON.parse(pending!)).toEqual({ objectKey, mediaType: 'PHOTO', phase: 'complete' });
  expect(pending).not.toContain('signature');
  await page.getByRole('button', { name: '업로드 완료 다시 시도' }).click();
  await expect(page.getByText('미디어 업로드가 완료되었습니다.')).toBeVisible();
  await expect(page.getByText('등록된 미디어 (2개)')).toBeVisible();
  expect(upload.presigns()).toBe(1);
  expect(upload.puts()).toBe(1);
  expect(upload.completions).toEqual([`${objectKey}:PHOTO`, `${objectKey}:PHOTO`]);
  await page.getByText('미디어 업로드가 완료되었습니다.').evaluate((element) => {
    document.documentElement.style.scrollBehavior = 'auto';
    element.scrollIntoView({ block: 'center' });
  });
  await page.screenshot({ path: testInfo.outputPath('completion-success.png') });
});

test('파일 전송 실패는 완료 요청과 구분하고 같은 URL로 다시 전송한다', async ({ page }) => {
  await signIn(page);
  const upload = await mockUpload(page, { failPut: true });
  await page.route('/api/artworks/mine/129', (route) => route.fulfill({ json: detail }));
  await page.goto('/mypage/seller/artworks/129');
  await page.getByLabel('파일 선택').setInputFiles(file);
  await expect(page.getByRole('button', { name: '파일 전송 다시 시도' })).toBeVisible();
  expect(upload.completions).toHaveLength(0);
  await page.getByRole('button', { name: '파일 전송 다시 시도' }).click();
  await expect(page.getByText('미디어 업로드가 완료되었습니다.')).toBeVisible();
  expect(upload.presigns()).toBe(1);
  expect(upload.puts()).toBe(2);
  expect(upload.completions).toEqual([`${objectKey}:PHOTO`]);
});

test('계정 변경·타인 직접 접근 시 이전 작품과 업로드 정보가 표시되지 않는다', async ({ page }) => {
  await signIn(page);
  await page.route('/api/artworks/mine/129', (route) => {
    return route.request().headers().authorization === 'Bearer e2e-seller-7'
      ? route.fulfill({ json: detail }) : route.fulfill({ status: 404, json: {} });
  });
  await page.goto('/mypage/seller/artworks/129');
  await expect(page.getByText('등록된 미디어 (1개)')).toBeVisible();
  await page.evaluate(({ seller, objectKey }) => {
    localStorage.setItem('artbid-media-pending:7:129', JSON.stringify({ objectKey, mediaType: 'PHOTO', phase: 'complete' }));
    const accessToken = 'e2e-seller-8';
    localStorage.setItem('accessToken', accessToken);
    localStorage.setItem('artbid-auth', JSON.stringify({ state: { accessToken, member: { ...seller, id: 8 } }, version: 0 }));
  }, { seller, objectKey });
  await page.reload();
  await expect(page.getByText('작품이 없거나 접근할 수 없습니다.')).toBeVisible();
  await expect(page.getByText('등록된 미디어 (1개)')).toHaveCount(0);
  await expect(page.getByLabel('파일 선택')).toHaveCount(0);
});

test('기존 신규 등록 화면에서도 공통 미디어 업로드를 이어간다', async ({ page }) => {
  await signIn(page);
  const upload = await mockUpload(page);
  let creates = 0;
  await page.route('/api/artists?**', (route) => route.fulfill({
    json: { content: [{ id: 1, name: '검증 작가' }], totalElements: 1, totalPages: 1, page: 0, size: 10 },
  }));
  await page.route('/api/artworks', (route) => { creates++; return route.fulfill({ status: 201, json: detail }); });
  await page.goto('/mypage/seller/artworks/new');
  await page.getByPlaceholder('작가 이름으로 검색').fill('검증');
  await page.getByRole('button', { name: '검증 작가' }).click();
  await page.getByLabel('작품명 (필수)').fill(summary.title);
  await page.getByLabel('카테고리 (필수)').selectOption('PAINTING');
  await page.getByLabel('시작가(원) (필수)').fill('100000');
  await page.getByRole('button', { name: '작품 등록', exact: true }).click();
  await page.getByLabel('파일 선택').setInputFiles(file);
  await expect(page.getByText('미디어 업로드가 완료되었습니다.')).toBeVisible();
  await expect(page.getByRole('link', { name: '등록한 작품 보기' })).toHaveAttribute('href', '/mypage/seller/artworks/129');
  expect(creates).toBe(1);
  expect(upload.completions).toHaveLength(1);
});

test('목록 조회 오류와 빈 목록을 구분하고 다시 조회할 수 있다', async ({ page }) => {
  await signIn(page);
  let fail = true;
  await page.route('/api/artworks/mine?**', (route) => fail
    ? route.fulfill({ status: 503, json: {} })
    : route.fulfill({ json: { content: [], page: 0, size: 20, totalElements: 0, totalPages: 0 } }));
  await page.goto('/mypage/seller/artworks');
  await expect(page.getByText('작품 목록을 불러오지 못했습니다.')).toBeVisible();
  await expect(page.getByText('등록된 작품이 없습니다.')).toHaveCount(0);
  fail = false;
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByText('등록된 작품이 없습니다.')).toBeVisible();
});

test('URL 발급이 권한 오류로 거절되면 전송 및 완료 요청을 하지 않는다', async ({ page }) => {
  await signIn(page);
  let completeCalls = 0;
  await page.route('/api/artworks/mine/129', (route) => route.fulfill({ json: detail }));
  await page.route('/api/artworks/129/media/presigned-url?**', (route) => route.fulfill({ status: 403, json: {} }));
  await page.route('/api/artworks/129/media/complete?**', (route) => { completeCalls++; return route.fulfill({ status: 204 }); });
  await page.goto('/mypage/seller/artworks/129');
  await page.getByLabel('파일 선택').setInputFiles(file);
  await expect(page.getByText('이 작품을 조회하거나 업로드할 권한이 없습니다.')).toBeVisible();
  await expect(page.getByLabel('파일 선택')).toBeEnabled();
  expect(completeCalls).toBe(0);
});

test('새로고침 후 미확인 전송은 완료 요청을 하지 않고 명시적인 기록 정리를 요구한다', async ({ page }, testInfo) => {
  await signIn(page);
  const upload = await mockUpload(page, { failPut: true });
  await page.route('/api/artworks/mine/129', (route) => route.fulfill({ json: detail }));
  await page.goto('/mypage/seller/artworks/129');
  await page.getByLabel('파일 선택').setInputFiles(file);
  await expect(page.getByRole('button', { name: '파일 전송 다시 시도' })).toBeVisible();
  await page.reload();
  await expect(page.getByText('이전 파일의 전송 완료 여부를 확인하지 못했습니다.')).toBeVisible();
  await expect(page.getByRole('button', { name: '업로드 완료 다시 시도' })).toHaveCount(0);
  await expect(page.getByLabel('파일 선택')).toBeDisabled();
  await page.getByRole('button', { name: '이전 전송 기록 정리' }).evaluate((element) => {
    document.documentElement.style.scrollBehavior = 'auto';
    element.scrollIntoView({ block: 'center' });
  });
  await page.screenshot({ path: testInfo.outputPath('uncertain-put.png') });
  expect(upload.completions).toHaveLength(0);
  page.once('dialog', (dialog) => dialog.accept());
  await page.getByRole('button', { name: '이전 전송 기록 정리' }).click();
  await expect(page.getByLabel('파일 선택')).toBeEnabled();
  expect(upload.presigns()).toBe(1);
  expect(upload.completions).toHaveLength(0);
});


test('Web Locks 미지원 환경에서 두 탭의 복구 기록을 객체별로 유지한다', async ({ page, context }) => {
  await signIn(page);
  const second = await context.newPage();
  const firstKey = 'artworks/129/media/first';
  const secondKey = 'artworks/129/media/second';
  let completePresigns: () => void = () => {};
  const bothPresigned = new Promise<void>((resolve) => { completePresigns = resolve; });
  let presigns = 0;
  const completed: string[] = [];
  let allowSecondCompletion = false;
  for (const [tab, key] of [[page, firstKey], [second, secondKey]] as const) {
    await tab.addInitScript(() => Object.defineProperty(navigator, 'locks', { value: undefined }));
    await tab.route('/api/artworks/mine/129', (route) => route.fulfill({ json: detail }));
    await tab.route('/api/artworks/129/media/presigned-url?**', async (route) => {
      if (++presigns === 2) completePresigns();
      await bothPresigned;
      return route.fulfill({ json: { objectKey: key, mediaType: 'PHOTO', uploadUrl: `${new URL(route.request().url()).origin}/test-storage/${key.split('/').at(-1)}` } });
    });
    await tab.route('/test-storage/*', (route) => route.fulfill({ status: 200 }));
    await tab.route('/api/artworks/129/media/complete?**', (route) => {
      const requested = new URL(route.request().url()).searchParams.get('objectKey');
      if (requested === secondKey && !allowSecondCompletion) return route.fulfill({ status: 503 });
      completed.push(requested!);
      return route.fulfill({ status: 204 });
    });
  }
  await page.goto('/mypage/seller/artworks/129');
  await second.goto('/mypage/seller/artworks/129');
  await Promise.all([page.getByLabel('파일 선택').setInputFiles(file), second.getByLabel('파일 선택').setInputFiles(file)]);
  await expect(page.getByText('미디어 업로드가 완료되었습니다.')).toBeVisible();
  await expect(second.getByRole('button', { name: '업로드 완료 다시 시도' })).toHaveCount(1);
  await second.reload();
  await expect(second.getByRole('button', { name: '업로드 완료 다시 시도' })).toBeVisible();
  allowSecondCompletion = true;
  await second.getByRole('button', { name: '업로드 완료 다시 시도' }).click();
  await expect(second.getByText('미디어 업로드가 완료되었습니다.')).toBeVisible();
  expect(completed.sort()).toEqual([firstKey, secondKey].sort());
});
