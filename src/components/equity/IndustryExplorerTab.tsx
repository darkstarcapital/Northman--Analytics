import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Layers, Search } from 'lucide-react';
import { fetchIndustryExplorer } from '../../hooks/useEquityData';
import type { IndustryExplorerResponse } from '../../types/equity';
import {
  formatCrores,
  formatIndianNumber,
  formatInternationalNumber,
  formatSignedPercent,
} from '../../utils/formatters';
import { cn } from '../../utils/cn';

export function IndustryExplorerTab({
  numberFormat,
}: {
  numberFormat: 'indian' | 'international';
}) {
  const [data, setData] = useState<IndustryExplorerResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedMacro, setSelectedMacro] = useState<string>('All');
  const [searchTerm, setSearchTerm] = useState('');

  useEffect(() => {
    setLoading(true);
    fetchIndustryExplorer()
      .then(setData)
      .catch(() => setError('Unable to load NSE/BSE industry hierarchy.'))
      .finally(() => setLoading(false));
  }, []);

  const fmtNum = (val: number) =>
    numberFormat === 'indian' ? formatIndianNumber(val, 0) : formatInternationalNumber(val, 0);

  const visibleIndustries = useMemo(() => {
    if (!data) return [];
    const q = searchTerm.trim().toLowerCase();
    return data.industries.filter((ind) => {
      if (selectedMacro !== 'All' && ind.macroSector !== selectedMacro) return false;
      if (
        q &&
        !ind.industry.toLowerCase().includes(q) &&
        !ind.sector.toLowerCase().includes(q) &&
        !ind.macroSector.toLowerCase().includes(q)
      ) {
        return false;
      }
      return true;
    });
  }, [data, selectedMacro, searchTerm]);

  if (loading && !data) {
    return (
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {Array.from({ length: 6 }).map((_, i) => (
          <div key={i} className="h-40 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        ))}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="rounded-md border border-nm-border bg-nm-bg-card p-6 text-xs text-nm-red">
        {error ?? 'Industry directory unavailable.'}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Hierarchy Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
          <div className="text-[11px] text-nm-text-muted">Macro Sectors</div>
          <div className="mt-0.5 font-mono text-lg font-semibold text-nm-text-primary">
            {data.totalMacroSectors}
          </div>
        </div>
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
          <div className="text-[11px] text-nm-text-muted">Sectors</div>
          <div className="mt-0.5 font-mono text-lg font-semibold text-nm-text-primary">
            {data.totalSectors}
          </div>
        </div>
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
          <div className="text-[11px] text-nm-text-muted">Normalized Industries</div>
          <div className="mt-0.5 font-mono text-lg font-semibold text-nm-green">
            {data.totalIndustries}
          </div>
        </div>
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5">
          <div className="text-[11px] text-nm-text-muted">Classified Securities</div>
          <div className="mt-0.5 font-mono text-lg font-semibold text-nm-text-primary">
            {fmtNum(data.totalListedCompanies)}
          </div>
        </div>
      </div>

      {/* Search + Macro Sector Quick Filter */}
      <div className="space-y-3">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="text-xs text-nm-text-secondary">
            4-level Indian equity hierarchy: <span className="text-nm-text-primary">Macro Sector → Sector → Industry → Basic Industry</span>
          </div>
          <div className="relative w-full sm:w-64 shrink-0">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-nm-text-muted" />
            <input
              type="search"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Filter industry group..."
              className="h-10 md:h-8 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-8 pr-3 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-green focus:outline-none"
            />
          </div>
        </div>

        <div className="flex items-center gap-2 overflow-x-auto md:flex-wrap no-scrollbar pb-1">
          <button
            type="button"
            onClick={() => setSelectedMacro('All')}
            className={cn(
              'shrink-0 rounded border px-3 h-10 md:h-8 text-xs font-medium cursor-pointer whitespace-nowrap',
              selectedMacro === 'All'
                ? 'border-nm-green/40 bg-nm-bg-elevated text-nm-green'
                : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
            )}
          >
            All Macro Sectors
          </button>
          {data.macroSectors.map((m) => (
            <button
              key={m.name}
              type="button"
              onClick={() => setSelectedMacro(m.name)}
              className={cn(
                'shrink-0 rounded border px-3 h-10 md:h-8 text-xs font-medium cursor-pointer whitespace-nowrap',
                selectedMacro === m.name
                  ? 'border-nm-green/40 bg-nm-bg-elevated text-nm-green'
                  : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              {m.name} ({fmtNum(m.listedCount)})
            </button>
          ))}
        </div>
      </div>

      {/* Industry Grid */}
      <div className="grid grid-cols-1 gap-3.5 md:grid-cols-2 lg:grid-cols-3">
        {visibleIndustries.map((ind) => (
          <Link
            key={ind.slug}
            to={`/markets/industries/${encodeURIComponent(ind.slug)}`}
            className="group rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-3 hover:border-nm-border hover:bg-nm-bg-elevated/70 transition-colors"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="text-[11px] font-mono text-nm-text-muted truncate">
                  {ind.macroSector} · {ind.sector}
                </div>
                <h3 className="mt-0.5 text-sm font-semibold text-nm-text-primary group-hover:text-nm-green truncate">
                  {ind.industry}
                </h3>
              </div>
              <Layers className="h-4 w-4 text-nm-blue shrink-0 mt-0.5" />
            </div>

            <div className="grid grid-cols-3 gap-2 border-y border-nm-border-subtle py-2.5 font-mono tabular-nums text-xs">
              <div>
                <div className="text-[10px] text-nm-text-muted">Listed</div>
                <div className="text-nm-text-primary font-semibold">{fmtNum(ind.listedCount)}</div>
              </div>
              <div>
                <div className="text-[10px] text-nm-text-muted">Quoted MCap</div>
                <div className="text-nm-text-primary font-semibold">
                  {ind.aggregateMarketCapCr !== null
                    ? formatCrores(ind.aggregateMarketCapCr, numberFormat)
                    : '—'}
                </div>
              </div>
              <div className="text-right">
                <div className="text-[10px] text-nm-text-muted">Avg Move</div>
                <div
                  className={cn(
                    'font-semibold',
                    ind.changePercent === null
                      ? 'text-nm-text-muted'
                      : ind.changePercent >= 0
                        ? 'text-nm-green'
                        : 'text-nm-red'
                  )}
                >
                  {ind.changePercent !== null ? formatSignedPercent(ind.changePercent) : '—'}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between text-[11px]">
              <span className="font-mono text-nm-text-secondary truncate">
                {ind.topPerformer
                  ? `Leader: ${ind.topPerformer.symbol} (${formatSignedPercent(ind.topPerformer.changePercent)})`
                  : `${ind.basicIndustries[0] ?? 'Basic Industry Directory'}`}
              </span>
              <span className="inline-flex items-center gap-1 text-nm-blue shrink-0 ml-2">
                <span>Explore</span>
                <ArrowRight className="h-3 w-3" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
