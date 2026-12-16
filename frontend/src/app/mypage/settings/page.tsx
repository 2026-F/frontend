'use client';

import { useEffect, useState } from 'react';
import {
  clearArtworkViews,
  isArtworkHistoryEnabled,
  isArtworkHistoryStorageEvent,
  readArtworkViews,
  setArtworkHistoryEnabled,
} from '@/lib/recentArtworkViews';
import { isCurrentMemberSession, type MemberSession } from '@/lib/memberSession';
import { OrderPage } from '../orders/OrderView';

export default function SettingsPage() {
  return (
    <OrderPage
      title="환경 설정"
      back={{ href: '/mypage', label: '마이페이지' }}
      loginMessage="환경 설정을 변경하려면 로그인해 주세요."
    >
      {(session) => <ArtworkHistorySettings session={session} />}
    </OrderPage>
  );
}

function ArtworkHistorySettings({ session }: { session: MemberSession }) {
  const { memberId } = session;
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [hasViews, setHasViews] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    function refresh() {
      try {
        setEnabled(isArtworkHistoryEnabled(memberId));
        setHasViews(readArtworkViews(memberId).length > 0);
        setError('');
      } catch {
        setError('이 브라우저에서 기록 설정을 불러올 수 없습니다.');
      }
    }

    function handleStorage(event: StorageEvent) {
      if (isArtworkHistoryStorageEvent(event, memberId)) refresh();
    }

    refresh();
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [memberId]);

  function changePreference(next: boolean) {
    if (!isCurrentMemberSession(session)) return;
    setNotice('');
    try {
      setArtworkHistoryEnabled(memberId, next);
      setEnabled(next);
      setError('');
    } catch {
      setError('설정을 저장하지 못했습니다. 다시 시도해 주세요.');
    }
  }

  function clearHistory() {
    if (!isCurrentMemberSession(session)) return;
    setNotice('');
    try {
      clearArtworkViews(memberId);
      setHasViews(false);
      setError('');
      setNotice('최근 본 작품 기록을 삭제했습니다.');
    } catch {
      setError('기록을 삭제하지 못했습니다. 다시 시도해 주세요.');
    }
  }

  return (
    <section className="rounded-2xl border border-[#e6e7e2] p-4">
      <h2 className="text-base font-extrabold">최근 본 작품 기록</h2>
      <p className="mt-2 text-sm text-[#666862]">
        기록과 설정은 이 브라우저에 계정별로 저장됩니다. 기록을 꺼도 이전 기록은 남습니다.
      </p>
      <label className="mt-4 flex min-h-11 items-center justify-between gap-3 text-sm font-bold">
        최근 본 작품 기록
        <input
          type="checkbox"
          checked={enabled ?? false}
          disabled={enabled === null}
          onChange={(event) => changePreference(event.target.checked)}
          className="h-5 w-5 accent-[#3f5a12]"
        />
      </label>
      <button
        type="button"
        disabled={!hasViews}
        onClick={clearHistory}
        className="mt-3 min-h-11 rounded-xl border border-[#d9dcd2] px-4 text-sm font-bold disabled:opacity-50"
      >
        기록 전체 삭제
      </button>
      {notice && <p role="status" className="mt-3 text-sm">{notice}</p>}
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
    </section>
  );
}
