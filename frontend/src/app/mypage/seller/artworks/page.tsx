'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import ArtworkImage from '@/components/ArtworkImage';
import { ArtworkStatusBadge } from '@/components/StatusBadge';
import SellerArtworkAccess, { type SellerAccount } from '@/components/SellerArtworkAccess';
import { fetchMyArtworks } from '@/lib/api';
import { sellerArtworkError } from '@/lib/sellerArtwork';
import type { MyArtworkSummary, PageResponse } from '@/types';

function MyArtworks({ accessToken }: SellerAccount) {
  const [page, setPage] = useState(0);
  const [result, setResult] = useState<PageResponse<MyArtworkSummary> | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const request = new AbortController();
    setResult(null);
    setError(null);
    fetchMyArtworks({ page, size: 20 }, request.signal, accessToken).then((value) => {
      if (!request.signal.aborted) setResult(value);
    }).catch((cause) => {
      if (!request.signal.aborted) setError(sellerArtworkError(cause, '작품 목록을 불러오지 못했습니다.'));
    });
    return () => request.abort();
  }, [page, attempt, accessToken]);

  return (
    <section className="mt-5 space-y-4">
      <Link href="/mypage/seller/artworks/new" className="btn-primary block text-center">새 작품 등록</Link>
      {error ? (
        <div role="alert" className="rounded-[12px] bg-surface-muted p-4 text-sm">
          <p>{error}</p>
          <button type="button" onClick={() => setAttempt((value) => value + 1)} className="mt-2 underline">다시 시도</button>
        </div>
      ) : !result ? (
        <p role="status" className="text-sm text-copy-secondary">내 작품을 불러오는 중입니다...</p>
      ) : (
        <>
          <p className="text-sm text-copy-secondary">총 {result.totalElements}점</p>
          {result.content.length === 0 ? (
            <p className="py-8 text-center text-sm text-copy-secondary">등록된 작품이 없습니다.</p>
          ) : (
            <ul className="space-y-2">
              {result.content.map((artwork) => (
                <li key={artwork.id}>
                  <Link href={`/mypage/seller/artworks/${artwork.id}`}
                    className="flex items-center gap-3 rounded-[12px] border border-[#e4e4df] p-3">
                    <div className="h-20 w-20 shrink-0 overflow-hidden rounded-lg">
                      <ArtworkImage src={artwork.imageUrl} alt={artwork.title} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <ArtworkStatusBadge status={artwork.status} />
                      <p className="mt-1 truncate text-sm font-bold">{artwork.title}</p>
                      <p className="truncate text-xs text-copy-secondary">{artwork.artistName ?? '작가 정보 없음'}</p>
                    </div>
                    <span aria-hidden="true">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <nav aria-label="내 작품 페이지" className="flex items-center justify-center gap-3 text-sm">
            <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className="btn-outline disabled:opacity-40">이전</button>
            <span>{result.totalPages === 0 ? 0 : page + 1} / {result.totalPages} 페이지</span>
            <button type="button" disabled={page + 1 >= result.totalPages} onClick={() => setPage(page + 1)} className="btn-outline disabled:opacity-40">다음</button>
          </nav>
        </>
      )}
    </section>
  );
}

export default function SellerArtworksPage() {
  return <SellerArtworkAccess title="내 작품 관리">{(account) => <MyArtworks {...account} />}</SellerArtworkAccess>;
}
