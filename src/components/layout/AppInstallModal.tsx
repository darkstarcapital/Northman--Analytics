import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Download,
  ExternalLink,
  Layers,
  Moon,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Sun,
  WifiOff,
  X,
} from 'lucide-react';
import { usePWAInstall } from '../../hooks/usePWAInstall';
import { cn } from '../../utils/cn';

interface AppInstallModalProps {
  open: boolean;
  onClose: () => void;
}

const ANDROID_PACKAGE_ID = 'com.northman.analytics';

export const AppInstallModal: React.FC<AppInstallModalProps> = ({ open, onClose }) => {
  const { isInstallable, isInstalled, isIOS, installApp } = usePWAInstall();
  const [installing, setInstalling] = useState(false);
  const [installSuccess, setInstallSuccess] = useState(false);

  const playStoreUrl = (import.meta.env.VITE_PLAY_STORE_URL as string | undefined)?.trim() || '';
  const androidApkUrl = (import.meta.env.VITE_ANDROID_APK_URL as string | undefined)?.trim() || '';

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  if (!open) return null;

  const handleInstallClick = async () => {
    setInstalling(true);
    try {
      const accepted = await installApp();
      if (accepted) {
        setInstallSuccess(true);
      }
    } finally {
      setInstalling(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-950/60 dark:bg-black/75 p-0 sm:p-4 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-labelledby="northman-app-modal-title"
      data-testid="app-install-modal"
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl max-h-[90dvh] overflow-y-auto rounded-t-2xl sm:rounded-xl border border-nm-border bg-nm-bg-card text-nm-text-primary shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="sticky top-0 z-10 flex items-start justify-between gap-3 border-b border-nm-border-subtle bg-nm-bg-secondary px-5 py-4">
          <div className="flex items-start gap-3 min-w-0">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-nm-border bg-nm-bg-elevated text-nm-green">
              <Smartphone className="h-5 w-5" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <h2
                id="northman-app-modal-title"
                className="text-base sm:text-lg font-semibold text-nm-text-primary"
              >
                NorthMan Analytics for Android
              </h2>
              <p className="text-xs text-nm-text-secondary mt-0.5">
                Your financial intelligence platform, wherever you go.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close app download dialog"
            data-testid="app-install-modal-close"
            className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-md border border-nm-border bg-nm-bg-elevated text-nm-text-secondary hover:text-nm-text-primary transition-colors cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 space-y-5">
          {/* Primary Install Card */}
          <div className="rounded-lg border border-nm-border bg-nm-bg-elevated p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold uppercase tracking-[0.06em] text-nm-green">
                Instant Mobile & Desktop App (PWA)
              </div>
              <span className="font-mono text-[11px] text-nm-text-muted">
                Standalone · Zero Store Wait
              </span>
            </div>

            {isInstalled || installSuccess ? (
              <div className="flex items-center gap-2.5 rounded-md border border-nm-green/35 bg-nm-green/10 px-3 py-2.5 text-xs text-nm-text-primary">
                <CheckCircle2 className="h-4 w-4 shrink-0 text-nm-green" aria-hidden="true" />
                <span>
                  NorthMan Analytics is installed and running in standalone app mode on this device.
                </span>
              </div>
            ) : isInstallable ? (
              <div className="space-y-2.5">
                <p className="text-xs text-nm-text-secondary leading-relaxed">
                  Install NorthMan directly onto your Android home screen or desktop for full-screen launch, offline access to cached research, and instant theme sync.
                </p>
                <button
                  type="button"
                  disabled={installing}
                  onClick={() => void handleInstallClick()}
                  data-testid="pwa-install-trigger"
                  className={cn(
                    'inline-flex w-full sm:w-auto min-h-[44px] items-center justify-center gap-2 rounded-md bg-nm-green px-4 py-2.5 text-xs font-semibold text-white dark:text-nm-bg-primary transition-opacity cursor-pointer',
                    installing ? 'opacity-70' : 'hover:opacity-90'
                  )}
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>{installing ? 'Preparing Install...' : 'Install NorthMan App'}</span>
                </button>
              </div>
            ) : isIOS ? (
              <div className="space-y-2 text-xs text-nm-text-secondary leading-relaxed">
                <p className="font-medium text-nm-text-primary">
                  Install on iPhone or iPad (Safari):
                </p>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>Tap the <strong>Share</strong> icon in your Safari toolbar.</li>
                  <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                  <li>Tap <strong>Add</strong> to launch NorthMan in full-screen standalone mode.</li>
                </ol>
              </div>
            ) : (
              <div className="space-y-2 text-xs text-nm-text-secondary leading-relaxed">
                <p>
                  You can install NorthMan Analytics straight from your Android or desktop Chromium browser:
                </p>
                <ol className="list-decimal pl-4 space-y-1">
                  <li>Open the browser menu (<strong>⋮</strong> in Chrome on Android, or the install icon in the desktop address bar).</li>
                  <li>Select <strong>Install app</strong> or <strong>Add to Home screen</strong>.</li>
                </ol>
              </div>
            )}
          </div>

          {/* Native Android Package Section */}
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-secondary p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="text-xs font-semibold text-nm-text-primary">
                Native Android Application Package
              </div>
              <code className="rounded border border-nm-border bg-nm-bg-card px-2 py-0.5 font-mono text-[11px] text-nm-blue">
                {ANDROID_PACKAGE_ID}
              </code>
            </div>

            <p className="text-xs text-nm-text-secondary leading-relaxed">
              NorthMan ships a dedicated Capacitor Android wrapper targeting mobile ergonomic touch targets, safe-area cutouts, Android hardware back-navigation, and synced system status bar themes.
            </p>

            {(playStoreUrl || androidApkUrl) ? (
              <div className="flex flex-wrap gap-2.5 pt-1">
                {playStoreUrl && (
                  <a
                    href={playStoreUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-md bg-nm-blue px-3.5 py-2 text-xs font-semibold text-white dark:text-nm-bg-primary hover:opacity-90 transition-opacity"
                  >
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Open on Google Play</span>
                  </a>
                )}
                {androidApkUrl && (
                  <a
                    href={androidApkUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-md border border-nm-border bg-nm-bg-card px-3.5 py-2 text-xs font-semibold text-nm-text-primary hover:border-nm-green transition-colors"
                  >
                    <Download className="h-3.5 w-3.5 text-nm-green" aria-hidden="true" />
                    <span>Download Signed Android APK</span>
                  </a>
                )}
              </div>
            ) : (
              <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card px-3 py-2 text-[11px] text-nm-text-muted">
                Signed Play Store / APK distribution links appear here once published from Android Studio using the bundled Capacitor Android project. Use the instant Chromium PWA install above to run NorthMan as an app right now.
              </div>
            )}
          </div>

          {/* Mobile Feature Highlights */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="flex items-start gap-2.5 rounded-md border border-nm-border-subtle bg-nm-bg-elevated p-3">
              <Sparkles className="h-4 w-4 shrink-0 text-nm-green mt-0.5" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold text-nm-text-primary">NorthMan AI & Terminal</div>
                <div className="text-[11px] text-nm-text-secondary">
                  Full equity, ETF, mutual fund, debt, RiskRay, and AI analyst workflows.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-md border border-nm-border-subtle bg-nm-bg-elevated p-3">
              <Layers className="h-4 w-4 shrink-0 text-nm-blue mt-0.5" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold text-nm-text-primary">Touch-First Navigation</div>
                <div className="text-[11px] text-nm-text-secondary">
                  Ergonomic 5-tab mobile bar, More workspace sheet, and 44px touch targets.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-md border border-nm-border-subtle bg-nm-bg-elevated p-3">
              <span className="flex shrink-0 items-center text-nm-amber mt-0.5">
                <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                <Moon className="h-3.5 w-3.5 -ml-0.5" aria-hidden="true" />
              </span>
              <div>
                <div className="text-xs font-semibold text-nm-text-primary">Light & Dark Themes</div>
                <div className="text-[11px] text-nm-text-secondary">
                  Instant theme switching synchronized across web and Android status bar.
                </div>
              </div>
            </div>
            <div className="flex items-start gap-2.5 rounded-md border border-nm-border-subtle bg-nm-bg-elevated p-3">
              <WifiOff className="h-4 w-4 shrink-0 text-nm-amber mt-0.5" aria-hidden="true" />
              <div>
                <div className="text-xs font-semibold text-nm-text-primary">Offline Cache Ready</div>
                <div className="text-[11px] text-nm-text-secondary">
                  Service worker asset caching with clear offline connectivity indicator.
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-center justify-between border-t border-nm-border-subtle pt-3 text-[11px] text-nm-text-muted">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-nm-green" aria-hidden="true" />
              <span>Official NorthMan Analytics Release · No third-party adware</span>
            </span>
            <button
              type="button"
              onClick={onClose}
              className="font-medium text-nm-text-secondary hover:text-nm-text-primary cursor-pointer"
            >
              Done
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
