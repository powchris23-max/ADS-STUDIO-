import React, { useState } from 'react';
import { Check, Download, Globe, Phone, Play, ShieldCheck, Smartphone } from 'lucide-react';
import type { DeviceContext } from '../types/nexify';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface LoginScreenProps {
  deviceContext: DeviceContext;
  onGoogleLogin: (phoneInput: string) => Promise<void>;
  onEnterTesterMode: (phoneInput?: string) => void;
  onOpenInstall: () => void;
  loading: boolean;
  errorMsg: string | null;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  deviceContext,
  onGoogleLogin,
  onEnterTesterMode,
  onOpenInstall,
  loading,
  errorMsg,
}) => {
  const [phoneNumber, setPhoneNumber] = useState('');
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [localError, setLocalError] = useState<string | null>(null);
  const { isInstallable, isInstalled, install } = usePWAInstall();

  const handleContinue = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!agreedTerms) {
      setLocalError('Please agree to the Terms & Condition & Privacy Policy to continue.');
      return;
    }
    const cleanPhone = phoneNumber.trim();
    if (cleanPhone && cleanPhone.replace(/\D/g, '').length < 6) {
      setLocalError('Enter a valid mobile number or continue directly with Gmail.');
      return;
    }
    await onGoogleLogin(cleanPhone ? `${deviceContext.dialCode} ${cleanPhone}` : '');
  };

  const handleGmailClick = async () => {
    setLocalError(null);
    if (!agreedTerms) {
      setLocalError('Please agree to the Terms & Condition & Privacy Policy to continue.');
      return;
    }
    const cleanPhone = phoneNumber.trim();
    await onGoogleLogin(cleanPhone ? `${deviceContext.dialCode} ${cleanPhone}` : '');
  };

  return (
    <div className="min-h-screen w-full nx-crimson-bg text-white flex flex-col lg:flex-row items-center justify-center px-4 py-8 lg:px-12 gap-10">
      {/* Left Desktop Brand Showcase */}
      <div className="hidden lg:flex flex-col max-w-lg space-y-6 pr-6">
        <div className="flex items-center gap-4">
          <img
            src="/assets/aistudio/file_000000003fc082118cb89e9aa0880d7f_7374322e.png"
            alt="Nexify"
            className="w-16 h-16 rounded-2xl object-cover shadow-lg shadow-pink-600/30"
            referrerPolicy="no-referrer"
          />
          <div>
            <h1 className="text-4xl font-extrabold font-display tracking-tight">Nexify</h1>
            <p className="text-sm text-pink-200/80">Watch · Create · Share · Earn</p>
          </div>
        </div>
        <h2 className="text-3xl font-bold font-display leading-tight text-balance">
          Short-Video Social, Pro Creator Studio & Local Business Marketplace
        </h2>
        <p className="text-sm text-white/75 leading-relaxed">
          Sign in with your own personal Google account on any device. Your For You feed, creator profile, CapCut tools, 2 free trial ads, live rooms, and cross-device data sync automatically to your device and location.
        </p>
        <div className="grid grid-cols-2 gap-3 text-xs text-white/80">
          <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-1">
            <div className="font-semibold text-pink-300">2 Free Trial Ads</div>
            <p className="text-white/65">Business, Product Delivery/Collection & Employment ads, then $1 for 10 ads.</p>
          </div>
          <div className="rounded-2xl bg-white/5 border border-white/10 p-4 space-y-1">
            <div className="font-semibold text-pink-300">Live & Creator Funding</div>
            <p className="text-white/65">Unlock Creator Funding at 10K followers and Business Funding at 100K customers.</p>
          </div>
        </div>
      </div>

      {/* Main Login Card matching mockup exactly */}
      <div className="w-full max-w-[440px] rounded-[28px] bg-[#09050d]/85 nx-glass border border-white/10 px-7 py-10 shadow-2xl shadow-pink-950/50">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-16 h-16 rounded-full border-2 border-pink-500 flex items-center justify-center mb-5 shadow-lg shadow-pink-600/25 bg-pink-500/10">
            <Play className="w-7 h-7 text-pink-500 fill-pink-500/20 ml-0.5" />
          </div>
          <h2 className="text-2xl font-bold font-display text-white">Hello!</h2>
          <p className="text-sm text-white/75 mt-1">Login In your account.</p>
        </div>

        <form onSubmit={handleContinue} className="space-y-4">
          <div className="relative flex items-center rounded-xl border border-pink-500/60 bg-black/40 px-3.5 py-3 focus-within:border-pink-400 transition">
            <Phone className="w-4 h-4 text-white/55 mr-2.5 shrink-0" />
            <span className="text-xs font-mono-num text-pink-300 mr-2 pr-2 border-r border-white/15 shrink-0">
              {deviceContext.dialCode}
            </span>
            <input
              type="tel"
              value={phoneNumber}
              onChange={(e) => setPhoneNumber(e.target.value)}
              placeholder="Mobile Number"
              className="w-full bg-transparent text-sm text-white placeholder:text-white/45 focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#f42b7b] to-[#ff85a2] text-white font-semibold text-sm shadow-lg shadow-pink-600/25 hover:opacity-95 active:scale-[0.99] transition disabled:opacity-60"
          >
            {loading ? 'Connecting Account...' : 'Continue'}
          </button>

          <label className="flex items-start gap-2.5 text-xs text-white/75 cursor-pointer select-none pt-1">
            <button
              type="button"
              onClick={() => setAgreedTerms(!agreedTerms)}
              aria-label="Agree to Terms and Privacy Policy"
              className={`w-4 h-4 mt-0.5 rounded flex items-center justify-center border shrink-0 transition ${
                agreedTerms
                  ? 'bg-white text-black border-white'
                  : 'border-white/40 bg-transparent'
              }`}
            >
              {agreedTerms && <Check className="w-3 h-3 stroke-[3]" />}
            </button>
            <span>
              By Continue you agree to{' '}
              <span className="text-pink-400 font-medium">Terms & Condition</span> &{' '}
              <span className="text-pink-400 font-medium">Privacy Policy</span>
            </span>
          </label>
        </form>

        <div className="my-6 flex items-center gap-3">
          <div className="h-px flex-1 bg-white/10" />
          <span className="text-xs text-white/60 font-medium">Or</span>
          <div className="h-px flex-1 bg-white/10" />
        </div>

        <button
          type="button"
          onClick={handleGmailClick}
          disabled={loading}
          className="w-full py-3.5 px-4 rounded-full border border-white/25 bg-white/5 hover:bg-white/10 flex items-center justify-center gap-3 text-sm font-medium text-white transition active:scale-[0.99] disabled:opacity-60"
        >
          <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.5 3.9-5.5 3.9-3.3 0-6-2.7-6-6s2.7-6 6-6c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.7 3.4 14.6 2.5 12 2.5 6.8 2.5 2.5 6.8 2.5 12s4.3 9.5 9.5 9.5c5.5 0 9.1-3.9 9.1-9.3 0-.6-.1-1.1-.2-1.6H12z" />
          </svg>
          <span>Login with Gmail</span>
        </button>

        <button
          type="button"
          onClick={() => onEnterTesterMode(phoneNumber.trim() ? `${deviceContext.dialCode} ${phoneNumber.trim()}` : '')}
          className="mt-3 w-full py-3 px-4 rounded-full bg-white/10 hover:bg-white/15 border border-pink-500/35 text-xs font-semibold text-pink-200 flex items-center justify-center gap-2 transition"
        >
          <Play className="w-3.5 h-3.5 text-pink-400" />
          <span>Explore & Test App on This Device</span>
        </button>

        {(localError || errorMsg) && (
          <div className="mt-4 rounded-xl bg-rose-500/15 border border-rose-400/30 px-3.5 py-2.5 text-xs text-rose-200 space-y-2">
            <div>{localError || errorMsg}</div>
            {errorMsg && (
              <button
                type="button"
                onClick={() => onEnterTesterMode(phoneNumber.trim() ? `${deviceContext.dialCode} ${phoneNumber.trim()}` : '')}
                className="w-full py-2 rounded-lg bg-pink-600 hover:bg-pink-500 text-white font-semibold text-xs transition"
              >
                Continue as Guest Tester on This Device
              </button>
            )}
          </div>
        )}

        {/* Live Device & Region Context + Install App */}
        <div className="mt-7 pt-5 border-t border-white/10 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-white/60">
            <span className="flex items-center gap-1.5">
              <Globe className="w-3.5 h-3.5 text-pink-400" />
              {deviceContext.locationLabel} ({deviceContext.dialCode})
            </span>
            <span className="flex items-center gap-1.5 font-mono-num">
              <Smartphone className="w-3.5 h-3.5 text-violet-400" />
              {deviceContext.os} · {deviceContext.ip}
            </span>
          </div>

          <div className="flex items-center justify-between gap-2 text-[11px] text-white/55">
            <span className="flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
              Personal account sign-in per device
            </span>
            {!isInstalled && (
              <button
                type="button"
                onClick={async () => {
                  if (isInstallable) {
                    const res = await install();
                    if (res === 'accepted') return;
                  }
                  onOpenInstall();
                }}
                className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-pink-600/20 border border-pink-500/40 text-pink-200 hover:bg-pink-600/30 font-semibold transition"
              >
                <Download className="w-3.5 h-3.5" />
                Install App
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
