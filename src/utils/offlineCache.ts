import type { PostItem } from '../types/nexify';

const DB_NAME = 'nexify-offline-store';
const DB_VERSION = 1;
const FEED_STORE = 'feedPosts';
const MEDIA_STORE = 'mediaBlobs';

function openOfflineDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(FEED_STORE)) {
        db.createObjectStore(FEED_STORE, { keyPath: 'postId' });
      }
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        db.createObjectStore(MEDIA_STORE, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveFeedToOfflineCache(posts: PostItem[]): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openOfflineDB();
    const tx = db.transaction(FEED_STORE, 'readwrite');
    const store = tx.objectStore(FEED_STORE);
    for (const post of posts.slice(0, 40)) {
      store.put({
        ...post,
        createdAt: undefined,
        updatedAt: undefined,
      });
    }
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // Ignore storage quota restrictions
  }
}

export async function loadFeedFromOfflineCache(): Promise<PostItem[]> {
  if (typeof indexedDB === 'undefined') return [];
  try {
    const db = await openOfflineDB();
    const tx = db.transaction(FEED_STORE, 'readonly');
    const store = tx.objectStore(FEED_STORE);
    return await new Promise<PostItem[]>((resolve) => {
      const req = store.getAll();
      req.onsuccess = () => resolve((req.result as PostItem[]) || []);
      req.onerror = () => resolve([]);
    });
  } catch {
    return [];
  }
}

export async function saveMediaBlob(id: string, blob: Blob): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDB();
  const tx = db.transaction(MEDIA_STORE, 'readwrite');
  tx.objectStore(MEDIA_STORE).put({ id, blob, savedAt: Date.now() });
  await new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function loadMediaBlobUrl(id: string): Promise<string | null> {
  if (typeof indexedDB === 'undefined') return null;
  try {
    const db = await openOfflineDB();
    const tx = db.transaction(MEDIA_STORE, 'readonly');
    const record = await new Promise<{ id: string; blob: Blob } | undefined>((resolve) => {
      const req = tx.objectStore(MEDIA_STORE).get(id);
      req.onsuccess = () => resolve(req.result as { id: string; blob: Blob } | undefined);
      req.onerror = () => resolve(undefined);
    });
    if (record?.blob) {
      return URL.createObjectURL(record.blob);
    }
    return null;
  } catch {
    return null;
  }
}

export async function getOfflineCacheStats(): Promise<{ cachedPosts: number; cachedMedia: number }> {
  if (typeof indexedDB === 'undefined') return { cachedPosts: 0, cachedMedia: 0 };
  try {
    const db = await openOfflineDB();
    const tx = db.transaction([FEED_STORE, MEDIA_STORE], 'readonly');
    const postsCount = await new Promise<number>((resolve) => {
      const req = tx.objectStore(FEED_STORE).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
    });
    const mediaCount = await new Promise<number>((resolve) => {
      const req = tx.objectStore(MEDIA_STORE).count();
      req.onsuccess = () => resolve(req.result || 0);
      req.onerror = () => resolve(0);
    });
    return { cachedPosts: postsCount, cachedMedia: mediaCount };
  } catch {
    return { cachedPosts: 0, cachedMedia: 0 };
  }
}

export async function clearOfflineCache(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  const db = await openOfflineDB();
  const tx = db.transaction([FEED_STORE, MEDIA_STORE], 'readwrite');
  tx.objectStore(FEED_STORE).clear();
  tx.objectStore(MEDIA_STORE).clear();
}
