import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  type UserCredential,
} from 'firebase/auth';
import {
  doc,
  type Firestore,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
} from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import { getAnalytics, isSupported as isAnalyticsSupported, logEvent as fbLogEvent, type Analytics } from 'firebase/analytics';
import { getPerformance } from 'firebase/performance';
import { fetchAndActivate, getRemoteConfig, getValue, type RemoteConfig } from 'firebase/remote-config';
import { initializeAppCheck, ReCaptchaV3Provider } from 'firebase/app-check';
import firebaseConfig from '../firebase-applet-config.json';

export const firebaseApp = initializeApp(firebaseConfig);

const configuredDatabaseId = (firebaseConfig as { firestoreDatabaseId?: string }).firestoreDatabaseId;

function createFirestoreInstance(): Firestore {
  try {
    return initializeFirestore(
      firebaseApp,
      {
        experimentalForceLongPolling: true,
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      configuredDatabaseId
    );
  } catch {
    try {
      return initializeFirestore(
        firebaseApp,
        {
          experimentalForceLongPolling: true,
          localCache: memoryLocalCache(),
        },
        configuredDatabaseId
      );
    } catch {
      return configuredDatabaseId ? getFirestore(firebaseApp, configuredDatabaseId) : getFirestore(firebaseApp);
    }
  }
}

export const db = createFirestoreInstance();
export const auth = getAuth(firebaseApp);
export const storage = getStorage(firebaseApp);
export const FIREBASE_PROJECT_ID = firebaseConfig.projectId;
export const FIRESTORE_DATABASE_ID = configuredDatabaseId || '(default)';
export const FIREBASE_STORAGE_BUCKET = firebaseConfig.storageBucket;
export const FIREBASE_MESSAGING_SENDER_ID = firebaseConfig.messagingSenderId;

// Firebase Analytics, Performance Monitoring, Remote Config & App Check
let analyticsInstance: Analytics | null = null;
let remoteConfigInstance: RemoteConfig | null = null;
export let firebasePerformanceActive = false;
export let firebaseAppCheckActive = false;

if (typeof window !== 'undefined') {
  isAnalyticsSupported()
    .then((supported) => {
      if (supported && firebaseConfig.measurementId) {
        analyticsInstance = getAnalytics(firebaseApp);
      }
    })
    .catch(() => {});

  try {
    getPerformance(firebaseApp);
    firebasePerformanceActive = true;
  } catch {
    firebasePerformanceActive = false;
  }

  try {
    remoteConfigInstance = getRemoteConfig(firebaseApp);
    remoteConfigInstance.settings.minimumFetchIntervalMillis = 300_000;
    remoteConfigInstance.defaultConfig = {
      ad_pack_price_usd: 1.0,
      enable_live_gifts: true,
      enable_admob_slots: true,
      feed_page_size: 12,
    };
    fetchAndActivate(remoteConfigInstance).catch(() => {});
  } catch {
    remoteConfigInstance = null;
  }

  const appCheckSiteKey = (import.meta.env.VITE_FIREBASE_APP_CHECK_SITE_KEY || '').trim();
  if (appCheckSiteKey) {
    try {
      initializeAppCheck(firebaseApp, {
        provider: new ReCaptchaV3Provider(appCheckSiteKey),
        isTokenAutoRefreshEnabled: true,
      });
      firebaseAppCheckActive = true;
    } catch {
      firebaseAppCheckActive = false;
    }
  }
}

export function trackNexifyEvent(eventName: string, params?: Record<string, string | number | boolean>) {
  try {
    if (analyticsInstance) {
      fbLogEvent(analyticsInstance, eventName, params);
    }
  } catch {
    // Ignore analytics rejection
  }
  fetch('/api/analytics/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ eventName, params: params || {}, timestamp: new Date().toISOString() }),
  }).catch(() => {});
}

export function getRemoteConfigNumber(key: string, fallback: number): number {
  if (!remoteConfigInstance) return fallback;
  try {
    const val = getValue(remoteConfigInstance, key).asNumber();
    return Number.isFinite(val) && val > 0 ? val : fallback;
  } catch {
    return fallback;
  }
}

export const googleProvider = new GoogleAuthProvider();
googleProvider.addScope('https://www.googleapis.com/auth/drive.readonly');
googleProvider.addScope('https://www.googleapis.com/auth/drive.file');
googleProvider.setCustomParameters({
  prompt: 'select_account',
});

// In-memory-only Google Drive OAuth access token (never stored in localStorage/sessionStorage)
let inMemoryDriveAccessToken: string | null = null;

export function getDriveAccessToken(): string | null {
  return inMemoryDriveAccessToken;
}

export function setDriveAccessToken(token: string | null): void {
  inMemoryDriveAccessToken = token;
}

export function captureDriveTokenFromCredential(result: UserCredential | null | undefined): string | null {
  if (!result) return null;
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    inMemoryDriveAccessToken = credential.accessToken;
    return credential.accessToken;
  }
  return null;
}

export async function connectGoogleDriveWithPopup(): Promise<string> {
  const driveProvider = new GoogleAuthProvider();
  driveProvider.addScope('https://www.googleapis.com/auth/drive.readonly');
  driveProvider.addScope('https://www.googleapis.com/auth/drive.file');
  driveProvider.setCustomParameters({
    prompt: 'consent select_account',
  });
  const result = await signInWithPopup(auth, driveProvider);
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Google Drive access token was not granted. Please approve Google Drive access.');
  }
  inMemoryDriveAccessToken = credential.accessToken;
  return credential.accessToken;
}

export async function signOutCleanly(): Promise<void> {
  inMemoryDriveAccessToken = null;
  await firebaseSignOut(auth);
}

export const OWNER_SETTLEMENT_EMAIL = 'powchris23@gmail.com';

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isFirestoreNetworkError(error: unknown): boolean {
  if (!error) return false;
  const code = (error as { code?: string })?.code || '';
  const message = error instanceof Error ? error.message : String(error);
  return (
    code === 'unavailable' ||
    /client is offline|unavailable|could not reach cloud firestore|failed to fetch|network/i.test(message)
  );
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error:', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export async function testFirestoreConnection(): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return false;
  }
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    return true;
  } catch (error) {
    if (isFirestoreNetworkError(error)) {
      console.warn('Firestore backend temporarily unreachable; operating with offline cache.');
      return false;
    }
    return true;
  }
}
