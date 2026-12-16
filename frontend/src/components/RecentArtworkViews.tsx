'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import ArtworkImage from '@/components/ArtworkImage';
import { useAuth } from '@/lib/auth';
import { isCurrentMemberSession } from '@/lib/memberSession';
import {
  artworkViewsChanged,
  artworkViewsKey,
  readArtworkViews,
  recordArtworkView,
  type ArtworkView,
} from '@/lib/recentArtworkViews';

export function RecordArtworkView({ artworkId, title, imageUrl }: ArtworkView) {
  useEffect(() => {
    const { member, accessToken } = useAuth.getState();
    if (member && accessToken && isCurrentMemberSession({ memberId: member.id, accessToken })) {
      recordArtworkView(member.id, { artworkId, title, imageUrl });
    }
  }, [artworkId, title, imageUrl]);

  return null;
}

export function RecentArtworkViews({ memberId }: { memberId: number }) {
  const [views, setViews] = useState<ReturnType<typeof readArtworkViews> | null>(null);

  useEffect(() => {
    const key = artworkViewsKey(memberId);
    const refresh = () => setViews(readArtworkViews(memberId));
    const handleStorage = (event: StorageEvent) => {
      if (event.key === key || event.key === null) refresh();
    };

    function handleClear(event: Event) {
      if ((event as CustomEvent<string>).detail === key) refresh();
    }

    refresh();
    window.addEventListener('storage', handleStorage);
    window.addEventListener(artworkViewsChanged, handleClear);
    return () => {
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener(artworkViewsChanged, handleClear);
    };
  }, [memberId]);

  return (
    <section className="mt-9">
      <div className="flex items-end justify-between gap-2">
        <h2 className="text-[21px] font-extrabold tracking-[-0.045em]">최근 본 작품</h2>
        <Link
          href="/auctions"
          className="pb-0.5 text-xs font-semibold text-[#666862] underline underline-offset-4"
        >
          작품 둘러보기
        </Link>
      </div>
      {views?.length === 0 && (
        <p className="mt-3 text-xs text-[#73756f]">최근 본 작품이 없어요.</p>
      )}
      {!!views?.length && (
        <ul className="mt-4 grid grid-cols-3 gap-2.5">
          {views.slice(0, 3).map((view) => (
            <li key={view.artworkId} className="min-w-0">
              <Link href={`/artworks/${view.artworkId}`} className="block rounded-xl focus-visible:outline">
                <div className="aspect-[4/5] overflow-hidden rounded-xl bg-[#f7f8f4]">
                  <ArtworkImage src={view.imageUrl} alt="" />
                </div>
                <p className="mt-2 truncate text-xs font-semibold" title={view.title}>
                  {view.title}
                </p>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
