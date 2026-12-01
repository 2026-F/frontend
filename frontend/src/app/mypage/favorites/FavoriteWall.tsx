'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import ArtworkImage from '@/components/ArtworkImage';
import type { FavoriteArtwork } from '@/types';
import styles from './FavoriteWall.module.css';

type Props = {
  artworks: FavoriteArtwork[];
  pendingId: number | null;
  onRemove: (artworkId: number) => void;
  scrollOffset: MutableRefObject<number>;
};

export default function FavoriteWall({ artworks, pendingId, onRemove, scrollOffset }: Props) {
  const wallRef = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  useEffect(() => {
    const wall = wallRef.current;
    if (!wall) return;

    wall.scrollLeft = scrollOffset.current;
    function syncScroll() {
      if (!wall) return;
      const maxScroll = wall.scrollWidth - wall.clientWidth;
      scrollOffset.current = wall.scrollLeft;
      const start = wall.scrollLeft <= 2;
      const end = wall.scrollLeft >= maxScroll - 2;
      setEdges((previous) => previous.start === start && previous.end === end ? previous : { start, end });
    }

    syncScroll();
    const observer = new ResizeObserver(syncScroll);
    observer.observe(wall);
    wall.addEventListener('scroll', syncScroll, { passive: true });
    return () => {
      observer.disconnect();
      wall.removeEventListener('scroll', syncScroll);
    };
  }, [artworks, scrollOffset]);

  function move(direction: -1 | 1) {
    const wall = wallRef.current;
    const track = wall?.querySelector('ul');
    const first = track?.children[0];
    const second = track?.children[1];
    if (!wall || !first || !second) return;

    const step = second.getBoundingClientRect().left - first.getBoundingClientRect().left;
    const index = Math.round(wall.scrollLeft / step);
    wall.scrollTo({
      left: (index + direction) * step,
      behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    });
  }

  return (
    <div className={styles.wall}>
      <div
        ref={wallRef}
        className={styles.scroll}
        role="region"
        aria-label="관심 작품 전시관"
        tabIndex={0}
        onKeyDown={(event) => {
          if (event.target !== event.currentTarget) return;
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
            event.preventDefault();
            move(event.key === 'ArrowLeft' ? -1 : 1);
          }
        }}
      >
        <ul className={styles.track}>
          {artworks.map((artwork) => (
            <li key={artwork.artworkId} className={styles.exhibit}>
              <Link href={`/artworks/${artwork.artworkId}`} className={styles.link}>
                <div className={styles.frame} aria-hidden="true">
                  <div className={styles.mat}>
                    <ArtworkImage src={artwork.imageUrl} alt="" />
                  </div>
                </div>
                <ArtworkPlacard artwork={artwork} />
              </Link>
              <button
                type="button"
                aria-label={`${artwork.title} 관심 해제`}
                className={styles.remove}
                disabled={pendingId !== null}
                onClick={() => onRemove(artwork.artworkId)}
              >
                <span aria-hidden="true">♥</span>
              </button>
            </li>
          ))}
        </ul>
      </div>
      {artworks.length > 1 && (
        <div className={styles.controls} aria-label="전시관 이동" role="group">
          <button type="button" onClick={() => move(-1)} disabled={edges.start} aria-label="이전 작품">
            <span aria-hidden="true">‹</span>
          </button>
          <button type="button" onClick={() => move(1)} disabled={edges.end} aria-label="다음 작품">
            <span aria-hidden="true">›</span>
          </button>
        </div>
      )}
    </div>
  );
}

function ArtworkPlacard({ artwork }: { artwork: FavoriteArtwork }) {
  const { title, artistName, productionYear, widthCm, heightCm, depthCm, medium } = artwork;
  const dimensions = widthCm && widthCm > 0 && heightCm && heightCm > 0
    ? `${widthCm} × ${heightCm}${depthCm && depthCm > 0 ? ` × ${depthCm}` : ''} cm`
    : null;
  const details = [productionYear, dimensions, medium?.trim()].filter(Boolean).join(' · ');

  return (
    <div className={styles.placard}>
      <p className={styles.title}>{title}</p>
      {artistName?.trim() && <p className={styles.artist}>{artistName}</p>}
      {details && <p className={styles.details}>{details}</p>}
    </div>
  );
}
