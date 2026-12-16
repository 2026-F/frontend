export function checkoutPath(settlementId: number) {
  return `/mypage/payments?settlementId=${settlementId}`;
}

export function shippingAddressPath(settlementId: number) {
  return `/mypage/orders/${settlementId}#shipping-address`;
}
