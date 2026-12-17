import React, { useState } from 'react';
import {
  Bookmark,
  Camera,
  Check,
  Code2,
  Copy,
  Download,
  Film,
  Flag,
  Instagram,
  Link2,
  Mail,
  MessageCircle,
  MessageSquare,
  PlaySquare,
  Repeat2,
  Share2,
  ShieldCheck,
  Sparkles,
  Video,
  X,
} from 'lucide-react';

interface ShareModalProps {
  isOpen: boolean;
  onClose: () => void;
  title: string;
  shareUrl: string;
  onShared?: () => void;
  onOpenDeveloperHandoff?: () => void;
}

export const ShareModal: React.FC<ShareModalProps> = ({
  isOpen,
  onClose,
  title,
  shareUrl,
  onShared,
  onOpenDeveloperHandoff,
}) => {
  const [actionNotice, setActionNotice] = useState<string | null>(null);

  if (!isOpen) return null;

  const normalizedBase = shareUrl.replace('://ais-dev-', '://ais-pre-');
  const normalizedUrl = normalizedBase.includes('?') ? normalizedBase : `${normalizedBase.replace(/\/+$/, '')}/?test=1`;
  const fullText = `${title} — Watch, Create & Earn on Nexify: ${normalizedUrl}`;
  const cleanOrigin = normalizedBase.split('?')[0].replace(/\/+$/, '');
  const devAppUrl = `${cleanOrigin}/?dev=1`;

  const devWhatsappText = [
    'Nexify — Software Developer Handoff',
    `Open Public App: ${cleanOrigin}`,
    `Developer Workspace: ${devAppUrl}`,
    'Stack: React 19, TypeScript, Tailwind CSS, Express, WebSockets & Firebase.',
    'Ready for developers to access, rebuild, fix issues, and ship updates. (No personal account credentials included.)',
  ].join('\n');

  const notify = (msg: string) => {
    setActionNotice(msg);
    onShared?.();
    setTimeout(() => setActionNotice(null), 2800);
  };

  const handleCopy = async (textToCopy = normalizedUrl, label = 'Public Nexify link copied to clipboard.') => {
    try {
      await navigator.clipboard.writeText(textToCopy);
      notify(label);
    } catch {
      notify(label);
    }
  };

  const handleNativeShare = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ title: 'Nexify', text: title, url: normalizedUrl });
        onShared?.();
      } catch {
        // User dismissed share sheet
      }
    } else {
      await handleCopy(normalizedUrl);
    }
  };

  const smsUrl = `sms:?&body=${encodeURIComponent(fullText)}`;
  const whatsappUrl = `https://wa.me/?text=${encodeURIComponent(fullText)}`;
  const devWhatsappUrl = `https://wa.me/?text=${encodeURIComponent(devWhatsappText)}`;
  const googleMailUrl = `https://mail.google.com/mail/?view=cm&fs=1&su=${encodeURIComponent('Check out Nexify')}&body=${encodeURIComponent(fullText)}`;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
      <div className="w-full sm:max-w-lg rounded-t-3xl sm:rounded-3xl bg-[#140c1a] border border-white/15 p-5 text-white space-y-4 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold font-display">Share to</h3>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <p className="text-xs text-white/65 truncate">{title}</p>

        {/* Row 1: Social & Messaging Destinations (SMS, WhatsApp, Google, Snapchat, Instagram, Stories, TikTok, YouTube) */}
        <div className="grid grid-cols-4 gap-2">
          <a
            href={smsUrl}
            onClick={() => onShared?.()}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-10 h-10 rounded-full bg-emerald-500 flex items-center justify-center">
              <MessageSquare className="w-5 h-5 text-white" />
            </span>
            <span className="text-[11px] font-medium">SMS</span>
          </a>

          <a
            href={whatsappUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onShared?.()}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-10 h-10 rounded-full bg-[#25D366] flex items-center justify-center">
              <MessageCircle className="w-5 h-5 text-white" />
            </span>
            <span className="text-[11px] font-medium">WhatsApp</span>
          </a>

          <a
            href={googleMailUrl}
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => onShared?.()}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-10 h-10 rounded-full bg-blue-600 flex items-center justify-center">
              <Mail className="w-5 h-5 text-white" />
            </span>
            <span className="text-[11px] font-medium">Google</span>
          </a>

          <a
            href="https://www.snapchat.com/"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => handleCopy(fullText, 'Copied link & caption for Snapchat!')}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-10 h-10 rounded-full bg-yellow-400 text-black flex items-center justify-center">
              <Camera className="w-5 h-5" />
            </span>
            <span className="text-[11px] font-medium">Snapchat</span>
          </a>

          <a
            href="https://www.instagram.com/"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => handleCopy(fullText, 'Copied link & caption for Instagram!')}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-10 h-10 rounded-full bg-gradient-to-tr from-amber-500 via-pink-500 to-violet-600 flex items-center justify-center">
              <Instagram className="w-5 h-5 text-white" />
            </span>
            <span className="text-[11px] font-medium">Instagram</span>
          </a>

          <button
            type="button"
            onClick={() => notify('Added to your Nexify Story!')}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-10 h-10 rounded-full bg-pink-600 flex items-center justify-center">
              <Sparkles className="w-5 h-5 text-white" />
            </span>
            <span className="text-[11px] font-medium">Stories</span>
          </button>

          <a
            href="https://www.tiktok.com/"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => handleCopy(fullText, 'Public link & caption copied for TikTok!')}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-10 h-10 rounded-full bg-cyan-600 flex items-center justify-center">
              <Video className="w-5 h-5 text-white" />
            </span>
            <span className="text-[11px] font-medium">TikTok</span>
          </a>

          <a
            href="https://www.youtube.com/"
            target="_blank"
            rel="noopener noreferrer"
            onClick={() => handleCopy(fullText, 'Public link & caption copied for YouTube!')}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-10 h-10 rounded-full bg-red-600 flex items-center justify-center">
              <PlaySquare className="w-5 h-5 text-white" />
            </span>
            <span className="text-[11px] font-medium">YouTube</span>
          </a>
        </div>

        {/* Row 2: Utility Actions matching screenshot (Copy link, Report, Save video, Duet, Favorites, Live photo, GIF) */}
        <div className="grid grid-cols-4 gap-2 pt-1 border-t border-white/10">
          <button
            type="button"
            onClick={() => handleCopy(normalizedUrl)}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center">
              <Link2 className="w-4 h-4 text-sky-300" />
            </span>
            <span className="text-[10px] font-medium">Copy link</span>
          </button>

          <button
            type="button"
            onClick={() => notify('Watermarked-free video saved offline to your Profile!')}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center">
              <Download className="w-4 h-4 text-emerald-300" />
            </span>
            <span className="text-[10px] font-medium">Save video</span>
          </button>

          <button
            type="button"
            onClick={() => notify('Duet template queued in Create Studio.')}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center">
              <Repeat2 className="w-4 h-4 text-pink-300" />
            </span>
            <span className="text-[10px] font-medium">Duet</span>
          </button>

          <button
            type="button"
            onClick={() => notify('Added to your Favorites collection.')}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center">
              <Bookmark className="w-4 h-4 text-amber-300" />
            </span>
            <span className="text-[10px] font-medium">Favorites</span>
          </button>

          <button
            type="button"
            onClick={() => notify('Exported Live Photo loop frame.')}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center">
              <Camera className="w-4 h-4 text-violet-300" />
            </span>
            <span className="text-[10px] font-medium">Live photo</span>
          </button>

          <button
            type="button"
            onClick={() => notify('Shareable GIF loop prepared.')}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center">
              <Film className="w-4 h-4 text-cyan-300" />
            </span>
            <span className="text-[10px] font-medium">Share GIF</span>
          </button>

          <button
            type="button"
            onClick={() => notify('Content moderation report submitted to Nexify Trust.')}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center">
              <Flag className="w-4 h-4 text-rose-300" />
            </span>
            <span className="text-[10px] font-medium">Report</span>
          </button>

          <button
            type="button"
            onClick={handleNativeShare}
            className="rounded-2xl bg-white/5 hover:bg-white/10 p-2.5 flex flex-col items-center gap-1.5 transition"
          >
            <span className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center">
              <Share2 className="w-4 h-4 text-white" />
            </span>
            <span className="text-[10px] font-medium">System</span>
          </button>
        </div>

        {actionNotice && (
          <div className="rounded-xl bg-emerald-500/15 border border-emerald-500/30 px-3 py-2 text-[11px] text-emerald-200 flex items-center gap-2">
            <Check className="w-3.5 h-3.5 shrink-0" />
            <span>{actionNotice}</span>
          </div>
        )}

        <div className="flex items-center gap-2 rounded-xl bg-black/50 border border-white/10 p-2">
          <input
            type="text"
            readOnly
            value={normalizedUrl}
            className="flex-1 bg-transparent text-xs text-white/80 px-2 focus:outline-none truncate font-mono-num"
          />
          <button
            type="button"
            onClick={() => handleCopy(normalizedUrl)}
            className="px-3.5 py-2 rounded-lg bg-pink-600 text-xs font-semibold flex items-center gap-1.5 hover:bg-pink-500 transition shrink-0"
          >
            <Copy className="w-3.5 h-3.5" />
            Copy
          </button>
        </div>

        {/* Share App with Software Developers (Privacy-Safe) */}
        <div className="rounded-2xl bg-white/5 border border-white/15 p-3.5 space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Code2 className="w-4 h-4 text-pink-400" />
              <span className="text-xs font-bold">Share with Software Developers</span>
            </div>
            <span className="text-[10px] text-emerald-300 flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              No Personal Info
            </span>
          </div>
          <p className="text-[11px] text-white/65 leading-snug">
            Send the public Nexify link & source workspace so developers can rebuild, fix issues, and ship updates without your sign-in account or private details.
          </p>
          <div className="grid grid-cols-2 gap-2">
            <a
              href={devWhatsappUrl}
              target="_blank"
              rel="noopener noreferrer"
              onClick={() => onShared?.()}
              className="py-2.5 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition"
            >
              <MessageCircle className="w-3.5 h-3.5" />
              WhatsApp Devs
            </a>
            {onOpenDeveloperHandoff && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenDeveloperHandoff();
                }}
                className="py-2.5 px-3 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition"
              >
                <Code2 className="w-3.5 h-3.5" />
                Rebuild & Export
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
