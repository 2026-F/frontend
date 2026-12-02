'use client';

import { useMemo, useSyncExternalStore } from 'react';
import { useAuth } from '@/lib/auth';

export type MemberSession = { memberId: number; accessToken: string };

function readSharedAccessToken() {
  try {
    return window.localStorage.getItem('accessToken');
  } catch {
    return null;
  }
}

function subscribeToMemberSession(onChange: () => void) {
  const persist = useAuth.persist;
  if (!persist) return () => {};
  const authStorageKey = persist.getOptions().name;

  function handleStorage(event: StorageEvent) {
    if (event.storageArea !== window.localStorage) return;
    if (event.key === authStorageKey && event.newValue !== null) {
      void persist.rehydrate();
    }
    if (event.key === null || event.key === authStorageKey || event.key === 'accessToken') {
      onChange();
    }
  }

  window.addEventListener('storage', handleStorage);
  return () => window.removeEventListener('storage', handleStorage);
}

export function isCurrentMemberSession({ memberId, accessToken }: MemberSession) {
  const current = useAuth.getState();
  return (
    current.member?.id === memberId &&
    current.accessToken === accessToken &&
    readSharedAccessToken() === accessToken
  );
}

export function useMemberSession(): MemberSession | null {
  const memberId = useAuth((state) => state.member?.id);
  const accessToken = useAuth((state) => state.accessToken);
  const sharedAccessToken = useSyncExternalStore(
    subscribeToMemberSession,
    readSharedAccessToken,
    () => null,
  );

  return useMemo(
    () => (memberId && accessToken && sharedAccessToken === accessToken
      ? { memberId, accessToken }
      : null),
    [memberId, accessToken, sharedAccessToken],
  );
}
