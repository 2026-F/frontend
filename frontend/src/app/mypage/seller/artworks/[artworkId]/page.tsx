'use client';

import Link from 'next/link';
import axios from 'axios';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import ArtworkImage from '@/components/ArtworkImage';
import ArtworkMediaUpload from '@/components/ArtworkMediaUpload';
import { ArtworkStatusBadge } from '@/components/StatusBadge';
import SellerArtworkAccess, { type SellerAccount } from '@/components/SellerArtworkAccess';
import { fetchMyArtwork } from '@/lib/api';
import { sellerArtworkError } from '@/lib/sellerArtwork';
import type { ArtworkDetail, MediaType } from '@/types';

const MEDIA_LABELS: Record<MediaType, string> = { PHOTO: '사진', VIDEO: '영상', MODEL_3D: '3D 모델' };

function MyArtwork({ artworkId, memberId, accessToken }: SellerAccount & { artworkId: number }) {
  const [detail, setDetail] = useState<ArtworkDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!Number.isSafeInteger(artworkId) || artworkId <= 0) {
      setError('작품 ID가 올바르지 않습니다.');
      return;
    }
    const request = new AbortController();
    setError(null);
    fetchMyArtwork(artworkId, { accessToken, signal: request.signal }).then((value) => {
      if (!request.signal.aborted) setDetail(value);
    }).catch((cause) => {
      if (!request.signal.aborted) {
        if (axios.isAxiosError(cause) && [401, 403, 404].includes(cause.response?.status ?? 0)) setDetail(null);
        setError(sellerArtworkError(cause, '작품 정보를 불러오지 못했습니다.'));
      }
    });
    return () => request.abort();
  }, [artworkId, accessToken, attempt]);

  const reload = () => setAttempt((value) => value + 1);

  return (
    <section className="mt-5 space-y-5">
      <Link href="/mypage/seller/artworks" className="text-sm font-semibold text-copy-secondary">‹ 내 작품 목록</Link>
      {error && (
        <div role="alert" className="rounded-[12px] bg-surface-muted p-4 text-sm">
          <p>{error}</p>
          <button type="button" onClick={reload} className="mt-2 underline">다시 시도</button>
        </div>
      )}
      {!detail && !error && <p role="status" className="text-sm text-copy-secondary">작품을 불러오는 중입니다...</p>}
      {detail && (
        <>
          <div className="flex gap-3">
            <div className="h-28 w-28 shrink-0 overflow-hidden rounded-lg">
              <ArtworkImage src={detail.imageUrl} alt={detail.title} />
            </div>
            <div className="min-w-0 flex-1">
              <ArtworkStatusBadge status={detail.status} />
              <h2 className="mt-2 text-lg font-bold">{detail.title}</h2>
              <p className="text-sm text-copy-secondary">{detail.artist?.name ?? '작가 정보 없음'}</p>
            </div>
          </div>
          <div className="space-y-3">
            <h3 className="text-[14px] font-bold">등록된 미디어 ({detail.media.length}개)</h3>
            {!detail.media.length ? <p className="text-sm text-copy-secondary">등록된 미디어가 없습니다.</p> : (
              <ul className="grid grid-cols-2 gap-3">
                {detail.media.map((media, index) => {
                  const url = media.url ?? media.sourceUrl;
                  const label = `${MEDIA_LABELS[media.mediaType]} ${index + 1}`;
                  return (
                    <li key={media.id} className="overflow-hidden rounded-lg border border-[#e4e4df]">
                      {media.mediaType === 'PHOTO' && (
                        <div className="aspect-square"><ArtworkImage src={url} alt={label} /></div>
                      )}
                      <p className="p-2 text-sm font-semibold">{label}</p>
                      {url ? <a href={url} target="_blank" rel="noreferrer" className="block p-2 pt-0 text-xs underline">
                        {label} 보기
                      </a> : <p className="p-2 pt-0 text-xs text-copy-secondary">미디어 준비 중</p>}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          <ArtworkMediaUpload artworkId={detail.id} memberId={memberId} accessToken={accessToken} onUploaded={reload} />
        </>
      )}
    </section>
  );
}

export default function SellerArtworkPage() {
  const { artworkId } = useParams<{ artworkId: string }>();
  return <SellerArtworkAccess title="작품 상세">{(account) => <MyArtwork key={artworkId} artworkId={Number(artworkId)} {...account} />}</SellerArtworkAccess>;
}
