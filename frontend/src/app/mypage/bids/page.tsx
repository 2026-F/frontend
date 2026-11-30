'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import ArtworkImage from '@/components/ArtworkImage';
import { MyListError, MyListPage, MyListPagination } from '@/components/mypage/MyList';
import { fetchAuctionSummary, fetchMyBids, type MemberRequest } from '@/lib/api';
import { formatDateTime, formatWon } from '@/lib/format';
import type { MemberSession } from '@/lib/memberSession';
import { useMyResource } from '@/lib/useMyResource';
import type { AuctionSummary, MyBid } from '@/types';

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
    return (
      <div className="rounded-2xl border border-[#e8e9e4] bg-[#f7f8f4] px-5 py-8 text-center">
        <p className="text-sm font-semibold">입찰한 경매가 없어요.</p>
        <Link
          href="/auctions"
          className="mt-3 inline-flex min-h-11 items-center rounded-full bg-[#171717] px-5 text-sm font-bold text-white"
        >
          경매 둘러보기
        </Link>
      </div>
    );
  }

  return (
    <>
      <div className="mb-3 flex items-center justify-between gap-2 border-b border-[#e8e9e4] pb-3">
        <p className="text-sm font-semibold">입찰한 경매 <strong>{totalElements}건</strong></p>
        <p className="text-xs text-[#62645e]">최근 입찰순</p>
      </div>
      <BidRows bids={content} />
      <MyListPagination page={page} totalPages={totalPages} onChange={setPage} />
    </>
  );
}

function BidRows({ bids }: { bids: MyBid[] }) {
  const [auctions, setAuctions] = useState<Map<number, AuctionSummary>>(() => new Map());

  useEffect(() => {
    const controller = new AbortController();
    const batchSize = 4;

    async function loadArtworkDetails() {
      for (let index = 0; index < bids.length; index += batchSize) {
        const details = await Promise.allSettled(
          bids.slice(index, index + batchSize).map((bid) =>
            fetchAuctionSummary(bid.auctionId, controller.signal),
          ),
        );
        if (controller.signal.aborted) return;

        setAuctions((previous) => {
          const next = new Map(previous);
          for (const detail of details) {
            if (detail.status === 'fulfilled') next.set(detail.value.id, detail.value);
          }
          return next;
        });
      }
    }

    void loadArtworkDetails();
    return () => controller.abort();
  }, [bids]);

  return (
    <ul className="grid grid-cols-2 gap-x-3 gap-y-4">
      {bids.map((bid) => {
        const auction = auctions.get(bid.auctionId);
        const title = auction?.title || `경매 #${bid.auctionId}`;

        return (
          <li key={bid.auctionId}>
            <Link
              href={`/auctions/${bid.auctionId}`}
              className="group block h-full overflow-hidden rounded-2xl border border-[#e8e9e4] bg-white transition-colors hover:border-[#b8beaf] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#4b6519]"
            >
              <div className="relative aspect-[4/5] overflow-hidden bg-[#f4f5ef]">
                <div aria-hidden="true" className="h-full transition-transform duration-300 group-hover:scale-[1.03] motion-reduce:transform-none">
                  <ArtworkImage src={auction?.imageUrl} alt="" />
                </div>
                {bid.canceled && (
                  <span className="absolute left-2 top-2 whitespace-nowrap rounded-full bg-white px-2.5 py-1 text-[11px] font-bold leading-none text-[#4d5049] shadow-sm">
                    취소됨
                  </span>
                )}
              </div>
              <div className="min-w-0 px-2.5 pb-3 pt-2.5">
                <p className="truncate text-sm font-bold tracking-tight" title={title}>{title}</p>
                <p className="mt-1 break-words text-[17px] font-extrabold leading-tight tracking-tight tabular-nums">
                  {formatWon(bid.price)}
                </p>
                <time dateTime={bid.createdAt} className="mt-1.5 block text-[11px] text-[#62645e]">
                  {formatDateTime(bid.createdAt)}
                </time>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
