import React, { useCallback, useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Download,
  ExternalLink,
  Film,
  HardDrive,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  ShieldCheck,
  UploadCloud,
  X,
} from 'lucide-react';
import { connectGoogleDriveWithPopup, getDriveAccessToken } from '../firebase';
import {
  backupNexifyWorkspaceToDrive,
  downloadDriveFileAsObjectUrl,
  listDriveMediaFiles,
  type DriveFileItem,
} from '../utils/googleDrive';
import type { PostItem, UserProfile } from '../types/nexify';

interface GoogleDriveModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile;
  posts: PostItem[];
  onImportMediaToCreate: (mediaUrl: string, mediaType: 'video' | 'image', title: string) => void;
}

export const GoogleDriveModal: React.FC<GoogleDriveModalProps> = ({
  isOpen,
  onClose,
  profile,
  posts,
  onImportMediaToCreate,
}) => {
  const [token, setToken] = useState<string | null>(() => getDriveAccessToken());
  const [filter, setFilter] = useState<'all' | 'video' | 'image'>('all');
  const [files, setFiles] = useState<DriveFileItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [confirmBackupOpen, setConfirmBackupOpen] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadFiles = useCallback(
    async (activeToken: string, activeFilter: 'all' | 'video' | 'image') => {
      setLoading(true);
      setError(null);
      try {
        const items = await listDriveMediaFiles(activeToken, activeFilter);
        setFiles(items);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to read Google Drive files.';
        if (msg.includes('401') || msg.includes('403')) {
          setToken(null);
        }
        setError(msg);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!isOpen) return;
    const current = getDriveAccessToken();
    setToken(current);
    if (current) {
      loadFiles(current, filter);
    }
  }, [isOpen, filter, loadFiles]);

  if (!isOpen) return null;

  const handleConnectDrive = async () => {
    setLoading(true);
    setError(null);
    try {
      const freshToken = await connectGoogleDriveWithPopup();
      setToken(freshToken);
      await loadFiles(freshToken, filter);
      setNotice('Connected to Google Drive for media import & encrypted workspace backups.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not authorize Google Drive.');
    } finally {
      setLoading(false);
    }
  };

  const handleImportFile = async (file: DriveFileItem) => {
    if (!token) return;
    setBusyId(file.id);
    setError(null);
    try {
      const { objectUrl } = await downloadDriveFileAsObjectUrl(token, file.id, file.mimeType);
      const mediaType: 'video' | 'image' = file.mimeType.startsWith('video/') ? 'video' : 'image';
      onImportMediaToCreate(objectUrl, mediaType, file.name.replace(/\.[^/.]+$/, ''));
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import file from Google Drive.');
    } finally {
      setBusyId(null);
    }
  };

  const handleConfirmBackup = async () => {
    if (!token) return;
    setBackingUp(true);
    setError(null);
    try {
      const backupPayload = {
        app: 'Nexify',
        exportedAt: new Date().toISOString(),
        profile: {
          uid: profile.uid,
          handle: profile.handle,
          displayName: profile.displayName,
          bio: profile.bio || '',
          serviceBio: profile.serviceBio || '',
          followersCount: profile.followersCount,
          followingCount: profile.followingCount,
          postsCount: profile.postsCount,
        },
        myPosts: posts
          .filter((p) => p.authorId === profile.uid)
          .map((p) => ({
            postId: p.postId,
            category: p.category,
            mediaType: p.mediaType,
            caption: p.caption,
            isAd: p.isAd,
            adPrice: p.adPrice || 0,
            adLocation: p.adLocation || '',
          })),
      };
      const uploaded = await backupNexifyWorkspaceToDrive(token, backupPayload);
      setConfirmBackupOpen(false);
      setNotice(`Saved backup "${uploaded.name}" to your Google Drive.`);
      await loadFiles(token, filter);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save backup to Google Drive.');
    } finally {
      setBackingUp(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-xl max-h-[90vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#110a18] border border-white/15 p-5 text-white space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-blue-500 via-emerald-500 to-amber-400 flex items-center justify-center shrink-0">
              <HardDrive className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold font-display">Google Drive & Cloud Sync</h2>
              <p className="text-xs text-white/65">
                Import your videos/photos into Nexify Studio or back up your creator workspace.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
            aria-label="Close Google Drive"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {notice && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/35 px-3.5 py-2.5 text-xs text-emerald-200 flex items-center gap-2">
            <Check className="w-4 h-4 shrink-0" />
            <span>{notice}</span>
          </div>
        )}
        {error && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/35 px-3.5 py-2.5 text-xs text-rose-200">
            {error}
          </div>
        )}

        {!token ? (
          <div className="rounded-2xl bg-white/5 border border-white/10 p-6 text-center space-y-4">
            <Cloud className="w-10 h-10 text-blue-400 mx-auto" />
            <div className="space-y-1">
              <div className="text-sm font-bold">Authorize Google Drive Access</div>
              <p className="text-xs text-white/65 leading-relaxed">
                Tokens stay strictly in active session memory and are never persisted to storage. Authorize once to browse Drive clips or save workspace backups.
              </p>
            </div>
            <button
              type="button"
              onClick={handleConnectDrive}
              disabled={loading}
              className="px-5 py-3 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white text-sm font-bold inline-flex items-center gap-2 disabled:opacity-60"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <HardDrive className="w-4 h-4" />}
              Connect Google Drive
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-1.5">
                {(['all', 'video', 'image'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setFilter(tab)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold capitalize transition ${
                      filter === tab
                        ? 'bg-[#ec1868] text-white'
                        : 'bg-white/10 text-white/75 hover:bg-white/15'
                    }`}
                  >
                    {tab === 'all' ? 'All Media' : `${tab}s`}
                  </button>
                ))}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => loadFiles(token, filter)}
                  disabled={loading}
                  className="px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-semibold flex items-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                  Refresh
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmBackupOpen(true)}
                  className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center gap-1.5"
                >
                  <UploadCloud className="w-3.5 h-3.5" />
                  Backup to Drive
                </button>
              </div>
            </div>

            {/* Explicit Confirmation Box before writing to Google Drive */}
            {confirmBackupOpen && (
              <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/35 p-4 space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="text-xs space-y-1">
                    <div className="font-bold text-emerald-200">Confirm Google Drive Upload</div>
                    <p className="text-white/80">
                      This will upload a new <span className="font-mono">nexify-workspace-backup-*.json</span> file containing your profile handle, bio, and post metadata to your Google Drive.
                    </p>
                  </div>
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmBackupOpen(false)}
                    className="px-3.5 py-2 rounded-xl bg-white/10 text-xs font-semibold"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={handleConfirmBackup}
                    disabled={backingUp}
                    className="px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-black text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                  >
                    {backingUp ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                    Confirm & Upload
                  </button>
                </div>
              </div>
            )}

            {/* File list */}
            {loading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-white/60">
                <Loader2 className="w-4 h-4 animate-spin" />
                Loading Google Drive files...
              </div>
            ) : files.length === 0 ? (
              <div className="rounded-2xl bg-white/5 border border-white/10 p-6 text-center text-xs text-white/60">
                No videos, images, or Nexify backups found in this Google Drive filter.
              </div>
            ) : (
              <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                {files.map((file) => {
                  const isMedia = file.mimeType.startsWith('video/') || file.mimeType.startsWith('image/');
                  return (
                    <div
                      key={file.id}
                      className="rounded-2xl bg-white/5 border border-white/10 p-3 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-10 h-10 rounded-xl bg-white/10 flex items-center justify-center shrink-0 overflow-hidden">
                          {file.thumbnailLink ? (
                            <img src={file.thumbnailLink} alt="" className="w-full h-full object-cover" />
                          ) : file.mimeType.startsWith('video/') ? (
                            <Film className="w-4 h-4 text-pink-300" />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-blue-300" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="text-xs font-semibold truncate">{file.name}</div>
                          <div className="text-[11px] text-white/50 truncate">{file.mimeType}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {isMedia && (
                          <button
                            type="button"
                            onClick={() => handleImportFile(file)}
                            disabled={busyId === file.id}
                            className="px-3 py-1.5 rounded-xl bg-[#ec1868] hover:opacity-95 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60"
                          >
                            {busyId === file.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Download className="w-3.5 h-3.5" />
                            )}
                            Use in Studio
                          </button>
                        )}
                        {file.webViewLink && (
                          <a
                            href={file.webViewLink}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white/80"
                            aria-label="Open in Google Drive"
                          >
                            <ExternalLink className="w-3.5 h-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
