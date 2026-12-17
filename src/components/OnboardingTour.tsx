import React, { useState } from 'react';
import { ArrowRight, Briefcase, CheckCircle2, Film, Radio, Sparkles, TrendingUp, User } from 'lucide-react';
import type { UserProfile } from '../types/nexify';

interface OnboardingTourProps {
  profile: UserProfile;
  onComplete: (accountType: 'creator' | 'business') => Promise<void>;
}

const TOUR_STEPS = [
  {
    title: 'TikTok-Style Feed & 12 Categories',
    description: 'Explore Entertainment Center, Comedy, Gaming, Ads, Business, Life Hacks, Streamer, Live, Gifts, Sponsors, Music, and Sports with offline caching.',
    icon: Sparkles,
  },
  {
    title: 'Create, Auto-Sound & CapCut Tools',
    description: 'Pick any video or photo from your gallery, attach and trim trending music automatically, and edit with built-in and CapCut Pro tools.',
    icon: Film,
  },
  {
    title: '2 Free Trial Ads & Business Boosts',
    description: 'Launch 2 ads free with phone, street address, price, and Delivery/Collection or Employment options. Unlock 10 more ads for $1.',
    icon: Briefcase,
  },
  {
    title: 'Go Live, Gifts & Creator Funding',
    description: 'Stream live with co-host tools, receive paid gifts, track Creator Search Insights, and unlock funding at 10K followers or 100K customers.',
    icon: Radio,
  },
];

export const OnboardingTour: React.FC<OnboardingTourProps> = ({ profile, onComplete }) => {
  const [stepIndex, setStepIndex] = useState(0);
  const [accountType, setAccountType] = useState<'creator' | 'business'>(profile.accountType || 'creator');
  const [saving, setSaving] = useState(false);

  const isLastStep = stepIndex === TOUR_STEPS.length;

  const handleFinish = async () => {
    setSaving(true);
    try {
      await onComplete(accountType);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 nx-glass flex items-center justify-center p-4">
      <div className="w-full max-w-md rounded-[28px] bg-[#120b18] border border-white/15 p-6 text-white shadow-2xl space-y-6">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <img
              src="/assets/aistudio/file_00000000926c820ba042adefca648a3a_4995cd4e.png"
              alt="Nexify"
              className="w-11 h-11 rounded-xl object-cover"
              referrerPolicy="no-referrer"
            />
            <div>
              <h2 className="text-lg font-bold font-display">Welcome to Nexify, {profile.displayName}</h2>
              <p className="text-xs text-white/60">Quick Platform Walkthrough</p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleFinish}
            className="text-xs text-white/60 hover:text-white px-2 py-1"
          >
            Skip
          </button>
        </div>

        {/* Progress dots */}
        <div className="flex items-center gap-1.5">
          {[...TOUR_STEPS, { title: 'Account Mode' }].map((_, idx) => (
            <div
              key={idx}
              className={`h-1.5 flex-1 rounded-full transition-all ${
                idx <= stepIndex ? 'bg-gradient-to-r from-pink-500 to-violet-500' : 'bg-white/10'
              }`}
            />
          ))}
        </div>

        {!isLastStep ? (
          <div className="rounded-2xl bg-white/5 border border-white/10 p-5 space-y-3">
            {(() => {
              const Icon = TOUR_STEPS[stepIndex].icon;
              return (
                <div className="w-11 h-11 rounded-xl bg-pink-500/15 border border-pink-500/30 flex items-center justify-center">
                  <Icon className="w-5 h-5 text-pink-400" />
                </div>
              );
            })()}
            <h3 className="text-lg font-bold font-display">{TOUR_STEPS[stepIndex].title}</h3>
            <p className="text-sm text-white/75 leading-relaxed">{TOUR_STEPS[stepIndex].description}</p>
          </div>
        ) : (
          <div className="space-y-3">
            <h3 className="text-base font-bold font-display">Choose Your Primary Nexify Mode</h3>
            <button
              type="button"
              onClick={() => setAccountType('creator')}
              className={`w-full rounded-2xl p-4 border text-left flex items-start gap-3 transition ${
                accountType === 'creator'
                  ? 'bg-pink-500/15 border-pink-500'
                  : 'bg-white/5 border-white/10 hover:bg-white/10'
              }`}
            >
              <User className="w-5 h-5 text-pink-400 mt-0.5 shrink-0" />
              <div className="flex-1">
                <div className="font-semibold text-sm flex items-center justify-between">
                  Creator Account
                  {accountType === 'creator' && <CheckCircle2 className="w-4 h-4 text-pink-400" />}
                </div>
                <p className="text-xs text-white/65 mt-0.5">
                  Earn via Live Gifts, Trends, Sponsors & unlock Creator Funding at 10K followers.
                </p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setAccountType('business')}
              className={`w-full rounded-2xl p-4 border text-left flex items-start gap-3 transition ${
                accountType === 'business'
                  ? 'bg-violet-500/15 border-violet-500'
                  : 'bg-white/5 border-white/10 hover:bg-white/10'
              }`}
            >
              <TrendingUp className="w-5 h-5 text-violet-400 mt-0.5 shrink-0" />
              <div className="flex-1">
                <div className="font-semibold text-sm flex items-center justify-between">
                  Business / Seller Account
                  {accountType === 'business' && <CheckCircle2 className="w-4 h-4 text-violet-400" />}
                </div>
                <p className="text-xs text-white/65 mt-0.5">
                  Start with 2 free trial ads, accept Delivery/Collection & Employment apps, and unlock funding at 100K customers.
                </p>
              </div>
            </button>
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          {stepIndex > 0 ? (
            <button
              type="button"
              onClick={() => setStepIndex((s) => s - 1)}
              className="px-4 py-3 rounded-xl bg-white/10 text-sm font-medium hover:bg-white/15 transition"
            >
              Back
            </button>
          ) : (
            <div />
          )}

          {!isLastStep ? (
            <button
              type="button"
              onClick={() => setStepIndex((s) => s + 1)}
              className="flex-1 py-3 px-5 rounded-xl bg-gradient-to-r from-pink-600 to-violet-600 text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition"
            >
              Next
              <ArrowRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={handleFinish}
              className="flex-1 py-3 px-5 rounded-xl bg-white text-black text-sm font-bold hover:bg-white/90 transition disabled:opacity-60"
            >
              {saving ? 'Setting up profile...' : "I'm in! Start Nexify"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
