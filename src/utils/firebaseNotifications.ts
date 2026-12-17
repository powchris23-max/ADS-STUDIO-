import { doc, serverTimestamp, updateDoc } from 'firebase/firestore';
import { getMessaging, getToken, isSupported, onMessage } from 'firebase/messaging';
import { auth, db, firebaseApp } from '../firebase';

export async function enableFirebasePushNotifications(uid?: string): Promise<{
  permission: NotificationPermission | 'unsupported';
  fcmToken: string | null;
  supported: boolean;
}> {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return { permission: 'unsupported', fcmToken: null, supported: false };
  }

  const permission = await Notification.requestPermission();
  if (permission !== 'granted') {
    return { permission, fcmToken: null, supported: true };
  }

  let fcmToken: string | null = null;
  let fcmSupported = false;

  try {
    fcmSupported = await isSupported();
    if (fcmSupported && 'serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
        scope: '/firebase-cloud-messaging-push-scope',
      });
      const messaging = getMessaging(firebaseApp);
      const vapidKey = import.meta.env.VITE_FIREBASE_VAPID_KEY as string | undefined;
      fcmToken = await getToken(messaging, {
        ...(vapidKey ? { vapidKey } : {}),
        serviceWorkerRegistration: registration,
      });

      if (fcmToken && uid && auth.currentUser?.uid === uid) {
        await updateDoc(doc(db, 'users', uid, 'private', 'info'), {
          fcmToken: fcmToken.slice(0, 500),
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }
    }
  } catch {
    // Web Notification API remains active even when browser blocks SW push or VAPID key is unset
  }

  return { permission, fcmToken, supported: fcmSupported };
}

export async function subscribeForegroundFirebaseMessages(
  onReceive: (payload: { title: string; body: string }) => void
): Promise<() => void> {
  try {
    const supported = await isSupported();
    if (!supported) return () => {};
    const messaging = getMessaging(firebaseApp);
    return onMessage(messaging, (msg) => {
      const title = msg.notification?.title || 'Nexify';
      const body = msg.notification?.body || 'New activity in your Nexify account.';
      onReceive({ title, body });
    });
  } catch {
    return () => {};
  }
}

export function showBrowserNotification(title: string, body: string, tag?: string): void {
  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;
  try {
    new Notification(title, {
      body,
      icon: '/icon.svg',
      tag,
    });
  } catch {
    // Ignore restricted notification environments
  }
}
