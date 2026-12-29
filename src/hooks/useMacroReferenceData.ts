import { useEffect, useState } from 'react';
import type { CpiObservation, TimeSeriesPoint } from '../lib/northmanEngine';

export interface MacroReferenceState {
  cpiSeries: CpiObservation[];
  usdInrSeries: TimeSeriesPoint[];
  cpiAvailable: boolean;
  fxAvailable: boolean;
  loading: boolean;
}

let cachedCpi: CpiObservation[] | null = null;
let cachedFx: { key: string; points: TimeSeriesPoint[] } | null = null;

/**
 * Loads real India CPI observations from NorthMan Economia and real USD/INR
 * historical FX series from /api/fx/history. Never fabricates missing data.
 */
export function useMacroReferenceData(startDate = '2016-01-01'): MacroReferenceState {
  const [cpiSeries, setCpiSeries] = useState<CpiObservation[]>(cachedCpi ?? []);
  const [usdInrSeries, setUsdInrSeries] = useState<TimeSeriesPoint[]>(cachedFx?.points ?? []);
  const [loading, setLoading] = useState(!cachedCpi || !cachedFx);

  useEffect(() => {
    let active = true;
    const endDate = new Date().toISOString().slice(0, 10);
    const fxKey = `${startDate}:${endDate}`;

    const loadCpi = async () => {
      if (cachedCpi && cachedCpi.length > 0) return cachedCpi;
      try {
        const listRes = await fetch('/api/economia/countries/india/series?q=FP.CPI.TOTL.ZG&pageSize=5');
        if (!listRes.ok) return [];
        const listJson = (await listRes.json()) as {
          items?: Array<{ id?: string; indicatorId?: string }>;
        };
        const target = listJson.items?.find(
          (it) => it.id && (it.indicatorId?.includes('FP.CPI.TOTL.ZG') || it.id.includes('FP.CPI.TOTL.ZG'))
        );
        if (!target?.id) return [];

        const obsRes = await fetch(
          `/api/economia/series/${encodeURIComponent(target.id)}/observations?limit=120`
        );
        if (!obsRes.ok) return [];
        const obsJson = (await obsRes.json()) as {
          observations?: Array<{ period?: string; valueNum?: number | null; value?: number | null; value_num?: number | null }>;
        };
        const parsed: CpiObservation[] = [];
        for (const o of obsJson.observations ?? []) {
          const yr = Number(String(o.period ?? '').slice(0, 4));
          const val =
            typeof o.valueNum === 'number'
              ? o.valueNum
              : typeof o.value === 'number'
                ? o.value
                : typeof o.value_num === 'number'
                  ? o.value_num
                  : null;
          if (Number.isInteger(yr) && yr > 1990 && val !== null && Number.isFinite(val)) {
            parsed.push({ year: yr, inflationPct: val });
          }
        }
        parsed.sort((a, b) => a.year - b.year);
        if (parsed.length > 0) cachedCpi = parsed;
        return parsed;
      } catch {
        return [];
      }
    };

    const loadFx = async () => {
      if (cachedFx && cachedFx.key === fxKey && cachedFx.points.length > 0) {
        return cachedFx.points;
      }
      try {
        const res = await fetch(
          `/api/fx/history?base=USD&start=${encodeURIComponent(startDate)}&end=${encodeURIComponent(endDate)}`
        );
        if (!res.ok) return [];
        const json = (await res.json()) as { points?: Array<{ date: string; rate: number }> };
        const pts = (json.points ?? [])
          .filter((p) => p && typeof p.date === 'string' && typeof p.rate === 'number' && p.rate > 0)
          .map((p) => ({ date: p.date, value: p.rate }))
          .sort((a, b) => a.date.localeCompare(b.date));
        if (pts.length > 0) cachedFx = { key: fxKey, points: pts };
        return pts;
      } catch {
        return [];
      }
    };

    Promise.all([loadCpi(), loadFx()]).then(([cpi, fx]) => {
      if (!active) return;
      setCpiSeries(cpi);
      setUsdInrSeries(fx);
      setLoading(false);
    });

    return () => {
      active = false;
    };
  }, [startDate]);

  return {
    cpiSeries,
    usdInrSeries,
    cpiAvailable: cpiSeries.length > 0,
    fxAvailable: usdInrSeries.length >= 2,
    loading,
  };
}
