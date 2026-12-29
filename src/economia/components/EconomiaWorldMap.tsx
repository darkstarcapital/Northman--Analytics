import React, { useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Minus, Plus, RotateCcw, X } from 'lucide-react';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection, Geometry, Position } from 'geojson';
import worldAtlas from 'world-atlas/countries-110m.json';
import type { EconomiaWorldMapDatum, EconomiaWorldMapPayload } from '../../types/economia';
import { EcoDataInfoButton, formatEcoValue } from './EconomiaCommon';

interface EconomiaWorldMapProps {
  payload: EconomiaWorldMapPayload | null;
  loading?: boolean;
  selectedIndicatorId: string;
  onIndicatorChange: (id: string) => void;
  selectedPeriod?: string;
  onPeriodChange?: (period: string) => void;
  indicatorOptions: Array<{ indicatorId: string; label: string }>;
}

const VIEW_W = 960;
const VIEW_H = 460;
const ZOOM_LEVELS = [1, 1.5, 2.25, 3.25];

function projectPoint(lon: number, lat: number): [number, number] {
  const clampedLat = Math.max(-58, Math.min(83, lat));
  const x = ((lon + 180) / 360) * VIEW_W;
  const y = ((83 - clampedLat) / (83 + 58)) * VIEW_H;
  return [x, y];
}

function ringToPath(ring: Position[]): string {
  if (!ring.length) return '';
  let d = '';
  let prevLon = ring[0][0];
  for (let i = 0; i < ring.length; i += 1) {
    const [lon, lat] = ring[i];
    const [x, y] = projectPoint(lon, lat);
    if (i === 0 || Math.abs(lon - prevLon) > 170) {
      d += `M${x.toFixed(1)},${y.toFixed(1)}`;
    } else {
      d += `L${x.toFixed(1)},${y.toFixed(1)}`;
    }
    prevLon = lon;
  }
  return `${d}Z`;
}

function geometryToPath(geom: Geometry): string {
  if (geom.type === 'Polygon') {
    return geom.coordinates.map(ringToPath).join(' ');
  }
  if (geom.type === 'MultiPolygon') {
    return geom.coordinates
      .map((poly) => poly.map(ringToPath).join(' '))
      .join(' ');
  }
  return '';
}

const COLOR_STOPS = ['#dbeafe', '#93c5fd', '#60a5fa', '#2563eb', '#1e40af'];

function getChoroplethColor(value: number | null, min: number | null, max: number | null, useLog: boolean): string {
  if (value === null || !Number.isFinite(value) || min === null || max === null || max <= min) {
    return '#e2e8f0';
  }
  let t = 0;
  if (useLog && min > 0 && value > 0) {
    t = (Math.log10(value) - Math.log10(min)) / (Math.log10(max) - Math.log10(min));
  } else {
    t = (value - min) / (max - min);
  }
  t = Math.max(0, Math.min(1, t));
  const idx = Math.min(COLOR_STOPS.length - 1, Math.floor(t * COLOR_STOPS.length));
  return COLOR_STOPS[idx];
}

function getShortMetricLabel(indicatorId: string, fullLabel: string): string {
  const id = indicatorId.toUpperCase();
  if (id.includes('NY.GDP.MKTP.CD')) return 'GDP';
  if (id.includes('NY.GDP.MKTP.KD.ZG')) return 'Growth';
  if (id.includes('NY.GDP.PCAP')) return 'GDP/Cap';
  if (id.includes('FP.CPI.TOTL.ZG')) return 'Inflation';
  if (id.includes('SL.UEM.TOTL.ZS')) return 'Unemployment';
  if (id.includes('NE.EXP.GNFS.ZS')) return 'Trade';
  if (id.includes('SP.POP.TOTL')) return 'Population';
  if (id.includes('SP.DYN.LE00')) return 'Life Exp.';
  if (id.includes('EG.FEC.RNEW')) return 'Renewables';
  return fullLabel.split('(')[0].trim().slice(0, 14);
}

function isAscendingRankIndicator(indicatorId: string): boolean {
  const id = indicatorId.toUpperCase();
  return id.includes('SL.UEM') || id.includes('FP.CPI');
}

