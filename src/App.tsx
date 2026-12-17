import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Bell,
  Code2,
  Compass,
  Download,
  Home,
  Phone,
  PhoneOff,
  Plus,
  Radio,
  Search,
  Settings as SettingsIcon,
  Share2,
  ShoppingBag,
  User,
  Video,
  WifiOff,
} from 'lucide-react';
import {
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  type User as FirebaseUser,
} from 'firebase/auth';
import {
  collection,
  doc,
  getDoc,
  getDocFromCache,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  captureDriveTokenFromCredential,
  db,
  googleProvider,
  handleFirestoreError,
  isFirestoreNetworkError,
  OperationType,
  OWNER_SETTLEMENT_EMAIL,
  signOutCleanly,
  testFirestoreConnection,
  trackNexifyEvent,
} from './firebase';
import { SHOWCASE_POSTS } from './data/showcaseFeed';
import { useOnlineStatus } from './hooks/useOnlineStatus';
import { usePWAInstall } from './hooks/usePWAInstall';
import { loadFeedFromOfflineCache, saveFeedToOfflineCache } from './utils/offlineCache';
import { showBrowserNotification, subscribeForegroundFirebaseMessages } from './utils/firebaseNotifications';
import type {
  AccentThemeId,
  AlibabaProductItem,
  AppTab,
  BookingItem,
  DeviceContext,
  DirectMessageItem,
  LiveStreamItem,
  NexifyCategory,
  NotificationItem,
  OrderItem,
  PaymentMethodId,
  PostItem,
  TransactionItem,
  UserPrivateInfo,
  UserProfile,
} from './types/nexify';
import { LoginScreen } from './components/LoginScreen';
import { OnboardingTour } from './components/OnboardingTour';
import { ForYouFeed } from './components/ForYouFeed';
import { NetworkExploreView } from './components/NetworkExploreView';
import { CreateEditorModal } from './components/CreateEditorModal';
import { MarketEarnView, type MarketSubTab } from './components/MarketEarnView';
import { LiveStudioView } from './components/LiveStudioView';
import { ProfileView } from './components/ProfileView';
import { SettingsView } from './components/SettingsView';
import { AlertsView, type CallTargetContact } from './components/AlertsView';
import { ShareModal } from './components/ShareModal';
import { SubscriptionCheckoutModal, type CheckoutPlan } from './components/SubscriptionCheckoutModal';
import { UniversalSearchModal } from './components/UniversalSearchModal';
import { DeveloperHandoffModal } from './components/DeveloperHandoffModal';
import { InstallAppModal } from './components/InstallAppModal';
import { GoogleDriveModal } from './components/GoogleDriveModal';
import { AiVoiceAssistant } from './components/AiVoiceAssistant';
import { CallStudioModal, type ActiveCallSession } from './components/CallStudioModal';

const DEFAULT_DEVICE_CONTEXT: DeviceContext = {
  ip: 'Detecting...',
  deviceType: 'mobile',
  os: 'Web',
  countryCode: 'US',
  country: 'Global',
  city: 'Local',
  dialCode: '+1',
  locationLabel: 'Detecting location...',
  detectedAt: new Date().toISOString(),
};

const GUEST_PROFILE_KEY = 'nexify_guest_profile_v1';
const GUEST_POSTS_KEY = 'nexify_guest_posts_v1';
const GUEST_ORDERS_KEY = 'nexify_guest_orders_v1';
const GUEST_BOOKINGS_KEY = 'nexify_guest_bookings_v1';
const GUEST_DMS_KEY = 'nexify_guest_dms_v1';
const GUEST_TX_KEY = 'nexify_guest_tx_v1';
const AUTH_PROFILE_CACHE_PREFIX = 'nexify_auth_profile_v1_';

function saveCachedAuthProfile(uid: string, profile: UserProfile) {
  try {
    localStorage.setItem(`${AUTH_PROFILE_CACHE_PREFIX}${uid}`, JSON.stringify(profile));
  } catch {
    // Ignore storage quota errors
  }
}

function loadCachedAuthProfile(uid: string): UserProfile | null {
  try {
    const raw = localStorage.getItem(`${AUTH_PROFILE_CACHE_PREFIX}${uid}`);
    return raw ? (JSON.parse(raw) as UserProfile) : null;
  } catch {
    return null;
  }
}

function buildFallbackAuthProfile(user: FirebaseUser, ctx: DeviceContext): UserProfile {
  const cleanName = (user.displayName || user.email?.split('@')[0] || 'Nexify User').slice(0, 50);
  const cleanHandle = `@${cleanName.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20) || 'user'}`;
  return {
    uid: user.uid,
    handle: cleanHandle,
    displayName: cleanName,
    bio: `Creating & connecting on Nexify from ${ctx.locationLabel}`,
    avatarUrl: user.photoURL || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png',
    accountType: 'creator',
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    customersCount: 0,
    freeAdsUsed: 0,
    adCredits: 0,
    subscriptionTier: 'free',
    creatorFundingUnlocked: false,
    businessFundingUnlocked: false,
    themePreference: 'dark',
    accentTheme: 'pink',
    regionCode: ctx.countryCode,
  };
}

function buildGuestProfile(ctx: DeviceContext, phoneInput = ''): {
  profile: UserProfile;
  privateInfo: UserPrivateInfo;
} {
  let existingProfile: UserProfile | null = null;
  try {
    const raw = localStorage.getItem(GUEST_PROFILE_KEY);
    if (raw) existingProfile = JSON.parse(raw) as UserProfile;
  } catch {
    // Ignore storage error
  }

  const suffix = Math.random().toString(36).slice(2, 6);
  const profile: UserProfile = existingProfile || {
    uid: `guest_${Date.now().toString(36)}_${suffix}`,
    handle: `@tester_${suffix}`,
    displayName: 'Nexify Tester',
    bio: `Exploring Nexify from ${ctx.locationLabel}`,
    avatarUrl: '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png',
    accountType: 'creator',
    followersCount: 0,
    followingCount: 0,
    postsCount: 0,
    customersCount: 0,
    freeAdsUsed: 0,
    adCredits: 0,
    subscriptionTier: 'free',
    creatorFundingUnlocked: false,
    businessFundingUnlocked: false,
    themePreference: 'dark',
    accentTheme: 'pink',
    regionCode: ctx.countryCode || 'US',
  };

  try {
    localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Ignore
  }

  const privateInfo: UserPrivateInfo = {
    uid: profile.uid,
    email: '',
    phoneNumber: phoneInput,
    countryDialCode: ctx.dialCode,
    deviceLabel: `${ctx.os} (${ctx.deviceType})`,
    lastIp: ctx.ip,
    lastLocation: ctx.locationLabel,
    walletBalanceUsd: 0,
    earningsUsd: 0,
    onboardingCompleted: true,
  };

  return { profile, privateInfo };
}

