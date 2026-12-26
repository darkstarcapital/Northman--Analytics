import React, { useEffect, useState } from 'react';
import { ExternalLink, Sparkles } from 'lucide-react';
import type { EconomiaDevelopmentItem } from '../../types/economia';
import { getEconomiaDevelopments } from '../api';
import { EconomiaShell } from '../components/EconomiaShell';
import {
  EcoEmptyPanel,
  EcoErrorPanel,
  EcoLoadingPanel,
  formatEcoDate,
} from '../components/EconomiaCommon';

export function EconomiaDevelopmentsPage() {
  const [items, setItems] = useState<EconomiaDevelopmentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getEconomiaDevelopments(60);
      setItems(res.items);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  return (
    <EconomiaShell>
      <div className="space-y-6">
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--eco-cobalt)' }}>
            Release Log &amp; Statistical Events
          </div>
          <h1 className="mt-1 text-2xl sm:text-3xl font-semibold tracking-[-0.025em]" style={{ color: 'var(--eco-ink)' }}>
            Economic Developments
          </h1>
          <p className="mt-1 text-sm" style={{ color: 'var(--eco-muted)' }}>
            Verified statistical catalogue synchronizations and official dataset ingestion events recorded by NorthMan Economia. Zero fabricated headlines or speculative commentary.
          </p>
        </div>

        {loading && <EcoLoadingPanel label="Loading verified statistical updates..." />}
        {error && !loading && <EcoErrorPanel message={error} onRetry={() => void load()} />}
        {!loading && !error && items.length === 0 && (
          <EcoEmptyPanel
            title="No statistical updates recorded yet"
            description="Official release and synchronization events will appear automatically as Economia refreshes provider catalogues."
          />
        )}

        {!loading && !error && items.length > 0 && (
          <div className="space-y-3">
            {items.map((item) => (
              <article key={item.id} className="eco-card p-5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-2">
                    <Sparkles className="h-3.5 w-3.5" style={{ color: 'var(--eco-teal)' }} />
                    <span className="font-semibold uppercase tracking-[0.06em]" style={{ color: 'var(--eco-cobalt)' }}>
                      {item.providerName}
                    </span>
                    <span style={{ color: 'var(--eco-border-strong)' }}>·</span>
                    <span className="capitalize" style={{ color: 'var(--eco-muted)' }}>
                      {item.kind.replace('_', ' ')}
                    </span>
                  </div>
                  <span className="eco-num" style={{ color: 'var(--eco-muted)' }}>
                    {formatEcoDate(item.eventDate)}
                  </span>
                </div>
                <h2 className="mt-1.5 text-base font-semibold" style={{ color: 'var(--eco-ink)' }}>
                  {item.title}
                </h2>
                <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--eco-ink-soft)' }}>
                  {item.summary}
                </p>
                {item.sourceUrl && (
                  <div className="mt-3">
                    <a
                      href={item.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                      style={{ color: 'var(--eco-cobalt)' }}
                    >
                      <span>Official portal</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </EconomiaShell>
  );
}
