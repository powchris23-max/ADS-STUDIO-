import React, { useEffect, useRef, useState } from 'react';
import {
  Activity,
  ArrowLeft,
  Bookmark,
  Camera,
  Check,
  ChevronRight,
  Code2,
  Download,
  Edit3,
  Globe,
  Grid3X3,
  HardDrive,
  Heart,
  Image as ImageIcon,
  ImagePlus,
  Lock,
  LogOut,
  Menu,
  Music2,
  Pin,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Repeat2,
  Rocket,
  RotateCcw,
  Settings,
  Share2,
  ShoppingBag,
  Smile,
  Sparkles,
  TrendingUp,
  X,
} from 'lucide-react';
import { auth } from '../firebase';
import { uploadMediaToFirebaseStorage } from '../utils/firebaseStorage';
import { usePWAInstall } from '../hooks/usePWAInstall';
import type { DeviceContext, PostItem, UserPrivateInfo, UserProfile } from '../types/nexify';

interface ProfileViewProps {
  profile: UserProfile;
  privateInfo: UserPrivateInfo | null;
  deviceContext: DeviceContext;
  myPosts: PostItem[];
  savedPosts: PostItem[];
  likedPosts?: PostItem[];
  onUpdateProfile: (updates: Partial<UserProfile>) => Promise<void>;
  onOpenSettings: () => void;
  onShareProfile: () => void;
  onOpenCreate: (mode: 'camera' | 'gallery') => void;
  onOpenLive: () => void;
  onOpenMarket: () => void;
  onOpenInsights: () => void;
  onOpenDeveloperHandoff: () => void;
  onOpenGoogleDrive?: () => void;
  onOpenInstall?: () => void;
  onOpenPost?: (post: PostItem) => void;
  onSignOut: () => Promise<void>;
}

const AVATAR_PRESETS = [
  { id: 'av-neon', label: 'Neon Portrait', url: '/src/assets/images/creator_portrait_neon_1797410487116.jpg' },
  { id: 'av-urban', label: 'Urban Creator', url: '/src/assets/images/creator_dance_urban_1797410489017.jpg' },
  { id: 'av-gamer', label: 'Live Streamer', url: '/src/assets/images/creator_gamer_stream_1797410489314.jpg' },
  { id: 'av-nexify', label: 'Nexify Brand', url: '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png' },
];

const BACKGROUND_PRESETS = [
  {
    id: 'preset:crimson',
    label: 'Crimson Frosted',
    className: 'bg-gradient-to-b from-[#6d103c]/80 via-[#2d0920]/85 to-black/85',
  },
  {
    id: 'preset:neon-pink',
    label: 'Neon Pink',
    className: 'bg-gradient-to-br from-[#ec1868]/75 via-[#6e0f52]/80 to-[#110818]/90',
  },
  {
    id: 'preset:electric-violet',
    label: 'Electric Violet',
    className: 'bg-gradient-to-br from-violet-700/80 via-fuchsia-900/75 to-[#0b0714]/90',
  },
  {
    id: 'preset:emerald-pulse',
    label: 'Emerald Pulse',
    className: 'bg-gradient-to-br from-emerald-700/75 via-teal-900/80 to-[#081214]/90',
  },
  {
    id: 'preset:gold-studio',
    label: 'Gold Studio',
    className: 'bg-gradient-to-br from-amber-600/70 via-rose-900/80 to-[#130b08]/90',
  },
  {
    id: 'preset:obsidian',
    label: 'Midnight Glass',
    className: 'bg-gradient-to-b from-slate-800/80 via-[#15111e]/85 to-black/90',
  },
];

const STUDIO_IMAGE_BACKGROUNDS = [
  { id: 'bg-neon', label: 'Neon Stage', url: '/src/assets/images/creator_portrait_neon_1797410487116.jpg' },
  { id: 'bg-studio', label: 'DJ Live Lights', url: '/src/assets/images/creator_gamer_stream_1797410489314.jpg' },
  { id: 'bg-villa', label: 'Modern Skyline', url: '/src/assets/images/ad_realestate_villa_1797410487274.jpg' },
];

