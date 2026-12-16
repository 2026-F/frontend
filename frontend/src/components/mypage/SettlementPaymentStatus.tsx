'use client';

import { useCallback } from 'react';
import { fetchActiveSettlementPayment, type MemberRequest } from '@/lib/api';
import type { MemberSession } from '@/lib/memberSession';
import { useMyResource } from '@/lib/useMyResource';
import type { Settlement } from '@/types';

export function useSettlementPayment(session: MemberSession, order: Settlement) {
  const { id, paymentStatus, expiredAt } = order;
  const load = useCallback((request: MemberRequest) => fetchActiveSettlementPayment(id, request), [id]);
  const { result, reload } = useMyResource(paymentStatus === 'PENDING' ? session : null, load);

  const current = result.status === 'success' ? result.data : null;
  const status = current?.settlementStatus ?? paymentStatus;
  if (status === 'PAID') return { label: '결제 완료', kind: 'paid', reload } as const;
  if (status === 'FAILED') {
    const expired = current ? current.expiredAt : expiredAt;
    return { label: expired ? '결제 기한 만료' : '주문 종료', kind: 'closed', reload } as const;
  }
  if (result.status === 'failure') return { label: '결제 상태를 조회하지 못했습니다.', kind: 'error', reload } as const;
  if (!current) return { label: '결제 상태를 불러오는 중…', kind: 'loading', reload } as const;
  if (current.payment) return { label: '결제 확인 중', kind: 'pending', reload } as const;
  return { label: '결제 대기', kind: 'payable', reload } as const;
}

export function PaymentStatusRetry({
  payment,
  disabled,
}: {
  payment: ReturnType<typeof useSettlementPayment>;
  disabled?: boolean;
}) {
  if (payment.kind !== 'pending' && payment.kind !== 'error') return null;
  return (
    <button
      type="button"
      onClick={payment.reload}
      disabled={disabled}
      className="min-h-11 text-sm font-bold underline underline-offset-4 disabled:opacity-50"
    >
      결제 상태 다시 확인
    </button>
  );
}
