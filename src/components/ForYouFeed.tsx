import React, { useEffect, useRef, useState } from 'react';
import {
  Bookmark,
  Briefcase,
  Check,
  ChevronDown,
  Disc3,
  Heart,
  Languages,
  Loader2,
  MapPin,
  MessageCircle,
  MoreHorizontal,
  Music2,
  Pause,
  Phone,
  Play,
  Radio,
  Rocket,
  Search,
  Send,
  ShoppingBag,
  Sparkles,
  Truck,
  UserPlus,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  collection,
  doc,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  Timestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, isFirestoreNetworkError, OperationType } from '../firebase';
import {
  NEXIFY_CATEGORIES,
  type NexifyCategory,
  type OrderItem,
  type PostComment,
  type PostItem,
  type UserProfile,
} from '../types/nexify';
import { loadMediaBlobUrl } from '../utils/offlineCache';
import type { CheckoutPlan } from './SubscriptionCheckoutModal';

interface ForYouFeedProps {
  posts: PostItem[];
  currentUser: UserProfile;
  followedIds: Set<string>;
  likedPostIds: Set<string>;
  savedOfflineIds: Set<string>;
  selectedCategory: 'All' | NexifyCategory;
  onSelectCategory: (cat: 'All' | NexifyCategory) => void;
  focusPostId?: string | null;
  onToggleLike: (post: PostItem) => Promise<void>;
  onToggleFollow: (authorId: string, authorHandle: string) => Promise<void>;
  onToggleSaveOffline: (post: PostItem) => void;
  onSharePost: (post: PostItem) => void;
  onOpenSearch: () => void;
  onGoToLive: () => void;
  onGoToMarket: () => void;
  onGoToNetwork: () => void;
  onOpenCreateStudio?: () => void;
  onLoadMoreVideos?: () => Promise<void> | void;
  loadingMoreVideos?: boolean;
  onOpenCheckout: (plan: CheckoutPlan) => void;
  onBoostPost: (post: PostItem) => void;
  onSubmitOrder: (order: Omit<OrderItem, 'orderId' | 'createdAt' | 'updatedAt' | 'status'>) => Promise<void>;
  dataSaver: boolean;
}

function formatCompact(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return String(n);
}

const EMOJI_REACTIONS = ['🌸', '🔥', '😊', '😂', '😍', '😲'];

const PostMediaPlayer: React.FC<{
  post: PostItem;
  isActive: boolean;
  isPaused: boolean;
  muted: boolean;
  dataSaver: boolean;
  autoScrollEnabled: boolean;
  onVideoEnded: () => void;
}> = ({ post, isActive, isPaused, muted, dataSaver, autoScrollEnabled, onVideoEnded }) => {
  const [resolvedUrl, setResolvedUrl] = useState(post.mediaUrl);
  const [videoFailed, setVideoFailed] = useState(false);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setVideoFailed(false);
    let revokeUrl: string | null = null;
    let active = true;
    if (post.localCacheId) {
      loadMediaBlobUrl(post.localCacheId).then((blobUrl) => {
        if (!active) {
          if (blobUrl) URL.revokeObjectURL(blobUrl);
          return;
        }
        if (blobUrl) {
          revokeUrl = blobUrl;
          setResolvedUrl(blobUrl);
        } else {
          setResolvedUrl(post.mediaUrl);
        }
      });
    } else {
      setResolvedUrl(post.mediaUrl);
    }
    return () => {
      active = false;
      if (revokeUrl) URL.revokeObjectURL(revokeUrl);
    };
  }, [post.localCacheId, post.mediaUrl]);

  useEffect(() => {
    const vid = videoRef.current;
    if (vid && !videoFailed) {
      if (isActive && !isPaused && !dataSaver) {
        vid.play().catch(() => {});
      } else {
        vid.pause();
      }
    }
    const aud = audioRef.current;
    if (aud && post.soundPreviewUrl) {
      if (isActive && !isPaused && !muted) {
        const start = post.soundTrimStart || 0;
        if (aud.currentTime < start) aud.currentTime = start;
        aud.play().catch(() => {});
      } else {
        aud.pause();
      }
    }
  }, [isActive, isPaused, muted, dataSaver, videoFailed, post.soundPreviewUrl, post.soundTrimStart]);

  const handleAudioTimeUpdate = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    const aud = e.currentTarget;
    const start = post.soundTrimStart || 0;
    const end = post.soundTrimEnd || 0;
    if (end > start && aud.currentTime >= end) {
      aud.currentTime = start;
    }
  };

  if (post.mediaType === 'video' && !videoFailed) {
    return (
      <>
        <video
          ref={videoRef}
          src={resolvedUrl}
          poster={post.coverUrl}
          loop={!autoScrollEnabled}
          playsInline
          muted={muted}
          onEnded={() => {
            if (autoScrollEnabled && isActive) {
              onVideoEnded();
            }
          }}
          onError={() => setVideoFailed(true)}
          className="w-full h-full object-cover"
        />
        {post.soundPreviewUrl && (
          <audio
            ref={audioRef}
            src={post.soundPreviewUrl}
            loop
            muted={muted}
            onTimeUpdate={handleAudioTimeUpdate}
          />
        )}
      </>
    );
  }

  return (
    <>
      <img
        src={videoFailed && post.coverUrl ? post.coverUrl : resolvedUrl}
        alt={post.caption}
        className="w-full h-full object-cover"
        referrerPolicy="no-referrer"
      />
      {post.soundPreviewUrl && (
        <audio
          ref={audioRef}
          src={post.soundPreviewUrl}
          loop
          muted={muted}
          onTimeUpdate={handleAudioTimeUpdate}
        />
      )}
    </>
  );
};

