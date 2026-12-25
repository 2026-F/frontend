import { expect, test, type Page } from '@playwright/test';
import type { Artwork, Auction, AuctionStatus } from '../src/types';

const artworks: Artwork[] = [
  { id: 6, title: '경매 전 풍경', auctionId: 16, status: 'PREVIEW', imageUrl: '/artworks/mock/paint-ink.jpg', startPrice: 100000, estimatedPrice: null },
  { id: 5, title: '마감된 거리', auctionId: 15, status: 'SOLD', imageUrl: '/artworks/mock/photo-architecture.jpg', startPrice: 100000, estimatedPrice: null },
  { id: 4, title: '진행 중 작품 A', auctionId: 14, status: 'IN_AUCTION', imageUrl: '/artworks/mock/paint-geometric.jpg', startPrice: 100000, estimatedPrice: null },
  { id: 3, title: '연장된 작품 B', auctionId: 13, status: 'IN_AUCTION', imageUrl: '/artworks/mock/paint-gesture.jpg', startPrice: 100000, estimatedPrice: null },
  { id: 2, title: '진행 중 작품 C', auctionId: 12, status: 'IN_AUCTION', imageUrl: '/artworks/mock/paint-ink.jpg', startPrice: 100000, estimatedPrice: null },
  { id: 1, title: '경매 없는 작품', auctionId: null, status: 'PREVIEW', imageUrl: null, startPrice: 100000, estimatedPrice: null },
];
const initialStatuses: Record<number, AuctionStatus> = { 16: 'PREVIEW', 15: 'CLOSED', 14: 'ONGOING', 13: 'EXTENDED', 12: 'ONGOING' };

async function mockCatalog(page: Page) {
  const statuses = { ...initialStatuses };
  const requests: { page: number; filter: string | null }[] = [];
  let acknowledgeFilter = true;
  let fail = false;
  let closeOnDetail: number | null = null;
  let inconsistentDetails = false;
  await page.route('/api/artworks?**', (route) => {
    const params = new URL(route.request().url()).searchParams;
    const pageNumber = Number(params.get('page') ?? 0);
    const size = Number(params.get('size') ?? 20);
    const filter = params.get('auctionStatus');
    requests.push({ page: pageNumber, filter });
    if (fail) return route.fulfill({ status: 503, json: {} });
    const selected = filter?.split(',');
    const matching = selected && acknowledgeFilter
      ? artworks.filter((artwork) => artwork.auctionId != null && selected.includes(statuses[artwork.auctionId]))
      : artworks;
    return route.fulfill({
      json: {
        content: matching.slice(pageNumber * size, (pageNumber + 1) * size),
        page: pageNumber, size, totalElements: matching.length, totalPages: Math.ceil(matching.length / size),
        ...(selected && acknowledgeFilter ? { auctionStatuses: selected } : {}),
      },
    });
  });
  await page.route(/\/api\/auctions\/\d+\/current-price$/, (route) => {
    const id = Number(new URL(route.request().url()).pathname.split('/')[3]);
    if (id === closeOnDetail) {
      statuses[id] = 'CLOSED';
      closeOnDetail = null;
    }
    const auction: Auction = {
      id, artworkId: id - 10, status: inconsistentDetails ? 'CLOSED' : statuses[id], startPrice: 100000, currentPrice: 120000,
      minBidUnit: 10000, previewStart: '2026-12-22T09:00:00', previewEnd: '2026-12-22T10:00:00',
      auctionEndAt: '2026-12-24T10:00:00',
    };
    return route.fulfill({ json: auction });
  });
  await page.route(/\/api\/auctions\/\d+\/live$/, (route) =>
    route.fulfill({ json: { serverTime: '2026-12-23T09:00:00' } }),
  );
  return {
    requests, statuses,
    setUnsupported: (value: boolean) => { acknowledgeFilter = !value; },
    setFailed: (value: boolean) => { fail = value; },
    closeOnDetail: (id: number) => { closeOnDetail = id; },
    setInconsistentDetails: (value: boolean) => { inconsistentDetails = value; },
  };
}

test.use({ viewport: { width: 390, height: 844 } });

