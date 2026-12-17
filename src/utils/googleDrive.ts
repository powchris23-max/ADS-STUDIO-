export interface DriveFileItem {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  thumbnailLink?: string;
  webViewLink?: string;
}

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export async function listDriveMediaFiles(
  accessToken: string,
  filter: 'all' | 'video' | 'image' = 'all'
): Promise<DriveFileItem[]> {
  let mimeFilter = "(mimeType contains 'video/' or mimeType contains 'image/' or name contains 'nexify-workspace')";
  if (filter === 'video') {
    mimeFilter = "mimeType contains 'video/'";
  } else if (filter === 'image') {
    mimeFilter = "mimeType contains 'image/'";
  }

  const query = encodeURIComponent(`trashed = false and ${mimeFilter}`);
  const fields = encodeURIComponent('files(id,name,mimeType,size,modifiedTime,thumbnailLink,webViewLink)');
  const res = await fetch(
    `${DRIVE_API}/files?q=${query}&pageSize=30&orderBy=modifiedTime desc&fields=${fields}`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Drive list failed (${res.status}): ${errText.slice(0, 140)}`);
  }

  const data = (await res.json()) as { files?: DriveFileItem[] };
  return data.files || [];
}

export async function downloadDriveFileAsObjectUrl(
  accessToken: string,
  fileId: string,
  mimeType: string
): Promise<{ objectUrl: string; blob: Blob }> {
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });
  if (!res.ok) {
    throw new Error(`Could not download Drive media (${res.status})`);
  }
  const rawBlob = await res.blob();
  const typedBlob = rawBlob.type ? rawBlob : new Blob([rawBlob], { type: mimeType });
  return {
    objectUrl: URL.createObjectURL(typedBlob),
    blob: typedBlob,
  };
}

export async function uploadBlobToDrive(
  accessToken: string,
  fileName: string,
  mimeType: string,
  content: Blob | string
): Promise<DriveFileItem> {
  const metadata = {
    name: fileName,
    mimeType,
  };

  const boundary = `nexify_drive_${Date.now()}`;
  const blobPart = typeof content === 'string' ? new Blob([content], { type: mimeType }) : content;
  const multipartBody = new Blob(
    [
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(metadata)}\r\n`,
      `--${boundary}\r\nContent-Type: ${mimeType}\r\n\r\n`,
      blobPart,
      `\r\n--${boundary}--`,
    ],
    { type: `multipart/related; boundary=${boundary}` }
  );

  const res = await fetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
      body: multipartBody,
    }
  );

  if (!res.ok) {
    const errText = await res.text();
    throw new Error(`Google Drive upload failed (${res.status}): ${errText.slice(0, 140)}`);
  }

  return (await res.json()) as DriveFileItem;
}

export async function backupNexifyWorkspaceToDrive(
  accessToken: string,
  payload: Record<string, unknown>
): Promise<DriveFileItem> {
  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
  const fileName = `nexify-workspace-backup-${timestamp}.json`;
  return uploadBlobToDrive(
    accessToken,
    fileName,
    'application/json',
    JSON.stringify(payload, null, 2)
  );
}
