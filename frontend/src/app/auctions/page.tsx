import { getLots } from '@/lib/lots';
import { auctionFilter, pageParams } from '@/lib/catalogDisplay';
import AuctionListClient from '@/components/AuctionListClient';
export const dynamic = 'force-dynamic';
export default async function AuctionsPage({
  searchParams,
}: {
  searchParams?: { page?: string; size?: string; filter?: string };
}) {
  const query = pageParams(searchParams);
  const filter = auctionFilter(searchParams?.filter);
  const auctionStatuses = filter.statuses;
  // SSR이 실패하면 브라우저에서 같은 조건으로 재시도한다.
  const page = await getLots({ ...query, auctionStatuses }).catch(() => null);
  return (
    <div className="container-page flex flex-col gap-6 py-5">
      <div>
        <h1 className="text-[25px] font-black">WEEKLY AUCTION</h1>
        <p className="mt-1 text-sm">진행 중인 경매와 예정 작품을 확인하세요.</p>
      </div>
      <AuctionListClient key={`${filter.key}-${query.page}-${query.size}`} initialPage={page} query={query} filter={filter.key} />
    </div>
  );
}
