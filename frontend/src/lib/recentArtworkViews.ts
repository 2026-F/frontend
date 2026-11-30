export type ArtworkView = {
  artworkId: number;
  title: string;
  imageUrl?: string | null;
  href: string;
};

type RecentArtwork = ArtworkView & { viewedAt: number };

export function artworkViewsKey(memberId: number) {
  return `artbid:recent-artworks:v1:${memberId}`;
}

function isRecentArtwork(value: unknown): value is RecentArtwork {
  if (!value || typeof value !== 'object') return false;
  const view = value as Partial<RecentArtwork>;
  return (
    Number.isSafeInteger(view.artworkId) &&
    typeof view.title === 'string' &&
    typeof view.href === 'string' &&
    /^\/(artworks|auctions)\/[1-9]\d*$/.test(view.href) &&
    typeof view.viewedAt === 'number' &&
    Number.isFinite(view.viewedAt) &&
    (view.imageUrl == null || typeof view.imageUrl === 'string')
  );
}

export function readArtworkViews(memberId: number): RecentArtwork[] {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(artworkViewsKey(memberId)) ?? '[]');
    return Array.isArray(stored) ? stored.filter(isRecentArtwork).slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function recordArtworkView(memberId: number, artwork: ArtworkView) {
  const previous = readArtworkViews(memberId).filter((view) => view.artworkId !== artwork.artworkId);
  const views = [{ ...artwork, viewedAt: Date.now() }, ...previous].slice(0, 20);
  try {
    localStorage.setItem(artworkViewsKey(memberId), JSON.stringify(views));
  } catch {
    // Storage may be unavailable. The detail page remains usable.
  }
}
