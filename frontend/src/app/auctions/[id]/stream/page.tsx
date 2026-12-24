"use client";
// Next.js는 기본적으로 서버에서 렌더링하는 컴포넌트인데, 여기선 버튼 클릭·상태(useState) 같은
// 브라우저 상호작용이 필요하니까 맨 위에 "use client"를 붙여서 "이 파일은 브라우저에서 실행되는 컴포넌트다"라고 선언해야 함.

import { useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { endStream, endStreamAttempt, fetchStream, issueStageToken, qrCodeUrl, startStream } from "@/lib/api";
import LiveBidBar from "@/components/live/LiveBidBar";
import LiveChat from "@/components/live/LiveChat";
import EndLiveConfirmDialog from "@/components/live/EndLiveConfirmDialog";
import LivePortraitShell,{ LiveBadge, LiveScrim } from "@/components/live/LivePortraitShell";
import type { Livestream } from "@/types";
import { publisherError, useStagePublisher } from "@/components/live/useStagePublisher";

export default function StreamManagePage() {
  // URL이 /auctions/1/stream 이면 params.id === "1" (문자열)이 들어옴.
  const { id } = useParams<{ id: string }>();
  return <StreamManage key={id} auctionId={Number(id)} />;
}

function StreamManage({ auctionId }: { auctionId: number }) {
  const router = useRouter();

  const [stream, setStream] = useState<Livestream | null>(null);
  const [loading, setLoading] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showShare, setShowShare] = useState(false);
  // 종료 확인 창. end: 종료 버튼(이 화면에 남는다), leave: 상단 뒤로 버튼(종료 후 경매 화면으로 간다)
  const [endConfirm, setEndConfirm] = useState<"end" | "leave" | null>(null);

  const { videoRef, begin, stop } = useStagePublisher(auctionId);

  const isLive = stream?.status === "LIVE";
  const watchUrl =
    typeof window !== "undefined" ? `${window.location.origin}/auctions/${auctionId}/watch` : "";

  const leaveStage = () => {
    stop();
    setPublishing(false);
  };

  const handleStart = async () => {
    if (loading) return;
    setLoading(true);
    setError(null);
    const attempt = begin();
    let started: Livestream | null = null;
    try {
      await attempt.open();
      attempt.signal.throwIfAborted();
      started = await startStream(auctionId);
      if (!attempt.signal.aborted) setStream(started);
      await attempt.join(() => issueStageToken(auctionId));
      setPublishing(true);
    } catch (e) {
      attempt.release();
      const message = publisherError(e, "방송 시작에 실패했습니다.");
      if (started) {
        try {
          if (!started.sessionId) throw new Error("방송 실행 식별자를 확인하지 못했습니다.");
          await endStreamAttempt(auctionId, started.sessionId);
          if (!attempt.signal.aborted) {
            setStream({ ...started, status: "ENDED" });
            setError(`${message} 방송을 종료했습니다. 다시 시작해 주세요.`);
          }
        } catch {
          if (!attempt.signal.aborted) {
            setError(`${message} 방송 종료를 확인하지 못했습니다. 종료 버튼으로 다시 시도해 주세요.`);
            try {
              const latest = await fetchStream(auctionId);
              if (!attempt.signal.aborted) {
                if (started.sessionId && latest.sessionId !== started.sessionId) {
                  setStream(latest);
                  setError(`${message} 방송이 변경되었습니다. 현재 방송 상태를 확인해 주세요.`);
                  return;
                }
                setStream(latest);
                if (latest.status === "ENDED") {
                  setError(`${message} 방송을 종료했습니다. 다시 시작해 주세요.`);
                }
              }
            } catch { /* 마지막으로 확인한 상태에서 종료 재시도를 제공한다. */ }
          }
        }
      } else if (!attempt.signal.aborted) {
        setError(message);
        try {
          const latest = await fetchStream(auctionId);
          if (!attempt.signal.aborted) setStream(latest);
        } catch { /* 시작 실패 안내를 유지한다. */ }
      }
    } finally {
      if (!attempt.signal.aborted) setLoading(false);
    }
  };

  // 확인 창에서 종료를 눌렀을 때만 종료 API를 부른다.
  // 종료가 성공한 뒤에 송출을 끊는다. 실패하면 방송이 계속되므로 송출도 그대로 둔다.
  const handleConfirmEnd = async () => {
    const target = endConfirm;
    setLoading(true);
    setError(null);
    try {
      if (stream?.sessionId) await endStreamAttempt(auctionId, stream.sessionId);
      else await endStream(auctionId);
    } catch (e: any) {
      setError(e.response?.data?.message ?? "방송 종료에 실패했습니다.");
      setEndConfirm(null);
      setLoading(false);
      return;
    }
    leaveStage();
    if (target === "leave") {
      router.push(`/auctions/${auctionId}`);
      return;
    }
    setStream((prev) => (prev ? { ...prev, status: "ENDED" } : prev));
    setShowShare(false);
    setEndConfirm(null);
    setLoading(false);
  };

  return (
    <LivePortraitShell>
      <video ref={videoRef} autoPlay muted playsInline className="absolute inset-0 h-full w-full object-cover" />
      <LiveScrim />

      <div className="absolute inset-x-0 top-0 flex items-center gap-3 px-4 pt-[max(14px,env(safe-area-inset-top))]">
        {/* 방송 중에 나가면 방송이 끝나므로 먼저 확인한다. */}
        {isLive ? (
          <button
            type="button"
            onClick={() => setEndConfirm("leave")}
            aria-label="경매로 돌아가기"
            className="-ml-1 grid h-9 w-9 place-items-center rounded-full bg-black/30"
          >
            <BackIcon />
          </button>
        ) : (
          <Link
            href={`/auctions/${auctionId}`}
            aria-label="경매로 돌아가기"
            className="-ml-1 grid h-9 w-9 place-items-center rounded-full bg-black/30"
          >
            <BackIcon />
          </Link>
        )}
        <LiveBadge live={isLive && publishing} />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">경매 #{auctionId} 방송</p>
        {isLive && (
          <>
            <button
              type="button"
              onClick={() => setShowShare((value) => !value)}
              className="rounded-full bg-black/40 px-3 py-1.5 text-xs font-semibold"
            >
              공유
            </button>
            <button
              type="button"
              onClick={() => setEndConfirm("end")}
              disabled={loading}
              className="rounded-full bg-[#e0443e] px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              종료
            </button>
          </>
        )}
      </div>

      {isLive && showShare && (
        <div className="absolute inset-x-4 top-[72px] rounded-2xl bg-black/70 p-4 text-sm backdrop-blur">
          <p className="font-semibold">참여자 시청 링크</p>
          <a href={watchUrl} target="_blank" className="break-all text-[#d6fa76] underline">
            {watchUrl}
          </a>
          <img src={qrCodeUrl(auctionId)} alt="시청 페이지 QR 코드" className="mt-3 rounded bg-white p-2" width={140} height={140} />
        </div>
      )}

      {isLive && !publishing && (
        <p role="status" className="absolute inset-x-6 top-1/3 text-center text-sm">
          {loading ? "송출 연결 중..." : "송출이 연결되지 않았습니다. 방송 종료 후 다시 시작해 주세요."}
        </p>
      )}

      {!isLive && (
        <div className="absolute inset-x-6 top-1/2 flex -translate-y-1/2 flex-col items-center gap-4 text-center">
          <p className="text-sm text-white/80">
            {stream?.status === "ENDED" ? "방송을 종료했습니다." : "세로 화면으로 송출됩니다. 휴대폰을 세워서 시작하세요."}
          </p>
          <button onClick={handleStart} disabled={loading} className="btn-primary">
            {loading ? "준비 중..." : "방송 시작"}
          </button>
        </div>
      )}

      {error && (
        <p role="alert" className="absolute inset-x-4 top-[72px] rounded-xl bg-[#e0443e]/90 px-4 py-2.5 text-center text-sm">
          {error}
        </p>
      )}

      {/* 진행자도 같은 채팅에 참여한다. 방송 중에만 보낼 수 있어서 방송 중일 때만 띄운다. */}
      {isLive && <LiveChat channel={{ kind: "auction", id: auctionId }} above={<LiveBidBar auctionId={auctionId} readOnly />} />}

      {isLive && endConfirm && (
        <EndLiveConfirmDialog
          description={
            endConfirm === "leave"
              ? "이 화면을 나가면 방송이 종료됩니다. 경매 입찰은 방송과 관계없이 마감 시각까지 계속됩니다."
              : "종료하면 시청자 화면에서도 방송이 끝납니다. 경매 입찰은 방송과 관계없이 마감 시각까지 계속됩니다."
          }
          confirmLabel={endConfirm === "leave" ? "종료하고 나가기" : "종료"}
          busy={loading}
          onCancel={() => setEndConfirm(null)}
          onConfirm={handleConfirmEnd}
        />
      )}
    </LivePortraitShell>
  );
}

function BackIcon() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
      <path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
