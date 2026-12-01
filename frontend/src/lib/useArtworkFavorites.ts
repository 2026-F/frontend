'use client';

import { useEffect, useRef, useState } from 'react';
import { updateFavorite } from '@/lib/api';
import { isCurrentMemberSession, type MemberSession } from '@/lib/memberSession';

const FAVORITES_CHANGED = 'artbid:favorites-changed';

export function useFavoriteRefresh(reload: () => void) {
  useEffect(() => {
    window.addEventListener(FAVORITES_CHANGED, reload);
    window.addEventListener('focus', reload);
    return () => {
      window.removeEventListener(FAVORITES_CHANGED, reload);
      window.removeEventListener('focus', reload);
    };
  }, [reload]);
}

export function useFavoriteMutation(session: MemberSession) {
  const pending = useRef<AbortController | null>(null);
  const [pendingId, setPendingId] = useState<number | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => () => pending.current?.abort(), [session]);

  async function change(artworkId: number, favorite: boolean) {
    if (pending.current || !isCurrentMemberSession(session)) return;
    const controller = new AbortController();
    pending.current = controller;
    setPendingId(artworkId);
    setError(null);

    try {
      await updateFavorite(artworkId, favorite, {
        accessToken: session.accessToken,
        signal: controller.signal,
      });
      // 응답 대기 중 화면을 떠난 경우에도 서버 요청이 완료될 수 있다.
      if (isCurrentMemberSession(session)) window.dispatchEvent(new Event(FAVORITES_CHANGED));
    } catch (cause) {
      if (!controller.signal.aborted && isCurrentMemberSession(session)) {
        setError(cause);
        // 서버 적용 여부가 불명확한 실패에서도 현재 상태를 다시 읽는다.
        window.dispatchEvent(new Event(FAVORITES_CHANGED));
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted && isCurrentMemberSession(session)) setPendingId(null);
    }
  }

  return { change, pendingId, error };
}
