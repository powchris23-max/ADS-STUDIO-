import React, { useEffect, useState } from 'react';
import {
  Award,
  Briefcase,
  Building2,
  CalendarCheck,
  CheckCircle2,
  Clock,
  Crown,
  ExternalLink,
  Factory,
  Globe,
  Landmark,
  MapPin,
  Navigation,
  Package,
  PackageCheck,
  Plus,
  Rocket,
  Search,
  ShoppingBag,
  Sparkles,
  Star,
  Truck,
  Users,
  X,
} from 'lucide-react';
import {
  ALIBABA_DEFAULT_PRODUCTS,
  BOOKINGS_DEFAULT_LISTINGS,
  MARKET_PRODUCTS,
} from '../data/showcaseFeed';
import { OWNER_SETTLEMENT_EMAIL } from '../firebase';
import type {
  AlibabaProductItem,
  BookingItem,
  BookingListing,
  OrderItem,
  PostItem,
  TransactionItem,
  UserProfile,
} from '../types/nexify';
import { NexifyGoogleMap, type NexifyMapPin } from './NexifyGoogleMap';
import type { CheckoutPlan } from './SubscriptionCheckoutModal';

export type MarketSubTab = 'market' | 'alibaba' | 'bookings' | 'jobs' | 'earn' | 'orders';

interface MarketEarnViewProps {
  currentUser: UserProfile;
  userEmail: string;
  posts: PostItem[];
  orders: OrderItem[];
  bookings: BookingItem[];
  transactions: TransactionItem[];
  activeSubTab?: MarketSubTab;
  onChangeSubTab?: (tab: MarketSubTab) => void;
  onOpenCheckout: (plan: CheckoutPlan) => void;
  onSubmitOrder: (order: Omit<OrderItem, 'orderId' | 'createdAt' | 'updatedAt' | 'status'>) => Promise<void>;
  onSubmitBooking: (booking: Omit<BookingItem, 'bookingId' | 'createdAt' | 'updatedAt' | 'status'>) => Promise<void>;
  onLaunchAlibabaAsAd?: (item: AlibabaProductItem) => void;
  onOpenCreateJobAd?: () => void;
  onClaimFunding: (type: 'creator' | 'business') => Promise<void>;
  onUpdateOrderStatus: (orderId: string, status: 'confirmed' | 'completed') => Promise<void>;
}