async function compressImageSource(
  source: HTMLImageElement | HTMLVideoElement,
  maxWidth: number,
  maxHeight: number,
  squareCrop = false
): Promise<string> {
  const srcW = source instanceof HTMLVideoElement ? source.videoWidth : source.naturalWidth;
  const srcH = source instanceof HTMLVideoElement ? source.videoHeight : source.naturalHeight;
  if (!srcW || !srcH) throw new Error('Invalid image dimensions');

  let sx = 0;
  let sy = 0;
  let sWidth = srcW;
  let sHeight = srcH;

  if (squareCrop) {
    const side = Math.min(srcW, srcH);
    sx = Math.floor((srcW - side) / 2);
    sy = Math.floor((srcH - side) / 2);
    sWidth = side;
    sHeight = side;
  }

  const scale = Math.min(1, maxWidth / sWidth, maxHeight / sHeight);
  const targetW = Math.max(1, Math.round(sWidth * scale));
  const targetH = Math.max(1, Math.round(sHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas unavailable');

  ctx.drawImage(source, sx, sy, sWidth, sHeight, 0, 0, targetW, targetH);

  let quality = 0.8;
  let dataUrl = canvas.toDataURL('image/jpeg', quality);
  while (dataUrl.length > 220000 && quality > 0.35) {
    quality -= 0.1;
    dataUrl = canvas.toDataURL('image/jpeg', quality);
  }
  return dataUrl;
}

function readFileAsCompressedDataUrl(file: File, target: 'avatar' | 'background'): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('Unsupported image format'));
      img.onload = async () => {
        try {
          const compressed = await compressImageSource(
            img,
            target === 'avatar' ? 320 : 960,
            target === 'avatar' ? 320 : 540,
            target === 'avatar'
          );
          resolve(compressed);
        } catch (err) {
          reject(err);
        }
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profile,
  privateInfo,
  deviceContext,
  myPosts,
  savedPosts,
  likedPosts = [],
  onUpdateProfile,
  onOpenSettings,
  onShareProfile,
  onOpenCreate,
  onOpenLive,
  onOpenMarket,
  onOpenInsights,
  onOpenDeveloperHandoff,
  onOpenGoogleDrive,
  onOpenInstall,
  onOpenPost,
  onSignOut,
}) => {
  const { isInstalled } = usePWAInstall();
  const [tab, setTab] = useState<'posts' | 'private' | 'effects' | 'stickers' | 'repost' | 'saved' | 'likes' | 'info'>('posts');
  const [showQrModal, setShowQrModal] = useState(false);
  const [qrCopied, setQrCopied] = useState(false);
  const [showDrawer, setShowDrawer] = useState(false);
  const [showPostSourceSheet, setShowPostSourceSheet] = useState(false);
  const [editing, setEditing] = useState(false);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [handle, setHandle] = useState(profile.handle);
  const [bio, setBio] = useState(profile.bio || '');
  const [accountType, setAccountType] = useState<'creator' | 'business'>(profile.accountType);

  // Profile Picture & Background Media Picker Modal
  const [mediaTarget, setMediaTarget] = useState<'avatar' | 'background' | null>(null);
  const [cameraMode, setCameraMode] = useState(false);
  const [facingMode, setFacingMode] = useState<'user' | 'environment'>('user');
  const [savingMedia, setSavingMedia] = useState(false);
  const [mediaError, setMediaError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const cameraVideoRef = useRef<HTMLVideoElement | null>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);

  useEffect(() => {
    setDisplayName(profile.displayName);
    setHandle(profile.handle);
    setBio(profile.bio || '');
    setAccountType(profile.accountType);
  }, [profile.displayName, profile.handle, profile.bio, profile.accountType]);

  const stopCameraStream = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((t) => t.stop());
      cameraStreamRef.current = null;
    }
    setCameraMode(false);
  };

  useEffect(() => {
    if (!mediaTarget) {
      stopCameraStream();
      setMediaError(null);
    }
    return () => {
      if (cameraStreamRef.current) {
        cameraStreamRef.current.getTracks().forEach((t) => t.stop());
        cameraStreamRef.current = null;
      }
    };
  }, [mediaTarget]);

  const startPickerCamera = async (nextFacing: 'user' | 'environment' = facingMode) => {
    setMediaError(null);
    stopCameraStream();
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: nextFacing },
        audio: false,
      });
      cameraStreamRef.current = stream;
      setCameraMode(true);
      setTimeout(() => {
        if (cameraVideoRef.current) {
          cameraVideoRef.current.srcObject = stream;
        }
      }, 40);
    } catch {
      setMediaError('Camera access denied or unavailable. Select a photo from your Gallery instead.');
      setCameraMode(false);
    }
  };

  const handleCaptureCameraPhoto = async () => {
    if (!cameraVideoRef.current || !mediaTarget) return;
    setSavingMedia(true);
    setMediaError(null);
    try {
      const compressed = await compressImageSource(
        cameraVideoRef.current,
        mediaTarget === 'avatar' ? 320 : 960,
        mediaTarget === 'avatar' ? 320 : 540,
        mediaTarget === 'avatar'
      );
      await onUpdateProfile(
        mediaTarget === 'avatar' ? { avatarUrl: compressed } : { backgroundUrl: compressed }
      );
      stopCameraStream();
      setMediaTarget(null);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Failed to capture photo.');
    } finally {
      setSavingMedia(false);
    }
  };

  const handleGalleryFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !mediaTarget) return;
    setSavingMedia(true);
    setMediaError(null);
    try {
      let nextUrl = '';
      if (auth.currentUser) {
        try {
          nextUrl = await uploadMediaToFirebaseStorage(
            auth.currentUser.uid,
            file,
            mediaTarget === 'avatar' ? 'avatars' : 'covers'
          );
        } catch {
          nextUrl = await readFileAsCompressedDataUrl(file, mediaTarget);
        }
      } else {
        nextUrl = await readFileAsCompressedDataUrl(file, mediaTarget);
      }
      await onUpdateProfile(
        mediaTarget === 'avatar' ? { avatarUrl: nextUrl } : { backgroundUrl: nextUrl }
      );
      setMediaTarget(null);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Could not update image.');
    } finally {
      setSavingMedia(false);
    }
  };

  const handleSelectPreset = async (value: string) => {
    if (!mediaTarget) return;
    setSavingMedia(true);
    setMediaError(null);
    try {
      await onUpdateProfile(
        mediaTarget === 'avatar' ? { avatarUrl: value } : { backgroundUrl: value }
      );
      setMediaTarget(null);
    } catch (err) {
      setMediaError(err instanceof Error ? err.message : 'Failed to update profile.');
    } finally {
      setSavingMedia(false);
    }
  };

  const visiblePosts =
    tab === 'posts'
      ? myPosts
      : tab === 'private'
      ? myPosts.filter((p) => p.adType === 'business' || p.isAd)
      : tab === 'effects'
      ? myPosts.filter((p) => (p.editorEffects?.length || 0) > 0)
      : tab === 'repost'
      ? savedPosts.slice(0, 4)
      : tab === 'likes'
      ? likedPosts
      : tab === 'saved'
      ? savedPosts
      : [];

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    await onUpdateProfile({
      displayName: displayName.trim() || profile.displayName,
      handle: handle.startsWith('@') ? handle.trim() : `@${handle.trim()}`,
      bio: bio.trim(),
      accountType,
    });
    setEditing(false);
  };

  const bgValue = profile.backgroundUrl || 'preset:crimson';
  const matchedPreset = BACKGROUND_PRESETS.find((p) => p.id === bgValue);
  const isCustomBgImage = Boolean(profile.backgroundUrl && !profile.backgroundUrl.startsWith('preset:'));

  return (
    <div className="max-w-4xl mx-auto px-4 pt-4 pb-28 space-y-6">
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        onChange={handleGalleryFileChange}
        className="hidden"
      />

      {/* Top Circular Frosted Controls matching Screenshot 3 right phone */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-10 h-10 rounded-full bg-white/10 nx-glass border border-white/15 flex items-center justify-center hover:bg-white/20"
            aria-label="Settings"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="text-xs text-white/70 flex items-center gap-1.5">
            <Globe className="w-3.5 h-3.5 text-pink-400" />
            <span className="truncate max-w-[190px] sm:max-w-none">{deviceContext.locationLabel}</span>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowDrawer(true)}
            className="w-10 h-10 rounded-full bg-white/10 nx-glass border border-white/15 flex items-center justify-center hover:bg-white/20"
            aria-label="Creator Tools & Menu"
          >
            <Menu className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={onSignOut}
            className="w-10 h-10 rounded-full bg-white/10 nx-glass border border-white/15 flex items-center justify-center hover:bg-rose-500/30"
            aria-label="Switch Account or Sign Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Frosted Crimson Profile Card with Customizable Background & Profile Picture */}
      <div className="relative overflow-hidden rounded-[28px] border border-white/20 p-6 shadow-2xl">
        {/* Background Layer (Custom Photo / Gallery / Camera or Preset Studio Gradient) */}
        {isCustomBgImage ? (
          <>
            <img
              src={profile.backgroundUrl}
              alt="Profile background"
              className="absolute inset-0 w-full h-full object-cover"
              referrerPolicy="no-referrer"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-black/55 via-[#1c0713]/70 to-black/85" />
          </>
        ) : (
          <div
            className={`absolute inset-0 nx-glass ${
              matchedPreset ? matchedPreset.className : 'bg-gradient-to-b from-white/15 via-white/10 to-black/35'
            }`}
          />
        )}

        <div className="relative z-10 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-3">
              {/* Avatar with Change Profile Picture button + Quick Post trigger */}
              <div className="flex items-center gap-3">
                <div className="relative inline-block">
                  <button
                    type="button"
                    onClick={() => setMediaTarget('avatar')}
                    className="block rounded-full group focus:outline-none"
                    aria-label="Change Profile Picture"
                  >
                    <img
                      src={profile.avatarUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                      alt={profile.displayName}
                      className="w-16 h-16 rounded-full object-cover border-2 border-white/50 group-hover:opacity-85 transition"
                      referrerPolicy="no-referrer"
                    />
                  </button>
                  <button
                    type="button"
                    onClick={() => setMediaTarget('avatar')}
                    className="absolute -bottom-1 -right-1 w-7 h-7 rounded-full bg-[#ec1868] border-2 border-[#140c1a] flex items-center justify-center shadow-lg hover:scale-105 transition"
                    aria-label="Change profile picture"
                  >
                    <Camera className="w-3.5 h-3.5 text-white" />
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => setShowPostSourceSheet(true)}
                  className="px-3 py-1.5 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-[11px] font-semibold flex items-center gap-1 transition"
                >
                  <Plus className="w-3.5 h-3.5 text-pink-300" />
                  New Post
                </button>
              </div>

              <div>
                <h1 className="text-xl font-bold font-display">{profile.displayName}</h1>
                <div className="text-xs text-white/80 font-medium">
                  {profile.handle} · {profile.accountType === 'business' ? 'Business Account' : 'Creator Account'}
                </div>
                {privateInfo?.email && (
                  <div className="text-[11px] text-white/55 mt-0.5">{privateInfo.email}</div>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setMediaTarget('background')}
                className="px-3 h-10 rounded-full bg-white/15 border border-white/20 flex items-center gap-1.5 text-xs font-semibold hover:bg-white/25 transition"
                aria-label="Change Profile Background"
              >
                <ImageIcon className="w-3.5 h-3.5 text-pink-300" />
                <span className="hidden sm:inline">Background</span>
              </button>
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="w-10 h-10 rounded-full bg-white/15 border border-white/20 flex items-center justify-center hover:bg-white/25 transition"
                aria-label="Edit Profile"
              >
                <Edit3 className="w-4 h-4" />
              </button>
            </div>
          </div>

          {profile.bio && <p className="text-xs text-white/85 leading-relaxed">{profile.bio}</p>}

          {/* 3-Column Metrics matching Screenshot 3 right phone */}
          <div className="grid grid-cols-3 gap-4 py-2">
            <div>
              <div className="text-lg font-bold font-mono-num">{profile.followersCount.toLocaleString()}</div>
              <div className="text-[11px] text-white/70">Followers</div>
            </div>
            <div>
              <div className="text-lg font-bold font-mono-num">{profile.followingCount.toLocaleString()}</div>
              <div className="text-[11px] text-white/70">Following</div>
            </div>
            <div>
              <div className="text-lg font-bold font-mono-num">{myPosts.length}</div>
              <div className="text-[11px] text-white/70">Posts</div>
            </div>
          </div>

          {/* Vibrant #ec1868 CTA + Camera/Gallery Posting + Circular Share */}
          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={() => onOpenCreate('camera')}
              className="flex-1 py-3 rounded-full bg-[#ec1868] hover:opacity-95 text-white text-xs font-bold shadow-lg shadow-pink-600/30 flex items-center justify-center gap-1.5 transition"
            >
              <Camera className="w-4 h-4" />
              Use Camera
            </button>
            <button
              type="button"
              onClick={() => onOpenCreate('gallery')}
              className="flex-1 py-3 rounded-full bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <ImagePlus className="w-4 h-4" />
              Select Gallery
            </button>
            <button
              type="button"
              onClick={onShareProfile}
              className="w-11 h-11 rounded-full bg-white/15 border border-white/20 flex items-center justify-center hover:bg-white/25 transition shrink-0"
              aria-label="Share Profile"
            >
              <Share2 className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* 7-Tab Profile Bar matching Screenshot (Posts, Private, Effects, Stickers, Repost, Saved, Likes) + Info */}
      <div className="flex items-center justify-between border-b border-white/15 pb-1 overflow-x-auto no-scrollbar">
        {(
          [
            { id: 'posts', icon: Grid3X3, label: 'Posts' },
            { id: 'private', icon: Lock, label: 'Ads/Private' },
            { id: 'effects', icon: Sparkles, label: 'Effects' },
            { id: 'stickers', icon: Smile, label: 'Stickers' },
            { id: 'repost', icon: Repeat2, label: 'Repost' },
            { id: 'saved', icon: Bookmark, label: 'Saved' },
            { id: 'likes', icon: Heart, label: 'Likes' },
            { id: 'info', icon: Activity, label: 'Info' },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              aria-label={t.label}
              title={t.label}
              className={`flex-1 min-w-[44px] py-2.5 flex items-center justify-center relative transition ${
                active ? 'text-white' : 'text-white/45 hover:text-white/80'
              }`}
            >
              <Icon className="w-4.5 h-4.5" />
              {active && <span className="absolute bottom-0 inset-x-3 h-0.5 rounded-full bg-white" />}
            </button>
          );
        })}
      </div>

      {/* Info Tab Details */}
      {tab === 'info' ? (
        <div className="rounded-3xl bg-white/5 border border-white/15 p-5 space-y-3 text-xs">
          <div className="flex items-center justify-between py-2 border-b border-white/10">
            <span className="text-white/60">Account Plan</span>
            <span className="font-bold text-pink-300 uppercase">{profile.subscriptionTier.replace('_', ' ')}</span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-white/10">
            <span className="text-white/60">Free Trial Ads Left</span>
            <span className="font-bold font-mono-num">{Math.max(0, 2 - profile.freeAdsUsed)} / 2</span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-white/10">
            <span className="text-white/60">Paid Ad Credits</span>
            <span className="font-bold font-mono-num">{profile.adCredits}</span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-white/10">
            <span className="text-white/60">Creator Funding (10K Followers)</span>
            <span className="font-semibold text-emerald-300">
              {profile.followersCount >= 10000 ? 'Eligible' : `${profile.followersCount.toLocaleString()} / 10,000`}
            </span>
          </div>
          <div className="flex items-center justify-between py-2">
            <span className="text-white/60">Seller Funding (100K Customers)</span>
            <span className="font-semibold text-amber-300">
              {profile.customersCount >= 100000 ? 'Eligible' : `${profile.customersCount.toLocaleString()} / 100,000`}
            </span>
          </div>
        </div>
      ) : visiblePosts.length === 0 ? (
        <div className="rounded-3xl bg-white/5 border border-white/10 p-10 text-center space-y-3">
          <Sparkles className="w-7 h-7 text-pink-400 mx-auto" />
          <div className="text-sm font-semibold">No posts here yet</div>
          <p className="text-xs text-white/60">
            Capture with your Camera or select a video/photo from your Gallery with Auto Sound.
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            <button
              type="button"
              onClick={() => onOpenCreate('camera')}
              className="px-4 py-2 rounded-full bg-[#ec1868] text-xs font-bold flex items-center gap-1.5"
            >
              <Camera className="w-3.5 h-3.5" />
              Use Camera
            </button>
            <button
              type="button"
              onClick={() => onOpenCreate('gallery')}
              className="px-4 py-2 rounded-full bg-white/15 text-xs font-semibold flex items-center gap-1.5"
            >
              <ImagePlus className="w-3.5 h-3.5" />
              From Gallery
            </button>
          </div>
        </div>
      ) : (
        /* Asymmetric 2-Column Gallery Grid matching Screenshot 3 right phone */
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 auto-rows-[150px] sm:auto-rows-[190px]">
          {visiblePosts.map((post, idx) => (
            <button
              key={post.postId}
              type="button"
              onClick={() => onOpenPost?.(post)}
              className={`relative rounded-2xl overflow-hidden bg-black border border-white/15 text-left group ${
                idx === 0 ? 'row-span-2' : ''
              }`}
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
                  className="w-full h-full object-cover group-hover:scale-105 transition"
                  referrerPolicy="no-referrer"
                />
              )}
              {(post.isPinned || idx < 3) && tab === 'posts' && (
                <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-[#fe2c55] text-[10px] font-bold text-white flex items-center gap-1 shadow">
                  <Pin className="w-2.5 h-2.5" />
                  Pinned
                </span>
              )}
              <div className="absolute inset-x-0 bottom-0 p-2.5 bg-gradient-to-t from-black/85 to-transparent text-[11px]">
                <div className="font-semibold truncate">{post.title || post.category}</div>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Change Profile Picture OR Change Profile Background Modal */}
      {mediaTarget && (
        <div className="fixed inset-0 z-50 bg-black/80 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#140c1a] border border-white/15 p-6 text-white space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold font-display">
                {mediaTarget === 'avatar' ? 'Change Profile Picture' : 'Change Profile Background'}
              </h3>
              <button
                type="button"
                onClick={() => setMediaTarget(null)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {mediaError && (
              <div className="rounded-xl bg-rose-500/20 border border-rose-500/40 p-3 text-xs text-rose-200">
                {mediaError}
              </div>
            )}

            {cameraMode ? (
              <div className="space-y-3">
                <div
                  className={`relative rounded-2xl overflow-hidden bg-black border border-white/20 ${
                    mediaTarget === 'avatar' ? 'aspect-square max-w-[280px] mx-auto' : 'aspect-video w-full'
                  }`}
                >
                  <video
                    ref={cameraVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`w-full h-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
                  />
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => {
                      const next = facingMode === 'user' ? 'environment' : 'user';
                      setFacingMode(next);
                      startPickerCamera(next);
                    }}
                    className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold flex items-center gap-1.5"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Flip
                  </button>
                  <button
                    type="button"
                    disabled={savingMedia}
                    onClick={handleCaptureCameraPhoto}
                    className="flex-1 py-3 rounded-xl bg-[#ec1868] hover:opacity-95 text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    <Camera className="w-4 h-4" />
                    {savingMedia ? 'Saving...' : 'Capture & Save'}
                  </button>
                  <button
                    type="button"
                    onClick={stopCameraStream}
                    className="px-4 py-3 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    type="button"
                    disabled={savingMedia}
                    onClick={() => startPickerCamera(facingMode)}
                    className="rounded-2xl bg-[#ec1868] hover:opacity-95 p-4 flex flex-col items-center gap-2 text-xs font-bold transition disabled:opacity-50"
                  >
                    <Camera className="w-6 h-6" />
                    Use Camera
                  </button>
                  <button
                    type="button"
                    disabled={savingMedia}
                    onClick={() => fileInputRef.current?.click()}
                    className="rounded-2xl bg-white/10 hover:bg-white/15 border border-white/20 p-4 flex flex-col items-center gap-2 text-xs font-bold transition disabled:opacity-50"
                  >
                    <ImagePlus className="w-6 h-6 text-pink-300" />
                    {savingMedia ? 'Uploading...' : 'Select Gallery'}
                  </button>
                </div>

                {mediaTarget === 'avatar' ? (
                  <div className="space-y-2.5 pt-1">
                    <div className="text-xs font-semibold text-white/65">Studio Avatars</div>
                    <div className="grid grid-cols-4 gap-2.5">
                      {AVATAR_PRESETS.map((av) => {
                        const selected = profile.avatarUrl === av.url;
                        return (
                          <button
                            key={av.id}
                            type="button"
                            disabled={savingMedia}
                            onClick={() => handleSelectPreset(av.url)}
                            className={`relative aspect-square rounded-2xl overflow-hidden border-2 transition ${
                              selected ? 'border-[#ec1868] scale-[1.03]' : 'border-white/15 hover:border-white/40'
                            }`}
                          >
                            <img
                              src={av.url}
                              alt={av.label}
                              className="w-full h-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                            {selected && (
                              <span className="absolute top-1 right-1 w-5 h-5 rounded-full bg-[#ec1868] flex items-center justify-center">
                                <Check className="w-3 h-3 text-white" />
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <div className="space-y-4 pt-1">
                    <div className="space-y-2">
                      <div className="text-xs font-semibold text-white/65">Studio Backdrop Photos</div>
                      <div className="grid grid-cols-3 gap-2">
                        {STUDIO_IMAGE_BACKGROUNDS.map((bg) => {
                          const selected = profile.backgroundUrl === bg.url;
                          return (
                            <button
                              key={bg.id}
                              type="button"
                              disabled={savingMedia}
                              onClick={() => handleSelectPreset(bg.url)}
                              className={`relative aspect-video rounded-xl overflow-hidden border-2 transition ${
                                selected ? 'border-[#ec1868]' : 'border-white/15 hover:border-white/40'
                              }`}
                            >
                              <img
                                src={bg.url}
                                alt={bg.label}
                                className="w-full h-full object-cover"
                                referrerPolicy="no-referrer"
                              />
                              <span className="absolute inset-x-0 bottom-0 bg-black/70 text-[10px] py-0.5 text-center truncate px-1">
                                {bg.label}
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-white/65">Frosted Gradient Themes</span>
                        {profile.backgroundUrl && profile.backgroundUrl !== 'preset:crimson' && (
                          <button
                            type="button"
                            onClick={() => handleSelectPreset('preset:crimson')}
                            className="text-[11px] text-pink-300 flex items-center gap-1 hover:underline"
                          >
                            <RotateCcw className="w-3 h-3" />
                            Reset Default
                          </button>
                        )}
                      </div>
                      <div className="grid grid-cols-3 gap-2">
                        {BACKGROUND_PRESETS.map((p) => {
                          const selected = bgValue === p.id;
                          return (
                            <button
                              key={p.id}
                              type="button"
                              disabled={savingMedia}
                              onClick={() => handleSelectPreset(p.id)}
                              className={`h-14 rounded-xl border-2 p-2 flex items-end text-[10px] font-semibold transition ${p.className} ${
                                selected ? 'border-[#ec1868]' : 'border-white/15 hover:border-white/40'
                              }`}
                            >
                              <span className="truncate">{p.label}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* Quick Post Source Chooser (Camera vs Gallery) */}
      {showPostSourceSheet && (
        <div className="fixed inset-0 z-50 bg-black/75 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
          <div className="w-full sm:max-w-sm rounded-t-3xl sm:rounded-3xl bg-[#140c1a] border border-white/15 p-6 text-white space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-bold font-display">Post to Your Profile</h3>
              <button
                type="button"
                onClick={() => setShowPostSourceSheet(false)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-white/65">
              Choose Camera or Gallery. Auto Sound adds trending TikTok/Google tracks (like Restart by Justin99).
            </p>
            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowPostSourceSheet(false);
                  onOpenCreate('camera');
                }}
                className="rounded-2xl bg-[#ec1868] p-4 flex flex-col items-center gap-2 font-bold text-xs"
              >
                <Camera className="w-6 h-6" />
                Use Camera
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowPostSourceSheet(false);
                  onOpenCreate('gallery');
                }}
                className="rounded-2xl bg-white/10 border border-white/20 p-4 flex flex-col items-center gap-2 font-bold text-xs hover:bg-white/15"
              >
                <ImagePlus className="w-6 h-6 text-pink-300" />
                Select Gallery
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Slide-Over Creator & Account Drawer (☰) */}
      {showDrawer && (
        <div className="fixed inset-0 z-50 bg-black/75 nx-glass flex justify-end">
          <div className="w-full max-w-xs h-full bg-[#120b18] border-l border-white/15 p-5 flex flex-col justify-between text-white overflow-y-auto">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold font-display">Creator & Business Tools</h3>
                <button
                  type="button"
                  onClick={() => setShowDrawer(false)}
                  className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="space-y-1.5">
                {[
                  {
                    icon: Camera,
                    label: 'Change Profile Picture',
                    action: () => {
                      setShowDrawer(false);
                      setMediaTarget('avatar');
                    },
                  },
                  {
                    icon: ImageIcon,
                    label: 'Change Profile Background',
                    action: () => {
                      setShowDrawer(false);
                      setMediaTarget('background');
                    },
                  },
                  {
                    icon: ShoppingBag,
                    label: 'Market, Wallet & Funding',
                    action: () => {
                      setShowDrawer(false);
                      onOpenMarket();
                    },
                  },
                  {
                    icon: Radio,
                    label: 'Go Live Studio',
                    action: () => {
                      setShowDrawer(false);
                      onOpenLive();
                    },
                  },
                  {
                    icon: TrendingUp,
                    label: 'Creator Search Insights',
                    action: () => {
                      setShowDrawer(false);
                      onOpenInsights();
                    },
                  },
                  {
                    icon: Rocket,
                    label: 'Promote & Boost Posts',
                    action: () => {
                      setShowDrawer(false);
                      onOpenCreate('gallery');
                    },
                  },
                  {
                    icon: QrCode,
                    label: 'Your QR code',
                    action: () => {
                      setShowDrawer(false);
                      setShowQrModal(true);
                    },
                  },
                  {
                    icon: Activity,
                    label: 'Activity center',
                    action: () => {
                      setTab('info');
                      setShowDrawer(false);
                    },
                  },
                  {
                    icon: Music2,
                    label: 'Your Music & Auto Sound',
                    action: () => {
                      setShowDrawer(false);
                      onOpenCreate('camera');
                    },
                  },
                  ...(onOpenGoogleDrive
                    ? [
                        {
                          icon: HardDrive,
                          label: 'Google Drive Sync & Backup',
                          action: () => {
                            setShowDrawer(false);
                            onOpenGoogleDrive();
                          },
                        },
                      ]
                    : []),
                  {
                    icon: Bookmark,
                    label: `Offline Videos (${savedPosts.length})`,
                    action: () => {
                      setTab('saved');
                      setShowDrawer(false);
                    },
                  },
                  {
                    icon: Code2,
                    label: 'Share App with Developers (WhatsApp)',
                    action: () => {
                      setShowDrawer(false);
                      onOpenDeveloperHandoff();
                    },
                  },
                  ...(!isInstalled && onOpenInstall
                    ? [
                        {
                          icon: Download,
                          label: 'Install Nexify App',
                          action: () => {
                            setShowDrawer(false);
                            onOpenInstall();
                          },
                        },
                      ]
                    : []),
                  {
                    icon: Settings,
                    label: 'Settings & Privacy',
                    action: () => {
                      setShowDrawer(false);
                      onOpenSettings();
                    },
                  },
                ].map((item) => {
                  const Icon = item.icon;
                  return (
                    <button
                      key={item.label}
                      type="button"
                      onClick={item.action}
                      className="w-full px-3.5 py-3 rounded-2xl bg-white/5 hover:bg-white/10 flex items-center justify-between text-left transition"
                    >
                      <span className="flex items-center gap-3 text-xs font-semibold">
                        <Icon className="w-4 h-4 text-pink-400" />
                        {item.label}
                      </span>
                      <ChevronRight className="w-4 h-4 text-white/40" />
                    </button>
                  );
                })}
              </div>
            </div>

            <button
              type="button"
              onClick={onSignOut}
              className="w-full py-3 rounded-2xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs font-bold flex items-center justify-center gap-2 mt-4"
            >
              <LogOut className="w-4 h-4" />
              Switch Account / Sign Out
            </button>
          </div>
        </div>
      )}

      {/* Edit Profile Modal (includes quick Change Profile Picture & Change Background triggers) */}
      {editing && (
        <div className="fixed inset-0 z-50 bg-black/80 nx-glass flex items-center justify-center p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-md rounded-3xl bg-[#140c1a] border border-white/15 p-6 text-white space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold font-display">Edit Personal Profile</h3>
              <button
                type="button"
                onClick={() => setEditing(false)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setMediaTarget('avatar');
                }}
                className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold flex items-center justify-center gap-2"
              >
                <Camera className="w-4 h-4 text-pink-400" />
                Change Picture
              </button>
              <button
                type="button"
                onClick={() => {
                  setEditing(false);
                  setMediaTarget('background');
                }}
                className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-xs font-semibold flex items-center justify-center gap-2"
              >
                <ImageIcon className="w-4 h-4 text-violet-300" />
                Change Background
              </button>
            </div>

            <input
              type="text"
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Display Name"
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm"
            />
            <input
              type="text"
              value={handle}
              onChange={(e) => setHandle(e.target.value)}
              placeholder="@handle"
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm"
            />
            <textarea
              rows={2}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              placeholder="Bio"
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm"
            />
            <div className="grid grid-cols-2 gap-2">
              {(['creator', 'business'] as const).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setAccountType(t)}
                  className={`py-2.5 rounded-xl border text-xs font-semibold capitalize ${
                    accountType === t ? 'bg-[#ec1868] border-pink-400' : 'bg-white/5 border-white/10'
                  }`}
                >
                  {t} Account
                </button>
              ))}
            </div>
            <button type="submit" className="w-full py-3 rounded-xl bg-[#ec1868] text-sm font-bold">
              Save Changes
            </button>
          </form>
        </div>
      )}

      {/* Your QR Code Modal matching Screenshot */}
      {showQrModal && (
        <div className="fixed inset-0 z-50 bg-black/80 nx-glass flex items-center justify-center p-4">
          <div className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#1e102b] to-[#100918] border border-white/15 p-6 text-white text-center space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold font-display">Your Nexify QR Code</span>
              <button
                type="button"
                onClick={() => setShowQrModal(false)}
                className="w-8 h-8 rounded-full bg-white/10 flex items-center justify-center"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-3xl bg-white p-5 inline-flex flex-col items-center gap-3 shadow-2xl mx-auto">
              <img
                src={profile.avatarUrl || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'}
                alt={profile.displayName}
                className="w-12 h-12 rounded-full object-cover border-2 border-[#ec1868]"
                referrerPolicy="no-referrer"
              />
              {/* Deterministic scannable-style matrix card */}
              <svg viewBox="0 0 21 21" className="w-40 h-40 text-black" aria-label="Profile QR Matrix">
                {Array.from({ length: 21 * 21 }).map((_, idx) => {
                  const r = Math.floor(idx / 21);
                  const c = idx % 21;
                  const inTopLeft = r < 7 && c < 7;
                  const inTopRight = r < 7 && c >= 14;
                  const inBottomLeft = r >= 14 && c < 7;
                  const isFinder =
                    (inTopLeft && (r === 0 || r === 6 || c === 0 || c === 6 || (r >= 2 && r <= 4 && c >= 2 && c <= 4))) ||
                    (inTopRight && (r === 0 || r === 6 || c === 14 || c === 20 || (r >= 2 && r <= 4 && c >= 16 && c <= 18))) ||
                    (inBottomLeft && (r === 14 || r === 20 || c === 0 || c === 6 || (r >= 16 && r <= 18 && c >= 2 && c <= 4)));
                  const hashChar = profile.uid.charCodeAt((r * 7 + c) % Math.max(1, profile.uid.length)) || 42;
                  const filled = isFinder || (!inTopLeft && !inTopRight && !inBottomLeft && (hashChar + r * 3 + c * 5) % 2 === 0);
                  return filled ? <rect key={idx} x={c} y={r} width={0.92} height={0.92} fill="currentColor" /> : null;
                })}
              </svg>
              <div className="text-xs font-bold text-black">{profile.handle}</div>
            </div>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => {
                  const link = `${window.location.origin.replace('://ais-dev-', '://ais-pre-')}/?u=${encodeURIComponent(profile.handle)}`;
                  navigator.clipboard.writeText(link).catch(() => {});
                  setQrCopied(true);
                  setTimeout(() => setQrCopied(false), 2000);
                }}
                className="py-2.5 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-semibold"
              >
                {qrCopied ? 'Link Copied!' : 'Copy Profile Link'}
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowQrModal(false);
                  onShareProfile();
                }}
                className="py-2.5 rounded-xl bg-[#ec1868] text-white text-xs font-bold"
              >
                Share QR
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
