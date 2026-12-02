"use client";

import { useEffect, useRef } from "react";
import type { LiveShowLot } from "@/types";

const STATUS_LABEL: Record<LiveShowLot["status"], string> = {
  WAITING: "대기",
  OPEN: "진행 중",
  DONE: "마감",
};

/**
 * 라이브에 편성된 작품 차례를 가로로 넘겨 보는 탭. 고른 작품의 카드가 아래에 보인다.
 * 차례가 오지 않은 작품도 고를 수 있지만 입찰은 그 작품 경매가 열린 뒤에만 된다(서버가 다시 확인).
 */
export default function LiveLotTabs({
  lots,
  selectedLotId,
  currentLotId,
  onSelect,
}: {
  lots: LiveShowLot[];
  selectedLotId: number | null;
  currentLotId: number | null;
  onSelect: (lotId: number) => void;
}) {
  const listRef = useRef<HTMLDivElement>(null);

  // 고른 탭이 화면 밖이면 보이도록 옆으로 넘긴다.
  useEffect(() => {
    const selected = listRef.current?.querySelector<HTMLElement>('[aria-selected="true"]');
    selected?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [selectedLotId]);

  if (lots.length < 2) return null;

  return (
    <div
      ref={listRef}
      role="tablist"
      aria-label="라이브 작품 차례"
      className="-mx-3 mb-2 flex gap-1.5 overflow-x-auto px-3 pb-0.5 [scrollbar-width:none]"
    >
      {lots.map((lot) => {
        const selected = lot.lotId === selectedLotId;
        const current = lot.lotId === currentLotId && lot.status === "OPEN";
        return (
          <button
            key={lot.lotId}
            type="button"
            role="tab"
            aria-selected={selected}
            onClick={() => onSelect(lot.lotId)}
            className={`flex max-w-[160px] shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-xs font-semibold ${
              selected ? "bg-white text-copy-primary" : "bg-black/45 text-white"
            }`}
          >
            <span className="tabular-nums">{String(lot.lotNo).padStart(2, "0")}</span>
            <span className="min-w-0 truncate">{lot.artworkTitle ?? `경매 #${lot.auctionId}`}</span>
            <span
              className={`shrink-0 rounded px-1 text-[10px] ${
                current
                  ? "bg-[#e0443e] text-white"
                  : selected
                    ? "bg-[#f2f2ef] text-[#5c5d58]"
                    : "bg-white/15 text-white/80"
              }`}
            >
              {STATUS_LABEL[lot.status]}
            </span>
          </button>
        );
      })}
    </div>
  );
}