export default function App() {
  const isOnline = useOnlineStatus();
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [isGuestMode, setIsGuestMode] = useState(false);
  const [authLoading, setAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [deviceContext, setDeviceContext] = useState<DeviceContext>(DEFAULT_DEVICE_CONTEXT);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [privateInfo, setPrivateInfo] = useState<UserPrivateInfo | null>(null);
  const [showOnboarding, setShowOnboarding] = useState(false);

  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [darkMode, setDarkMode] = useState(true);
  const [accentTheme, setAccentTheme] = useState<AccentThemeId>('pink');
  const [dataSaver, setDataSaver] = useState(false);

  // App data collections
  const [firestorePosts, setFirestorePosts] = useState<PostItem[]>([]);
  const [guestPosts, setGuestPosts] = useState<PostItem[]>(() => {
    try {
      const raw = localStorage.getItem(GUEST_POSTS_KEY);
      return raw ? (JSON.parse(raw) as PostItem[]) : [];
    } catch {
      return [];
    }
  });
  const [onlinePosts, setOnlinePosts] = useState<PostItem[]>([]);
  const [cachedPosts, setCachedPosts] = useState<PostItem[]>([]);
  const [creators, setCreators] = useState<UserProfile[]>([]);
  const [liveStreams, setLiveStreams] = useState<LiveStreamItem[]>([]);
  const [orders, setOrders] = useState<OrderItem[]>(() => {
    try {
      const raw = localStorage.getItem(GUEST_ORDERS_KEY);
      return raw ? (JSON.parse(raw) as OrderItem[]) : [];
    } catch {
      return [];
    }
  });
  const [bookings, setBookings] = useState<BookingItem[]>(() => {
    try {
      const raw = localStorage.getItem(GUEST_BOOKINGS_KEY);
      return raw ? (JSON.parse(raw) as BookingItem[]) : [];
    } catch {
      return [];
    }
  });
  const [directMessages, setDirectMessages] = useState<DirectMessageItem[]>(() => {
    try {
      const raw = localStorage.getItem(GUEST_DMS_KEY);
      return raw ? (JSON.parse(raw) as DirectMessageItem[]) : [];
    } catch {
      return [];
    }
  });
  const [transactions, setTransactions] = useState<TransactionItem[]>(() => {
    try {
      const raw = localStorage.getItem(GUEST_TX_KEY);
      return raw ? (JSON.parse(raw) as TransactionItem[]) : [];
    } catch {
      return [];
    }
  });
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [followedIds, setFollowedIds] = useState<Set<string>>(new Set());
  const [likedPostIds, setLikedPostIds] = useState<Set<string>>(new Set());
  const [savedOfflineIds, setSavedOfflineIds] = useState<Set<string>>(new Set());

  // Feed filter & Modals
  const [selectedFeedCategory, setSelectedFeedCategory] = useState<'All' | NexifyCategory>('All');
  const [focusFeedPostId, setFocusFeedPostId] = useState<string | null>(null);
  const [onlineVideosPage, setOnlineVideosPage] = useState(1);
  const [loadingMoreVideos, setLoadingMoreVideos] = useState(false);
  const [marketSubTab, setMarketSubTab] = useState<MarketSubTab>('market');
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createInitialMode, setCreateInitialMode] = useState<'camera' | 'gallery' | 'edit' | 'create'>('camera');
  const [importedStudioMedia, setImportedStudioMedia] = useState<{
    url: string;
    mediaType: 'video' | 'image';
    title: string;
  } | null>(null);
  const [showUniversalSearch, setShowUniversalSearch] = useState(false);
  const [searchInitialQuery, setSearchInitialQuery] = useState('');
  const [driveModalOpen, setDriveModalOpen] = useState(false);
  const [voiceAssistantOpen, setVoiceAssistantOpen] = useState(false);
  const [showDeveloperHandoff, setShowDeveloperHandoff] = useState(() => {
    try {
      return new URLSearchParams(window.location.search).get('dev') === '1';
    } catch {
      return false;
    }
  });
  const [checkoutState, setCheckoutState] = useState<{
    plan: CheckoutPlan;
    onPaid?: () => Promise<void>;
  } | null>(null);
  const [shareState, setShareState] = useState<{ title: string; url: string } | null>(null);
  const [showInstallModal, setShowInstallModal] = useState(false);
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [paynowRedirectUrl, setPaynowRedirectUrl] = useState<string | null>(null);
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);
  const [gmpQuotaDismissed, setGmpQuotaDismissed] = useState(false);
  const [pendingPhone, setPendingPhone] = useState('');
  const [publicAppUrl, setPublicAppUrl] = useState(() =>
    window.location.origin.replace('://ais-dev-', '://ais-pre-').replace(/\/+$/, '')
  );

  // Real-time WebRTC & Agora calling state
  const [activeCall, setActiveCall] = useState<ActiveCallSession | null>(null);
  const [incomingCall, setIncomingCall] = useState<ActiveCallSession | null>(null);
  const rtcWsRef = useRef<WebSocket | null>(null);
  const rtcListenersRef = useRef<Set<(msg: Record<string, unknown>) => void>>(new Set());
  const seenNotifIdsRef = useRef<Set<string>>(new Set());

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  };

  const handleTriggerInstall = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        showToast('Nexify installed! Launch it from your home screen.');
        return;
      }
    }
    setShowInstallModal(true);
  };

  const enterTesterMode = (phoneInput = '') => {
    const { profile: gp, privateInfo: gPriv } = buildGuestProfile(deviceContext, phoneInput);
    setProfile(gp);
    setPrivateInfo(gPriv);
    setDarkMode(gp.themePreference !== 'light');
    if (gp.accentTheme) setAccentTheme(gp.accentTheme);
    setIsGuestMode(true);
    setAuthError(null);
    showToast('Tester mode active on this device');
  };

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
  }, [darkMode]);

  // Listen for Google Maps Platform quota limit alerts
  useEffect(() => {
    const onQuotaExceeded = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaExceeded);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaExceeded);
  }, []);

  // Detect live device IP, OS, location & country dialing code
  useEffect(() => {
    fetch('/api/device-context')
      .then((r) => r.json())
      .then((ctx: DeviceContext) => {
        if (ctx && ctx.ip) setDeviceContext(ctx);
      })
      .catch(() => {});

    fetch('/api/app-links')
      .then((r) => r.json())
      .then((links: { publicUrl?: string }) => {
        if (links?.publicUrl) {
          setPublicAppUrl(links.publicUrl.replace(/\/+$/, ''));
        }
      })
      .catch(() => {});

    loadFeedFromOfflineCache().then((cached) => {
      if (cached.length > 0) {
        setCachedPosts(cached);
        setSavedOfflineIds(new Set(cached.map((p) => p.postId)));
      }
    });

    testFirestoreConnection();
    getRedirectResult(auth)
      .then((res) => {
        captureDriveTokenFromCredential(res);
      })
      .catch(() => {});

    try {
      const params = new URLSearchParams(window.location.search);
      const postParam = params.get('post');
      const callRoomParam = params.get('call');
      if (postParam) setFocusFeedPostId(postParam);
      if (params.get('test') === '1' || Boolean(postParam) || Boolean(params.get('u')) || Boolean(callRoomParam)) {
        const { profile: gp, privateInfo: gPriv } = buildGuestProfile(DEFAULT_DEVICE_CONTEXT);
        setProfile((cur) => cur || gp);
        setPrivateInfo((cur) => cur || gPriv);
        setIsGuestMode(true);
      }
      if (callRoomParam) {
        const callMode = params.get('mode') === 'audio' ? 'audio' : 'video';
        const callEngine = params.get('engine') === 'agora' ? 'agora' : 'webrtc';
        setActiveCall({
          roomId: callRoomParam.slice(0, 80),
          mode: callMode,
          direction: 'incoming',
          engine: callEngine,
          peer: {
            uid: `room_${callRoomParam.slice(0, 32)}`,
            handle: '@nexify_call',
            displayName: `Call Room ${callRoomParam.slice(0, 14)}`,
            avatarUrl: '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png',
          },
        });
      }
    } catch {
      // Ignore
    }
  }, []);

  // Fetch non-watermarked online videos & Google/Pexels feed for infinite stream
  useEffect(() => {
    if (!isOnline) return;
    fetch(`/api/online-videos?region=${encodeURIComponent(deviceContext.countryCode || 'US')}&page=1`)
      .then((r) => r.json())
      .then((data) => {
        const list = Array.isArray(data.posts) ? data.posts : Array.isArray(data.videos) ? data.videos : [];
        if (list.length > 0) {
          setOnlinePosts(list);
          setOnlineVideosPage(1);
        }
      })
      .catch(() => {});
  }, [isOnline, deviceContext.countryCode]);

  const loadMoreOnlineVideos = async () => {
    if (!isOnline || loadingMoreVideos) return;
    setLoadingMoreVideos(true);
    const nextPage = onlineVideosPage + 1;
    try {
      const resp = await fetch(
        `/api/online-videos?region=${encodeURIComponent(deviceContext.countryCode || 'US')}&page=${nextPage}`
      );
      const data = await resp.json();
      const list = (Array.isArray(data.posts) ? data.posts : Array.isArray(data.videos) ? data.videos : []) as PostItem[];
      if (list.length > 0) {
        setOnlinePosts((prev) => {
          const existingIds = new Set(prev.map((p) => p.postId));
          const uniqueNew = list.filter((p) => !existingIds.has(p.postId));
          return [...prev, ...uniqueNew];
        });
        setOnlineVideosPage(nextPage);
      }
    } catch {
      // Ignore transient load error
    } finally {
      setLoadingMoreVideos(false);
    }
  };

  // Auth listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (!user) {
        setAuthReady(true);
        return;
      }
      setIsGuestMode(false);

      try {
        const userRef = doc(db, 'users', user.uid);
        const privateRef = doc(db, 'users', user.uid, 'private', 'info');
        const snap = await getDoc(userRef);

        if (!snap.exists()) {
          const cleanName = (user.displayName || user.email?.split('@')[0] || 'Nexify User').slice(0, 50);
          const cleanHandle = `@${cleanName.toLowerCase().replace(/[^a-z0-9_]/g, '').slice(0, 20) || 'user'}`;
          const newProfile: UserProfile = {
            uid: user.uid,
            handle: cleanHandle,
            displayName: cleanName,
            bio: `Creating & connecting on Nexify from ${deviceContext.locationLabel}`,
            avatarUrl: user.photoURL || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png',
            accountType: 'creator',
            followersCount: 0,
            followingCount: 0,
            postsCount: 0,
            customersCount: 0,
            freeAdsUsed: 0,
            adCredits: 0,
            subscriptionTier: 'free',
            creatorFundingUnlocked: false,
            businessFundingUnlocked: false,
            themePreference: 'dark',
            accentTheme: 'pink',
            regionCode: deviceContext.countryCode,
          };
          const newPrivate: UserPrivateInfo = {
            uid: user.uid,
            email: user.email || '',
            phoneNumber: pendingPhone || '',
            countryDialCode: deviceContext.dialCode,
            deviceLabel: `${deviceContext.os} (${deviceContext.deviceType})`,
            lastIp: deviceContext.ip,
            lastLocation: deviceContext.locationLabel,
            walletBalanceUsd: 0,
            earningsUsd: 0,
            onboardingCompleted: false,
          };

          const batch = writeBatch(db);
          batch.set(userRef, {
            ...newProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          batch.set(privateRef, {
            ...newPrivate,
            updatedAt: serverTimestamp(),
          });
          await batch.commit();
          setProfile(newProfile);
          saveCachedAuthProfile(user.uid, newProfile);
          setPrivateInfo(newPrivate);
          setShowOnboarding(true);
        } else {
          const existingProfile = snap.data() as UserProfile;
          setProfile(existingProfile);
          saveCachedAuthProfile(user.uid, existingProfile);
          setDarkMode(existingProfile.themePreference !== 'light');
          if (existingProfile.accentTheme) setAccentTheme(existingProfile.accentTheme);

          const privSnap = await getDoc(privateRef);
          if (privSnap.exists()) {
            const pData = privSnap.data() as UserPrivateInfo;
            setPrivateInfo(pData);
            if (!pData.onboardingCompleted) setShowOnboarding(true);
            // Update current device context on sign-in
            await updateDoc(privateRef, {
              deviceLabel: `${deviceContext.os} (${deviceContext.deviceType})`,
              lastIp: deviceContext.ip,
              lastLocation: deviceContext.locationLabel,
              countryDialCode: deviceContext.dialCode,
              updatedAt: serverTimestamp(),
            }).catch(() => {});
          }
        }
      } catch (err) {
        if (isFirestoreNetworkError(err)) {
          console.warn('Firestore unavailable during profile load; using cached/offline profile.');
          const userRef = doc(db, 'users', user.uid);
          let fallbackProfile: UserProfile | null = null;
          try {
            const cachedSnap = await getDocFromCache(userRef);
            if (cachedSnap.exists()) {
              fallbackProfile = cachedSnap.data() as UserProfile;
            }
          } catch {
            // Cache miss
          }
          if (!fallbackProfile) {
            fallbackProfile = loadCachedAuthProfile(user.uid) || buildFallbackAuthProfile(user, deviceContext);
          }
          setProfile(fallbackProfile);
          setDarkMode(fallbackProfile.themePreference !== 'light');
          if (fallbackProfile.accentTheme) setAccentTheme(fallbackProfile.accentTheme);
          setPrivateInfo((prev) =>
            prev || {
              uid: user.uid,
              email: user.email || '',
              phoneNumber: pendingPhone || '',
              countryDialCode: deviceContext.dialCode,
              deviceLabel: `${deviceContext.os} (${deviceContext.deviceType})`,
              lastIp: deviceContext.ip,
              lastLocation: deviceContext.locationLabel,
              walletBalanceUsd: 0,
              earningsUsd: 0,
              onboardingCompleted: true,
            }
          );
        } else {
          console.error('Error initializing user profile:', err);
        }
      } finally {
        setAuthReady(true);
      }
    });
    return unsub;
  }, [deviceContext.countryCode, deviceContext.dialCode, deviceContext.ip, deviceContext.locationLabel, deviceContext.os, deviceContext.deviceType, pendingPhone]);

  // Re-test Firestore connection & re-sync profile when network comes back online
  useEffect(() => {
    if (!isOnline) return;
    testFirestoreConnection();
    if (firebaseUser) {
      getDoc(doc(db, 'users', firebaseUser.uid))
        .then((snap) => {
          if (snap.exists()) {
            const synced = snap.data() as UserProfile;
            setProfile(synced);
            saveCachedAuthProfile(firebaseUser.uid, synced);
          }
        })
        .catch(() => {});
    }
  }, [isOnline, firebaseUser]);

  // Live Firestore subscriptions (strictly gated on authReady && firebaseUser)
  useEffect(() => {
    if (!authReady || !firebaseUser) return;
    const uid = firebaseUser.uid;

    const safeSnapshotError = (op: OperationType, path: string) => (err: unknown) => {
      if (isFirestoreNetworkError(err)) {
        console.warn(`Firestore offline on ${path}; retaining cached data.`);
        return;
      }
      handleFirestoreError(err, op, path);
    };

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          const synced = snap.data() as UserProfile;
          setProfile(synced);
          saveCachedAuthProfile(uid, synced);
        }
      },
      safeSnapshotError(OperationType.GET, `users/${uid}`)
    );

    const postsQ = query(
      collection(db, 'posts'),
      where('createdAt', '>', Timestamp.fromMillis(0)),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const unsubPosts = onSnapshot(
      postsQ,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as PostItem);
        setFirestorePosts(list);
      },
      safeSnapshotError(OperationType.LIST, 'posts')
    );

    const creatorsQ = query(
      collection(db, 'users'),
      where('accountType', 'in', ['creator', 'business']),
      limit(24)
    );
    const unsubCreators = onSnapshot(
      creatorsQ,
      (snap) => setCreators(snap.docs.map((d) => d.data() as UserProfile)),
      safeSnapshotError(OperationType.LIST, 'users')
    );

    const liveQ = query(collection(db, 'liveStreams'), where('status', '==', 'live'), limit(20));
    const unsubLive = onSnapshot(
      liveQ,
      (snap) => setLiveStreams(snap.docs.map((d) => d.data() as LiveStreamItem)),
      safeSnapshotError(OperationType.LIST, 'liveStreams')
    );

    const followsQ = query(collection(db, 'follows'), where('followerId', '==', uid), limit(60));
    const unsubFollows = onSnapshot(
      followsQ,
      (snap) => {
        const ids = new Set<string>();
        snap.docs.forEach((d) => {
          const data = d.data() as { targetId?: string };
          if (data.targetId) ids.add(data.targetId);
        });
        setFollowedIds(ids);
      },
      safeSnapshotError(OperationType.LIST, 'follows')
    );

    const notifQ = query(collection(db, 'notifications'), where('recipientId', '==', uid), limit(30));
    const unsubNotifs = onSnapshot(
      notifQ,
      (snap) => {
        const items = snap.docs.map((d) => d.data() as NotificationItem);
        setNotifications(items);
        for (const item of items) {
          if (!item.read && !seenNotifIdsRef.current.has(item.notifId)) {
            seenNotifIdsRef.current.add(item.notifId);
            showBrowserNotification(
              `Nexify · ${item.type}`,
              item.message,
              item.notifId
            );
          } else {
            seenNotifIdsRef.current.add(item.notifId);
          }
        }
      },
      safeSnapshotError(OperationType.LIST, 'notifications')
    );

    const isOwner = (firebaseUser.email || '').toLowerCase() === OWNER_SETTLEMENT_EMAIL.toLowerCase();
    const txQ = isOwner
      ? query(collection(db, 'transactions'), orderBy('createdAt', 'desc'), limit(40))
      : query(collection(db, 'transactions'), where('payerId', '==', uid), limit(40));
    const unsubTx = onSnapshot(
      txQ,
      (snap) => setTransactions(snap.docs.map((d) => d.data() as TransactionItem)),
      safeSnapshotError(OperationType.LIST, 'transactions')
    );

    const buyerOrdersQ = query(collection(db, 'orders'), where('buyerId', '==', uid), limit(25));
    const sellerOrdersQ = query(collection(db, 'orders'), where('sellerId', '==', uid), limit(25));
    let buyerList: OrderItem[] = [];
    let sellerList: OrderItem[] = [];
    const mergeOrders = () => {
      const map = new Map<string, OrderItem>();
      [...buyerList, ...sellerList].forEach((o) => map.set(o.orderId, o));
      setOrders(Array.from(map.values()));
    };
    const unsubBuyerOrders = onSnapshot(
      buyerOrdersQ,
      (snap) => {
        buyerList = snap.docs.map((d) => d.data() as OrderItem);
        mergeOrders();
      },
      safeSnapshotError(OperationType.LIST, 'orders')
    );
    const unsubSellerOrders = onSnapshot(
      sellerOrdersQ,
      (snap) => {
        sellerList = snap.docs.map((d) => d.data() as OrderItem);
        mergeOrders();
      },
      safeSnapshotError(OperationType.LIST, 'orders')
    );

    const bookingsQ = query(collection(db, 'bookings'), where('userId', '==', uid), limit(30));
    const unsubBookings = onSnapshot(
      bookingsQ,
      (snap) => setBookings(snap.docs.map((d) => d.data() as BookingItem)),
      safeSnapshotError(OperationType.LIST, 'bookings')
    );

    const sentDmQ = query(collection(db, 'directMessages'), where('senderId', '==', uid), limit(30));
    const recvDmQ = query(collection(db, 'directMessages'), where('recipientId', '==', uid), limit(30));
    let sentDms: DirectMessageItem[] = [];
    let recvDms: DirectMessageItem[] = [];
    const mergeDms = () => {
      const dmMap = new Map<string, DirectMessageItem>();
      [...sentDms, ...recvDms].forEach((m) => dmMap.set(m.messageId, m));
      setDirectMessages(Array.from(dmMap.values()));
    };
    const unsubSentDms = onSnapshot(
      sentDmQ,
      (snap) => {
        sentDms = snap.docs.map((d) => d.data() as DirectMessageItem);
        mergeDms();
      },
      safeSnapshotError(OperationType.LIST, 'directMessages')
    );
    const unsubRecvDms = onSnapshot(
      recvDmQ,
      (snap) => {
        recvDms = snap.docs.map((d) => d.data() as DirectMessageItem);
        mergeDms();
      },
      safeSnapshotError(OperationType.LIST, 'directMessages')
    );

    return () => {
      unsubProfile();
      unsubPosts();
      unsubCreators();
      unsubLive();
      unsubFollows();
      unsubNotifs();
      unsubTx();
      unsubBuyerOrders();
      unsubSellerOrders();
      unsubBookings();
      unsubSentDms();
      unsubRecvDms();
    };
  }, [authReady, firebaseUser]);

  const allPosts = useMemo(() => {
    if (!isOnline && firestorePosts.length === 0 && guestPosts.length === 0 && cachedPosts.length > 0) {
      return cachedPosts;
    }
    const map = new Map<string, PostItem>();
    firestorePosts.forEach((p) => map.set(p.postId, p));
    guestPosts.forEach((p) => {
      if (!map.has(p.postId)) map.set(p.postId, p);
    });
    onlinePosts.forEach((p) => {
      if (!map.has(p.postId)) map.set(p.postId, p);
    });
    SHOWCASE_POSTS.forEach((p) => {
      if (!map.has(p.postId)) map.set(p.postId, p);
    });
    return Array.from(map.values());
  }, [firestorePosts, guestPosts, onlinePosts, cachedPosts, isOnline]);

  useEffect(() => {
    if (isOnline && allPosts.length > 0) {
      saveFeedToOfflineCache(allPosts);
    }
  }, [isOnline, allPosts]);

  const myPosts = useMemo(
    () => allPosts.filter((p) => p.authorId === profile?.uid),
    [allPosts, profile?.uid]
  );

  const savedPosts = useMemo(
    () => allPosts.filter((p) => savedOfflineIds.has(p.postId)),
    [allPosts, savedOfflineIds]
  );

  const unreadAlertsCount = notifications.filter((n) => !n.read).length;

  // Firebase Cloud Messaging foreground listener
  useEffect(() => {
    let cleanup: (() => void) | undefined;
    subscribeForegroundFirebaseMessages(({ title, body }) => {
      showToast(`${title}: ${body}`);
      showBrowserNotification(title, body);
    }).then((unsub) => {
      cleanup = unsub;
    });
    return () => {
      cleanup?.();
    };
  }, []);

  const sendRtcSignal = useCallback((msg: Record<string, unknown>) => {
    const ws = rtcWsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(msg));
    }
  }, []);

  const subscribeRtcSignal = useCallback((handler: (msg: Record<string, unknown>) => void) => {
    rtcListenersRef.current.add(handler);
    return () => {
      rtcListenersRef.current.delete(handler);
    };
  }, []);

  // Global WebRTC signaling WebSocket (/ws/rtc) so incoming calls ring anywhere in Nexify
  useEffect(() => {
    if (!profile?.uid) return;
    let closedByUs = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;

    const connectRtcWs = () => {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws/rtc`);
      rtcWsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'rtc:register',
            uid: profile.uid,
            handle: profile.handle,
            displayName: profile.displayName,
            avatarUrl: profile.avatarUrl,
          })
        );
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(String(ev.data)) as Record<string, unknown>;
          for (const listener of rtcListenersRef.current) {
            listener(msg);
          }
          if (msg.type === 'rtc:call-invite') {
            setIncomingCall({
              roomId: String(msg.roomId || `call_${Date.now()}`),
              mode: msg.mode === 'audio' ? 'audio' : 'video',
              direction: 'incoming',
              engine: msg.engine === 'agora' ? 'agora' : 'webrtc',
              peer: {
                uid: String(msg.fromUid || ''),
                handle: String(msg.fromHandle || '@caller'),
                displayName: String(msg.fromName || 'Nexify Caller'),
                avatarUrl: String(msg.fromAvatar || '/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png'),
              },
            });
          } else if (msg.type === 'rtc:hangup') {
            setIncomingCall((prev) => (prev && prev.roomId === String(msg.roomId) ? null : prev));
          }
        } catch {
          // Ignore malformed WS message
        }
      };

      ws.onclose = () => {
        if (!closedByUs) {
          reconnectTimer = setTimeout(connectRtcWs, 3500);
        }
      };
    };

    connectRtcWs();
    return () => {
      closedByUs = true;
      if (reconnectTimer) clearTimeout(reconnectTimer);
      rtcWsRef.current?.close();
      rtcWsRef.current = null;
    };
  }, [profile?.uid, profile?.handle, profile?.displayName, profile?.avatarUrl]);

  const handleStartCall = (
    contact: CallTargetContact,
    mode: 'audio' | 'video',
    engine: 'webrtc' | 'agora' = 'webrtc',
    customRoomId?: string
  ) => {
    const roomId =
      customRoomId?.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64) ||
      `nx_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
    setActiveCall({
      roomId,
      mode,
      direction: 'outgoing',
      engine,
      peer: contact,
    });
  };

  const handleGoogleLogin = async (phoneInput: string) => {
    setAuthError(null);
    setAuthLoading(true);
    setPendingPhone(phoneInput);
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      captureDriveTokenFromCredential(cred);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment' ||
        code === 'auth/cancelled-popup-request'
      ) {
        try {
          await signInWithRedirect(auth, googleProvider);
          return;
        } catch {
          // Fall through to error message
        }
      }
      if (code === 'auth/unauthorized-domain') {
        setAuthError(
          'Google Sign-In is restricted on this preview URL. Tap below to explore and test Nexify immediately on this device.'
        );
      } else {
        setAuthError(err instanceof Error ? err.message : 'Google Sign-In failed. You can still test Nexify as a Guest.');
      }
    } finally {
      setAuthLoading(false);
    }
  };

  const handleCompleteOnboarding = async (accountType: 'creator' | 'business') => {
    if (!firebaseUser) {
      setProfile((prev) => {
        if (!prev) return prev;
        const next = { ...prev, accountType };
        try {
          localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      setShowOnboarding(false);
      showToast(`Welcome to Nexify! Your ${accountType} workspace is ready.`);
      return;
    }
    try {
      const batch = writeBatch(db);
      batch.update(doc(db, 'users', firebaseUser.uid), {
        accountType,
        updatedAt: serverTimestamp(),
      });
      batch.update(doc(db, 'users', firebaseUser.uid, 'private', 'info'), {
        onboardingCompleted: true,
        updatedAt: serverTimestamp(),
      });
      await batch.commit();
      setShowOnboarding(false);
      showToast(`Welcome to Nexify! Your ${accountType} workspace is ready.`);
    } catch (err) {
      if (isFirestoreNetworkError(err)) {
        setProfile((prev) => (prev ? { ...prev, accountType } : prev));
        setShowOnboarding(false);
        showToast('Saved locally — will sync when online.');
        return;
      }
      handleFirestoreError(err, OperationType.WRITE, `users/${firebaseUser.uid}`);
    }
  };

  const handleToggleLike = async (post: PostItem) => {
    if (!profile) return;
    const isLiked = likedPostIds.has(post.postId);
    const nextLiked = new Set(likedPostIds);
    if (isLiked) nextLiked.delete(post.postId);
    else nextLiked.add(post.postId);
    setLikedPostIds(nextLiked);

    if (post.isShowcase || post.isOnlineStream || post.isLocalTester || !firebaseUser) return;

    try {
      const batch = writeBatch(db);
      const likeRef = doc(db, 'posts', post.postId, 'likes', profile.uid);
      const postRef = doc(db, 'posts', post.postId);
      if (isLiked) {
        batch.delete(likeRef);
        batch.update(postRef, { likesCount: increment(-1), updatedAt: serverTimestamp() });
      } else {
        batch.set(likeRef, { userId: profile.uid, createdAt: serverTimestamp() });
        batch.update(postRef, { likesCount: increment(1), updatedAt: serverTimestamp() });
      }
      await batch.commit();
    } catch (err) {
      if (isFirestoreNetworkError(err)) {
        showToast('Offline — like saved locally.');
        return;
      }
      handleFirestoreError(err, OperationType.WRITE, `posts/${post.postId}/likes/${profile.uid}`);
    }
  };

  const handleToggleFollow = async (targetId: string, targetHandle: string) => {
    if (!profile || targetId === profile.uid) return;
    const isFollowing = followedIds.has(targetId);
    const next = new Set(followedIds);
    if (isFollowing) next.delete(targetId);
    else next.add(targetId);
    setFollowedIds(next);

    // Only write Firestore follow if target user exists in Firestore
    const targetExists = creators.some((c) => c.uid === targetId);
    if (!targetExists) {
      showToast(isFollowing ? `Unfollowed ${targetHandle}` : `Following ${targetHandle}`);
      return;
    }

    try {
      const followId = `${profile.uid}_${targetId}`;
      const batch = writeBatch(db);
      const followRef = doc(db, 'follows', followId);
      const targetRef = doc(db, 'users', targetId);
      if (isFollowing) {
        batch.delete(followRef);
        batch.update(targetRef, { followersCount: increment(-1), updatedAt: serverTimestamp() });
      } else {
        batch.set(followRef, {
          followId,
          followerId: profile.uid,
          targetId,
          createdAt: serverTimestamp(),
        });
        batch.update(targetRef, {
          followersCount: increment(1),
          customersCount: increment(1),
          updatedAt: serverTimestamp(),
        });
      }
      await batch.commit();
    } catch (err) {
      if (isFirestoreNetworkError(err)) {
        showToast('Offline — follow updated locally.');
        return;
      }
      handleFirestoreError(err, OperationType.WRITE, `follows/${profile.uid}_${targetId}`);
    }
  };

  const handleToggleSaveOffline = (post: PostItem) => {
    const next = new Set(savedOfflineIds);
    if (next.has(post.postId)) {
      next.delete(post.postId);
      showToast('Removed from offline cache');
    } else {
      next.add(post.postId);
      saveFeedToOfflineCache([post, ...savedPosts]);
      showToast('Saved for offline viewing');
    }
    setSavedOfflineIds(next);
  };

  const handleConfirmPayment = async (
    plan: CheckoutPlan,
    paymentMethod: PaymentMethodId,
    accountRef: string
  ) => {
    if (!profile) return;

    const resp = await fetch('/api/payments/checkout', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        planId: plan.planId,
        txType: plan.txType,
        paymentMethod,
        amountUsd: plan.amountUsd,
        payerId: profile.uid,
        payerEmail: firebaseUser?.email || privateInfo?.email || OWNER_SETTLEMENT_EMAIL,
        accountRef,
        recipientId: plan.recipientId || 'nexify_platform',
      }),
    });
    const receipt = await resp.json();
    if (!resp.ok || !receipt.ok) {
      throw new Error(receipt.error || 'Checkout failed');
    }

    if (receipt.redirectUrl) {
      setPaynowRedirectUrl(String(receipt.redirectUrl));
    }

    trackNexifyEvent('purchase', {
      currency: 'USD',
      value: plan.amountUsd,
      transaction_id: String(receipt.receiptId || ''),
      payment_type: paymentMethod,
    });

    const txId = String(receipt.receiptId).replace(/[^a-zA-Z0-9_-]/g, '_');

    if (!firebaseUser) {
      const localTx: TransactionItem = {
        txId,
        payerId: profile.uid,
        recipientId: plan.recipientId || 'nexify_platform',
        txType: plan.txType,
        planId: plan.planId,
        paymentMethod,
        amountUsd: plan.amountUsd,
        ownerSettlementEmail: OWNER_SETTLEMENT_EMAIL,
        status: receipt.redirectUrl ? 'pending' : 'settled',
      };
      setTransactions((prev) => [localTx, ...prev]);
      setProfile((prev) => {
        if (!prev) return prev;
        if (plan.planId === 'ads_10_pack') {
          return {
            ...prev,
            adCredits: prev.adCredits + 10,
            subscriptionTier: prev.subscriptionTier === 'free' ? 'ads_10' : prev.subscriptionTier,
          };
        }
        if (plan.planId === 'capcut_pro') return { ...prev, subscriptionTier: 'capcut_pro' };
        if (plan.planId === 'nexify_all') {
          return { ...prev, adCredits: prev.adCredits + 10, subscriptionTier: 'nexify_all' };
        }
        return prev;
      });
      if (checkoutState?.onPaid) {
        await checkoutState.onPaid();
      }
      showToast(
        receipt.redirectUrl
          ? 'Paynow checkout created — tap "Complete Paynow Payment" above.'
          : `Payment settled ($${plan.amountUsd.toFixed(2)}) — Thank you!`
      );
      return;
    }

    try {
      const batch = writeBatch(db);
      batch.set(doc(db, 'transactions', txId), {
        txId,
        payerId: profile.uid,
        payerEmail: firebaseUser.email || '',
        recipientId: plan.recipientId || 'nexify_platform',
        txType: plan.txType,
        planId: plan.planId,
        paymentMethod,
        amountUsd: plan.amountUsd,
        ownerSettlementEmail: OWNER_SETTLEMENT_EMAIL,
        status: 'settled',
        createdAt: serverTimestamp(),
      });

      const userRef = doc(db, 'users', profile.uid);
      if (plan.planId === 'ads_10_pack') {
        batch.update(userRef, {
          adCredits: increment(10),
          subscriptionTier: profile.subscriptionTier === 'free' ? 'ads_10' : profile.subscriptionTier,
          updatedAt: serverTimestamp(),
        });
      } else if (plan.planId === 'capcut_pro') {
        batch.update(userRef, {
          subscriptionTier: 'capcut_pro',
          updatedAt: serverTimestamp(),
        });
      } else if (plan.planId === 'nexify_all') {
        batch.update(userRef, {
          adCredits: increment(10),
          subscriptionTier: 'nexify_all',
          updatedAt: serverTimestamp(),
        });
      }

      await batch.commit();
      if (checkoutState?.onPaid) {
        await checkoutState.onPaid();
      }
      showToast(
        receipt.redirectUrl
          ? 'Paynow checkout initiated — open the Paynow link above to finish.'
          : `Payment settled ($${plan.amountUsd.toFixed(2)}) — Thank you!`
      );
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `transactions/${txId}`);
    }
  };

  const handlePublishPost = async (
    postPayload: Omit<
      PostItem,
      'postId' | 'likesCount' | 'commentsCount' | 'sharesCount' | 'viewsCount' | 'createdAt' | 'updatedAt'
    >,
    boostAmountUsd: number
  ) => {
    if (!profile) return;
    const postId = `post_${profile.uid.slice(0, 8)}_${Date.now()}`;

    const commitPost = async () => {
      if (!firebaseUser) {
        const localPost: PostItem = {
          ...postPayload,
          postId,
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          viewsCount: 0,
          isLocalTester: true,
        };
        setGuestPosts((prev) => {
          const next = [localPost, ...prev];
          try {
            localStorage.setItem(GUEST_POSTS_KEY, JSON.stringify(next.slice(0, 20)));
          } catch {
            // Ignore
          }
          return next;
        });
        setProfile((prev) => {
          if (!prev) return prev;
          const next: UserProfile = {
            ...prev,
            postsCount: prev.postsCount + 1,
            ...(postPayload.isAd
              ? prev.freeAdsUsed < 2
                ? { freeAdsUsed: prev.freeAdsUsed + 1 }
                : { adCredits: Math.max(0, prev.adCredits - 1) }
              : {}),
          };
          try {
            localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(next));
          } catch {
            // Ignore
          }
          return next;
        });
        showToast(postPayload.isAd ? 'Your Ad is live on this device!' : 'Published to For You feed!');
        setActiveTab('home');
        return;
      }

      try {
        const cleanPayload = Object.fromEntries(
          Object.entries(postPayload).filter(
            ([key, value]) =>
              value !== undefined &&
              key !== 'isShowcase' &&
              key !== 'isOnlineStream' &&
              key !== 'isLocalTester' &&
              key !== 'isPinned'
          )
        );
        const batch = writeBatch(db);
        batch.set(doc(db, 'posts', postId), {
          ...cleanPayload,
          postId,
          likesCount: 0,
          commentsCount: 0,
          sharesCount: 0,
          viewsCount: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });

        const userUpdates: Record<string, unknown> = {
          postsCount: increment(1),
          updatedAt: serverTimestamp(),
        };
        if (postPayload.isAd) {
          if (profile.freeAdsUsed < 2) {
            userUpdates.freeAdsUsed = increment(1);
          } else {
            userUpdates.adCredits = increment(-1);
          }
        }
        batch.update(doc(db, 'users', profile.uid), userUpdates);
        await batch.commit();
        showToast(postPayload.isAd ? 'Your Ad is live on Nexify!' : 'Published to For You feed!');
        setActiveTab('home');
      } catch (err) {
        if (isFirestoreNetworkError(err)) {
          const localPost: PostItem = {
            ...postPayload,
            postId,
            likesCount: 0,
            commentsCount: 0,
            sharesCount: 0,
            viewsCount: 0,
            isLocalTester: true,
          };
          setGuestPosts((prev) => [localPost, ...prev]);
          showToast('Saved locally — backend unreachable right now.');
          setActiveTab('home');
          return;
        }
        handleFirestoreError(err, OperationType.CREATE, `posts/${postId}`);
      }
    };

    if (boostAmountUsd > 0) {
      setCheckoutState({
        plan: {
          planId: `boost_${boostAmountUsd}`,
          title: 'Post Boost & Engagement Pack',
          description: `Boost for ${(postPayload.boostTargets || ['Views']).join(', ')}`,
          amountUsd: boostAmountUsd,
          txType: 'boost',
        },
        onPaid: commitPost,
      });
    } else {
      await commitPost();
    }
  };

  const handleSubmitOrder = async (
    orderPayload: Omit<OrderItem, 'orderId' | 'createdAt' | 'updatedAt' | 'status'>
  ) => {
    if (!profile) return;
    const orderId = `ord_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    try {
      const targetExists =
        Boolean(firebaseUser) &&
        allPosts.some(
          (p) => p.postId === orderPayload.postId && !p.isShowcase && !p.isOnlineStream && !p.isLocalTester
        );
      if (targetExists) {
        await setDoc(doc(db, 'orders', orderId), {
          ...orderPayload,
          orderId,
          status: 'pending',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      } else {
        setOrders((prev) => {
          const next = [
            {
              ...orderPayload,
              orderId,
              status: 'pending' as const,
            },
            ...prev,
          ];
          try {
            localStorage.setItem(GUEST_ORDERS_KEY, JSON.stringify(next));
          } catch {
            // Ignore
          }
          return next;
        });
      }
      showToast(`Your ${orderPayload.requestType} request has been sent!`);
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `orders/${orderId}`);
    }
  };

  const handleUpdateOrderStatus = async (orderId: string, status: 'confirmed' | 'completed') => {
    if (!firebaseUser) {
      setOrders((prev) => {
        const next = prev.map((o) => (o.orderId === orderId ? { ...o, status } : o));
        try {
          localStorage.setItem(GUEST_ORDERS_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      showToast(`Order marked ${status}`);
      return;
    }
    try {
      await updateDoc(doc(db, 'orders', orderId), {
        status,
        updatedAt: serverTimestamp(),
      });
      showToast(`Order marked ${status}`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `orders/${orderId}`);
    }
  };

  const handleClaimFunding = async (type: 'creator' | 'business') => {
    if (!profile) return;
    if (!firebaseUser) {
      setProfile((prev) => {
        if (!prev) return prev;
        const next = {
          ...prev,
          ...(type === 'creator'
            ? { creatorFundingUnlocked: true }
            : { businessFundingUnlocked: true }),
        };
        try {
          localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      showToast(`${type === 'creator' ? 'Creator' : 'Business'} Funding unlocked!`);
      return;
    }
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        ...(type === 'creator'
          ? { creatorFundingUnlocked: true }
          : { businessFundingUnlocked: true }),
        updatedAt: serverTimestamp(),
      });
      showToast(`${type === 'creator' ? 'Creator' : 'Business'} Funding unlocked!`);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
    }
  };

  const handleUpdateProfile = async (updates: Partial<UserProfile>) => {
    if (!profile) return;
    if (!firebaseUser) {
      setProfile((prev) => {
        if (!prev) return prev;
        const next = { ...prev, ...updates };
        try {
          localStorage.setItem(GUEST_PROFILE_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
      showToast('Profile saved on this device');
      return;
    }
    try {
      await updateDoc(doc(db, 'users', profile.uid), {
        ...updates,
        updatedAt: serverTimestamp(),
      });
      showToast('Profile synced across devices');
    } catch (err) {
      if (isFirestoreNetworkError(err)) {
        setProfile((prev) => {
          if (!prev) return prev;
          const next = { ...prev, ...updates };
          saveCachedAuthProfile(profile.uid, next);
          return next;
        });
        showToast('Profile saved locally — will sync when online.');
        return;
      }
      handleFirestoreError(err, OperationType.UPDATE, `users/${profile.uid}`);
    }
  };

  const handleSubmitBooking = async (
    bookingPayload: Omit<BookingItem, 'bookingId' | 'createdAt' | 'updatedAt' | 'status'>
  ) => {
    if (!profile) return;
    const bookingId = `bk_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const saveLocalBooking = () => {
      setBookings((prev) => {
        const next: BookingItem[] = [{ ...bookingPayload, bookingId, status: 'pending' }, ...prev];
        try {
          localStorage.setItem(GUEST_BOOKINGS_KEY, JSON.stringify(next));
        } catch {
          // Ignore
        }
        return next;
      });
    };

    if (!firebaseUser) {
      saveLocalBooking();
      showToast(`Reservation confirmed for ${bookingPayload.serviceTitle}`);
      return;
    }

    try {
      const cleanBooking = Object.fromEntries(
        Object.entries(bookingPayload).filter(([, value]) => value !== undefined)
      );
      await setDoc(doc(db, 'bookings', bookingId), {
        ...cleanBooking,
        bookingId,
        status: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      showToast(`Reservation confirmed for ${bookingPayload.serviceTitle}`);
    } catch (err) {
      if (isFirestoreNetworkError(err)) {
        saveLocalBooking();
        showToast('Reservation saved locally — will sync when online.');
        return;
      }
      handleFirestoreError(err, OperationType.CREATE, `bookings/${bookingId}`);
    }
  };

  const handleSendDirectMessage = async (recipient: { uid: string; handle: string }, text: string) => {
    if (!profile || !text.trim()) return;
    const cleanText = text.trim().slice(0, 500);
    const messageId = `dm_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
    const threadId = [profile.uid, recipient.uid].sort().join('_').replace(/[^a-zA-Z0-9_-]/g, '_');

    const saveLocalDm = () => {
      const localMsg: DirectMessageItem = {
        messageId,
        threadId,
        senderId: profile.uid,
        senderHandle: profile.handle,
        recipientId: recipient.uid,
        recipientHandle: recipient.handle,
        text: cleanText,
      };
      setDirectMessages((prev) => {
        const next = [...prev, localMsg];
        try {
          localStorage.setItem(GUEST_DMS_KEY, JSON.stringify(next.slice(-60)));
        } catch {
          // Ignore
        }
        return next;
      });
    };

    if (!firebaseUser) {
      saveLocalDm();
      return;
    }

    try {
      await setDoc(doc(db, 'directMessages', messageId), {
        messageId,
        threadId,
        senderId: profile.uid,
        senderHandle: profile.handle,
        recipientId: recipient.uid,
        recipientHandle: recipient.handle,
        text: cleanText,
        createdAt: serverTimestamp(),
      });
    } catch (err) {
      if (isFirestoreNetworkError(err)) {
        saveLocalDm();
        showToast('Message saved locally — offline mode.');
        return;
      }
      handleFirestoreError(err, OperationType.CREATE, `directMessages/${messageId}`);
    }
  };

  const handleLaunchAlibabaAsAd = (item: AlibabaProductItem) => {
    setImportedStudioMedia({
      url: item.imageUrl,
      mediaType: 'image',
      title: `${item.title} · $${item.unitPriceUsd.toFixed(2)} (${item.minOrder})`,
    });
    setCreateInitialMode('edit');
    setShowCreateModal(true);
  };

  const handleMarkNotificationRead = async (notifId: string) => {
    if (!firebaseUser) {
      setNotifications((prev) => prev.map((n) => (n.notifId === notifId ? { ...n, read: true } : n)));
      return;
    }
    try {
      await updateDoc(doc(db, 'notifications', notifId), { read: true });
    } catch (err) {
      if (isFirestoreNetworkError(err)) {
        setNotifications((prev) => prev.map((n) => (n.notifId === notifId ? { ...n, read: true } : n)));
        return;
      }
      handleFirestoreError(err, OperationType.UPDATE, `notifications/${notifId}`);
    }
  };

  const handleSignOutOrSwitch = async () => {
    setIsGuestMode(false);
    setProfile(null);
    setPrivateInfo(null);
    if (firebaseUser) {
      await signOutCleanly();
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen nx-crimson-bg flex flex-col items-center justify-center text-white gap-4">
        <img
          src="/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png"
          alt="Nexify"
          className="w-16 h-16 rounded-2xl animate-pulse"
          referrerPolicy="no-referrer"
        />
        <p className="text-xs text-white/70">Syncing Nexify...</p>
      </div>
    );
  }

  if ((!firebaseUser && !isGuestMode) || !profile) {
    return (
      <>
        <LoginScreen
          deviceContext={deviceContext}
          onGoogleLogin={handleGoogleLogin}
          onEnterTesterMode={enterTesterMode}
          onOpenInstall={handleTriggerInstall}
          loading={authLoading}
          errorMsg={authError}
        />
        <DeveloperHandoffModal
          isOpen={showDeveloperHandoff}
          onClose={() => setShowDeveloperHandoff(false)}
          appUrl={publicAppUrl}
        />
        <InstallAppModal
          isOpen={showInstallModal}
          onClose={() => setShowInstallModal(false)}
          publicAppUrl={publicAppUrl}
        />
      </>
    );
  }

  const appShareUrl = publicAppUrl;

  return (
    <div
      className={`min-h-screen w-full transition-colors duration-200 ${
        darkMode ? 'nx-crimson-bg text-white' : 'bg-[#f6f3f8] text-[#140c1c]'
      } lg:flex`}
    >
      {/* Desktop Left Navigation Sidebar (keeps 1440px desktop balanced & airy) */}
      <aside
        className={`hidden lg:flex flex-col w-64 shrink-0 border-r p-5 justify-between sticky top-0 h-screen ${
          darkMode
            ? 'border-white/10 bg-black/35 nx-glass text-white'
            : 'border-black/10 bg-white/90 nx-glass text-[#140c1c]'
        }`}
      >
        <div className="space-y-6">
          <div className="flex items-center gap-3 px-1">
            <img
              src="/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png"
              alt="Nexify"
              className="w-10 h-10 rounded-xl object-cover"
              referrerPolicy="no-referrer"
            />
            <div>
              <div className="text-xl font-extrabold font-display tracking-tight">Nexify</div>
              <div className={`text-[11px] ${darkMode ? 'text-pink-300' : 'text-pink-600 font-medium'}`}>
                {deviceContext.locationLabel}
              </div>
            </div>
          </div>

          <nav className="space-y-1.5">
            {(
              [
                { id: 'home', label: 'For You', icon: Home },
                { id: 'network', label: 'Explore & Search', icon: Compass },
                { id: 'live', label: 'Live Studio', icon: Radio },
                { id: 'market', label: 'Market & Earn', icon: ShoppingBag },
                { id: 'alerts', label: `Alerts${unreadAlertsCount ? ` (${unreadAlertsCount})` : ''}`, icon: Bell },
                { id: 'profile', label: 'Profile', icon: User },
                { id: 'settings', label: 'Settings', icon: SettingsIcon },
              ] as const
            ).map((item) => {
              const Icon = item.icon;
              const active = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-semibold transition ${
                    active
                      ? 'bg-gradient-to-r from-pink-600 to-violet-600 text-white'
                      : darkMode
                      ? 'text-white/75 hover:bg-white/10 hover:text-white'
                      : 'text-[#3c2d49] hover:bg-black/5 hover:text-[#140c1c]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => {
              setCreateInitialMode('camera');
              setShowCreateModal(true);
            }}
            className={`w-full py-3 rounded-2xl font-bold text-sm flex items-center justify-center gap-2 transition ${
              darkMode ? 'bg-white text-black hover:bg-white/90' : 'bg-[#140c1c] text-white hover:bg-[#251734]'
            }`}
          >
            <Plus className="w-4 h-4" />
            Create Video / Ad
          </button>
          <button
            type="button"
            onClick={() => setShowUniversalSearch(true)}
            className={`w-full py-2.5 px-3 rounded-xl text-xs font-semibold flex items-center justify-center gap-2 transition ${
              darkMode ? 'bg-white/10 hover:bg-white/15' : 'bg-black/5 hover:bg-black/10 text-[#140c1c]'
            }`}
          >
            <Search className="w-3.5 h-3.5 text-pink-500" />
            Universal Search
          </button>
        </div>

        <div className={`space-y-2 pt-4 border-t ${darkMode ? 'border-white/10' : 'border-black/10'}`}>
          {!isInstalled && (
            <button
              type="button"
              onClick={handleTriggerInstall}
              className={`w-full py-2.5 px-3 rounded-xl bg-pink-600/15 border border-pink-500/40 hover:bg-pink-600/25 text-xs font-semibold flex items-center justify-center gap-2 transition ${
                darkMode ? 'text-pink-200' : 'text-pink-700'
              }`}
            >
              <Download className="w-3.5 h-3.5" />
              Install Nexify App
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowDeveloperHandoff(true)}
            className={`w-full py-2.5 px-3 rounded-xl bg-emerald-500/15 border border-emerald-500/35 hover:bg-emerald-500/25 text-xs font-semibold flex items-center justify-center gap-2 ${
              darkMode ? 'text-emerald-200' : 'text-emerald-700'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            Share to Developers
          </button>
          <button
            type="button"
            onClick={() => setShareState({ title: 'Join me on Nexify!', url: appShareUrl })}
            className={`w-full py-2.5 px-3 rounded-xl text-xs font-medium flex items-center justify-center gap-2 ${
              darkMode ? 'bg-white/5 hover:bg-white/10' : 'bg-black/5 hover:bg-black/10 text-[#140c1c]'
            }`}
          >
            <Share2 className="w-3.5 h-3.5" />
            Share App Link
          </button>
        </div>
      </aside>

      {/* Main Content Area */}
      <main className={`flex-1 min-w-0 relative ${!darkMode && activeTab !== 'home' ? 'nx-light-adapt' : ''}`}>
        {!isOnline && (
          <div className="sticky top-0 z-40 bg-amber-500 text-black px-4 py-1.5 text-xs font-semibold flex items-center justify-center gap-2">
            <WifiOff className="w-3.5 h-3.5" />
            Offline Mode — Viewing cached Nexify feed & saved videos
          </div>
        )}

        {gmpQuotaExceeded && !gmpQuotaDismissed && (
          <div
            role="status"
            className="sticky top-0 z-50 bg-amber-950/95 border-b border-amber-400/50 text-amber-100 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2"
          >
            <span>
              The demo Google Maps API key has reached its request limit. To continue uninterrupted, you can upgrade to your own Google Maps API key in Settings → Secrets.{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-bold text-amber-300"
              >
                Learn more
              </a>
            </span>
            <button
              type="button"
              onClick={() => setGmpQuotaDismissed(true)}
              className="px-2.5 py-1 rounded bg-amber-400/20 hover:bg-amber-400/30 text-amber-100 font-semibold"
            >
              Dismiss
            </button>
          </div>
        )}

        {paynowRedirectUrl && (
          <div className="sticky top-0 z-50 bg-emerald-950/95 border-b border-emerald-400/50 text-emerald-100 px-4 py-2 text-xs flex flex-wrap items-center justify-between gap-2">
            <span>Paynow checkout session created. Continue on Paynow to authorize your payment:</span>
            <div className="flex items-center gap-2">
              <a
                href={paynowRedirectUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-1 rounded-full bg-emerald-400 text-black font-bold"
              >
                Complete Paynow Payment
              </a>
              <button
                type="button"
                onClick={() => setPaynowRedirectUrl(null)}
                className="px-2 py-1 rounded bg-white/10 text-white/80"
              >
                Close
              </button>
            </div>
          </div>
        )}

        {toastMsg && (
          <div className="fixed top-4 right-4 z-50 rounded-2xl bg-[#180d22] border border-pink-500/40 px-4 py-3 text-xs font-semibold text-white shadow-xl">
            {toastMsg}
          </div>
        )}

        {activeTab === 'home' && (
          <ForYouFeed
            posts={allPosts}
            currentUser={profile}
            followedIds={followedIds}
            likedPostIds={likedPostIds}
            savedOfflineIds={savedOfflineIds}
            selectedCategory={selectedFeedCategory}
            onSelectCategory={setSelectedFeedCategory}
            focusPostId={focusFeedPostId}
            onToggleLike={handleToggleLike}
            onToggleFollow={handleToggleFollow}
            onToggleSaveOffline={handleToggleSaveOffline}
            onSharePost={(post) => {
              setShareState({
                title: `${post.authorHandle}: ${post.caption.slice(0, 80)}`,
                url: `${appShareUrl}?post=${post.postId}`,
              });
              if (!post.isShowcase && !post.isOnlineStream && !post.isLocalTester && firebaseUser) {
                updateDoc(doc(db, 'posts', post.postId), {
                  sharesCount: increment(1),
                  updatedAt: serverTimestamp(),
                }).catch(() => {});
              }
            }}
            onOpenSearch={() => {
              setSearchInitialQuery('');
              setShowUniversalSearch(true);
            }}
            onGoToLive={() => setActiveTab('live')}
            onGoToMarket={() => setActiveTab('market')}
            onGoToNetwork={() => setActiveTab('network')}
            onOpenCreateStudio={() => {
              setCreateInitialMode('create');
              setShowCreateModal(true);
            }}
            onLoadMoreVideos={loadMoreOnlineVideos}
            loadingMoreVideos={loadingMoreVideos}
            onOpenCheckout={(plan) => setCheckoutState({ plan })}
            onBoostPost={(post) =>
              setCheckoutState({
                plan: {
                  planId: 'boost_3',
                  title: `Boost ${post.authorHandle}'s Post`,
                  description: 'Boost for more Views, Followers, Comments, Shares & Buyers.',
                  amountUsd: 3.0,
                  txType: 'boost',
                },
                onPaid: async () => {
                  if (!post.isShowcase && !post.isOnlineStream && !post.isLocalTester && firebaseUser) {
                    await updateDoc(doc(db, 'posts', post.postId), {
                      boostLevel: increment(1),
                      updatedAt: serverTimestamp(),
                    });
                  } else if (post.isLocalTester) {
                    setGuestPosts((prev) =>
                      prev.map((p) => (p.postId === post.postId ? { ...p, boostLevel: p.boostLevel + 1 } : p))
                    );
                  }
                },
              })
            }
            onSubmitOrder={handleSubmitOrder}
            dataSaver={dataSaver}
          />
        )}

        {activeTab === 'network' && (
          <NetworkExploreView
            posts={allPosts}
            creators={creators}
            currentUser={profile}
            deviceContext={deviceContext}
            onSelectCategoryInFeed={(cat: NexifyCategory) => {
              setSelectedFeedCategory(cat);
              setFocusFeedPostId(null);
              setActiveTab('home');
            }}
            onSelectPostInFeed={(post) => {
              setSelectedFeedCategory('All');
              setFocusFeedPostId(post.postId);
              setActiveTab('home');
            }}
            onOpenCreate={(mode) => {
              setCreateInitialMode(mode);
              setShowCreateModal(true);
            }}
            onOpenMarket={() => {
              setMarketSubTab('market');
              setActiveTab('market');
            }}
            onFollowCreator={handleToggleFollow}
            followedIds={followedIds}
          />
        )}

        {activeTab === 'live' && (
          <LiveStudioView
            currentUser={profile}
            liveStreams={liveStreams}
            onUpdateServiceBio={(serviceBio) => handleUpdateProfile({ serviceBio })}
            onSwitchToCreate={(mode) => {
              setCreateInitialMode(mode);
              setShowCreateModal(true);
            }}
            onOpenCheckout={(plan, onPaid) => setCheckoutState({ plan, onPaid })}
          />
        )}

        {activeTab === 'market' && (
          <MarketEarnView
            currentUser={profile}
            userEmail={firebaseUser?.email || ''}
            posts={allPosts}
            orders={orders}
            bookings={bookings}
            transactions={transactions}
            activeSubTab={marketSubTab}
            onChangeSubTab={setMarketSubTab}
            onOpenCheckout={(plan) => setCheckoutState({ plan })}
            onSubmitOrder={handleSubmitOrder}
            onSubmitBooking={handleSubmitBooking}
            onLaunchAlibabaAsAd={handleLaunchAlibabaAsAd}
            onOpenCreateJobAd={() => {
              setCreateInitialMode('create');
              setShowCreateModal(true);
            }}
            onClaimFunding={handleClaimFunding}
            onUpdateOrderStatus={handleUpdateOrderStatus}
          />
        )}

        {activeTab === 'alerts' && (
          <AlertsView
            currentUser={profile}
            creators={creators}
            followedIds={followedIds}
            notifications={notifications}
            directMessages={directMessages}
            onMarkRead={handleMarkNotificationRead}
            onSendMessage={handleSendDirectMessage}
            onFollowCreator={handleToggleFollow}
            onStartCall={handleStartCall}
            onOpenSettings={() => setActiveTab('settings')}
          />
        )}

        {activeTab === 'profile' && (
          <ProfileView
            profile={profile}
            privateInfo={privateInfo}
            deviceContext={deviceContext}
            myPosts={myPosts}
            savedPosts={savedPosts}
            likedPosts={allPosts.filter((p) => likedPostIds.has(p.postId))}
            onUpdateProfile={handleUpdateProfile}
            onOpenSettings={() => setActiveTab('settings')}
            onShareProfile={() =>
              setShareState({
                title: `Follow ${profile.handle} on Nexify`,
                url: `${appShareUrl}?u=${encodeURIComponent(profile.handle)}`,
              })
            }
            onOpenCreate={(mode) => {
              setCreateInitialMode(mode);
              setShowCreateModal(true);
            }}
            onOpenLive={() => setActiveTab('live')}
            onOpenMarket={() => {
              setMarketSubTab('market');
              setActiveTab('market');
            }}
            onOpenInsights={() => setActiveTab('network')}
            onOpenDeveloperHandoff={() => setShowDeveloperHandoff(true)}
            onOpenGoogleDrive={() => setDriveModalOpen(true)}
            onOpenInstall={handleTriggerInstall}
            onOpenPost={(post) => {
              setSelectedFeedCategory('All');
              setFocusFeedPostId(post.postId);
              setActiveTab('home');
            }}
            onSignOut={handleSignOutOrSwitch}
          />
        )}

        {activeTab === 'settings' && (
          <SettingsView
            profile={profile}
            deviceContext={deviceContext}
            darkMode={darkMode}
            onToggleDarkMode={() => {
              const next = !darkMode;
              setDarkMode(next);
              handleUpdateProfile({ themePreference: next ? 'dark' : 'light' });
            }}
            accentTheme={accentTheme}
            onChangeAccentTheme={(theme) => {
              setAccentTheme(theme);
              handleUpdateProfile({ accentTheme: theme });
            }}
            dataSaver={dataSaver}
            onToggleDataSaver={() => setDataSaver((d) => !d)}
            onOpenSubscriptions={() => {
              setMarketSubTab('earn');
              setActiveTab('market');
            }}
            onOpenWelcomeTour={() => setShowOnboarding(true)}
            onOpenShareApp={() => setShareState({ title: 'Join me on Nexify!', url: appShareUrl })}
            onOpenDeveloperHandoff={() => setShowDeveloperHandoff(true)}
            onOpenGoogleDrive={() => setDriveModalOpen(true)}
            onOpenVoiceAssistant={() => setVoiceAssistantOpen(true)}
            onOpenInstall={handleTriggerInstall}
            onSignOut={handleSignOutOrSwitch}
            onBack={() => setActiveTab('profile')}
          />
        )}

        {/* Mobile Floating Frosted Glass 5-Button Dock matching Screenshot 1 (Home | Search | Create | Alerts | Profile) */}
        <nav
          className={`lg:hidden fixed bottom-3 left-3 right-3 z-30 h-16 rounded-full nx-glass border px-2.5 flex items-center justify-around shadow-2xl ${
            darkMode
              ? 'bg-white/15 border-white/25'
              : 'bg-[#1a0d24]/88 border-black/20'
          }`}
        >
          <button
            type="button"
            onClick={() => setActiveTab('home')}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition ${
              activeTab === 'home'
                ? 'bg-white text-[#140c1c] shadow-lg'
                : 'bg-white/10 text-white/85 hover:bg-white/20'
            }`}
            aria-label="For You Feed"
          >
            <Home className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setSearchInitialQuery('');
              setShowUniversalSearch(true);
            }}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition ${
              showUniversalSearch || activeTab === 'network'
                ? 'bg-[#e6248e] text-white shadow-lg shadow-pink-600/30'
                : 'bg-white/10 text-white/85 hover:bg-white/20'
            }`}
            aria-label="Universal Search"
          >
            <Search className="w-5 h-5" />
          </button>

          <button
            type="button"
            onClick={() => {
              setCreateInitialMode('camera');
              setShowCreateModal(true);
            }}
            className="w-12 h-12 rounded-full bg-white text-[#140c1c] flex items-center justify-center shadow-lg active:scale-95 transition"
            aria-label="Create Video or Ad"
          >
            <Plus className="w-6 h-6" />
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('alerts')}
            className={`relative w-11 h-11 rounded-full flex items-center justify-center transition ${
              activeTab === 'alerts'
                ? 'bg-[#e6248e] text-white shadow-lg shadow-pink-600/30'
                : 'bg-white/10 text-white/85 hover:bg-white/20'
            }`}
            aria-label="Alerts and Inbox"
          >
            <Bell className="w-5 h-5" />
            {unreadAlertsCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-500" />
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('profile')}
            className={`w-11 h-11 rounded-full flex items-center justify-center transition ${
              activeTab === 'profile' || activeTab === 'settings' || activeTab === 'market' || activeTab === 'live'
                ? 'bg-white text-[#140c1c] shadow-lg'
                : 'bg-white/10 text-white/85 hover:bg-white/20'
            }`}
            aria-label="Profile"
          >
            <User className="w-5 h-5" />
          </button>
        </nav>
      </main>

      {/* Modals */}
      {showOnboarding && (
        <OnboardingTour profile={profile} onComplete={handleCompleteOnboarding} />
      )}

      <CreateEditorModal
        isOpen={showCreateModal}
        initialMode={createInitialMode}
        importedMedia={importedStudioMedia}
        onClearImportedMedia={() => setImportedStudioMedia(null)}
        onClose={() => setShowCreateModal(false)}
        onSwitchToLive={() => {
          setShowCreateModal(false);
          setActiveTab('live');
        }}
        onOpenGoogleDrive={() => setDriveModalOpen(true)}
        currentUser={profile}
        deviceContext={deviceContext}
        onPublishPost={handlePublishPost}
        onOpenCheckout={(plan) => setCheckoutState({ plan })}
      />

      <UniversalSearchModal
        isOpen={showUniversalSearch}
        onClose={() => setShowUniversalSearch(false)}
        initialQuery={searchInitialQuery}
        posts={allPosts}
        creators={creators}
        liveStreams={liveStreams}
        followedIds={followedIds}
        onFollowCreator={handleToggleFollow}
        onSelectPost={(post) => {
          setSelectedFeedCategory('All');
          setFocusFeedPostId(post.postId);
          setActiveTab('home');
        }}
        onSelectCategory={(cat) => {
          setSelectedFeedCategory(cat);
          setFocusFeedPostId(null);
          setActiveTab('home');
        }}
        onOpenLive={() => setActiveTab('live')}
      />

      <DeveloperHandoffModal
        isOpen={showDeveloperHandoff}
        onClose={() => setShowDeveloperHandoff(false)}
        appUrl={appShareUrl}
      />

      <SubscriptionCheckoutModal
        plan={checkoutState?.plan || null}
        onClose={() => setCheckoutState(null)}
        onConfirmPayment={handleConfirmPayment}
      />

      <ShareModal
        isOpen={!!shareState}
        onClose={() => setShareState(null)}
        title={shareState?.title || 'Join Nexify'}
        shareUrl={shareState?.url || appShareUrl}
        onOpenDeveloperHandoff={() => setShowDeveloperHandoff(true)}
      />

      <InstallAppModal
        isOpen={showInstallModal}
        onClose={() => setShowInstallModal(false)}
        publicAppUrl={appShareUrl}
      />

      <GoogleDriveModal
        isOpen={driveModalOpen}
        onClose={() => setDriveModalOpen(false)}
        profile={profile}
        posts={myPosts}
        onImportMediaToCreate={(url, mediaType, title) => {
          setImportedStudioMedia({ url, mediaType, title });
          setDriveModalOpen(false);
          setCreateInitialMode('edit');
          setShowCreateModal(true);
        }}
      />

      <AiVoiceAssistant
        externalOpen={voiceAssistantOpen}
        onExternalClose={() => setVoiceAssistantOpen(false)}
        onNavigateTab={(tab) => setActiveTab(tab)}
        onOpenMarketSection={(section) => {
          setMarketSubTab(section);
          setActiveTab('market');
        }}
        onSearchQuery={(q) => {
          setSearchInitialQuery(q);
          setShowUniversalSearch(true);
        }}
        onOpenGoogleDrive={() => setDriveModalOpen(true)}
        onOpenCreateStudio={() => {
          setCreateInitialMode('create');
          setShowCreateModal(true);
        }}
        onOpenLiveStudio={() => setActiveTab('live')}
      />

      {/* Real-Time Incoming Call Banner */}
      {incomingCall && !activeCall && (
        <div className="fixed top-4 left-1/2 -translate-x-1/2 z-[65] w-[92%] max-w-md rounded-3xl bg-[#1a0b26]/95 nx-glass border border-pink-500/50 p-4 text-white shadow-2xl flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <img
              src={incomingCall.peer.avatarUrl}
              alt={incomingCall.peer.displayName}
              className="w-11 h-11 rounded-full object-cover border-2 border-pink-400 shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <div className="text-xs font-bold text-pink-300 uppercase">
                Incoming {incomingCall.mode} Call ({incomingCall.engine === 'agora' ? 'Agora' : 'WebRTC'})
              </div>
              <div className="text-sm font-bold truncate">{incomingCall.peer.displayName}</div>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                sendRtcSignal({
                  type: 'rtc:call-reject',
                  roomId: incomingCall.roomId,
                  targetUid: incomingCall.peer.uid,
                });
                setIncomingCall(null);
              }}
              className="w-10 h-10 rounded-full bg-rose-600 flex items-center justify-center"
              aria-label="Decline call"
            >
              <PhoneOff className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                sendRtcSignal({
                  type: 'rtc:call-accept',
                  roomId: incomingCall.roomId,
                  targetUid: incomingCall.peer.uid,
                });
                setActiveCall(incomingCall);
                setIncomingCall(null);
              }}
              className="w-10 h-10 rounded-full bg-emerald-500 text-black flex items-center justify-center"
              aria-label="Accept call"
            >
              {incomingCall.mode === 'video' ? <Video className="w-4 h-4" /> : <Phone className="w-4 h-4" />}
            </button>
          </div>
        </div>
      )}

      <CallStudioModal
        session={activeCall}
        currentUser={profile}
        publicAppUrl={appShareUrl}
        sendRtcSignal={sendRtcSignal}
        subscribeRtcSignal={subscribeRtcSignal}
        onClose={() => setActiveCall(null)}
      />
    </div>
  );
}
