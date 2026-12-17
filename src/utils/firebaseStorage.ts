import { getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { auth, storage } from '../firebase';

export async function uploadMediaToFirebaseStorage(
  uid: string,
  fileOrBlob: Blob,
  folder: 'posts' | 'avatars' | 'covers',
  onProgress?: (percent: number) => void
): Promise<string> {
  if (!auth.currentUser) {
    throw new Error('Firebase account sign-in is required for Firebase Storage upload.');
  }
  const mime = fileOrBlob.type || 'application/octet-stream';
  let ext = 'bin';
  if (mime.includes('mp4')) ext = 'mp4';
  else if (mime.includes('webm')) ext = 'webm';
  else if (mime.includes('quicktime') || mime.includes('mov')) ext = 'mov';
  else if (mime.includes('png')) ext = 'png';
  else if (mime.includes('webp')) ext = 'webp';
  else if (mime.includes('jpeg') || mime.includes('jpg')) ext = 'jpg';

  const objectPath = `users/${uid}/${folder}/${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
  const storageRef = ref(storage, objectPath);

  return new Promise<string>((resolve, reject) => {
    const task = uploadBytesResumable(storageRef, fileOrBlob, {
      contentType: mime,
    });

    task.on(
      'state_changed',
      (snapshot) => {
        if (snapshot.totalBytes > 0 && onProgress) {
          onProgress(Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100));
        }
      },
      (error) => {
        reject(error);
      },
      async () => {
        try {
          const url = await getDownloadURL(task.snapshot.ref);
          resolve(url);
        } catch (err) {
          reject(err);
        }
      }
    );
  });
}
