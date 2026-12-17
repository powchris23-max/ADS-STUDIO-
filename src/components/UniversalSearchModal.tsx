import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Clock,
  Flame,
  MapPin,
  Music2,
  Pause,
  Play,
  Radio,
  RefreshCw,
  Search,
  ShoppingBag,
  SlidersHorizontal,
  Sparkles,
  UserPlus,
  X,
} from 'lucide-react';
import { POPULAR_LIVE_CREATORS } from '../data/showcaseFeed';
import {
  NEXIFY_CATEGORIES,
  type LiveStreamItem,
  type MusicTrack,
  type NexifyCategory,
  type PostItem,
  type UserProfile,
} from '../types/nexify';

interface AlgoliaHit {
  objectID: string;
  docType: 'post' | 'creator' | 'alibaba' | 'booking' | 'ott' | 'job';
  title: string;
  subtitle: string;
  category: string;
  location?: string;
  price?: number;
  imageUrl?: string;
  postId?: string;
  uid?: string;
  handle?: string;
}

interface UniversalSearchModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialQuery?: string;
  posts: PostItem[];
  creators: UserProfile[];
  liveStreams: LiveStreamItem[];
  followedIds: Set<string>;
  onFollowCreator: (uid: string, handle: string) => Promise<void>;
  onSelectPost: (post: PostItem) => void;
  onSelectCategory: (cat: NexifyCategory) => void;
  onOpenLive: () => void;
}

const SEARCH_TABS = [
  { id: 'explore', label: 'Explore' },
  { id: 'creators', label: 'Creators' },
  { id: 'videos', label: 'Videos' },
  { id: 'music', label: 'Music' },
  { id: 'ads', label: 'Ads' },
] as const;

const SUGGESTED_DISCOVERIES = [
  'Alibaba wholesale electronics',
  'Dubai luxury stay bookings',
  'Remote video editor jobs',
  'Restart Justin99 sound',
  'Live DJ beat battle',
  'Harare boutique studio rent',
  'CapCut AI captions tutorial',
  'Neon streetwear blazer',
];

