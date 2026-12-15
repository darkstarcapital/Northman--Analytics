import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, CandlestickChart, Lock, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../hooks/useAuth';

function GoogleMark() {
  return (
    <svg className="h-4 w-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fill="#4285F4"
        d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z"
      />
      <path
        fill="#34A853"
        d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z"
      />
      <path
        fill="#FBBC05"
        d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z"
      />
      <path
        fill="#EA4335"
        d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z"
      />
    </svg>
  );
}

export function PaperAuthGate({ children }: { children: React.ReactNode }) {
  const { user, authReady, signingIn, authError, signInWithGoogle, clearAuthError } = useAuth();

  if (!authReady) {
    return (
      <div className="min-h-[62vh] flex items-center justify-center px-4">
        <div className="w-full max-w-md rounded-lg border border-nm-border-subtle bg-nm-bg-card p-6 space-y-4">
          <div className="h-5 w-48 animate-pulse rounded bg-nm-bg-elevated" />
          <div className="h-4 w-full animate-pulse rounded bg-nm-bg-elevated" />
          <div className="h-10 w-full animate-pulse rounded bg-nm-bg-elevated" />
        </div>
      </div>
    );
  }

  if (user) {
    return <>{children}</>;
  }

  return (
    <div className="min-h-[68vh] flex items-center justify-center px-4 py-8">
      <div className="w-full max-w-lg rounded-lg border border-nm-border bg-nm-bg-card p-6 sm:p-8 shadow-2xl space-y-6">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-nm-green/40 bg-nm-green/10 px-2.5 py-1 text-[10px] font-semibold tracking-[0.06em] text-nm-green">
            <CandlestickChart className="h-3.5 w-3.5" />
            <span>PAPER TRADING WORKSPACE</span>
          </span>
          <span className="inline-flex items-center gap-1 text-[11px] font-mono text-nm-text-muted">
            <Lock className="h-3 w-3" />
            <span>Private Account</span>
          </span>
        </div>

        <div className="space-y-2.5">
          <h1 className="text-lg sm:text-xl font-bold tracking-[0.03em] text-nm-text-primary">
            WELCOME TO NORTHMAN PAPER TRADING
          </h1>
          <p className="text-xs sm:text-sm text-nm-text-secondary leading-relaxed">
            A personalised trading workspace to practise, analyse and improve your trading decisions.
          </p>
        </div>

        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3.5 space-y-2 text-[11px] text-nm-text-secondary">
          <div className="flex items-center gap-2 font-medium text-nm-text-primary">
            <ShieldCheck className="h-3.5 w-3.5 text-nm-green shrink-0" />
            <span>Isolated Personal Ledger & Trade Journal</span>
          </div>
          <p className="leading-relaxed text-nm-text-muted">
            Your virtual USD accounts, simulated order fills, margin positions, watchlists, price alerts, and trade journal remain private to your Google profile across sessions.
          </p>
        </div>

        {authError && (
          <div
            role="alert"
            className="flex items-start justify-between gap-2 rounded border border-nm-red/50 bg-nm-red/10 px-3 py-2 text-xs text-nm-red"
          >
            <span>{authError}</span>
            <button
              type="button"
              onClick={clearAuthError}
              className="text-[11px] underline shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}

        <div className="space-y-3">
          <button
            type="button"
            disabled={signingIn}
            onClick={() => void signInWithGoogle()}
            className="flex h-11 w-full items-center justify-center gap-2.5 rounded-md border border-nm-border bg-nm-bg-elevated px-4 text-xs sm:text-sm font-semibold text-nm-text-primary hover:bg-nm-bg-hover hover:border-nm-blue transition-colors disabled:opacity-60 cursor-pointer"
          >
            <GoogleMark />
            <span>{signingIn ? 'Signing in with Google...' : 'Continue with Google'}</span>
          </button>

          <p className="text-center text-[11px] text-nm-text-muted">
            Simulated US equity trading only. Zero real-money execution or external brokerage access.
          </p>
        </div>

        <div className="border-t border-nm-border-subtle pt-4 flex items-center justify-between text-xs">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-nm-text-secondary hover:text-nm-text-primary transition-colors"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>Back to Public Research Terminal</span>
          </Link>
          <Link
            to="/shark-lens"
            className="text-nm-green hover:underline"
          >
            Explore Shark Lens →
          </Link>
        </div>
      </div>
    </div>
  );
}
