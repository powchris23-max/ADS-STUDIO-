import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  MoreVertical,
  Share,
  Smartphone,
  Sparkles,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface InstallAppModalProps {
  isOpen: boolean;
  onClose: () => void;
  publicAppUrl: string;
}

export const InstallAppModal: React.FC<InstallAppModalProps> = ({
  isOpen,
  onClose,
  publicAppUrl,
}) => {
  const { isInstallable, isInstalled, isIOS, isAndroid, isInIframe, install } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const cleanStandaloneUrl = `${publicAppUrl.split('?')[0].replace(/\/+$/, '').replace('://ais-dev-', '://ais-pre-')}/?test=1`;

  const handleNativeInstall = async () => {
    setInstalling(true);
    setStatusMessage(null);
    const outcome = await install();
    setInstalling(false);
    if (outcome === 'accepted') {
      setStatusMessage('Nexify installed! You can now launch it from your home screen or app drawer.');
    } else if (outcome === 'dismissed') {
      setStatusMessage('Install prompt dismissed. You can tap Install again anytime.');
    } else {
      setStatusMessage('Use your browser Install option below or open the direct link.');
    }
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(cleanStandaloneUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2400);
    } catch {
      // Ignore clipboard failure
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#140c1a] border border-white/15 p-6 text-white space-y-5 max-h-[92vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <img
              src="/pwa-192x192.png"
              alt="Nexify App Icon"
              className="w-12 h-12 rounded-2xl object-cover border border-white/20 shadow-lg shadow-pink-600/20"
            />
            <div>
              <h3 className="text-lg font-bold font-display">Install Nexify App</h3>
              <p className="text-xs text-white/65">Full-screen app, home screen icon & offline feed</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center shrink-0"
            aria-label="Close install modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
          <div className="rounded-2xl bg-white/5 border border-white/10 p-2.5 space-y-1">
            <Smartphone className="w-4 h-4 text-pink-400 mx-auto" />
            <div className="font-semibold">Home Screen</div>
          </div>
          <div className="rounded-2xl bg-white/5 border border-white/10 p-2.5 space-y-1">
            <WifiOff className="w-4 h-4 text-emerald-400 mx-auto" />
            <div className="font-semibold">Offline Feed</div>
          </div>
          <div className="rounded-2xl bg-white/5 border border-white/10 p-2.5 space-y-1">
            <Sparkles className="w-4 h-4 text-violet-300 mx-auto" />
            <div className="font-semibold">Fast Launch</div>
          </div>
        </div>

        {isInstalled ? (
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-500/35 p-4 text-xs text-emerald-200 flex items-center gap-2.5">
            <Check className="w-5 h-5 text-emerald-400 shrink-0" />
            <span>Nexify is already installed and running as a standalone app on this device!</span>
          </div>
        ) : isInstallable ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={handleNativeInstall}
              disabled={installing}
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#ec1868] to-violet-600 hover:opacity-95 text-white font-bold text-sm flex items-center justify-center gap-2 shadow-lg shadow-pink-600/30 transition disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {installing ? 'Opening Install Prompt...' : 'Install Nexify App Now'}
            </button>
            <p className="text-[11px] text-white/60 text-center">
              Installs directly to your {isAndroid ? 'Android home screen' : 'device apps'} with zero app store required.
            </p>
          </div>
        ) : isIOS ? (
          <div className="rounded-2xl bg-white/5 border border-white/15 p-4 space-y-2.5 text-xs">
            <div className="font-bold text-pink-200 flex items-center gap-2">
              <Share className="w-4 h-4 text-pink-400" />
              Install on iPhone or iPad (Safari)
            </div>
            <ol className="space-y-1.5 text-white/80 list-decimal list-inside leading-relaxed">
              <li>
                Open Nexify in <strong>Safari</strong> (if you are in another app, tap Open Standalone Link below).
              </li>
              <li>
                Tap the <strong>Share</strong> icon in Safari&apos;s toolbar.
              </li>
              <li>
                Scroll down and tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.
              </li>
            </ol>
          </div>
        ) : (
          <div className="rounded-2xl bg-white/5 border border-white/15 p-4 space-y-2.5 text-xs">
            <div className="font-bold text-pink-200 flex items-center gap-2">
              <MoreVertical className="w-4 h-4 text-pink-400" />
              {isInIframe ? 'Open Direct App Tab to Install' : 'Install via Browser Menu'}
            </div>
            {isInIframe ? (
              <p className="text-white/75 leading-relaxed">
                Browsers hide the native Install popup inside embedded preview frames. Open Nexify directly in its own browser tab, then tap <strong>Install Nexify App</strong> or the address-bar Install button.
              </p>
            ) : (
              <ol className="space-y-1.5 text-white/80 list-decimal list-inside leading-relaxed">
                <li>
                  Tap your browser&apos;s <strong>Menu (⋮)</strong> or the <strong>Install icon</strong> in the address bar.
                </li>
                <li>
                  Choose <strong>Install Nexify</strong> or <strong>Add to Home Screen</strong>.
                </li>
              </ol>
            )}
          </div>
        )}

        {statusMessage && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3.5 py-2.5 text-xs text-emerald-200">
            {statusMessage}
          </div>
        )}

        {!isInstalled && (
          <div className="space-y-2 pt-1 border-t border-white/10">
            <a
              href={cleanStandaloneUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="w-full py-3 rounded-xl bg-white/10 hover:bg-white/15 text-xs font-bold flex items-center justify-center gap-2 transition"
            >
              <ExternalLink className="w-3.5 h-3.5 text-pink-300" />
              Open Direct Standalone App Link
            </a>
            <div className="flex items-center gap-2 rounded-xl bg-black/50 border border-white/10 p-2">
              <input
                type="text"
                readOnly
                value={cleanStandaloneUrl}
                className="flex-1 bg-transparent text-[11px] text-white/75 px-2 focus:outline-none truncate font-mono-num"
              />
              <button
                type="button"
                onClick={handleCopyUrl}
                className="px-3 py-1.5 rounded-lg bg-white/15 hover:bg-white/25 text-[11px] font-semibold flex items-center gap-1 shrink-0"
              >
                {copiedUrl ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                {copiedUrl ? 'Copied' : 'Copy'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
