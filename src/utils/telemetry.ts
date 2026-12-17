import * as Sentry from '@sentry/react';

let initialized = false;

export function isSentryEnabled(): boolean {
  return Boolean((import.meta.env.VITE_SENTRY_DSN || '').trim());
}

export function initNexifyTelemetry(): void {
  if (initialized || typeof window === 'undefined') return;
  initialized = true;

  // 1. Sentry SDK initialization (when VITE_SENTRY_DSN is configured)
  const sentryDsn = (import.meta.env.VITE_SENTRY_DSN || '').trim();
  if (sentryDsn) {
    try {
      Sentry.init({
        dsn: sentryDsn,
        tracesSampleRate: 0.25,
        replaysOnErrorSampleRate: 0.1,
      });
    } catch {
      // Ignore invalid DSN
    }
  }

  // 2. Crashlytics-style global browser error & rejection bridge
  const reportCrash = (message: string, stack?: string, source = 'window') => {
    fetch('/api/telemetry/crash', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        message: message.slice(0, 400),
        stack: (stack || '').slice(0, 1200),
        source,
        url: window.location.pathname,
        timestamp: new Date().toISOString(),
      }),
    }).catch(() => {});
  };

  window.addEventListener('error', (event) => {
    const msg = event.message || 'Unhandled runtime error';
    if (sentryDsn && event.error) Sentry.captureException(event.error);
    reportCrash(msg, event.error?.stack, 'window.error');
  });

  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason;
    const msg = reason instanceof Error ? reason.message : String(reason || 'Unhandled rejection');
    if (sentryDsn && reason) Sentry.captureException(reason);
    reportCrash(msg, reason instanceof Error ? reason.stack : undefined, 'unhandledrejection');
  });

  // 3. Google Maps Platform Demo Key Two-Tier Client Quota Error Interceptor
  const win = window as unknown as { gm_authFailure?: () => void };
  const prevAuthFail = win.gm_authFailure;
  win.gm_authFailure = () => {
    window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: { reason: 'gm_authFailure' } }));
    prevAuthFail?.();
  };

  const originalConsoleError = console.error;
  console.error = (...args: unknown[]) => {
    const text = args.map((a) => (typeof a === 'string' ? a : String(a))).join(' ');
    if (/OverQuotaMapError|QuotaExceededError|Maps API.*quota/i.test(text)) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded', { detail: { reason: text.slice(0, 200) } }));
    }
    originalConsoleError.apply(console, args);
  };
}

export function captureNexifyException(error: unknown, context?: string) {
  if (isSentryEnabled()) {
    Sentry.captureException(error);
  }
  const msg = error instanceof Error ? error.message : String(error);
  fetch('/api/telemetry/crash', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      message: msg.slice(0, 400),
      stack: error instanceof Error ? (error.stack || '').slice(0, 1200) : '',
      source: context || 'ErrorBoundary',
      timestamp: new Date().toISOString(),
    }),
  }).catch(() => {});
}
