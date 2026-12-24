"use client";

import { useEffect, useRef } from "react";
import type { Stage as IvsStage } from "amazon-ivs-web-broadcast";
import type { StageToken } from "@/types";
import { errorMessage } from "@/lib/api";

const PORTRAIT_VIDEO: MediaTrackConstraints = {
  width: { ideal: 720 },
  height: { ideal: 1280 },
  aspectRatio: { ideal: 9 / 16 },
};
const JOIN_TIMEOUT_MS = 20_000;

class PublisherFailure extends Error {}

async function waitForJoin(stage: IvsStage, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  let timer: number | undefined;
  let abort: (() => void) | undefined;
  try {
    const interruption = new Promise<never>((_, reject) => {
      abort = () => reject(new DOMException("송출 화면을 떠났습니다.", "AbortError"));
      signal.addEventListener("abort", abort, { once: true });
      timer = window.setTimeout(() => reject(new PublisherFailure("송출 연결 시간이 초과되었습니다.")), JOIN_TIMEOUT_MS);
    });
    await Promise.race([stage.join(), interruption]);
  } finally {
    window.clearTimeout(timer);
    if (abort) signal.removeEventListener("abort", abort);
  }
}

/** 한 번의 송출 시도가 소유한 자원만 정리한다. 지연 응답은 새 시도의 자원을 건드리지 않는다. */
function createAttempt(video: HTMLVideoElement | null) {
  const controller = new AbortController();
  const { signal } = controller;
  let media: MediaStream | null = null;
  let stage: IvsStage | null = null;

  const release = () => {
    try {
      stage?.leave();
    } catch {
      // 연결에 실패한 스테이지에서도 카메라와 마이크는 해제한다.
    } finally {
      stage = null;
      media?.getTracks().forEach((track) => track.stop());
      if (video && video.srcObject === media) video.srcObject = null;
      media = null;
    }
  };

  return {
    signal,
    async open() {
      if (!navigator.mediaDevices?.getUserMedia) throw new PublisherFailure("카메라와 마이크를 사용할 수 없습니다.");
      const stream = await navigator.mediaDevices.getUserMedia({ video: PORTRAIT_VIDEO, audio: true });
      if (signal.aborted) {
        stream.getTracks().forEach((track) => track.stop());
        signal.throwIfAborted();
      }
      media = stream;
      if (video) video.srcObject = stream;
    },
    async join(issueToken: () => Promise<StageToken>) {
      signal.throwIfAborted();
      let issued: StageToken;
      try {
        issued = await issueToken();
      } catch (error) {
        throw new PublisherFailure(errorMessage(error, "송출 참여 토큰을 발급받지 못했습니다."));
      }
      signal.throwIfAborted();
      const { token, role } = issued;
      if (role !== "PUBLISH") throw new PublisherFailure("방송 진행자로 확인되지 않았습니다.");
      const { Stage, LocalStageStream, SubscribeType } = await import("amazon-ivs-web-broadcast");
      signal.throwIfAborted();
      if (!media) throw new Error("송출 미디어를 찾을 수 없습니다.");
      const streams = media.getTracks().map((track) => new LocalStageStream(track));
      try {
        stage = new Stage(token, {
          stageStreamsToPublish: () => streams,
          shouldPublishParticipant: () => true,
          shouldSubscribeToParticipant: () => SubscribeType.NONE,
        });
        await waitForJoin(stage, signal);
      } catch (error) {
        if (error instanceof PublisherFailure) throw error;
        throw new PublisherFailure("IVS 송출 연결에 실패했습니다.");
      }
      signal.throwIfAborted();
    },
    release,
    stop() {
      controller.abort();
      release();
    },
  };
}

export function useStagePublisher(key: string | number) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const attemptRef = useRef<ReturnType<typeof createAttempt> | null>(null);

  useEffect(() => () => attemptRef.current?.stop(), [key]);

  return {
    videoRef,
    begin() {
      attemptRef.current?.stop();
      const attempt = createAttempt(videoRef.current);
      attemptRef.current = attempt;
      return attempt;
    },
    stop() {
      attemptRef.current?.stop();
      attemptRef.current = null;
    },
  };
}

export function publisherError(error: unknown, fallback: string): string {
  if (error instanceof PublisherFailure) return error.message;
  if (error instanceof DOMException && ["NotAllowedError", "SecurityError"].includes(error.name)) {
    return "카메라와 마이크 권한을 허용해 주세요.";
  }
  if (error instanceof DOMException && error.name === "NotFoundError") return "사용할 수 있는 카메라나 마이크가 없습니다.";
  return errorMessage(error, fallback);
}
