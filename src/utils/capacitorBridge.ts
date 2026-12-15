import { Capacitor } from '@capacitor/core';
import { App as CapApp } from '@capacitor/app';
import { SplashScreen } from '@capacitor/splash-screen';
import { StatusBar, Style } from '@capacitor/status-bar';
import { resolveHttpApiUrl, resolvePaperWebSocketUrl } from './networkUrls';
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
  return resolveHttpApiUrl(path, {
    isNative: isNativeCapacitor(),
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL as string | undefined,
  });
}

export function resolveWebSocketUrl(token: string): string {
  return resolvePaperWebSocketUrl(token, {
    isNative: isNativeCapacitor(),
    apiBaseUrl: import.meta.env.VITE_API_BASE_URL as string | undefined,
    locationProtocol: typeof window !== 'undefined' ? window.location.protocol : undefined,
    locationHost: typeof window !== 'undefined' ? window.location.host : undefined,
    locationHostname: typeof window !== 'undefined' ? window.location.hostname : undefined,
  });
}

let capacitorFetchInstalled = false;

export function installCapacitorApiFetchBridge(): void {
  if (capacitorFetchInstalled || !isNativeCapacitor()) return;
  if (typeof window === 'undefined' || typeof window.fetch !== 'function') return;

  const nativeFetch = window.fetch.bind(window);
  capacitorFetchInstalled = true;

  window.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    if (typeof input === 'string') {
      if (input.startsWith('/api/') || input === '/api') {
        return nativeFetch(resolveApiUrl(input), init);
      }
      return nativeFetch(input, init);
    }

    if (typeof URL !== 'undefined' && input instanceof URL) {
      if (
        input.origin === window.location.origin &&
        (input.pathname.startsWith('/api/') || input.pathname === '/api')
      ) {
        return nativeFetch(resolveApiUrl(`${input.pathname}${input.search}`), init);
      }
      return nativeFetch(input, init);
    }

    if (typeof Request !== 'undefined' && input instanceof Request) {
      try {
        const parsed = new URL(input.url, window.location.origin);
        if (
          parsed.origin === window.location.origin &&
          (parsed.pathname.startsWith('/api/') || parsed.pathname === '/api')
        ) {
          const rewritten = new Request(resolveApiUrl(`${parsed.pathname}${parsed.search}`), input);
          return nativeFetch(rewritten, init);
        }
      } catch {
        // Fall through to nativeFetch
      }
    }

    return nativeFetch(input, init);
  };
}
