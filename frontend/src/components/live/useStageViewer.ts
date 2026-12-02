"use client";

import { useEffect, useRef, useState } from "react";
import type { Stage as IvsStage, StageParticipantInfo, StageStream } from "amazon-ivs-web-broadcast";
import type { StageToken } from "@/types";

/**
 * IVS 스테이지에 시청자(SUBSCRIBE)로 들어가 진행자 영상을 videoRef에 붙인다.
 * active가 true일 때만 참여하고, false가 되거나 화면을 떠나면 스테이지에서 나간다.
 */
export function useStageViewer(issueToken: () => Promise<StageToken>, active: boolean, key: string | number) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  const [disconnected, setDisconnected] = useState(false);
  const issueTokenRef = useRef(issueToken);
  issueTokenRef.current = issueToken;

  useEffect(() => {
    if (!active) {
      setPlaying(false);
      return;
    }
    let cancelled = false;
    let stage: IvsStage | null = null;
    const video = videoRef.current;
    setFailed(false);
    setDisconnected(false);

    const join = async () => {
      try {
        const { token } = await issueTokenRef.current();
        if (cancelled) return;
        const { Stage, SubscribeType, StageEvents } = await import("amazon-ivs-web-broadcast");
        if (cancelled) return;

        // 보낼 영상은 없고 진행자의 화면과 음성만 받는다.
        const strategy = {
          stageStreamsToPublish: () => [],
          shouldPublishParticipant: () => false,
          shouldSubscribeToParticipant: () => SubscribeType.AUDIO_VIDEO,
        };
        stage = new Stage(token, strategy);

        stage.on(
          StageEvents.STAGE_PARTICIPANT_STREAMS_ADDED,
          (participant: StageParticipantInfo, streams: StageStream[]) => {
            if (participant.isLocal || cancelled) return;
            const mediaStream = new MediaStream(streams.map((s) => s.mediaStreamTrack));
            if (video) {
              video.srcObject = mediaStream;
              video.play().catch(() => {});
            }
            setPlaying(true);
            setDisconnected(false);
          },
        );
        stage.on(StageEvents.STAGE_CONNECTION_STATE_CHANGED, (state: string) => {
          if (cancelled) return;
          if (state === "disconnected") {
            setPlaying(false);
            setDisconnected(true);
          }
        });

        await stage.join();
      } catch {
        if (!cancelled) setFailed(true);
      }
    };

    void join();

    return () => {
      cancelled = true;
      stage?.leave();
      stage = null;
      if (video) video.srcObject = null;
      setPlaying(false);
    };
  }, [active, key]);

  return { videoRef, playing, failed, disconnected };
}
