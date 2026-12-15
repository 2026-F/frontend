'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import ArtworkImage from '@/components/ArtworkImage';
import { fetchAuctionSummary } from '@/lib/api';
import type { MemberSession } from '@/lib/memberSession';
import { fetchMyCollection } from '@/lib/myCollection';
import { useMyResource } from '@/lib/useMyResource';
import type { AuctionSummary, Settlement } from '@/types';
import { buyerOrderFailure, OrderNotice, OrderPage } from '../orders/OrderView';

export default function CollectionPage() {
  return (
    <OrderPage title="내 컬렉션" back={{ href: '/mypage', label: '마이페이지' }}>
      {(session) => <CollectionList session={session} />}
    </OrderPage>
  );
}

function CollectionList({ session }: { session: MemberSession }) {
  const { result, reload } = useMyResource(session, fetchMyCollection);

  if (result.status === 'loading') return <p role="status">컬렉션을 불러오는 중…</p>;
  if (result.status === 'failure') {
    return (
      <OrderNotice
        failure={buyerOrderFailure(result.error, '컬렉션을 불러오지 못했습니다.')}
        onRetry={reload}
      />
    );
  }

  const orders = result.data;
  return (
    <>
      <p className="mb-4 text-sm text-[#666862]">결제를 완료한 낙찰 작품 {orders.length}점</p>
      {orders.length ? (
        <ul className="grid grid-cols-2 gap-3">
          {orders.map((order) => <CollectionItem key={order.id} order={order} />)}
        </ul>
      ) : (
        <p className="rounded-xl bg-[#f7f8f4] p-4 text-sm">아직 결제를 완료한 낙찰 작품이 없습니다.</p>
      )}
    </>
  );
}

function CollectionItem({ order }: { order: Settlement }) {
  const [artwork, setArtwork] = useState<AuctionSummary | null>(null);
  const { auctionId, id } = order;

  useEffect(() => {
    const controller = new AbortController();
    fetchAuctionSummary(auctionId, controller.signal).then(
      (summary) => {
        if (!controller.signal.aborted) setArtwork(summary);
      },
      () => {},
    );
    return () => controller.abort();
  }, [auctionId]);

  return (
    <li className="min-w-0">
      <Link
        href={`/mypage/orders/${id}`}
        className="block rounded-xl border border-[#e6e7e2] p-2 text-sm font-bold"
      >
        <div className="aspect-[4/5] overflow-hidden rounded-lg bg-[#f7f8f4]">
          <ArtworkImage src={artwork?.imageUrl} alt="" />
        </div>
        <p className="mt-2 break-words">{artwork?.title ?? `낙찰 작품 #${auctionId}`}</p>
        <p className="mt-1 text-xs font-normal text-[#666862]">주문 상세</p>
      </Link>
    </li>
  );
}
