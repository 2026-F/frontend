import { expect, test } from '@playwright/test';
import { formatDateTime } from '../src/lib/format';
import type { Artwork, Auction, Member } from '../src/types';

const member: Member = { id: 1, email: 'admin@example.test', name: '관리자', nickname: '관리자', role: 'ADMIN' };
const artwork: Artwork = {
  id: 72, title: '저녁의 풍경', artistName: '테스트 작가', startPrice: 100_000,
  estimatedPrice: null, imageUrl: null, status: 'PREVIEW', auctionId: null,
};

test.use({ viewport: { width: 390, height: 844 }, timezoneId: 'America/Los_Angeles' });

test('다른 시간대의 브라우저에서도 한국 시각 기본값과 경매 생성 요청이 일치한다', async ({ page }, testInfo) => {
  await page.addInitScript((account) => {
    const accessToken = 'e2e-admin-token';
    localStorage.setItem('accessToken', accessToken);
    localStorage.setItem('artbid-auth', JSON.stringify({ state: { accessToken, member: account }, version: 0 }));
  }, member);
  await page.clock.setFixedTime(new Date('2026-12-22T01:00:00Z'));
  await page.route('/api/artworks?**', (route) => {
    const content = new URL(route.request().url()).searchParams.get('status') === 'PREVIEW' ? [artwork] : [];
    return route.fulfill({ json: { content, page: 0, size: 100, totalElements: content.length, totalPages: 1 } });
  });

  const created: Auction = {
    id: 1, artworkId: artwork.id, startPrice: 100_000, minBidUnit: 10_000, currentPrice: 100_000,
    previewStart: '2026-12-22T09:59:00', previewEnd: '2026-12-22T10:01:00',
    auctionEndAt: '2026-12-23T10:00:00', status: 'PREVIEW',
  };
  let submitted = false;
  await page.route('/api/auctions', async (route) => {
    const body = route.request().postDataJSON();
    expect(body.previewStart).toBe(created.previewStart);
    expect(body.previewEnd).toBe(created.previewEnd);
    expect(body.auctionEndAt).toBe(created.auctionEndAt);
    submitted = true;
    await route.fulfill({ status: 201, json: created });
  });
  await page.goto('/admin');
  await page.getByRole('button', { name: '경매 생성', exact: true }).click();
  await expect(page.getByLabel('프리뷰 시작', { exact: true })).toHaveValue('2026-12-22T09:59');
  await expect(page.getByLabel('프리뷰 종료', { exact: true })).toHaveValue('2026-12-22T10:01');
  await expect(page.getByLabel('경매 마감', { exact: true })).toHaveValue('2026-12-23T10:00');
  await expect(page.getByText(/입력한 시각은 모두 한국 시각/)).toBeVisible();
  await expect(page.getByText(/9시간 차이|시간과 무관하게/)).toHaveCount(0);
  await page.getByText(/입력한 시각은 모두 한국 시각/).scrollIntoViewIfNeeded();
  await page.screenshot({ path: testInfo.outputPath('관리자-한국시각-입찰안내.png'), fullPage: true });
  await page.getByRole('button', { name: '경매 생성', exact: true }).click();
  await expect.poll(() => submitted).toBe(true);
});

test('오프셋 있는 시각과 한국 LocalDateTime의 표시가 동일하다', () => {
  expect(formatDateTime('2026-12-22T10:00:00')).toEqual(formatDateTime('2026-12-22T01:00:00Z'));
  expect(formatDateTime('2026-12-22T10:00:00+09:00')).toEqual(formatDateTime('2026-12-22T01:00:00Z'));
});
