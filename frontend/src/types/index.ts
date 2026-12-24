// 백엔드 엔티티(JSON 직렬화) 기준 타입입니다. 실제 응답 DTO가 따로 생기면 그에 맞춰 조정하세요.

export type ArtworkStatus = "PENDING_REVIEW" | "PREVIEW" | "IN_AUCTION" | "SOLD" | "REJECTED";

export type ArtworkCategory =
  | "PAINTING"
  | "DRAWING"
  | "PRINT"
  | "PHOTOGRAPHY"
  | "SCULPTURE"
  | "CRAFT"
  | "MIXED_MEDIA"
  | "DIGITAL"
  | "OTHER";

// GET /api/artworks 목록 항목 기준. consignorId·certificateUrl은 목록 응답에 없고 상세에만 있어 optional.
export interface Artwork {
  id: number;
  consignorId?: number | null;
  artistId?: number | null;
  artistName?: string | null;
  category?: ArtworkCategory | null;
  title: string;
  startPrice: number;
  estimatedPrice: number | null;
  certificateUrl?: string | null;
  imageUrl: string | null;
  status: ArtworkStatus;
  auctionId?: number | null;
}

export interface ArtworkDetailArtist {
  id: number;
  name: string;
  profileImageUrl: string | null;
}

export interface ArtworkDetailMedia {
  id: number;
  mediaType: MediaType;
  url: string | null;
  sourceUrl: string | null;
  sortOrder: number;
}

export interface ArtworkDetail {
  auctionId: number | null;
  id: number;
  consignorId: number | null;
  artist: ArtworkDetailArtist | null;
  title: string;
  description: string | null;
  category: ArtworkCategory | null;
  medium: string | null;
  widthCm: number | null;
  heightCm: number | null;
  depthCm: number | null;
  productionYear: number | null;
  startPrice: number;
  estimatedPrice: number | null;
  certificateUrl: string | null;
  imageUrl: string | null;
  status: ArtworkStatus;
  media: ArtworkDetailMedia[];
  createdAt: string;
  updatedAt: string;
}

