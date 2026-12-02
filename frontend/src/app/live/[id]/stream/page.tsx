"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { Stage as IvsStage } from "amazon-ivs-web-broadcast";
import { endLiveShow, errorMessage, issueLiveShowToken, openNextLot, startLiveShow } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import LiveBidBar from "@/components/live/LiveBidBar";
import LiveChat from "@/components/live/LiveChat";
import LivePortraitShell, { LiveBadge, LiveScrim } from "@/components/live/LivePortraitShell";
import { lotLabel } from "@/components/live/lotLabel";
import { useLiveShow } from "@/components/live/useLiveShow";

// 쇼츠처럼 세로(9:16)로 찍는다. ideal이라 카메라가 못 맞추면 가까운 값으로 열리고, 화면은 object-cover로 채운다.
const PORTRAIT_VIDEO: MediaTrackConstraints = {
  width: { ideal: 720 },
  height: { ideal: 1280 },
  aspectRatio: { ideal: 9 / 16 },
};

class NotPublisherError extends Error {
  constructor() {
    super("이 라이브의 진행자로 확인되지 않았습니다.");
  }
}

/**
 * 라이브 편성 진행자 화면. 방송을 시작하고, 작품 경매가 마감되면 다음 작품을 열고, 방송을 끝낸다.
 * 진행자 확인은 서버가 한다. 화면은 진행자가 아니면 조작 버튼을 숨길 뿐이다.
 */