export const ForYouFeed: React.FC<ForYouFeedProps> = ({
  posts,
  currentUser,
  followedIds,
  likedPostIds,
  savedOfflineIds,
  selectedCategory,
  onSelectCategory,
  focusPostId,
  onToggleLike,
  onToggleFollow,
  onToggleSaveOffline,
  onSharePost,
  onOpenSearch,
  onGoToLive,
  onGoToMarket,
  onGoToNetwork,
  onOpenCreateStudio,
  onLoadMoreVideos,
  loadingMoreVideos = false,
  onOpenCheckout,
  onBoostPost,
  onSubmitOrder,
  dataSaver,
}) => {
  const [feedMode, setFeedMode] = useState<'stem' | 'following' | 'foryou'>('foryou');
  const [autoScrollEnabled, setAutoScrollEnabled] = useState(false);
  const [translationsById, setTranslationsById] = useState<
    Record<string, { text: string; provider: string; visible: boolean; loading?: boolean }>
  >({});
  const [translateLang, setTranslateLang] = useState<'es' | 'fr' | 'pt' | 'ar' | 'en'>('es');
  const [dismissedIdeas, setDismissedIdeas] = useState<Set<string>>(() => new Set());
  const [showFeedMenu, setShowFeedMenu] = useState(false);
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [muted, setMuted] = useState(true);
  const [pausedPostId, setPausedPostId] = useState<string | null>(null);
  const [playFlashPostId, setPlayFlashPostId] = useState<string | null>(null);
  const [heartBursts, setHeartBursts] = useState<Array<{ id: number; postId: string; x: number; y: number }>>([]);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const lastScrolledFocusRef = useRef<string | null>(null);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastTapRef = useRef<{ postId: string; time: number } | null>(null);
  const lastFetchAtRef = useRef<number>(0);

  const [commentPost, setCommentPost] = useState<PostItem | null>(null);
  const [comments, setComments] = useState<PostComment[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [sendingComment, setSendingComment] = useState(false);

  const [orderPost, setOrderPost] = useState<PostItem | null>(null);
  const [orderType, setOrderType] = useState<'delivery' | 'collection' | 'employment'>('delivery');
  const [buyerName, setBuyerName] = useState(currentUser.displayName);
  const [buyerPhone, setBuyerPhone] = useState('');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [orderNote, setOrderNote] = useState('');
  const [orderSubmitting, setOrderSubmitting] = useState(false);

  const filteredPosts = posts.filter((p) => {
    if (feedMode === 'following' && !followedIds.has(p.authorId) && p.authorId !== currentUser.uid) {
      return false;
    }
    if (
      feedMode === 'stem' &&
      !(
        p.category === 'Life Hacks' ||
        p.category === 'Business' ||
        p.category === 'Gaming' ||
        /stem|tech|ai|science|tutorial|studio/i.test(p.caption)
      )
    ) {
      return false;
    }
    if (selectedCategory !== 'All' && p.category !== selectedCategory) {
      return false;
    }
    return true;
  });

  useEffect(() => {
    if (!onLoadMoreVideos || loadingMoreVideos) return;
    if (filteredPosts.length > 0 && activeIndex >= filteredPosts.length - 3) {
      const now = Date.now();
      if (now - lastFetchAtRef.current > 2500) {
        lastFetchAtRef.current = now;
        void onLoadMoreVideos();
      }
    }
  }, [activeIndex, filteredPosts.length, onLoadMoreVideos, loadingMoreVideos]);

  useEffect(() => {
    if (!focusPostId) {
      lastScrolledFocusRef.current = null;
      return;
    }
    if (lastScrolledFocusRef.current === focusPostId) return;
    const idx = filteredPosts.findIndex((p) => p.postId === focusPostId);
    if (idx >= 0) {
      lastScrolledFocusRef.current = focusPostId;
      setActiveIndex(idx);
      setPausedPostId(null);
      const container = scrollContainerRef.current;
      if (container) {
        container.scrollTo({ top: idx * container.clientHeight, behavior: 'smooth' });
      }
    }
  }, [focusPostId, filteredPosts]);

  // Reset pause state when moving to another slide
  useEffect(() => {
    setPausedPostId(null);
  }, [activeIndex, feedMode, selectedCategory]);

  // Clear pending tap timer on unmount
  useEffect(() => {
    return () => {
      if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    };
  }, []);

  const handleMediaSurfaceTap = (e: React.MouseEvent<HTMLDivElement>, post: PostItem, isLiked: boolean) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX ? e.clientX - rect.left : rect.width / 2;
    const y = e.clientY ? e.clientY - rect.top : rect.height / 2;
    const now = Date.now();
    const prevTap = lastTapRef.current;

    if (prevTap && prevTap.postId === post.postId && now - prevTap.time < 260) {
      // Double tap -> Like + Heart burst
      if (tapTimerRef.current) {
        clearTimeout(tapTimerRef.current);
        tapTimerRef.current = null;
      }
      lastTapRef.current = null;

      const burstId = now + Math.random();
      setHeartBursts((prev) => [...prev.slice(-6), { id: burstId, postId: post.postId, x, y }]);
      setTimeout(() => {
        setHeartBursts((prev) => prev.filter((b) => b.id !== burstId));
      }, 900);

      if (!isLiked) {
        void onToggleLike(post);
      }
      return;
    }

    lastTapRef.current = { postId: post.postId, time: now };
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(() => {
      tapTimerRef.current = null;
      lastTapRef.current = null;
      setPausedPostId((prev) => {
        const nextPaused = prev === post.postId ? null : post.postId;
        if (!nextPaused) {
          setPlayFlashPostId(post.postId);
          setTimeout(() => {
            setPlayFlashPostId((cur) => (cur === post.postId ? null : cur));
          }, 700);
        }
        return nextPaused;
      });
    }, 260);
  };

  useEffect(() => {
    if (!commentPost || commentPost.isShowcase || commentPost.isOnlineStream || commentPost.isLocalTester || !auth.currentUser) {
      setComments(
        commentPost
          ? [
              {
                commentId: 'c-demo-1',
                postId: commentPost.postId,
                authorId: 'user_1',
                authorHandle: 'qudaquarius111',
                text: 'Clean edit and full-track sound sync on this Nexify drop!',
                likesCount: 129,
              },
              {
                commentId: 'c-demo-2',
                postId: commentPost.postId,
                authorId: 'user_2',
                authorHandle: 'mjoseph1',
                text: 'Genuinely loving the CapCut transitions and instant delivery option.',
                likesCount: 44,
              },
            ]
          : []
      );
      return;
    }

    const path = `posts/${commentPost.postId}/comments`;
    const q = query(
      collection(db, path),
      where('createdAt', '>', Timestamp.fromMillis(0)),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        setComments(snap.docs.map((d) => d.data() as PostComment));
      },
      (err) => {
        if (isFirestoreNetworkError(err)) {
          console.warn('Firestore offline on comments listener.');
          return;
        }
        handleFirestoreError(err, OperationType.LIST, path);
      }
    );
    return unsub;
  }, [commentPost]);

  const handleSendComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentPost || !commentInput.trim()) return;
    const text = commentInput.trim().slice(0, 280);
    setCommentInput('');

    if (commentPost.isShowcase || commentPost.isOnlineStream || commentPost.isLocalTester || !auth.currentUser) {
      setComments((prev) => [
        {
          commentId: `local_${Date.now()}`,
          postId: commentPost.postId,
          authorId: currentUser.uid,
          authorHandle: currentUser.handle,
          authorAvatar: currentUser.avatarUrl,
          text,
          likesCount: 0,
        },
        ...prev,
      ]);
      return;
    }

    setSendingComment(true);
    try {
      const commentId = `c_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const batch = writeBatch(db);
      const commentRef = doc(db, 'posts', commentPost.postId, 'comments', commentId);
      batch.set(commentRef, {
        commentId,
        postId: commentPost.postId,
        authorId: currentUser.uid,
        authorHandle: currentUser.handle,
        authorAvatar: currentUser.avatarUrl || '',
        text,
        likesCount: 0,
        createdAt: serverTimestamp(),
      });
      batch.update(doc(db, 'posts', commentPost.postId), {
        commentsCount: increment(1),
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
    } catch (err) {
      if (isFirestoreNetworkError(err)) {
        setComments((prev) => [
          {
            commentId: `local_${Date.now()}`,
            postId: commentPost.postId,
            authorId: currentUser.uid,
            authorHandle: currentUser.handle,
            authorAvatar: currentUser.avatarUrl,
            text,
            likesCount: 0,
          },
          ...prev,
        ]);
        return;
      }
      handleFirestoreError(err, OperationType.WRITE, `posts/${commentPost.postId}/comments`);
    } finally {
      setSendingComment(false);
    }
  };

  const openOrderModal = (post: PostItem, mode: 'delivery' | 'collection' | 'employment') => {
    setOrderPost(post);
    setOrderType(mode);
    setBuyerName(currentUser.displayName);
  };

  const handleOrderSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!orderPost || !buyerName.trim() || !buyerPhone.trim()) return;
    setOrderSubmitting(true);
    try {
      await onSubmitOrder({
        postId: orderPost.postId,
        sellerId: orderPost.authorId,
        buyerId: currentUser.uid,
        buyerName: buyerName.trim(),
        buyerPhone: buyerPhone.trim(),
        requestType: orderType,
        deliveryAddress: deliveryAddress.trim(),
        note: orderNote.trim(),
        amountUsd: orderPost.adPrice || 0,
      });
      setOrderPost(null);
      setOrderNote('');
    } finally {
      setOrderSubmitting(false);
    }
  };

  const activePost = filteredPosts[activeIndex] || filteredPosts[0];

  return (
    <div className="relative w-full h-full flex flex-col bg-[#0b0611] text-white">
      {/* Top Bar matching Reference Screenshot: LIVE badge + STEM | Following | For You + Search/Category */}
      <div className="sticky top-0 z-20 px-3 sm:px-4 pt-3 pb-2 bg-gradient-to-b from-black/75 via-black/30 to-transparent">
        <div className="flex items-center justify-between gap-2 max-w-6xl mx-auto">
          {/* Top-Left LIVE Badge + Category Picker */}
          <div className="relative flex items-center gap-1.5">
            <button
              type="button"
              onClick={onGoToLive}
              className="px-2.5 py-1.5 rounded-xl bg-white/15 nx-glass border border-white/25 text-[11px] font-bold text-white flex items-center gap-1 hover:bg-rose-600/80 transition"
              aria-label="LIVE Streams"
            >
              <Radio className="w-3.5 h-3.5 text-rose-400" />
              <span className="hidden sm:inline">LIVE</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setShowFeedMenu((v) => !v);
                setShowMoreMenu(false);
              }}
              className="px-2.5 py-1.5 rounded-xl bg-white/10 nx-glass border border-white/20 text-[11px] font-semibold text-white/90 flex items-center gap-1"
            >
              <span className="max-w-[78px] truncate">
                {selectedCategory !== 'All' ? selectedCategory : 'Topics'}
              </span>
              <ChevronDown className="w-3 h-3 text-white/75" />
            </button>

            {showFeedMenu && (
              <div className="absolute left-0 top-11 w-56 max-h-[70vh] overflow-y-auto rounded-2xl bg-[#18121f]/95 nx-glass border border-white/20 p-2 shadow-2xl space-y-1 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setFeedMode('foryou');
                    onSelectCategory('All');
                    setActiveIndex(0);
                    setShowFeedMenu(false);
                  }}
                  className={`w-full text-left px-3 py-2 rounded-xl text-xs font-semibold ${
                    feedMode === 'foryou' && selectedCategory === 'All'
                      ? 'bg-[#e6248e] text-white'
                      : 'text-white/85 hover:bg-white/10'
                  }`}
                >
                  All Topics (For You)
                </button>
                <div className="border-t border-white/10 my-1 pt-1 px-2 text-[10px] uppercase tracking-wider text-white/45 font-bold">
                  12 Nexify Categories
                </div>
                {NEXIFY_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    onClick={() => {
                      setFeedMode('foryou');
                      onSelectCategory(cat);
                      setActiveIndex(0);
                      setShowFeedMenu(false);
                    }}
                    className={`w-full text-left px-3 py-1.5 rounded-xl text-xs font-medium ${
                      selectedCategory === cat ? 'bg-[#e6248e] text-white font-semibold' : 'text-white/80 hover:bg-white/10'
                    }`}
                  >
                    {cat}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Center Tabs: STEM | Following | For You */}
          <div className="flex items-center gap-3 text-xs sm:text-sm font-bold">
            {(
              [
                { id: 'stem', label: 'STEM' },
                { id: 'following', label: 'Following' },
                { id: 'foryou', label: 'For You' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setFeedMode(tab.id);
                  onSelectCategory('All');
                  setActiveIndex(0);
                }}
                className={`pb-1 transition relative ${
                  feedMode === tab.id ? 'text-white' : 'text-white/60 hover:text-white/90'
                }`}
              >
                {tab.label}
                {feedMode === tab.id && (
                  <span className="absolute left-1/2 -translate-x-1/2 -bottom-0.5 w-6 h-[2.5px] rounded-full bg-white" />
                )}
              </button>
            ))}
          </div>

          {/* Right Frosted Action Capsule (Search + Volume + Explore Menu) */}
          <div className="relative flex items-center gap-1 rounded-2xl bg-white/15 nx-glass border border-white/25 px-1.5 py-1 shadow-lg">
            <button
              type="button"
              onClick={onOpenSearch}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white hover:bg-white/15 transition"
              aria-label="Universal Search"
            >
              <Search className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setMuted((m) => !m)}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white hover:bg-white/15 transition"
              aria-label={muted ? 'Unmute sound' : 'Mute sound'}
            >
              {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-pink-400" />}
            </button>
            <button
              type="button"
              onClick={() => {
                setShowMoreMenu((v) => !v);
                setShowFeedMenu(false);
              }}
              className="w-8 h-8 rounded-xl flex items-center justify-center text-white hover:bg-white/15 transition"
              aria-label="More options"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {showMoreMenu && (
              <div className="absolute right-0 top-12 w-48 rounded-2xl bg-[#18121f]/95 nx-glass border border-white/20 p-1.5 shadow-2xl space-y-1 z-30">
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onGoToNetwork();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-white/85 hover:bg-white/10 flex items-center gap-2"
                >
                  <UserPlus className="w-3.5 h-3.5 text-pink-400" />
                  Network & Insights
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onGoToMarket();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-white/85 hover:bg-white/10 flex items-center gap-2"
                >
                  <ShoppingBag className="w-3.5 h-3.5 text-amber-400" />
                  Market & Funding
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowMoreMenu(false);
                    onGoToLive();
                  }}
                  className="w-full text-left px-3 py-2 rounded-xl text-xs font-semibold text-white/85 hover:bg-white/10 flex items-center gap-2"
                >
                  <Radio className="w-3.5 h-3.5 text-rose-400" />
                  Go Live Studio
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Main Responsive Layout */}
      <div className="flex-1 max-w-6xl w-full mx-auto px-2 sm:px-4 pb-24 lg:grid lg:grid-cols-[minmax(360px,440px)_1fr] lg:gap-6 items-start">
        {/* Vertical Snap Feed matching Screenshot 1 */}
        <div
          ref={scrollContainerRef}
          className="h-[calc(100vh-145px)] lg:h-[calc(100vh-120px)] overflow-y-auto snap-y snap-mandatory no-scrollbar rounded-[32px]"
          onScroll={(e) => {
            const el = e.currentTarget;
            const idx = Math.round(el.scrollTop / Math.max(1, el.clientHeight));
            if (idx !== activeIndex && idx >= 0 && idx < filteredPosts.length) {
              setActiveIndex(idx);
            }
          }}
        >
          {filteredPosts.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-center p-8 bg-white/5 border border-white/10 rounded-[32px] space-y-3">
              <Play className="w-10 h-10 text-pink-400" />
              <h3 className="text-lg font-bold font-display">No posts in this filter yet</h3>
              <p className="text-xs text-white/65 max-w-xs">
                Switch back to All Feed or create your first post in {selectedCategory}.
              </p>
              <button
                type="button"
                onClick={() => {
                  setFeedMode('foryou');
                  onSelectCategory('All');
                }}
                className="px-4 py-2 rounded-full bg-[#e6248e] text-xs font-semibold"
              >
                Reset Filters
              </button>
            </div>
          ) : (
            filteredPosts.map((post, idx) => {
              const isLiked = likedPostIds.has(post.postId);
              const isFollowing = followedIds.has(post.authorId);
              const isSaved = savedOfflineIds.has(post.postId);
              const isOwn = post.authorId === currentUser.uid;
              const isPaused = pausedPostId === post.postId;
              const displayLikesCount =
                post.likesCount + ((post.isShowcase || post.isOnlineStream) && isLiked ? 1 : 0);
              const postHeartBursts = heartBursts.filter((b) => b.postId === post.postId);

              return (
                <div
                  key={post.postId}
                  className="relative w-full h-[calc(100vh-145px)] lg:h-[calc(100vh-120px)] snap-start rounded-[32px] overflow-hidden bg-[#120b18] border border-white/15 mb-4 select-none"
                >
                  <PostMediaPlayer
                    post={post}
                    isActive={idx === activeIndex}
                    isPaused={isPaused}
                    muted={muted}
                    dataSaver={dataSaver}
                    autoScrollEnabled={autoScrollEnabled}
                    onVideoEnded={() => {
                      const container = scrollContainerRef.current;
                      const nextIdx = idx + 1;
                      if (container && nextIdx < filteredPosts.length) {
                        setActiveIndex(nextIdx);
                        container.scrollTo({ top: nextIdx * container.clientHeight, behavior: 'smooth' });
                      }
                    }}
                  />

                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/10 to-black/35 pointer-events-none" />

                  {/* Interactive Tap Layer: Single-tap pauses/plays, Double-tap likes */}
                  <div
                    role="button"
                    tabIndex={0}
                    aria-label={isPaused ? 'Tap to play' : 'Tap to pause or double tap to like'}
                    onClick={(e) => handleMediaSurfaceTap(e, post, isLiked)}
                    onKeyDown={(e) => {
                      if (e.key === ' ' || e.key === 'Enter') {
                        e.preventDefault();
                        setPausedPostId((prev) => (prev === post.postId ? null : post.postId));
                      }
                    }}
                    className="absolute inset-0 z-[5] cursor-pointer"
                  />

                  {/* Center Pause / Play State Overlay */}
                  {isPaused && (
                    <div className="absolute inset-0 z-[6] pointer-events-none flex flex-col items-center justify-center gap-2.5 bg-black/25">
                      <div className="w-18 h-18 rounded-full bg-black/60 nx-glass border border-white/30 flex items-center justify-center shadow-2xl">
                        <Play className="w-8 h-8 text-white fill-white ml-1" />
                      </div>
                      <span className="px-3 py-1 rounded-full bg-black/60 nx-glass border border-white/20 text-[11px] font-semibold text-white/90">
                        Paused · Tap to play
                      </span>
                    </div>
                  )}

                  {!isPaused && playFlashPostId === post.postId && (
                    <div className="absolute inset-0 z-[6] pointer-events-none flex items-center justify-center">
                      <div className="w-16 h-16 rounded-full bg-black/55 nx-glass border border-white/25 flex items-center justify-center animate-nx-tap-cue">
                        <Pause className="w-7 h-7 text-white fill-white opacity-90" />
                      </div>
                    </div>
                  )}

                  {/* Double-Tap Heart Bursts */}
                  {postHeartBursts.map((burst) => (
                    <div
                      key={burst.id}
                      style={{ left: burst.x, top: burst.y }}
                      className="absolute z-[7] pointer-events-none animate-nx-heart-burst"
                    >
                      <Heart className="w-20 h-20 text-rose-500 fill-rose-500 drop-shadow-[0_8px_24px_rgba(244,63,94,0.65)]" />
                    </div>
                  ))}

                  {/* Right Vertical Rail: Auto-scroll toggle + Creator + Like + Comment + Bookmark + Share + Spinning Vinyl */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute right-3 bottom-20 flex flex-col items-center gap-2 z-10"
                  >
                    <button
                      type="button"
                      onClick={() => setAutoScrollEnabled((v) => !v)}
                      className={`px-2.5 py-1 rounded-xl border text-[10px] font-semibold flex flex-col items-center gap-0.5 backdrop-blur-md transition ${
                        autoScrollEnabled
                          ? 'bg-emerald-500/80 border-emerald-300 text-white'
                          : 'bg-black/45 border-white/25 text-white/85'
                      }`}
                    >
                      <span>Auto</span>
                      <span>{autoScrollEnabled ? 'ON' : 'OFF'}</span>
                    </button>

                    <div className="rounded-2xl bg-white/15 nx-glass border border-white/25 p-1.5 flex flex-col items-center gap-2 shadow-xl">
                      <button
                        type="button"
                        onClick={() => onToggleLike(post)}
                        className="w-11 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center gap-0.5 transition"
                        aria-label="Like post"
                      >
                        <Heart
                          className={`w-5 h-5 transition ${
                            isLiked ? 'text-rose-500 fill-rose-500 scale-110' : 'text-rose-400 fill-rose-400/30'
                          }`}
                        />
                        <span className="text-[10px] font-mono-num font-semibold text-white">
                          {formatCompact(displayLikesCount)}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setCommentPost(post)}
                        className="w-11 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center gap-0.5 transition"
                        aria-label="Open comments"
                      >
                        <MessageCircle className="w-5 h-5 text-white" />
                        <span className="text-[10px] font-mono-num font-semibold text-white">
                          {formatCompact(post.commentsCount)}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onToggleSaveOffline(post)}
                        className="w-11 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center gap-0.5 transition"
                        aria-label="Save offline / Bookmark"
                      >
                        <Bookmark className={`w-5 h-5 ${isSaved ? 'text-amber-400 fill-amber-400' : 'text-white'}`} />
                        <span className="text-[10px] font-mono-num font-semibold text-white">
                          {formatCompact(post.sharesCount + 120)}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => onSharePost(post)}
                        className="w-11 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 flex flex-col items-center gap-0.5 transition"
                        aria-label="Share post"
                      >
                        <Send className="w-4 h-4 text-white" />
                        <span className="text-[10px] font-mono-num font-semibold text-white">
                          {formatCompact(post.sharesCount)}
                        </span>
                      </button>

                      <div className="w-9 h-9 rounded-full bg-gradient-to-tr from-zinc-900 via-zinc-700 to-zinc-900 border border-white/30 flex items-center justify-center">
                        <Disc3 className="w-5 h-5 text-pink-300 animate-spin" style={{ animationDuration: '5s' }} />
                      </div>
                    </div>
                  </div>

                  {/* Bottom Creator Info + Caption + See translation + Creation ideas to try */}
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="absolute left-4 right-20 bottom-5 z-10 space-y-2"
                  >
                    {idx % 3 === 1 && !dismissedIdeas.has(post.postId) && (
                      <div className="rounded-2xl bg-black/75 nx-glass border border-white/20 p-3 space-y-2 max-w-xs">
                        <div className="flex items-center justify-between gap-2 text-[11px] font-bold text-pink-300">
                          <span className="flex items-center gap-1">
                            <Sparkles className="w-3.5 h-3.5" />
                            Creation ideas to try
                          </span>
                          <span className="text-white/50 text-[10px]">Trending prompt</span>
                        </div>
                        <p className="text-xs text-white/85">
                          Remix this look in CapCut Timeline or film a quick duet clip with Auto Sound.
                        </p>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setDismissedIdeas((prev) => {
                                const next = new Set(prev);
                                next.add(post.postId);
                                return next;
                              })
                            }
                            className="flex-1 py-1.5 rounded-xl bg-white/10 text-[11px] font-semibold"
                          >
                            Not interested
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenCreateStudio?.()}
                            className="flex-1 py-1.5 rounded-xl bg-[#fe2c55] text-white text-[11px] font-bold"
                          >
                            See more
                          </button>
                        </div>
                      </div>
                    )}

                    <div className="flex items-center gap-2.5">
                      <div className="relative shrink-0">
                        <img
                          src={post.authorAvatar || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                          alt={post.authorName}
                          className="w-10 h-10 rounded-xl object-cover border border-white/30"
                          referrerPolicy="no-referrer"
                        />
                        <span className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-sky-500 border border-black flex items-center justify-center">
                          <Check className="w-2.5 h-2.5 text-white stroke-[3]" />
                        </span>
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-white truncate">{post.authorHandle}</span>
                          {!isOwn && (
                            <button
                              type="button"
                              onClick={() => onToggleFollow(post.authorId, post.authorHandle)}
                              className={`px-3 py-1 rounded-full text-[11px] font-semibold backdrop-blur-md border transition ${
                                isFollowing
                                  ? 'bg-white/25 border-white/30 text-white'
                                  : 'bg-white/20 border-white/30 text-white hover:bg-[#e6248e]'
                              }`}
                            >
                              {isFollowing ? 'Following' : '+ Follow'}
                            </button>
                          )}
                        </div>
                        <div className="text-[11px] text-white/75">
                          {post.category} · {formatCompact(post.viewsCount)} views
                        </div>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <p className="text-xs sm:text-sm text-white/95 line-clamp-2 leading-snug">
                        {post.caption}
                      </p>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button
                          type="button"
                          onClick={async () => {
                            const existing = translationsById[post.postId];
                            if (existing && !existing.loading && existing.text) {
                              setTranslationsById((prev) => ({
                                ...prev,
                                [post.postId]: { ...existing, visible: !existing.visible },
                              }));
                              return;
                            }
                            setTranslationsById((prev) => ({
                              ...prev,
                              [post.postId]: { text: '', provider: '', visible: true, loading: true },
                            }));
                            try {
                              const res = await fetch('/api/translate', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                body: JSON.stringify({
                                  text: post.caption,
                                  targetLang: translateLang,
                                }),
                              });
                              const data = await res.json();
                              setTranslationsById((prev) => ({
                                ...prev,
                                [post.postId]: {
                                  text: data.translatedText || post.caption,
                                  provider: data.provider || 'Cloud Translation',
                                  visible: true,
                                  loading: false,
                                },
                              }));
                            } catch {
                              setTranslationsById((prev) => ({
                                ...prev,
                                [post.postId]: {
                                  text: post.caption,
                                  provider: 'Translation unavailable',
                                  visible: true,
                                  loading: false,
                                },
                              }));
                            }
                          }}
                          className="text-[11px] text-white/70 hover:text-white font-semibold inline-flex items-center gap-1"
                        >
                          <Languages className="w-3 h-3" />
                          {translationsById[post.postId]?.loading
                            ? 'Translating...'
                            : translationsById[post.postId]?.visible
                            ? 'Hide translation'
                            : `See translation (${translateLang.toUpperCase()})`}
                        </button>
                        <select
                          aria-label="Translation language"
                          value={translateLang}
                          onChange={(e) => {
                            const nextLang = e.target.value as 'es' | 'fr' | 'pt' | 'ar' | 'en';
                            setTranslateLang(nextLang);
                            setTranslationsById({});
                          }}
                          className="bg-black/40 border border-white/15 rounded px-1.5 py-0.5 text-[10px] text-white/80 focus:outline-none"
                        >
                          <option value="es">ES</option>
                          <option value="fr">FR</option>
                          <option value="pt">PT</option>
                          <option value="ar">AR</option>
                          <option value="en">EN</option>
                        </select>
                      </div>
                      {translationsById[post.postId]?.visible && (
                        <div className="text-[11px] text-cyan-200 bg-black/55 rounded-lg px-2.5 py-1.5 space-y-0.5">
                          <p>
                            {translationsById[post.postId]?.loading
                              ? 'Translating with Google Cloud...'
                              : translationsById[post.postId]?.text}
                          </p>
                          {translationsById[post.postId]?.provider && !translationsById[post.postId]?.loading && (
                            <span className="inline-block text-[9px] text-white/55">
                              {translationsById[post.postId]?.provider}
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {post.soundTitle && (
                      <div className="flex items-center gap-2 text-xs text-pink-200">
                        <Music2 className="w-3.5 h-3.5 shrink-0" />
                        <span className="truncate">
                          {post.soundTitle} {post.soundArtist ? `— ${post.soundArtist}` : ''}
                        </span>
                      </div>
                    )}

                    {/* Native Business / Product / Employment Ad Card inside feed */}
                    {post.isAd && (
                      <div className="rounded-2xl bg-black/65 nx-glass border border-white/20 p-3 space-y-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-pink-300 capitalize">
                            {post.adType} Ad {post.adLocation ? `· ${post.adLocation}` : ''}
                          </span>
                          {typeof post.adPrice === 'number' && post.adPrice > 0 && (
                            <span className="font-bold font-mono-num text-white">
                              ${post.adPrice.toFixed(2)}
                            </span>
                          )}
                        </div>
                        {(post.adStreetAddress || post.adPhone) && (
                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-white/75">
                            {post.adStreetAddress && (
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-pink-400" />
                                {post.adStreetAddress}
                              </span>
                            )}
                            {post.adPhone && (
                              <span className="flex items-center gap-1 font-mono-num">
                                <Phone className="w-3 h-3 text-emerald-400" />
                                {post.adPhone}
                              </span>
                            )}
                          </div>
                        )}

                        <div className="flex flex-wrap gap-2 pt-0.5">
                          {(post.fulfillmentMode === 'delivery' || post.fulfillmentMode === 'both') && (
                            <button
                              type="button"
                              onClick={() => openOrderModal(post, 'delivery')}
                              className="px-3 py-1.5 rounded-xl bg-white text-black text-xs font-bold flex items-center gap-1.5 hover:bg-white/90"
                            >
                              <Truck className="w-3.5 h-3.5" />
                              Request Delivery
                            </button>
                          )}
                          {(post.fulfillmentMode === 'collection' || post.fulfillmentMode === 'both') &&
                            post.adType !== 'employment' && (
                              <button
                                type="button"
                                onClick={() => openOrderModal(post, 'collection')}
                                className="px-3 py-1.5 rounded-xl bg-white/15 text-white text-xs font-semibold flex items-center gap-1.5 hover:bg-white/25"
                              >
                                <ShoppingBag className="w-3.5 h-3.5" />
                                Collection
                              </button>
                            )}
                          {post.adType === 'employment' && (
                            <button
                              type="button"
                              onClick={() => openOrderModal(post, 'employment')}
                              className="px-3 py-1.5 rounded-xl bg-gradient-to-r from-pink-600 to-violet-600 text-white text-xs font-semibold flex items-center gap-1.5"
                            >
                              <Briefcase className="w-3.5 h-3.5" />
                              Apply / Engage
                            </button>
                          )}
                        </div>
                      </div>
                    )}

                    {/* Gift / Boost + Slide Pagination Dots matching Screenshot 3 */}
                    <div className="flex items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() =>
                            onOpenCheckout({
                              planId: 'creator_gift_1',
                              title: `Send Gift to ${post.authorHandle}`,
                              description: 'Direct creator gift settled via Nexify payment rails.',
                              amountUsd: 1.0,
                              txType: 'gift',
                              recipientId: post.authorId,
                            })
                          }
                          className="px-3 py-1 rounded-full bg-white/15 nx-glass border border-white/20 text-[11px] font-semibold text-white hover:bg-white/25 transition"
                        >
                          Send Gift $1.00
                        </button>
                        {isOwn && (
                          <button
                            type="button"
                            onClick={() => onBoostPost(post)}
                            className="px-3 py-1 rounded-full bg-[#e6248e] text-[11px] font-semibold text-white flex items-center gap-1"
                          >
                            <Rocket className="w-3 h-3" />
                            Boost
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1 pr-2">
                        <span className="w-1.5 h-1.5 rounded-full bg-white/40" />
                        <span className="w-4 h-1.5 rounded-full bg-white" />
                        <span className="w-1.5 h-1.5 rounded-full bg-white/40" />
                      </div>
                    </div>
                  </div>
                </div>
              );
            })
          )}
          {loadingMoreVideos && (
            <div className="py-4 flex items-center justify-center gap-2 text-xs text-white/70">
              <Loader2 className="w-4 h-4 animate-spin text-pink-400" />
              Loading live TikTok & Google videos...
            </div>
          )}
        </div>

        {/* Desktop Companion Panel */}
        {activePost && (
          <div className="hidden lg:flex flex-col rounded-[28px] bg-white/5 border border-white/10 p-6 space-y-5 h-[calc(100vh-160px)] overflow-y-auto">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-3">
                <img
                  src={activePost.authorAvatar || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                  alt={activePost.authorName}
                  className="w-12 h-12 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                />
                <div>
                  <h3 className="font-bold font-display text-base">{activePost.authorName}</h3>
                  <p className="text-xs text-white/65">
                    {activePost.authorHandle} · {activePost.category}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCommentPost(activePost)}
                className="px-4 py-2 rounded-full bg-white/10 hover:bg-white/15 text-xs font-semibold"
              >
                Open Comments
              </button>
            </div>

            <p className="text-sm text-white/85 leading-relaxed">{activePost.caption}</p>

            <div className="grid grid-cols-4 gap-3 text-center">
              <div className="rounded-2xl bg-black/30 border border-white/10 p-3">
                <div className="text-lg font-bold font-mono-num">{formatCompact(activePost.viewsCount)}</div>
                <div className="text-[11px] text-white/60">Views</div>
              </div>
              <div className="rounded-2xl bg-black/30 border border-white/10 p-3">
                <div className="text-lg font-bold font-mono-num">
                  {formatCompact(
                    activePost.likesCount +
                      ((activePost.isShowcase || activePost.isOnlineStream) && likedPostIds.has(activePost.postId)
                        ? 1
                        : 0)
                  )}
                </div>
                <div className="text-[11px] text-white/60">Likes</div>
              </div>
              <div className="rounded-2xl bg-black/30 border border-white/10 p-3">
                <div className="text-lg font-bold font-mono-num">{formatCompact(activePost.commentsCount)}</div>
                <div className="text-[11px] text-white/60">Comments</div>
              </div>
              <div className="rounded-2xl bg-black/30 border border-white/10 p-3">
                <div className="text-lg font-bold font-mono-num">{formatCompact(activePost.sharesCount)}</div>
                <div className="text-[11px] text-white/60">Shares</div>
              </div>
            </div>

            <div className="pt-2 border-t border-white/10 space-y-3">
              <h4 className="text-sm font-bold font-display">Up Next on Nexify</h4>
              <div className="grid grid-cols-2 gap-3">
                {filteredPosts.slice(0, 4).map((item, i) => (
                  <button
                    key={item.postId}
                    type="button"
                    onClick={() => {
                      setActiveIndex(i);
                      const container = scrollContainerRef.current;
                      if (container) {
                        container.scrollTo({ top: i * container.clientHeight, behavior: 'smooth' });
                      }
                    }}
                    className={`rounded-2xl overflow-hidden border text-left transition p-3 space-y-1 ${
                      i === activeIndex ? 'border-pink-500 bg-pink-500/10' : 'border-white/10 bg-white/5 hover:bg-white/10'
                    }`}
                  >
                    <div className="text-xs font-semibold truncate">{item.authorHandle}</div>
                    <div className="text-[11px] text-white/60 truncate">{item.category}</div>
                    <div className="text-xs text-white/80 line-clamp-1">{item.caption}</div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Comments Bottom Sheet matching Screenshot 3 middle phone */}
      {commentPost && (
        <div className="fixed inset-0 z-50 bg-black/65 nx-glass flex items-end justify-center">
          <div className="w-full max-w-lg rounded-t-[28px] bg-[#1c1a20]/95 border-t border-white/15 p-5 text-white max-h-[78vh] flex flex-col">
            <div className="w-10 h-1 rounded-full bg-white/30 mx-auto mb-3" />
            <div className="flex items-center justify-between mb-4">
              <h3 className="text-sm font-bold font-display">
                {commentPost.commentsCount +
                  (commentPost.isShowcase || commentPost.isOnlineStream
                    ? Math.max(0, comments.length - 2)
                    : 0)}{' '}
                Comments
              </h3>
              <button
                type="button"
                onClick={() => setCommentPost(null)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto space-y-4 pr-1">
              {comments.map((c) => (
                <div key={c.commentId} className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-full bg-gradient-to-br from-pink-500 to-violet-600 flex items-center justify-center text-xs font-bold shrink-0">
                    {c.authorHandle.replace('@', '').slice(0, 2).toUpperCase()}
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="text-xs font-semibold text-white/75">
                      {c.authorHandle} <span className="text-white/40 font-normal ml-1">now</span>
                    </div>
                    <p className="text-sm text-white/95 mt-0.5 break-words">{c.text}</p>
                    <div className="flex items-center gap-4 text-[11px] text-white/50 mt-1.5">
                      <span>Reply</span>
                      <span className="flex items-center gap-1">
                        <Heart className="w-3 h-3 text-rose-400 fill-rose-400" />
                        {c.likesCount} Likes
                      </span>
                    </div>
                  </div>
                </div>
              ))}
            </div>

            <div className="pt-3 border-t border-white/10 mt-3 space-y-2.5">
              <div className="flex items-center justify-between px-2">
                {EMOJI_REACTIONS.map((emoji) => (
                  <button
                    key={emoji}
                    type="button"
                    onClick={() => setCommentInput((prev) => `${prev}${emoji}`)}
                    className="text-xl hover:scale-125 transition"
                  >
                    {emoji}
                  </button>
                ))}
              </div>
              <form onSubmit={handleSendComment} className="flex items-center gap-2">
                <input
                  type="text"
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  placeholder="Add a reply..."
                  className="flex-1 rounded-full bg-white/10 border border-white/15 px-4 py-2.5 text-sm text-white placeholder:text-white/45 focus:outline-none focus:border-pink-500"
                />
                <button
                  type="submit"
                  disabled={sendingComment || !commentInput.trim()}
                  className="w-10 h-10 rounded-full bg-white text-black flex items-center justify-center disabled:opacity-50"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Delivery / Collection / Employment Sheet */}
      {orderPost && (
        <div className="fixed inset-0 z-50 bg-black/75 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleOrderSubmit}
            className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#140c1a] border border-white/15 p-6 text-white space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold font-display capitalize">
                {orderType === 'employment' ? 'Employment / Engagement Request' : `Product ${orderType} Request`}
              </h3>
              <button
                type="button"
                onClick={() => setOrderPost(null)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-white/5 border border-white/10 p-3 text-xs space-y-1">
              <div className="font-semibold text-pink-300">{orderPost.authorName} ({orderPost.authorHandle})</div>
              <div className="text-white/75">{orderPost.adLocation} · {orderPost.adStreetAddress}</div>
              {orderPost.adPrice ? (
                <div className="font-mono-num font-bold text-white">Price: ${orderPost.adPrice.toFixed(2)}</div>
              ) : null}
            </div>

            <input
              type="text"
              required
              value={buyerName}
              onChange={(e) => setBuyerName(e.target.value)}
              placeholder="Your Full Name"
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm focus:outline-none focus:border-pink-500"
            />
            <input
              type="tel"
              required
              value={buyerPhone}
              onChange={(e) => setBuyerPhone(e.target.value)}
              placeholder="Your Phone Number"
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm focus:outline-none focus:border-pink-500"
            />
            {orderType === 'delivery' && (
              <input
                type="text"
                required
                value={deliveryAddress}
                onChange={(e) => setDeliveryAddress(e.target.value)}
                placeholder="Street Address for Delivery"
                className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm focus:outline-none focus:border-pink-500"
              />
            )}
            <textarea
              rows={2}
              value={orderNote}
              onChange={(e) => setOrderNote(e.target.value)}
              placeholder={
                orderType === 'employment'
                  ? 'Short note about your skills & availability...'
                  : 'Quantity, size, or pickup time...'
              }
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm focus:outline-none focus:border-pink-500"
            />
            <button
              type="submit"
              disabled={orderSubmitting}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-pink-600 to-violet-600 text-white font-semibold text-sm disabled:opacity-60"
            >
              {orderSubmitting ? 'Sending Request...' : 'Submit Request'}
            </button>
          </form>
        </div>
      )}
    </div>
  );
};
