import { expect, test } from '@playwright/test';
import type { AuctionSummary, Member, Settlement } from '../src/types';

const accessToken = 'test-session-token';
const member: Member = {
  id: 41,
  email: 'buyer@example.test',
  name: '테스트 구매자',
  role: 'BIDDER',
};
const settlement: Settlement = {
  id: 10,
  auctionId: 23,
  winnerId: member.id,
  finalPrice: 100_000,
  premiumFee: 10_000,
  shippingFee: 5_000,
  totalAmount: 115_000,
  paymentDeadlineAt: '2026-12-05T12:00:00',
  paymentStatus: 'PAID',
  expiredAt: null,
};
const auction: AuctionSummary = {
  id: settlement.auctionId,
  currentPrice: settlement.finalPrice,
  startPrice: 90_000,
  minBidUnit: 10_000,
  previewStart: '2026-11-29T12:00:00',
  previewEnd: '2026-12-01T12:00:00',
  auctionEndAt: '2026-12-02T12:00:00',
  status: 'CLOSED',
  title: '테스트 낙찰 작품',
  imageUrl: null,
};
const settlementsPath = '/api/settlements/me';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(
    ({ accessToken, member }) => {
      localStorage.setItem('accessToken', accessToken);
      localStorage.setItem(
        'artbid-auth',
        JSON.stringify({ state: { accessToken, member }, version: 0 }),
      );
    },
    { accessToken, member },
  );
});

for (const { status, message } of [
  { status: 401, message: '로그인이 필요하거나 만료되었습니다. 다시 로그인해 주세요.' },
  { status: 403, message: '이 정보를 볼 권한이 없습니다.' },
]) {
  test(`주문 목록 조회가 ${status}이면 권한 오류를 안내한다`, async ({ page }) => {
    await page.route(settlementsPath, (route) => route.fulfill({ status, json: {} }));

    await page.goto('/mypage/orders');

    await expect(page.getByRole('alert').filter({ hasText: message })).toBeVisible();
    await expect(page.getByRole('button', { name: '다시 시도' })).toHaveCount(0);
    if (status === 401) {
      await expect(page.getByRole('link', { name: '로그인', exact: true })).toHaveAttribute(
        'href',
        '/login',
      );
    }
  });
}

test('주문 목록 조회 실패 후 다시 시도하면 낙찰 주문이 표시된다', async ({ page }) => {
  let response: { status: number; json: object } = { status: 500, json: {} };
  await page.route(settlementsPath, (route) => route.fulfill(response));
  await page.route(`/api/auctions/${auction.id}`, (route) => route.fulfill({ json: auction }));

  await page.goto('/mypage/orders');

  const alert = page.getByRole('alert').filter({ hasText: '주문 목록을 불러오지 못했습니다.' });
  await expect(alert).toBeVisible();

  response = { status: 200, json: [settlement] };
  await page.getByRole('button', { name: '다시 시도' }).click();

  await expect(page.getByRole('heading', { name: auction.title })).toBeVisible();
  await expect(page.getByRole('link', { name: `주문 상세 (주문 ${settlement.id})` })).toHaveAttribute(
    'href',
    `/mypage/orders/${settlement.id}`,
  );
  await expect(alert).toHaveCount(0);
});

test('주문 상세에서 URL의 주문 번호로 정보를 조회한다', async ({ page }) => {
  await page.route(`/api/settlements/${settlement.id}`, (route) => route.fulfill({ json: settlement }));
  await page.route(`/api/settlements/${settlement.id}/shipment`, (route) => route.fulfill({ status: 404, json: {} }));
  await page.goto(`/mypage/orders/${settlement.id}`);
  await expect(page.getByRole('region', { name: '주문 정보' })).toBeVisible();
  await expect(page.getByText('115,000원').first()).toBeVisible();
});