export default function LiveShowStreamPage() {
  const params = useParams<{ id: string }>();
  const showId = Number(params.id);
  const { show, setShow, currentLot, loadFailed, notFound, reload } = useLiveShow(showId);
  const member = useAuth((state) => state.member);

  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [showShare, setShowShare] = useState(false);

  const videoRef = useRef<HTMLVideoElement>(null);
  const stageRef = useRef<IvsStage | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);

  const isHost = mounted && member != null && show != null && member.id === show.hostId;
  const isLive = show?.status === "LIVE";
  const nextLot = show?.lots.find((lot) => lot.status === "WAITING") ?? null;
  const watchUrl = typeof window !== "undefined" ? `${window.location.origin}/live/${showId}` : "";

  const stopCamera = () => {
    mediaStreamRef.current?.getTracks().forEach((track) => track.stop());
    mediaStreamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };

  const leaveStage = () => {
    stageRef.current?.leave();
    stageRef.current = null;
    stopCamera();
    setPublishing(false);
  };

  // 카메라와 마이크는 버튼을 누른 뒤에 연다.
  const openCamera = async () => {
    if (mediaStreamRef.current) return mediaStreamRef.current;
    const mediaStream = await navigator.mediaDevices.getUserMedia({ video: PORTRAIT_VIDEO, audio: true });
    mediaStreamRef.current = mediaStream;
    if (videoRef.current) videoRef.current.srcObject = mediaStream;
    return mediaStream;
  };

  const joinAsPublisher = async (mediaStream: MediaStream) => {
    const { Stage, LocalStageStream, SubscribeType } = await import("amazon-ivs-web-broadcast");
    const localVideo = new LocalStageStream(mediaStream.getVideoTracks()[0]);
    const localAudio = new LocalStageStream(mediaStream.getAudioTracks()[0]);
    const { token, role } = await issueLiveShowToken(showId);
    if (role !== "PUBLISH") throw new NotPublisherError();

    const stage = new Stage(token, {
      stageStreamsToPublish: () => [localVideo, localAudio],
      shouldPublishParticipant: () => true,
      shouldSubscribeToParticipant: () => SubscribeType.NONE,
    });
    stageRef.current = stage;
    await stage.join();
    setPublishing(true);
  };

  // 카메라 권한, 진행자 확인, 서버 오류를 사람이 읽을 문구로 바꾼다.
  const describeError = (e: unknown, fallback: string) => {
    if (e instanceof DOMException && (e.name === "NotAllowedError" || e.name === "SecurityError")) {
      return "카메라와 마이크 권한을 허용해 주세요.";
    }
    if (e instanceof DOMException && e.name === "NotFoundError") return "사용할 수 있는 카메라나 마이크가 없습니다.";
    if (e instanceof NotPublisherError) return e.message;
    return errorMessage(e, fallback);
  };

  const handleStart = async () => {
    setBusy(true);
    setError(null);
    try {
      // 카메라를 먼저 열어, 권한이 없으면 방송(유료 스테이지)을 만들지 않는다.
      const mediaStream = await openCamera();
      const started = await startLiveShow(showId);
      setShow(started);
      await joinAsPublisher(mediaStream);
    } catch (e) {
      setError(describeError(e, "방송 시작에 실패했습니다."));
      if (!stageRef.current) stopCamera();
      void reload();
    } finally {
      setBusy(false);
    }
  };

  // 이미 방송 중인 라이브에 다시 들어왔을 때(새로고침 등) 송출만 다시 연결한다.
  const handleRejoin = async () => {
    setBusy(true);
    setError(null);
    try {
      await joinAsPublisher(await openCamera());
    } catch (e) {
      setError(describeError(e, "송출을 다시 연결하지 못했습니다."));
      if (!stageRef.current) stopCamera();
    } finally {
      setBusy(false);
    }
  };

  const handleNext = async () => {
    setBusy(true);
    setError(null);
    try {
      setShow(await openNextLot(showId));
    } catch (e) {
      setError(errorMessage(e, "다음 작품을 열지 못했습니다."));
      void reload();
    } finally {
      setBusy(false);
    }
  };

  const handleEnd = async () => {
    setBusy(true);
    setError(null);
    try {
      setShow(await endLiveShow(showId));
      leaveStage();
      setShowShare(false);
    } catch (e) {
      setError(errorMessage(e, "방송 종료에 실패했습니다."));
    } finally {
      setBusy(false);
    }
  };

  // 화면을 떠나면 카메라와 스테이지 연결을 정리한다.
  useEffect(() => {
    return () => leaveStage();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const statusText = notFound
    ? "라이브를 찾을 수 없습니다."
    : loadFailed && !show
      ? "라이브 정보를 불러오지 못했습니다."
      : !show || !mounted
        ? "불러오는 중..."
        : !member
          ? "로그인한 진행자만 송출할 수 있습니다."
          : !isHost
            ? "이 라이브의 진행자만 송출할 수 있습니다."
            : show.status === "ENDED"
              ? "방송을 종료했습니다."
              : show.status === "SCHEDULED"
                ? "세로 화면으로 송출됩니다. 휴대폰을 세워서 시작하세요."
                : publishing
                  ? null
                  : "방송 중입니다. 송출을 다시 연결하세요.";

  return (
    <LivePortraitShell>
      <video ref={videoRef} autoPlay muted playsInline className="absolute inset-0 h-full w-full object-cover" />
      <LiveScrim />

      <div className="absolute inset-x-0 top-0 flex items-center gap-3 px-4 pt-[max(14px,env(safe-area-inset-top))]">
        <Link href="/live" aria-label="라이브 목록으로" className="-ml-1 grid h-9 w-9 place-items-center rounded-full bg-black/30">
          <svg viewBox="0 0 24 24" aria-hidden="true" className="h-5 w-5">
            <path d="m15 5-7 7 7 7" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </Link>
        <LiveBadge live={isLive && publishing} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-semibold">{show?.title ?? "라이브"}</p>
          {show && <p className="truncate text-[11px] text-white/70">{lotLabel(currentLot, show.lots.length)}</p>}
        </div>
        {isHost && isLive && (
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
              onClick={handleEnd}
              disabled={busy}
              className="rounded-full bg-[#e0443e] px-3 py-1.5 text-xs font-semibold disabled:opacity-40"
            >
              종료
            </button>
          </>
        )}
      </div>

      {isHost && isLive && showShare && (
        <div className="absolute inset-x-4 top-[72px] rounded-2xl bg-black/70 p-4 text-sm backdrop-blur">
          <p className="font-semibold">시청 링크</p>
          <a href={watchUrl} target="_blank" rel="noreferrer" className="break-all text-lime-soft underline">
            {watchUrl}
          </a>
        </div>
      )}

      {statusText && (
        <div className="absolute inset-x-6 top-1/3 flex flex-col items-center gap-4 text-center">
          <p className="text-sm text-white/80">{statusText}</p>
          {isHost && show?.status === "SCHEDULED" && (
            <button type="button" onClick={handleStart} disabled={busy} className="btn-primary">
              {busy ? "준비 중..." : "방송 시작"}
            </button>
          )}
          {isHost && isLive && !publishing && (
            <button type="button" onClick={handleRejoin} disabled={busy} className="btn-primary">
              {busy ? "연결 중..." : "송출 다시 연결"}
            </button>
          )}
          {show && !isHost && mounted && (
            <Link href={`/live/${show.id}`} className="text-sm font-semibold text-lime-soft underline">
              시청 화면으로 가기
            </Link>
          )}
        </div>
      )}

      {error && (
        <p role="alert" className="absolute inset-x-4 top-[72px] rounded-xl bg-[#e0443e]/90 px-4 py-2.5 text-center text-sm">
          {error}
        </p>
      )}

      {/* 진행자도 같은 채팅에 참여한다. 채팅은 방송 중에만 보낼 수 있다. */}
      {isHost && isLive && show && (
        <LiveChat
          channel={{ kind: "show", id: show.id }}
          above={
            <>
              <div className="mb-2 flex items-center gap-2 rounded-2xl bg-black/55 px-3 py-2.5 backdrop-blur">
                <p className="min-w-0 flex-1 truncate text-xs text-white/80">
                  {nextLot
                    ? `다음 ${String(nextLot.lotNo).padStart(2, "0")} · ${nextLot.artworkTitle ?? `경매 #${nextLot.auctionId}`}`
                    : "남은 작품이 없습니다."}
                </p>
                <button
                  type="button"
                  onClick={handleNext}
                  disabled={busy || !nextLot}
                  className="shrink-0 rounded-full bg-lime-highlight px-3.5 py-1.5 text-xs font-bold text-copy-primary disabled:opacity-40"
                >
                  {currentLot ? "다음 작품 열기" : "첫 작품 열기"}
                </button>
              </div>
              {currentLot && <LiveBidBar key={currentLot.auctionId} auctionId={currentLot.auctionId} readOnly />}
            </>
          }
        />
      )}
    </LivePortraitShell>
  );
}
