import type { LiveShowLot } from "@/types";

const pad = (value: number) => String(value).padStart(2, "0");

/** "Lot 03 / 12". 아직 연 작품이 없으면 "작품 12점". */
export function lotLabel(currentLot: LiveShowLot | null, total: number): string {
  if (total === 0) return "";
  return currentLot ? `Lot ${pad(currentLot.lotNo)} / ${pad(total)}` : `작품 ${total}점`;
}
