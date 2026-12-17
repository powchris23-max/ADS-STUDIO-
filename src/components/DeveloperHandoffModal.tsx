import React, { useEffect, useState } from 'react';
import {
  Check,
  Cloud,
  Code2,
  Copy,
  Database,
  Download,
  ExternalLink,
  Layers,
  Mail,
  MessageCircle,
  PlaySquare,
  Radio,
  ShieldCheck,
  Smartphone,
  Terminal,
  Video,
  X,
} from 'lucide-react';
import { FIREBASE_PROJECT_ID } from '../firebase';

interface DeveloperHandoffModalProps {
  isOpen: boolean;
  onClose: () => void;
  appUrl: string;
}

const DEVELOPER_MODULES = [
  {
    name: 'Feed & Categories Engine',
    summary: 'Full-bleed vertical snap feed, STEM/Following/For You switcher, infinite TikTok + Google live feed & comments sheet.',
  },
  {
    name: 'Create, Timeline Studio & Sound Studio',
    summary: 'CAMERA | CREATE | LIVE tabs, video timeline split/crop/speed, AutoCut templates, Google Drive import & Ads/Disclosure.',
  },
  {
    name: 'Universal Search, Siri Voice AI & Insights',
    summary: 'You may like + Popular LIVE search, floating Gemini voice assistant, and live Audius/TikTok/iTunes audio.',
  },
  {
    name: 'Market, Alibaba Ads, Bookings & Jobs',
    summary: 'Live Alibaba wholesale sourcing, Bookings integration, Employment & employer hiring ads, and delivery route map.',
  },
  {
    name: 'Live Studio & WebSocket Rooms',
    summary: 'Service Bio, Scaled LIVE Rewards, Polls, Play Together, Tips, multi-camera/mic live streaming & paid gifting.',
  },
];

const API_ENDPOINTS = [
  'GET /api/app-links — Resolved public shareable URL & developer workspace link',
  'GET /api/developer-export — Privacy-safe full source bundle JSON to rebuild & update Nexify',
  'GET /api/online-videos?region=US&page=1 — Infinite TikTok & Google short-video + image feed',
  'GET /api/alibaba-ads & GET /api/bookings/search — Live commerce & travel bookings',
  'POST /api/ai-assistant — Gemini-powered Siri-style voice & action assistant',
  'GET /.well-known/assetlinks.json — Google Play Console Android TWA verification',
  'WS /ws/live — Real-time live stream presence, chat & gifts',
];

const REBUILD_COMMANDS = 'npm install && npm run dev   # dev server on :3000\nnpm run build && npm start # production build';

const COMPANION_STARTERS: Record<
  'cloudrun' | 'android' | 'flutter' | 'react_native',
  { label: string; filename: string; snippet: string }
> = {
  cloudrun: {
    label: 'Cloud Run',
    filename: 'Dockerfile.cloudrun',
    snippet: `FROM node:22-alpine\nWORKDIR /app\nCOPY package*.json ./\nRUN npm ci\nCOPY . .\nRUN npm run build\nENV PORT=3000\nEXPOSE 3000\nCMD ["npm", "start"]`,
  },
  android: {
    label: 'Android Studio + CameraX',
    filename: 'mobile/android/app/build.gradle.kts',
    snippet: `// CameraX, Play Billing, AdMob, RevenueCat & Firebase Suite\nimplementation("androidx.camera:camera-camera2:1.4.1")\nimplementation("androidx.camera:camera-video:1.4.1")\nimplementation("com.android.billingclient:billing-ktx:7.1.1")\nimplementation("com.google.android.gms:play-services-ads:23.6.0")\nimplementation("com.revenuecat.purchases:purchases:8.10.2")\nimplementation("com.google.firebase:firebase-crashlytics-ktx")`,
  },
  flutter: {
    label: 'Flutter',
    filename: 'mobile/flutter/pubspec.yaml',
    snippet: `name: nexify_mobile\ndependencies:\n  firebase_core: ^3.10.0\n  cloud_firestore: ^5.6.0\n  firebase_crashlytics: ^4.3.0\n  camera: ^0.11.0\n  purchases_flutter: ^8.4.0\n  google_mobile_ads: ^5.2.0\n  google_maps_flutter: ^2.10.0`,
  },
  react_native: {
    label: 'React Native',
    filename: 'mobile/react-native/package.json',
    snippet: `{\n  "name": "nexify-react-native",\n  "dependencies": {\n    "@react-native-firebase/app": "^21.6.1",\n    "@react-native-firebase/crashlytics": "^21.6.1",\n    "react-native-vision-camera": "^4.6.3",\n    "react-native-purchases": "^8.5.1",\n    "react-native-maps": "^1.18.0"\n  }\n}`,
  },
};

