'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { createLiveShow, errorMessage, fetchAuctionSummary, fetchLiveShow, fetchLiveShows, fetchMyArtworks } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { formatWon } from '@/lib/format';
import type { AuctionSummary } from '@/types';

// 백엔드 LiveShow, LiveShowLot 검증과 같은 값. 최종 판정은 서버가 한다.
const MAX_TITLE = 100;
const MAX_DESCRIPTION = 1000;
const MAX_LOTS = 50;
const MIN_DURATION = 1;
const MAX_DURATION = 60;
const DEFAULT_DURATION = 10;

type Candidate = { auction: AuctionSummary; artistName: string | null; inShow: boolean };

/** 라이브에 넣을 수 있는 경매 상태. 서버 편성 검증과 같다. 진행 중이 되면 이미 입찰이 시작돼 넣을 수 없다. */
const PICKABLE_AUCTION_LABELS: Partial<Record<AuctionSummary['status'], string>> = {
  SCHEDULED: '경매 예정',
  PREVIEW: '경매 프리뷰',
};
type Picked = { auctionId: number; durationMinutes: string };

/** datetime-local 입력값. 서버는 시간대 없는 한국 시각 문자열을 받는다. */
function localDateTime(date: Date) {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/**
 * 내가 진행하는 예정, 방송 중 라이브를 확인한다.
 * - taken: 그 라이브에 이미 들어간 경매. 목록 API는 현재 작품만 주므로 상세를 받아 모은다.
 * - liveShowId: 방송 중인 내 라이브. 진행자당 방송 중 라이브는 1개라 있으면 새로 만들 수 없다.
 * 다른 라이브와의 중복, 방송 중 라이브 여부는 서버가 최종 확인한다(409). 여기서는 미리 표시만 한다.
 */
async function myActiveShows(hostId: number | undefined, signal: AbortSignal) {
  const taken = new Set<number>();
  let liveShowId: number | null = null;
  if (hostId == null) return { taken, liveShowId };
  try {
    const [scheduled, live] = await Promise.all([fetchLiveShows('SCHEDULED', signal), fetchLiveShows('LIVE', signal)]);
    liveShowId = live.find((show) => show.hostId === hostId)?.id ?? null;
    const mine = [...scheduled, ...live].filter((show) => show.hostId === hostId);
    const details = await Promise.all(mine.map((show) => fetchLiveShow(show.id, signal).catch(() => null)));
    details.forEach((detail) => detail?.lots.forEach((lot) => lot.status !== 'DONE' && taken.add(lot.auctionId)));
  } catch {
    // 표시용이라 실패해도 고르기는 막지 않는다.
  }
  return { taken, liveShowId };
}

/**
 * 위탁자 라이브 만들기. 본인 작품 중 아직 시작하지 않은(예정, 프리뷰) 경매를 골라 진행 순서와 작품별 진행 시간을 정한다.
 * 만들면 진행자 화면으로 이동한다. 위탁자 확인, 본인 작품 여부, 다른 라이브 중복은 서버가 다시 확인한다.
 */
export default function LiveShowCreatePage() {
  const router = useRouter();
  const member = useAuth((state) => state.member);
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const isSeller = mounted && member?.role === 'CONSIGNOR';

  const [candidates, setCandidates] = useState<Candidate[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 경매 상세 조회에 실패해 목록에서 빠진 경매 수. 고를 경매가 실제로 없는 경우와 구분해 안내한다.
  const [failedLookups, setFailedLookups] = useState(0);
  const [reloadKey, setReloadKey] = useState(0);
  const [liveShowId, setLiveShowId] = useState<number | null>(null);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [scheduledAt, setScheduledAt] = useState(() => localDateTime(new Date(Date.now() + 10 * 60_000)));
  const [picked, setPicked] = useState<Picked[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isSeller) return;
    const request = new AbortController();
    setCandidates(null);
    setLoadError(null);
    setFailedLookups(0);
    (async () => {
      try {
        const [page, { taken, liveShowId: currentLiveId }] = await Promise.all([
          fetchMyArtworks({ size: 100 }, request.signal),
          myActiveShows(member?.id, request.signal),
        ]);
        const withAuction = page.content.filter((artwork) => artwork.auctionId != null);
        const summaries = await Promise.all(
          withAuction.map(async (artwork) => {
            try {
              const auction = await fetchAuctionSummary(artwork.auctionId as number, request.signal);
              return { auction, artistName: artwork.artistName, inShow: taken.has(auction.id) };
            } catch {
              return null; // 한 경매를 못 읽어도 나머지는 고를 수 있게 둔다.
            }
          }),
        );
        if (request.signal.aborted) return;
        setLiveShowId(currentLiveId);
        setFailedLookups(summaries.filter((item) => item == null).length);
        const nextCandidates = summaries.filter(
          (item): item is Candidate =>
            item != null && (item.auction.status === 'SCHEDULED' || item.auction.status === 'PREVIEW'),
        );
        const availableIds = new Set(nextCandidates.filter((item) => !item.inShow).map((item) => item.auction.id));
        // 재조회 후에도 선택 가능한 경매의 순서와 진행 시간은 유지한다.
        setPicked((current) => current.filter((item) => availableIds.has(item.auctionId)));
        setCandidates(nextCandidates);
      } catch (e) {
        if (!request.signal.aborted) setLoadError(errorMessage(e, '내 경매를 불러오지 못했습니다.'));
      }
    })();
    return () => request.abort();
  }, [isSeller, member?.id, reloadKey]);

  const byId = useMemo(() => new Map((candidates ?? []).map((c) => [c.auction.id, c])), [candidates]);

  const reloadCandidates = () => {
    setCandidates(null);
    setError(null);
    setReloadKey((key) => key + 1);
  };

  const toggle = (auctionId: number) => {
    if (byId.get(auctionId)?.inShow) return;
    setError(null);
    setPicked((current) =>
      current.some((p) => p.auctionId === auctionId)
        ? current.filter((p) => p.auctionId !== auctionId)
        : current.length >= MAX_LOTS
          ? current
          : [...current, { auctionId, durationMinutes: String(DEFAULT_DURATION) }],
    );
  };

  const move = (index: number, delta: number) => {
    setPicked((current) => {
      const target = index + delta;
      if (target < 0 || target >= current.length) return current;
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  const setDuration = (auctionId: number, text: string) => {
    const digits = text.replace(/[^0-9]/g, '').slice(0, 2);
    setError(null);
    setPicked((current) => current.map((p) => (p.auctionId === auctionId ? { ...p, durationMinutes: digits } : p)));
  };

  const durationValid = (text: string) => {
    const n = Number(text);
    return text !== '' && Number.isInteger(n) && n >= MIN_DURATION && n <= MAX_DURATION;
  };
  const trimmedTitle = title.trim();
  const problems = [
    !trimmedTitle && '라이브 제목을 입력해 주세요.',
    picked.length === 0 && '진행할 작품을 1개 이상 골라 주세요.',
    picked.some((p) => !durationValid(p.durationMinutes)) &&
      `작품별 진행 시간은 ${MIN_DURATION}~${MAX_DURATION}분으로 정해 주세요.`,
    !scheduledAt && '방송 예정 시각을 정해 주세요.',
  ].filter(Boolean) as string[];

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (submitting || candidates === null) return;
    if (problems.length > 0) {
      setError(problems[0]);
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const show = await createLiveShow({
        title: trimmedTitle,
        description: description.trim() || undefined,
        scheduledAt: `${scheduledAt}:00`,
        lots: picked.map((p) => ({ auctionId: p.auctionId, durationMinutes: Number(p.durationMinutes) })),
      });
      // 만들기 화면을 history에 남기지 않는다. 진행자 화면에서 뒤로 가도 이 폼으로 돌아와 다시 만들지 않게 한다.
      router.replace(`/live/${show.id}/stream`);
    } catch (e) {
      setError(errorMessage(e, '라이브를 만들지 못했습니다.'));
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-white px-5 pb-12 pt-6 text-copy-primary">
      <Link href="/live" className="inline-flex min-h-11 items-center gap-2 text-[13px] font-semibold text-copy-secondary">
        <span aria-hidden="true">‹</span> 라이브 경매
      </Link>
      <h1 className="mt-3 text-[24px] font-extrabold tracking-[-0.04em]">라이브 만들기</h1>
      <p className="mt-1 text-[13px] leading-6 text-copy-secondary">
        한 방송에서 여러 작품을 차례로 진행합니다. 작품 경매가 마감되면 진행자가 다음 작품을 엽니다.
      </p>

      {!mounted ? null : !member ? (
        <div className="mt-8">
          <p className="rounded-[14px] bg-surface-muted p-5 text-[14px]">판매자 계정으로 로그인해 주세요.</p>
          <Link href="/login" className="mt-4 flex h-12 items-center justify-center rounded-[8px] bg-lime-action text-[14px] font-extrabold">
            로그인
          </Link>
        </div>
      ) : !isSeller ? (
        <p role="alert" className="mt-8 rounded-[14px] bg-surface-muted p-5 text-[14px]">
          판매자만 라이브를 만들 수 있습니다.
        </p>
      ) : liveShowId != null ? (
        <div className="mt-8">
          <p role="alert" className="rounded-[14px] bg-surface-muted p-5 text-[14px] leading-6">
            진행 중인 라이브가 있습니다. 방송을 종료한 뒤 새 라이브를 만들 수 있습니다.
          </p>
          <Link
            href={`/live/${liveShowId}/stream`}
            className="mt-4 flex h-12 items-center justify-center rounded-[10px] bg-copy-primary text-[15px] font-bold text-white"
          >
            진행 중인 라이브로 가기
          </Link>
        </div>
      ) : (
        <form onSubmit={handleSubmit} className="mt-6 space-y-6" noValidate>
          <label className="block">
            <span className="text-[13px] font-bold">라이브 제목</span>
            <input
              value={title}
              onChange={(e) => {
                setTitle(e.target.value.slice(0, MAX_TITLE));
                setError(null);
              }}
              maxLength={MAX_TITLE}
              placeholder="예: 2026 K-루키 컬렉션"
              className="mt-2 h-12 w-full rounded-[10px] border border-[#dedfd9] px-4 text-[15px] outline-none focus:border-copy-primary"
            />
          </label>

          <label className="block">
            <span className="text-[13px] font-bold">소개 (선택)</span>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value.slice(0, MAX_DESCRIPTION))}
              maxLength={MAX_DESCRIPTION}
              rows={3}
              className="mt-2 w-full rounded-[10px] border border-[#dedfd9] px-4 py-3 text-[14px] outline-none focus:border-copy-primary"
            />
          </label>

          <label className="block">
            <span className="text-[13px] font-bold">방송 예정 시각</span>
            <input
              type="datetime-local"
              value={scheduledAt}
              onChange={(e) => setScheduledAt(e.target.value)}
              className="mt-2 h-12 w-full rounded-[10px] border border-[#dedfd9] px-4 text-[15px] outline-none focus:border-copy-primary"
            />
          </label>

          <section aria-labelledby="pick-heading">
            <h2 id="pick-heading" className="text-[13px] font-bold">
              진행할 작품 <span className="font-normal text-copy-secondary">경매 상태가 예정·프리뷰인 작품만 고를 수 있어요</span>
            </h2>
            {(loadError || (candidates !== null && failedLookups > 0)) && (
              <div role="alert" className="mt-2 flex items-center gap-3 rounded-[10px] bg-[#fff4e5] p-4 text-[13px] leading-6">
                <p className="min-w-0 flex-1">
                  {loadError ??
                    (candidates?.length === 0
                      ? `경매 ${failedLookups}건의 정보를 불러오지 못했습니다. 고를 수 있는 경매가 있을 수 있으니 다시 불러와 주세요.`
                      : `경매 ${failedLookups}건의 정보를 불러오지 못해 목록에서 뺐습니다. 아래 경매는 그대로 고를 수 있습니다.`)}
                </p>
                <button
                  type="button"
                  onClick={reloadCandidates}
                  disabled={submitting}
                  className="shrink-0 rounded-full border border-copy-primary px-3 py-1.5 text-[12px] font-bold disabled:opacity-40"
                >
                  다시 불러오기
                </button>
              </div>
            )}
            {loadError ? null : candidates === null ? (
              <p className="mt-2 text-[13px] text-copy-secondary">불러오는 중...</p>
            ) : candidates.length === 0 ? (
              failedLookups > 0 ? null : (
                <div className="mt-2 space-y-1 rounded-[10px] bg-surface-muted p-4 text-[13px] leading-6">
                  <p className="font-semibold">고를 수 있는 경매가 없습니다.</p>
                  <p>
                    작품이 승인된 뒤 관리자가 <strong>경매 생성</strong>을 해야 여기에 나타납니다. 작품 승인만으로는 경매가
                    만들어지지 않습니다.
                  </p>
                  <p>
                    경매 상태가 <strong>예정</strong> 또는 <strong>프리뷰</strong>일 때만 고를 수 있고, 진행 중이나 마감된
                    경매는 넣을 수 없습니다. 라이브에 넣은 작품의 입찰은 방송 중 진행자가 그 작품 차례를 열 때 시작됩니다.
                  </p>
                </div>
              )
            ) : (
              <ul className="mt-2 space-y-2">
                {candidates.map(({ auction, artistName, inShow }) => {
                  const order = picked.findIndex((p) => p.auctionId === auction.id);
                  return (
                    <li key={auction.id}>
                      <button
                        type="button"
                        onClick={() => toggle(auction.id)}
                        aria-pressed={order >= 0}
                        disabled={inShow}
                        className={`flex w-full items-center gap-3 rounded-[12px] border p-2.5 text-left ${
                          order >= 0 ? 'border-copy-primary bg-surface-muted' : 'border-[#e3e4de]'
                        } disabled:opacity-50`}
                      >
                        <span className="h-12 w-12 shrink-0 overflow-hidden rounded-[8px] bg-gradient-to-br from-[#9fd8d2] to-[#8ea6f5]">
                          {auction.imageUrl && <img src={auction.imageUrl} alt="" className="h-full w-full object-cover" />}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-[14px] font-bold">{auction.title}</span>
                          <span className="block truncate text-[12px] text-copy-secondary">
                            {inShow
                              ? '다른 라이브에 편성됨'
                              : [PICKABLE_AUCTION_LABELS[auction.status], artistName, `시작가 ${formatWon(auction.startPrice)}`]
                                  .filter(Boolean)
                                  .join(' · ')}
                          </span>
                        </span>
                        <span
                          className={`grid h-7 w-7 shrink-0 place-items-center rounded-full text-[12px] font-bold ${
                            order >= 0 ? 'bg-copy-primary text-white' : 'border border-[#dedfd9]'
                          }`}
                        >
                          {order >= 0 ? order + 1 : ''}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          {picked.length > 0 && (
            <section aria-labelledby="order-heading">
              <h2 id="order-heading" className="text-[13px] font-bold">
                진행 순서와 시간
              </h2>
              <ol className="mt-2 space-y-2">
                {picked.map((p, index) => {
                  const item = byId.get(p.auctionId);
                  const valid = durationValid(p.durationMinutes);
                  return (
                    <li key={p.auctionId} className="flex items-center gap-2 rounded-[12px] bg-surface-muted px-3 py-2.5">
                      <span className="w-6 text-[13px] font-bold tabular-nums">{String(index + 1).padStart(2, '0')}</span>
                      <span className="min-w-0 flex-1 truncate text-[13px] font-semibold">
                        {item?.auction.title ?? `경매 #${p.auctionId}`}
                      </span>
                      <label className="flex items-center gap-1 text-[12px]">
                        <input
                          value={p.durationMinutes}
                          onChange={(e) => setDuration(p.auctionId, e.target.value)}
                          inputMode="numeric"
                          aria-label={`${index + 1}번 작품 진행 시간(분)`}
                          aria-invalid={!valid}
                          className={`h-9 w-12 rounded-[8px] border bg-white text-center text-[14px] tabular-nums outline-none ${
                            valid ? 'border-[#dedfd9]' : 'border-[#e0443e]'
                          }`}
                        />
                        분
                      </label>
                      <button
                        type="button"
                        onClick={() => move(index, -1)}
                        disabled={index === 0}
                        aria-label={`${index + 1}번 작품 앞으로`}
                        className="grid h-9 w-8 place-items-center rounded-[8px] text-[16px] disabled:opacity-25"
                      >
                        ↑
                      </button>
                      <button
                        type="button"
                        onClick={() => move(index, 1)}
                        disabled={index === picked.length - 1}
                        aria-label={`${index + 1}번 작품 뒤로`}
                        className="grid h-9 w-8 place-items-center rounded-[8px] text-[16px] disabled:opacity-25"
                      >
                        ↓
                      </button>
                    </li>
                  );
                })}
              </ol>
              <p className="mt-2 text-[11px] text-copy-secondary">
                작품마다 {MIN_DURATION}~{MAX_DURATION}분. 마감 30초 이내 입찰이 들어오면 30초씩 연장됩니다.
              </p>
            </section>
          )}

          {error && (
            <p role="alert" className="rounded-[10px] bg-[#fff3f2] px-4 py-3 text-[13px] font-semibold text-[#e0443e]">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting || candidates === null}
            className="h-12 w-full rounded-[10px] bg-copy-primary text-[15px] font-bold text-white disabled:opacity-40"
          >
            {submitting ? '만드는 중...' : `라이브 만들기${picked.length ? ` (작품 ${picked.length}점)` : ''}`}
          </button>
        </form>
      )}
    </div>
  );
}
