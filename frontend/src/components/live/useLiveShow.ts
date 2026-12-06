"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { fetchLiveShow, subscribeLiveShow } from "@/lib/api";
import type { LiveShowDetail } from "@/types";

/**
 * 라이브 편성 정보와 실시간 상태. 처음에 상세를 불러오고, SSE show-state가 오면 상세를 다시 받는다.
 * show-state는 방송, 진행자 연결, 작품 차례가 바뀔 때 받는다.
 * 작품 경매가 마감돼 Lot이 DONE이 되는 것은 show-state로 오지 않는다. 필요하면 reload를 부른다.
 */
export function useLiveShow(showId: number) {
  const [show, setShow] = useState<LiveShowDetail | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const latestRequest = useRef(0);

  const reload = useCallback(
    async (signal?: AbortSignal) => {
      const requestId = ++latestRequest.current;
      try {
        const detail = await fetchLiveShow(showId, signal);
        if (signal?.aborted || requestId !== latestRequest.current) return;
        setShow(detail);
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
    setShow(null);
    void reload(request.signal);
    const unsubscribe = subscribeLiveShow(showId, {
      onState: (state) => {
        if (state.showId !== showId) return;
        // 상태와 현재 작품은 바로 반영하고, 나머지 작품 상태는 상세를 다시 받아 맞춘다.
        setShow((current) =>
          current
            ? {
                ...current,
                status: state.status,
                hostReconnecting: state.hostReconnecting,
                currentLotId: state.currentLotId,
                lots: state.currentLot
                  ? current.lots.map((lot) => (lot.lotId === state.currentLot?.lotId ? state.currentLot : lot))
                  : current.lots,
              }
            : current,
        );
        void reload(request.signal);
      },
    });
    return () => {
      request.abort();
      unsubscribe();
    };
  }, [showId, reload]);

  const currentLot = show?.lots.find((lot) => lot.lotId === show.currentLotId) ?? null;

  return { show, setShow, currentLot, loadFailed, notFound, reload };
}
