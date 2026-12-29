import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTerminalData } from '../../hooks/useTerminalData';
import {
  formatIndianNumber,
  formatINR,
  formatInternationalNumber,
  formatSignedPercent,
} from '../../utils/formatters';
import { resolveBenchmarkIndexRoute } from '../../utils/indexMapping';
import { selectTickerEquities } from '../../utils/marketMath';
import { cn } from '../../utils/cn';

const STATUS_BADGE: Record<string, { label: string; tone: string }> = {
  live: { label: 'LIVE', tone: 'text-nm-green' },
  delayed: { label: '15M', tone: 'text-nm-blue' },
  closed: { label: 'CLOSED', tone: 'text-nm-text-muted' },
  snapshot: { label: 'SNAP', tone: 'text-nm-amber' },
  unavailable: { label: 'OFFLINE', tone: 'text-nm-red' },
};

const FLAGSHIP_INDEX_ORDER = ['nifty50', 'sensex', 'sp500'] as const;

export function LiveMarketTicker() {
  const { tickers, allConstituents, feedStatus, workspace } = useTerminalData();
  const numFmt = workspace.settings.numberFormat;
  const [touchPaused, setTouchPaused] = useState(false);
  const resumeTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    };
  }, []);

  const flagshipIndices = useMemo(() => {
    const picked: typeof tickers = [];
    for (const key of FLAGSHIP_INDEX_ORDER) {
      const match = tickers.find((t) => {
        const cleanId = (t.id ?? '').trim().toLowerCase();
        const cleanSym = (t.symbol ?? '').trim().toUpperCase();
        if (key === 'nifty50') return cleanId === 'nifty50' || cleanSym === 'NIFTY 50';
        if (key === 'sensex') return cleanId === 'sensex' || cleanSym === 'SENSEX';
        return cleanId === 'sp500' || cleanSym === 'S&P 500';
      });
      if (match) picked.push(match);
    }
    return picked;
  }, [tickers]);

  const tickerItems = useMemo(
    () => selectTickerEquities(allConstituents, 15),
    [allConstituents]
  );

  if (flagshipIndices.length === 0 && tickerItems.length === 0) return null;

  const statusInfo = STATUS_BADGE[feedStatus] ?? STATUS_BADGE.snapshot;
  const formatIndexVal = (v: number) =>
    numFmt === 'indian' ? formatIndianNumber(v, 2) : formatInternationalNumber(v, 2);

  const handleTouchStart = () => {
    setTouchPaused(true);
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
  };

  const handleTouchEnd = () => {
    if (resumeTimerRef.current !== null) window.clearTimeout(resumeTimerRef.current);
    resumeTimerRef.current = window.setTimeout(() => setTouchPaused(false), 3200);
  };

  const renderGroup = (isDuplicate: boolean) => (
    <div
      className="flex shrink-0 items-center"
      aria-hidden={isDuplicate ? 'true' : undefined}
    >
      {flagshipIndices.map((idx) => {
        const isPos = idx.changePercent > 0;
        const isNeg = idx.changePercent < 0;
        const arrow = isPos ? '▲' : isNeg ? '▼' : '—';
        const toneClass = isPos
          ? 'text-nm-green'
          : isNeg
            ? 'text-nm-red'
            : 'text-nm-text-secondary';

        return (
          <Link
            key={`${isDuplicate ? 'dup' : 'main'}-idx-${idx.id}`}
            to={resolveBenchmarkIndexRoute(idx.id, idx.symbol, idx.region)}
            tabIndex={isDuplicate ? -1 : undefined}
            className="group inline-flex shrink-0 items-center gap-1.5 md:gap-2 border-r border-nm-border-subtle bg-nm-bg-secondary/55 px-2.5 md:px-3.5 py-1.5 hover:bg-nm-bg-elevated transition-colors whitespace-nowrap"
          >
            <span
              className="h-1.5 w-1.5 shrink-0 rounded-full bg-nm-blue/80"
              aria-hidden="true"
            />
            <span className="font-mono text-[11px] font-bold tracking-wide text-nm-text-primary group-hover:text-nm-blue transition-colors">
              {idx.symbol}
            </span>
            <span className="font-mono text-[11px] font-semibold tabular-nums text-nm-text-primary">
              {formatIndexVal(idx.value)}
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1 font-mono text-[11px] font-medium tabular-nums',
                toneClass
              )}
            >
              <span className="text-[8px] leading-none" aria-hidden="true">
                {arrow}
              </span>
              <span>{formatSignedPercent(idx.changePercent)}</span>
            </span>
          </Link>
        );
      })}

      {tickerItems.map((item) => {
        const isPos = item.changePercent > 0;
        const isNeg = item.changePercent < 0;
        const arrow = isPos ? '▲' : isNeg ? '▼' : '—';
        const toneClass = isPos
          ? 'text-nm-green'
          : isNeg
            ? 'text-nm-red'
            : 'text-nm-text-secondary';

        return (
          <Link
            key={`${isDuplicate ? 'dup' : 'main'}-${item.indexId}-${item.symbol}`}
            to={`/research?symbol=${encodeURIComponent(item.symbol)}`}
            tabIndex={isDuplicate ? -1 : undefined}
            className="group inline-flex shrink-0 items-center gap-1.5 md:gap-2 border-r border-nm-border-subtle px-2.5 md:px-3.5 py-1.5 hover:bg-nm-bg-elevated transition-colors whitespace-nowrap"
          >
            <span className="font-mono text-[11px] font-semibold tracking-wide text-nm-text-primary group-hover:text-nm-green transition-colors">
              {item.symbol}
            </span>
            <span className="hidden md:inline text-[11px] text-slate-400 max-w-[140px] truncate">
              {item.name}
            </span>
            <span className="font-mono text-[11px] font-medium tabular-nums text-nm-text-primary">
              {formatINR(item.price, 2, numFmt)}
            </span>
            <span
              className={cn(
                'inline-flex items-center gap-1 font-mono text-[11px] font-medium tabular-nums',
                toneClass
              )}
            >
              <span className="text-[8px] leading-none" aria-hidden="true">
                {arrow}
              </span>
              <span>{formatSignedPercent(item.changePercent)}</span>
            </span>
          </Link>
        );
      })}
    </div>
  );

  return (
    <div
      className="lg:sticky lg:top-14 lg:z-20 flex h-7 lg:h-9 w-full items-center border-b border-nm-border-subtle bg-nm-bg-primary select-none"
      role="region"
      aria-label="Live flagship indices and constituent equity price ticker"
      data-testid="live-market-ticker"
    >
      <div className="hidden sm:flex shrink-0 items-center gap-2 border-r border-nm-border-subtle bg-nm-bg-secondary px-3 h-full">
        <span className="font-mono text-[10px] font-semibold uppercase tracking-[0.08em] text-nm-text-secondary">
          LIVE
        </span>
        <span className={cn('font-mono text-[10px] font-medium tracking-wider', statusInfo.tone)}>
          {statusInfo.label}
        </span>
      </div>

      <div
        className={cn(
          'nm-ticker-container relative flex-1 overflow-hidden h-full flex items-center',
          touchPaused && 'is-touch-paused'
        )}
        onTouchStart={handleTouchStart}
        onTouchEnd={handleTouchEnd}
        onTouchCancel={handleTouchEnd}
      >
        <div className="pointer-events-none absolute inset-y-0 left-0 z-10 w-5 bg-gradient-to-r from-nm-bg-primary to-transparent" />
        <div className="pointer-events-none absolute inset-y-0 right-0 z-10 w-6 bg-gradient-to-l from-nm-bg-primary to-transparent" />
        <div className="nm-ticker-track">
          {renderGroup(false)}
          {renderGroup(true)}
        </div>
      </div>
    </div>
  );
}
