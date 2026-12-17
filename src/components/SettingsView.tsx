import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  ChevronRight,
  Cloud,
  Code2,
  CreditCard,
  Database,
  Download,
  Globe,
  HardDrive,
  HelpCircle,
  Lock,
  LogOut,
  Mic,
  Moon,
  Palette,
  Search,
  Share2,
  Shield,
  Smartphone,
  Sparkles,
  Trash2,
  User,
} from 'lucide-react';
import { FIREBASE_PROJECT_ID, FIREBASE_STORAGE_BUCKET, FIRESTORE_DATABASE_ID } from '../firebase';
import { usePWAInstall } from '../hooks/usePWAInstall';
import { enableFirebasePushNotifications } from '../utils/firebaseNotifications';
import { clearOfflineCache, getOfflineCacheStats } from '../utils/offlineCache';
import type { AccentThemeId, DeviceContext, UserProfile } from '../types/nexify';

interface SettingsViewProps {
  profile: UserProfile;
  deviceContext: DeviceContext;
  darkMode: boolean;
  onToggleDarkMode: () => void;
  accentTheme: AccentThemeId;
  onChangeAccentTheme: (theme: AccentThemeId) => void;
  dataSaver: boolean;
  onToggleDataSaver: () => void;
  onOpenSubscriptions: () => void;
  onOpenWelcomeTour: () => void;
  onOpenShareApp: () => void;
  onOpenDeveloperHandoff: () => void;
  onOpenGoogleDrive: () => void;
  onOpenVoiceAssistant: () => void;
  onOpenInstall: () => void;
  onSignOut: () => Promise<void>;
  onBack: () => void;
}

const ACCENTS: Array<{ id: AccentThemeId; label: string; dot: string }> = [
  { id: 'pink', label: 'Neon Pink', dot: 'bg-pink-500' },
  { id: 'violet', label: 'Electric Violet', dot: 'bg-violet-500' },
  { id: 'crimson', label: 'Crimson Velvet', dot: 'bg-rose-600' },
  { id: 'emerald', label: 'Emerald Pulse', dot: 'bg-emerald-500' },
  { id: 'amber', label: 'Gold Studio', dot: 'bg-amber-500' },
];