// 목록 API 공통 페이지 응답
export interface PageResponse<T> {
  content: T[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface MyBid {
  auctionId: number;
  price: number;
  createdAt: string;
  canceled: boolean;
}

export interface FavoriteArtwork {
  artworkId: number;
  title: string;
  imageUrl: string | null;
  artistName?: string | null;
  productionYear?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  depthCm?: number | null;
  medium?: string | null;
}

export type AuctionStatus = "SCHEDULED" | "PREVIEW" | "ONGOING" | "EXTENDED" | "CLOSED";

export interface Auction {
  id: number;
  artworkId: number;
  startPrice: number;
  currentPrice: number;
  minBidUnit: number;
  previewStart: string;
  previewEnd: string;
  auctionEndAt: string;
  status: AuctionStatus;
}

// 백엔드 BidService.BidResponse와 필드명이 같아야 한다. GET /api/auctions/{id}/bids
export interface Bid {
  bidId: number;
  bidderId: number;
  price: number;
  createdAt: string;
  canceled: boolean;
  canceledAt: string | null;
}

// 백엔드 notification/dto. GET /api/notifications
export type NotificationType =
  | "AUCTION_WON"
  | "OUTBID"
  | "PAYMENT_COMPLETED"
  | "PAYMENT_DEADLINE"
  | "SHIPMENT_SHIPPED"
  | "PAYOUT_READY";

export interface Notification {
  id: number;
  type: NotificationType;
  title: string;
  message: string;
  linkUrl: string | null;
  read: boolean;
  createdAt: string;
  readAt: string | null;
}

export interface NotificationPage extends PageResponse<Notification> {
  unreadCount: number;
}

// 백엔드 AuctionLiveView. GET /api/auctions/{id}/live 응답과 SSE auction-live, auction-tick 이벤트가 같은 모양이다.
export interface AuctionLiveView {
  auctionId: number;
  currentPrice: number;
  minBidUnit: number;
  nextMinPrice: number;
  auctionEndAt: string;
  status: AuctionStatus;
  remainingSeconds: number;
  serverTime: string;
  version: number;
  reason: "SNAPSHOT" | "TICK" | "BID" | "BID_CANCELED" | "CLOSED";
  extended: boolean;
}

export interface BidResult {
  currentPrice: number;
  auctionEndAt: string;
  extended: boolean;
}

export interface Member {
  id: number;
  email: string;
  name: string;
  // 채팅처럼 다른 사람에게 보이는 곳에 쓰는 이름. 아직 정하지 않았으면 null이다.
  nickname?: string | null;
  role: "CONSIGNOR" | "BIDDER" | "ADMIN";
}

export interface SellerProfile {
  id: number;
  memberId: number;
  shopName: string;
  introduction: string | null;
  profileImageUrl: string | null;
}

export interface SellerProfileRegisterRequest {
  shopName: string;
  introduction: string;
  profileImageUrl: string;
}

export type SellerProfileUpdateRequest = Partial<SellerProfileRegisterRequest>;

// GET/POST /api/auctions/{auctionId}/stream 응답. AWS IVS Real-Time(스테이지) 기준이라
// RTMP/HLS 시절의 streamKey·ingestEndpoint·playbackUrl은 없다 — stageArn은 AWS 계정 정보가
// 담긴 내부 식별자라 응답에서도 빠진다. 대신 스테이지 참여는 StageToken으로 한다.
export interface Livestream {
  id: number;
  auctionId: number;
  status: "SCHEDULED" | "LIVE" | "ENDED";
  startedAt: string | null;
  endedAt: string | null;
}

// POST /api/auctions/{auctionId}/stream/tokens 응답.
// role이 PUBLISH면 위탁자 본인(송출), SUBSCRIBE면 그 외(시청, 비로그인 포함)다.
export interface StageToken {
  token: string;
  role: "PUBLISH" | "SUBSCRIBE";
  expiresAt: string;
}

// 라이브 채팅 메시지. GET/POST /api/auctions/{auctionId}/chat/messages 응답과
// SSE auction-chat 이벤트가 같은 모양이다. host는 그 경매의 위탁자(진행자)가 보낸 메시지인지.
export interface ChatMessage {
  id: number;
  auctionId: number;
  senderId: number;
  senderName: string;
  host: boolean;
  content: string;
  createdAt: string;
  /** 라이브 편성 채팅이면 라이브 ID, 경매 단위 채팅이면 null */
  showId?: number | null;
}

// 라이브 편성: 한 방송에서 여러 작품(Lot)을 차례로 진행한다. 백엔드 liveshow/dto/LiveShowDtos.java
export type LiveShowStatus = "SCHEDULED" | "LIVE" | "ENDED";
// WAITING: 차례 전, OPEN: 진행 중(경매가 마감되면 서버가 DONE으로 내려준다), DONE: 끝남
export type LotStatus = "WAITING" | "OPEN" | "DONE";

export interface LiveShowLot {
  lotId: number;
  lotNo: number;
  status: LotStatus;
  durationMinutes: number;
  openedAt: string | null;
  auctionId: number;
  auctionStatus: AuctionStatus | null;
  currentPrice: number | null;
  minBidUnit: number | null;
  auctionEndAt: string | null;
  artworkId: number | null;
  artworkTitle: string | null;
  artworkImageUrl: string | null;
  artistName: string | null;
  productionYear: number | null;
}

// GET /api/live-shows/{id}, 시작/다음 작품/종료 응답
export interface LiveShowDetail {
  id: number;
  hostId: number;
  hostNickname: string | null;
  title: string;
  description: string | null;
  status: LiveShowStatus;
  hostReconnecting?: boolean;
  scheduledAt: string | null;
  startedAt: string | null;
  endedAt: string | null;
  canceledAt?: string | null;
  currentLotId: number | null;
  lots: LiveShowLot[];
}

// GET /api/live-shows 목록 항목
export interface LiveShowSummary {
  id: number;
  hostId: number;
  hostNickname: string | null;
  title: string;
  status: LiveShowStatus;
  scheduledAt: string | null;
  startedAt: string | null;
  lotCount: number;
  currentLot: LiveShowLot | null;
}

// POST /api/live-shows 요청. lots 순서가 진행 순서다.
export interface LiveShowCreateRequest {
  title: string;
  description?: string;
  scheduledAt?: string;
  lots: { auctionId: number; durationMinutes: number }[];
}

// GET /api/artworks/mine 항목(백엔드 ArtworkSummaryResponse)
export interface MyArtworkSummary {
  id: number;
  title: string;
  artistId: number | null;
  artistName: string | null;
  imageUrl: string | null;
  startPrice: number;
  status: ArtworkStatus;
  auctionId: number | null;
}

// SSE show-state 이벤트. 구독 직후와 방송, 진행자 연결, 작품 차례 상태가 바뀔 때 온다.
export interface LiveShowState {
  showId: number;
  canceled?: boolean;
  status: LiveShowStatus;
  hostReconnecting?: boolean;
  currentLotId: number | null;
  currentLot: LiveShowLot | null;
}

export type MediaType = "PHOTO" | "VIDEO" | "MODEL_3D";

// POST /api/artworks/{artworkId}/media/presigned-url 응답
export interface PresignedUploadResponse {
  uploadUrl: string;
  objectKey: string;
  mediaType: MediaType;
}

export interface ArtworkMedia {
  id: number;
  artworkId: number;
  mediaType: MediaType;
  url: string | null;
  sourceUrl: string | null;
  sortOrder: number;
}

// ---------------------------------------------------------------------
// 정산·결제 — 백엔드: settlement/dto/SettlementResponse.java, payment/dto/PaymentResponse.java
// 시각은 서버(한국 시간) 기준의 시간대 없는 문자열이다. 예: "2026-11-24T14:38:06"
// ---------------------------------------------------------------------

/** 정산의 결제 상태. FAILED이면서 expiredAt이 있으면 결제 기한 만료다. */
export type SettlementPaymentStatus = "PENDING" | "PAID" | "FAILED";

export interface ActiveSettlementPayment {
  settlementStatus: SettlementPaymentStatus;
  expiredAt: string | null;
  payment: { id: number } | null;
}

export type SellerPayoutStatus = "READY" | "PAID";

export interface SellerPayout {
  id: number;
  settlementId: number;
  auctionId: number;
  artworkId: number;
  finalPrice: number;
  commissionRate: number;
  commissionAmount: number;
  payoutAmount: number;
  status: SellerPayoutStatus;
  createdAt: string;
  paidAt: string | null;
}

export interface SellerPayoutList {
  readyAmount: number;
  paidAmount: number;
  payouts: SellerPayout[];
}

/** 정산(낙찰자에게 청구하는 금액). 경매가 마감되면 서버가 낙찰자 몫으로 하나 만든다. */
export interface Settlement {
  id: number;
  auctionId: number;
  winnerId: number;
  finalPrice: number; // 낙찰가
  premiumFee: number; // 구매 수수료 (낙찰가의 10%)
  shippingFee: number; // 배송비
  totalAmount: number; // 결제할 총액 = 낙찰가 + 수수료 + 배송비
  paymentDeadlineAt: string; // 결제 기한 (마감 + 3일)
  paymentStatus: SettlementPaymentStatus;
  expiredAt: string | null;
}

export interface ShippingAddressRequest {
  recipientName: string;
  recipientPhone: string;
  zipCode: string;
  address: string;
  addressDetail: string;
  requestMemo: string;
}

export interface Shipment extends Omit<ShippingAddressRequest, "addressDetail" | "requestMemo"> {
  id: number;
  settlementId: number;
  addressDetail: string | null;
  requestMemo: string | null;
  carrier: string | null;
  trackingNumber: string | null;
  status: "READY" | "SHIPPED" | "DELIVERED";
  shippedAt: string | null;
  updatedAt: string;
}

export type PaymentMethod = "MOCK_PG" | "TOSS";

/** 결제 시도 하나의 상태. REQUESTED는 결제창을 띄웠지만 아직 결과가 확정되지 않은 상태다. */
export type PaymentStatus = "REQUESTED" | "PAID" | "FAILED";

export interface Payment {
  id: number;
  settlementId: number;
  amount: number; // 서버가 정산 금액으로 정한 결제 금액 (클라이언트가 정하지 않음)
  method: PaymentMethod;
  status: PaymentStatus;
  transactionId: string | null;
  failureReason: string | null;
  requestedAt: string;
  paidAt: string | null;
}

/** 경매 상세 (작품 이름·이미지 포함) — GET /api/auctions/{id}. 정산 목록에 작품 정보를 붙일 때 쓴다. */
export interface AuctionSummary {
  id: number;
  currentPrice: number;
  startPrice: number;
  minBidUnit: number;
  previewStart: string;
  previewEnd: string;
  auctionEndAt: string;
  status: AuctionStatus;
  title: string;
  imageUrl: string | null;
}

// ---------------------------------------------------------------------
// 아래는 백엔드에 아직 없는 화면(경매 목록 등)을 채우기 위한 프런트 전용 뷰 모델입니다.
// 실제 목록/상세 API가 생기면 이 타입은 지우고 위 백엔드 타입만으로 화면을 구성하면 됩니다.
// ---------------------------------------------------------------------

export type CatalogItem = Omit<Lot, "auction"> & {
  auction: Auction | null;
  auctionError?: string;
};

export interface Lot {
  artwork: Artwork;
  auction: Auction;
  artistName: string;
  category: string;
  images: string[];
  bidCount: number;
  viewerCount: number;
  isMock?: boolean;
}

// ---------------------------------------------------------------------
// 로그인 API(POST /api/auth/login)의 응답 모양
// 백엔드 LoginResponse.java 레코드와 필드 이름이 똑같아야 JSON이 그대로 들어옴
// ---------------------------------------------------------------------
export interface LoginResponse {
  // JWT 토큰. 이후 요청마다 "Authorization: Bearer <토큰>" 헤더로 보내면
  // 백엔드 JwtAuthenticationFilter가 이걸 읽어서 "누가 보낸 요청인지" 알아냄
  // 유효기간은 기본 1시간 (백엔드 app.jwt.validity-ms 설정)
  accessToken: string;
  // 로그인한 회원의 번호. 이름은 응답에 없어서 이 번호로 회원 정보를 따로 조회해야 함
  memberId: number;
}

// ---------------------------------------------------------------------
// 작가(Artist) 관련 타입 — GET/POST /api/artists
// ---------------------------------------------------------------------
export interface Artist {
  id: number;
  name: string;
  biography: string | null;
  birthYear: number | null;
  nationality: string | null;
  profileImageUrl: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ArtistPageResponse {
  content: Artist[];
  page: number;
  size: number;
  totalElements: number;
  totalPages: number;
}

export interface ArtistCreateRequest {
  name: string;
  biography: string;
  birthYear: number | null;
  nationality: string;
  profileImageUrl: string;
}

// ---------------------------------------------------------------------
// 작품 등록 요청 — POST /api/artworks
// 백엔드 ArtworkCreateRequest.java 레코드와 필드명이 똑같아야 한다.
// 위탁자는 서버가 로그인 토큰으로 정하므로 보내지 않는다.
// ---------------------------------------------------------------------
export interface ArtworkCreateRequest {
  artistId: number;
  title: string;
  description: string;
  category: ArtworkCategory;
  medium: string;
  widthCm: number | null;
  heightCm: number | null;
  depthCm: number | null;
  productionYear: number | null;
  startPrice: number;
  estimatedPrice: number | null;
  certificateUrl: string;
  imageUrl: string;
}

// ---------------------------------------------------------------------
// 경매 생성 요청 — POST /api/auctions (어드민 경매 상태 관리 화면에서 사용)
// 백엔드 AuctionController.AuctionCreateRequest 레코드와 필드명이 같아야 한다.
// ---------------------------------------------------------------------
export interface AuctionCreateRequest {
  artworkId: number;
  startPrice: number;
  minBidUnit: number;
  previewStart: string;
  previewEnd: string;
  auctionEndAt: string;
}
