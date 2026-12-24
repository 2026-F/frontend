"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { cancelLiveShow, fetchLiveShow, subscribeLiveShow } from "@/lib/api";
import type { LiveShowDetail, LiveShowState } from "@/types";

function applyShowState(show: LiveShowDetail, state: LiveShowState): LiveShowDetail {
  return {
    ...show,
    status: state.status,
    // 진행자 재연결 대기 여부도 SSE로 받은 즉시 반영한다(상세 재조회를 기다리지 않음).
    hostReconnecting: state.hostReconnecting,
    currentLotId: state.currentLotId,
    lots: state.canceled ? [] : state.currentLot
      ? show.lots.map((lot) => (lot.lotId === state.currentLot?.lotId ? state.currentLot : lot))
      : show.lots,
  };
}

/**
 * 라이브 편성 정보와 실시간 상태. 처음에 상세를 불러오고, SSE show-state가 오면 상세를 다시 받는다.
 * show-state는 방송, 진행자 연결, 작품 차례가 바뀔 때 받는다.
 * 작품 경매가 마감돼 Lot이 DONE이 되는 것은 show-state로 오지 않는다. 필요하면 reload를 부른다.
 */
export function useLiveShow(showId: number) {
  const [show, setShow] = useState<LiveShowDetail | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [notFound, setNotFound] = useState(false);
  // 상세 조회가 여러 번 겹치면 마지막 요청의 응답만 반영한다(늦게 도착한 이전 응답이 최신 상태를 덮지 않게).
  const latestRequest = useRef(0);
  const detailRequest = useRef<AbortController | null>(null);
  const [endedEvent, setEndedEvent] = useState<LiveShowState | null>(null);

  const reload = useCallback(
    async (signal?: AbortSignal) => {
      const requestId = ++latestRequest.current;
      try {
        const detail = await fetchLiveShow(showId, signal);
        if (signal?.aborted || requestId !== latestRequest.current) return;
        setShow((current) => {
          if (detail.status === "ENDED") return detail;
          // 종료 이벤트보다 늦게 도착한 상세 응답으로 방송을 다시 열지 않는다.
          if (current?.id === detail.id && current.status === "ENDED") return current;
          return detail;
        });
        setLoadFailed(false);
        setNotFound(false);
      } catch (error: any) {
        if (signal?.aborted || requestId !== latestRequest.current) return;
        if (error?.response?.status === 404) setNotFound(true);
        else setLoadFailed(true);
      }
    },
    [showId],
  );

  useEffect(() => {
    if (!Number.isFinite(showId)) {
      setNotFound(true);
      return;
    }
    const request = new AbortController();
    detailRequest.current = request;
    setEndedEvent(null);
    setShow(null);
    setLoadFailed(false);
    setNotFound(false);
    void reload(request.signal);
    return () => request.abort();
  }, [showId, reload]);

  const cancel = async () => {
    const request = detailRequest.current;
    const detail = await cancelLiveShow(showId);
    if (request?.signal.aborted) return;
    // 취소 응답 이전에 시작한 상세 요청이 취소 상태를 덮지 않도록 한다.
    latestRequest.current++;
    setShow(detail);
  };

  const currentShow = show?.id === showId ? show : null;
  const ended = endedEvent?.showId === showId ? endedEvent : null;
  const isCanceled = Boolean(currentShow?.canceledAt || ended?.canceled);
  const isEnded = currentShow?.status === "ENDED" || ended !== null;
  const subscribe = !isEnded && (currentShow !== null || loadFailed);
  useEffect(() => {
    if (!subscribe || !Number.isFinite(showId)) return;
    const request = new AbortController();
    const unsubscribe = subscribeLiveShow(showId, {
      onState: (state) => {
        if (request.signal.aborted || state.showId !== showId) return;
        if (state.status === "ENDED") setEndedEvent(state);
        // 상태와 현재 작품은 바로 반영하고, 나머지 작품 상태는 상세를 다시 받아 맞춘다.
        setShow((current) =>
          current?.id === showId && current.status !== "ENDED"
            ? applyShowState(current, state)
            : current,
        );
        if (detailRequest.current) void reload(detailRequest.current.signal);
      },
    });
    return () => {
      request.abort();
      unsubscribe();
    };
  }, [showId, reload, subscribe]);

  const detail = currentShow && ended && (currentShow.status !== "ENDED" || ended.canceled) ? applyShowState(currentShow, ended) : currentShow;
  const currentLot = detail?.lots.find((lot) => lot.lotId === detail.currentLotId) ?? null;

  return { show: detail, setShow, currentLot, isEnded, isCanceled, loadFailed, notFound, reload, cancel };
}
