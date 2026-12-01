'use client';

import Link from 'next/link';
import { fetchMyBids, fetchMyFavorites, type MemberRequest } from '@/lib/api';
import { useMemberSession } from '@/lib/memberSession';
import { useFavoriteRefresh } from '@/lib/useArtworkFavorites';
import { useMyResource } from '@/lib/useMyResource';

const statClass = 'flex flex-col items-center justify-center text-center';

function StatValue({ label, value }: { label: string; value: string }) {
  return (
    <>
      <span className="text-[13px] font-semibold text-[#73756f]">{label}</span>
      <span className="mt-3 text-sm font-semibold leading-none tracking-[-0.05em]">{value}</span>
    </>
  );
}

const loadBidCount = (request: MemberRequest) => fetchMyBids(request, 0, 1);
const loadFavoriteCount = (request: MemberRequest) => fetchMyFavorites(request, 0, 1);

export default function MyActivityStats() {
  const session = useMemberSession();
  const { result: bids } = useMyResource(session, loadBidCount);
  const { result: favorites, reload } = useMyResource(session, loadFavoriteCount);
  useFavoriteRefresh(reload);

  return (
    <section
      aria-label="나의 경매 현황"
      className="mt-9 grid grid-cols-3 rounded-[18px] bg-[#f7f8f4] py-5 text-center"
    >
      <Link href="/mypage/bids" className={statClass}>
        <StatValue label="입찰" value={bids.status === 'success' ? `${bids.data.totalElements}건` : '—'} />
      </Link>
      <div className={statClass}><StatValue label="컬렉션" value="준비 중" /></div>
      <Link href="/mypage/favorites" className={statClass}>
        <StatValue label="관심" value={favorites.status === 'success' ? `${favorites.data.totalElements}건` : '—'} />
      </Link>
    </section>
  );
}
