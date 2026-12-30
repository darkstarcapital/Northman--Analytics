import { useCallback, useEffect, useState } from 'react';

const STORAGE_KEY = 'northman_mf_watchlist';
const SYNC_EVENT = 'northman:mf-watchlist-updated';

function readWatchlist(): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return Array.from(
      new Set(
        parsed
          .map((item) => String(item).trim())
          .filter((code) => /^\d+$/.test(code))
      )
    );
  } catch {
    return [];
  }
}

function writeWatchlist(codes: string[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(codes));
    window.dispatchEvent(new CustomEvent(SYNC_EVENT, { detail: codes }));
  } catch {
    // Ignore storage quota or private-mode errors cleanly
  }
}

export function useMutualFundWatchlist() {
  const [codes, setCodes] = useState<string[]>(() => readWatchlist());

  useEffect(() => {
    const handleSync = (ev: Event) => {
      const custom = ev as CustomEvent<string[]>;
      if (Array.isArray(custom.detail)) {
        setCodes(custom.detail);
      } else {
        setCodes(readWatchlist());
      }
    };
    const handleStorage = (ev: StorageEvent) => {
      if (ev.key === STORAGE_KEY) {
        setCodes(readWatchlist());
      }
    };
    window.addEventListener(SYNC_EVENT, handleSync);
    window.addEventListener('storage', handleStorage);
    return () => {
      window.removeEventListener(SYNC_EVENT, handleSync);
      window.removeEventListener('storage', handleStorage);
    };
  }, []);

  const isSaved = useCallback(
    (schemeCode: string) => codes.includes(schemeCode.trim()),
    [codes]
  );

  const toggleSaved = useCallback((schemeCode: string) => {
    const clean = schemeCode.trim();
    if (!/^\d+$/.test(clean)) return;
    setCodes((prev) => {
      const next = prev.includes(clean)
        ? prev.filter((c) => c !== clean)
        : [clean, ...prev];
      writeWatchlist(next);
      return next;
    });
  }, []);

  return {
    savedCodes: codes,
    savedCount: codes.length,
    isSaved,
    toggleSaved,
  };
}
