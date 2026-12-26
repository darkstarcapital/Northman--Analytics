import React, { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection, Geometry, Position } from 'geojson';
import worldAtlas from 'world-atlas/countries-110m.json';
import type { EconomiaWorldMapDatum, EconomiaWorldMapPayload } from '../../types/economia';
import { formatEcoValue } from './EconomiaCommon';

interface EconomiaWorldMapProps {
  payload: EconomiaWorldMapPayload | null;
  loading?: boolean;
  selectedIndicatorId: string;
  onIndicatorChange: (id: string) => void;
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
    // Avoid anti-meridian horizontal streaks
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
  indicatorOptions,
}: EconomiaWorldMapProps) {
  const navigate = useNavigate();
  const [hovered, setHovered] = useState<{
    isoNumeric: string;
    name: string;
    datum?: EconomiaWorldMapDatum;
    x: number;
    y: number;
  } | null>(null);

  const features = useMemo(() => {
    const topo = worldAtlas as unknown as Topology<{ countries: GeometryCollection<{ name?: string }> }>;
    const fc = feature(topo, topo.objects.countries) as FeatureCollection<Geometry, { name?: string }>;
    return fc.features
      .filter((f) => String(f.id ?? '') !== '010') // Hide Antarctica for cleaner global reading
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

  return (
    <div className="eco-card p-4 sm:p-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 mb-4">
        <div>
          <div
            className="text-[11px] font-semibold uppercase tracking-[0.08em]"
            style={{ color: 'var(--eco-cobalt)' }}
          >
            Interactive World Atlas
          </div>
          <h2 className="mt-0.5 text-lg font-semibold tracking-[-0.015em]" style={{ color: 'var(--eco-ink)' }}>
            {payload?.indicator?.title ?? 'Global Macroeconomic Choropleth'}
          </h2>
          <p className="mt-0.5 text-xs" style={{ color: 'var(--eco-muted)' }}>
            {payload
              ? `${payload.countriesWithData} of ${payload.countriesTotal} economies reporting · Reference period mostly ${payload.referencePeriod ?? 'varies'} · Click any country for its full profile.`
              : 'Select an indicator to inspect global distribution.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Select world map indicator"
            value={selectedIndicatorId}
            onChange={(e) => onIndicatorChange(e.target.value)}
            className="eco-input h-9 px-3 text-xs font-medium min-w-[220px] cursor-pointer"
          >
            {indicatorOptions.map((opt) => (
              <option key={opt.indicatorId} value={opt.indicatorId}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* SVG Map Surface */}
      <div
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
          {/* Subtle latitude guide lines */}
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
            const fill = getChoroplethColor(
              datum?.value ?? null,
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
                  const rect = e.currentTarget.ownerSVGElement?.getBoundingClientRect();
                  if (!rect) return;
                  setHovered({
                    isoNumeric: f.isoNumeric,
                    name: datum?.name ?? f.name,
                    datum,
                    x: e.clientX - rect.left,
                    y: e.clientY - rect.top,
                  });
                }}
                onClick={() => {
                  if (datum?.slug) navigate(`/economia/countries/${datum.slug}`);
                }}
              />
            );
          })}
        </svg>

        {/* Interactive Hover Tooltip */}
        {hovered && (
          <div
            className="pointer-events-none absolute z-20 rounded-lg border px-3 py-2 shadow-lg max-w-[230px]"
            style={{
              left: Math.min(hovered.x + 14, 680),
              top: Math.max(8, hovered.y - 62),
              backgroundColor: 'rgba(255,255,255,0.97)',
              borderColor: 'var(--eco-border-strong)',
            }}
          >
            <div className="text-xs font-semibold flex items-center gap-1.5" style={{ color: 'var(--eco-ink)' }}>
              {hovered.datum?.flagEmoji && <span>{hovered.datum.flagEmoji}</span>}
              <span className="truncate">{hovered.name}</span>
            </div>
            <div className="mt-1 flex items-baseline justify-between gap-3 eco-num">
              <span className="text-sm font-semibold" style={{ color: 'var(--eco-cobalt)' }}>
                {hovered.datum?.value !== null && hovered.datum?.value !== undefined
                  ? formatEcoValue(hovered.datum.value, payload?.indicator?.unit)
                  : 'No data'}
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

      {/* Legend & Source */}
      <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-[11.5px]">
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
            <span>No published data</span>
          </span>
          {useLogScale && (
            <span className="text-[10.5px]" style={{ color: 'var(--eco-muted)' }}>
              (log scale)
            </span>
          )}
        </div>

        {payload?.indicator && (
          <div className="text-[11px]" style={{ color: 'var(--eco-muted)' }}>
            {payload.indicator.providerName} · {payload.indicator.licenseLabel}
          </div>
        )}
      </div>
    </div>
  );
}
