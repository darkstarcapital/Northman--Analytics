import React, { useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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

// Clean lightweight projection (excludes Antarctica < -58° for balanced editorial framing)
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

const COLOR_STOPS = ['#dbe7fb', '#adc6f6', '#769eef', '#356ae6', '#1e46b3'];

function getChoroplethColor(value: number | null, min: number | null, max: number | null, useLog: boolean): string {
  if (value === null || !Number.isFinite(value) || min === null || max === null || max <= min) {
    return '#E4EAF1';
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

export function EconomiaWorldMap({
  payload,
  loading = false,
  selectedIndicatorId,
  onIndicatorChange,
  selectedPeriod = 'latest',
  onPeriodChange,
  indicatorOptions,
}: EconomiaWorldMapProps) {
  const navigate = useNavigate();
  const containerRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState<{
    isoNumeric: string;
    name: string;
    datum?: EconomiaWorldMapDatum;
    x: number;
    y: number;
    containerW: number;
  } | null>(null);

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

  const tooltipLeft = hovered
    ? Math.max(8, Math.min(hovered.x + 14, Math.max(8, hovered.containerW - 238)))
    : 0;

  return (
    <div className="eco-card p-4 sm:p-6">
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-4 mb-4">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              className="text-[11px] font-semibold uppercase tracking-[0.08em]"
              style={{ color: 'var(--eco-cobalt)' }}
            >
              Interactive World Atlas
            </span>
            {payload?.indicator && (
              <EcoDataInfoButton
                title={payload.indicator.title}
                providerName={payload.indicator.providerName}
                unit={payload.indicator.unit}
                period={payload.referencePeriod}
                frequency={payload.indicator.frequency}
                licenseLabel={payload.indicator.licenseLabel}
                attributionText={payload.indicator.attributionText}
              />
            )}
          </div>
          <h2 className="mt-0.5 text-lg font-semibold tracking-[-0.015em]" style={{ color: 'var(--eco-ink)' }}>
            {payload?.indicator?.title ?? 'Global Macroeconomic Choropleth'}
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--eco-muted)' }}>
            {payload
              ? `${payload.countriesWithData} of ${payload.countriesTotal} economies reporting${payload.referencePeriod ? ` · ${selectedPeriod === 'latest' ? 'Mostly ' : 'Period '}${payload.referencePeriod}` : ''} · Select any country to open its profile.`
              : 'Select an indicator to inspect global distribution.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <select
            aria-label="Select world map indicator"
            value={selectedIndicatorId}
            onChange={(e) => onIndicatorChange(e.target.value)}
            className="eco-input h-9 px-3 text-xs font-medium min-w-[200px] cursor-pointer"
          >
            {indicatorOptions.map((opt) => (
              <option key={opt.indicatorId} value={opt.indicatorId}>
                {opt.label}
              </option>
            ))}
          </select>

          {onPeriodChange && payload?.availablePeriods && payload.availablePeriods.length > 0 && (
            <select
              aria-label="Select world map reference period"
              value={selectedPeriod}
              onChange={(e) => onPeriodChange(e.target.value)}
              className="eco-input h-9 px-3 text-xs font-medium eco-num cursor-pointer"
            >
              <option value="latest">Latest reported</option>
              {payload.availablePeriods.map((p) => (
                <option key={p} value={p}>
                  {p}
                </option>
              ))}
            </select>
          )}
        </div>
      </div>

      {/* Optional Historical Year Slider (real persisted periods only) */}
      {onPeriodChange && availablePeriodsAsc.length >= 2 && (
        <div
          className="mb-3 flex flex-wrap items-center gap-3 rounded-lg border px-3.5 py-2 text-xs"
          style={{ backgroundColor: 'var(--eco-bg)', borderColor: 'var(--eco-border)' }}
        >
          <span className="text-[11px] font-medium whitespace-nowrap" style={{ color: 'var(--eco-ink-soft)' }}>
            Historical year
          </span>
          <span className="text-[11px] eco-num" style={{ color: 'var(--eco-muted)' }}>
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
              const idx = Number(e.target.value);
              const target = availablePeriodsAsc[idx];
              if (target) onPeriodChange(target);
            }}
            className="flex-1 min-w-[120px] accent-[#356AE6] cursor-pointer"
          />
          <span className="text-[11px] eco-num font-semibold min-w-[44px] text-right" style={{ color: 'var(--eco-cobalt)' }}>
            {selectedPeriod === 'latest'
              ? availablePeriodsAsc[availablePeriodsAsc.length - 1]
              : selectedPeriod}
          </span>
          {selectedPeriod !== 'latest' && (
            <button
              type="button"
              onClick={() => onPeriodChange('latest')}
              className="text-[11px] font-medium hover:underline cursor-pointer"
              style={{ color: 'var(--eco-cobalt)' }}
            >
              Latest
            </button>
          )}
        </div>
      )}

      {/* SVG Map Surface */}
      <div
        ref={containerRef}
        className="relative w-full overflow-hidden rounded-lg border"
        style={{ backgroundColor: '#f2f6fb', borderColor: 'var(--eco-border)' }}
        onMouseLeave={() => setHovered(null)}
      >
        {loading && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center backdrop-blur-[1px]"
            style={{ backgroundColor: 'rgba(247, 249, 252, 0.72)' }}
          >
            <div className="text-xs font-semibold" style={{ color: 'var(--eco-cobalt)' }}>
              Updating global atlas...
            </div>
          </div>
        )}

        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className="w-full h-auto block select-none"
          role="img"
          aria-label={payload?.indicator?.title ?? 'Interactive world economic choropleth map'}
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
                stroke="#e0e8f2"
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
            const isActive = hovered?.isoNumeric === f.isoNumeric;
            return (
              <path
                key={f.isoNumeric}
                d={f.path}
                fill={fill}
                stroke={isActive ? '#14243A' : '#ffffff'}
                strokeWidth={isActive ? 1.25 : 0.5}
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
                  if (datum?.slug) navigate(`/economia/countries/${datum.slug}`);
                }}
              />
            );
          })}
        </svg>

        {hovered && (
          <div
            className="pointer-events-none absolute z-20 rounded-lg border px-3 py-2 shadow-lg w-[224px]"
            style={{
              left: tooltipLeft,
              top: Math.max(8, hovered.y - 68),
              backgroundColor: 'rgba(255,255,255,0.97)',
              borderColor: 'var(--eco-border-strong)',
            }}
          >
            <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--eco-ink)' }}>
              {hovered.datum?.flagEmoji && <span>{hovered.datum.flagEmoji}</span>}
              <span className="truncate">{hovered.name}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-2 eco-num">
              <span
                className="text-sm font-semibold"
                style={{
                  color:
                    hovered.datum?.value !== null && hovered.datum?.value !== undefined
                      ? 'var(--eco-cobalt)'
                      : 'var(--eco-muted)',
                }}
              >
                {hovered.datum?.value !== null && hovered.datum?.value !== undefined
                  ? formatEcoValue(hovered.datum.value, payload?.indicator?.unit, false)
                  : 'No published data'}
              </span>
              {hovered.datum?.period && (
                <span className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>
                  {hovered.datum.period}
                </span>
              )}
            </div>
            {hovered.datum?.slug && (
              <div className="mt-0.5 text-[10px]" style={{ color: 'var(--eco-muted)' }}>
                Click to open economy profile
              </div>
            )}
          </div>
        )}
      </div>

      {/* Legend & Coverage Note */}
      <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-[11.5px]">
        <div className="flex flex-wrap items-center gap-2.5" style={{ color: 'var(--eco-ink-soft)' }}>
          <span className="font-medium eco-num">
            {payload?.min !== null && payload?.min !== undefined
              ? formatEcoValue(payload.min, payload.indicator?.unit)
              : 'Low'}
          </span>
          <div className="flex items-center gap-0.5" aria-hidden="true">
            {COLOR_STOPS.map((hex) => (
              <span key={hex} className="h-2.5 w-7 rounded-[2px]" style={{ backgroundColor: hex }} />
            ))}
          </div>
          <span className="font-medium eco-num">
            {payload?.max !== null && payload?.max !== undefined
              ? formatEcoValue(payload.max, payload.indicator?.unit)
              : 'High'}
          </span>
          <span className="inline-flex items-center gap-1.5 ml-2" style={{ color: 'var(--eco-muted)' }}>
            <span className="h-2.5 w-2.5 rounded-[2px]" style={{ backgroundColor: '#E4EAF1' }} />
            <span>Missing / unreported</span>
          </span>
          {useLogScale && (
            <span className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>
              (log scale)
            </span>
          )}
        </div>

        {payload?.coverageNote && (
          <div className="text-[11px] max-w-md sm:text-right" style={{ color: 'var(--eco-muted)' }}>
            {payload.coverageNote}
          </div>
        )}
      </div>
    </div>
  );
}
