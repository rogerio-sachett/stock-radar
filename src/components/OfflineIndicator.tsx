import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../hooks/useOnlineStatus';
import { LangMode } from '../types';

interface OfflineIndicatorProps {
  lang: LangMode;
}

export function OfflineIndicator({ lang }: OfflineIndicatorProps) {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-[calc(5rem+env(safe-area-inset-bottom))] left-4 z-50 inline-flex items-center gap-2 rounded-xl border border-[var(--ra-outline-variant)] bg-[var(--ra-surface-lowest)] px-3.5 py-2 text-xs font-medium text-[var(--ra-on-surface)] shadow-lg"
    >
      <WifiOff className="w-3.5 h-3.5 text-[var(--ra-loss)] shrink-0" aria-hidden="true" />
      <span>
        {lang === 'en'
          ? 'Offline mode — showing cached quotes'
          : 'Modo offline — exibindo cotações em cache'}
      </span>
    </div>
  );
}