test('뒤쪽 페이지의 진행 중 경매가 필터의 첫 페이지에 표시되고 페이지 및 새로고침에 유지된다', async ({ page }, info) => {
  test.setTimeout(60_000);
  const state = await mockCatalog(page);
  await page.goto('/auctions?page=0&size=2');
  await expect(page.getByText('경매 전 풍경')).toBeVisible();
  await expect(page.getByText('진행 중 작품 A')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('all-auctions.png'), fullPage: true });

  await page.getByRole('link', { name: '진행중', exact: true }).click();
  await expect(page.getByRole('link', { name: '진행중', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(page.getByText('진행 중 작품 A')).toBeVisible();
  await expect(page.getByText('연장된 작품 B')).toBeVisible();
  await expect(page.getByText('1 페이지 · 총 2 페이지 / 3점')).toBeVisible();
  await expect(page.getByText('경매 전 풍경')).toHaveCount(0);
  await page.screenshot({ path: info.outputPath('ongoing-first-page.png'), fullPage: true });

  await page.getByRole('link', { name: '다음 페이지' }).click();
  await expect(page.getByText('2 페이지 · 총 2 페이지 / 3점')).toBeVisible();
  await expect(page.getByText('진행 중 작품 C')).toBeVisible();
  await expect(page).toHaveURL(/page=1.*filter=ongoing/);
  await page.reload();
  await expect(page.getByText('진행 중 작품 C')).toBeVisible();
  expect(state.requests.at(-1)).toEqual({ page: 1, filter: 'ONGOING,EXTENDED' });
  await page.screenshot({ path: info.outputPath('ongoing-second-page.png'), fullPage: true });

  await page.getByRole('link', { name: '마감', exact: true }).click();
  await expect(page.getByText('마감된 거리')).toBeVisible();
  await expect(page.getByText('1 페이지 · 총 1 페이지 / 1점')).toBeVisible();
  await expect(page).toHaveURL(/page=0.*filter=closed/);
});

test('주기 갱신은 같은 필터로 요청하고 상태가 바뀌면 건수와 작품 목록을 갱신한다', async ({ page }, info) => {
  await page.clock.install();
  const state = await mockCatalog(page);
  await page.goto('/auctions?filter=ongoing&page=0&size=2');
  await expect(page.getByText('진행 중 작품 A')).toBeVisible();
  await expect(page.getByText('1 페이지 · 총 2 페이지 / 3점')).toBeVisible();
  state.statuses[14] = 'CLOSED';
  state.statuses[13] = 'CLOSED';
  state.statuses[12] = 'CLOSED';
  const initialCount = state.requests.length;
  await page.clock.fastForward(31_000);
  await expect.poll(() => state.requests.length).toBeGreaterThan(initialCount);
  await expect(page.getByText('해당 상태의 경매가 없습니다.')).toBeVisible();
  await expect(page.getByText('총 0점')).toBeVisible();
  await expect(page.getByText('진행 중 작품 A')).toHaveCount(0);
  expect(state.requests.at(-1)?.filter).toBe('ONGOING,EXTENDED');
  await page.screenshot({ path: info.outputPath('empty-after-refresh.png'), fullPage: true });
});

test('서버가 아직 필터를 지원하지 않거나 조회가 실패하면 잘못된 결과 대신 재시도를 제공한다', async ({ page }) => {
  const state = await mockCatalog(page);
  state.setUnsupported(true);
  await page.goto('/auctions?filter=ongoing&size=2');
  await expect(page.getByText('서버 경매 상태 필터를 확인하지 못했습니다.')).toBeVisible();
  await expect(page.getByText('경매 전 풍경')).toHaveCount(0);
  state.setUnsupported(false);
  state.setFailed(true);
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByText('경매 목록을 불러오지 못했습니다. 다시 시도해 주세요.')).toBeVisible();
  state.setFailed(false);
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByText('진행 중 작품 A')).toBeVisible();
});


test('목록과 상세 조회 사이 경매가 마감되면 페이지와 집계를 다시 조회한다', async ({ page }) => {
  const state = await mockCatalog(page);
  state.closeOnDetail(14);
  await page.goto('/auctions?filter=ongoing&page=0&size=2');
  await expect(page.getByText('연장된 작품 B')).toBeVisible();
  await expect(page.getByText('진행 중 작품 C')).toBeVisible();
  await expect(page.getByText('진행 중 작품 A')).toHaveCount(0);
  await expect(page.getByText('1 페이지 · 총 1 페이지 / 2점')).toBeVisible();
  expect(state.requests.length).toBeGreaterThanOrEqual(2);
});

test('상태 불일치가 이어지면 이전 카드와 집계를 숨기고 다시 시도할 수 있다', async ({ page }) => {
  await page.clock.install();
  const state = await mockCatalog(page);
  await page.goto('/auctions?filter=ongoing&page=0&size=2');
  await expect(page.getByText('진행 중 작품 A')).toBeVisible();
  state.setInconsistentDetails(true);
  await page.clock.fastForward(31_000);
  await expect(page.getByText('경매 상태가 변경되어 목록을 확인하지 못했습니다. 다시 시도해 주세요.')).toBeVisible();
  await expect(page.getByText('진행 중 작품 A')).toHaveCount(0);
  await expect(page.getByText(/총 2 페이지/)).toHaveCount(0);
  state.setInconsistentDetails(false);
  await page.getByRole('button', { name: '다시 시도' }).click();
  await expect(page.getByText('진행 중 작품 A')).toBeVisible();
});
