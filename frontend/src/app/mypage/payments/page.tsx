'use client';

import axios from 'axios';
import { useRef, useState } from 'react';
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
import { isCurrentMemberSession, type MemberSession } from '@/lib/memberSession';
import { isTossConfigured, openTossCheckout, tossErrorCode } from '@/lib/toss';
import { useMyResource } from '@/lib/useMyResource';
import type { AuctionSummary, Payment, Settlement } from '@/types';
import { buyerOrderFailure, OrderNotice, OrderPage, OrderSummary } from '../orders/OrderView';

const loadOrders = (request: MemberRequest) => fetchMySettlements(undefined, request);

export default function PaymentsPage() {
  return (
    <OrderPage title="결제" back={{ href: '/mypage', label: '마이페이지' }}>
      {(session) => <PaymentsList session={session} />}
    </OrderPage>
  );
}

function PaymentsList({ session }: { session: MemberSession }) {
  const { result, reload } = useMyResource(session, loadOrders);
  const pending = useRef(false);
  const [payingId, setPayingId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');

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
          if (canceled.status === 'PAID') message = '결제가 완료됐어요.';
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

  return (
    <>
      {notice && <p role="status" className="mb-4 rounded-xl bg-[#f7f8f4] p-4 text-sm">{notice}</p>}
      {orders.length ? (
        <ul className="space-y-3">
          {[...pendingOrders, ...otherOrders].map((order) => (
            <PaymentCard key={order.id} order={order} session={session} payingId={payingId} onPay={pay} />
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
  payingId,
  onPay,
}: {
  order: Settlement;
  session: MemberSession;
  payingId: number | null;
  onPay: (order: Settlement, auction: AuctionSummary | null) => void;
}) {
  const payment = useSettlementPayment(session, order);

  return (
    <li className="rounded-2xl border border-[#e6e7e2] p-4">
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
    </li>
  );
}
