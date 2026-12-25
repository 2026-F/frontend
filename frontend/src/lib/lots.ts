import { fetchArtworkPage, fetchArtworkDetail, fetchAuction, type ArtworkQuery } from '@/lib/api';
import { CATEGORY_LABELS } from '@/lib/categories';
import { requestFailure } from '@/lib/requestFailure';
import type { Artwork, ArtworkDetail, Auction, CatalogItem, Lot, PageResponse } from '@/types';

function item(artwork: Artwork, auction: Auction | null): CatalogItem {
  return {
    artwork,
    auction,
    artistName: artwork.artistName ?? '작가 미상',
    category: artwork.category ? CATEGORY_LABELS[artwork.category] : '기타',
    images: artwork.imageUrl ? [artwork.imageUrl] : [],
    bidCount: 0,
    viewerCount: 0,
  };
}
export function summaryOf(detail: ArtworkDetail): Artwork {
  return { ...detail, artistId: detail.artist?.id, artistName: detail.artist?.name };
}
export const AUCTION_FILTER_CHANGED = '경매 상태가 변경되어 목록을 확인하지 못했습니다. 다시 시도해 주세요.';

async function fetchLots(params?: ArtworkQuery, signal?: AbortSignal): Promise<PageResponse<CatalogItem>> {
  const page = await fetchArtworkPage(params, signal);
  if (params?.auctionStatuses?.length) {
    const requested = params.auctionStatuses;
    const applied = page.auctionStatuses ?? [];
    if (requested.length !== applied.length || !requested.every((status) => applied.includes(status))) {
      throw new Error('서버 경매 상태 필터를 확인하지 못했습니다.');
    }
  }
  const content = await Promise.all(
    page.content.map(async (artwork) => {
      if (artwork.auctionId == null) return item(artwork, null);
      try {
        const auction = await fetchAuction(artwork.auctionId, signal);
        if (auction.artworkId !== artwork.id) throw new Error('경매 연결 불일치');
        return item(artwork, auction);
      } catch (error) {
        if (signal?.aborted) throw error;
        return {
          ...item(artwork, null),
          auctionError: requestFailure(error, '경매 정보를 불러오지 못했습니다.'),
        };
      }
    }),
  );
  return { ...page, content };
}

export async function getLots(params?: ArtworkQuery, signal?: AbortSignal): Promise<PageResponse<CatalogItem>> {
  const requested = params?.auctionStatuses;
  const page = await fetchLots(params, signal);
  if (!requested?.length || page.content.every((item) => item.auction && requested.includes(item.auction.status))) {
    return page;
  }
  // A status may have changed after the server selected the page but before the detail requests.
  // Retry the server's pagination rather than dropping individual cards and retaining the old count.
  const refreshed = await fetchLots(params, signal);
  if (refreshed.content.some((item) => !item.auction || !requested.includes(item.auction.status))) {
    throw new Error(AUCTION_FILTER_CHANGED);
  }
  return refreshed;
}
/** URL의 ID는 작품 ID가 아니라 경매 ID다. 목록 페이지를 검색하지 않는다. */
export async function getLot(auctionId: number): Promise<Lot> {
  const auction = await fetchAuction(auctionId);
  const artwork = await fetchArtworkDetail(auction.artworkId);
  return { ...item(summaryOf(artwork), auction), auction };
}
