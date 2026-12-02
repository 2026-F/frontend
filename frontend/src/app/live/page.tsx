'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { fetchLiveShows } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatWon } from '@/lib/format';
import type { LiveShowSummary } from '@/types';

type Section = { key: 'LIVE' | 'SCHEDULED'; title: string; shows: LiveShowSummary[] | null; failed: boolean };

/**
 * 라이브 목록. 방송 중인 라이브와 예정된 라이브를 보여준다.
 * 세로로 넘겨 보는 로비는 후속 작업이고, 지금은 시청과 진행 화면으로 들어가는 입구 역할만 한다.
 */
export default function LivePage() {
  const member = useAuth((state) => state.member);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [sections, setSections] = useState<Section[]>([
    { key: 'LIVE', title: '방송 중', shows: null, failed: false },
    { key: 'SCHEDULED', title: '방송 예정', shows: null, failed: false },
  ]);

  useEffect(() => {
    const request = new AbortController();
    (['LIVE', 'SCHEDULED'] as const).forEach((status) => {
      fetchLiveShows(status, request.signal)
        .then((shows) => setSections((current) => current.map((s) => (s.key === status ? { ...s, shows, failed: false } : s))))
        .catch(() => {
          if (!request.signal.aborted) {
            setSections((current) => current.map((s) => (s.key === status ? { ...s, failed: true } : s)));
          }
        });
    });
    return () => request.abort();
  }, []);

  return (
    <div className="min-h-screen bg-white px-5 pb-12 pt-6 text-copy-primary">
      <p className="text-xs font-bold text-[#637e27]">LIVE AUCTION</p>
      <div className="mt-2 flex items-center justify-between gap-3">
        <h1 className="text-[26px] font-black">라이브 경매</h1>
        {mounted && member?.role === 'CONSIGNOR' && (
          <Link href="/live/new" className="shrink-0 rounded-full bg-copy-primary px-4 py-2 text-[13px] font-bold text-white">
            라이브 만들기
          </Link>
        )}
      </div>

      {sections.map((section) => (
        <section key={section.key} className="mt-7">
          <h2 className="text-base font-bold">{section.title}</h2>
          {section.failed ? (
            <p className="mt-3 rounded-xl bg-surface-muted p-4 text-sm text-[#555751]">목록을 불러오지 못했습니다.</p>
          ) : section.shows === null ? (
            <p className="mt-3 text-sm text-copy-secondary">불러오는 중...</p>
          ) : section.shows.length === 0 ? (
            <p className="mt-3 rounded-xl bg-surface-muted p-4 text-sm text-[#555751]">
              {section.key === 'LIVE' ? '지금 방송 중인 라이브가 없습니다.' : '예정된 라이브가 없습니다.'}
            </p>
          ) : (
            <ul className="mt-3 space-y-2.5">
              {section.shows.map((show) => (
                <LiveShowRow key={show.id} show={show} isHost={mounted && member?.id === show.hostId} />
              ))}
            </ul>
          )}
        </section>
      ))}
    </div>
  );
}

function LiveShowRow({ show, isHost }: { show: LiveShowSummary; isHost: boolean }) {
  const lot = show.currentLot;
  return (
    <li className="flex items-center gap-3 rounded-2xl border border-[#e3e4de] p-3">
      <Link href={`/live/${show.id}`} className="flex min-w-0 flex-1 items-center gap-3">
        <span className="h-14 w-14 shrink-0 overflow-hidden rounded-xl bg-gradient-to-br from-[#9fd8d2] to-[#8ea6f5]">
          {lot?.artworkImageUrl && <img src={lot.artworkImageUrl} alt="" className="h-full w-full object-cover" />}
        </span>
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-1.5">
            {show.status === 'LIVE' && (
              <span className="shrink-0 rounded bg-[#e0443e] px-1.5 py-0.5 text-[10px] font-bold text-white">LIVE</span>
            )}
            <span className="truncate text-[15px] font-bold">{show.title}</span>
          </span>
          <span className="mt-0.5 block truncate text-xs text-copy-secondary">
            {[show.hostNickname, `작품 ${show.lotCount}점`].filter(Boolean).join(' · ')}
          </span>
          {lot && (
            <span className="mt-0.5 block truncate text-xs">
              {lot.artworkTitle ?? `경매 #${lot.auctionId}`}
              {lot.currentPrice != null && <span className="ml-1.5 font-semibold text-[#e0443e]">{formatWon(lot.currentPrice)}</span>}
            </span>
          )}
        </span>
      </Link>
      {isHost && (
        <Link
          href={`/live/${show.id}/stream`}
          className="shrink-0 rounded-full bg-copy-primary px-3 py-1.5 text-xs font-semibold text-white"
        >
          진행하기
        </Link>
      )}
    </li>
  );
}
