export const NEXIFY_CATEGORIES = [
  'Entertainment Center',
  'Comedy',
  'Gaming',
  'Ads',
  'Business',
  'Life Hacks',
  'Streamer',
  'Live',
  'Gifts',
  'Sponsors',
  'Music',
  'Sports',
] as const;

export type NexifyCategory = (typeof NEXIFY_CATEGORIES)[number];

export type AccentThemeId = 'pink' | 'violet' | 'crimson' | 'emerald' | 'amber';

export interface UserProfile {
  uid: string;
  handle: string;
  displayName: string;
  bio?: string;
  serviceBio?: string;
  avatarUrl?: string;
  backgroundUrl?: string;
  accountType: 'creator' | 'business';
  followersCount: number;
  followingCount: number;
  postsCount: number;
  customersCount: number;
  freeAdsUsed: number;
  adCredits: number;
  subscriptionTier: 'free' | 'ads_10' | 'capcut_pro' | 'nexify_all';
  creatorFundingUnlocked: boolean;
  businessFundingUnlocked: boolean;
  themePreference: 'dark' | 'light';
  accentTheme?: AccentThemeId;
  regionCode?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phoneNumber?: string;
  countryDialCode?: string;
  deviceLabel?: string;
  lastIp?: string;
  lastLocation?: string;
  walletBalanceUsd: number;
  earningsUsd: number;
  onboardingCompleted: boolean;
  updatedAt?: unknown;
}

export interface PostItem {
  postId: string;
  authorId: string;
  authorHandle: string;
  authorName: string;
  authorAvatar?: string;
  category: NexifyCategory;
  mediaType: 'video' | 'image';
  mediaUrl: string;
  coverUrl?: string;
  localCacheId?: string;
  title?: string;
  caption: string;
  soundTitle?: string;
  soundArtist?: string;
  soundPreviewUrl?: string;
  soundTrimStart?: number;
  soundTrimEnd?: number;
  editorEffects?: string[];
  isAd: boolean;
  adType: 'none' | 'business' | 'product' | 'employment';
  adPhone?: string;
  adLocation?: string;
  adStreetAddress?: string;
  adPrice?: number;
  fulfillmentMode: 'none' | 'delivery' | 'collection' | 'both';
  boostLevel: number;
  boostTargets?: string[];
  externalUrl?: string;
  discloseCommercial?: boolean;
  brandPartnership?: boolean;
  videoLanguage?: string;
  aiGenerated?: boolean;
  highQualityUpload?: boolean;
  allowComments?: boolean;
  allowReuse?: boolean;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  viewsCount: number;
  regionCode?: string;
  isShowcase?: boolean;
  isOnlineStream?: boolean;
  isLocalTester?: boolean;
  isPinned?: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PostComment {
  commentId: string;
  postId: string;
  authorId: string;
  authorHandle: string;
  authorAvatar?: string;
  text: string;
  likesCount: number;
  createdAt?: unknown;
}

export interface OrderItem {
  orderId: string;
  postId: string;
  sellerId: string;
  buyerId: string;
  buyerName: string;
  buyerPhone: string;
  requestType: 'delivery' | 'collection' | 'employment';
  deliveryAddress?: string;
  note?: string;
  amountUsd: number;
  status: 'pending' | 'confirmed' | 'completed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface BookingItem {
  bookingId: string;
  userId: string;
  userName: string;
  userPhone: string;
  serviceTitle: string;
  bookingType: 'stay' | 'event' | 'creator_session' | 'business_visit';
  city: string;
  checkInDate: string;
  guests: number;
  priceUsd: number;
  status: 'pending' | 'confirmed' | 'completed';
  externalUrl?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface DirectMessageItem {
  messageId: string;
  threadId: string;
  senderId: string;
  senderHandle: string;
  recipientId: string;
  recipientHandle: string;
  text: string;
  createdAt?: unknown;
}

export interface AlibabaProductItem {
  id: string;
  title: string;
  supplierName: string;
  minOrder: string;
  unitPriceUsd: number;
  category: string;
  imageUrl: string;
  location: string;
  alibabaUrl: string;
  verifiedSupplier: boolean;
}

export interface BookingListing {
  id: string;
  title: string;
  bookingType: 'stay' | 'event' | 'creator_session' | 'business_visit';
  city: string;
  pricePerNightUsd: number;
  rating: number;
  imageUrl: string;
  bookingComUrl: string;
  lat?: number;
  lng?: number;
}

export interface LiveStreamItem {
  streamId: string;
  hostId: string;
  hostHandle: string;
  hostAvatar?: string;
  title: string;
  category: string;
  soundTitle?: string;
  status: 'live' | 'ended';
  viewerCount: number;
  giftsTotalUsd: number;
  coHostEnabled: boolean;
  isLocalTester?: boolean;
  muxPlaybackId?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LiveMessageItem {
  messageId: string;
  senderId: string;
  senderHandle: string;
  text: string;
  giftName?: string;
  giftAmountUsd: number;
  createdAt?: unknown;
}

export type PaymentMethodId =
  | 'card'
  | 'ecocash'
  | 'paynow'
  | 'play_billing'
  | 'bank_transfer'
  | 'wallet';

export interface TransactionItem {
  txId: string;
  payerId: string;
  payerEmail?: string;
  recipientId: string;
  txType: 'subscription' | 'ad_pack' | 'boost' | 'gift' | 'market_order' | 'funding_claim';
  planId: string;
  paymentMethod: PaymentMethodId;
  amountUsd: number;
  ownerSettlementEmail: string;
  status: 'settled' | 'pending';
  createdAt?: unknown;
}

export interface NotificationItem {
  notifId: string;
  recipientId: string;
  actorId: string;
  actorHandle?: string;
  type: 'like' | 'comment' | 'follow' | 'gift' | 'order' | 'funding' | 'system';
  message: string;
  read: boolean;
  createdAt?: unknown;
}

export interface DeviceContext {
  ip: string;
  deviceType: 'mobile' | 'tablet' | 'desktop';
  os: string;
  countryCode: string;
  country: string;
  city: string;
  dialCode: string;
  locationLabel: string;
  detectedAt: string;
  edgeNetwork?: string;
}

export interface MusicTrack {
  id: string;
  title: string;
  artist: string;
  genre: string;
  durationSec: number;
  previewUrl: string;
  artworkUrl: string;
  trendingScore: number;
  isFullTrack?: boolean;
  source?: 'audius' | 'itunes' | 'tiktok' | 'spotify' | 'jamendo' | 'soundstripe' | 'audiomack' | 'curated';
  postsLabel?: string;
}

export interface TrendingInsight {
  topic: string;
  growth: string;
  category: string;
  tip: string;
}

export type AppTab = 'home' | 'network' | 'create' | 'live' | 'market' | 'alerts' | 'profile' | 'settings';