export const MarketEarnView: React.FC<MarketEarnViewProps> = ({
  currentUser,
  userEmail,
  posts,
  orders,
  bookings,
  transactions,
  activeSubTab,
  onChangeSubTab,
  onOpenCheckout,
  onSubmitOrder,
  onSubmitBooking,
  onLaunchAlibabaAsAd,
  onOpenCreateJobAd,
  onClaimFunding,
  onUpdateOrderStatus,
}) => {
  const [internalTab, setInternalTab] = useState<MarketSubTab>('market');
  const sectionTab = activeSubTab ?? internalTab;
  const setSectionTab = (tab: MarketSubTab) => {
    setInternalTab(tab);
    onChangeSubTab?.(tab);
  };

  const [marketFilter, setMarketFilter] = useState<'All' | 'Glasses' | 'Specials' | 'Real Estate'>('All');
  const [arItem, setArItem] = useState<(typeof MARKET_PRODUCTS)[number] | null>(null);
  const [buyItem, setBuyItem] = useState<(typeof MARKET_PRODUCTS)[number] | null>(null);
  const [fulfillType, setFulfillType] = useState<'delivery' | 'collection'>('delivery');
  const [buyerPhone, setBuyerPhone] = useState('');
  const [buyerAddress, setBuyerAddress] = useState('');

  // Alibaba Ads state
  const [alibabaQuery, setAlibabaQuery] = useState('');
  const [alibabaCategory, setAlibabaCategory] = useState('All');
  const [alibabaProducts, setAlibabaProducts] = useState<AlibabaProductItem[]>(ALIBABA_DEFAULT_PRODUCTS);
  const [loadingAlibaba, setLoadingAlibaba] = useState(false);

  // Bookings state
  const [bookingQuery, setBookingQuery] = useState('');
  const [bookingCity, setBookingCity] = useState('');
  const [bookingTypeFilter, setBookingTypeFilter] = useState<string>('all');
  const [bookingListings, setBookingListings] = useState<BookingListing[]>(BOOKINGS_DEFAULT_LISTINGS);
  const [activeBookingModal, setActiveBookingModal] = useState<BookingListing | null>(null);
  const [bookingPhone, setBookingPhone] = useState('');
  const [bookingDate, setBookingDate] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() + 2);
    return d.toISOString().split('T')[0];
  });
  const [bookingGuests, setBookingGuests] = useState('2');

  // Jobs & Hiring state
  const [jobQuery, setJobQuery] = useState('');
  const [applyJobPost, setApplyJobPost] = useState<PostItem | null>(null);
  const [applicantPhone, setApplicantPhone] = useState('');
  const [applicantPitch, setApplicantPitch] = useState('');

  // Out for Delivery tracker modal
  const [trackedOrder, setTrackedOrder] = useState<OrderItem | null>(null);
  const [geocodedDest, setGeocodedDest] = useState<{ lat: number; lng: number; address: string } | null>(null);

  useEffect(() => {
    if (!trackedOrder) {
      setGeocodedDest(null);
      return;
    }
    const addr = trackedOrder.deliveryAddress?.trim() || 'Harare, Zimbabwe';
    fetch('/api/maps/geocode', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ address: addr }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => ({}));
        if (
          res.status === 429 ||
          data?.error?.status === 'RESOURCE_EXHAUSTED' ||
          data?.error?.status === 'OVER_QUERY_LIMIT'
        ) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          return;
        }
        if (res.ok && Number.isFinite(data.lat) && Number.isFinite(data.lng)) {
          setGeocodedDest({
            lat: data.lat,
            lng: data.lng,
            address: data.formattedAddress || addr,
          });
        }
      })
      .catch(() => {});
  }, [trackedOrder]);

  useEffect(() => {
    if (sectionTab !== 'alibaba') return;
    setLoadingAlibaba(true);
    const params = new URLSearchParams();
    if (alibabaQuery.trim()) params.set('q', alibabaQuery.trim());
    if (alibabaCategory !== 'All') params.set('category', alibabaCategory);
    fetch(`/api/alibaba-ads?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data.products)
          ? data.products
          : Array.isArray(data.items)
          ? data.items
          : [];
        if (list.length > 0) {
          setAlibabaProducts(list);
        }
      })
      .catch(() => {})
      .finally(() => setLoadingAlibaba(false));
  }, [sectionTab, alibabaQuery, alibabaCategory]);

  useEffect(() => {
    if (sectionTab !== 'bookings') return;
    const params = new URLSearchParams();
    if (bookingQuery.trim()) params.set('q', bookingQuery.trim());
    if (bookingCity.trim()) params.set('city', bookingCity.trim());
    if (bookingTypeFilter !== 'all') params.set('type', bookingTypeFilter);
    fetch(`/api/bookings/search?${params.toString()}`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.listings) && data.listings.length > 0) {
          setBookingListings(data.listings);
        }
      })
      .catch(() => {});
  }, [sectionTab, bookingQuery, bookingCity, bookingTypeFilter]);

  const adProducts = posts
    .filter((p) => p.isAd && p.adType === 'product' && !p.isShowcase)
    .map((p) => ({
      id: p.postId,
      postId: p.postId,
      sellerId: p.authorId,
      sellerHandle: p.authorHandle,
      title: p.caption.slice(0, 48),
      category: 'Specials',
      price: p.adPrice || 15,
      discount: 'New Ad',
      note: p.adLocation || 'Local Seller',
      imageUrl: p.coverUrl || p.mediaUrl,
      isVideo: p.mediaType === 'video' && !p.coverUrl,
      arReady: true,
    }));

  const combinedCatalog = [
    ...adProducts,
    ...MARKET_PRODUCTS.map((m) => ({ ...m, isVideo: false })),
  ].filter((item) => marketFilter === 'All' || item.category === marketFilter);

  const jobPosts = posts.filter((p) => {
    if (p.adType !== 'employment') return false;
    const q = jobQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      p.caption.toLowerCase().includes(q) ||
      (p.adLocation || '').toLowerCase().includes(q) ||
      p.authorName.toLowerCase().includes(q) ||
      p.authorHandle.toLowerCase().includes(q)
    );
  });

  const creatorProgress = Math.min(100, (currentUser.followersCount / 10000) * 100);
  const businessProgress = Math.min(100, (currentUser.customersCount / 100000) * 100);
  const isOwner = userEmail.toLowerCase() === OWNER_SETTLEMENT_EMAIL.toLowerCase();
  const totalSettled = transactions.reduce((sum, tx) => sum + (tx.amountUsd || 0), 0);

  const handleBuySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!buyItem || !buyerPhone.trim()) return;
    await onSubmitOrder({
      postId: buyItem.postId,
      sellerId: buyItem.sellerId,
      buyerId: currentUser.uid,
      buyerName: currentUser.displayName,
      buyerPhone: buyerPhone.trim(),
      requestType: fulfillType,
      deliveryAddress: buyerAddress.trim(),
      note: `Market order: ${buyItem.title}`,
      amountUsd: buyItem.price,
    });
    setBuyItem(null);
  };

  const handleBookingSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBookingModal || !bookingPhone.trim()) return;
    const guestsNum = Math.max(1, Number(bookingGuests) || 1);
    await onSubmitBooking({
      userId: currentUser.uid,
      userName: currentUser.displayName,
      userPhone: bookingPhone.trim(),
      serviceTitle: activeBookingModal.title,
      bookingType: activeBookingModal.bookingType,
      city: activeBookingModal.city,
      checkInDate: bookingDate,
      guests: guestsNum,
      priceUsd: activeBookingModal.pricePerNightUsd,
      externalUrl: activeBookingModal.bookingComUrl,
    });
    setActiveBookingModal(null);
  };

  const handleJobApplySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!applyJobPost || !applicantPhone.trim()) return;
    await onSubmitOrder({
      postId: applyJobPost.postId,
      sellerId: applyJobPost.authorId,
      buyerId: currentUser.uid,
      buyerName: currentUser.displayName,
      buyerPhone: applicantPhone.trim(),
      requestType: 'employment',
      deliveryAddress: applyJobPost.adLocation || '',
      note: applicantPitch.trim() || `Application for ${applyJobPost.caption.slice(0, 60)}`,
      amountUsd: 0,
    });
    setApplyJobPost(null);
    setApplicantPitch('');
  };

  return (
    <div className="max-w-6xl mx-auto px-4 pt-4 pb-28 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold font-display">Market, Alibaba Ads, Bookings &amp; Jobs</h1>
          <p className="text-xs text-white/60">
            Wholesale Sourcing, Stays &amp; Sessions, Employment Board, Creator Funding &amp; Live Delivery
          </p>
        </div>

        <div className="flex items-center gap-1.5 bg-white/10 rounded-full p-1 overflow-x-auto no-scrollbar max-w-full">
          {(
            [
              { id: 'market', label: 'Market' },
              { id: 'alibaba', label: 'Alibaba Ads' },
              { id: 'bookings', label: 'Bookings' },
              { id: 'jobs', label: `Jobs (${jobPosts.length})` },
              { id: 'earn', label: 'Earn & Funding' },
              { id: 'orders', label: `Orders (${orders.length})` },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSectionTab(t.id)}
              className={`px-3.5 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                sectionTab === t.id ? 'bg-white text-black' : 'text-white/75 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* MARKET CATALOG */}
      {sectionTab === 'market' && (
        <div className="space-y-5">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
            {(['All', 'Glasses', 'Specials', 'Real Estate'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setMarketFilter(cat)}
                className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap transition ${
                  marketFilter === cat ? 'bg-white text-black' : 'bg-white/10 text-white/75'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="rounded-2xl bg-gradient-to-r from-pink-600/20 to-violet-600/20 border border-pink-500/30 p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="text-sm font-bold">Buyer Protection &amp; Instant Delivery</div>
              <p className="text-xs text-white/70">
                Request door-to-door Delivery or local Collection directly from verified Nexify sellers.
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onOpenCheckout({
                  planId: 'ads_10_pack',
                  title: 'Subscribe $1 for 10 Ads',
                  description: 'Post 10 product, business, or employment ads across Nexify Feed & Market.',
                  amountUsd: 1.0,
                  txType: 'ad_pack',
                })
              }
              className="px-4 py-2 rounded-xl bg-white text-black text-xs font-bold"
            >
              Sell on Market ($1 / 10 Ads)
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {combinedCatalog.map((item) => (
              <div
                key={item.id}
                className="rounded-3xl bg-[#16111c] border border-white/10 p-4 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-4">
                  {item.isVideo ? (
                    <video
                      src={item.imageUrl}
                      muted
                      playsInline
                      className="w-24 h-28 rounded-2xl object-cover shrink-0 bg-black"
                    />
                  ) : (
                    <img
                      src={item.imageUrl}
                      alt={item.title}
                      className="w-24 h-28 rounded-2xl object-cover shrink-0 bg-black"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="flex-1 min-w-0 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] text-pink-300 font-semibold">{item.sellerHandle}</span>
                      <span className="text-[11px] text-emerald-400 font-mono-num">{item.discount}</span>
                    </div>
                    <h3 className="text-sm font-bold leading-snug">{item.title}</h3>
                    <div className="text-xl font-bold font-mono-num text-white">${item.price.toFixed(2)}</div>
                    <p className="text-[11px] text-white/60">{item.note}</p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setBuyItem(item)}
                    className="flex-1 py-2.5 rounded-full bg-white text-black text-xs font-bold hover:bg-white/90 transition"
                  >
                    Buy / Order
                  </button>
                  {item.arReady && (
                    <button
                      type="button"
                      onClick={() => setArItem(item)}
                      className="px-4 py-2.5 rounded-full bg-pink-600/20 border border-pink-500/40 text-pink-200 text-xs font-semibold flex items-center gap-1.5 hover:bg-pink-600/30 transition"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      Try in AR
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>

          {currentUser.subscriptionTier !== 'nexify_all' && (
            <div className="rounded-3xl bg-white/[0.04] border border-white/10 p-4 flex flex-wrap items-center justify-between gap-3">
              <div className="space-y-0.5">
                <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-amber-300">
                  <span>Sponsored · Google AdMob</span>
                  <span className="text-white/40 font-mono text-[10px]">
                    {(import.meta.env.VITE_ADMOB_SLOT_ID || '').trim() || 'ca-app-pub-nexify-market'}
                  </span>
                </div>
                <p className="text-xs text-white/75">
                  Promote your shop across Market &amp; Android Play Store feeds — or go All-Access for zero ads.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onOpenCheckout({
                    planId: 'nexify_all',
                    title: 'Go Ad-Free (Nexify All-Access)',
                    description: 'Remove sponsored AdMob units + unlock CapCut Pro & 10 Business Ads.',
                    amountUsd: 9.99,
                    txType: 'subscription',
                  })
                }
                className="px-3.5 py-2 rounded-full bg-amber-400 text-black text-xs font-bold hover:bg-amber-300 shrink-0"
              >
                Remove Ads
              </button>
            </div>
          )}
        </div>
      )}

      {/* ALIBABA WHOLESALE ADS */}
      {sectionTab === 'alibaba' && (
        <div className="space-y-5">
          <div className="rounded-3xl bg-gradient-to-r from-orange-600/20 via-amber-500/15 to-pink-600/20 border border-orange-500/35 p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-orange-300">
                <Factory className="w-4 h-4" />
                Alibaba Wholesale Supplier Hub
              </div>
              <p className="text-xs text-white/75">
                Import factory-direct wholesale products directly into Nexify Business Ads with instant margin pricing.
              </p>
            </div>
            <a
              href="https://www.alibaba.com"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-full bg-orange-500 text-black text-xs font-bold inline-flex items-center gap-1.5 hover:bg-orange-400 transition"
            >
              Open Alibaba.com
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex-1 min-w-[200px] flex items-center rounded-full bg-white/10 border border-white/15 px-4 py-2">
              <Search className="w-4 h-4 text-white/50 mr-2.5 shrink-0" />
              <input
                type="text"
                value={alibabaQuery}
                onChange={(e) => setAlibabaQuery(e.target.value)}
                placeholder="Search Alibaba suppliers, Apparel, Electronics..."
                className="w-full bg-transparent text-xs text-white placeholder:text-white/45 focus:outline-none"
              />
            </div>
            {(['All', 'Apparel', 'Electronics', 'Creator Gear'] as const).map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setAlibabaCategory(cat)}
                className={`px-3.5 py-2 rounded-full text-xs font-semibold transition ${
                  alibabaCategory === cat ? 'bg-orange-500 text-black' : 'bg-white/10 text-white/75'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          {loadingAlibaba && <div className="text-xs text-white/60">Syncing live Alibaba supplier listings...</div>}

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {alibabaProducts.map((item) => (
              <div
                key={item.id}
                className="rounded-3xl bg-[#16111c] border border-white/10 p-4 flex flex-col justify-between gap-4"
              >
                <div className="flex items-start gap-3.5">
                  <img
                    src={item.imageUrl}
                    alt={item.title}
                    className="w-24 h-24 rounded-2xl object-cover shrink-0 bg-black"
                    referrerPolicy="no-referrer"
                  />
                  <div className="flex-1 min-w-0 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase text-orange-300">{item.category}</span>
                      {item.verifiedSupplier && (
                        <span className="text-[10px] font-semibold text-emerald-400">Verified</span>
                      )}
                    </div>
                    <h3 className="text-sm font-bold leading-snug line-clamp-2">{item.title}</h3>
                    <div className="text-xs text-white/70 truncate">{item.supplierName}</div>
                    <div className="flex items-center justify-between pt-1">
                      <span className="text-lg font-bold font-mono-num text-white">
                        ${item.unitPriceUsd.toFixed(2)}
                        <span className="text-[10px] text-white/55 font-normal"> / unit</span>
                      </span>
                      <span className="text-[11px] font-mono-num text-amber-300">{item.minOrder}</span>
                    </div>
                    <div className="text-[11px] text-white/50 flex items-center gap-1">
                      <MapPin className="w-3 h-3" />
                      {item.location}
                    </div>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onLaunchAlibabaAsAd?.(item)}
                    className="flex-1 py-2.5 rounded-full bg-gradient-to-r from-orange-500 to-pink-600 text-white text-xs font-bold flex items-center justify-center gap-1.5 hover:opacity-95"
                  >
                    <Rocket className="w-3.5 h-3.5" />
                    Launch as Nexify Ad
                  </button>
                  <a
                    href={item.alibabaUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-xs font-semibold inline-flex items-center gap-1"
                  >
                    Source
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* BOOKINGS: STAYS, SESSIONS, EVENTS */}
      {sectionTab === 'bookings' && (
        <div className="space-y-5">
          <div className="rounded-3xl bg-gradient-to-r from-blue-600/20 to-violet-600/20 border border-blue-500/35 p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-blue-300">
                <CalendarCheck className="w-4 h-4" />
                Nexify Bookings &amp; Booking.com Partner Search
              </div>
              <p className="text-xs text-white/75">
                Book stays, podcast &amp; music studios, business consultations, and live creator venues worldwide.
              </p>
            </div>
            <a
              href="https://www.booking.com"
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2 rounded-full bg-blue-600 text-white text-xs font-bold inline-flex items-center gap-1.5 hover:bg-blue-500"
            >
              Booking.com
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div className="flex items-center rounded-xl bg-white/10 border border-white/15 px-3.5 py-2">
              <Search className="w-4 h-4 text-white/50 mr-2 shrink-0" />
              <input
                type="text"
                value={bookingQuery}
                onChange={(e) => setBookingQuery(e.target.value)}
                placeholder="Search studio, penthouse, hotel..."
                className="w-full bg-transparent text-xs text-white placeholder:text-white/45 focus:outline-none"
              />
            </div>
            <div className="flex items-center rounded-xl bg-white/10 border border-white/15 px-3.5 py-2">
              <Globe className="w-4 h-4 text-white/50 mr-2 shrink-0" />
              <input
                type="text"
                value={bookingCity}
                onChange={(e) => setBookingCity(e.target.value)}
                placeholder="City (e.g. Johannesburg, London, Harare)"
                className="w-full bg-transparent text-xs text-white placeholder:text-white/45 focus:outline-none"
              />
            </div>
            <select
              value={bookingTypeFilter}
              onChange={(e) => setBookingTypeFilter(e.target.value)}
              className="rounded-xl bg-[#16111c] border border-white/15 px-3.5 py-2 text-xs text-white focus:outline-none"
            >
              <option value="all">All Booking Types</option>
              <option value="stay">Stays &amp; Lofts</option>
              <option value="creator_session">Creator Studios</option>
              <option value="event">Events &amp; Venues</option>
              <option value="business_visit">Business Visits</option>
            </select>
          </div>

          {/* Interactive Google Map of Booking Venues & Studios */}
          <NexifyGoogleMap
            heightClassName="h-64 sm:h-72"
            zoom={2}
            pins={bookingListings
              .filter((l) => Number.isFinite(l.lat) && Number.isFinite(l.lng))
              .map(
                (l): NexifyMapPin => ({
                  id: l.id,
                  title: l.title,
                  subtitle: l.city,
                  lat: l.lat as number,
                  lng: l.lng as number,
                  badgeText: `$${l.pricePerNightUsd} · ★ ${l.rating.toFixed(1)}`,
                  accentColor: '#2563eb',
                })
              )}
            onSelectPin={(pinId) => {
              const found = bookingListings.find((l) => l.id === pinId);
              if (found) setActiveBookingModal(found);
            }}
          />

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {bookingListings.map((listing) => (
              <div
                key={listing.id}
                className="rounded-3xl bg-[#16111c] border border-white/10 overflow-hidden flex flex-col justify-between"
              >
                <div className="relative h-40 bg-black">
                  <img
                    src={listing.imageUrl}
                    alt={listing.title}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-black/70 text-[10px] font-bold uppercase text-blue-300">
                    {listing.bookingType.replace('_', ' ')}
                  </div>
                  <div className="absolute top-3 right-3 px-2 py-1 rounded-full bg-black/75 text-[11px] font-bold flex items-center gap-1 text-amber-300">
                    <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                    {listing.rating.toFixed(1)}
                  </div>
                </div>
                <div className="p-4 space-y-3 flex-1 flex flex-col justify-between">
                  <div>
                    <div className="text-xs text-white/60 flex items-center gap-1">
                      <MapPin className="w-3 h-3 text-blue-400" />
                      {listing.city}
                    </div>
                    <h3 className="text-sm font-bold mt-1">{listing.title}</h3>
                  </div>
                  <div className="flex items-center justify-between pt-2 border-t border-white/10">
                    <div>
                      <span className="text-lg font-bold font-mono-num">${listing.pricePerNightUsd}</span>
                      <span className="text-[11px] text-white/55"> / night or session</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <a
                        href={listing.bookingComUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-2 rounded-full bg-white/10 hover:bg-white/20 text-white"
                        title="Open on Booking.com"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                      <button
                        type="button"
                        onClick={() => setActiveBookingModal(listing)}
                        className="px-4 py-2 rounded-full bg-blue-600 hover:bg-blue-500 text-xs font-bold text-white"
                      >
                        Book Now
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            ))}
          </div>

          {bookings.length > 0 && (
            <div className="space-y-3 pt-2">
              <h3 className="text-sm font-bold font-display">Your Reservations ({bookings.length})</h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {bookings.map((bk) => (
                  <div
                    key={bk.bookingId}
                    className="rounded-2xl bg-white/5 border border-white/15 p-4 flex items-center justify-between gap-3"
                  >
                    <div className="space-y-1 min-w-0">
                      <div className="text-xs font-bold text-blue-300 uppercase">
                        {bk.bookingType.replace('_', ' ')} · {bk.status}
                      </div>
                      <div className="text-sm font-semibold truncate">{bk.serviceTitle}</div>
                      <div className="text-xs text-white/65">
                        {bk.city} · Check-in {bk.checkInDate} · {bk.guests} guest(s)
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <div className="text-base font-bold font-mono-num text-emerald-400">${bk.priceUsd}</div>
                      <div className="text-[10px] text-white/50">{bk.userPhone}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* JOBS & HIRING BOARD */}
      {sectionTab === 'jobs' && (
        <div className="space-y-5">
          <div className="rounded-3xl bg-gradient-to-r from-emerald-600/20 to-teal-600/20 border border-emerald-500/35 p-5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-bold text-emerald-300">
                <Briefcase className="w-4 h-4" />
                Employment, Hiring &amp; Business Opportunity Ads
              </div>
              <p className="text-xs text-white/75">
                Connect employers with job seekers directly. Apply in one tap or post an open position.
              </p>
            </div>
            <button
              type="button"
              onClick={() => onOpenCreateJobAd?.()}
              className="px-4 py-2 rounded-full bg-emerald-500 text-black text-xs font-bold inline-flex items-center gap-1.5 hover:bg-emerald-400"
            >
              <Plus className="w-3.5 h-3.5" />
              Post Job / Hire
            </button>
          </div>

          <div className="flex items-center rounded-full bg-white/10 border border-white/15 px-4 py-2.5">
            <Search className="w-4 h-4 text-white/50 mr-2.5 shrink-0" />
            <input
              type="text"
              value={jobQuery}
              onChange={(e) => setJobQuery(e.target.value)}
              placeholder="Search jobs, city, employer, sales role..."
              className="w-full bg-transparent text-xs text-white placeholder:text-white/45 focus:outline-none"
            />
          </div>

          {/* Employment & Hiring Location Map */}
          <NexifyGoogleMap
            heightClassName="h-52 sm:h-60"
            zoom={3}
            pins={[
              {
                id: 'job-harare',
                title: 'Harare Hiring Hub',
                subtitle: 'Sales, Creators & Logistics Roles',
                lat: -17.8252,
                lng: 31.0335,
                badgeText: `${jobPosts.length} active roles`,
                accentColor: '#10b981',
              },
              {
                id: 'job-jhb',
                title: 'Johannesburg Commerce Center',
                subtitle: 'Brand Ambassadors & Fulfillment',
                lat: -26.2041,
                lng: 28.0473,
                badgeText: 'Open Applications',
                accentColor: '#10b981',
              },
              {
                id: 'job-london',
                title: 'London Remote Creator Desk',
                subtitle: 'Video Editors & Affiliate Leads',
                lat: 51.5072,
                lng: -0.1276,
                badgeText: 'Remote / Hybrid',
                accentColor: '#10b981',
              },
            ]}
          />

          {jobPosts.length === 0 ? (
            <div className="rounded-3xl bg-white/5 border border-white/10 p-8 text-center text-xs text-white/60">
              No matching employment ads found. Post a hiring ad to reach Nexify creators!
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {jobPosts.map((job) => (
                <div
                  key={job.postId}
                  className="rounded-3xl bg-[#16111c] border border-white/10 p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={job.authorAvatar || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                        alt={job.authorName}
                        className="w-11 h-11 rounded-full object-cover border border-emerald-400/40"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <div className="text-sm font-bold truncate">{job.authorName}</div>
                        <div className="text-xs text-emerald-300 truncate">{job.authorHandle}</div>
                      </div>
                    </div>
                    {job.adPrice !== undefined && job.adPrice > 0 && (
                      <span className="px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-400/30 text-xs font-bold font-mono-num text-emerald-300">
                        ${job.adPrice}/mo
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-white/90 leading-relaxed">{job.caption}</p>

                  <div className="flex flex-wrap items-center gap-3 text-[11px] text-white/60">
                    {job.adLocation && (
                      <span className="flex items-center gap-1">
                        <MapPin className="w-3 h-3 text-pink-400" />
                        {job.adLocation}
                      </span>
                    )}
                    {job.adPhone && <span>Tel: {job.adPhone}</span>}
                  </div>

                  <div className="pt-1 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setApplyJobPost(job)}
                      className="flex-1 py-2.5 rounded-full bg-emerald-500 text-black text-xs font-bold hover:bg-emerald-400 transition"
                    >
                      Apply Now
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* EARN & FUNDING */}
      {sectionTab === 'earn' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="rounded-3xl bg-white/5 border border-white/10 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Award className="w-5 h-5 text-pink-400" />
                  <h3 className="text-base font-bold font-display">Creator Funding Program</h3>
                </div>
                <span className="text-xs font-mono-num text-pink-300">
                  {currentUser.followersCount.toLocaleString()} / 10,000
                </span>
              </div>
              <p className="text-xs text-white/70">
                Reach 10K followers on Nexify to unlock monthly Creator Funding payouts and sponsor matching.
              </p>
              <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  style={{ width: `${creatorProgress}%` }}
                  className="h-full bg-gradient-to-r from-pink-500 to-amber-400 transition-all"
                />
              </div>
              <button
                type="button"
                disabled={currentUser.followersCount < 10000 || currentUser.creatorFundingUnlocked}
                onClick={() => onClaimFunding('creator')}
                className="w-full py-2.5 rounded-xl bg-amber-400 text-black text-xs font-bold disabled:opacity-40"
              >
                {currentUser.creatorFundingUnlocked
                  ? 'Creator Funding Active'
                  : currentUser.followersCount >= 10000
                  ? 'Unlock Creator Funding Now'
                  : `${(10000 - currentUser.followersCount).toLocaleString()} followers to unlock`}
              </button>
            </div>

            <div className="rounded-3xl bg-white/5 border border-white/10 p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <Building2 className="w-5 h-5 text-violet-400" />
                  <h3 className="text-base font-bold font-display">Business &amp; Seller Funding</h3>
                </div>
                <span className="text-xs font-mono-num text-violet-300">
                  {currentUser.customersCount.toLocaleString()} / 100,000
                </span>
              </div>
              <p className="text-xs text-white/70">
                Advertising accounts reaching 100K customers following the seller unlock Business Growth Funding.
              </p>
              <div className="h-2.5 rounded-full bg-white/10 overflow-hidden">
                <div
                  style={{ width: `${businessProgress}%` }}
                  className="h-full bg-gradient-to-r from-violet-500 to-pink-500 transition-all"
                />
              </div>
              <button
                type="button"
                disabled={currentUser.customersCount < 100000 || currentUser.businessFundingUnlocked}
                onClick={() => onClaimFunding('business')}
                className="w-full py-2.5 rounded-xl bg-violet-500 text-white text-xs font-bold disabled:opacity-40"
              >
                {currentUser.businessFundingUnlocked
                  ? 'Business Funding Active'
                  : currentUser.customersCount >= 100000
                  ? 'Unlock Business Funding Now'
                  : `${(100000 - currentUser.customersCount).toLocaleString()} customers to unlock`}
              </button>
            </div>
          </div>

          <div className="space-y-3">
            <h2 className="text-base font-bold font-display flex items-center gap-2">
              <Crown className="w-4 h-4 text-amber-400" />
              Nexify Plans &amp; Feature Subscriptions
            </h2>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {[
                {
                  planId: 'ads_10_pack',
                  title: '10 Ads Pack',
                  price: 1.0,
                  desc: 'After your 2 free trial ads, publish 10 Business, Product, or Employment ads.',
                  txType: 'ad_pack' as const,
                },
                {
                  planId: 'capcut_pro',
                  title: 'CapCut Pro Studio',
                  price: 4.99,
                  desc: 'Unlock all CapCut editing tools: Beat Sync, AI Captions, Speed Ramp & Chroma Glow.',
                  txType: 'subscription' as const,
                },
                {
                  planId: 'nexify_all',
                  title: 'Nexify All-Access',
                  price: 7.99,
                  desc: '10 Ads Pack + Full CapCut Pro + Ad-Free Feed + Creator Search Insights.',
                  txType: 'subscription' as const,
                },
              ].map((sub) => (
                <div
                  key={sub.planId}
                  className="rounded-3xl bg-white/5 border border-white/10 p-5 flex flex-col justify-between space-y-4"
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <h3 className="text-base font-bold font-display">{sub.title}</h3>
                      <span className="text-lg font-bold font-mono-num text-pink-400">${sub.price.toFixed(2)}</span>
                    </div>
                    <p className="text-xs text-white/70">{sub.desc}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      onOpenCheckout({
                        planId: sub.planId,
                        title: sub.title,
                        description: sub.desc,
                        amountUsd: sub.price,
                        txType: sub.txType,
                      })
                    }
                    className="w-full py-2.5 rounded-xl bg-gradient-to-r from-pink-600 to-violet-600 text-xs font-bold"
                  >
                    Subscribe ${sub.price.toFixed(2)}
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-3xl bg-white/5 border border-white/10 p-5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Landmark className="w-4 h-4 text-emerald-400" />
                <h3 className="text-sm font-bold font-display">
                  {isOwner ? 'Owner Bank Settlement Ledger' : 'Your Payment Receipts'}
                </h3>
              </div>
              <span className="text-xs font-mono-num text-emerald-300">
                Total Settled: ${totalSettled.toFixed(2)}
              </span>
            </div>
            <p className="text-xs text-white/60">
              All platform subscriptions, ad packs, boosts, and gifts settle to owner account {OWNER_SETTLEMENT_EMAIL}.
            </p>
            {transactions.length === 0 ? (
              <div className="text-xs text-white/50 py-3">No transactions recorded yet.</div>
            ) : (
              <div className="space-y-2 max-h-52 overflow-y-auto">
                {transactions.map((tx) => (
                  <div
                    key={tx.txId}
                    className="rounded-xl bg-black/30 border border-white/10 px-3.5 py-2.5 flex items-center justify-between text-xs"
                  >
                    <div>
                      <div className="font-semibold capitalize">
                        {tx.txType.replace('_', ' ')} · {tx.planId}
                      </div>
                      <div className="text-[11px] text-white/55">
                        via {tx.paymentMethod.replace('_', ' ')} {isOwner && tx.payerEmail ? `· ${tx.payerEmail}` : ''}
                      </div>
                    </div>
                    <div className="text-right font-mono-num">
                      <div className="font-bold text-emerald-400">${tx.amountUsd.toFixed(2)}</div>
                      <div className="text-[10px] text-white/50 uppercase">{tx.status}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ORDERS & OUT FOR DELIVERY TRACKER */}
      {sectionTab === 'orders' && (
        <div className="space-y-3">
          <h2 className="text-base font-bold font-display">Delivery, Collection &amp; Employment Requests</h2>
          {orders.length === 0 ? (
            <div className="rounded-3xl bg-white/5 border border-white/10 p-8 text-center text-xs text-white/60">
              No delivery, collection, or employment requests yet.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {orders.map((ord) => (
                <div
                  key={ord.orderId}
                  className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-2.5"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold capitalize text-pink-300">{ord.requestType} Request</span>
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 font-mono-num uppercase text-[10px] font-bold">
                      {ord.status === 'confirmed' ? 'Out for Delivery' : ord.status}
                    </span>
                  </div>
                  <div className="text-sm font-semibold">
                    {ord.buyerName} · {ord.buyerPhone}
                  </div>
                  {ord.deliveryAddress && (
                    <div className="text-xs text-white/70">Address: {ord.deliveryAddress}</div>
                  )}
                  {ord.note && <div className="text-xs text-white/60">{ord.note}</div>}

                  <div className="flex flex-wrap gap-2 pt-1">
                    {ord.requestType !== 'employment' && (
                      <button
                        type="button"
                        onClick={() => setTrackedOrder(ord)}
                        className="px-3 py-1.5 rounded-lg bg-gradient-to-r from-violet-600 to-pink-600 text-xs font-bold flex items-center gap-1.5"
                      >
                        <Navigation className="w-3.5 h-3.5" />
                        Live Delivery Timeline &amp; Map
                      </button>
                    )}

                    {ord.sellerId === currentUser.uid && ord.status !== 'completed' && (
                      <>
                        {ord.status === 'pending' && (
                          <button
                            type="button"
                            onClick={() => onUpdateOrderStatus(ord.orderId, 'confirmed')}
                            className="px-3 py-1.5 rounded-lg bg-pink-600 text-xs font-semibold"
                          >
                            Dispatch / Confirm
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onUpdateOrderStatus(ord.orderId, 'completed')}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 text-xs font-semibold flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          Complete
                        </button>
                      </>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Out for Delivery Live Timeline & Route Map Modal */}
      {trackedOrder && (
        <div className="fixed inset-0 z-50 bg-black/85 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#130b1c] border border-white/15 p-6 text-white space-y-5 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-full bg-pink-600/20 border border-pink-500/40 flex items-center justify-center">
                  <Truck className="w-4 h-4 text-pink-400" />
                </div>
                <div>
                  <h3 className="text-base font-bold font-display">
                    {trackedOrder.status === 'completed'
                      ? 'Delivered'
                      : trackedOrder.status === 'confirmed'
                      ? 'Out for Delivery'
                      : 'Preparing Package'}
                  </h3>
                  <p className="text-[11px] text-white/60">Order #{trackedOrder.orderId.slice(-8)}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTrackedOrder(null)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Live Google Maps Courier Route */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between text-[11px] text-white/65">
                <span>Live Google Maps Courier Route</span>
                <span className="text-emerald-400 font-semibold font-mono-num">
                  {trackedOrder.status === 'completed' ? 'Arrived' : 'ETA 18 mins'}
                </span>
              </div>
              <NexifyGoogleMap
                heightClassName="h-48 sm:h-52"
                zoom={11}
                center={geocodedDest || { lat: -17.8252, lng: 31.0335 }}
                pins={[
                  {
                    id: 'hub',
                    title: 'Nexify Dispatch Hub',
                    subtitle: 'Package packed & verified',
                    lat: -17.8292,
                    lng: 31.0522,
                    badgeText: 'Dispatch Origin',
                    accentColor: '#ec4899',
                  },
                  {
                    id: 'dest',
                    title: 'Delivery Destination',
                    subtitle: geocodedDest?.address || trackedOrder.deliveryAddress || 'Collection Point',
                    lat: geocodedDest?.lat ?? -17.805,
                    lng: geocodedDest?.lng ?? 31.08,
                    badgeText: trackedOrder.status === 'completed' ? 'Delivered' : 'Courier En Route',
                    accentColor: '#10b981',
                  },
                ]}
              />
              <div className="text-xs text-white/75 flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5 text-pink-400 shrink-0" />
                <span className="truncate">
                  {geocodedDest?.address || trackedOrder.deliveryAddress || 'Local Collection Point'}
                </span>
              </div>
            </div>

            {/* 4-Step Delivery Timeline */}
            <div className="space-y-2.5 text-xs">
              {[
                { label: 'Order Placed', sub: 'Seller received your request', active: true, icon: Package },
                { label: 'Packed & Dispatched', sub: 'Verified & sealed at hub', active: true, icon: PackageCheck },
                {
                  label: 'Out for Delivery',
                  sub: 'Courier en route with live GPS',
                  active: trackedOrder.status === 'confirmed' || trackedOrder.status === 'completed',
                  icon: Truck,
                },
                {
                  label: 'Delivered / Completed',
                  sub: 'Handed over to recipient',
                  active: trackedOrder.status === 'completed',
                  icon: CheckCircle2,
                },
              ].map((step, i) => {
                const Icon = step.icon;
                return (
                  <div key={i} className="flex items-center gap-3">
                    <div
                      className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
                        step.active ? 'bg-emerald-500 text-black' : 'bg-white/10 text-white/40'
                      }`}
                    >
                      <Icon className="w-3.5 h-3.5" />
                    </div>
                    <div className="flex-1">
                      <div className={`font-semibold ${step.active ? 'text-white' : 'text-white/45'}`}>
                        {step.label}
                      </div>
                      <div className="text-[11px] text-white/55">{step.sub}</div>
                    </div>
                    {step.active && <Clock className="w-3.5 h-3.5 text-emerald-400" />}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* AR Preview Modal */}
      {arItem && (
        <div className="fixed inset-0 z-50 bg-black/85 nx-glass flex items-center justify-center p-4">
          <div className="w-full max-w-md rounded-3xl bg-[#160b1d] border border-white/15 overflow-hidden">
            <div className="relative aspect-[3/4]">
              <img
                src={arItem.imageUrl}
                alt={arItem.title}
                className="w-full h-full object-cover"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-transparent to-black/30" />
              <button
                type="button"
                onClick={() => setArItem(null)}
                className="absolute top-4 right-4 w-9 h-9 rounded-full bg-black/60 flex items-center justify-center text-white"
              >
                <X className="w-4 h-4" />
              </button>
              <div className="absolute bottom-4 left-4 right-4 rounded-2xl bg-white text-black p-4 flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-semibold text-pink-600">AR Fit &amp; Scale Ready</div>
                  <div className="text-sm font-bold">{arItem.title}</div>
                  <div className="text-base font-bold font-mono-num">${arItem.price.toFixed(2)}</div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const target = arItem;
                    setArItem(null);
                    setBuyItem(target);
                  }}
                  className="px-4 py-2 rounded-xl bg-black text-white text-xs font-bold"
                >
                  Order Now
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Buy / Delivery / Collection Modal */}
      {buyItem && (
        <div className="fixed inset-0 z-50 bg-black/80 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleBuySubmit}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#140c1a] border border-white/15 p-6 text-white space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold font-display">{buyItem.title}</h3>
              <button
                type="button"
                onClick={() => setBuyItem(null)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xl font-bold font-mono-num text-pink-300">${buyItem.price.toFixed(2)}</div>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setFulfillType('delivery')}
                className={`py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  fulfillType === 'delivery' ? 'bg-pink-600 border-pink-400' : 'bg-white/5 border-white/10'
                }`}
              >
                <Truck className="w-4 h-4" />
                Delivery
              </button>
              <button
                type="button"
                onClick={() => setFulfillType('collection')}
                className={`py-2.5 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 ${
                  fulfillType === 'collection' ? 'bg-pink-600 border-pink-400' : 'bg-white/5 border-white/10'
                }`}
              >
                <PackageCheck className="w-4 h-4" />
                Collection
              </button>
            </div>

            <input
              type="tel"
              required
              value={buyerPhone}
              onChange={(e) => setBuyerPhone(e.target.value)}
              placeholder="Your Contact Phone Number"
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm focus:outline-none"
            />
            {fulfillType === 'delivery' && (
              <input
                type="text"
                required
                value={buyerAddress}
                onChange={(e) => setBuyerAddress(e.target.value)}
                placeholder="Delivery Street Address"
                className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm focus:outline-none"
              />
            )}

            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-gradient-to-r from-pink-600 to-violet-600 text-sm font-bold flex items-center justify-center gap-2"
            >
              <ShoppingBag className="w-4 h-4" />
              Send {fulfillType} Request
            </button>
          </form>
        </div>
      )}

      {/* Booking Reservation Modal */}
      {activeBookingModal && (
        <div className="fixed inset-0 z-50 bg-black/80 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleBookingSubmit}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#140c1a] border border-white/15 p-6 text-white space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold font-display">Book {activeBookingModal.title}</h3>
              <button
                type="button"
                onClick={() => setActiveBookingModal(null)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="text-xs text-blue-300 flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5" />
              {activeBookingModal.city} · ${activeBookingModal.pricePerNightUsd} / night or session
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              <div>
                <label className="text-[11px] text-white/60 block mb-1">Check-in Date</label>
                <input
                  type="date"
                  required
                  value={bookingDate}
                  onChange={(e) => setBookingDate(e.target.value)}
                  className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs focus:outline-none"
                />
              </div>
              <div>
                <label className="text-[11px] text-white/60 block mb-1">Guests</label>
                <input
                  type="number"
                  min={1}
                  max={50}
                  value={bookingGuests}
                  onChange={(e) => setBookingGuests(e.target.value)}
                  className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs focus:outline-none"
                />
              </div>
            </div>
            <input
              type="tel"
              required
              value={bookingPhone}
              onChange={(e) => setBookingPhone(e.target.value)}
              placeholder="Your Contact Phone Number"
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm focus:outline-none"
            />
            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-sm font-bold flex items-center justify-center gap-2"
            >
              <CalendarCheck className="w-4 h-4" />
              Confirm Reservation
            </button>
          </form>
        </div>
      )}

      {/* Job Apply Modal */}
      {applyJobPost && (
        <div className="fixed inset-0 z-50 bg-black/80 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleJobApplySubmit}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#140c1a] border border-white/15 p-6 text-white space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold font-display">Apply to {applyJobPost.authorName}</h3>
              <button
                type="button"
                onClick={() => setApplyJobPost(null)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-white/70 line-clamp-2">{applyJobPost.caption}</p>
            <input
              type="tel"
              required
              value={applicantPhone}
              onChange={(e) => setApplicantPhone(e.target.value)}
              placeholder="Your Phone Number"
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm focus:outline-none"
            />
            <textarea
              rows={3}
              value={applicantPitch}
              onChange={(e) => setApplicantPitch(e.target.value)}
              placeholder="Short experience summary or availability..."
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm focus:outline-none"
            />
            <button
              type="submit"
              className="w-full py-3.5 rounded-xl bg-emerald-500 text-black text-sm font-bold flex items-center justify-center gap-2"
            >
              <Users className="w-4 h-4" />
              Submit Application
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
