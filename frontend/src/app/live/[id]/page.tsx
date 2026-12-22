"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { issueLiveShowToken } from "@/lib/api";
import LiveBidBar from "@/components/live/LiveBidBar";
import LiveChat from "@/components/live/LiveChat";
import LiveLotTabs from "@/components/live/LiveLotTabs";
import LivePortraitShell, { LiveBadge, LiveScrim } from "@/components/live/LivePortraitShell";
import { lotLabel } from "@/components/live/lotLabel";
import { useLiveShow } from "@/components/live/useLiveShow";
import { useStageViewer } from "@/components/live/useStageViewer";

/** 라이브 편성 시청 화면. 영상 위에 작품 차례 탭, 고른 작품의 카드와 입찰 시트, 채팅을 겹친다. */
export default function LiveShowWatchPage() {
  const params = useParams<{ id: string }>();
  const showId = Number(params.id);
  const { show, currentLot, isEnded, isCanceled, loadFailed, notFound } = useLiveShow(showId);

  const isLive = show?.status === "LIVE";
  const hostReconnecting = isLive && show?.hostReconnecting === true;
  const issueToken = useCallback(() => issueLiveShowToken(showId), [showId]);
  const { videoRef, playing, failed, disconnected } = useStageViewer(issueToken, isLive, showId);
  // 소리가 켜진 영상은 브라우저가 자동 재생을 막는다. 음소거로 시작하고 버튼으로 켠다.
  const [muted, setMuted] = useState(true);

  // 진행자가 다음 작품을 열면 그 작품으로 탭을 옮긴다. 그 전에는 시청자가 다른 작품을 골라 볼 수 있다.
  const [selectedLotId, setSelectedLotId] = useState<number | null>(null);
  const currentLotId = show?.currentLotId ?? null;
  const firstLotId = show?.lots[0]?.lotId ?? null;
  useEffect(() => {
    setSelectedLotId(currentLotId ?? firstLotId);
  }, [currentLotId, firstLotId]);
  const selectedLot = show?.lots.find((lot) => lot.lotId === selectedLotId) ?? currentLot ?? show?.lots[0] ?? null;

  const statusText = isCanceled
    ? "라이브 예약이 취소됐어요"
    : isEnded
    ? "방송이 종료됐어요"
    : notFound
      ? "라이브를 찾을 수 없습니다."
      : loadFailed && !show
        ? "라이브 정보를 불러오지 못했습니다."
        : !show
          ? "불러오는 중..."
          : show.status === "SCHEDULED"
            ? "아직 방송이 시작되지 않았습니다."
            : failed
              ? "방송에 연결하지 못했습니다."
              : disconnected
                ? "방송 연결이 끊어졌습니다."
                : "연결 중...";

  return (
    <LivePortraitShell>
      {/* 송출 영상이 가로여도 가운데를 잘라 세로 화면을 꽉 채운다. */}
      <video ref={videoRef} autoPlay muted={muted} playsInline className="absolute inset-0 h-full w-full object-cover" />
      <LiveScrim />

      <div className="absolute inset-x-0 top-0 flex items-center gap-3 px-4 pt-[max(14px,env(safe-area-inset-top))]">
        <Link href="/live" aria-label="라이브 목록으로" className="-ml-1 grid h-9 w-9 place-items-center rounded-full bg-black/30">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
            <path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <LiveBadge live={isLive && playing && !hostReconnecting} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{show?.title ?? "라이브"}</p>
          {show && (
            <p className="truncate text-[11px] text-white/70">
              {[show.hostNickname, lotLabel(currentLot, show.lots.length)].filter(Boolean).join(" · ")}
            </p>
          )}
        </div>
        {isLive && playing && (
          <button
            type="button"
            onClick={() => setMuted((value) => !value)}
            className="rounded-full bg-black/40 px-3 py-1.5 text-xs font-semibold"
          >
            {muted ? "소리 켜기" : "소리 끄기"}
          </button>
        )}
      </div>

      {hostReconnecting ? (
        <p role="status" className="absolute inset-x-6 top-1/3 rounded-xl bg-black/70 p-3 text-center text-sm">
          진행자가 다시 연결 중이에요.
        </p>
      ) : (
        // 재연결 중이 아니면 develop(#126)의 조건 그대로: 방송 중이 아니거나 영상이 안 나올 때 상태 문구를 보여 준다.
        (!isLive || !playing) && (
          <p role="status" className="absolute inset-x-6 top-1/3 text-center text-sm text-white/80">{statusText}</p>
        )
      )}

      {show && !isCanceled && (
        <LiveChat
          channel={{ kind: "show", id: show.id }}
          // 서버는 방송 중(LIVE)에만 채팅을 받는다. 시작 전에는 대화 조회, 채팅 구독, 입력창을 모두 만들지 않고
          // 상태 SSE(useLiveShow)로 시작을 받으면 그때 연다. 종료되면 채팅만 닫고 작품 영역은 남긴다.
          enabled={isLive}
          above={
            <>
              <LiveLotTabs
                lots={show.lots}
                selectedLotId={selectedLot?.lotId ?? null}
                currentLotId={show.currentLotId}
                onSelect={setSelectedLotId}
              />
              {selectedLot && <LiveBidBar key={selectedLot.auctionId} auctionId={selectedLot.auctionId} />}
            </>
          }
        />
      )}
    </LivePortraitShell>
  );
}