export function EconomiaWorldMap({
  payload,
  loading = false,
  selectedIndicatorId,
  onIndicatorChange,
  selectedPeriod = 'latest',
  onPeriodChange,
  indicatorOptions,
}: EconomiaWorldMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [zoomIdx, setZoomIdx] = useState(0);
  const [hovered, setHovered] = useState<{
    isoNumeric: string;
    name: string;
    datum?: EconomiaWorldMapDatum;
    x: number;
    y: number;
    containerW: number;
  } | null>(null);
  const [selectedCountry, setSelectedCountry] = useState<{
    isoNumeric: string;
    name: string;
    datum?: EconomiaWorldMapDatum;
  } | null>(null);

  const zoom = ZOOM_LEVELS[zoomIdx];

  const features = useMemo(() => {
    const topo = worldAtlas as unknown as Topology<{ countries: GeometryCollection<{ name?: string }> }>;
    const fc = feature(topo, topo.objects.countries) as FeatureCollection<Geometry, { name?: string }>;
    return fc.features
      .filter((f) => String(f.id ?? '') !== '010')
      .map((f) => ({
        isoNumeric: String(f.id ?? '').padStart(3, '0'),
        name: f.properties?.name ?? 'Territory',
        path: geometryToPath(f.geometry),
      }))
      .filter((f) => f.path.length > 0);
  }, []);

  const dataByNumeric = useMemo(() => {
    const map = new Map<string, EconomiaWorldMapDatum>();
    if (!payload) return map;
    for (const d of payload.data) {
      if (d.isoNumeric) map.set(d.isoNumeric.padStart(3, '0'), d);
    }
    return map;
  }, [payload]);

  const rankByEntityId = useMemo(() => {
    const ranks = new Map<string, number>();
    if (!payload?.data?.length) return ranks;
    const valid = payload.data.filter(
      (d) => d.value !== null && d.value !== undefined && Number.isFinite(d.value)
    );
    const asc = isAscendingRankIndicator(selectedIndicatorId);
    valid.sort((a, b) => (asc ? (a.value as number) - (b.value as number) : (b.value as number) - (a.value as number)));
    valid.forEach((d, idx) => {
      ranks.set(d.entityId, idx + 1);
    });
    return ranks;
  }, [payload, selectedIndicatorId]);

  const useLogScale = useMemo(() => {
    if (!payload || payload.min === null || payload.max === null) return false;
    return payload.min > 0 && payload.max / payload.min > 100;
  }, [payload]);

  const availablePeriodsAsc = useMemo(() => {
    if (!payload?.availablePeriods?.length) return [];
    return [...payload.availablePeriods].reverse();
  }, [payload?.availablePeriods]);

  const sliderIndex = useMemo(() => {
    if (!availablePeriodsAsc.length) return -1;
    if (selectedPeriod === 'latest') return availablePeriodsAsc.length - 1;
    return availablePeriodsAsc.indexOf(selectedPeriod);
  }, [availablePeriodsAsc, selectedPeriod]);

  const latestRefYear = useMemo(() => {
    const parsed = Number(payload?.referencePeriod?.slice(0, 4));
    return Number.isFinite(parsed) && parsed > 1900 ? parsed : new Date().getFullYear();
  }, [payload?.referencePeriod]);

  const tooltipLeft = hovered
    ? Math.max(8, Math.min(hovered.x + 14, Math.max(8, hovered.containerW - 232)))
    : 0;

  const headingTitle = payload?.indicator?.title ?? 'GDP (current US$)';
  const selectedRank = selectedCountry?.datum ? rankByEntityId.get(selectedCountry.datum.entityId) : undefined;
  const hoveredRank = hovered?.datum ? rankByEntityId.get(hovered.datum.entityId) : undefined;
  const isSelectedStale =
    selectedCountry?.datum?.period &&
    Number(selectedCountry.datum.period.slice(0, 4)) < latestRefYear - 2;

  return (
    <div id="world-atlas" className="eco-card p-4 sm:p-5 scroll-mt-16 flex flex-col">
      {/* Header Row */}
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.06em]"
              style={{ color: 'var(--eco-cobalt)' }}
            >
              Interactive World Atlas
            </span>
            {payload?.indicator && (
              <EcoDataInfoButton
                title={headingTitle}
                providerName={payload.indicator.providerName}
                unit={payload.indicator.unit}
                period={payload.referencePeriod}
                frequency={payload.indicator.frequency}
                licenseLabel={payload.indicator.licenseLabel}
                attributionText={payload.indicator.attributionText}
              />
            )}
          </div>
          <h2
            className="mt-0.5 text-base sm:text-lg font-semibold tracking-[-0.015em] leading-snug"
            style={{ color: 'var(--eco-ink)' }}
          >
            {headingTitle}
          </h2>
          <p className="mt-0.5 text-xs eco-num" style={{ color: 'var(--eco-muted)' }}>
            {payload
              ? `${payload.countriesWithData} reporting economies${payload.referencePeriod ? ` · ${selectedPeriod === 'latest' ? 'Ref ' : ''}${payload.referencePeriod}` : ''}`
              : 'Tap any country to inspect its profile.'}
          </p>
        </div>

        {onPeriodChange && payload?.availablePeriods && payload.availablePeriods.length > 0 && (
          <select
            aria-label="Select world map reference period"
            value={selectedPeriod}
            onChange={(e) => onPeriodChange(e.target.value)}
            className="eco-input h-9 px-2.5 text-xs font-medium eco-num shrink-0 cursor-pointer rounded-lg"
          >
            <option value="latest">Latest</option>
            {payload.availablePeriods.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        )}
      </div>

      {/* Horizontally Scrollable Metric Pill Toggles */}
      <div
        role="tablist"
        aria-label="Atlas indicator selector"
        className="mt-3.5 flex items-center gap-1.5 overflow-x-auto eco-no-scrollbar pb-0.5"
      >
        {indicatorOptions.map((opt) => {
          const active = opt.indicatorId === selectedIndicatorId;
          return (
            <button
              key={opt.indicatorId}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => {
                setSelectedCountry(null);
                onIndicatorChange(opt.indicatorId);
              }}
              className={`inline-flex items-center justify-center rounded-full px-3.5 min-h-[36px] text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                active
                  ? 'bg-[#2563eb] text-white border-[#2563eb]'
                  : 'bg-white text-[#475569] border-[#e2e8f0] hover:border-[#cbd5e1] hover:text-[#0f172a]'
              }`}
            >
              {getShortMetricLabel(opt.indicatorId, opt.label)}
            </button>
          );
        })}
      </div>

      {/* Map Surface with Zoom Controls & Scrollable Pan Container */}
      <div
        ref={containerRef}
        className="relative mt-3 w-full rounded-xl border overflow-hidden"
        style={{ backgroundColor: '#f1f5f9', borderColor: 'var(--eco-border)' }}
        onMouseLeave={() => setHovered(null)}
      >
        {/* Zoom Controls */}
        <div className="absolute top-2.5 right-2.5 z-20 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setZoomIdx((i) => Math.min(ZOOM_LEVELS.length - 1, i + 1))}
            disabled={zoomIdx >= ZOOM_LEVELS.length - 1}
            aria-label="Zoom in map"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border bg-white/95 text-[#0f172a] shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-white"
            style={{ borderColor: 'var(--eco-border)' }}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
            disabled={zoomIdx <= 0}
            aria-label="Zoom out map"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border bg-white/95 text-[#0f172a] shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-white"
            style={{ borderColor: 'var(--eco-border)' }}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          {zoomIdx > 0 && (
            <button
              type="button"
              onClick={() => setZoomIdx(0)}
              aria-label="Reset map zoom"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border bg-white/95 text-[#2563eb] shadow-xs cursor-pointer hover:bg-white"
              style={{ borderColor: 'var(--eco-border)' }}
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          )}
        </div>

        {loading && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center backdrop-blur-[1px]"
            style={{ backgroundColor: 'rgba(248, 250, 252, 0.76)' }}
          >
            <div className="rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold border shadow-xs" style={{ color: 'var(--eco-cobalt)', borderColor: 'var(--eco-border)' }}>
              Updating atlas...
            </div>
          </div>
        )}

        <div className={zoom > 1 ? 'overflow-auto max-h-[340px] sm:max-h-[420px]' : 'overflow-hidden'}>
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            style={{ width: `${zoom * 100}%`, minWidth: zoom > 1 ? `${zoom * 100}%` : '100%' }}
            className="h-auto block select-none transition-[width] duration-200"
            role="img"
            aria-label={headingTitle}
          >
            {[-30, 0, 30, 60].map((lat) => {
              const [, y] = projectPoint(0, lat);
              return (
                <line
                  key={lat}
                  x1="0"
                  y1={y}
                  x2={VIEW_W}
                  y2={y}
                  stroke="#e2e8f0"
                  strokeWidth="0.7"
                  strokeDasharray={lat === 0 ? '4 4' : '2 5'}
                />
              );
            })}

            {features.map((f) => {
              const datum = dataByNumeric.get(f.isoNumeric);
              const hasVal = datum?.value !== null && datum?.value !== undefined && Number.isFinite(datum.value);
              const fill = getChoroplethColor(
                hasVal ? datum!.value : null,
                payload?.min ?? null,
                payload?.max ?? null,
                useLogScale
              );
              const isSelected = selectedCountry?.isoNumeric === f.isoNumeric;
              const isHovered = hovered?.isoNumeric === f.isoNumeric;
              return (
                <path
                  key={f.isoNumeric}
                  d={f.path}
                  fill={fill}
                  stroke={isSelected || isHovered ? '#0f172a' : '#ffffff'}
                  strokeWidth={isSelected ? 1.5 : isHovered ? 1.15 : 0.45}
                  className={datum?.slug ? 'cursor-pointer transition-opacity' : 'transition-opacity'}
                  onMouseMove={(e) => {
                    const box = containerRef.current?.getBoundingClientRect();
                    if (!box) return;
                    setHovered({
                      isoNumeric: f.isoNumeric,
                      name: datum?.name ?? f.name,
                      datum,
                      x: e.clientX - box.left,
                      y: e.clientY - box.top,
                      containerW: box.width,
                    });
                  }}
                  onClick={() => {
                    setSelectedCountry({
                      isoNumeric: f.isoNumeric,
                      name: datum?.name ?? f.name,
                      datum,
                    });
                  }}
                />
              );
            })}
          </svg>
        </div>

        {/* Desktop Hover Tooltip */}
        {hovered && !selectedCountry && (
          <div
            className="hidden md:block pointer-events-none absolute z-20 rounded-xl border px-3 py-2 shadow-md w-[220px]"
            style={{
              left: tooltipLeft,
              top: Math.max(8, hovered.y - 72),
              backgroundColor: 'rgba(255,255,255,0.97)',
              borderColor: 'var(--eco-border-strong)',
            }}
          >
            <div className="text-xs font-semibold flex items-center justify-between gap-2" style={{ color: 'var(--eco-ink)' }}>
              <span className="flex items-center gap-1.5 truncate">
                {hovered.datum?.flagEmoji && <span>{hovered.datum.flagEmoji}</span>}
                <span className="truncate">{hovered.name}</span>
              </span>
              {hoveredRank && (
                <span className="text-[11px] font-semibold eco-num shrink-0" style={{ color: 'var(--eco-muted)' }}>
                  #{hoveredRank}
                </span>
              )}
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2 eco-num">
              <span
                className="text-sm font-bold"
                style={{
                  color:
                    hovered.datum?.value !== null && hovered.datum?.value !== undefined
                      ? 'var(--eco-cobalt)'
                      : 'var(--eco-muted)',
                }}
              >
                {hovered.datum?.value !== null && hovered.datum?.value !== undefined
                  ? formatEcoValue(hovered.datum.value, payload?.indicator?.unit, true, headingTitle)
                  : 'No data'}
              </span>
              {hovered.datum?.period && (
                <span className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>
                  {hovered.datum.period}
                </span>
              )}
            </div>
          </div>
        )}

        {/* Selected Country Floating Preview Bar (mobile tap + desktop click) */}
        {selectedCountry && (
          <div
            className="absolute inset-x-2.5 bottom-2.5 z-30 rounded-xl border bg-white/98 backdrop-blur-sm px-3.5 py-2.5 shadow-lg flex items-center justify-between gap-2.5"
            style={{ borderColor: 'var(--eco-border-strong)' }}
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-1.5 min-w-0">
                {selectedCountry.datum?.flagEmoji && (
                  <span className="text-base shrink-0">{selectedCountry.datum.flagEmoji}</span>
                )}
                <span className="text-sm font-semibold truncate" style={{ color: 'var(--eco-ink)' }}>
                  {selectedCountry.name}
                </span>
                {selectedRank && (
                  <span
                    className="rounded-md px-1.5 py-0.5 text-[10.5px] font-semibold eco-num shrink-0"
                    style={{ backgroundColor: 'var(--eco-surface-alt)', color: 'var(--eco-ink-soft)' }}
                  >
                    #{selectedRank}
                  </span>
                )}
              </div>
              <div className="mt-0.5 flex items-center gap-2 text-xs eco-num">
                <span className="font-bold" style={{ color: 'var(--eco-cobalt)' }}>
                  {selectedCountry.datum?.value !== null && selectedCountry.datum?.value !== undefined
                    ? formatEcoValue(selectedCountry.datum.value, payload?.indicator?.unit, true, headingTitle)
                    : 'Not reported'}
                </span>
                {selectedCountry.datum?.period && (
                  <span
                    className={isSelectedStale ? 'rounded px-1.5 py-0.5 text-[10.5px] font-semibold' : 'text-[11px]'}
                    style={
                      isSelectedStale
                        ? { backgroundColor: 'var(--eco-amber-soft)', color: 'var(--eco-amber)' }
                        : { color: 'var(--eco-muted)' }
                    }
                  >
                    {selectedCountry.datum.period}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5 shrink-0">
              {selectedCountry.datum?.slug && (
                <Link
                  to={`/economia/countries/${selectedCountry.datum.slug}`}
                  className="inline-flex items-center gap-1 rounded-lg px-3 min-h-[36px] text-xs font-semibold text-white bg-[#2563eb] hover:bg-[#1d4ed8] whitespace-nowrap"
                >
                  <span>View profile</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </Link>
              )}
              <button
                type="button"
                onClick={() => setSelectedCountry(null)}
                aria-label="Close country preview"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg hover:bg-[#f1f5f9] cursor-pointer"
                style={{ color: 'var(--eco-muted)' }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Compact Historical Year Slider */}
      {onPeriodChange && availablePeriodsAsc.length >= 2 && (
        <div className="mt-3 flex items-center gap-2.5 text-xs">
          <span className="text-[11px] eco-num shrink-0" style={{ color: 'var(--eco-muted)' }}>
            {availablePeriodsAsc[0]}
          </span>
          <input
            type="range"
            aria-label="Scrub historical reference year"
            min={0}
            max={availablePeriodsAsc.length - 1}
            step={1}
            value={sliderIndex >= 0 ? sliderIndex : availablePeriodsAsc.length - 1}
            onChange={(e) => {
              const target = availablePeriodsAsc[Number(e.target.value)];
              if (target) onPeriodChange(target);
            }}
            className="flex-1 min-w-0 accent-[#2563eb] cursor-pointer"
          />
          <span className="text-[11px] eco-num font-semibold shrink-0" style={{ color: 'var(--eco-cobalt)' }}>
            {selectedPeriod === 'latest'
              ? availablePeriodsAsc[availablePeriodsAsc.length - 1]
              : selectedPeriod}
          </span>
        </div>
      )}

      {/* Legend & Attribution */}
      <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px]">
        <div className="flex flex-wrap items-center gap-2" style={{ color: 'var(--eco-muted)' }}>
          <span className="font-medium eco-num" style={{ color: 'var(--eco-ink-soft)' }}>
            {payload?.min !== null && payload?.min !== undefined
              ? formatEcoValue(payload.min, payload.indicator?.unit, true, headingTitle)
              : 'Low'}
          </span>
          <div className="flex items-center gap-0.5" aria-hidden="true">
            {COLOR_STOPS.map((hex) => (
              <span key={hex} className="h-2 w-6 rounded-[2px]" style={{ backgroundColor: hex }} />
            ))}
          </div>
          <span className="font-medium eco-num" style={{ color: 'var(--eco-ink-soft)' }}>
            {payload?.max !== null && payload?.max !== undefined
              ? formatEcoValue(payload.max, payload.indicator?.unit, true, headingTitle)
              : 'High'}
          </span>
          {useLogScale && <span>· log scale</span>}
        </div>
        <div className="shrink-0" style={{ color: 'var(--eco-muted)' }}>
          {payload?.indicator?.providerName ?? 'World Bank'} · {payload?.indicator?.licenseLabel ?? 'CC BY 4.0'}
        </div>
      </div>
    </div>
  );
}
