'use client';

import Link from 'next/link';
import { useCallback, useEffect, useRef, useState } from 'react';
import ArtworkImage from '@/components/ArtworkImage';
import { MyListError, MyListPage, MyListPagination } from '@/components/mypage/MyList';
import { fetchMyFavorites, type MemberRequest } from '@/lib/api';
import type { MemberSession } from '@/lib/memberSession';
import { useFavoriteMutation, useFavoriteRefresh } from '@/lib/useArtworkFavorites';
import { useMyResource } from '@/lib/useMyResource';
import type { FavoriteArtwork } from '@/types';
import FavoriteWall from './FavoriteWall';
import styles from './FavoriteWall.module.css';

export default function FavoritesPage() {
  return (
    <MyListPage title="관심 작품" fillViewport>{(session) => <FavoriteList session={session} />}</MyListPage>
  );
}

function FavoriteList({ session }: { session: MemberSession }) {
  const [page, setPage] = useState(0);
  const [view, setView] = useState<'gallery' | 'list'>('gallery');
  const scrollOffset = useRef(0);
  const load = useCallback((request: MemberRequest) => fetchMyFavorites(request, page), [page]);
  const { result, reload } = useMyResource(session, load);
  const { change, pendingId, error } = useFavoriteMutation(session);
  useFavoriteRefresh(reload);

  const totalPages = result.status === 'success' ? result.data.totalPages : null;
  const lastPage = totalPages === null ? null : Math.max(0, totalPages - 1);
  useEffect(() => {
    if (lastPage !== null && page > lastPage) {
      scrollOffset.current = 0;
      setPage(lastPage);
    }
  }, [lastPage, page]);

  if (result.status === 'loading' || (lastPage !== null && page > lastPage)) {
    return <p role="status">관심 작품을 불러오는 중…</p>;
  }
  if (result.status === 'failure') return <MyListError error={result.error} onRetry={reload} />;

  const { content, totalElements } = result.data;
  if (totalElements === 0) {
    return <p className="rounded-xl bg-[#f7f8f4] p-4 text-sm">등록한 관심 작품이 없어요.</p>;
  }

  const remove = (artworkId: number) => void change(artworkId, false);
  const isGallery = view === 'gallery';

  return (
    <div className={isGallery ? styles.gallery : undefined}>
      <div className={`flex flex-wrap items-center justify-between gap-2 ${isGallery ? styles.toolbar : 'mb-4'}`}>
        <p className="text-sm text-[#666862]">관심 작품 {totalElements}건</p>
        <div
          aria-label="관심 작품 보기 방식"
          role="group"
          className={`inline-flex rounded-full p-1 ${isGallery ? 'bg-[#e7dccb]' : 'bg-[#f0f0eb]'}`}
        >
          {([['gallery', '전시관'], ['list', '리스트']] as const).map(([value, label]) => (
            <button
              key={value}
              type="button"
              aria-pressed={view === value}
              onClick={() => setView(value)}
              className="min-h-11 rounded-full px-3 text-xs font-semibold text-[#555850] aria-pressed:bg-white aria-pressed:text-[#171717] aria-pressed:shadow-sm"
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      {error != null && <p role="alert" className={`mb-3 text-sm text-red-700 ${isGallery ? 'px-5' : ''}`}>관심을 해제하지 못했어요. 다시 시도해 주세요.</p>}
      {isGallery ? (
        <FavoriteWall artworks={content} pendingId={pendingId} onRemove={remove} scrollOffset={scrollOffset} />
      ) : (
        <FavoriteRows artworks={content} pendingId={pendingId} onRemove={remove} />
      )}
      {result.data.totalPages > 1 && (
        <div className={isGallery ? 'px-5 pb-5' : undefined}>
          <MyListPagination
            page={page}
            totalPages={result.data.totalPages}
            onChange={(nextPage) => {
              scrollOffset.current = 0;
              setPage(nextPage);
            }}
          />
        </div>
      )}
    </div>
  );
}

function FavoriteRows({
  artworks, pendingId, onRemove,
}: {
  artworks: FavoriteArtwork[];
  pendingId: number | null;
  onRemove: (artworkId: number) => void;
}) {
  return (
    <ul className="space-y-3">
      {artworks.map((artwork) => (
        <li key={artwork.artworkId} className="flex items-center gap-2 rounded-xl border border-[#e8e9e4] p-3">
          <Link
            href={`/artworks/${artwork.artworkId}`}
            className="flex min-w-0 flex-1 items-center gap-3"
          >
            <div className="h-16 w-16 shrink-0 overflow-hidden rounded-lg bg-[#f7f8f4]">
              <ArtworkImage src={artwork.imageUrl} alt="" />
            </div>
            <span className="break-words text-sm font-semibold">{artwork.title}</span>
          </Link>
          <button
            type="button"
            aria-label={`${artwork.title} 관심 해제`}
            className="min-h-11 shrink-0 rounded-lg border px-2 text-xs disabled:opacity-50"
            disabled={pendingId !== null}
            onClick={() => onRemove(artwork.artworkId)}
          >
            관심 해제
          </button>
        </li>
      ))}
    </ul>
  );
}
