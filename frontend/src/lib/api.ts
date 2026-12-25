import axios from 'axios';
import type {
  Artist,
  ArtistCreateRequest,
  ArtistPageResponse,
  Artwork,
  ArtworkCreateRequest,
  ArtworkDetail,
  ArtworkStatus,
  Auction,
  AuctionCreateRequest,
  AuctionLiveView,
  AuctionStatus,
  AuctionSummary,
  Bid,
  BidResult,
  MyBid,
  FavoriteArtwork,
  ChatMessage,
  LiveShowCreateRequest,
  LiveShowDetail,
  LiveShowState,
  LiveShowStatus,
  LiveShowSummary,
  Livestream,
  LoginResponse, // 추가: 로그인 응답 타입
  NotificationPage,
  Notification,
  MyArtworkSummary,
  Member, // 추가: 회원 정보 타입 (회원가입 응답, 회원 조회 응답에 같이 씀)
  PageResponse,
  Payment,
  PaymentMethod,
  PresignedUploadResponse,
  StageToken,
  SellerProfile,
  SellerProfileRegisterRequest,
  SellerProfileUpdateRequest,
  SellerPayoutList,
  Settlement,
  SettlementPaymentStatus,
  Shipment,
  ShippingAddressRequest,
} from '@/types';

// 서버 렌더링과 브라우저가 사용하는 API 주소를 구분한다. 인증 헤더는 브라우저 요청에만 붙인다.
const isServer = typeof window === 'undefined';

export const api = axios.create({
  baseURL: isServer
    ? process.env.BACKEND_ORIGIN || process.env.NEXT_PUBLIC_API_BASE_URL
    : process.env.NEXT_PUBLIC_API_BASE_URL,
  timeout: 4000,
  headers: { 'Content-Type': 'application/json' },
});

// 로그인 토큰을 붙이는 인터셉터 (인증 방식이 정해지면 여기서 처리)
api.interceptors.request.use((config) => {
  if (typeof window !== 'undefined') {
    const token = window.localStorage.getItem('accessToken');
    if (token && !config.headers.has('Authorization')) {
      config.headers.Authorization = `Bearer ${token}`;
    }
  }
  return config;
});

// 다른 기기에서 같은 계정으로 로그인하면 백엔드가 이전 토큰을 401 { code: 'SESSION_REPLACED' }로 거절한다.
// (백엔드 중복 로그인 차단: 나중 로그인 우선)
export const SESSION_REPLACED_CODE = 'SESSION_REPLACED';
// 로그인 화면이 안내 문구를 띄울 때 보는 주소 값. 토큰 같은 민감정보는 넣지 않는다.
export const SESSION_REPLACED_REASON = 'session-replaced';

// 한 화면에서 여러 요청이 동시에 SESSION_REPLACED를 받아도 정리와 이동은 한 번만 한다.
let sessionReplacedHandled = false;

/** 세션이 다른 기기 로그인으로 끝났다는 401 응답인지 */
export function isSessionReplaced(error: unknown): boolean {
  return (
    axios.isAxiosError(error) &&
    error.response?.status === 401 &&
    (error.response.data as { code?: string } | undefined)?.code === SESSION_REPLACED_CODE
  );
}

/**
 * 저장된 로그인 정보를 지우고 로그인 화면으로 보낸다.
 * - accessToken: 요청 인터셉터가 읽는 키. 지우지 않으면 옛 토큰이 계속 붙어 모든 요청이 401이 된다.
 * - artbid-auth: zustand persist 저장소(lib/auth.ts). 새로고침 후에도 로그인 상태로 복원되지 않게 같이 지운다.
 * lib/auth.ts는 클라이언트 전용 모듈이라 서버에서도 쓰이는 이 파일에서 가져오지 않고 저장 키를 직접 지운다.
 * 페이지를 새로 불러오므로 메모리의 로그인 상태와 실시간 연결(SSE)도 함께 정리된다.
 */
function handleSessionReplaced() {
  if (sessionReplacedHandled) return;
  sessionReplacedHandled = true;
  try {
    window.localStorage.removeItem('accessToken');
    window.localStorage.removeItem('artbid-auth');
  } catch {
    // 저장소 접근이 막힌 환경이어도 로그인 화면 이동은 진행한다.
  }
  window.location.replace(`/login?reason=${SESSION_REPLACED_REASON}`);
}

