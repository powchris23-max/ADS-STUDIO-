import React, { useEffect, useState } from 'react';
import { CreditCard, Globe, Landmark, Play, ShieldCheck, Smartphone, Wallet, X } from 'lucide-react';
import { OWNER_SETTLEMENT_EMAIL } from '../firebase';
import type { PaymentMethodId } from '../types/nexify';

export interface CheckoutPlan {
  planId: string;
  title: string;
  description: string;
  amountUsd: number;
  txType: 'subscription' | 'ad_pack' | 'boost' | 'gift' | 'market_order';
  recipientId?: string;
}

interface SubscriptionCheckoutModalProps {
  plan: CheckoutPlan | null;
  onClose: () => void;
  onConfirmPayment: (
    plan: CheckoutPlan,
    paymentMethod: PaymentMethodId,
    accountRef: string
  ) => Promise<void>;
}

const METHODS: Array<{
  id: PaymentMethodId;
  label: string;
  sub: string;
  icon: typeof CreditCard;
}> = [
  { id: 'card', label: 'Debit / Credit Card', sub: 'Visa, Mastercard', icon: CreditCard },
  { id: 'paynow', label: 'Paynow Zimbabwe', sub: 'EcoCash · OneMoney · Zimswitch · Visa', icon: Globe },
  { id: 'play_billing', label: 'Google Play Billing', sub: 'Android Play Store / TWA Digital Goods', icon: Play },
  { id: 'ecocash', label: 'EcoCash / Mobile Money', sub: 'Direct mobile money push', icon: Smartphone },
  { id: 'bank_transfer', label: 'Instant Bank Transfer', sub: 'Direct bank rail', icon: Landmark },
  { id: 'wallet', label: 'Nexify Earnings Wallet', sub: 'Use creator balance', icon: Wallet },
];

export const SubscriptionCheckoutModal: React.FC<SubscriptionCheckoutModalProps> = ({
  plan,
  onClose,
  onConfirmPayment,
}) => {
  const [method, setMethod] = useState<PaymentMethodId>('card');
  const [accountRef, setAccountRef] = useState('');
  const [processing, setProcessing] = useState(false);
  const [playBillingNote, setPlayBillingNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (method !== 'play_billing') {
      setPlayBillingNote(null);
      return;
    }
    const dg = (window as unknown as {
      getDigitalGoodsService?: (provider: string) => Promise<{ getDetails?: (skus: string[]) => Promise<unknown[]> }>;
    }).getDigitalGoodsService;
    if (typeof dg === 'function') {
      dg('https://play.google.com/billing')
        .then(() => setPlayBillingNote('Google Play Digital Goods Service active in Android TWA.'))
        .catch(() => setPlayBillingNote('Browser preview mode — Play Billing executes natively inside Android APK/AAB.'));
    } else {
      setPlayBillingNote('Android TWA Play Billing ready (install via Google Play Console build for native IAP sheet).');
    }
  }, [method]);

  if (!plan) return null;

  const handlePay = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if ((method === 'card' || method === 'ecocash') && accountRef.trim().length < 4) {
      setError(
        method === 'card'
          ? 'Enter last 4 digits or cardholder reference.'
          : 'Enter your mobile money number.'
      );
      return;
    }
    setProcessing(true);
    try {
      await onConfirmPayment(plan, method, accountRef.trim() || 'verified');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment failed');
    } finally {
      setProcessing(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 nx-glass flex items-end sm:items-center justify-center p-0 sm:p-4">
      <form
        onSubmit={handlePay}
        className="w-full sm:max-w-md rounded-t-3xl sm:rounded-3xl bg-[#130c1a] border border-white/15 p-6 text-white space-y-5 max-h-[92vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-lg font-bold font-display">{plan.title}</h3>
            <p className="text-xs text-white/65 mt-0.5">{plan.description}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-white/10 flex items-center justify-center hover:bg-white/20 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="rounded-2xl bg-gradient-to-r from-pink-600/20 to-violet-600/20 border border-pink-500/30 p-4 flex items-center justify-between">
          <div>
            <div className="text-xs text-white/70">Total Due</div>
            <div className="text-2xl font-bold font-mono-num">${plan.amountUsd.toFixed(2)}</div>
          </div>
          <div className="text-right text-[11px] text-white/65">
            <div>Owner Bank Settlement</div>
            <div className="text-pink-300 font-medium">{OWNER_SETTLEMENT_EMAIL}</div>
          </div>
        </div>

        <div className="space-y-2">
          <div className="text-xs font-semibold text-white/75">Select Payment Method</div>
          <div className="grid grid-cols-1 gap-2">
            {METHODS.map((m) => {
              const Icon = m.icon;
              const active = method === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setMethod(m.id)}
                  className={`flex items-center gap-3 p-3 rounded-xl border text-left transition ${
                    active
                      ? 'bg-pink-500/15 border-pink-500'
                      : 'bg-white/5 border-white/10 hover:bg-white/10'
                  }`}
                >
                  <Icon className={`w-5 h-5 ${active ? 'text-pink-400' : 'text-white/60'}`} />
                  <div className="flex-1">
                    <div className="text-sm font-semibold">{m.label}</div>
                    <div className="text-[11px] text-white/55">{m.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {playBillingNote && (
          <div className="rounded-xl bg-emerald-500/10 border border-emerald-400/30 px-3 py-2 text-[11px] text-emerald-200">
            {playBillingNote}
          </div>
        )}

        {(method === 'card' || method === 'ecocash' || method === 'paynow' || method === 'bank_transfer') && (
          <div>
            <label className="block text-xs text-white/70 mb-1.5">
              {method === 'card'
                ? 'Card Number / Reference'
                : method === 'ecocash'
                ? 'Mobile Money Phone Number'
                : method === 'paynow'
                ? 'Paynow Phone / Email (optional)'
                : 'Bank Account Reference'}
            </label>
            <input
              type="text"
              value={accountRef}
              onChange={(e) => setAccountRef(e.target.value)}
              placeholder={
                method === 'card'
                  ? '4242 •••• •••• 4242'
                  : method === 'ecocash'
                  ? '+263 77 123 4567'
                  : method === 'paynow'
                  ? '0771234567 or payer@email.com'
                  : 'IBAN / Account #8821'
              }
              className="w-full rounded-xl bg-black/50 border border-white/15 px-3.5 py-2.5 text-sm text-white placeholder:text-white/35 focus:outline-none focus:border-pink-500"
            />
          </div>
        )}

        {error && (
          <div className="rounded-xl bg-rose-500/15 border border-rose-500/30 px-3 py-2 text-xs text-rose-200">
            {error}
          </div>
        )}

        <div className="flex items-center gap-2 text-[11px] text-white/60">
          <ShieldCheck className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>Encrypted checkout · Instant feature & ledger activation</span>
        </div>

        <button
          type="submit"
          disabled={processing}
          className="w-full py-3.5 rounded-xl bg-gradient-to-r from-pink-600 to-violet-600 text-white font-semibold text-sm hover:opacity-95 transition disabled:opacity-60"
        >
          {processing ? 'Processing Payment...' : `Pay $${plan.amountUsd.toFixed(2)} Now`}
        </button>
      </form>
    </div>
  );
};
