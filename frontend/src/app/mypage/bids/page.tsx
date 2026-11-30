'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { MyListError, MyListPage, MyListPagination } from '@/components/mypage/MyList';
import { fetchMyBids, type MemberRequest } from '@/lib/api';
import { formatDateTime, formatWon } from '@/lib/format';
import type { MemberSession } from '@/lib/memberSession';
import { useMyResource } from '@/lib/useMyResource';

export default function MyBidsPage() {
  return <MyListPage title="내 입찰 내역">{(session) => <BidList session={session} />}</MyListPage>;
}

function BidList({ session }: { session: MemberSession }) {
  const [page, setPage] = useState(0);
  const load = useCallback((request: MemberRequest) => fetchMyBids(request, page), [page]);
  const { result, reload } = useMyResource(session, load);

  const lastPage = result.status === 'success' ? Math.max(0, result.data.totalPages - 1) : null;
  useEffect(() => {
    if (lastPage !== null && page > lastPage) setPage(lastPage);
  }, [lastPage, page]);

  if (result.status === 'loading' || (lastPage !== null && page > lastPage)) {
    return <p role="status">입찰 내역을 불러오는 중…</p>;
  }
  if (result.status === 'failure') return <MyListError error={result.error} onRetry={reload} />;

  const { content, totalElements, totalPages } = result.data;
  if (totalElements === 0) {
    return <p className="rounded-xl bg-[#f7f8f4] p-4 text-sm">입찰한 경매가 없어요.</p>;
  }

  return (
    <>
      <p className="mb-3 text-sm text-[#666862]">입찰한 경매 {totalElements}건</p>
      <ul className="space-y-3">
        {content.map((bid) => (
          <li key={bid.auctionId}>
            <Link
              href={`/auctions/${bid.auctionId}`}
              className="block rounded-xl border border-[#e8e9e4] p-4 hover:bg-[#f7f8f4]"
            >
              <div className="flex items-center justify-between gap-3">
                <p className="text-sm font-semibold">경매 #{bid.auctionId}</p>
                {bid.canceled && <span className="text-xs font-semibold text-[#73756f]">입찰 취소</span>}
              </div>
              <p className="mt-2 text-base font-extrabold">{formatWon(bid.price)}</p>
              <time dateTime={bid.createdAt} className="mt-1 block text-xs text-[#666862]">
                {formatDateTime(bid.createdAt)}
              </time>
            </Link>
          </li>
        ))}
      </ul>
      <MyListPagination page={page} totalPages={totalPages} onChange={setPage} />
    </>
  );
}