api.interceptors.response.use(
  (response) => response,
  (error) => {
    // 서버 렌더링 중에는 브라우저 저장소와 화면 이동이 없으므로 브라우저에서만 처리한다.
    if (typeof window !== 'undefined' && isSessionReplaced(error)) {
      handleSessionReplaced();
    }
    // 호출한 화면의 기존 에러 처리는 그대로 동작하게 에러를 넘긴다.
    return Promise.reject(error);
  },
);

export type ArtworkQuery = {
  keyword?: string;
  status?: ArtworkStatus;
  auctionStatuses?: AuctionStatus[];
  category?: Artwork['category'];
  page?: number;
  size?: number;
  sort?: 'latest' | 'priceAsc' | 'priceDesc';
};

type ArtworkPage = PageResponse<Artwork> & { auctionStatuses?: AuctionStatus[] };

export async function fetchArtworkPage(params?: ArtworkQuery, signal?: AbortSignal): Promise<ArtworkPage> {
  const { auctionStatuses, ...otherParams } = params ?? {};
  const res = await api.get<ArtworkPage>('/api/artworks', {
    params: { ...otherParams, auctionStatus: auctionStatuses?.join(',') }, signal,
  });
  return res.data;
}

// 기존 판매자·관리자 호출과의 호환용. 공개 목록은 페이지 응답을 사용한다.
export async function fetchArtworks(params?: ArtworkQuery): Promise<Artwork[]> {
  return (await fetchArtworkPage(params)).content;
}

export async function fetchArtworkDetail(artworkId: number): Promise<ArtworkDetail> {
  const res = await api.get<ArtworkDetail>(`/api/artworks/${artworkId}`);
  return res.data;
}

// -----------------------------------------------------------------------
// 작가(Artist) 검색/등록 — 작품 등록 화면에서 "기존 작가 선택" 또는 "새 작가 등록"에 씀
// -----------------------------------------------------------------------

/** keyword로 작가를 검색. keyword를 비우면 전체 목록(최신순)을 돌려준다. */
export async function fetchArtists(params?: {
  keyword?: string;
  page?: number;
  size?: number;
}): Promise<ArtistPageResponse> {
  const res = await api.get<ArtistPageResponse>('/api/artists', { params });
  return res.data;
}

export async function createArtist(request: ArtistCreateRequest): Promise<Artist> {
  const res = await api.post<Artist>('/api/artists', request);
  return res.data;
}

// -----------------------------------------------------------------------
// 작품 등록 — POST /api/artworks
// 성공하면 생성된 작품(ArtworkDetail, id 포함)을 돌려준다.
// 등록 직후 상태는 PENDING_REVIEW라 어드민 승인 전까지 공개 목록에는 안 보인다.
// -----------------------------------------------------------------------
export async function createArtwork(request: ArtworkCreateRequest): Promise<ArtworkDetail> {
  const res = await api.post<ArtworkDetail>('/api/artworks', request);
  return res.data;
}

// -----------------------------------------------------------------------
// 어드민: 작품 심사(승인/반려), 경매 생성/상태 변경
// -----------------------------------------------------------------------

export async function approveArtwork(artworkId: number): Promise<void> {
  await api.post(`/api/artworks/${artworkId}/approve`);
}

export async function rejectArtwork(artworkId: number): Promise<void> {
  await api.post(`/api/artworks/${artworkId}/reject`);
}

/** 이미 공개된(PREVIEW/IN_AUCTION) 작품을 다시 비공개(REJECTED)로 내린다. */
export async function unpublishArtwork(artworkId: number): Promise<void> {
  await api.post(`/api/artworks/${artworkId}/unpublish`);
}

/** 작품에 경매를 새로 연다. 성공하면 생성된 경매(Auction, id 포함)를 돌려준다. */
export async function createAuction(request: AuctionCreateRequest): Promise<Auction> {
  const res = await api.post<Auction>('/api/auctions', request);
  return res.data;
}

/**
 * 경매 상태를 어드민이 직접 바꾼다 (예: PREVIEW -> ONGOING으로 열기).
 * 지금은 시간에 맞춰 자동으로 상태가 바뀌는 기능이 없어서, 실제로 입찰이 가능하게 하려면
 * 이 함수로 상태를 ONGOING으로 바꿔줘야 한다.
 */
export async function updateAuctionStatus(auctionId: number, status: AuctionStatus): Promise<void> {
  await api.patch(`/api/auctions/${auctionId}/status`, { status });
}

/**
 * 마감된 경매의 작품을 시작가부터 새 경매로 바로 연다. 응답은 새로 만든 경매다.
 * 미결제 낙찰 정산은 서버에서 무효가 되고, 결제 완료나 진행 중인 경매는 409로 거절된다.
 */
