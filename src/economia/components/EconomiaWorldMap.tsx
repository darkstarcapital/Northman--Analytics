import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowLeftRight,
  ArrowRight,
  Circle,
  Loader2,
  Map as MapIcon,
  Pause,
  Play,
  Plus,
  Minus,
  RotateCcw,
  Share2,
  Users,
  X,
} from 'lucide-react';
import { feature } from 'topojson-client';
import type { Topology, GeometryCollection } from 'topojson-specification';
import type { FeatureCollection, Geometry, Position } from 'geojson';
import worldAtlas from 'world-atlas/countries-110m.json';
import type { EconomiaWorldMapDatum, EconomiaWorldMapPayload } from '../../types/economia';
import { ECO_EASE, EcoDataInfoButton, EcoYearBadge, formatCompactCountryName, formatEcoValue } from './EconomiaCommon';

export interface EconomiaWorldMapProps {
  payload: EconomiaWorldMapPayload | null;
  loading?: boolean;
  selectedIndicatorId: string;
  onIndicatorChange: (id: string) => void;
  selectedPeriod?: string;
  onPeriodChange?: (period: string) => void;
  indicatorOptions: Array<{ indicatorId: string; label: string }>;
  battleMode: boolean;
  onBattleModeChange: (active: boolean) => void;
  battlePair: [EconomiaWorldMapDatum | null, EconomiaWorldMapDatum | null];
  onBattlePairChange: (pair: [EconomiaWorldMapDatum | null, EconomiaWorldMapDatum | null]) => void;
  onRequestFrame?: (indicatorId: string, period: string) => Promise<EconomiaWorldMapPayload | null>;
  onShareCountry?: (datum: EconomiaWorldMapDatum, rank: number | null, totalRanked: number) => void;
  metricPayloadsCache?: Record<string, EconomiaWorldMapPayload>;
}

type MapMode = 'choropleth' | 'bubbles';

interface ScreenerOption {
  id: string;
  label: string;
  predicate: (value: number, rank: number, median: number) => boolean;
}

const VIEW_W = 960;
const VIEW_H = 460;
const ZOOM_LEVELS = [1, 1.5, 2.25, 3.25];
const COLOR_STOPS = ['#dbeafe', '#93c5fd', '#60a5fa', '#2563eb', '#1e40af'];

const BATTLE_COLOR_A = '#2563eb';
const BATTLE_COLOR_B = '#f59e0b';
const PEER_COLOR = '#0d9488';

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
    return geom.coordinates.map((poly) => poly.map(ringToPath).join(' ')).join(' ');
  }
  return '';
}

function ringCentroidAndArea(ring: Position[]): { cx: number; cy: number; area: number } {
  if (ring.length < 3) return { cx: 0, cy: 0, area: 0 };
  let wraps = false;
  for (let i = 1; i < ring.length; i += 1) {
    if (Math.abs(ring[i][0] - ring[i - 1][0]) > 170) {
      wraps = true;
      break;
    }
  }
  const pts = ring.map(([lon, lat]) => projectPoint(lon, lat));
  if (wraps) {
    // Average largest non-wrapping eastern/western cluster safely
    const west = pts.filter(([x]) => x < VIEW_W * 0.5);
    const east = pts.filter(([x]) => x >= VIEW_W * 0.5);
    const target = east.length >= west.length ? east : west;
    if (!target.length) return { cx: 0, cy: 0, area: 0 };
    const sx = target.reduce((a, [x]) => a + x, 0);
    const sy = target.reduce((a, [, y]) => a + y, 0);
    return { cx: sx / target.length, cy: sy / target.length, area: target.length };
  }

  let area2 = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < pts.length - 1; i += 1) {
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const cross = x0 * y1 - x1 * y0;
    area2 += cross;
    cx += (x0 + x1) * cross;
    cy += (y0 + y1) * cross;
  }
  const absArea = Math.abs(area2) * 0.5;
  if (absArea < 0.01) {
    const sx = pts.reduce((a, [x]) => a + x, 0);
    const sy = pts.reduce((a, [, y]) => a + y, 0);
    return { cx: sx / pts.length, cy: sy / pts.length, area: absArea };
  }
  return { cx: cx / (3 * area2), cy: cy / (3 * area2), area: absArea };
}

function geometryCentroid(geom: Geometry): [number, number] | null {
  let best = { cx: 0, cy: 0, area: -1 };
  const considerRing = (ring: Position[]) => {
    const res = ringCentroidAndArea(ring);
    if (res.area > best.area && Number.isFinite(res.cx) && Number.isFinite(res.cy)) {
      best = res;
    }
  };
  if (geom.type === 'Polygon' && geom.coordinates[0]) {
    considerRing(geom.coordinates[0]);
  } else if (geom.type === 'MultiPolygon') {
    for (const poly of geom.coordinates) {
      if (poly[0]) considerRing(poly[0]);
    }
  }
  if (best.area < 0) return null;
  return [
    Math.max(12, Math.min(VIEW_W - 12, best.cx)),
    Math.max(12, Math.min(VIEW_H - 12, best.cy)),
  ];
}

