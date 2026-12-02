'use client';

import Link from 'next/link';
import { useEffect, useState, type ReactNode } from 'react';
import { useMemberSession, type MemberSession } from '@/lib/memberSession';
import { buyerOrderFailure, OrderNotice } from '@/app/mypage/orders/OrderView';

export function MyListPage({
  title,
  fillViewport = false,
  children,
}: {
  title: string;
  fillViewport?: boolean;
  children: (session: MemberSession) => ReactNode;
}) {
  const session = useMemberSession();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);

  return (
    <div className={`px-5 pt-6 text-[#171717] ${fillViewport ? 'flex min-h-[calc(100svh-122px)] flex-col' : 'pb-12'}`}>
      <Link
        href="/mypage"
        className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#555850] hover:underline focus-visible:outline focus-visible:outline-2"
      >
        <span aria-hidden="true" className="text-xl leading-none">‹</span>
        마이페이지
      </Link>
      <h1 className="mb-5 mt-1 text-[28px] font-extrabold leading-tight tracking-tight">{title}</h1>
      {!ready ? (
        <p role="status">로그인 상태를 확인하는 중…</p>
      ) : session ? (
        <div key={session.accessToken} className={fillViewport ? 'flex flex-1 flex-col' : undefined}>
          {children(session)}
        </div>
      ) : (
        <OrderNotice failure={{ message: '로그인하면 내역을 확인할 수 있어요.', needsLogin: true }} />
      )}
    </div>
  );
}

export function MyListError({ error, onRetry }: { error: unknown; onRetry: () => void }) {
  const failure = buyerOrderFailure(error, '목록을 불러오지 못했습니다.');
  return <OrderNotice failure={{ ...failure, retryable: !failure.needsLogin }} onRetry={onRetry} />;
}

export function MyListPagination({
  page,
  totalPages,
  onChange,
}: {
  page: number;
  totalPages: number;
  onChange: (page: number) => void;
}) {
  if (totalPages < 2) return null;

  return (
    <nav aria-label="목록 페이지" className="mt-6 flex items-center justify-between gap-2 text-sm">
      <button
        type="button"
        className="min-h-11 rounded-lg border px-4 disabled:opacity-40"
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
      >
        이전
      </button>
      <span>{page + 1} / {totalPages}</span>
      <button
        type="button"
        className="min-h-11 rounded-lg border px-4 disabled:opacity-40"
        disabled={page + 1 >= totalPages}
        onClick={() => onChange(page + 1)}
      >
        다음
      </button>
    </nav>
  );
}
