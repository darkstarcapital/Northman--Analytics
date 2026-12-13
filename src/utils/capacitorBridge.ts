import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import type { ResolvedTheme } from '../utils/theme';

export function isNativeCapacitor(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function syncNativeStatusBar(theme: ResolvedTheme): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    await StatusBar.setOverlaysWebView({ overlay: false });
    await StatusBar.setStyle({
      style: theme === 'dark' ? Style.Dark : Style.Light,
    });
    await StatusBar.setBackgroundColor({
      color: theme === 'dark' ? '#050505' : '#F6F8FB',
    });
  } catch {
    // Ignore on unsupported webviews
  }
}

export async function hideNativeSplash(): Promise<void> {
  if (!isNativeCapacitor()) return;
  try {
    await SplashScreen.hide();
  } catch {
    // Ignore when already hidden
  }
}

export function registerNativeBackHandler(onNavigateBack: () => boolean): () => void {
  if (!isNativeCapacitor()) {
    return () => {};
  }

  let removed = false;
  let handle: { remove: () => Promise<void> } | null = null;

  void CapApp.addListener('backButton', ({ canGoBack }) => {
    const handled = onNavigateBack();
    if (!handled && !canGoBack) {
      void CapApp.exitApp();
    }
  }).then((listener) => {
    if (removed) {
      void listener.remove();
    } else {
      handle = listener;
    }
  });

  return () => {
    removed = true;
    if (handle) {
      void handle.remove();
    }
  };
}

export function resolveApiUrl(path: string): string {
  const base = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.trim();
  if (!base) return path;
  if (/^https?:\/\//i.test(path)) return path;
  return `${base.replace(/\/+$/, '')}${path.startsWith('/') ? path : `/${path}`}`;
}