export const DeveloperHandoffModal: React.FC<DeveloperHandoffModalProps> = ({
  isOpen,
  onClose,
  appUrl,
}) => {
  const [copiedNotice, setCopiedNotice] = useState<string | null>(null);
  const [playPackage, setPlayPackage] = useState('com.nexify.app');
  const [playSha256, setPlaySha256] = useState('');
  const [playSaving, setPlaySaving] = useState(false);
  const [companionTab, setCompanionTab] = useState<keyof typeof COMPANION_STARTERS>('android');

  useEffect(() => {
    if (!isOpen) return;
    fetch('/api/play-console-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { packageName?: string; sha256?: string } | null) => {
        if (data?.packageName) setPlayPackage(data.packageName);
        if (data?.sha256) setPlaySha256(data.sha256);
      })
      .catch(() => {});
  }, [isOpen]);

  if (!isOpen) return null;

  const cleanBaseUrl = appUrl.split('?')[0].replace(/\/+$/, '').replace('://ais-dev-', '://ais-pre-');
  const devShareLink = `${cleanBaseUrl}/?dev=1`;
  const sourceExportUrl = `${cleanBaseUrl}/api/developer-export`;

  // Strictly privacy-safe: NO user emails, UIDs, phone numbers, or personal tokens.
  const devShareMessage = [
    'Nexify — Public App & Software Developer Handoff',
    `Live Public App: ${cleanBaseUrl}`,
    `Developer Workspace: ${devShareLink}`,
    `Download Source Bundle: ${sourceExportUrl}`,
    '',
    'Stack: React 19 + TypeScript + Tailwind CSS v4 + Express + WebSockets + Firebase Firestore/Auth',
    'Rebuild Commands: npm install -> npm run build -> npm start',
    'Note: Public app & source bundle only (personal sign-in accounts and private data are excluded).',
  ].join('\n');

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(devShareMessage)}`;
  const googleMailHref = `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent('Nexify — Developer Access & Rebuild Link')}&body=${encodeURIComponent(devShareMessage)}`;

  const handleCopy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedNotice(label);
      setTimeout(() => setCopiedNotice(null), 2600);
    } catch {
      // Ignore clipboard failure
    }
  };

  const handleSavePlayConfig = async () => {
    setPlaySaving(true);
    try {
      const res = await fetch('/api/play-console-config', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          packageName: playPackage.trim() || 'com.nexify.app',
          sha256: playSha256.trim(),
        }),
      });
      if (res.ok) {
        setCopiedNotice('Google Play Console Asset Links updated (/.well-known/assetlinks.json)');
        setTimeout(() => setCopiedNotice(null), 3000);
      }
    } finally {
      setPlaySaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/85 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-2xl max-h-[92vh] overflow-y-auto rounded-t-3xl sm:rounded-3xl bg-[#110a18] border border-white/15 p-6 text-white space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#ec1868] to-violet-600 flex items-center justify-center shrink-0">
              <Code2 className="w-5 h-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-bold font-display">Nexify Developer, Cloud & Play Console</h2>
              <p className="text-xs text-white/65">
                Public live URL, Google Cloud storage, Play Console TWA setup & source export
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
            aria-label="Close Developer Workspace"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Privacy Shield Banner */}
        <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/35 p-3.5 flex items-start gap-3 text-xs">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <div className="font-bold text-emerald-200">Personal Account & Credentials Excluded</div>
            <p className="text-white/75 leading-relaxed">
              Sharing these links or exporting the source bundle exposes only public Nexify code and architecture. Sign-in
              accounts, emails, phone numbers, .env secrets, and private records remain isolated.
            </p>
          </div>
        </div>

        {/* Google Cloud & Play Console Configurator */}
        <div className="rounded-2xl bg-white/5 border border-white/15 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Smartphone className="w-4 h-4 text-emerald-400" />
              <span className="text-xs font-bold">Google Play Console (Android TWA) & Cloud</span>
            </div>
            <span className="px-2.5 py-1 rounded-lg bg-blue-500/20 text-blue-200 text-[11px] font-mono-num flex items-center gap-1">
              <Cloud className="w-3 h-3" />
              GCP: {FIREBASE_PROJECT_ID}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] text-white/60 mb-1">Android Package Name</label>
              <input
                type="text"
                value={playPackage}
                onChange={(e) => setPlayPackage(e.target.value)}
                placeholder="com.nexify.app"
                className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
              />
            </div>
            <div>
              <label className="block text-[11px] text-white/60 mb-1">Play App Signing SHA-256 Fingerprint</label>
              <input
                type="text"
                value={playSha256}
                onChange={(e) => setPlaySha256(e.target.value)}
                placeholder="AA:BB:CC:... (optional for testing)"
                className="w-full rounded-xl bg-black/50 border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-pink-500"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <a
              href="/.well-known/assetlinks.json"
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-cyan-300 hover:underline flex items-center gap-1"
            >
              Verify /.well-known/assetlinks.json
              <ExternalLink className="w-3 h-3" />
            </a>
            <button
              type="button"
              onClick={handleSavePlayConfig}
              disabled={playSaving}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold disabled:opacity-50"
            >
              {playSaving ? 'Saving...' : 'Save Play Console Config'}
            </button>
          </div>
        </div>

        {/* Public & Developer Links + 4-Platform Share */}
        <div className="rounded-2xl bg-white/5 border border-white/15 p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-white/85">Live Public App & Developer Links</span>
            <a
              href={cleanBaseUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-[11px] text-pink-300 hover:text-pink-200 flex items-center gap-1 font-medium"
            >
              Open Live App URL
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>

          <div className="flex items-center gap-2 rounded-xl bg-black/55 border border-white/10 p-2">
            <input
              type="text"
              readOnly
              value={devShareLink}
              className="flex-1 bg-transparent text-xs text-pink-200 px-2 focus:outline-none font-mono-num truncate"
            />
            <button
              type="button"
              onClick={() => handleCopy(devShareLink, 'Developer link copied')}
              className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold flex items-center gap-1.5 shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              Copy Dev Link
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp
            </a>
            <a
              href={googleMailHref}
              target="_blank"
              rel="noopener noreferrer"
              className="py-2.5 px-3 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <Mail className="w-3.5 h-3.5" />
              Google
            </a>
            <a
              href="https://www.tiktok.com/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handleCopy(devShareMessage, 'Copied developer link & notes for TikTok')}
              className="py-2.5 px-3 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <Video className="w-3.5 h-3.5" />
              TikTok
            </a>
            <a
              href="https://www.youtube.com/"
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => handleCopy(devShareMessage, 'Copied developer link & notes for YouTube')}
              className="py-2.5 px-3 rounded-xl bg-red-600 hover:bg-red-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <PlaySquare className="w-3.5 h-3.5" />
              YouTube
            </a>
          </div>

          {copiedNotice && (
            <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-[11px] text-emerald-200 flex items-center gap-2">
              <Check className="w-3.5 h-3.5 shrink-0" />
              <span>{copiedNotice}</span>
            </div>
          )}
        </div>

        {/* Source Bundle Export & Rebuild Commands */}
        <div className="rounded-2xl bg-white/5 border border-white/15 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Terminal className="w-4 h-4 text-pink-400" />
              <span className="text-xs font-bold">Rebuild, Edit & Update Nexify</span>
            </div>
            <a
              href="/api/developer-export"
              download="nexify-developer-source.json"
              className="px-3.5 py-2 rounded-xl bg-[#ec1868] hover:opacity-95 text-white text-xs font-bold flex items-center gap-1.5 transition"
            >
              <Download className="w-3.5 h-3.5" />
              Download Source Bundle
            </a>
          </div>

          <div className="relative rounded-xl bg-black/60 border border-white/10 p-3 font-mono-num text-[11px] text-emerald-300 whitespace-pre-wrap">
            {REBUILD_COMMANDS}
            <button
              type="button"
              onClick={() => handleCopy(REBUILD_COMMANDS, 'Rebuild commands copied')}
              className="mt-2 sm:mt-0 sm:absolute sm:top-2.5 sm:right-2.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] text-white font-sans font-semibold flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              Copy CLI
            </button>
          </div>
        </div>

        {/* Native Companion Starters & Cloud Run */}
        <div className="rounded-2xl bg-white/5 border border-white/15 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-bold text-white/90">
              Native Mobile Starters &amp; Cloud Run (Included in Source Bundle)
            </span>
            <span className="text-[10px] text-white/55 font-mono-num">
              {COMPANION_STARTERS[companionTab].filename}
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {(Object.keys(COMPANION_STARTERS) as Array<keyof typeof COMPANION_STARTERS>).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => setCompanionTab(key)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold border transition ${
                  companionTab === key
                    ? 'bg-pink-600/25 border-pink-400 text-pink-100'
                    : 'bg-black/30 border-white/10 text-white/70'
                }`}
              >
                {COMPANION_STARTERS[key].label}
              </button>
            ))}
          </div>
          <div className="relative rounded-xl bg-black/60 border border-white/10 p-3 font-mono-num text-[11px] text-cyan-200 whitespace-pre-wrap overflow-x-auto">
            {COMPANION_STARTERS[companionTab].snippet}
            <button
              type="button"
              onClick={() =>
                handleCopy(
                  COMPANION_STARTERS[companionTab].snippet,
                  `${COMPANION_STARTERS[companionTab].label} template copied`
                )
              }
              className="mt-2 sm:mt-0 sm:absolute sm:top-2.5 sm:right-2.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/20 text-[10px] text-white font-sans font-semibold flex items-center gap-1"
            >
              <Copy className="w-3 h-3" />
              Copy
            </button>
          </div>
        </div>

        {/* Editable Feature Modules */}
        <div className="space-y-2.5">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white/60 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-pink-400" />
            Core Editable Modules
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            {DEVELOPER_MODULES.map((mod) => (
              <div key={mod.name} className="rounded-2xl bg-white/5 border border-white/10 p-3 space-y-1">
                <div className="text-xs font-bold text-pink-200">{mod.name}</div>
                <p className="text-[11px] text-white/70 leading-relaxed">{mod.summary}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Backend & Real-Time Routes */}
        <div className="space-y-2">
          <h3 className="text-xs font-bold uppercase tracking-wider text-white/60 flex items-center gap-1.5">
            <Database className="w-3.5 h-3.5 text-violet-400" />
            Backend APIs & WebSockets
          </h3>
          <div className="rounded-2xl bg-black/50 border border-white/10 p-3.5 space-y-1.5">
            {API_ENDPOINTS.map((ep) => (
              <div key={ep} className="text-[11px] font-mono-num text-white/80 flex items-start gap-2">
                <Radio className="w-3 h-3 text-emerald-400 shrink-0 mt-0.5" />
                <span>{ep}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
