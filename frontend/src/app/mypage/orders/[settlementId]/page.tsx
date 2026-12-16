'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { PaymentStatusRetry, useSettlementPayment } from '@/components/mypage/SettlementPaymentStatus';
import { fetchSettlement } from '@/lib/api';
import { checkoutPath } from '@/lib/paymentLinks';
import type { Settlement } from '@/types';
import {
  buyerOrderFailure,
  isCurrentOrderSession,
  OrderNotice,
  OrderPage,
  OrderSummary,
  type OrderFailure,
  type OrderSession,
} from '../OrderView';
import OrderShipment from './OrderShipment';

const forbidden = { message: '낙찰자 본인만 주문 상세를 볼 수 있습니다.' };

export default function OrderDetailPage({ params }: { params: { settlementId: string } }) {
  const settlementId = Number(params.settlementId);
  const validId = /^[1-9]\d*$/.test(params.settlementId) && Number.isSafeInteger(settlementId);

  return (
    <OrderPage title="주문 상세" back={{ href: '/mypage/orders', label: '주문 및 배송 현황' }}>
      {(session) =>
        validId ? (
          <OrderDetail key={settlementId} session={session} settlementId={settlementId} />
        ) : (
          <OrderNotice failure={{ message: '요청한 주문을 찾을 수 없습니다.' }} />
        )
      }
    </OrderPage>
  );
}

function OrderDetail({
  session,
  settlementId,
}: { session: OrderSession; settlementId: number }) {
  const { memberId, accessToken } = session;
  const [order, setOrder] = useState<Settlement | null>(null);
  const [failure, setFailure] = useState<OrderFailure | null>(null);
  const [attempt, setAttempt] = useState(0);

  const onAccessLost = useCallback((error: OrderFailure) => {
    setOrder(null);
    setFailure(error);
  }, []);

  const refreshOrder = useCallback(() => {
    setFailure(null);
    setAttempt((current) => current + 1);
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    const isCurrent = () =>
      !controller.signal.aborted && isCurrentOrderSession({ memberId, accessToken });

    fetchSettlement(settlementId, { accessToken, signal: controller.signal })
      .then((data) => {
        if (!isCurrent()) return;
        if (data.winnerId !== memberId) {
          onAccessLost(forbidden);
          return;
        }
        setOrder(data);
      })
      .catch((error) => {
        if (!isCurrent()) return;
        const nextFailure = buyerOrderFailure(error, '주문 상세를 불러오지 못했습니다.');
        if (!nextFailure.retryable) {
          onAccessLost(nextFailure);
          return;
        }
        setFailure(nextFailure);
      });

    return () => controller.abort();
  }, [memberId, accessToken, settlementId, attempt, onAccessLost]);

  const failureNotice = failure && <OrderNotice failure={failure} onRetry={refreshOrder} />;
  if (!order) return failureNotice || <p role="status">주문 상세를 불러오는 중…</p>;

  return (
    <>
      <section aria-label="주문 정보" className="rounded-2xl border border-[#e6e7e2] p-4">
        <OrderPayment order={order} session={session} />
      </section>
      {failureNotice}
      <div id="shipping-address" className="scroll-mt-8">
        <OrderShipment
          session={session}
          order={order}
          onAccessLost={onAccessLost}
          onOrderStateChanged={refreshOrder}
        />
      </div>
    </>
  );
}

function OrderPayment({ order, session }: { order: Settlement; session: OrderSession }) {
  const payment = useSettlementPayment(session, order);
  return (
    <>
      <OrderSummary settlement={order} statusLabel={payment.label} />
      <PaymentStatusRetry payment={payment} />
      {payment.kind === 'payable' && (
        <Link href={checkoutPath(order.id)} className="mt-3 inline-flex min-h-11 items-center text-sm font-bold underline">
          결제하기
        </Link>
      )}
    </>
  );
}
