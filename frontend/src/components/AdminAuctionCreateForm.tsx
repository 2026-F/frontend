'use client';

import { useId, useState } from 'react';
import { createAuction, errorMessage } from '@/lib/api';
import type { Auction } from '@/types';

// 서버는 한국 시각을 오프셋 없는 LocalDateTime으로 저장한다.
function toKoreanInputValue(date: Date): string {
  const parts = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(date);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value;
  return `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`;
}

// 관리자가 입력한 한국 시각에 초를 붙여 서버로 보낸다.
function toBackendDateTime(value: string): string {
  return value.length === 16 ? `${value}:00` : value;
}

export default function AdminAuctionCreateForm({
  artworkId,
  artworkStartPrice,
  open,
  busy,
  onCancel,
  onBusyChange,
  onError,
  onCreated,
}: {
  artworkId: number;
  artworkStartPrice: number | null | undefined;
  open: boolean;
  busy: boolean;
  onCancel: () => void;
  onBusyChange: (busy: boolean) => void;
  onError: (message: string | null) => void;
  onCreated: (auction: Auction) => void;
}) {
  const fieldId = useId();
  const now = new Date();
  const [startPrice, setStartPrice] = useState(String(artworkStartPrice ?? ''));
  const [minBidUnit, setMinBidUnit] = useState(() =>
    String(Math.max(10_000, Math.round((artworkStartPrice ?? 0) * 0.02))),
  );
  const [previewStart, setPreviewStart] = useState(() => toKoreanInputValue(new Date(now.getTime() - 60_000)));
  const [previewEnd, setPreviewEnd] = useState(() => toKoreanInputValue(new Date(now.getTime() + 60_000)));
  const [auctionEndAt, setAuctionEndAt] = useState(() => toKoreanInputValue(new Date(now.getTime() + 24 * 60 * 60_000)));

  const handleCreateAuction = async () => {
    const parsedStartPrice = Number(startPrice);
    const parsedMinBidUnit = Number(minBidUnit);
    if (!Number.isInteger(parsedStartPrice) || parsedStartPrice <= 0) {
      onError('시작가는 0보다 큰 정수로 입력해 주세요.');
      return;
    }
    if (!Number.isInteger(parsedMinBidUnit) || parsedMinBidUnit <= 0) {
      onError('최소 입찰 단위는 0보다 큰 정수로 입력해 주세요.');
      return;
    }
    if (!previewStart || !previewEnd || !auctionEndAt) {
      onError('프리뷰 시작/종료, 경매 마감 시각을 모두 입력해 주세요.');
      return;
    }
    if (!(previewStart < previewEnd)) {
      onError('프리뷰 시작 시각은 프리뷰 종료 시각보다 빨라야 합니다.');
      return;
    }
    if (auctionEndAt < previewEnd) {
      onError('경매 마감 시각은 프리뷰 종료 시각보다 빠를 수 없습니다.');
      return;
    }

    onError(null);
    onBusyChange(true);
    try {
      const created = await createAuction({
        artworkId,
        startPrice: parsedStartPrice,
        minBidUnit: parsedMinBidUnit,
        previewStart: toBackendDateTime(previewStart),
        previewEnd: toBackendDateTime(previewEnd),
        auctionEndAt: toBackendDateTime(auctionEndAt),
      });
      onCreated(created);
    } catch (cause) {
      onError(errorMessage(cause, '경매 생성에 실패했습니다.'));
    } finally {
      onBusyChange(false);
    }
  };

  if (!open) return null;

  return (
    <div className="space-y-3 rounded-[10px] bg-[#f7f8f4] p-3">
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label htmlFor={`${fieldId}-startPrice`} className="block text-[12px] font-semibold">
            시작가(원)
          </label>
          <input
            type="number"
            step="1"
            disabled={busy}
            id={`${fieldId}-startPrice`}
            value={startPrice}
            onChange={(event) => setStartPrice(event.target.value)}
            className="mt-1 h-10 w-full rounded-[8px] border border-[#dfe0da] bg-white px-2 text-[13px] outline-none focus:border-[#171717]"
          />
        </div>
        <div>
          <label htmlFor={`${fieldId}-minBidUnit`} className="block text-[12px] font-semibold">
            최소 입찰 단위
          </label>
          <input
            type="number"
            step="1"
            disabled={busy}
            id={`${fieldId}-minBidUnit`}
            value={minBidUnit}
            onChange={(event) => setMinBidUnit(event.target.value)}
            className="mt-1 h-10 w-full rounded-[8px] border border-[#dfe0da] bg-white px-2 text-[13px] outline-none focus:border-[#171717]"
          />
        </div>
      </div>
      <div>
        <label htmlFor={`${fieldId}-previewStart`} className="block text-[12px] font-semibold">
          프리뷰 시작
        </label>
        <input
          type="datetime-local"
          disabled={busy}
          id={`${fieldId}-previewStart`}
          value={previewStart}
          onChange={(event) => setPreviewStart(event.target.value)}
          className="mt-1 h-10 w-full rounded-[8px] border border-[#dfe0da] bg-white px-2 text-[13px] outline-none focus:border-[#171717]"
        />
      </div>
      <div>
        <label htmlFor={`${fieldId}-previewEnd`} className="block text-[12px] font-semibold">
          프리뷰 종료
        </label>
        <input
          type="datetime-local"
          disabled={busy}
          id={`${fieldId}-previewEnd`}
          value={previewEnd}
          onChange={(event) => setPreviewEnd(event.target.value)}
          className="mt-1 h-10 w-full rounded-[8px] border border-[#dfe0da] bg-white px-2 text-[13px] outline-none focus:border-[#171717]"
        />
      </div>
      <div>
        <label htmlFor={`${fieldId}-auctionEndAt`} className="block text-[12px] font-semibold">
          경매 마감
        </label>
        <input
          type="datetime-local"
          disabled={busy}
          id={`${fieldId}-auctionEndAt`}
          value={auctionEndAt}
          onChange={(event) => setAuctionEndAt(event.target.value)}
          className="mt-1 h-10 w-full rounded-[8px] border border-[#dfe0da] bg-white px-2 text-[13px] outline-none focus:border-[#171717]"
        />
      </div>
      <p className="text-[11px] leading-5 text-[#73756f]">
        입력한 시각은 모두 한국 시각(KST)입니다. 프리뷰가 종료되어도 관리자 또는 라이브 진행자가
        입찰을 시작해야 합니다. 진행 중·연장 중인 경매에서 서버 기준 마감 전까지 로그인한 입찰 권한이 있는 회원만
        입찰할 수 있습니다.
      </p>
      <div className="flex gap-2">
        <button
          type="button"
          disabled={busy}
          onClick={onCancel}
          className="h-10 flex-1 rounded-[8px] border border-[#dfe0da] bg-white text-[13px] font-bold disabled:opacity-50"
        >
          취소
        </button>
        <button
          type="button"
          disabled={busy}
          onClick={handleCreateAuction}
          className="h-10 flex-1 rounded-[8px] bg-[#a8ff00] text-[13px] font-bold disabled:opacity-50"
        >
          {busy ? '생성 중...' : '경매 생성'}
        </button>
      </div>
    </div>
  );
}