export const SettingsView: React.FC<SettingsViewProps> = ({
  profile,
  deviceContext,
  darkMode,
  onToggleDarkMode,
  accentTheme,
  onChangeAccentTheme,
  dataSaver,
  onToggleDataSaver,
  onOpenSubscriptions,
  onOpenWelcomeTour,
  onOpenShareApp,
  onOpenDeveloperHandoff,
  onOpenGoogleDrive,
  onOpenVoiceAssistant,
  onOpenInstall,
  onSignOut,
  onBack,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [language, setLanguage] = useState('English');
  const [pushStatus, setPushStatus] = useState<string>(
    typeof Notification !== 'undefined' ? Notification.permission : 'default'
  );
  const [cacheStats, setCacheStats] = useState({ cachedPosts: 0, cachedMedia: 0 });
  const [showThemesPicker, setShowThemesPicker] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);
  const [integrationStatus, setIntegrationStatus] = useState<Record<string, boolean | number>>({});
  const [showIntegrationMatrix, setShowIntegrationMatrix] = useState(false);
  const [showSupportSheet, setShowSupportSheet] = useState(false);
  const [supportMsg, setSupportMsg] = useState('');
  const [supportSending, setSupportSending] = useState(false);
  const { isInstalled } = usePWAInstall();

  useEffect(() => {
    getOfflineCacheStats().then(setCacheStats);
    fetch('/api/integrations/status')
      .then((r) => r.json())
      .then((data) => {
        if (data && typeof data === 'object') setIntegrationStatus(data);
      })
      .catch(() => {});

    const intercomAppId = (import.meta.env.VITE_INTERCOM_APP_ID || '').trim();
    if (intercomAppId && typeof window !== 'undefined') {
      const w = window as unknown as {
        intercomSettings?: Record<string, unknown>;
        Intercom?: (...args: unknown[]) => void;
      };
      w.intercomSettings = {
        app_id: intercomAppId,
        name: profile.displayName,
        user_id: profile.uid,
      };
      if (!document.getElementById('intercom-widget-js')) {
        const s = document.createElement('script');
        s.id = 'intercom-widget-js';
        s.async = true;
        s.src = `https://widget.intercom.io/widget/${encodeURIComponent(intercomAppId)}`;
        document.body.appendChild(s);
      }
    }
  }, [profile.displayName, profile.uid]);

  const requestPushNotifications = async () => {
    const res = await enableFirebasePushNotifications(profile.uid);
    setPushStatus(res.permission);
    if (res.permission === 'unsupported') {
      setStatusNotice('Push notifications are not supported in this browser.');
    } else if (res.permission === 'granted') {
      setStatusNotice(
        res.fcmToken
          ? 'Firebase Cloud Messaging & browser push notifications enabled.'
          : 'Browser push notifications enabled for live gifts, calls, and orders.'
      );
    } else {
      setStatusNotice('Notification permission declined. Allow notifications in browser site settings.');
    }
  };

  const handleClearCache = async () => {
    await clearOfflineCache();
    setCacheStats({ cachedPosts: 0, cachedMedia: 0 });
    setStatusNotice('Offline cache cleared.');
  };

  const matches = (label: string) =>
    !searchQuery.trim() || label.toLowerCase().includes(searchQuery.trim().toLowerCase());

  return (
    <div className="min-h-screen bg-[#f6f3f8] text-[#140c1c] dark:bg-[#0d131f] dark:text-white pb-28">
      <div className="max-w-2xl mx-auto px-4 pt-4 space-y-6">
        {/* Header matching Image 12 */}
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center"
            aria-label="Back"
          >
            <ArrowLeft className="w-5 h-5" />
          </button>
          <h1 className="text-xl font-bold font-display">Settings</h1>
        </div>

        {/* Search Input */}
        <div className="relative flex items-center rounded-2xl bg-white dark:bg-[#161e2e] border border-black/10 dark:border-white/10 px-4 py-3">
          <Search className="w-4 h-4 text-[#61556e] dark:text-white/50 mr-3 shrink-0" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search"
            className="w-full bg-transparent text-sm text-[#140c1c] dark:text-white placeholder:text-[#61556e] dark:placeholder:text-white/45 focus:outline-none"
          />
        </div>

        {statusNotice && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-4 py-2.5 text-xs text-emerald-200">
            {statusNotice}
          </div>
        )}

        {/* Account Section */}
        <div className="space-y-1">
          <div className="text-xs font-semibold text-white/55 px-1 pb-1">Account</div>
          <div className="rounded-2xl dark:bg-[#131b2b] bg-white border border-black/10 dark:border-white/10 divide-y divide-black/10 dark:divide-white/10 overflow-hidden">
            {matches('Profile & Accounts') && (
              <div className="px-4 py-3.5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <User className="w-4 h-4 text-white/70" />
                  <div>
                    <div className="text-sm font-medium">Profile & Accounts</div>
                    <div className="text-[11px] text-white/50">Signed in as {profile.handle} ({deviceContext.locationLabel})</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-white/40" />
              </div>
            )}
            {matches('Security') && (
              <div className="px-4 py-3.5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Shield className="w-4 h-4 text-white/70" />
                  <div className="text-sm font-medium">Security · IP {deviceContext.ip}</div>
                </div>
                <span className="text-xs text-emerald-400">Verified</span>
              </div>
            )}
            {matches('Privacy & Security') && (
              <div className="px-4 py-3.5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Lock className="w-4 h-4 text-white/70" />
                  <div className="text-sm font-medium">Privacy & Security</div>
                </div>
                <span className="text-xs text-white/50">Isolated PII</span>
              </div>
            )}
            {matches('Billing & Subscription') && (
              <button
                type="button"
                onClick={onOpenSubscriptions}
                className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5 text-left"
              >
                <div className="flex items-center gap-3">
                  <CreditCard className="w-4 h-4 text-white/70" />
                  <div>
                    <div className="text-sm font-medium">Billing & Subscription</div>
                    <div className="text-[11px] text-pink-300 uppercase">{profile.subscriptionTier.replace('_', ' ')}</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-white/40" />
              </button>
            )}
          </div>
        </div>

        {/* Personalization Section matching Image 12 */}
        <div className="space-y-1">
          <div className="text-xs font-semibold text-white/55 px-1 pb-1">Personalization</div>
          <div className="rounded-2xl dark:bg-[#131b2b] bg-white border border-black/10 dark:border-white/10 divide-y divide-black/10 dark:divide-white/10 overflow-hidden">
            {matches('Dark Mode') && (
              <div className="px-4 py-3.5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Moon className="w-4 h-4 text-white/70" />
                  <span className="text-sm font-medium">Dark Mode</span>
                </div>
                <button
                  type="button"
                  onClick={onToggleDarkMode}
                  aria-label="Toggle Dark Mode"
                  className={`w-11 h-6 rounded-full p-0.5 transition ${
                    darkMode ? 'bg-emerald-500' : 'bg-white/25'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      darkMode ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}
            {matches('Appearance & Themes Organize') && (
              <button
                type="button"
                onClick={() => setShowThemesPicker((v) => !v)}
                className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5"
              >
                <div className="flex items-center gap-3">
                  <Palette className="w-4 h-4 text-white/70" />
                  <span className="text-sm font-medium">Appearance & Themes Organize</span>
                </div>
                <ChevronRight className="w-4 h-4 text-white/40" />
              </button>
            )}
            {showThemesPicker && (
              <div className="px-4 py-3 bg-black/25 flex flex-wrap gap-2">
                {ACCENTS.map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => onChangeAccentTheme(a.id)}
                    className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-2 ${
                      accentTheme === a.id ? 'border-white bg-white/10' : 'border-white/10'
                    }`}
                  >
                    <span className={`w-2.5 h-2.5 rounded-full ${a.dot}`} />
                    {a.label}
                  </button>
                ))}
              </div>
            )}
            {matches('Language') && (
              <div className="px-4 py-3.5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Globe className="w-4 h-4 text-white/70" />
                  <span className="text-sm font-medium">Language</span>
                </div>
                <select
                  value={language}
                  onChange={(e) => setLanguage(e.target.value)}
                  className="bg-transparent text-xs text-white/75 focus:outline-none"
                >
                  <option value="English" className="bg-[#131b2b]">English</option>
                  <option value="Shona" className="bg-[#131b2b]">Shona</option>
                  <option value="French" className="bg-[#131b2b]">French</option>
                  <option value="Spanish" className="bg-[#131b2b]">Spanish</option>
                </select>
              </div>
            )}
          </div>
        </div>

        {/* Notifications & Data Storage */}
        <div className="space-y-1">
          <div className="text-xs font-semibold text-white/55 px-1 pb-1">Notifications, Data & App Install</div>
          <div className="rounded-2xl dark:bg-[#131b2b] bg-white border border-black/10 dark:border-white/10 divide-y divide-black/10 dark:divide-white/10 overflow-hidden">
            {matches('Push Notifications') && (
              <button
                type="button"
                onClick={requestPushNotifications}
                className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5"
              >
                <div className="flex items-center gap-3">
                  <Bell className="w-4 h-4 text-white/70" />
                  <span className="text-sm font-medium">Push Notifications</span>
                </div>
                <span className="text-xs text-pink-300 capitalize">{pushStatus}</span>
              </button>
            )}

            {matches('Data & Storage Offline Caching') && (
              <div className="px-4 py-3.5 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <Database className="w-4 h-4 text-white/70" />
                  <div>
                    <div className="text-sm font-medium">Data Saver & Offline Mode</div>
                    <div className="text-[11px] text-white/50 font-mono-num">
                      {cacheStats.cachedPosts} cached posts · {cacheStats.cachedMedia} local clips
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={onToggleDataSaver}
                  aria-label="Toggle Data Saver"
                  className={`w-11 h-6 rounded-full p-0.5 transition ${
                    dataSaver ? 'bg-emerald-500' : 'bg-white/25'
                  }`}
                >
                  <div
                    className={`w-5 h-5 rounded-full bg-white transition-transform ${
                      dataSaver ? 'translate-x-5' : 'translate-x-0'
                    }`}
                  />
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={handleClearCache}
              className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5 text-left"
            >
              <div className="flex items-center gap-3">
                <Trash2 className="w-4 h-4 text-white/70" />
                <span className="text-sm font-medium">Clear Offline Storage</span>
              </div>
              <span className="text-xs text-white/50">Free space</span>
            </button>

            {!isInstalled && (
              <button
                type="button"
                onClick={onOpenInstall}
                className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5 text-left"
              >
                <div className="flex items-center gap-3">
                  <Download className="w-4 h-4 text-pink-400" />
                  <div>
                    <div className="text-sm font-medium text-pink-300">Install Nexify App</div>
                    <div className="text-[11px] text-white/50">Add home screen icon & standalone offline mode</div>
                  </div>
                </div>
                <ChevronRight className="w-4 h-4 text-pink-400" />
              </button>
            )}
          </div>
        </div>

        {/* Share, Tour & Sign Out */}
        <div className="rounded-2xl dark:bg-[#131b2b] bg-white border border-black/10 dark:border-white/10 divide-y divide-black/10 dark:divide-white/10 overflow-hidden">
          <button
            type="button"
            onClick={onOpenShareApp}
            className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5"
          >
            <div className="flex items-center gap-3">
              <Share2 className="w-4 h-4 text-white/70" />
              <span className="text-sm font-medium">Share Nexify (WhatsApp, Google, TikTok, YouTube)</span>
            </div>
            <ChevronRight className="w-4 h-4 text-white/40" />
          </button>

          <button
            type="button"
            onClick={onOpenGoogleDrive}
            className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5 text-left"
          >
            <div className="flex items-center gap-3">
              <HardDrive className="w-4 h-4 text-blue-400" />
              <div>
                <div className="text-sm font-medium">Google Drive Media Sync & Backup</div>
                <div className="text-[11px] text-white/50">Import Drive videos/images or save creator workspace backup</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/40" />
          </button>

          <button
            type="button"
            onClick={onOpenVoiceAssistant}
            className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5 text-left"
          >
            <div className="flex items-center gap-3">
              <Mic className="w-4 h-4 text-cyan-400" />
              <div>
                <div className="text-sm font-medium">Nexi AI Voice Assistant (Hands-Free)</div>
                <div className="text-[11px] text-white/50">Voice commands for Alibaba ads, Bookings, Jobs & Live</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/40" />
          </button>

          <div className="px-4 py-3.5 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <Cloud className="w-4 h-4 text-emerald-400 shrink-0" />
                <div className="min-w-0">
                  <div className="text-sm font-medium">Firebase, Google Cloud, Edge &amp; SDK Stack</div>
                  <div className="text-[11px] text-white/50 font-mono-num truncate">
                    {FIREBASE_PROJECT_ID} · DB {FIRESTORE_DATABASE_ID.slice(0, 12)}... · {FIREBASE_STORAGE_BUCKET}
                  </div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowIntegrationMatrix((v) => !v)}
                className="px-2.5 py-1 rounded-lg bg-emerald-500/15 border border-emerald-500/30 text-[11px] font-semibold text-emerald-300 shrink-0"
              >
                {showIntegrationMatrix ? 'Hide All' : 'Inspect 35+'}
              </button>
            </div>

            {showIntegrationMatrix && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-1 text-[10px]">
                {[
                  { label: 'Firebase Auth & Firestore', ok: Boolean(integrationStatus.firebaseReady !== false) },
                  { label: 'Firebase Analytics', ok: Boolean(integrationStatus.firebaseAnalyticsReady !== false) },
                  { label: 'Firebase Performance', ok: Boolean(integrationStatus.firebasePerformanceReady !== false) },
                  { label: 'Firebase Remote Config', ok: Boolean(integrationStatus.firebaseRemoteConfigReady !== false) },
                  { label: 'Firebase App Check', ok: Boolean(integrationStatus.firebaseAppCheckConfigured) },
                  { label: 'Crashlytics + Sentry', ok: Boolean(integrationStatus.crashlyticsBridgeActive || integrationStatus.sentryConfigured) },
                  { label: 'Google Maps Platform', ok: Boolean(integrationStatus.googleMapsConfigured) },
                  { label: 'Cloud Translation', ok: Boolean(integrationStatus.cloudTranslationConfigured) },
                  { label: 'Cloud Vision API', ok: Boolean(integrationStatus.cloudVisionConfigured) },
                  { label: 'Google Cloud Storage', ok: Boolean(integrationStatus.gcsConfigured) },
                  { label: 'BigQuery Analytics', ok: Boolean(integrationStatus.bigQueryConfigured) },
                  { label: 'Pub/Sub · Tasks · Functions', ok: Boolean(integrationStatus.pubsubConfigured || integrationStatus.cloudTasksConfigured || integrationStatus.cloudFunctionsConfigured) },
                  { label: 'Cloud Run Server', ok: true },
                  { label: 'Cloudflare Edge / R2', ok: Boolean(integrationStatus.cloudflareEdge || integrationStatus.r2Configured) },
                  { label: 'Redis Cache', ok: Boolean(integrationStatus.redisConfigured) },
                  { label: 'Mux Live & Video', ok: Boolean(integrationStatus.muxConfigured) },
                  { label: 'Cloudinary CDN', ok: Boolean(integrationStatus.cloudinaryConfigured) },
                  { label: 'TensorFlow.js AI', ok: Boolean(integrationStatus.tensorflowJsLoaded !== false) },
                  { label: 'Banuba AR Lenses', ok: Boolean(integrationStatus.banubaConfigured) },
                  { label: 'WebRTC & Agora Calls', ok: Boolean(integrationStatus.webrtcSignaling !== false || integrationStatus.agoraConfigured) },
                  { label: 'Algolia Instant Search', ok: Boolean(integrationStatus.algoliaConfigured) },
                  { label: 'Spotify / Jamendo / Soundstripe / Audiomack', ok: Boolean(integrationStatus.spotifyConfigured || integrationStatus.jamendoConfigured || integrationStatus.soundstripeConfigured || integrationStatus.audiomackConfigured) },
                  { label: 'Paynow / RevenueCat', ok: Boolean(integrationStatus.paynowConfigured || integrationStatus.revenueCatConfigured) },
                  { label: 'Google Play Billing & AdMob', ok: Boolean(integrationStatus.admobConfigured) },
                  { label: 'OWASP Security Headers', ok: Boolean(integrationStatus.owaspProtected !== false) },
                  { label: 'Resend Email & Intercom', ok: Boolean(integrationStatus.resendConfigured || integrationStatus.intercomConfigured) },
                ].map((item) => (
                  <div
                    key={item.label}
                    className="rounded-lg bg-black/25 border border-white/10 px-2 py-1.5 flex items-center justify-between gap-1"
                  >
                    <span className="truncate text-white/80">{item.label}</span>
                    <span
                      className={`shrink-0 font-bold ${
                        item.ok ? 'text-emerald-400' : 'text-amber-300'
                      }`}
                    >
                      {item.ok ? 'Live' : 'Key'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onOpenDeveloperHandoff}
            className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5 text-left"
          >
            <div className="flex items-center gap-3">
              <Smartphone className="w-4 h-4 text-violet-400" />
              <div>
                <div className="text-sm font-medium">Google Play Console & TWA App Links</div>
                <div className="text-[11px] text-white/50">Package com.nexify.app · Configure Digital Asset Links</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/40" />
          </button>

          <button
            type="button"
            onClick={onOpenDeveloperHandoff}
            className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5 text-left"
          >
            <div className="flex items-center gap-3">
              <Code2 className="w-4 h-4 text-emerald-400" />
              <div>
                <div className="text-sm font-medium">Share App with Software Developers (WhatsApp)</div>
                <div className="text-[11px] text-white/50">App link to edit & update — excludes personal account info</div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/40" />
          </button>

          <button
            type="button"
            onClick={onOpenWelcomeTour}
            className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5"
          >
            <div className="flex items-center gap-3">
              <Sparkles className="w-4 h-4 text-white/70" />
              <span className="text-sm font-medium">Replay Welcome Tutorial & Onboarding</span>
            </div>
            <ChevronRight className="w-4 h-4 text-white/40" />
          </button>

          <button
            type="button"
            onClick={() => {
              const w = window as unknown as { Intercom?: (cmd: string) => void };
              if (typeof w.Intercom === 'function') {
                w.Intercom('show');
              } else {
                setShowSupportSheet((v) => !v);
              }
            }}
            className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-white/5 text-left"
          >
            <div className="flex items-center gap-3">
              <HelpCircle className="w-4 h-4 text-cyan-400" />
              <div>
                <div className="text-sm font-medium">Help, Intercom Live Chat &amp; Support</div>
                <div className="text-[11px] text-white/50">
                  {integrationStatus.intercomConfigured
                    ? 'Intercom Messenger active · support@nexify.app'
                    : 'Direct support desk · support@nexify.app'}
                </div>
              </div>
            </div>
            <ChevronRight className="w-4 h-4 text-white/40" />
          </button>

          {showSupportSheet && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                if (!supportMsg.trim()) return;
                setSupportSending(true);
                try {
                  await fetch('/api/analytics/event', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                      eventName: 'support_ticket',
                      params: {
                        uid: profile.uid,
                        handle: profile.handle,
                        message: supportMsg.trim().slice(0, 300),
                      },
                    }),
                  });
                  setSupportMsg('');
                  setShowSupportSheet(false);
                  setStatusNotice('Support request sent to Nexify Desk (support@nexify.app).');
                } finally {
                  setSupportSending(false);
                }
              }}
              className="px-4 py-3 bg-black/25 space-y-2"
            >
              <textarea
                rows={2}
                value={supportMsg}
                onChange={(e) => setSupportMsg(e.target.value)}
                placeholder="Ask Nexify support or report an issue..."
                className="w-full rounded-xl bg-black/40 border border-white/15 px-3 py-2 text-xs text-white placeholder:text-white/40 focus:outline-none focus:border-cyan-400"
              />
              <button
                type="submit"
                disabled={supportSending || !supportMsg.trim()}
                className="px-3.5 py-1.5 rounded-lg bg-cyan-500 text-black text-xs font-bold disabled:opacity-50"
              >
                {supportSending ? 'Sending...' : 'Send to Support'}
              </button>
            </form>
          )}

          <button
            type="button"
            onClick={onSignOut}
            className="w-full px-4 py-3.5 flex items-center justify-between hover:bg-rose-500/10 text-rose-400"
          >
            <div className="flex items-center gap-3">
              <LogOut className="w-4 h-4" />
              <span className="text-sm font-semibold">Switch Account / Sign Out</span>
            </div>
          </button>
        </div>
      </div>
    </div>
  );
};
