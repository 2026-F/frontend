import { getRemaining } from '@/lib/format';

export interface AuctionClock {
  serverTimeMs: number;
  receivedAt: number;
}

// 서버 LocalDateTime에는 시간대 오프셋이 없다. 서버 시각과 마감 시각에 동일한 기준을
// 적용해 시간 차이를 계산한다. 실제 시각 표시와는 별개다.
export function auctionTimestamp(value: string) {
  return Date.parse(/(?:Z|[+-]\d{2}:\d{2})$/i.test(value) ? value : `${value}Z`);
}

export function auctionClock(serverTime: string): AuctionClock | null {
  const serverTimeMs = auctionTimestamp(serverTime);
  return Number.isFinite(serverTimeMs) ? { serverTimeMs, receivedAt: performance.now() } : null;
}

export function auctionRemaining(target: string, clock: AuctionClock | null, now: number) {
  if (!clock) return null;
  const deadline = auctionTimestamp(target);
  if (!Number.isFinite(deadline)) return null;
  const serverNow = clock.serverTimeMs + Math.max(0, now - clock.receivedAt);
  return getRemaining(new Date(deadline), new Date(serverNow));
}
