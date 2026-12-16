import { fetchMySettlements, type MemberRequest } from '@/lib/api';

export function fetchMyCollection(request: MemberRequest) {
  return fetchMySettlements('PAID', request);
}