export async function reopenAuction(auctionId: number, durationMinutes: number): Promise<Auction> {
  const res = await api.post<Auction>(`/api/auctions/${auctionId}/reopen`, { durationMinutes });
  return res.data;
}

// -----------------------------------------------------------------------
// 인증(로그인/회원가입) 관련 API
// 백엔드: member/controller/AuthController.java, MemberController.java
// -----------------------------------------------------------------------

/**
 * 로그인
 * POST /api/auth/login  body: { email, password }
 * 성공하면 { accessToken, memberId }를 돌려줌
 * 실패(이메일 없음/비밀번호 틀림)하면 백엔드가 404 + "이메일 또는 비밀번호가 올바르지 않습니다." 문자열을 보냄
 * → axios는 2xx가 아니면 에러를 throw하니까, 호출하는 쪽에서 try/catch로 잡으면 됨
 */
export async function login(email: string, password: string): Promise<LoginResponse> {
  const res = await api.post<LoginResponse>('/api/auth/login', { email, password });
  return res.data; // res 전체가 아니라 실제 응답 본문(JSON)만 꺼내서 반환
}

/**
 * 회원가입
 * POST /api/auth/signup  body: { email, password, name, nickname? }
 * 성공하면 201 Created + 가입된 회원 정보 { id, email, name, nickname, role }
 * nickname은 선택. 비워 두면 서버가 랜덤 닉네임(예: 불타는너구리1234)을 만든다.
 * 이미 가입된 이메일이면 404 + "이미 가입된 이메일입니다: ..." 문자열
 * 주의: 가입만 될 뿐 토큰은 안 줌 → 가입 후 로그인을 한 번 더 호출해야 로그인 상태가 됨
 * 역할(role)은 백엔드에서 항상 BIDDER(입찰자)로 고정해서 만듦
 */
export async function signUp(email: string, password: string, name: string, nickname?: string): Promise<Member> {
  const trimmed = nickname?.trim();
  // 빈 값이면 아예 보내지 않는다(undefined는 JSON에서 빠짐) → 서버가 랜덤 닉네임을 만든다
  const res = await api.post<Member>('/api/auth/signup', {
    email,
    password,
    name,
    nickname: trimmed || undefined,
  });
  return res.data;
}

/**
 * 로그아웃
 * POST /api/auth/logout → 204 No Content
 * JWT는 서버가 따로 저장하지 않는 방식이라 백엔드는 사실 아무 일도 안 함.
 * 진짜 로그아웃은 프론트에서 저장해둔 토큰을 지우는 것(useAuth의 clear)이고,
 * 이 호출은 나중에 백엔드가 토큰 블랙리스트 같은 걸 만들 때를 대비해 맞춰두는 용도
 */
export async function logout(): Promise<void> {
  await api.post('/api/auth/logout');
}

/**
 * 회원 정보 조회
 * GET /api/members/{id} → { id, email, name, role }
 * 로그인 응답에 이름이 없어서, 로그인 직후 memberId로 이걸 불러 화면에 쓸 이름을 받아옴
 */
