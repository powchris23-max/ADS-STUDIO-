import React, { useEffect, useRef, useState } from 'react';
import {
  Bell,
  Bookmark,
  Clapperboard,
  Film,
  Flame,
  Heart,
  MessageCircle,
  Music2,
  Pause,
  Play,
  Plus,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  ThumbsUp,
  TrendingUp,
  Tv,
  X,
} from 'lucide-react';
import { MARKET_PRODUCTS, MINI_OTT_SHOWS } from '../data/showcaseFeed';
import {
  NEXIFY_CATEGORIES,
  type DeviceContext,
  type MusicTrack,
  type PostItem,
  type TrendingInsight,
  type UserProfile,
} from '../types/nexify';

interface NetworkExploreViewProps {
  posts: PostItem[];
  creators: UserProfile[];
  currentUser: UserProfile;
  deviceContext: DeviceContext;
  onSelectCategoryInFeed: (cat: (typeof NEXIFY_CATEGORIES)[number]) => void;
  onSelectPostInFeed?: (post: PostItem) => void;
  onOpenCreate?: (mode: 'camera' | 'gallery') => void;
  onOpenMarket?: () => void;
  onFollowCreator: (uid: string, handle: string) => Promise<void>;
  followedIds: Set<string>;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${String(s).padStart(2, '0')}`;
}

export const NetworkExploreView: React.FC<NetworkExploreViewProps> = ({
  posts,
  creators,
  currentUser,
  deviceContext,
  onSelectCategoryInFeed,
  onSelectPostInFeed,
  onOpenCreate,
  onOpenMarket,
  onFollowCreator,
  followedIds,
}) => {
  const [searchTerm, setSearchTerm] = useState('');
  const [subTab, setSubTab] = useState<'discover' | 'reels' | 'ott' | 'creators' | 'videos' | 'music' | 'insights'>('discover');
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [insights, setInsights] = useState<TrendingInsight[]>([]);
  const [loadingInsights, setLoadingInsights] = useState(false);
  const [activeOttShow, setActiveOttShow] = useState<(typeof MINI_OTT_SHOWS)[number] | null>(null);
  const [algoliaHits, setAlgoliaHits] = useState<
    Array<{ objectID: string; docType: string; title: string; subtitle: string; imageUrl?: string; postId?: string; price?: number }>
  >([]);
  const [algoliaEngine, setAlgoliaEngine] = useState('nexify-instant-index');
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const q = searchTerm.trim();
    const timer = setTimeout(() => {
      fetch(`/api/trending-music?q=${encodeURIComponent(q)}`)
        .then((r) => r.json())
        .then((data) => {
          if (Array.isArray(data.tracks)) setTracks(data.tracks);
        })
        .catch(() => {});

      if (q) {
        fetch(`/api/search/algolia?q=${encodeURIComponent(q)}&hitsPerPage=8`)
          .then((r) => r.json())
          .then((data) => {
            if (Array.isArray(data.hits)) {
              setAlgoliaHits(data.hits);
              if (data.engine) setAlgoliaEngine(String(data.engine));
            }
          })
          .catch(() => {});
      } else {
        setAlgoliaHits([]);
      }
    }, 240);
    return () => clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    setLoadingInsights(true);
    fetch(`/api/trending-insights?region=${encodeURIComponent(deviceContext.country)}`)
      .then((r) => r.json())
      .then((data) => {
        if (Array.isArray(data.insights)) setInsights(data.insights);
      })
      .catch(() => {})
      .finally(() => setLoadingInsights(false));
  }, [deviceContext.country]);

  const togglePlayTrack = (track: MusicTrack) => {
    if (!track.previewUrl) return;
    if (playingTrackId === track.id) {
      audioRef.current?.pause();
      setPlayingTrackId(null);
    } else {
      if (audioRef.current) {
        audioRef.current.src = track.previewUrl;
        audioRef.current.play().catch(() => {});
      }
      setPlayingTrackId(track.id);
    }
  };

  const qLower = searchTerm.trim().toLowerCase();
  const matchedPosts = posts.filter(
    (p) =>
      !qLower ||
      p.caption.toLowerCase().includes(qLower) ||
      p.category.toLowerCase().includes(qLower) ||
      p.authorHandle.toLowerCase().includes(qLower) ||
      (p.adLocation || '').toLowerCase().includes(qLower)
  );

  const reelPosts = matchedPosts.filter((p) => p.mediaType === 'video').slice(0, 6);
  const featuredOtt = MINI_OTT_SHOWS[0];
  const otherOttShows = MINI_OTT_SHOWS.slice(1);

  const showcaseCreators = [
    {
      uid: 'creator_nika_12',
      handle: '@nika_12',
      displayName: 'Nika Velvet',
      avatarUrl: '/src/assets/images/creator_portrait_neon_1797410487116.jpg',
      followersCount: 24500,
    },
    {
      uid: 'creator_zara_cole',
      handle: '@zaracole',
      displayName: 'Zara Cole',
      avatarUrl: '/src/assets/images/creator_dance_urban_1797410489017.jpg',
      followersCount: 18900,
    },
    {
      uid: 'creator_dj_kira',
      handle: '@djkira_live',
      displayName: 'DJ Kira',
      avatarUrl: '/src/assets/images/creator_gamer_stream_1797410489314.jpg',
      followersCount: 31200,
    },
    {
      uid: 'biz_dezzles_studio',
      handle: '@dezzles',
      displayName: 'Dezzles Atelier',
      avatarUrl: '/src/assets/images/product_fashion_blazer_1797410489031.jpg',
      followersCount: 108400,
    },
  ];

  const allCreators = [
    ...creators.filter((c) => c.uid !== currentUser.uid),
    ...showcaseCreators.filter((sc) => !creators.some((c) => c.uid === sc.uid)),
  ].filter(
    (c) =>
      !qLower ||
      c.displayName.toLowerCase().includes(qLower) ||
      c.handle.toLowerCase().includes(qLower)
  );

  return (
    <div className="max-w-6xl mx-auto px-4 pt-4 pb-28 space-y-6">
      <audio ref={audioRef} onEnded={() => setPlayingTrackId(null)} />

      {/* Header */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-bold font-display">Network</h1>
            <p className="text-xs text-white/65">
              {deviceContext.locationLabel} · Reels, Mini OTT, Marketplace &amp; Live Creators
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSubTab('creators')}
              className="w-10 h-10 rounded-full bg-white/10 nx-glass border border-white/15 flex items-center justify-center hover:bg-white/20"
              aria-label="Favorite Creators"
            >
              <Heart className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setSubTab('insights')}
              className="w-10 h-10 rounded-full bg-white/10 nx-glass border border-white/15 flex items-center justify-center hover:bg-white/20"
              aria-label="Trending Insights"
            >
              <Bell className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Search Input */}
        <div className="flex items-center gap-2">
          <div className="flex-1 flex items-center rounded-full bg-white/10 nx-glass border border-white/15 px-4 py-2.5 focus-within:border-pink-500 transition">
            <Search className="w-4 h-4 text-white/60 mr-3 shrink-0" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search reels, Mini OTT shows, creators, music..."
              className="w-full bg-transparent text-sm placeholder:text-white/45 focus:outline-none"
            />
          </div>
          <button
            type="button"
            onClick={() => setSubTab('music')}
            className="w-11 h-11 rounded-full bg-white/10 nx-glass border border-white/15 flex items-center justify-center shrink-0"
            aria-label="Filter Music"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </div>

        {/* Story Strip */}
        <div className="flex items-center gap-3 overflow-x-auto no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => onOpenCreate?.('camera')}
            className="relative w-20 h-28 rounded-2xl overflow-hidden bg-white/10 border border-white/15 shrink-0 flex flex-col justify-end items-center p-2 text-center hover:border-[#ec1868] transition"
          >
            <img
              src={currentUser.avatarUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
              alt="Create story"
              className="absolute inset-0 w-full h-full object-cover opacity-70"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
            <div className="relative z-10 w-6 h-6 rounded-full bg-[#ec1868] flex items-center justify-center mb-1 shadow-md">
              <Plus className="w-3.5 h-3.5 text-white" />
            </div>
            <span className="relative z-10 text-[10px] font-semibold">Create story</span>
          </button>

          {allCreators.map((creator) => (
            <button
              key={creator.uid}
              type="button"
              onClick={() => onFollowCreator(creator.uid, creator.handle)}
              className="relative w-20 h-28 rounded-2xl overflow-hidden border border-white/15 shrink-0 text-left group"
            >
              <img
                src={creator.avatarUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                alt={creator.displayName}
                className="w-full h-full object-cover group-hover:scale-105 transition"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-transparent to-transparent" />
              <span className="absolute bottom-2 left-2 right-2 text-[10px] font-semibold truncate">
                {creator.displayName}
              </span>
            </button>
          ))}
        </div>

        {/* Sub-Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'discover', label: 'For You' },
              { id: 'reels', label: 'Reels' },
              { id: 'ott', label: 'Mini OTT' },
              { id: 'creators', label: 'Creators' },
              { id: 'videos', label: 'Explore Stream' },
              { id: 'music', label: 'Full-Track Music' },
              { id: 'insights', label: 'Search Insights' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id)}
              className={`px-4 py-2 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                subTab === tab.id
                  ? 'bg-[#e6248e] text-white shadow-md shadow-pink-600/30'
                  : 'bg-white/10 text-white/75 hover:bg-white/15'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Algolia Instant Results Banner when searching */}
      {qLower && algoliaHits.length > 0 && (
        <div className="rounded-3xl bg-white/5 border border-cyan-500/30 p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-xs font-bold uppercase tracking-wider text-cyan-300">
              Algolia Instant Search ({algoliaHits.length})
            </h2>
            <span className="text-[10px] font-mono-num text-white/55">
              {algoliaEngine === 'algolia-cloud' ? 'Algolia Cloud' : 'Algolia Index'}
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            {algoliaHits.map((hit) => {
              const targetPost = hit.postId ? posts.find((p) => p.postId === hit.postId) : undefined;
              return (
                <button
                  key={hit.objectID}
                  type="button"
                  onClick={() => {
                    if (targetPost && onSelectPostInFeed) onSelectPostInFeed(targetPost);
                    else if (hit.docType === 'alibaba' || hit.docType === 'booking') onOpenMarket?.();
                  }}
                  className="rounded-2xl bg-black/40 hover:bg-white/10 border border-white/10 p-2.5 flex items-center gap-2.5 text-left"
                >
                  <img
                    src={hit.imageUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                    alt={hit.title}
                    className="w-10 h-10 rounded-xl object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="text-[10px] font-bold uppercase text-cyan-300">{hit.docType}</div>
                    <div className="text-xs font-semibold truncate">{hit.title}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* REELS Shelf */}
      {(subTab === 'discover' || subTab === 'reels') && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold font-display flex items-center gap-2">
              <Clapperboard className="w-4 h-4 text-pink-400" />
              Reels
            </h2>
            <button
              type="button"
              onClick={() => setSubTab('reels')}
              className="text-xs text-pink-300 hover:text-white font-semibold"
            >
              See All
            </button>
          </div>
          <div className="grid grid-cols-3 md:grid-cols-6 gap-2.5">
            {reelPosts.map((post) => (
              <button
                key={`reel-${post.postId}`}
                type="button"
                onClick={() => (onSelectPostInFeed ? onSelectPostInFeed(post) : onSelectCategoryInFeed(post.category))}
                className="relative aspect-[3/4.3] rounded-2xl overflow-hidden border border-white/15 bg-black group text-left"
              >
                <video
                  src={post.mediaUrl}
                  poster={post.coverUrl}
                  muted
                  playsInline
                  preload="metadata"
                  className="w-full h-full object-cover group-hover:scale-105 transition"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-black/30" />
                <div className="absolute inset-0 flex items-center justify-center">
                  <div className="w-8 h-8 rounded-full bg-black/55 border border-white/40 flex items-center justify-center">
                    <Play className="w-3.5 h-3.5 text-white fill-white ml-0.5" />
                  </div>
                </div>
                <div className="absolute bottom-2 left-2 right-2 space-y-0.5">
                  <div className="text-[11px] font-bold truncate">{post.title || post.caption.slice(0, 24)}</div>
                  <div className="text-[10px] text-white/70 truncate">{post.authorHandle}</div>
                  <div className="text-[10px] text-pink-300 font-mono-num flex items-center gap-1">
                    <Heart className="w-2.5 h-2.5 fill-pink-400 text-pink-400" />
                    {post.likesCount >= 1000 ? `${(post.likesCount / 1000).toFixed(1)}K` : post.likesCount}
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MINI OTT Shelf & Theater */}
      {(subTab === 'discover' || subTab === 'ott') && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold font-display flex items-center gap-2">
              <Tv className="w-4 h-4 text-violet-400" />
              Mini OTT — Exclusive Web Series &amp; Short Films
            </h2>
            <button
              type="button"
              onClick={() => setSubTab('ott')}
              className="text-xs text-violet-300 hover:text-white font-semibold"
            >
              See All
            </button>
          </div>

          {featuredOtt && (
            <div className="relative rounded-3xl overflow-hidden border border-violet-500/35 bg-black aspect-[16/8] sm:aspect-[21/7] group">
              <img
                src={featuredOtt.posterUrl}
                alt={featuredOtt.title}
                className="w-full h-full object-cover opacity-80 group-hover:scale-105 transition duration-500"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-r from-[#0e0618]/95 via-black/55 to-transparent" />
              <div className="absolute inset-0 p-5 sm:p-7 flex flex-col justify-end sm:justify-center max-w-lg space-y-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-violet-300">
                  {featuredOtt.genre} · {featuredOtt.duration}
                </span>
                <h3 className="text-xl sm:text-2xl font-extrabold font-display tracking-tight">{featuredOtt.title}</h3>
                <p className="text-xs text-white/75">{featuredOtt.subtitle}</p>
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => setActiveOttShow(featuredOtt)}
                    className="px-4 py-2 rounded-full bg-gradient-to-r from-violet-600 to-pink-600 text-xs font-bold inline-flex items-center gap-2 shadow-lg hover:opacity-95"
                  >
                    <Play className="w-3.5 h-3.5 fill-white" />
                    Watch Now
                  </button>
                </div>
              </div>
            </div>
          )}

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {otherOttShows.map((show) => (
              <button
                key={show.id}
                type="button"
                onClick={() => setActiveOttShow(show)}
                className="relative rounded-2xl overflow-hidden border border-white/15 bg-black aspect-[4/3] group text-left"
              >
                <img
                  src={show.posterUrl}
                  alt={show.title}
                  className="w-full h-full object-cover group-hover:scale-105 transition"
                  referrerPolicy="no-referrer"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/95 via-black/25 to-transparent" />
                <div className="absolute top-2 right-2 px-2 py-0.5 rounded-full bg-black/65 border border-white/15 text-[10px] font-semibold flex items-center gap-1">
                  <Film className="w-2.5 h-2.5 text-violet-300" />
                  {show.duration}
                </div>
                <div className="absolute bottom-2.5 left-2.5 right-2.5">
                  <div className="text-xs font-bold uppercase tracking-wide truncate">{show.title}</div>
                  <div className="text-[10px] text-white/70 truncate">{show.genre}</div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* MARKETPLACE Shelf */}
      {subTab === 'discover' && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold font-display flex items-center gap-2">
              <ShoppingBag className="w-4 h-4 text-amber-400" />
              Marketplace
            </h2>
            <button
              type="button"
              onClick={() => onOpenMarket?.()}
              className="text-xs text-amber-300 hover:text-white font-semibold"
            >
              See All
            </button>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {MARKET_PRODUCTS.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onOpenMarket?.()}
                className="rounded-2xl bg-white/5 border border-white/15 p-2.5 text-left space-y-2 hover:border-pink-500/40 transition"
              >
                <img
                  src={item.imageUrl}
                  alt={item.title}
                  className="w-full h-28 rounded-xl object-cover bg-black"
                  referrerPolicy="no-referrer"
                />
                <div>
                  <div className="text-xs font-bold truncate">{item.title}</div>
                  <div className="flex items-center justify-between mt-1">
                    <span className="text-xs font-bold font-mono-num text-emerald-400">${item.price.toFixed(2)}</span>
                    <span className="text-[10px] text-pink-300">{item.discount}</span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Explore Stream Cards */}
      {(subTab === 'discover' || subTab === 'videos') && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold font-display flex items-center gap-2">
              <Flame className="w-4 h-4 text-pink-400" />
              Explore Stream
            </h2>
            <button
              type="button"
              onClick={() => setSubTab('videos')}
              className="text-xs text-white/60 hover:text-white"
            >
              See all
            </button>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {matchedPosts.map((post) => {
              const isFollowed = followedIds.has(post.authorId);
              return (
                <div
                  key={post.postId}
                  onClick={() => (onSelectPostInFeed ? onSelectPostInFeed(post) : onSelectCategoryInFeed(post.category))}
                  className="relative rounded-[28px] overflow-hidden border border-white/15 aspect-[4/5] bg-black group cursor-pointer"
                >
                  {post.mediaType === 'video' ? (
                    <video
                      src={post.mediaUrl}
                      poster={post.coverUrl}
                      className="w-full h-full object-cover"
                      muted
                    />
                  ) : (
                    <img
                      src={post.mediaUrl}
                      alt={post.caption}
                      className="w-full h-full object-cover group-hover:scale-105 transition duration-500"
                      referrerPolicy="no-referrer"
                    />
                  )}
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-black/50" />

                  <div className="absolute top-3.5 left-3.5 right-3.5 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <img
                        src={post.authorAvatar || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                        alt={post.authorName}
                        className="w-8 h-8 rounded-full object-cover border border-white/40"
                        referrerPolicy="no-referrer"
                      />
                      <div className="min-w-0">
                        <div className="text-xs font-bold truncate">{post.authorName}</div>
                        <div className="text-[10px] text-white/70 truncate">{post.category}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onFollowCreator(post.authorId, post.authorHandle);
                      }}
                      className={`px-3 py-1 rounded-full text-[11px] font-semibold transition shrink-0 ${
                        isFollowed ? 'bg-white/25 text-white' : 'bg-[#e6248e] text-white'
                      }`}
                    >
                      {isFollowed ? 'Following' : 'Follow'}
                    </button>
                  </div>

                  <div className="absolute bottom-3.5 left-3.5 right-3.5 space-y-2.5">
                    <p className="text-xs text-white/90 line-clamp-2">{post.caption}</p>
                    <div className="flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onSelectPostInFeed) onSelectPostInFeed(post);
                          else onSelectCategoryInFeed(post.category);
                        }}
                        className="flex-1 rounded-full bg-white/15 nx-glass border border-white/20 px-3.5 py-2 text-left text-xs text-white/85 flex items-center gap-2"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        Add a comment
                      </button>
                      <div className="flex items-center gap-1.5">
                        <span className="px-2.5 py-2 rounded-full bg-white/15 nx-glass border border-white/20 text-[11px] font-mono-num flex items-center gap-1">
                          <ThumbsUp className="w-3 h-3" />
                          {post.likesCount >= 1000 ? `${(post.likesCount / 1000).toFixed(1)}k` : post.likesCount}
                        </span>
                        <span className="w-9 h-9 rounded-full bg-white/15 nx-glass border border-white/20 flex items-center justify-center">
                          <Bookmark className="w-3.5 h-3.5" />
                        </span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Active Creators Grid */}
      {(subTab === 'discover' || subTab === 'creators') && (
        <div className="space-y-3">
          <h2 className="text-base font-bold font-display">Active Creators &amp; Businesses</h2>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3.5">
            {allCreators.map((creator) => {
              const isFollowed = followedIds.has(creator.uid);
              return (
                <div
                  key={creator.uid}
                  className="relative rounded-2xl overflow-hidden border border-white/15 bg-black aspect-[3/4] group"
                >
                  <img
                    src={creator.avatarUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                    alt={creator.displayName}
                    className="w-full h-full object-cover group-hover:scale-105 transition duration-300"
                    referrerPolicy="no-referrer"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-[#3a0a24]/95 via-black/15 to-transparent" />
                  <div className="absolute bottom-3 left-3 right-3 space-y-2">
                    <div className="flex items-center gap-1.5 text-[11px] text-emerald-300 font-medium">
                      <span>Active</span>
                      <span>·</span>
                      <span className="font-mono-num">{creator.followersCount.toLocaleString()}</span>
                    </div>
                    <div className="font-bold text-sm truncate">{creator.displayName}</div>
                    <button
                      type="button"
                      onClick={() => onFollowCreator(creator.uid, creator.handle)}
                      className={`w-full py-1.5 rounded-full text-xs font-semibold transition ${
                        isFollowed ? 'bg-white/25 text-white' : 'bg-[#e6248e] text-white'
                      }`}
                    >
                      {isFollowed ? 'Following' : 'Follow'}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Full-Track Trending Music Streaming */}
      {(subTab === 'discover' || subTab === 'music') && (
        <div className="space-y-3">
          <h2 className="text-base font-bold font-display flex items-center gap-2">
            <Music2 className="w-4 h-4 text-pink-400" />
            Trending Full-Track Music Streaming
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {tracks.map((track) => {
              const isPlaying = playingTrackId === track.id;
              return (
                <div
                  key={track.id}
                  className="rounded-2xl bg-white/5 border border-white/15 p-3.5 flex items-center gap-3.5"
                >
                  <img
                    src={track.artworkUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                    alt={track.title}
                    className="w-12 h-12 rounded-xl object-cover shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="flex-1 min-w-0">
                    <div className="text-sm font-semibold truncate">{track.title}</div>
                    <div className="text-xs text-white/65 truncate">
                      {track.artist} · {track.genre} ·{' '}
                      {track.isFullTrack ? `Full Track (${formatDuration(track.durationSec)})` : '30s Preview'}
                    </div>
                  </div>
                  {track.previewUrl ? (
                    <button
                      type="button"
                      onClick={() => togglePlayTrack(track)}
                      className="w-10 h-10 rounded-full bg-[#e6248e] flex items-center justify-center text-white shrink-0 hover:opacity-90 transition"
                      aria-label={isPlaying ? 'Pause track' : 'Play track'}
                    >
                      {isPlaying ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4 ml-0.5" />}
                    </button>
                  ) : (
                    <span className="text-[11px] text-white/45 font-mono-num">Score {track.trendingScore}</span>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Categories Quick Jump */}
      {subTab === 'discover' && (
        <div className="space-y-3">
          <h2 className="text-base font-bold font-display">All 12 Nexify Categories</h2>
          <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-2.5">
            {NEXIFY_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => onSelectCategoryInFeed(cat)}
                className="rounded-2xl bg-white/5 hover:bg-[#e6248e]/20 border border-white/10 hover:border-pink-500/40 px-3.5 py-3 text-left transition"
              >
                <div className="text-xs font-semibold truncate">{cat}</div>
                <div className="text-[11px] text-white/55 mt-0.5">
                  {posts.filter((p) => p.category === cat).length} active
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Search Insights */}
      {(subTab === 'discover' || subTab === 'insights') && (
        <div className="space-y-3">
          <h2 className="text-base font-bold font-display flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-violet-400" />
            Creator Search Insights — What&apos;s Trending
          </h2>
          {loadingInsights ? (
            <div className="text-xs text-white/60">Analyzing trending topics...</div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {insights.map((ins, i) => (
                <div
                  key={i}
                  className="rounded-2xl bg-gradient-to-br from-white/5 to-pink-500/10 border border-white/15 p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-pink-300 flex items-center gap-1.5">
                      <Sparkles className="w-3.5 h-3.5" />
                      {ins.category}
                    </span>
                    <span className="text-xs font-bold font-mono-num text-emerald-400">{ins.growth}</span>
                  </div>
                  <div className="text-sm font-bold">{ins.topic}</div>
                  <p className="text-xs text-white/75">{ins.tip}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Mini OTT Video Theater Modal */}
      {activeOttShow && (
        <div className="fixed inset-0 z-50 bg-black/90 nx-glass flex items-center justify-center p-4">
          <div className="w-full max-w-2xl rounded-3xl bg-[#120919] border border-white/15 overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/10">
              <div>
                <h3 className="text-base font-bold font-display">{activeOttShow.title}</h3>
                <p className="text-[11px] text-white/65">
                  {activeOttShow.subtitle} · {activeOttShow.genre}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveOttShow(null)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
                aria-label="Close Mini OTT Player"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <video
              src={activeOttShow.videoUrl}
              poster={activeOttShow.posterUrl}
              controls
              autoPlay
              playsInline
              className="w-full max-h-[65vh] bg-black"
            />
          </div>
        </div>
      )}
    </div>
  );
};