export const UniversalSearchModal: React.FC<UniversalSearchModalProps> = ({
  isOpen,
  onClose,
  initialQuery = '',
  posts,
  creators,
  liveStreams,
  followedIds,
  onFollowCreator,
  onSelectPost,
  onSelectCategory,
  onOpenLive,
}) => {
  const [queryText, setQueryText] = useState(initialQuery);
  const [recentSearches, setRecentSearches] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('nexify_recent_searches');
      return saved ? (JSON.parse(saved) as string[]) : ['Restart Justin99', 'Alibaba wholesale', 'Creator studio'];
    } catch {
      return ['Restart Justin99', 'Alibaba wholesale', 'Creator studio'];
    }
  });
  const [suggestionOffset, setSuggestionOffset] = useState(0);
  const [activeSubTab, setActiveSubTab] = useState<(typeof SEARCH_TABS)[number]['id']>('explore');
  const [tracks, setTracks] = useState<MusicTrack[]>([]);
  const [playingTrackId, setPlayingTrackId] = useState<string | null>(null);
  const [showFilters, setShowFilters] = useState(false);
  const [selectedCatFilter, setSelectedCatFilter] = useState<'All' | NexifyCategory>('All');
  const [algoliaHits, setAlgoliaHits] = useState<AlgoliaHit[]>([]);
  const [algoliaMeta, setAlgoliaMeta] = useState<{ engine: string; ms: number }>({
    engine: 'nexify-instant-index',
    ms: 1,
  });
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (initialQuery) {
      setQueryText(initialQuery);
    }
  }, [initialQuery]);

  useEffect(() => {
    if (isOpen) {
      setTimeout(() => inputRef.current?.focus(), 60);
    } else {
      audioRef.current?.pause();
      setPlayingTrackId(null);
    }
  }, [isOpen]);

  // Sync live Nexify posts & creators into Algolia Search Index
  useEffect(() => {
    if (!isOpen) return;
    const objects = [
      ...posts.slice(0, 60).map((p) => ({
        objectID: `post_${p.postId}`,
        docType: p.adType === 'employment' ? ('job' as const) : ('post' as const),
        title: p.title || p.caption,
        subtitle: `${p.authorName} · ${p.authorHandle}`,
        category: p.category,
        location: p.adLocation,
        price: p.adPrice,
        imageUrl: p.coverUrl || (p.mediaType === 'image' ? p.mediaUrl : p.authorAvatar),
        mediaUrl: p.mediaUrl,
        mediaType: p.mediaType,
        handle: p.authorHandle,
        postId: p.postId,
        likesCount: p.likesCount,
      })),
      ...creators.slice(0, 30).map((c) => ({
        objectID: `creator_${c.uid}`,
        docType: 'creator' as const,
        title: c.displayName,
        subtitle: `${c.handle} · ${c.bio || 'Nexify Creator'}`,
        category: c.accountType,
        imageUrl: c.avatarUrl,
        handle: c.handle,
        uid: c.uid,
      })),
    ];
    fetch('/api/algolia/index', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ objects }),
    }).catch(() => {});
  }, [isOpen, posts, creators]);

  // Debounced Algolia Instant Search + Trending Music search
  useEffect(() => {
    if (!isOpen) return;
    const timer = setTimeout(() => {
      const cleanQ = queryText.trim();
      fetch(`/api/trending-music?q=${encodeURIComponent(cleanQ)}`)
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.tracks)) setTracks(d.tracks);
        })
        .catch(() => {});

      fetch(
        `/api/search/algolia?q=${encodeURIComponent(cleanQ)}&category=${encodeURIComponent(selectedCatFilter)}&hitsPerPage=12`
      )
        .then((r) => r.json())
        .then((d) => {
          if (Array.isArray(d.hits)) {
            setAlgoliaHits(d.hits);
            setAlgoliaMeta({
              engine: String(d.engine || 'nexify-instant-index'),
              ms: Number(d.processingTimeMS || 1),
            });
          }
        })
        .catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [queryText, selectedCatFilter, isOpen]);

  if (!isOpen) return null;

  const commitRecentSearch = (term: string) => {
    const clean = term.trim();
    if (!clean) return;
    const next = [clean, ...recentSearches.filter((s) => s.toLowerCase() !== clean.toLowerCase())].slice(0, 6);
    setRecentSearches(next);
    try {
      localStorage.setItem('nexify_recent_searches', JSON.stringify(next));
    } catch {
      // ignore storage quota errors
    }
  };

  const removeRecentSearch = (term: string) => {
    const next = recentSearches.filter((s) => s !== term);
    setRecentSearches(next);
    try {
      localStorage.setItem('nexify_recent_searches', JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const q = queryText.trim().toLowerCase();
  const rotatedSuggestions = [
    ...SUGGESTED_DISCOVERIES.slice(suggestionOffset),
    ...SUGGESTED_DISCOVERIES.slice(0, suggestionOffset),
  ].slice(0, 4);

  const togglePlayTrack = (track: MusicTrack) => {
    if (!track.previewUrl) return;
    if (playingTrackId === track.id) {
      audioRef.current?.pause();
      setPlayingTrackId(null);
    } else if (audioRef.current) {
      audioRef.current.src = track.previewUrl;
      audioRef.current.play().catch(() => {});
      setPlayingTrackId(track.id);
    }
  };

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

  const mergedCreators = [
    ...creators,
    ...showcaseCreators.filter((sc) => !creators.some((c) => c.uid === sc.uid)),
  ].filter(
    (c) =>
      !q ||
      c.displayName.toLowerCase().includes(q) ||
      c.handle.toLowerCase().includes(q)
  );

  const matchedPosts = posts.filter((p) => {
    if (selectedCatFilter !== 'All' && p.category !== selectedCatFilter) return false;
    if (activeSubTab === 'ads' && !p.isAd) return false;
    if (!q) return true;
    return (
      p.caption.toLowerCase().includes(q) ||
      (p.title || '').toLowerCase().includes(q) ||
      p.category.toLowerCase().includes(q) ||
      p.authorHandle.toLowerCase().includes(q) ||
      p.authorName.toLowerCase().includes(q) ||
      (p.soundTitle || '').toLowerCase().includes(q) ||
      (p.soundArtist || '').toLowerCase().includes(q) ||
      (p.adLocation || '').toLowerCase().includes(q)
    );
  });

  const matchedCategories = NEXIFY_CATEGORIES.filter((c) => !q || c.toLowerCase().includes(q));
  const combinedLive = [
    ...liveStreams.map((l) => ({
      streamId: l.streamId,
      hostHandle: l.hostHandle,
      title: l.title,
      viewerCount: l.viewerCount,
      avatarUrl: l.hostAvatar || '/src/assets/images/creator_gamer_stream_1797410489314.jpg',
    })),
    ...POPULAR_LIVE_CREATORS.filter((p) => !liveStreams.some((l) => l.streamId === p.streamId)),
  ].filter((l) => !q || l.title.toLowerCase().includes(q) || l.hostHandle.toLowerCase().includes(q));

  return (
    <div className="fixed inset-0 z-50 nx-crimson-bg text-white flex flex-col">
      <audio ref={audioRef} onEnded={() => setPlayingTrackId(null)} />

      {/* Top Search Header matching Screenshot */}
      <div className="px-4 pt-4 pb-3 border-b border-white/10 space-y-3 max-w-4xl w-full mx-auto">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            commitRecentSearch(queryText);
          }}
          className="flex items-center gap-2"
        >
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 nx-glass border border-white/15 flex items-center justify-center hover:bg-white/20 shrink-0"
            aria-label="Back from Search"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>

          <div className="flex-1 flex items-center rounded-full bg-white/10 nx-glass border border-white/20 px-3.5 py-2 focus-within:border-[#fe2c55] transition">
            <Search className="w-4 h-4 text-white/65 mr-2 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              value={queryText}
              onChange={(e) => setQueryText(e.target.value)}
              placeholder="Search videos, sounds, Alibaba, bookings..."
              className="flex-1 bg-transparent text-sm text-white placeholder:text-white/45 focus:outline-none"
            />
            {queryText && (
              <button
                type="button"
                onClick={() => setQueryText('')}
                className="text-white/50 hover:text-white ml-1.5"
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          <button
            type="submit"
            className="px-3 py-2 rounded-xl text-xs font-bold text-[#fe2c55] hover:bg-white/10 transition shrink-0"
          >
            Search
          </button>

          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`w-9 h-9 rounded-full border flex items-center justify-center shrink-0 transition ${
              showFilters || selectedCatFilter !== 'All'
                ? 'bg-[#e6248e] border-pink-400 text-white'
                : 'bg-white/10 border-white/15 text-white/80'
            }`}
            aria-label="Filter by category"
          >
            <SlidersHorizontal className="w-4 h-4" />
          </button>
        </form>

        {/* Pill Filter Tabs: Explore | Creators | Videos | Music | Ads */}
        <div className="flex items-center gap-2 overflow-x-auto no-scrollbar">
          {SEARCH_TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setActiveSubTab(t.id)}
              className={`px-4 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap shrink-0 transition ${
                activeSubTab === t.id
                  ? 'bg-[#e6248e] text-white shadow-md shadow-pink-600/30'
                  : 'bg-white/10 text-white/75 hover:bg-white/15'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {showFilters && (
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pt-1">
            <button
              type="button"
              onClick={() => setSelectedCatFilter('All')}
              className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                selectedCatFilter === 'All' ? 'bg-white text-black' : 'bg-white/10 text-white/75'
              }`}
            >
              All Categories
            </button>
            {NEXIFY_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setSelectedCatFilter(cat)}
                className={`px-3 py-1 rounded-full text-[11px] font-semibold whitespace-nowrap ${
                  selectedCatFilter === cat ? 'bg-white text-black' : 'bg-white/10 text-white/75'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Results Body */}
      <div className="flex-1 overflow-y-auto px-4 py-5 pb-12 max-w-4xl w-full mx-auto space-y-6">
        {/* Recent Searches & You may like (matching screenshot) */}
        {!q && (
          <div className="space-y-5">
            {recentSearches.length > 0 && (
              <div className="space-y-2">
                {recentSearches.map((term) => (
                  <div key={term} className="flex items-center justify-between gap-2 py-1">
                    <button
                      type="button"
                      onClick={() => setQueryText(term)}
                      className="flex items-center gap-2.5 text-xs text-white/85 hover:text-white text-left flex-1 min-w-0"
                    >
                      <Clock className="w-3.5 h-3.5 text-white/45 shrink-0" />
                      <span className="truncate">{term}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRecentSearch(term)}
                      className="p-1 text-white/40 hover:text-white"
                      aria-label={`Remove ${term}`}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white/85 flex items-center gap-1.5">
                  <Flame className="w-3.5 h-3.5 text-[#fe2c55]" />
                  You may like
                </span>
                <button
                  type="button"
                  onClick={() => setSuggestionOffset((prev) => (prev + 4) % SUGGESTED_DISCOVERIES.length)}
                  className="text-xs text-white/60 hover:text-white flex items-center gap-1"
                >
                  <RefreshCw className="w-3 h-3" />
                  Refresh
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                {rotatedSuggestions.map((tag, i) => (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => {
                      setQueryText(tag);
                      commitRecentSearch(tag);
                    }}
                    className="flex items-center gap-2 text-left text-xs text-white/85 hover:text-pink-300 py-1.5 px-2.5 rounded-xl bg-white/5 hover:bg-white/10"
                  >
                    <span className={`w-1.5 h-1.5 rounded-full ${i < 2 ? 'bg-[#fe2c55]' : 'bg-white/35'}`} />
                    <span className="truncate">{tag}</span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Algolia Instant Ranked Search Hits */}
        {q && algoliaHits.length > 0 && (
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5" />
                Algolia Instant Matches ({algoliaHits.length})
              </h3>
              <span className="text-[10px] font-mono-num text-white/55">
                {algoliaMeta.engine === 'algolia-cloud' ? 'Algolia Cloud' : 'Algolia Index'} · {algoliaMeta.ms}ms
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {algoliaHits.slice(0, 8).map((hit) => {
                const matchedPost = hit.postId ? posts.find((p) => p.postId === hit.postId) : undefined;
                return (
                  <button
                    key={hit.objectID}
                    type="button"
                    onClick={() => {
                      commitRecentSearch(queryText);
                      if (matchedPost) {
                        onSelectPost(matchedPost);
                        onClose();
                      } else if (hit.docType === 'alibaba' || hit.docType === 'booking') {
                        onSelectCategory('Ads');
                        onClose();
                      }
                    }}
                    className="rounded-2xl bg-white/10 hover:bg-white/15 border border-cyan-500/25 p-2.5 flex items-center gap-3 text-left transition"
                  >
                    <img
                      src={hit.imageUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                      alt={hit.title}
                      className="w-12 h-12 rounded-xl object-cover shrink-0 bg-black"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-bold uppercase text-cyan-300">{hit.docType}</span>
                        {typeof hit.price === 'number' && hit.price > 0 && (
                          <span className="text-[11px] font-mono-num font-bold text-emerald-400">
                            ${hit.price.toFixed(2)}
                          </span>
                        )}
                      </div>
                      <div className="text-xs font-bold truncate">{hit.title}</div>
                      <div className="text-[11px] text-white/65 truncate">{hit.subtitle}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}

        {/* Popular LIVE Streamers List (matching screenshot) */}
        {(activeSubTab === 'explore' || activeSubTab === 'videos') && combinedLive.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-rose-300 flex items-center gap-1.5">
              <Radio className="w-3.5 h-3.5" />
              Popular LIVE
            </h3>
            <div className="space-y-2">
              {combinedLive.map((live) => (
                <button
                  key={live.streamId}
                  type="button"
                  onClick={() => {
                    onOpenLive();
                    onClose();
                  }}
                  className="w-full rounded-2xl bg-white/10 border border-rose-500/30 p-3 flex items-center gap-3 text-left hover:bg-white/15 transition"
                >
                  <div className="relative shrink-0">
                    <img
                      src={live.avatarUrl}
                      alt={live.hostHandle}
                      className="w-11 h-11 rounded-full object-cover border-2 border-[#fe2c55]"
                      referrerPolicy="no-referrer"
                    />
                    <span className="absolute -bottom-1 left-1/2 -translate-x-1/2 px-1.5 py-0.2 rounded bg-[#fe2c55] text-[9px] font-bold text-white">
                      LIVE
                    </span>
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold truncate">{live.hostHandle}</div>
                    <div className="text-[11px] text-white/70 truncate">{live.title}</div>
                  </div>
                  <span className="text-[11px] font-mono-num text-rose-200 shrink-0">
                    {live.viewerCount.toLocaleString()} watching
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Categories Row */}
        {activeSubTab === 'explore' && matchedCategories.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white/60">Categories</h3>
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
              {matchedCategories.map((cat) => (
                <button
                  key={cat}
                  type="button"
                  onClick={() => {
                    onSelectCategory(cat);
                    onClose();
                  }}
                  className="px-3.5 py-2 rounded-2xl bg-white/10 hover:bg-[#e6248e] border border-white/15 text-xs font-semibold whitespace-nowrap transition flex items-center gap-1.5"
                >
                  <Sparkles className="w-3 h-3 text-pink-300" />
                  {cat}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Trending Sounds & Music (Restart by Justin99, TikTok/Google/Audius) */}
        {(activeSubTab === 'explore' || activeSubTab === 'music') && tracks.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white/60 flex items-center gap-1.5">
              <Music2 className="w-3.5 h-3.5 text-pink-400" />
              Music & Trending Sounds
            </h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {tracks.slice(0, activeSubTab === 'music' ? 16 : 4).map((track) => {
                const isPlaying = playingTrackId === track.id;
                return (
                  <div
                    key={track.id}
                    className="rounded-2xl bg-white/5 border border-white/15 p-3 flex items-center gap-3"
                  >
                    <img
                      src={track.artworkUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                      alt={track.title}
                      className="w-11 h-11 rounded-xl object-cover shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="flex-1 min-w-0">
                      <div className="text-xs font-bold truncate">{track.title}</div>
                      <div className="text-[11px] text-white/65 truncate">
                        {track.artist} · {track.isFullTrack ? 'Full Track' : 'Preview'}
                      </div>
                    </div>
                    {track.previewUrl && (
                      <button
                        type="button"
                        onClick={() => togglePlayTrack(track)}
                        className="w-9 h-9 rounded-full bg-[#e6248e] flex items-center justify-center shrink-0"
                        aria-label={isPlaying ? 'Pause track' : 'Play track'}
                      >
                        {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5 ml-0.5" />}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* 2-Column Glowing Portrait Creators Grid matching Screenshot 2 Right Phone */}
        {(activeSubTab === 'explore' || activeSubTab === 'creators') && mergedCreators.length > 0 && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white/60">Creators & Businesses</h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {mergedCreators.map((creator) => {
                const isFollowed = followedIds.has(creator.uid);
                return (
                  <div
                    key={creator.uid}
                    className="relative rounded-2xl overflow-hidden border border-white/15 aspect-[3/4] bg-black group"
                  >
                    <img
                      src={creator.avatarUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                      alt={creator.displayName}
                      className="w-full h-full object-cover group-hover:scale-105 transition"
                      referrerPolicy="no-referrer"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-[#3a0a24]/95 via-black/15 to-transparent" />
                    <div className="absolute bottom-2.5 left-2.5 right-2.5 space-y-1.5">
                      <div className="flex items-center gap-1.5 text-[11px] text-emerald-300 font-medium">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400" />
                        <span>Active</span>
                      </div>
                      <div className="text-xs font-bold truncate">{creator.displayName}</div>
                      <button
                        type="button"
                        onClick={() => onFollowCreator(creator.uid, creator.handle)}
                        className={`w-full py-1.5 rounded-full text-[11px] font-semibold flex items-center justify-center gap-1 transition ${
                          isFollowed ? 'bg-white/25 text-white' : 'bg-[#e6248e] text-white'
                        }`}
                      >
                        <UserPlus className="w-3 h-3" />
                        {isFollowed ? 'Following' : 'Follow'}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {/* Videos & Ads 2-Column Portrait Results Grid */}
        {(activeSubTab === 'explore' || activeSubTab === 'videos' || activeSubTab === 'ads') && (
          <div className="space-y-2.5">
            <h3 className="text-xs font-bold uppercase tracking-wider text-white/60">
              {activeSubTab === 'ads' ? 'Marketplace & Business Ads' : 'Videos & Posts'} ({matchedPosts.length})
            </h3>
            {matchedPosts.length === 0 ? (
              <div className="rounded-2xl bg-white/5 border border-white/10 p-8 text-center text-xs text-white/60">
                No matching posts found. Try another keyword or clear filters.
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {matchedPosts.map((post) => (
                  <button
                    key={post.postId}
                    type="button"
                    onClick={() => {
                      onSelectPost(post);
                      onClose();
                    }}
                    className="relative rounded-2xl overflow-hidden border border-white/15 aspect-[3/4] bg-black text-left group"
                  >
                    {post.mediaType === 'video' ? (
                      <video
                        src={post.mediaUrl}
                        poster={post.coverUrl}
                        muted
                        playsInline
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <img
                        src={post.mediaUrl}
                        alt={post.caption}
                        className="w-full h-full object-cover group-hover:scale-105 transition"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/15 to-transparent" />

                    {post.isAd && (
                      <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-[#e6248e] text-[10px] font-bold flex items-center gap-1">
                        <ShoppingBag className="w-2.5 h-2.5" />
                        {post.adPrice ? `$${post.adPrice.toFixed(0)}` : 'Ad'}
                      </div>
                    )}

                    <div className="absolute bottom-2.5 left-2.5 right-2.5 space-y-0.5">
                      <div className="text-[11px] font-bold truncate">{post.authorHandle}</div>
                      <div className="text-[11px] text-white/85 line-clamp-2">{post.title || post.caption}</div>
                      {post.adLocation && (
                        <div className="text-[10px] text-pink-300 flex items-center gap-1 truncate">
                          <MapPin className="w-2.5 h-2.5 shrink-0" />
                          {post.adLocation}
                        </div>
                      )}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
