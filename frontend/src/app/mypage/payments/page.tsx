'use client';

import axios from 'axios';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useRef, useState } from 'react';
import { PaymentStatusRetry, useSettlementPayment } from '@/components/mypage/SettlementPaymentStatus';
import {
  cancelPayment,
  errorMessage,
  fetchMySettlements,
  paymentOrderId,
  requestPayment,
  type MemberRequest,
} from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { shippingAddressPath } from '@/lib/paymentLinks';
import { isCurrentMemberSession, type MemberSession } from '@/lib/memberSession';
import { isTossConfigured, openTossCheckout, tossErrorCode } from '@/lib/toss';
import { useMyResource } from '@/lib/useMyResource';
import type { AuctionSummary, Payment, Settlement } from '@/types';
import { buyerOrderFailure, OrderNotice, OrderPage, OrderSummary } from '../orders/OrderView';

const loadOrders = (request: MemberRequest) => fetchMySettlements(undefined, request);

export default function PaymentsPage() {
  return (
    <OrderPage title="결제" back={{ href: '/mypage', label: '마이페이지' }}>
      {(session) => (
        <Suspense fallback={<p role="status">결제 내역을 불러오는 중…</p>}>
          <PaymentsList session={session} />
        </Suspense>
      )}
    </OrderPage>
  );
}

function PaymentsList({ session }: { session: MemberSession }) {
  const { result, reload } = useMyResource(session, loadOrders);
  const selected = useSearchParams().get('settlementId');
  const pending = useRef(false);
  const [payingId, setPayingId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');
  const [paidOrder, setPaidOrder] = useState<number | null>(null);

  async function pay(order: Settlement, auction: AuctionSummary | null) {
    if (pending.current || !isCurrentMemberSession(session)) return;
    const { member } = useAuth.getState();
    if (!member) return;
    if (!isTossConfigured()) {
      setNotice('결제 설정이 없어 결제할 수 없습니다. 관리자에게 문의해 주세요.');
      return;
    }

    pending.current = true;
    setNotice('');
    setPaidOrder(null);
    setPayingId(order.id);
    let created: Payment | null = null;

    try {
      created = await requestPayment(order.id, 'TOSS', session.accessToken);
      if (!isCurrentMemberSession(session)) return;
      await openTossCheckout({
        orderId: paymentOrderId(created.id),
        orderName: auction?.title ?? `ArtBid 낙찰 작품 #${order.auctionId}`,
        amount: created.amount,
        customerEmail: member.email,
        customerName: member.name,
      });
    } catch (cause) {
      if (!isCurrentMemberSession(session)) return;
      let message = errorMessage(cause, '결제를 시작하지 못했습니다.');
      if (created) {
        try {
          const canceled = await cancelPayment(created.id, session.accessToken);
          if (canceled.status === 'PAID') {
            if (isCurrentMemberSession(session)) setPaidOrder(canceled.settlementId);
            message = '결제가 완료됐어요.';
          }
          else if (canceled.status === 'REQUESTED') message = '결제 확인 중입니다.';
          else if (tossErrorCode(cause) === 'USER_CANCEL') message = '결제를 취소했어요.';
        } catch {
          message = '결제를 확인 중입니다. 새 결제 전에 상태를 다시 확인해 주세요.';
        }
      } else if (axios.isAxiosError(cause)) {
        const code = cause.response?.data?.code;
        if (code === 'PAYMENT_ALREADY_EXISTS' || code === 'PAYMENT_IN_PROGRESS') {
          message = '이전 결제 상태를 확인하고 있어요.';
        }
      }
      if (isCurrentMemberSession(session)) {
        setNotice(message);
        reload();
      }
    } finally {
      pending.current = false;
      if (isCurrentMemberSession(session)) setPayingId(null);
    }
  }

  if (result.status === 'loading') return <p role="status">결제 내역을 불러오는 중…</p>;
  if (result.status === 'failure') {
    return <OrderNotice failure={buyerOrderFailure(result.error, '결제 내역을 불러오지 못했습니다.')} onRetry={reload} />;
  }

  const orders = result.data.filter((order) => order.winnerId === session.memberId);
  const pendingOrders = orders.filter((order) => order.paymentStatus === 'PENDING')
    .sort((a, b) => a.paymentDeadlineAt.localeCompare(b.paymentDeadlineAt));
  const otherOrders = orders.filter((order) => order.paymentStatus !== 'PENDING');
  const ordered = [...pendingOrders, ...otherOrders];
  const selectedOrder = ordered.find((order) => String(order.id) === selected);
  const visibleOrders = selectedOrder
    ? [selectedOrder, ...ordered.filter((order) => order.id !== selectedOrder.id)]
    : ordered;

  return (
    <>
      {notice && <p role="status" className="mb-4 rounded-xl bg-[#f7f8f4] p-4 text-sm">{notice}</p>}
      {paidOrder !== null && (
        <Link href={shippingAddressPath(paidOrder)} className="mb-3 inline-flex min-h-11 items-center font-bold underline">
          배송지 입력
        </Link>
      )}
      {orders.length ? (
        <ul className="space-y-3">
          {visibleOrders.map((order) => (
            <PaymentCard
              key={order.id}
              order={order}
              session={session}
              selected={order.id === selectedOrder?.id}
              payingId={payingId}
              onPay={pay}
            />
          ))}
        </ul>
      ) : (
        <p className="rounded-xl bg-[#f7f8f4] p-4 text-sm">낙찰받은 작품이 없어요.</p>
      )}
    </>
  );
}

function PaymentCard({
  order,
  session,
  selected,
  payingId,
  onPay,
}: {
  order: Settlement;
  session: MemberSession;
  selected: boolean;
  payingId: number | null;
  onPay: (order: Settlement, auction: AuctionSummary | null) => void;
}) {
  const payment = useSettlementPayment(session, order);
  const card = useRef<HTMLLIElement>(null);

  useEffect(() => {
    if (selected) card.current?.focus();
  }, [selected]);

  return (
    <li
      ref={card}
      tabIndex={selected ? -1 : undefined}
      className={`rounded-2xl border p-4 ${selected ? 'border-[#637e27]' : 'border-[#e6e7e2]'}`}
    >
      <OrderSummary settlement={order} statusLabel={payment.label}>
        {(auction) => payment.kind === 'payable' && (
          <button
            type="button"
            onClick={() => onPay(order, auction)}
            disabled={payingId !== null}
            className="mt-4 min-h-12 w-full rounded-xl bg-[#a8ff00] text-sm font-extrabold disabled:opacity-50"
          >
            {payingId === order.id ? '결제창 여는 중…' : '결제하기'}
          </button>
        )}
      </OrderSummary>
      <PaymentStatusRetry payment={payment} disabled={payingId !== null} />
      {payment.kind === 'paid' && (
        <Link href={shippingAddressPath(order.id)} className="mt-2 inline-flex min-h-11 items-center text-sm font-bold underline">
          주문 및 배송 정보
        </Link>
      )}
    </li>
  );
}