function getChoroplethColor(
  value: number | null,
  min: number | null,
  max: number | null,
  useLog: boolean
): string {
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

export function getShortMetricLabel(indicatorId: string, fullLabel: string): string {
  const id = indicatorId.toUpperCase();
  if (id.includes('NY.GDP.MKTP.CD')) return 'GDP';
  if (id.includes('NY.GDP.MKTP.KD.ZG')) return 'Growth';
  if (id.includes('NY.GDP.PCAP')) return 'GDP/Cap';
  if (id.includes('FP.CPI.TOTL.ZG')) return 'Inflation';
  if (id.includes('SL.UEM.TOTL.ZS')) return 'Unemployment';
  if (id.includes('NE.EXP.GNFS.ZS')) return 'Exports';
  if (id.includes('SP.POP.TOTL')) return 'Population';
  if (id.includes('SP.DYN.LE00')) return 'Life Exp.';
  if (id.includes('EG.FEC.RNEW')) return 'Renewables';
  return fullLabel.split('(')[0].trim().slice(0, 14);
}

function isAscendingRankIndicator(indicatorId: string): boolean {
  const id = indicatorId.toUpperCase();
  return id.includes('SL.UEM') || id.includes('FP.CPI');
}

function getScreenerOptions(indicatorId: string): ScreenerOption[] {
  const id = indicatorId.toUpperCase();
  if (id.includes('NY.GDP.MKTP.CD')) {
    return [
      { id: 'all', label: 'All', predicate: () => true },
      { id: 'top10', label: 'Top 10', predicate: (_v, rank) => rank <= 10 },
      { id: 'gt1t', label: '>$1T', predicate: (v) => v >= 1e12 },
      { id: 'gt100b', label: '>$100B', predicate: (v) => v >= 1e11 },
    ];
  }
  if (id.includes('NY.GDP.MKTP.KD.ZG')) {
    return [
      { id: 'all', label: 'All', predicate: () => true },
      { id: 'top10', label: 'Top 10', predicate: (_v, rank) => rank <= 10 },
      { id: 'gt5', label: 'High Growth (>5%)', predicate: (v) => v > 5 },
      { id: 'neg', label: 'Contracting (<0%)', predicate: (v) => v < 0 },
    ];
  }
  if (id.includes('FP.CPI.TOTL.ZG')) {
    return [
      { id: 'all', label: 'All', predicate: () => true },
      { id: 'low', label: 'Low Inflation (<3%)', predicate: (v) => v < 3 },
      { id: 'mod', label: 'Moderate (3–7%)', predicate: (v) => v >= 3 && v <= 7 },
      { id: 'high', label: 'High (>7%)', predicate: (v) => v > 7 },
    ];
  }
  if (id.includes('SL.UEM.TOTL.ZS')) {
    return [
      { id: 'all', label: 'All', predicate: () => true },
      { id: 'top10', label: 'Top 10 Lowest', predicate: (_v, rank) => rank <= 10 },
      { id: 'low', label: 'Low (<4%)', predicate: (v) => v < 4 },
      { id: 'high', label: 'Elevated (>10%)', predicate: (v) => v > 10 },
    ];
  }
  return [
    { id: 'all', label: 'All', predicate: () => true },
    { id: 'top10', label: 'Top 10', predicate: (_v, rank) => rank <= 10 },
    { id: 'aboveMed', label: 'Above Median', predicate: (v, _r, med) => v >= med },
  ];
}

export function EconomiaWorldMap({
  payload,
  loading = false,
  selectedIndicatorId,
  onIndicatorChange,
  selectedPeriod = 'latest',
  onPeriodChange,
  indicatorOptions,
  battleMode,
  onBattleModeChange,
  battlePair,
  onBattlePairChange,
  onRequestFrame,
  onShareCountry,
  metricPayloadsCache,
}: EconomiaWorldMapProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const playTimerRef = useRef<number | null>(null);
  const isPlayingRef = useRef(false);

  const [mapMode, setMapMode] = useState<MapMode>('choropleth');
  const [zoomIdx, setZoomIdx] = useState(0);
  const [screenerId, setScreenerId] = useState('all');
  const [peerAnchorId, setPeerAnchorId] = useState<string | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [frameFetching, setFrameFetching] = useState(false);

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

  // Reset contextual filter/peer state when metric changes
  useEffect(() => {
    setScreenerId('all');
    setPeerAnchorId(null);
    stopPlayback();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedIndicatorId]);

  const stopPlayback = () => {
    isPlayingRef.current = false;
    setIsPlaying(false);
    setFrameFetching(false);
    if (playTimerRef.current !== null) {
      window.clearTimeout(playTimerRef.current);
      playTimerRef.current = null;
    }
  };

  useEffect(() => () => stopPlayback(), []);

  // Precompute geometry paths and accurate largest-polygon centroids once
  const features = useMemo(() => {
    const topo = worldAtlas as unknown as Topology<{
      countries: GeometryCollection<{ name?: string }>;
    }>;
    const fc = feature(topo, topo.objects.countries) as FeatureCollection<
      Geometry,
      { name?: string }
    >;
    return fc.features
      .filter((f) => String(f.id ?? '') !== '010')
      .map((f) => ({
        isoNumeric: String(f.id ?? '').padStart(3, '0'),
        name: f.properties?.name ?? 'Territory',
        path: geometryToPath(f.geometry),
        centroid: geometryCentroid(f.geometry),
      }))
      .filter((f) => f.path.length > 0);
  }, []);

  const featureByNumeric = useMemo(() => {
    const map = new Map<string, (typeof features)[number]>();
    for (const f of features) map.set(f.isoNumeric, f);
    return map;
  }, [features]);

  const dataByNumeric = useMemo(() => {
    const map = new Map<string, EconomiaWorldMapDatum>();
    if (!payload) return map;
    for (const d of payload.data) {
      if (d.isoNumeric) map.set(d.isoNumeric.padStart(3, '0'), d);
    }
    return map;
  }, [payload]);

  const { rankByEntityId, totalRanked, medianValue, sortedValidData } = useMemo(() => {
    const ranks = new Map<string, number>();
    if (!payload?.data?.length) {
      return { rankByEntityId: ranks, totalRanked: 0, medianValue: 0, sortedValidData: [] as EconomiaWorldMapDatum[] };
    }
    const valid = payload.data.filter(
      (d) => d.value !== null && d.value !== undefined && Number.isFinite(d.value)
    );
    const asc = isAscendingRankIndicator(selectedIndicatorId);
    valid.sort((a, b) =>
      asc ? (a.value as number) - (b.value as number) : (b.value as number) - (a.value as number)
    );
    valid.forEach((d, idx) => ranks.set(d.entityId, idx + 1));
    const vals = valid.map((d) => d.value as number).sort((a, b) => a - b);
    const mid = Math.floor(vals.length / 2);
    const med =
      vals.length === 0
        ? 0
        : vals.length % 2 === 1
          ? vals[mid]
          : (vals[mid - 1] + vals[mid]) / 2;
    return {
      rankByEntityId: ranks,
      totalRanked: valid.length,
      medianValue: med,
      sortedValidData: valid,
    };
  }, [payload, selectedIndicatorId]);

  const screenerOptions = useMemo(() => getScreenerOptions(selectedIndicatorId), [selectedIndicatorId]);
  const activeScreener = useMemo(
    () => screenerOptions.find((o) => o.id === screenerId) ?? screenerOptions[0],
    [screenerOptions, screenerId]
  );

  // Compute Economic Twins ("Show Peers") using standardized multi-metric distance if cached, else active indicator
  const peerResult = useMemo(() => {
    if (!peerAnchorId || !payload?.data?.length) return null;
    const anchor = payload.data.find((d) => d.entityId === peerAnchorId);
    if (!anchor || anchor.value === null || !Number.isFinite(anchor.value)) return null;

    // Collect secondary cached latest payloads that include numeric values
    const metricEntries: Array<{
      id: string;
      map: Map<string, number>;
      range: number;
    }> = [];

    const candidates = new Map<string, EconomiaWorldMapPayload>();
    candidates.set(selectedIndicatorId, payload);
    if (metricPayloadsCache) {
      for (const [key, val] of Object.entries(metricPayloadsCache)) {
        if (key.endsWith('::latest')) {
          const ind = key.replace(/::latest$/, '');
          if (!candidates.has(ind)) candidates.set(ind, val);
        }
      }
    }

    for (const [indId, p] of candidates.entries()) {
      const m = new Map<string, number>();
      let minV = Infinity;
      let maxV = -Infinity;
      for (const d of p.data) {
        if (d.value !== null && Number.isFinite(d.value)) {
          m.set(d.entityId, d.value);
          if (d.value < minV) minV = d.value;
          if (d.value > maxV) maxV = d.value;
        }
      }
      if (m.has(anchor.entityId) && maxV > minV) {
        metricEntries.push({ id: indId, map: m, range: maxV - minV });
      }
    }

    const useMulti = metricEntries.length >= 2;
    const scored: Array<{ datum: EconomiaWorldMapDatum; dist: number }> = [];

    for (const d of payload.data) {
      if (d.entityId === anchor.entityId || d.value === null || !Number.isFinite(d.value)) continue;
      if (useMulti) {
        let sum = 0;
        let used = 0;
        for (const me of metricEntries) {
          const av = me.map.get(anchor.entityId);
          const dv = me.map.get(d.entityId);
          if (av !== undefined && dv !== undefined) {
            const diff = Math.abs(av - dv) / me.range;
            sum += diff;
            used += 1;
          }
        }
        if (used >= 1) {
          scored.push({ datum: d, dist: sum / used });
        }
      } else {
        scored.push({ datum: d, dist: Math.abs(d.value - anchor.value) });
      }
    }

    scored.sort((a, b) => a.dist - b.dist);
    const peers = scored.slice(0, 5).map((s) => s.datum);
    const peerIds = new Set(peers.map((p) => p.entityId));
    return {
      anchor,
      peers,
      peerIds,
      basisLabel: useMulti
        ? `${metricEntries.length} economic metrics`
        : getShortMetricLabel(selectedIndicatorId, payload.indicator?.title ?? ''),
    };
  }, [peerAnchorId, payload, selectedIndicatorId, metricPayloadsCache]);

  // Dynamic Economic Hotspot Pins (3–4 real standout outliers with valid map centroids)
  const hotspots = useMemo(() => {
    if (battleMode || peerResult || !sortedValidData.length) return [];
    const asc = isAscendingRankIndicator(selectedIndicatorId);
    const picked: Array<{
      datum: EconomiaWorldMapDatum;
      cx: number;
      cy: number;
      tag: string;
      color: string;
    }> = [];
    const usedIds = new Set<string>();

    const tryPick = (d: EconomiaWorldMapDatum | undefined, tag: string, color: string) => {
      if (!d || usedIds.has(d.entityId) || !d.isoNumeric) return;
      const feat = featureByNumeric.get(d.isoNumeric.padStart(3, '0'));
      if (!feat?.centroid) return;
      usedIds.add(d.entityId);
      picked.push({
        datum: d,
        cx: feat.centroid[0],
        cy: feat.centroid[1],
        tag,
        color,
      });
    };

    // #1 Leader
    tryPick(sortedValidData[0], asc ? '#1 Lowest' : '#1 Highest', '#2563eb');
    // Pick distinct top region leaders or runner-up
    const firstRegion = sortedValidData[0]?.region;
    const altRegionLeader = sortedValidData.find(
      (d) => d.region && d.region !== firstRegion && d.isoNumeric && featureByNumeric.get(d.isoNumeric.padStart(3, '0'))?.centroid
    );
    tryPick(altRegionLeader, asc ? 'Regional Low' : 'Regional Lead', '#059669');
    // #2 overall if distinct
    tryPick(sortedValidData[1], '#2 Overall', '#3b82f6');
    // Opposite extreme outlier (meaningful for growth, inflation, unemployment)
    if (
      selectedIndicatorId.includes('KD.ZG') ||
      selectedIndicatorId.includes('CPI') ||
      selectedIndicatorId.includes('SL.UEM')
    ) {
      const last = sortedValidData[sortedValidData.length - 1];
      tryPick(last, asc ? 'Highest' : 'Lowest', '#dc2626');
    } else if (picked.length < 4) {
      const thirdRegion = sortedValidData.find(
        (d) =>
          !usedIds.has(d.entityId) &&
          d.region &&
          d.region !== firstRegion &&
          d.region !== altRegionLeader?.region &&
          d.isoNumeric &&
          featureByNumeric.get(d.isoNumeric.padStart(3, '0'))?.centroid
      );
      tryPick(thirdRegion, 'Notable', '#d97706');
    }

    return picked.slice(0, 4);
  }, [battleMode, peerResult, sortedValidData, selectedIndicatorId, featureByNumeric]);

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
    const found = availablePeriodsAsc.indexOf(selectedPeriod);
    return found >= 0 ? found : availablePeriodsAsc.length - 1;
  }, [availablePeriodsAsc, selectedPeriod]);

  const latestRefYear = useMemo(() => {
    const parsed = Number(payload?.referencePeriod?.slice(0, 4));
    return Number.isFinite(parsed) && parsed > 1900 ? parsed : new Date().getFullYear();
  }, [payload?.referencePeriod]);

  // Time-Lapse Playback Controller (lazily caches frames through onRequestFrame)
  const togglePlayback = () => {
    if (isPlayingRef.current) {
      stopPlayback();
      return;
    }
    if (!onPeriodChange || availablePeriodsAsc.length < 2) return;

    // Limit playback start to the most recent 25 years if dataset is very long so animation feels crisp
    const startFloor = Math.max(0, availablePeriodsAsc.length - 26);
    let idx = sliderIndex >= availablePeriodsAsc.length - 1 ? startFloor : Math.max(startFloor, sliderIndex);

    isPlayingRef.current = true;
    setIsPlaying(true);

    const step = async () => {
      if (!isPlayingRef.current) return;
      const targetYear = availablePeriodsAsc[idx];
      if (!targetYear) {
        stopPlayback();
        return;
      }

      if (onRequestFrame) {
        setFrameFetching(true);
        try {
          await onRequestFrame(selectedIndicatorId, targetYear);
        } catch {
          // continue gracefully if one year fails
        } finally {
          setFrameFetching(false);
        }
      } else {
        onPeriodChange(targetYear);
      }

      if (!isPlayingRef.current) return;
      if (idx >= availablePeriodsAsc.length - 1) {
        stopPlayback();
        return;
      }
      idx += 1;
      playTimerRef.current = window.setTimeout(() => {
        void step();
      }, 900);
    };

    void step();
  };

  // Bubble radius calculation (sqrt area scaling so compact giants stay clear)
  const bubbleScale = useMemo(() => {
    const maxAbs = sortedValidData.reduce(
      (acc, d) => Math.max(acc, Math.abs(d.value as number)),
      0
    );
    return (value: number) => {
      if (!maxAbs || !Number.isFinite(value)) return 0;
      const norm = Math.sqrt(Math.max(0, Math.abs(value)) / maxAbs);
      return 3.5 + norm * 19;
    };
  }, [sortedValidData]);

  const handleCountryClick = (
    isoNumeric: string,
    name: string,
    datum?: EconomiaWorldMapDatum
  ) => {
    if (battleMode) {
      if (!datum) return;
      const [a, b] = battlePair;
      if (!a) {
        onBattlePairChange([datum, null]);
      } else if (a.entityId === datum.entityId) {
        onBattlePairChange([b, null]);
      } else if (b?.entityId === datum.entityId) {
        onBattlePairChange([a, null]);
      } else {
        onBattlePairChange([a, datum]);
      }
      return;
    }

    setSelectedCountry({ isoNumeric, name, datum });
  };

  const tooltipLeft = hovered
    ? Math.max(8, Math.min(hovered.x + 14, Math.max(8, hovered.containerW - 232)))
    : 0;

  const headingTitle = payload?.indicator?.title ?? 'GDP (current US$)';
  const shortMetric = getShortMetricLabel(selectedIndicatorId, headingTitle);
  const selectedRank = selectedCountry?.datum
    ? rankByEntityId.get(selectedCountry.datum.entityId) ?? null
    : null;
  const hoveredRank = hovered?.datum ? rankByEntityId.get(hovered.datum.entityId) ?? null : null;
  const isSelectedStale =
    selectedCountry?.datum?.period &&
    Number(selectedCountry.datum.period.slice(0, 4)) < latestRefYear - 2;

  const canPlayTimeline = availablePeriodsAsc.length >= 2 && Boolean(onPeriodChange);
  const displayedYear =
    selectedPeriod === 'latest'
      ? availablePeriodsAsc[availablePeriodsAsc.length - 1] ?? payload?.referencePeriod ?? 'Latest'
      : selectedPeriod;

  const battleAId = battlePair[0]?.entityId ?? null;
  const battleBId = battlePair[1]?.entityId ?? null;

  return (
    <div id="world-atlas" className="eco-card p-3 sm:p-5 scroll-mt-16 flex flex-col">
      {/* Top Heading + Primary Mode Controls */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-2 sm:gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="text-[11px] font-semibold tracking-[0.04em]" style={{ color: 'var(--eco-cobalt)' }}>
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
            className="mt-0.5 text-[16.5px] sm:text-xl font-bold tracking-[-0.02em] leading-snug"
            style={{ color: 'var(--eco-ink)' }}
          >
            {headingTitle}
          </h2>
          <p className="mt-0.5 text-[11.5px] sm:text-xs eco-num" style={{ color: 'var(--eco-muted)' }}>
            {payload
              ? `${payload.countriesWithData} reporting economies · ${selectedPeriod === 'latest' ? 'Ref ' : 'Year '}${displayedYear}`
              : 'Tap any country or pulsing hotspot to explore.'}
          </p>
        </div>

        {/* Map Controls Row (Regions/Bubbles toggle + Compare Battle pill + Year select) */}
        <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar eco-no-scrollbar eco-scroll-fade-right pb-0.5 shrink-0 pr-4 md:pr-0">
          <div
            role="group"
            aria-label="Map visualization style"
            className="inline-flex items-center p-0.5 sm:p-1 rounded-xl shrink-0"
            style={{ backgroundColor: '#f1f5f9' }}
          >
            <button
              type="button"
              onClick={() => setMapMode('choropleth')}
              aria-pressed={mapMode === 'choropleth'}
              className={`relative inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[34px] rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors active:scale-[0.98] ${
                mapMode === 'choropleth'
                  ? 'text-[#0f172a]'
                  : 'text-[#64748b] hover:text-[#0f172a]'
              }`}
            >
              {mapMode === 'choropleth' && (
                <motion.span
                  layoutId="eco-atlas-mode-pill"
                  className="absolute inset-0 rounded-lg bg-white shadow-xs"
                  transition={{ duration: 0.28, ease: ECO_EASE }}
                />
              )}
              <MapIcon className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10">Regions</span>
            </button>
            <button
              type="button"
              onClick={() => setMapMode('bubbles')}
              aria-pressed={mapMode === 'bubbles'}
              className={`relative inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[34px] rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer transition-colors active:scale-[0.98] ${
                mapMode === 'bubbles'
                  ? 'text-[#0f172a]'
                  : 'text-[#64748b] hover:text-[#0f172a]'
              }`}
            >
              {mapMode === 'bubbles' && (
                <motion.span
                  layoutId="eco-atlas-mode-pill"
                  className="absolute inset-0 rounded-lg bg-white shadow-xs"
                  transition={{ duration: 0.28, ease: ECO_EASE }}
                />
              )}
              <Circle className="relative z-10 h-3.5 w-3.5" />
              <span className="relative z-10">Bubbles</span>
            </button>
          </div>

          <button
            type="button"
            aria-pressed={battleMode}
            onClick={() => {
              const next = !battleMode;
              setSelectedCountry(null);
              setPeerAnchorId(null);
              onBattleModeChange(next);
              if (!next) onBattlePairChange([null, null]);
            }}
            className={`inline-flex items-center gap-1.5 rounded-xl px-3 sm:px-3.5 min-h-[40px] sm:min-h-[42px] text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer transition-colors ${
              battleMode
                ? 'bg-[#2563eb] text-white border-[#2563eb]'
                : 'bg-white text-[#0f172a] border-[#e2e8f0] hover:border-[#93c5fd]'
            }`}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Compare</span>
          </button>

          {onPeriodChange && payload?.availablePeriods && payload.availablePeriods.length > 0 && (
            <select
              aria-label="Select reference year"
              value={selectedPeriod}
              onChange={(e) => {
                stopPlayback();
                onPeriodChange(e.target.value);
              }}
              className="eco-input h-[40px] sm:h-[42px] px-2.5 text-xs font-semibold eco-num shrink-0 cursor-pointer rounded-xl"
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
      </div>

      {/* Metric Pill Switcher */}
      <div
        role="tablist"
        aria-label="Atlas indicator selector"
        className="mt-2 sm:mt-3 flex items-center gap-1.5 overflow-x-auto no-scrollbar eco-no-scrollbar eco-scroll-fade-right pb-0.5 pr-6 md:pr-0"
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
                stopPlayback();
                onIndicatorChange(opt.indicatorId);
              }}
              className={`inline-flex items-center justify-center rounded-full px-3.5 sm:px-4 min-h-[38px] sm:min-h-[40px] text-xs font-semibold whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                active
                  ? 'bg-[#0f172a] text-white border-[#0f172a]'
                  : 'bg-white text-[#475569] border-[#e2e8f0] hover:border-[#cbd5e1] hover:text-[#0f172a]'
              }`}
            >
              {getShortMetricLabel(opt.indicatorId, opt.label)}
            </button>
          );
        })}
      </div>

      {/* Quick Filter & Dim Pills (Visual Screener) */}
      <div
        role="group"
        aria-label="Highlight countries by threshold"
        className="mt-1.5 sm:mt-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar eco-no-scrollbar eco-scroll-fade-right pb-0.5 pr-6 md:pr-0"
      >
        {screenerOptions.map((opt) => {
          const active = screenerId === opt.id;
          return (
            <button
              key={opt.id}
              type="button"
              aria-pressed={active}
              onClick={() => setScreenerId(opt.id)}
              className={`inline-flex items-center justify-center rounded-lg px-2.5 min-h-[34px] text-[11.5px] font-medium whitespace-nowrap border transition-colors cursor-pointer shrink-0 ${
                active
                  ? 'bg-[#eff6ff] text-[#2563eb] border-[#93c5fd] font-semibold'
                  : 'bg-[#f8fafc] text-[#64748b] border-transparent hover:border-[#e2e8f0] hover:text-[#0f172a]'
              }`}
            >
              {opt.label}
            </button>
          );
        })}
      </div>

      {/* Contextual Mode Status Bar (Battle Mode or Peers Mode) */}
      {battleMode && (
        <div
          className="mt-2.5 rounded-xl border px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-xs"
          style={{ backgroundColor: '#eff6ff', borderColor: '#bfdbfe' }}
        >
          <div className="flex flex-wrap items-center gap-2 min-w-0">
            <span className="font-semibold text-[#1e40af]">
              {!battlePair[0]
                ? 'Tap Country A on the map'
                : !battlePair[1]
                  ? `Now tap Country B to battle ${battlePair[0].name}`
                  : `${battlePair[0].flagEmoji ?? ''} ${battlePair[0].name} vs ${battlePair[1].flagEmoji ?? ''} ${battlePair[1].name}`}
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {(battlePair[0] || battlePair[1]) && (
              <button
                type="button"
                onClick={() => onBattlePairChange([null, null])}
                className="text-xs font-semibold text-[#2563eb] hover:underline cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                onBattleModeChange(false);
                onBattlePairChange([null, null]);
              }}
              className="text-xs font-semibold text-[#475569] hover:text-[#0f172a] cursor-pointer"
            >
              Exit
            </button>
          </div>
        </div>
      )}

      {peerResult && !battleMode && (
        <div
          className="mt-2.5 rounded-xl border px-3 py-2.5 space-y-2 text-xs"
          style={{ backgroundColor: '#f0fdfa', borderColor: '#99f6e4' }}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-[#115e59] min-w-0 truncate">
              Closest economic twins to {peerResult.anchor.flagEmoji ?? ''} {peerResult.anchor.name} ·{' '}
              <span className="font-normal text-[#0f766e]">by {peerResult.basisLabel}</span>
            </span>
            <button
              type="button"
              onClick={() => setPeerAnchorId(null)}
              className="inline-flex items-center gap-1 rounded-lg bg-white border px-2.5 min-h-[30px] text-[11px] font-semibold text-[#0f766e] hover:bg-[#ccfbf1] cursor-pointer shrink-0"
              style={{ borderColor: '#99f6e4' }}
            >
              <RotateCcw className="h-3 w-3" />
              <span>Reset map</span>
            </button>
          </div>
          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar eco-no-scrollbar eco-scroll-fade-right pr-4 md:pr-0">
            {peerResult.peers.map((p) => (
              <Link
                key={p.entityId}
                to={`/economia/countries/${p.slug}`}
                className="inline-flex items-center gap-1.5 rounded-lg bg-white border px-2.5 min-h-[32px] text-[11.5px] font-medium whitespace-nowrap shrink-0 hover:border-[#0d9488]"
                style={{ borderColor: '#ccfbf1', color: '#0f172a' }}
              >
                {p.flagEmoji && <span>{p.flagEmoji}</span>}
                <span>{p.name}</span>
                <span className="eco-num font-semibold text-[#0f766e]">
                  {formatEcoValue(p.value, payload?.indicator?.unit, true, headingTitle)}
                </span>
              </Link>
            ))}
          </div>
        </div>
      )}

      {/* Map Surface */}
      <div
        ref={containerRef}
        className="relative mt-3 w-full rounded-xl border overflow-hidden"
        style={{ backgroundColor: '#f1f5f9', borderColor: 'var(--eco-border)' }}
        onMouseLeave={() => setHovered(null)}
      >
        {/* Compact Bottom-Right Zoom Controls (keeps East Asia & Japan unobstructed) */}
        <div className="absolute bottom-2.5 right-2.5 z-20 flex flex-col gap-1">
          <button
            type="button"
            onClick={() => setZoomIdx((i) => Math.min(ZOOM_LEVELS.length - 1, i + 1))}
            disabled={zoomIdx >= ZOOM_LEVELS.length - 1}
            aria-label="Zoom in map"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border bg-white/92 backdrop-blur-xs text-[#0f172a] shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-white transition-transform duration-100 active:scale-[0.94]"
            style={{ borderColor: 'var(--eco-border)' }}
          >
            <Plus className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            onClick={() => setZoomIdx((i) => Math.max(0, i - 1))}
            disabled={zoomIdx <= 0}
            aria-label="Zoom out map"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border bg-white/92 backdrop-blur-xs text-[#0f172a] shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed hover:bg-white transition-transform duration-100 active:scale-[0.94]"
            style={{ borderColor: 'var(--eco-border)' }}
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          {zoomIdx > 0 && (
            <button
              type="button"
              onClick={() => setZoomIdx(0)}
              aria-label="Reset map zoom"
              className="inline-flex h-8 w-8 items-center justify-center rounded-lg border bg-white/92 backdrop-blur-xs text-[#2563eb] shadow-xs cursor-pointer hover:bg-white transition-transform duration-100 active:scale-[0.94]"
              style={{ borderColor: 'var(--eco-border)' }}
            >
              <RotateCcw className="h-3 w-3" />
            </button>
          )}
        </div>

        {(loading && !isPlaying) && (
          <div
            className="absolute inset-0 z-10 flex items-center justify-center backdrop-blur-[1px]"
            style={{ backgroundColor: 'rgba(248, 250, 252, 0.72)' }}
          >
            <div
              className="rounded-full bg-white px-4 py-1.5 text-xs font-semibold border shadow-xs flex items-center gap-2"
              style={{ color: 'var(--eco-cobalt)', borderColor: 'var(--eco-border)' }}
            >
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
              <span>Updating atlas...</span>
            </div>
          </div>
        )}

        <div className={zoom > 1 ? 'overflow-auto max-h-[360px] sm:max-h-[480px]' : 'overflow-hidden'}>
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            style={{ width: `${zoom * 100}%`, minWidth: zoom > 1 ? `${zoom * 100}%` : '100%' }}
            className="h-auto block select-none"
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

            {/* Base Land / Choropleth Regions */}
            {features.map((f) => {
              const datum = dataByNumeric.get(f.isoNumeric);
              const hasVal =
                datum?.value !== null && datum?.value !== undefined && Number.isFinite(datum.value);
              const rank = datum ? rankByEntityId.get(datum.entityId) ?? 9999 : 9999;
              const matchesScreener =
                screenerId === 'all' ||
                (hasVal && activeScreener.predicate(datum!.value as number, rank, medianValue));

              const isBattleA = Boolean(datum && battleAId && datum.entityId === battleAId);
              const isBattleB = Boolean(datum && battleBId && datum.entityId === battleBId);
              const isPeerAnchor = Boolean(peerResult && datum?.entityId === peerResult.anchor.entityId);
              const isPeer = Boolean(peerResult && datum && peerResult.peerIds.has(datum.entityId));
              const isSelected = selectedCountry?.isoNumeric === f.isoNumeric;
              const isHovered = hovered?.isoNumeric === f.isoNumeric;

              let fill = '#e2e8f0';
              if (mapMode === 'choropleth') {
                if (battleMode) {
                  fill = isBattleA ? BATTLE_COLOR_A : isBattleB ? BATTLE_COLOR_B : '#e2e8f0';
                } else if (peerResult) {
                  fill = isPeerAnchor ? BATTLE_COLOR_A : isPeer ? PEER_COLOR : '#e2e8f0';
                } else if (hasVal && matchesScreener) {
                  fill = getChoroplethColor(
                    datum!.value,
                    payload?.min ?? null,
                    payload?.max ?? null,
                    useLogScale
                  );
                } else {
                  fill = '#e2e8f0';
                }
              } else {
                // Bubbles base map stays calm pale slate so bubbles pop
                fill = isBattleA
                  ? '#dbeafe'
                  : isBattleB
                    ? '#fef3c7'
                    : isPeerAnchor
                      ? '#dbeafe'
                      : isPeer
                        ? '#ccfbf1'
                        : '#e2e8f0';
              }

              const strokeColor =
                isBattleA || isBattleB || isPeerAnchor || isPeer || isSelected || isHovered
                  ? '#0f172a'
                  : '#ffffff';
              const strokeWidth =
                isBattleA || isBattleB || isPeerAnchor || isSelected ? 1.45 : isHovered || isPeer ? 1.1 : 0.45;

              return (
                <path
                  key={f.isoNumeric}
                  d={f.path}
                  fill={fill}
                  stroke={strokeColor}
                  strokeWidth={strokeWidth}
                  className={`eco-map-shape ${datum?.slug ? 'cursor-pointer' : ''}`}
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
                  onClick={() => handleCountryClick(f.isoNumeric, datum?.name ?? f.name, datum)}
                />
              );
            })}

            {/* Proportional Bubble Layer (smooth cross-fade & scale) */}
            <AnimatePresence>
              {mapMode === 'bubbles' && (
                <motion.g
                  key="eco-bubbles-layer"
                  initial={{ opacity: 0, scale: 0.96 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96 }}
                  transition={{ duration: 0.28, ease: ECO_EASE }}
                  style={{ transformOrigin: `${VIEW_W / 2}px ${VIEW_H / 2}px` }}
                >
                  {sortedValidData.map((d) => {
                    if (!d.isoNumeric || d.value === null || !Number.isFinite(d.value)) return null;
                    const feat = featureByNumeric.get(d.isoNumeric.padStart(3, '0'));
                    if (!feat?.centroid) return null;
                    const [cx, cy] = feat.centroid;
                    const r = bubbleScale(d.value);
                    if (r <= 0) return null;

                    const rank = rankByEntityId.get(d.entityId) ?? 9999;
                    const matchesScreener =
                      screenerId === 'all' ||
                      activeScreener.predicate(d.value, rank, medianValue);

                    const isBattleA = battleAId === d.entityId;
                    const isBattleB = battleBId === d.entityId;
                    const isPeerAnchor = peerResult?.anchor.entityId === d.entityId;
                    const isPeer = Boolean(peerResult?.peerIds.has(d.entityId));

                    let fill = d.value < 0 ? '#dc2626' : '#2563eb';
                    let opacity = matchesScreener ? 0.72 : 0.16;
                    if (battleMode) {
                      fill = isBattleA ? BATTLE_COLOR_A : isBattleB ? BATTLE_COLOR_B : '#94a3b8';
                      opacity = isBattleA || isBattleB ? 0.92 : 0.18;
                    } else if (peerResult) {
                      fill = isPeerAnchor ? BATTLE_COLOR_A : isPeer ? PEER_COLOR : '#94a3b8';
                      opacity = isPeerAnchor || isPeer ? 0.92 : 0.18;
                    }

                    return (
                      <circle
                        key={`b-${d.entityId}`}
                        cx={cx}
                        cy={cy}
                        r={r}
                        fill={fill}
                        fillOpacity={opacity}
                        stroke="#ffffff"
                        strokeWidth={isBattleA || isBattleB || isPeerAnchor || isPeer ? 1.5 : 0.8}
                        className="eco-map-shape cursor-pointer"
                        onMouseMove={(e) => {
                          const box = containerRef.current?.getBoundingClientRect();
                          if (!box) return;
                          setHovered({
                            isoNumeric: d.isoNumeric!.padStart(3, '0'),
                            name: d.name,
                            datum: d,
                            x: e.clientX - box.left,
                            y: e.clientY - box.top,
                            containerW: box.width,
                          });
                        }}
                        onClick={() => handleCountryClick(d.isoNumeric!.padStart(3, '0'), d.name, d)}
                      >
                        <title>
                          {d.name}: {formatEcoValue(d.value, payload?.indicator?.unit, true, headingTitle)}
                        </title>
                      </circle>
                    );
                  })}
                </motion.g>
              )}
            </AnimatePresence>

            {/* Subtle Pulsing Economic Hotspot Pins */}
            {hotspots.map((pin) => (
              <g
                key={`hs-${pin.datum.entityId}`}
                className="cursor-pointer"
                onClick={(e) => {
                  e.stopPropagation();
                  if (!pin.datum.isoNumeric) return;
                  handleCountryClick(pin.datum.isoNumeric.padStart(3, '0'), pin.datum.name, pin.datum);
                }}
              >
                <circle
                  cx={pin.cx}
                  cy={pin.cy}
                  r={7}
                  fill={pin.color}
                  className="eco-hotspot-ring"
                  opacity={0.5}
                />
                <circle
                  cx={pin.cx}
                  cy={pin.cy}
                  r={4.2}
                  fill={pin.color}
                  stroke="#ffffff"
                  strokeWidth={1.6}
                />
                <title>
                  {pin.tag}: {pin.datum.name} (
                  {formatEcoValue(pin.datum.value, payload?.indicator?.unit, true, headingTitle)})
                </title>
              </g>
            ))}
          </svg>
        </div>

        {/* Desktop Hover Tooltip */}
        {hovered && !selectedCountry && !battleMode && (
          <div
            className="hidden md:block pointer-events-none absolute z-20 rounded-xl border px-3 py-2 shadow-md w-[224px]"
            style={{
              left: tooltipLeft,
              top: Math.max(8, hovered.y - 74),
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
                <EcoYearBadge period={hovered.datum.period} referenceYear={latestRefYear} compact />
              )}
            </div>
          </div>
        )}

        {/* Desktop Selected Country Floating Preview Card */}
        <AnimatePresence>
          {selectedCountry && !battleMode && (
            <motion.div
              key={`dt-card-${selectedCountry.isoNumeric}`}
              initial={{ opacity: 0, y: 12, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.98 }}
              transition={{ duration: 0.24, ease: ECO_EASE }}
              className="hidden md:block absolute left-3 bottom-3 z-30 rounded-2xl border bg-white/98 backdrop-blur-sm p-3.5 shadow-xl w-[320px] space-y-2.5"
              style={{ borderColor: 'var(--eco-border-strong)' }}
            >
              <PreviewCardBody
                selectedCountry={selectedCountry}
                rank={selectedRank}
                totalRanked={totalRanked}
                unit={payload?.indicator?.unit}
                headingTitle={headingTitle}
                shortMetric={shortMetric}
                referenceYear={latestRefYear}
                onClose={() => setSelectedCountry(null)}
                onCompare={() => {
                  if (!selectedCountry.datum) return;
                  onBattleModeChange(true);
                  onBattlePairChange([selectedCountry.datum, null]);
                  setPeerAnchorId(null);
                  setSelectedCountry(null);
                }}
                onShowPeers={() => {
                  if (!selectedCountry.datum) return;
                  setPeerAnchorId(selectedCountry.datum.entityId);
                  setSelectedCountry(null);
                }}
                onShare={() => {
                  if (!selectedCountry.datum || !onShareCountry) return;
                  onShareCountry(selectedCountry.datum, selectedRank, totalRanked);
                }}
              />
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Mobile Bottom Sheet Country Preview (above persistent mobile tab bar) */}
      <AnimatePresence>
        {selectedCountry && !battleMode && (
          <>
            <motion.div
              key="mob-sheet-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: ECO_EASE }}
              onClick={() => setSelectedCountry(null)}
              aria-hidden="true"
              className="md:hidden fixed inset-0 z-40 bg-slate-900/20 backdrop-blur-[2px]"
            />
            <motion.div
              key={`mob-sheet-${selectedCountry.isoNumeric}`}
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 24 }}
              transition={{ duration: 0.26, ease: ECO_EASE }}
              className="md:hidden fixed inset-x-2.5 bottom-[calc(4.1rem+env(safe-area-inset-bottom))] z-50 rounded-2xl border bg-white/98 backdrop-blur-md p-3.5 shadow-2xl space-y-2.5"
              style={{ borderColor: 'var(--eco-border-strong)' }}
              role="dialog"
              aria-label={`${selectedCountry.name} quick preview`}
            >
              <div className="w-10 h-1 rounded-full bg-[#cbd5e1] mx-auto -mt-1" aria-hidden="true" />
              <PreviewCardBody
                selectedCountry={selectedCountry}
                rank={selectedRank}
                totalRanked={totalRanked}
                unit={payload?.indicator?.unit}
                headingTitle={headingTitle}
                shortMetric={shortMetric}
                referenceYear={latestRefYear}
                onClose={() => setSelectedCountry(null)}
                onCompare={() => {
                  if (!selectedCountry.datum) return;
                  onBattleModeChange(true);
                  onBattlePairChange([selectedCountry.datum, null]);
                  setPeerAnchorId(null);
                  setSelectedCountry(null);
                }}
                onShowPeers={() => {
                  if (!selectedCountry.datum) return;
                  setPeerAnchorId(selectedCountry.datum.entityId);
                  setSelectedCountry(null);
                }}
                onShare={() => {
                  if (!selectedCountry.datum || !onShareCountry) return;
                  onShareCountry(selectedCountry.datum, selectedRank, totalRanked);
                }}
              />
            </motion.div>
          </>
        )}
      </AnimatePresence>

      {/* Time-Lapse Play Slider (Year Scrubber) */}
      <div
        className="mt-3 rounded-xl border px-3 py-2 flex items-center gap-2.5"
        style={{ backgroundColor: '#f8fafc', borderColor: 'var(--eco-border)' }}
      >
        <button
          type="button"
          onClick={togglePlayback}
          disabled={!canPlayTimeline}
          title={
            canPlayTimeline
              ? isPlaying
                ? 'Pause time-lapse'
                : 'Play historical time-lapse'
              : 'Historical frames unavailable for this indicator'
          }
          aria-label={isPlaying ? 'Pause historical time-lapse' : 'Play historical time-lapse'}
          className="inline-flex h-10 w-10 items-center justify-center rounded-xl shrink-0 text-white bg-[#2563eb] hover:bg-[#1d4ed8] disabled:bg-[#cbd5e1] disabled:cursor-not-allowed cursor-pointer transition-colors"
        >
          {frameFetching ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : isPlaying ? (
            <Pause className="h-4 w-4" />
          ) : (
            <Play className="h-4 w-4 ml-0.5" />
          )}
        </button>

        {canPlayTimeline ? (
          <>
            <span className="text-[11px] font-medium eco-num shrink-0" style={{ color: 'var(--eco-muted)' }}>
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
                stopPlayback();
                const target = availablePeriodsAsc[Number(e.target.value)];
                if (target && onPeriodChange) onPeriodChange(target);
              }}
              className="flex-1 min-w-0 accent-[#2563eb] cursor-pointer"
            />
            <span
              className="rounded-lg px-2 py-1 text-xs font-bold eco-num shrink-0 bg-white border"
              style={{ color: 'var(--eco-cobalt)', borderColor: 'var(--eco-border)' }}
            >
              {displayedYear}
            </span>
          </>
        ) : (
          <span className="text-xs" style={{ color: 'var(--eco-muted)' }}>
            Historical timeline unavailable for this metric ({displayedYear}).
          </span>
        )}
      </div>

      {/* Legend, Hotspot Key & Attribution — smoothly hides choropleth legend in Compare/Battle mode */}
      <div className="mt-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-[11px] min-h-[20px]">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5" style={{ color: 'var(--eco-muted)' }}>
          <AnimatePresence mode="wait" initial={false}>
            {!battleMode ? (
              <motion.div
                key={`legend-${mapMode}`}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: ECO_EASE }}
                className="flex flex-wrap items-center gap-x-3 gap-y-1.5"
              >
                {mapMode === 'choropleth' ? (
                  <div className="flex items-center gap-2">
                    <span className="font-medium eco-num" style={{ color: 'var(--eco-ink-soft)' }}>
                      {payload?.min !== null && payload?.min !== undefined
                        ? formatEcoValue(payload.min, payload.indicator?.unit, true, headingTitle)
                        : 'Low'}
                    </span>
                    <div className="flex items-center gap-0.5" aria-hidden="true">
                      {COLOR_STOPS.map((hex) => (
                        <span key={hex} className="h-2 w-5 rounded-[2px]" style={{ backgroundColor: hex }} />
                      ))}
                    </div>
                    <span className="font-medium eco-num" style={{ color: 'var(--eco-ink-soft)' }}>
                      {payload?.max !== null && payload?.max !== undefined
                        ? formatEcoValue(payload.max, payload.indicator?.unit, true, headingTitle)
                        : 'High'}
                    </span>
                    {useLogScale && <span>· log scale</span>}
                  </div>
                ) : (
                  <span>Bubble area proportional to value · Blue positive / Red negative</span>
                )}

                {hotspots.length > 0 && (
                  <span>· Tap pulsing pins for standout outliers</span>
                )}
              </motion.div>
            ) : (
              <motion.span
                key="legend-battle-hint"
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.2, ease: ECO_EASE }}
                className="inline-flex items-center gap-2 font-medium"
                style={{ color: 'var(--eco-ink-soft)' }}
              >
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: BATTLE_COLOR_A }} />
                  <span>Economy A</span>
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full shrink-0" style={{ backgroundColor: BATTLE_COLOR_B }} />
                  <span>Economy B</span>
                </span>
              </motion.span>
            )}
          </AnimatePresence>
        </div>

        <div className="shrink-0" style={{ color: 'var(--eco-muted)' }}>
          {payload?.indicator?.providerName ?? 'World Bank'} · {payload?.indicator?.licenseLabel ?? 'CC BY 4.0'}
        </div>
      </div>
    </div>
  );
}

