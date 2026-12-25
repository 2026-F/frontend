'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AUCTION_FILTERS, auctionFilter } from '@/lib/catalogDisplay';
import type { CatalogItem, PageResponse } from '@/types';
import AuctionCard from '@/components/AuctionCard';
import PageNavigation from '@/components/PageNavigation';
import { fetchAuctionLive } from '@/lib/api';
import { auctionClock, type AuctionClock } from '@/lib/auctionClock';
import { AUCTION_FILTER_CHANGED, getLots } from '@/lib/lots';

const REFRESH_INTERVAL_MS = 30_000;
const PARTIAL_ERROR = '일부 경매 정보를 갱신하지 못했습니다.';

export default function AuctionListClient({ initialPage, query, filter }: {
  initialPage: PageResponse<CatalogItem> | null;
  query: { page: number; size: number };
  filter: string;
}) {
  const [page, setPage] = useState(initialPage);
  const selected = auctionFilter(filter);
  const auctionStatuses = selected.statuses;
  const [clock, setClock] = useState<AuctionClock | null>(null);
  const [error, setError] = useState<string | null>(
    initialPage?.content.some((item) => item.auctionError) ? PARTIAL_ERROR : null,
  );
  const [clockFailed, setClockFailed] = useState(false);
  const [pending, setPending] = useState(false);
  const requestRef = useRef<AbortController>();

  const refresh = useCallback(async (clockOnly = false) => {
    if (requestRef.current) return;
    const request = new AbortController();
    const { signal } = request;
    requestRef.current = request;
    setPending(true);
    try {
      const onlyClock = clockOnly && initialPage !== null;
      const next = onlyClock ? initialPage : await getLots(
        { page: query.page, size: query.size, auctionStatuses },
        signal,
      );
      if (signal.aborted) return;
      if (!onlyClock) {
        setError(next.content.some((item) => item.auctionError) ? PARTIAL_ERROR : null);
        setPage((previous) => {
          const previousLots = new Map((previous?.content ?? []).map((item) => [item.artwork.id, item.auction]));
          return {
            ...next,
            content: next.content.map((item) => {
              const auction = previousLots.get(item.artwork.id);
              return item.auctionError && auction && auction.id === item.artwork.auctionId
                ? { ...item, auction, auctionError: undefined }
                : item;
            }),
          };
        });
      }
      const active = next.content.find(({ auction }) => auction?.status === 'ONGOING' || auction?.status === 'EXTENDED');
      if (!active?.auction) {
        setClockFailed(false);
        return;
      }
      try {
        const view = await fetchAuctionLive(active.auction.id, signal);
        const nextClock = auctionClock(view.serverTime);
        if (!nextClock) throw new Error('Invalid server clock');
        if (!signal.aborted) {
          setClock(nextClock);
          setClockFailed(false);
        }
      } catch {
        if (!signal.aborted) setClockFailed(true);
      }
    } catch (error) {
      if (!signal.aborted) {
        const invalidFilter = error instanceof Error && [AUCTION_FILTER_CHANGED, '서버 경매 상태 필터를 확인하지 못했습니다.'].includes(error.message);
        if (invalidFilter) {
          setPage(null);
          setClock(null);
          setClockFailed(false);
        }
        setError(invalidFilter ? error.message : '경매 목록을 불러오지 못했습니다. 다시 시도해 주세요.');
      }
    } finally {
      if (requestRef.current === request) {
        requestRef.current = undefined;
        setPending(false);
      }
    }
  }, [initialPage, query.page, query.size, auctionStatuses]);

  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | undefined;
    const schedule = () => {
      clearInterval(timer);
      if (!document.hidden) timer = setInterval(() => void refresh(), REFRESH_INTERVAL_MS);
    };
    const onVisibility = () => {
      if (!document.hidden) void refresh();
      schedule();
    };
    if (!document.hidden) void refresh(Boolean(initialPage));
    schedule();
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(timer);
      requestRef.current?.abort();
      requestRef.current = undefined;
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [refresh, initialPage]);

  return (
    <div className="flex flex-col gap-5">
      {(error || clockFailed) && (
        <div role="status" className="rounded-xl bg-surface-muted p-4 text-sm text-[#555751]">
          {error && <p>{error}</p>}
          {clockFailed && <p>서버 마감 시각을 갱신하지 못했습니다.</p>}
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={pending}
            className="mt-2 underline disabled:opacity-50"
          >
            다시 시도
          </button>
        </div>
      )}
      <p className="text-xs text-copy-secondary">
        전체 경매 목록에 상태 필터가 적용됩니다. 경매 없는 작품은 전체에서 확인할 수 있습니다.
      </p>
      <div className="flex flex-wrap gap-2">
        {AUCTION_FILTERS.map((f) => (
          <Link
            key={f.key}
            href={`/auctions?page=0&size=${query.size}&filter=${f.key}`}
            aria-current={filter === f.key ? 'page' : undefined}
            className={`rounded-full border px-3 py-1.5 text-xs transition ${
              filter === f.key
                ? 'border-[#171717] bg-[#171717] font-semibold text-lime-highlight'
                : 'border-[#d9dcd2] text-[#454641] hover:border-[#8dbb30] hover:text-[#566e22]'
            }`}
          >
            {f.label}
          </Link>
        ))}
      </div>

      {!page ? (
        <p className="py-16 text-center text-sm text-copy-secondary">{error ? '경매 목록을 불러오지 못했습니다.' : '경매 목록을 불러오는 중...'}</p>
      ) : page.content.length === 0 ? (
        <p className="py-16 text-center text-sm text-copy-secondary">
          {page.totalElements > 0 ? '현재 페이지에 작품이 없습니다.' :
            filter === 'all' ? '표시할 작품이 없습니다.' : '해당 상태의 경매가 없습니다.'}
        </p>
      ) : (
        <div className="grid grid-cols-2 gap-3">
          {page.content.map((lot) => (
            <AuctionCard key={lot.artwork.id} lot={lot} clock={clock} />
          ))}
        </div>
      )}
      {page?.totalElements === 0 && <p className="text-center text-sm text-copy-secondary">총 0점</p>}
      {page && <PageNavigation page={page} path="/auctions" filter={filter} />}
      {page && page.totalPages === 0 && page.page > 0 && (
        <Link href={`/auctions?page=0&size=${query.size}&filter=${filter}`} className="text-center text-sm underline">첫 페이지로</Link>
      )}
    </div>
  );
}
