import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../../hooks/useOnlineStatus';

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-16 lg:bottom-4 left-3 right-3 sm:right-auto sm:left-4 z-50 flex items-center gap-2 rounded-lg border border-nm-amber/50 bg-nm-bg-card px-3 py-2 text-xs font-medium text-nm-text-primary shadow-lg"
    >
      <WifiOff className="h-3.5 w-3.5 shrink-0 text-nm-amber" aria-hidden="true" />
      <span>Offline Mode — Displaying cached terminal data where available.</span>
    </div>
  );
};