function PreviewCardBody({
  selectedCountry,
  rank,
  totalRanked,
  unit,
  headingTitle,
  shortMetric,
  referenceYear,
  onClose,
  onCompare,
  onShowPeers,
  onShare,
}: {
  selectedCountry: { isoNumeric: string; name: string; datum?: EconomiaWorldMapDatum };
  rank: number | null;
  totalRanked: number;
  unit?: string | null;
  headingTitle: string;
  shortMetric: string;
  referenceYear: number;
  onClose: () => void;
  onCompare: () => void;
  onShowPeers: () => void;
  onShare: () => void;
}) {
  const hasDatum = Boolean(selectedCountry.datum);
  const valText =
    selectedCountry.datum?.value !== null && selectedCountry.datum?.value !== undefined
      ? formatEcoValue(selectedCountry.datum.value, unit, true, headingTitle)
      : 'Not reported';

  return (
    <>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 min-w-0">
            {selectedCountry.datum?.flagEmoji && (
              <span className="text-lg shrink-0">{selectedCountry.datum.flagEmoji}</span>
            )}
            <span className="text-[15px] font-bold truncate" style={{ color: 'var(--eco-ink)' }}>
              {formatCompactCountryName(selectedCountry.name)}
            </span>
          </div>
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs eco-num">
            <span className="text-base font-bold" style={{ color: 'var(--eco-cobalt)' }}>
              {valText}
            </span>
            <span style={{ color: 'var(--eco-muted)' }}>{shortMetric}</span>
            {rank && (
              <span style={{ color: 'var(--eco-ink-soft)' }}>
                · <strong>#{rank}</strong> of {totalRanked}
              </span>
            )}
            {selectedCountry.datum?.period && (
              <EcoYearBadge period={selectedCountry.datum.period} referenceYear={referenceYear} compact />
            )}
          </div>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          {hasDatum && (
            <button
              type="button"
              onClick={onShare}
              aria-label={`Share ${selectedCountry.name} snapshot`}
              className="inline-flex h-9 w-9 items-center justify-center rounded-xl border bg-white hover:bg-[#f1f5f9] cursor-pointer"
              style={{ borderColor: 'var(--eco-border)', color: 'var(--eco-ink-soft)' }}
            >
              <Share2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close country preview"
            className="inline-flex h-9 w-9 items-center justify-center rounded-xl hover:bg-[#f1f5f9] cursor-pointer"
            style={{ color: 'var(--eco-muted)' }}
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {hasDatum && (
        <div className="flex items-center gap-1.5 pt-1">
          <Link
            to={`/economia/countries/${selectedCountry.datum!.slug}`}
            className="flex-1 inline-flex items-center justify-center gap-1 rounded-xl px-3 min-h-[40px] text-xs font-semibold text-white bg-[#2563eb] hover:bg-[#1d4ed8] whitespace-nowrap"
          >
            <span>View Profile</span>
            <ArrowRight className="h-3.5 w-3.5" />
          </Link>
          <button
            type="button"
            onClick={onCompare}
            className="inline-flex items-center justify-center gap-1 rounded-xl px-3 min-h-[40px] text-xs font-semibold border bg-white hover:bg-[#f8fafc] whitespace-nowrap cursor-pointer"
            style={{ borderColor: 'var(--eco-border-strong)', color: 'var(--eco-ink)' }}
          >
            <ArrowLeftRight className="h-3.5 w-3.5" />
            <span>Compare</span>
          </button>
          <button
            type="button"
            onClick={onShowPeers}
            className="inline-flex items-center justify-center gap-1 rounded-xl px-3 min-h-[40px] text-xs font-semibold border bg-white hover:bg-[#f0fdfa] whitespace-nowrap cursor-pointer"
            style={{ borderColor: 'var(--eco-border-strong)', color: '#0f766e' }}
          >
            <Users className="h-3.5 w-3.5" />
            <span>Peers</span>
          </button>
        </div>
      )}
    </>
  );
}
