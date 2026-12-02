'use client';

import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { MyListError } from '@/components/mypage/MyList';
import { fetchFavoriteStatus, type MemberRequest } from '@/lib/api';
import { useMemberSession, type MemberSession } from '@/lib/memberSession';
import { useFavoriteMutation, useFavoriteRefresh } from '@/lib/useArtworkFavorites';
import { useMyResource } from '@/lib/useMyResource';

export default function FavoriteArtworkButton({ artworkId }: { artworkId: number }) {
  const session = useMemberSession();
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  if (!ready) return null;

  if (!session) {
    return <Link href="/login" className="btn-outline inline-flex">로그인하고 관심 작품 등록</Link>;
  }

  return <FavoriteToggle key={`${session.accessToken}:${artworkId}`} artworkId={artworkId} session={session} />;
}

function FavoriteToggle({ artworkId, session }: { artworkId: number; session: MemberSession }) {
  const load = useCallback((request: MemberRequest) => fetchFavoriteStatus(artworkId, request), [artworkId]);
  const { result, reload } = useMyResource(session, load);
  const { change, pendingId, error } = useFavoriteMutation(session);
  useFavoriteRefresh(reload);

  return (
    <>
      {result.status === 'loading' && <p role="status" className="text-sm">관심 상태 확인 중…</p>}
      {result.status === 'failure' && <MyListError error={result.error} onRetry={reload} />}
      {result.status === 'success' && (
        <button
          type="button"
          aria-pressed={result.data}
          aria-label="관심 작품"
          className="btn-outline min-h-11 disabled:opacity-50"
          disabled={pendingId !== null}
          onClick={() => void change(artworkId, !result.data)}
        >
          {result.data ? '♥ 관심 해제' : '♡ 관심 작품 등록'}
        </button>
      )}
      {error != null && <p role="alert" className="mt-2 text-sm text-red-700">관심 상태를 변경하지 못했어요. 다시 시도해 주세요.</p>}
    </>
  );
}