export async function fetchMember(memberId: number, accessToken?: string): Promise<Member> {
  const res = await api.get<Member>(`/api/members/${memberId}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
  return res.data;
}

export async function fetchSellerProfile(memberId: number): Promise<SellerProfile> {
  const res = await api.get<SellerProfile>(`/api/sellers/${memberId}`);
  return res.data;
}

export async function registerSellerProfile(
  request: SellerProfileRegisterRequest,
): Promise<SellerProfile> {
  const res = await api.post<SellerProfile>('/api/sellers', request);
  return res.data;
}

export async function updateSellerProfile(
  memberId: number,
  request: SellerProfileUpdateRequest,
): Promise<SellerProfile> {
  const res = await api.patch<SellerProfile>(`/api/sellers/${memberId}`, request);
  return res.data;
}

/** 본인 이름 또는 닉네임 수정. 보낸 항목만 바뀐다. 이메일과 역할은 변경하지 않는다. */
export async function updateMember(
  memberId: number,
  request: { name?: string; nickname?: string },
  accessToken?: string,
): Promise<Member> {
  const res = await api.patch<Member>(`/api/members/${memberId}`, request, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
  return res.data;
}

/**
 * 에러를 화면에 보여줄 문구로 바꿔주는 도우미 함수
 * 백엔드 GlobalExceptionHandler는 에러 메시지를 JSON이 아닌 "그냥 문자열"로 보내줌
 *   예) "이메일 또는 비밀번호가 올바르지 않습니다."
 * - 문자열 응답과 회원 API의 { code, message } 응답을 지원
 * - 서버가 꺼져 있거나 네트워크 오류라 응답 자체가 없으면 → fallback(기본 문구) 사용
 */
export function errorMessage(error: unknown, fallback: string): string {
  if (axios.isAxiosError(error)) {
    const data = error.response?.data;
    if (typeof data === 'string' && data) return data;
    if (data && typeof data.message === 'string' && data.message) return data.message;
  }
  return fallback;
}

export async function fetchAuction(auctionId: number, signal?: AbortSignal): Promise<Auction> {
  const res = await api.get<Auction>(`/api/auctions/${auctionId}/current-price`, { signal });
  return res.data;
}

export async function fetchAuctionLive(auctionId: number, signal?: AbortSignal): Promise<AuctionLiveView> {
  const res = await api.get<AuctionLiveView>(`/api/auctions/${auctionId}/live`, { signal });
  return res.data;
}

/** 입찰자는 서버가 로그인 토큰으로 정한다. 요청 본문에는 금액만 보낸다. 비로그인이면 401. */
export async function submitBid(auctionId: number, price: number): Promise<BidResult> {
  const res = await api.post<BidResult>(`/api/auctions/${auctionId}/bids`, { price });
  return res.data;
}

/** 경매의 입찰 기록 (최신순 정렬은 호출하는 쪽에서 한다). 취소된 입찰도 canceled=true로 포함된다. */
export async function fetchBids(auctionId: number, signal?: AbortSignal): Promise<Bid[]> {
  const res = await api.get<Bid[]>(`/api/auctions/${auctionId}/bids`, { signal });
  return res.data;
}

export const AUCTION_LIVE_EVENTS = ['auction-live', 'auction-tick'] as const;

/**
 * 경매 실시간 이벤트 구독 (SSE, GET /ws/auctions/{id}).
 * 백엔드는 이름 있는 이벤트로 AuctionLiveView를 보낸다.
 * - auction-live: 구독 직후 현재 상태(SNAPSHOT), 입찰, 입찰 취소, 마감
 * - auction-tick: 잔여시간 보정용 주기 동기화
 * 이름 없는 이벤트(onmessage)는 이전 화면 호환용이라 구독하지 않는다.
 * onOpen/onError로 연결 상태를 알리고, cleanup 함수를 반환하니 useEffect에서 정리한다.
 */
export function subscribeAuctionEvents(
  auctionId: number,
  onEvent: (view: AuctionLiveView) => void,
  handlers?: { onOpen?: () => void; onError?: () => void },
): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
  const source = new EventSource(`${base}/ws/auctions/${auctionId}`);

  const listener = (event: MessageEvent) => {
    try {
      onEvent(JSON.parse(event.data) as AuctionLiveView);
    } catch {
      // 형식이 맞지 않는 이벤트는 무시한다.
    }
  };
  AUCTION_LIVE_EVENTS.forEach((name) => source.addEventListener(name, listener));
  source.onopen = () => handlers?.onOpen?.();
  source.onerror = () => handlers?.onError?.();

  return () => {
    AUCTION_LIVE_EVENTS.forEach((name) => source.removeEventListener(name, listener));
    source.close();
  };
}

// -----------------------------------------------------------------------
// 알림 (로그인 필요, 본인 알림만). 백엔드: notification/controller/NotificationController.java
// -----------------------------------------------------------------------

export async function fetchNotifications(params?: {
  page?: number;
  size?: number;
}): Promise<NotificationPage> {
  const res = await api.get<NotificationPage>('/api/notifications', { params });
  return res.data;
}

export async function markNotificationRead(notificationId: number): Promise<Notification> {
  const res = await api.patch<Notification>(`/api/notifications/${notificationId}/read`);
  return res.data;
}

export async function markAllNotificationsRead(): Promise<number> {
  const res = await api.patch<{ updatedCount: number }>('/api/notifications/read-all');
  return res.data.updatedCount;
}

// -----------------------------------------------------------------------
// 라이브 스트리밍 (AWS IVS Real-Time, 스테이지 기준)
// 방송 시작/종료는 위탁자만, 스테이지 참여 토큰은 위탁자(PUBLISH)·시청자(SUBSCRIBE, 비로그인 포함)
// 둘 다 같은 엔드포인트에서 받는다 — 서버가 요청자가 위탁자 본인인지 보고 역할을 정해준다.
// -----------------------------------------------------------------------

export async function startStream(auctionId: number): Promise<Livestream> {
  const res = await api.post<Livestream>(`/api/auctions/${auctionId}/stream/start`);
  return res.data;
}

export async function endStream(auctionId: number): Promise<void> {
  await api.post(`/api/auctions/${auctionId}/stream/end`);
}

export async function fetchStream(auctionId: number): Promise<Livestream> {
  const res = await api.get<Livestream>(`/api/auctions/${auctionId}/stream`);
  return res.data;
}

export async function issueStageToken(auctionId: number): Promise<StageToken> {
  const res = await api.post<StageToken>(`/api/auctions/${auctionId}/stream/tokens`);
  return res.data;
}

/** 경매 라이브 시청 페이지 QR코드(PNG) 주소. api 인스턴스를 거치지 않는 <img src>라 baseURL을 직접 붙인다. */
export function qrCodeUrl(auctionId: number): string {
  const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
  return `${base}/api/auctions/${auctionId}/qrcode`;
}

// -----------------------------------------------------------------------
// 라이브 채팅. 백엔드: chat/controller/LiveChatController.java
// 조회는 누구나, 전송은 로그인 회원만 방송이 열려 있는 동안 할 수 있다.
// 오류 응답은 { code, message } 형식이다 (401 CHAT_AUTH_REQUIRED, 409 CHAT_NOT_AVAILABLE,
// 429 CHAT_RATE_LIMITED, 400 CHAT_INVALID_MESSAGE).
// -----------------------------------------------------------------------

export const CHAT_MAX_LENGTH = 200;

/** 최근 대화를 오래된 순으로 가져온다. beforeId를 주면 그보다 이전 대화를 가져온다. */
export async function fetchChatMessages(
  auctionId: number,
  params?: { beforeId?: number; size?: number },
  signal?: AbortSignal,
): Promise<ChatMessage[]> {
  const res = await api.get<ChatMessage[]>(`/api/auctions/${auctionId}/chat/messages`, { params, signal });
  return res.data;
}

export async function sendChatMessage(auctionId: number, content: string): Promise<ChatMessage> {
  const res = await api.post<ChatMessage>(`/api/auctions/${auctionId}/chat/messages`, { content });
  return res.data;
}

/**
 * 새 채팅 메시지 구독. 경매 실시간 구독과 같은 SSE(GET /ws/auctions/{id})의 auction-chat 이벤트로 온다.
 * EventSource는 끊기면 스스로 다시 붙는다. 다시 붙었을 때(onOpen) 놓친 대화는 조회 API로 채운다.
 */
export function subscribeAuctionChat(
  auctionId: number,
  onMessage: (message: ChatMessage) => void,
  handlers?: { onOpen?: () => void },
): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
  const source = new EventSource(`${base}/ws/auctions/${auctionId}`);

  const listener = (event: MessageEvent) => {
    try {
      onMessage(JSON.parse(event.data) as ChatMessage);
    } catch {
      // 형식이 맞지 않는 이벤트는 무시한다.
    }
  };
  source.addEventListener('auction-chat', listener);
  source.onopen = () => handlers?.onOpen?.();

  return () => {
    source.removeEventListener('auction-chat', listener);
    source.close();
  };
}

// -----------------------------------------------------------------------
// 라이브 편성: 한 방송에서 여러 작품을 차례로 진행한다. 백엔드: liveshow/controller/LiveShowController.java
// 조회와 시청 토큰은 누구나, 시작/다음 작품/종료는 그 라이브의 진행자만 할 수 있다(서버가 확인).
// 오류 응답은 { code, message } 형식이다 (401 LIVE_SHOW_AUTH_REQUIRED, 403 LIVE_SHOW_FORBIDDEN,
// 404 LIVE_SHOW_NOT_FOUND, 409 LIVE_SHOW_CONFLICT).
// 현재 작품의 현재가와 남은 시간은 그 작품 경매의 SSE(/ws/auctions/{auctionId})로 받는다.
// -----------------------------------------------------------------------

/** 상태를 주지 않으면 서버가 방송 중(LIVE)인 라이브를 돌려준다. */
export async function fetchLiveShows(status?: LiveShowStatus, signal?: AbortSignal): Promise<LiveShowSummary[]> {
  const res = await api.get<LiveShowSummary[]>('/api/live-shows', { params: status ? { status } : undefined, signal });
  return res.data;
}

export async function fetchLiveShow(showId: number, signal?: AbortSignal): Promise<LiveShowDetail> {
  const res = await api.get<LiveShowDetail>(`/api/live-shows/${showId}`, { signal });
  return res.data;
}

/** 위탁자만. lots 순서가 진행 순서이고 작품마다 진행 시간(1~60분)을 정한다. */
export async function createLiveShow(request: LiveShowCreateRequest): Promise<LiveShowDetail> {
  const res = await api.post<LiveShowDetail>('/api/live-shows', request);
  return res.data;
}

/** 위탁자 본인 작품 목록(GET /api/artworks/mine). 경매가 열린 작품은 auctionId가 있다. */
export async function fetchMyArtworks(
  params?: { page?: number; size?: number },
  signal?: AbortSignal,
  accessToken?: string,
): Promise<PageResponse<MyArtworkSummary>> {
  const res = await api.get<PageResponse<MyArtworkSummary>>('/api/artworks/mine', {
    params, signal, ...(accessToken ? { headers: { Authorization: `Bearer ${accessToken}` } } : {}),
  });
  return res.data;
}

/** 심사 대기·반려 작품도 소유자 본인만 조회한다. */
export async function fetchMyArtwork(artworkId: number, request: MemberRequest): Promise<ArtworkDetail> {
  const res = await api.get<ArtworkDetail>(`/api/artworks/mine/${artworkId}`, memberRequestConfig(request));
  return res.data;
}

export async function startLiveShow(showId: number): Promise<LiveShowDetail> {
  const res = await api.post<LiveShowDetail>(`/api/live-shows/${showId}/start`);
  return res.data;
}

/** 다음 작품의 경매를 연다. 현재 작품 경매가 마감되기 전이면 409. */
export async function openNextLot(showId: number): Promise<LiveShowDetail> {
  const res = await api.post<LiveShowDetail>(`/api/live-shows/${showId}/lots/next`);
  return res.data;
}

/** 예정 상태의 라이브를 취소하고 아직 열리지 않은 작품의 편성을 해제한다. */
export async function cancelLiveShow(showId: number): Promise<LiveShowDetail> {
  const res = await api.post<LiveShowDetail>(`/api/live-shows/${showId}/cancel`);
  return res.data;
}

export async function endLiveShow(showId: number): Promise<LiveShowDetail> {
  const res = await api.post<LiveShowDetail>(`/api/live-shows/${showId}/end`);
  return res.data;
}

/** 진행자는 PUBLISH, 그 외(비로그인 포함)는 SUBSCRIBE 토큰을 받는다. LIVE가 아니면 409. */
export async function issueLiveShowToken(showId: number): Promise<StageToken> {
  const res = await api.post<StageToken>(`/api/live-shows/${showId}/stream/tokens`);
  return res.data;
}

export async function fetchLiveShowChatMessages(
  showId: number,
  params?: { beforeId?: number; size?: number },
  signal?: AbortSignal,
): Promise<ChatMessage[]> {
  const res = await api.get<ChatMessage[]>(`/api/live-shows/${showId}/chat/messages`, { params, signal });
  return res.data;
}

export async function sendLiveShowChatMessage(showId: number, content: string): Promise<ChatMessage> {
  const res = await api.post<ChatMessage>(`/api/live-shows/${showId}/chat/messages`, { content });
  return res.data;
}

/**
 * 라이브 편성 실시간 구독 (SSE, GET /ws/live-shows/{showId}).
 * show-state: 구독 직후 현재 상태, 시작, 다음 작품 열기, 종료. show-chat: 새 채팅 메시지.
 * 끊겼다 다시 붙으면 서버가 show-state를 다시 보내 놓친 작품 전환을 따라잡는다.
 */
export function subscribeLiveShow(
  showId: number,
  handlers: {
    onState?: (state: LiveShowState) => void;
    onChat?: (message: ChatMessage) => void;
    onOpen?: () => void;
  },
): () => void {
  if (typeof window === 'undefined' || typeof EventSource === 'undefined') {
    return () => {};
  }

  const base = process.env.NEXT_PUBLIC_API_BASE_URL ?? '';
  const source = new EventSource(`${base}/ws/live-shows/${showId}`);

  const parse = <T,>(event: MessageEvent): T | null => {
    try {
      return JSON.parse(event.data) as T;
    } catch {
      return null; // 형식이 맞지 않는 이벤트는 무시한다.
    }
  };
  const stateListener = (event: MessageEvent) => {
    const state = parse<LiveShowState>(event);
    if (state) handlers.onState?.(state);
  };
  const chatListener = (event: MessageEvent) => {
    const message = parse<ChatMessage>(event);
    if (message) handlers.onChat?.(message);
  };
  if (handlers.onState) source.addEventListener('show-state', stateListener);
  if (handlers.onChat) source.addEventListener('show-chat', chatListener);
  source.onopen = () => handlers.onOpen?.();

  return () => {
    source.removeEventListener('show-state', stateListener);
    source.removeEventListener('show-chat', chatListener);
    source.close();
  };
}

// -----------------------------------------------------------------------
// 작품 미디어 업로드 (사진 / 영상 / 3D 모델)
// 1) presigned URL 발급 → 2) S3에 직접 PUT → 3) /complete로 업로드 완료 알림
// /complete에는 1)에서 받은 objectKey와 mediaType을 그대로 돌려보내야 한다.
// (백엔드가 완료 시점에는 contentType을 알 수 없어 mediaType으로 PHOTO/VIDEO를 구분함 — 백엔드 이슈 #11)
// -----------------------------------------------------------------------

export async function requestMediaUploadUrl(
  artworkId: number,
  fileName: string,
  contentType: string,
  request: MemberRequest,
): Promise<PresignedUploadResponse> {
  const res = await api.post<PresignedUploadResponse>(
    `/api/artworks/${artworkId}/media/presigned-url`,
    null,
    {
      ...memberRequestConfig(request),
      params: { fileName, contentType },
    },
  );
  return res.data;
}

export async function completeMediaUpload(
  artworkId: number,
  objectKey: string,
  mediaType: PresignedUploadResponse['mediaType'],
  request: MemberRequest,
): Promise<void> {
  await api.post(`/api/artworks/${artworkId}/media/complete`, null, {
    ...memberRequestConfig(request),
    params: { objectKey, mediaType },
  });
}

/** 서명된 URL에는 앱의 인증 헤더를 추가하지 않는다. */
export async function putArtworkMedia(presigned: PresignedUploadResponse, file: File, signal: AbortSignal) {
  const putRes = await fetch(presigned.uploadUrl, {
    method: 'PUT',
    headers: { 'Content-Type': file.type || 'application/octet-stream' },
    body: file,
    signal,
  });
  if (!putRes.ok) throw new Error(`미디어 전송 실패 (HTTP ${putRes.status})`);
}

// -----------------------------------------------------------------------
// 정산·결제·지급 (로그인 필요). 백엔드: settlement/, payment/ 패키지
// 흐름: 결제 요청(TOSS) → 토스 결제창 → 성공하면 승인(confirm) / 취소·실패하면 취소(cancel)
// -----------------------------------------------------------------------

export type MemberRequest = { accessToken: string; signal: AbortSignal };

function memberRequestConfig(request: MemberRequest) {
  return {
    headers: { Authorization: `Bearer ${request.accessToken}` },
    signal: request.signal,
  };
}

export async function fetchMyBids(
  request: MemberRequest,
  page: number,
  size = 20,
): Promise<PageResponse<MyBid>> {
  const res = await api.get<PageResponse<MyBid>>('/api/bids/me', {
    ...memberRequestConfig(request),
    params: { page, size },
  });
  return res.data;
}

export async function fetchMyFavorites(
  request: MemberRequest,
  page: number,
  size = 20,
): Promise<PageResponse<FavoriteArtwork>> {
  const res = await api.get<PageResponse<FavoriteArtwork>>('/api/favorites/me', {
    ...memberRequestConfig(request),
    params: { page, size },
  });
  return res.data;
}

export async function fetchFavoriteStatus(artworkId: number, request: MemberRequest): Promise<boolean> {
  const res = await api.get<{ favorite: boolean }>(
    `/api/favorites/${artworkId}`, memberRequestConfig(request),
  );
  return res.data.favorite;
}

export async function updateFavorite(artworkId: number, favorite: boolean, request: MemberRequest) {
  await api.request({
    ...memberRequestConfig(request),
    url: `/api/favorites/${artworkId}`,
    method: favorite ? 'PUT' : 'DELETE',
  });
}

export async function fetchMySellerPayouts(
  accessToken: string,
  signal: AbortSignal,
): Promise<SellerPayoutList> {
  const res = await api.get<SellerPayoutList>('/api/settlements/payouts/me', {
    headers: { Authorization: `Bearer ${accessToken}` },
    signal,
  });
  return res.data;
}

/** 내 정산 목록. status를 주면 그 상태만 돌려준다. */
export async function fetchMySettlements(
  status?: SettlementPaymentStatus,
  request?: MemberRequest,
): Promise<Settlement[]> {
  const res = await api.get<Settlement[]>('/api/settlements/me', {
    ...(request && memberRequestConfig(request)),
    params: status ? { status } : undefined,
  });
  return res.data;
}

export async function fetchSettlement(settlementId: number, request: MemberRequest): Promise<Settlement> {
  const res = await api.get<Settlement>(`/api/settlements/${settlementId}`, memberRequestConfig(request));
  return res.data;
}

export async function fetchShipment(settlementId: number, request: MemberRequest): Promise<Shipment> {
  const res = await api.get<Shipment>(
    `/api/settlements/${settlementId}/shipment`,
    memberRequestConfig(request),
  );
  return res.data;
}

export async function saveShippingAddress(
  settlementId: number,
  address: ShippingAddressRequest,
  request: MemberRequest,
): Promise<Shipment> {
  const res = await api.put<Shipment>(
    `/api/settlements/${settlementId}/shipment`,
    address,
    memberRequestConfig(request),
  );
  return res.data;
}

export async function saveShipmentTracking(
  settlementId: number,
  tracking: { carrier: string; trackingNumber: string },
  request: MemberRequest,
): Promise<Shipment> {
  const res = await api.put<Shipment>(
    `/api/settlements/${settlementId}/shipment/tracking`,
    tracking,
    memberRequestConfig(request),
  );
  return res.data;
}

/** 경매 상세. 정산에는 auctionId만 있어서 작품 이름·이미지를 보여 주려면 이걸 따로 부른다. */
export async function fetchAuctionSummary(auctionId: number, signal?: AbortSignal): Promise<AuctionSummary> {
  const res = await api.get<AuctionSummary>(`/api/auctions/${auctionId}`, { signal });
  return res.data;
}

export async function fetchActiveSettlementPayment(
  settlementId: number,
  request: MemberRequest,
): Promise<import('@/types').ActiveSettlementPayment> {
  const res = await api.get<import('@/types').ActiveSettlementPayment>(
    `/api/settlements/${settlementId}/payments/active`,
    memberRequestConfig(request),
  );
  return res.data;
}

/**
 * 결제 요청을 만든다. 금액은 서버가 정산 금액으로 정한다 (요청에 금액을 보내지 않음).
 * TOSS는 요청만 만들고(202, REQUESTED) 돌아온다 → 이 결제의 id로 토스 결제창을 띄운다.
 */
export async function requestPayment(
  settlementId: number,
  method: PaymentMethod,
  accessToken?: string,
): Promise<Payment> {
  const res = await api.post<Payment>(`/api/settlements/${settlementId}/payments`, { method }, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
  return res.data;
}

export async function fetchPayment(paymentId: number, accessToken?: string): Promise<Payment> {
  const res = await api.get<Payment>(`/api/payments/${paymentId}`, {
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
  return res.data;
}

/**
 * 토스 결제창이 성공 주소로 돌려보내면 받은 paymentKey, orderId로 최종 승인을 요청한다.
 * 서버가 토스 승인 API까지 다녀오므로 기본 4초보다 길게 기다린다.
 */
export async function confirmTossPayment(
  paymentId: number,
  paymentKey: string,
  orderId: string,
  accessToken?: string,
): Promise<Payment> {
  const res = await api.post<Payment>(
    `/api/payments/${paymentId}/confirm`,
    { paymentKey, orderId },
    { timeout: 15000, headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined },
  );
  return res.data;
}

/**
 * 결제창에서 취소·실패했을 때 부른다. 서버가 토스에 확인한 뒤 결제를 정리해서 바로 다시 결제할 수 있게 한다.
 * 토스가 아직 진행 중이라고 답하면 409(PAYMENT_IN_PROGRESS)가 온다.
 */
export async function cancelPayment(paymentId: number, accessToken?: string): Promise<Payment> {
  const res = await api.post<Payment>(`/api/payments/${paymentId}/cancel`, undefined, {
    timeout: 10000,
    headers: accessToken ? { Authorization: `Bearer ${accessToken}` } : undefined,
  });
  return res.data;
}

// 토스 주문번호 규칙. 서버도 같은 규칙("payment_" + 결제ID)으로 주문번호를 검사한다 (PaymentService.confirmToss).
const ORDER_ID_PREFIX = 'payment_';

export function paymentOrderId(paymentId: number): string {
  return `${ORDER_ID_PREFIX}${paymentId}`;
}

/** 토스가 돌려준 orderId에서 결제 ID를 꺼낸다. 형식이 다르면 null. */
export function paymentIdFromOrderId(orderId: string | null): number | null {
  const match = orderId?.match(/^payment_(\d+)$/);
  return match ? Number(match[1]) : null;
}

