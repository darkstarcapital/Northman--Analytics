import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertTriangle,
  ArrowDown,
  ArrowRight,
  ArrowUpRight,
  ChevronDown,
  Globe2,
  Network,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import {
  computeConcentrationBadge,
  getCountryRiskDetail,
  type CountryRiskDetail,
  type RelationshipType,
  type SubstitutabilityLevel,
  type SupplyChainNode,
  type ValueChainTier,
} from '../../data/supplyChain';
import { getValueChainForStock } from '../../data/valueChainResolver';
import { useNmReducedMotion } from '../../motion';
import { cn } from '../../utils/cn';

const EASE = [0.22, 1, 0.36, 1] as const;

type DirectoryTab = 'suppliers' | 'customers' | 'all';

const TIER_BADGE_STYLES: Record<ValueChainTier, string> = {
  gold: 'border-nm-green/40 bg-nm-green/10 text-nm-green',
  silver: 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue',
  bronze: 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber',
};

const COUNTRY_BADGE_STYLES: Record<string, string> = {
  IN: 'border-nm-green/35 bg-nm-green/10 text-nm-green',
  US: 'border-nm-blue/35 bg-nm-blue/10 text-nm-blue',
  CN: 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber',
  TW: 'border-nm-red/35 bg-nm-red/10 text-nm-red',
  KR: 'border-indigo-400/35 bg-indigo-400/10 text-indigo-300',
  NL: 'border-orange-400/35 bg-orange-400/10 text-orange-300',
  CA: 'border-rose-400/35 bg-rose-400/10 text-rose-300',
  AU: 'border-emerald-400/35 bg-emerald-400/10 text-emerald-300',
  BR: 'border-lime-400/35 bg-lime-400/10 text-lime-300',
  ZA: 'border-teal-400/35 bg-teal-400/10 text-teal-300',
  EU: 'border-sky-400/35 bg-sky-400/10 text-sky-300',
  GB: 'border-indigo-400/35 bg-indigo-400/10 text-indigo-300',
  UK: 'border-indigo-400/35 bg-indigo-400/10 text-indigo-300',
  FR: 'border-cyan-400/35 bg-cyan-400/10 text-cyan-300',
  DE: 'border-yellow-400/35 bg-yellow-400/10 text-yellow-300',
  RU: 'border-rose-400/35 bg-rose-400/10 text-rose-300',
  JP: 'border-purple-400/35 bg-purple-400/10 text-purple-300',
  GL: 'border-nm-border bg-nm-bg-elevated text-slate-300',
};

function CountryFlagIcon({
  code,
  className,
}: {
  code: string;
  className?: string;
}) {
  const iso = code.toUpperCase();
  const baseCls = cn('inline-block shrink-0 rounded-[2px] ring-1 ring-white/15', className);
  switch (iso) {
    case 'IN':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="5" y="0" fill="#FF9933" />
          <rect width="21" height="5" y="5" fill="#FFFFFF" />
          <rect width="21" height="5" y="10" fill="#138808" />
          <circle cx="10.5" cy="7.5" r="1.6" fill="none" stroke="#000080" strokeWidth="0.6" />
          <circle cx="10.5" cy="7.5" r="0.45" fill="#000080" />
        </svg>
      );
    case 'US':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="15" fill="#B22234" />
          <rect width="21" height="2" y="2.1" fill="#FFFFFF" />
          <rect width="21" height="2" y="6.3" fill="#FFFFFF" />
          <rect width="21" height="2" y="10.5" fill="#FFFFFF" />
          <rect width="9.5" height="8" fill="#3C3B6E" />
          <circle cx="2.2" cy="2" r="0.6" fill="#FFFFFF" />
          <circle cx="4.8" cy="2" r="0.6" fill="#FFFFFF" />
          <circle cx="7.4" cy="2" r="0.6" fill="#FFFFFF" />
          <circle cx="3.5" cy="4" r="0.6" fill="#FFFFFF" />
          <circle cx="6.1" cy="4" r="0.6" fill="#FFFFFF" />
          <circle cx="2.2" cy="6" r="0.6" fill="#FFFFFF" />
          <circle cx="4.8" cy="6" r="0.6" fill="#FFFFFF" />
          <circle cx="7.4" cy="6" r="0.6" fill="#FFFFFF" />
        </svg>
      );
    case 'FR':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="7" height="15" x="0" fill="#002395" />
          <rect width="7" height="15" x="7" fill="#FFFFFF" />
          <rect width="7" height="15" x="14" fill="#ED2939" />
        </svg>
      );
    case 'RU':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="5" y="0" fill="#FFFFFF" />
          <rect width="21" height="5" y="5" fill="#0039A6" />
          <rect width="21" height="5" y="10" fill="#D52B1E" />
        </svg>
      );
    case 'GB':
    case 'UK':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="15" fill="#012169" />
          <path d="M0 0 L21 15 M21 0 L0 15" stroke="#FFFFFF" strokeWidth="2.8" />
          <path d="M0 0 L21 15 M21 0 L0 15" stroke="#C8102E" strokeWidth="1.2" />
          <path d="M10.5 0 V15 M0 7.5 H21" stroke="#FFFFFF" strokeWidth="4.4" />
          <path d="M10.5 0 V15 M0 7.5 H21" stroke="#C8102E" strokeWidth="2.5" />
        </svg>
      );
    case 'DE':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="5" y="0" fill="#111111" />
          <rect width="21" height="5" y="5" fill="#DD0000" />
          <rect width="21" height="5" y="10" fill="#FFCE00" />
        </svg>
      );
    case 'CN':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="15" fill="#DE2910" />
          <circle cx="4.5" cy="4.2" r="1.7" fill="#FFDE00" />
          <circle cx="7.8" cy="2.1" r="0.55" fill="#FFDE00" />
          <circle cx="9.1" cy="3.6" r="0.55" fill="#FFDE00" />
          <circle cx="9.1" cy="5.5" r="0.55" fill="#FFDE00" />
          <circle cx="7.8" cy="6.8" r="0.55" fill="#FFDE00" />
        </svg>
      );
    case 'TW':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="15" fill="#FE0000" />
          <rect width="10.5" height="7.5" fill="#000095" />
          <circle cx="5.25" cy="3.75" r="2" fill="#FFFFFF" />
        </svg>
      );
    case 'JP':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="15" fill="#FFFFFF" />
          <circle cx="10.5" cy="7.5" r="4.2" fill="#BC002D" />
        </svg>
      );
    case 'KR':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="15" fill="#FFFFFF" />
          <circle cx="10.5" cy="7.5" r="3.4" fill="#CD2E3A" />
          <path d="M7.1 7.5 A3.4 3.4 0 0 0 13.9 7.5 A1.7 1.7 0 0 1 10.5 7.5 A1.7 1.7 0 0 0 7.1 7.5 Z" fill="#0047A0" />
        </svg>
      );
    case 'NL':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="5" y="0" fill="#AE1C28" />
          <rect width="21" height="5" y="5" fill="#FFFFFF" />
          <rect width="21" height="5" y="10" fill="#21468B" />
        </svg>
      );
    case 'CA':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="5" height="15" x="0" fill="#D52B1E" />
          <rect width="11" height="15" x="5" fill="#FFFFFF" />
          <rect width="5" height="15" x="16" fill="#D52B1E" />
          <path d="M10.5 4 L11.6 6.8 L14 6.5 L12 8.4 L12.5 10.6 L10.5 9.6 L8.5 10.6 L9 8.4 L7 6.5 L9.4 6.8 Z" fill="#D52B1E" />
        </svg>
      );
    case 'AU':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="15" fill="#00008B" />
          <rect width="9" height="7" fill="#012169" />
          <path d="M0 0 L9 7 M9 0 L0 7" stroke="#FFFFFF" strokeWidth="1.2" />
          <path d="M4.5 0 V7 M0 3.5 H9" stroke="#C8102E" strokeWidth="1.3" />
          <circle cx="15.5" cy="5.2" r="0.9" fill="#FFFFFF" />
          <circle cx="17.8" cy="8" r="0.8" fill="#FFFFFF" />
          <circle cx="15" cy="11.2" r="0.95" fill="#FFFFFF" />
        </svg>
      );
    case 'BR':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="15" fill="#009B3A" />
          <polygon points="10.5,2 19,7.5 10.5,13 2,7.5" fill="#FEDF00" />
          <circle cx="10.5" cy="7.5" r="2.7" fill="#002776" />
        </svg>
      );
    case 'ZA':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="7.5" y="0" fill="#E03C31" />
          <rect width="21" height="7.5" y="7.5" fill="#001489" />
          <path d="M0 0 L9 7.5 L0 15" fill="#000000" stroke="#FFB81C" strokeWidth="1" />
          <path d="M0 1 L8 7.5 L0 14 M8 7.5 H21" fill="none" stroke="#007749" strokeWidth="2.8" />
        </svg>
      );
    case 'EU':
      return (
        <svg viewBox="0 0 21 15" width="14" height="10" className={baseCls} aria-hidden="true">
          <rect width="21" height="15" fill="#003399" />
          <circle cx="10.5" cy="3.2" r="0.65" fill="#FFCC00" />
          <circle cx="13.5" cy="4.4" r="0.65" fill="#FFCC00" />
          <circle cx="14.7" cy="7.5" r="0.65" fill="#FFCC00" />
          <circle cx="13.5" cy="10.6" r="0.65" fill="#FFCC00" />
          <circle cx="10.5" cy="11.8" r="0.65" fill="#FFCC00" />
          <circle cx="7.5" cy="10.6" r="0.65" fill="#FFCC00" />
          <circle cx="6.3" cy="7.5" r="0.65" fill="#FFCC00" />
          <circle cx="7.5" cy="4.4" r="0.65" fill="#FFCC00" />
        </svg>
      );
    default:
      return <Globe2 className={cn('h-3 w-3 shrink-0 text-slate-300', className)} aria-hidden="true" />;
  }
}

const SEVERITY_STYLES: Record<'High' | 'Moderate' | 'Low', { pill: string; dot: string }> = {
  High: {
    pill: 'border-nm-red/40 bg-nm-red/10 text-nm-red',
    dot: 'bg-nm-red',
  },
  Moderate: {
    pill: 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber',
    dot: 'bg-nm-amber',
  },
  Low: {
    pill: 'border-nm-green/40 bg-nm-green/10 text-nm-green',
    dot: 'bg-nm-green',
  },
};

const SUBSTITUTABILITY_STYLES: Record<SubstitutabilityLevel, string> = {
  'Single-Source': 'border-nm-red/35 bg-nm-red/10 text-rose-300',
  'Dual-Source': 'border-nm-blue/35 bg-nm-blue/10 text-sky-300',
  'Diversified / Commodity': 'border-nm-green/35 bg-nm-green/10 text-nm-green',
};

const RELATIONSHIP_STYLES: Record<RelationshipType, string> = {
  'Sole-Source': 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber',
  'OEM Partner': 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber',
  'Foundry Partner': 'border-nm-red/35 bg-nm-red/10 text-rose-300',
  'Assembly Partner': 'border-sky-400/35 bg-sky-400/10 text-sky-300',
  'Memory Partner': 'border-indigo-400/35 bg-indigo-400/10 text-indigo-300',
  'Cloud Partner': 'border-nm-blue/35 bg-nm-blue/10 text-nm-blue',
  'Strategic Supplier': 'border-nm-blue/30 bg-nm-blue/10 text-nm-blue',
  'Joint Venture': 'border-purple-400/35 bg-purple-400/10 text-purple-300',
  'Strategic Partner': 'border-nm-blue/30 bg-nm-blue/10 text-nm-blue',
  Contract: 'border-slate-600/60 bg-slate-800/70 text-slate-300',
  Segment: 'border-nm-green/30 bg-nm-green/10 text-nm-green',
  'Export Market': 'border-cyan-400/30 bg-cyan-400/10 text-cyan-300',
  'Customer Channel': 'border-nm-green/30 bg-nm-green/10 text-nm-green',
  'Input Category': 'border-slate-600/60 bg-slate-800/70 text-slate-300',
  'Revenue Channel': 'border-nm-green/30 bg-nm-green/10 text-nm-green',
  Ecosystem: 'border-indigo-400/30 bg-indigo-400/10 text-indigo-300',
};

function displayRelationshipLabel(node: SupplyChainNode): string | null {
  // Never display redundant 'Sole-Source' + 'Single-Source' badges side-by-side
  if (node.relationshipType === 'Sole-Source' && node.substitutability === 'Single-Source') {
    return node.category || 'Critical Partner';
  }
  return node.relationshipType;
}

function nodeHref(node: SupplyChainNode): string | null {
  if (!node.ticker) return null;
  return node.isGlobal
    ? `/global/stocks/${encodeURIComponent(node.ticker)}`
    : `/stocks/${encodeURIComponent(node.ticker)}`;
}

export function SupplyChainExplorer({
  symbol,
  companyName,
  sector,
  industry,
  macroSector,
  basicIndustry,
  country,
  description,
  fallbackPriceLabel,
}: {
  symbol: string;
  companyName: string;
  sector?: string | null;
  industry?: string | null;
  macroSector?: string | null;
  basicIndustry?: string | null;
  country?: string | null;
  description?: string | null;
  fallbackPriceLabel?: string | null;
}) {
  const reducedMotion = useNmReducedMotion();
  const resolved = useMemo(
    () =>
      getValueChainForStock({
        symbol,
        companyName,
        sector,
        industry,
        macroSector,
        basicIndustry,
        country,
        description,
      }),
    [symbol, companyName, sector, industry, macroSector, basicIndustry, country, description]
  );
  const profile = resolved.profile;

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [expandedNodeId, setExpandedNodeId] = useState<string | null>(null);
  const [directoryTab, setDirectoryTab] = useState<DirectoryTab>('all');
  const [showShock, setShowShock] = useState(false);
  const [shockPct, setShockPct] = useState<number>(-15);
  // Strictly closed by default — user clicks any country chip to inspect details
  const [openCountryCode, setOpenCountryCode] = useState<string | null>(null);
  const [showDetails, setShowDetails] = useState(false);

  const directoryRef = useRef<HTMLDivElement | null>(null);
  const cardRefs = useRef<Record<string, HTMLDivElement | null>>({});

  // Reset interactive state when switching stocks
  useEffect(() => {
    setSelectedId(null);
    setHoveredId(null);
    setExpandedNodeId(null);
    setDirectoryTab('all');
    setShowShock(false);
    setOpenCountryCode(null);
    setShowDetails(false);
  }, [profile?.symbol]);

  // Close Country Risk drawer/sheet on Escape key
  useEffect(() => {
    if (!openCountryCode) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpenCountryCode(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [openCountryCode]);

  const allNodes = profile?.nodes ?? [];

  const suppliers = useMemo(
    () => allNodes.filter((n) => n.role === 'supplier'),
    [allNodes]
  );
  const customers = useMemo(
    () => allNodes.filter((n) => n.role === 'customer'),
    [allNodes]
  );

  // Keep the top Sankey flow graph uncluttered (<= 6 primary nodes per side)
  const graphSuppliers = useMemo(
    () => suppliers.filter((n) => n.primaryGraph !== false).slice(0, 6),
    [suppliers]
  );
  const graphCustomers = useMemo(
    () => customers.filter((n) => n.primaryGraph !== false).slice(0, 6),
    [customers]
  );

  const totalGraphNodes = graphSuppliers.length + graphCustomers.length;
  const hasHiddenGraphPartners = allNodes.length > totalGraphNodes;

  // Compact country chips combining linked partner counts + curated severity
  const countryChips = useMemo(() => {
    if (!profile) return [];
    const counts = new Map<string, number>();
    for (const n of profile.nodes) {
      counts.set(n.countryCode, (counts.get(n.countryCode) ?? 0) + 1);
    }

    const seen = new Set<string>();
    const list: Array<{
      code: string;
      name: string;
      count: number;
      severity: 'High' | 'Moderate' | 'Low' | null;
      hasDetail: boolean;
    }> = [];

    for (const risk of profile.countryRisks) {
      seen.add(risk.countryCode);
      list.push({
        code: risk.countryCode,
        name: risk.countryName,
        count: counts.get(risk.countryCode) ?? 0,
        severity: risk.severity,
        hasDetail: true,
      });
    }

    // Sort by severity (High → Moderate → Low) then linked partner count desc
    const sevRank = { High: 0, Moderate: 1, Low: 2 };
    list.sort((a, b) => {
      const ra = a.severity ? sevRank[a.severity] : 3;
      const rb = b.severity ? sevRank[b.severity] : 3;
      if (ra !== rb) return ra - rb;
      return b.count - a.count;
    });

    return list;
  }, [profile]);

  const activeCountryDetail: CountryRiskDetail | null = useMemo(() => {
    if (!profile || !openCountryCode) return null;
    return getCountryRiskDetail(profile, openCountryCode);
  }, [profile, openCountryCode]);

  const linkedPartnersForCountry = useMemo(() => {
    if (!profile || !activeCountryDetail) return [];
    return profile.nodes.filter((n) => n.countryCode === activeCountryDetail.countryCode);
  }, [profile, activeCountryDetail]);

  const filteredDirectoryNodes = useMemo(() => {
    if (directoryTab === 'suppliers') return suppliers;
    if (directoryTab === 'customers') return customers;
    return [...suppliers, ...customers];
  }, [directoryTab, suppliers, customers]);

  const concentration = useMemo(
    () => computeConcentrationBadge(profile),
    [profile]
  );

  const activeId = hoveredId ?? selectedId;
  const activeNode =
    profile.nodes.find((n) => n.id === activeId) ?? concentration.topNode ?? profile.nodes[0];

  const scrollToPartnerCard = (node: SupplyChainNode) => {
    setSelectedId(node.id);
    setExpandedNodeId(node.id);
    if (directoryTab !== 'all' && directoryTab !== `${node.role}s`) {
      setDirectoryTab('all');
    }
    window.setTimeout(() => {
      const el = cardRefs.current[node.id];
      if (el) {
        el.scrollIntoView({
          behavior: reducedMotion ? 'auto' : 'smooth',
          block: 'center',
        });
      }
    }, 60);
  };

  const scrollToDirectory = () => {
    directoryRef.current?.scrollIntoView({
      behavior: reducedMotion ? 'auto' : 'smooth',
      block: 'start',
    });
  };

  // Dynamic shock calculation (honest: exact % impact when disclosed, qualitative warning otherwise)
  const impactSummary = (() => {
    if (!showShock || !activeNode) return null;
    if (activeNode.role === 'customer' && typeof activeNode.exposurePct === 'number') {
      const revDelta = (activeNode.exposurePct * shockPct) / 100;
      const dir = revDelta >= 0 ? 'uplift' : 'at risk';
      return {
        label: `Est. revenue ${dir}: ~${revDelta >= 0 ? '+' : ''}${revDelta.toFixed(1)}%`,
        sub: `If ${activeNode.name} shifts ${shockPct >= 0 ? '+' : ''}${shockPct}% (${activeNode.exposurePct}% disclosed share).`,
        tone: revDelta >= 0 ? 'positive' : 'caution',
      };
    }
    return {
      label:
        shockPct < 0
          ? `Supply/cost disruption alert (${shockPct}%)`
          : `Demand / capacity tailwind (+${shockPct}%)`,
      sub: `${activeNode.name} has no exact % spend disclosed in public filings — monitor lead times, margins, and FX/tariff exposure.`,
      tone: shockPct < 0 ? 'caution' : 'positive',
    };
  })();

  // SVG ribbon geometry for desktop lg+ 3-column flow
  const SVG_W = 920;
  const maxRows = Math.max(graphSuppliers.length, graphCustomers.length, 2);
  const ROW_H = 72;
  const SVG_H = Math.max(300, maxRows * ROW_H + 36);
  const centerX = SVG_W / 2;
  const centerY = SVG_H / 2;
  const colLeftX = 258;
  const colRightX = SVG_W - 258;

  const yPos = (idx: number, total: number) => {
    const span = Math.max(0, total - 1) * ROW_H;
    const top = (SVG_H - span) / 2;
    return top + idx * ROW_H;
  };

  const strokeWidthFor = (node: SupplyChainNode, isActive: boolean) => {
    const base =
      typeof node.exposurePct !== 'number'
        ? 2.5
        : Math.max(2.5, Math.min(18, 2 + (node.exposurePct / 100) * 20));
    return isActive ? base + 1.5 : base;
  };

  const tabs: Array<{ id: DirectoryTab; label: string; count: number }> = [
    { id: 'suppliers', label: 'Suppliers', count: suppliers.length },
    { id: 'customers', label: 'Customers', count: customers.length },
    { id: 'all', label: 'All', count: allNodes.length },
  ];

  const drawerTransition = reducedMotion
    ? { duration: 0 }
    : { duration: 0.28, ease: EASE };

  return (
    <section
      aria-label="Supply Chain and Value Chain Explorer"
      className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 sm:p-4 md:p-5 space-y-4 overflow-x-clip"
    >
      {/* Top Headline & Primary Controls */}
      <div className="flex flex-wrap items-start justify-between gap-2.5 lg:items-center border-b border-nm-border-subtle pb-3">
        <div className="space-y-1 min-w-0 flex-1 basis-[260px]">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-sm md:text-base font-semibold text-nm-text-primary flex items-center gap-2">
              <Network className="h-4 w-4 text-nm-green shrink-0" />
              <span>Value Chain Explorer</span>
            </h2>
            <span
              title={resolved.tierDescription}
              className={cn(
                'inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[10px] font-medium tabular-nums whitespace-nowrap',
                TIER_BADGE_STYLES[resolved.tier]
              )}
            >
              <span
                className={cn(
                  'h-1.5 w-1.5 rounded-full shrink-0',
                  resolved.tier === 'gold'
                    ? 'bg-nm-green'
                    : resolved.tier === 'silver'
                      ? 'bg-nm-blue'
                      : 'bg-nm-amber'
                )}
              />
              <span>{resolved.tierShortLabel}</span>
            </span>
          </div>
          <p className="text-xs text-slate-400">
            {resolved.tier === 'bronze'
              ? `Modeled ${profile.sectorLabel} inputs and revenue channels for ${profile.companyName} (${profile.country}). Generic industry categories are shown rather than named vendor contracts.`
              : resolved.tier === 'silver'
                ? `Filing-extracted dependencies for ${profile.companyName}. Every edge includes a verbatim source quote.`
                : `Verified upstream partners and revenue channels for ${profile.companyName}. Click any node to inspect details below.`}
          </p>
        </div>

        {/* Concentration & What-If Controls */}
        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <span
            className={cn(
              'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap tabular-nums max-w-full',
              concentration.tone === 'caution'
                ? 'border-nm-amber/40 bg-nm-amber/10 text-nm-amber'
                : concentration.tone === 'positive'
                  ? 'border-nm-green/40 bg-nm-green/10 text-nm-green'
                  : 'border-nm-blue/40 bg-nm-blue/10 text-nm-blue'
            )}
          >
            <ShieldAlert className="h-3 w-3 shrink-0" />
            <span className="truncate">
              {concentration.level} · {concentration.headline}
            </span>
          </span>

          <button
            type="button"
            onClick={() => {
              setShowShock((prev) => !prev);
              if (!selectedId && concentration.topNode) {
                setSelectedId(concentration.topNode.id);
              }
            }}
            className={cn(
              'inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-[11px] font-medium whitespace-nowrap shrink-0 cursor-pointer transition-colors active:scale-[0.98]',
              showShock
                ? 'border-nm-green/45 bg-nm-green/15 text-nm-green'
                : 'border-nm-border bg-nm-bg-secondary text-slate-300 hover:text-nm-text-primary'
            )}
          >
            <SlidersHorizontal className="h-3 w-3 shrink-0" />
            <span>What if?</span>
          </button>
        </div>
      </div>

      {/* Compact On-Demand Country Risk Chips (Detail Drawer/Sheet strictly CLOSED by default) */}
      {countryChips.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pb-0.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0">
            <Globe2 className="h-3.5 w-3.5 text-nm-blue shrink-0" />
            <span>Country Risk:</span>
          </span>
          {countryChips.map((chip) => {
            const isOpen = openCountryCode === chip.code;
            const sevStyle = chip.severity ? SEVERITY_STYLES[chip.severity] : null;
            return (
              <button
                key={chip.code}
                type="button"
                onClick={() =>
                  setOpenCountryCode((prev) => (prev === chip.code ? null : chip.code))
                }
                aria-expanded={isOpen}
                aria-haspopup="dialog"
                className={cn(
                  'inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-mono tabular-nums whitespace-nowrap shrink-0 cursor-pointer transition-all active:scale-[0.97]',
                  isOpen
                    ? 'border-nm-blue/60 bg-nm-blue/15 text-nm-text-primary shadow-[0_0_12px_rgba(59,130,246,0.18)]'
                    : 'border-nm-border-subtle bg-nm-bg-secondary text-slate-300 hover:border-nm-border hover:text-nm-text-primary'
                )}
              >
                <CountryFlagIcon code={chip.code} />
                <span>{chip.code}</span>
                {chip.count > 0 && (
                  <span className="text-slate-400">({chip.count})</span>
                )}
                {sevStyle && (
                  <span
                    className={cn('h-1.5 w-1.5 rounded-full shrink-0', sevStyle.dot)}
                    title={`${chip.severity} risk`}
                  />
                )}
              </button>
            );
          })}
        </div>
      )}

      {/* Expandable Shock Slider Bar */}
      <AnimatePresence initial={false}>
        {showShock && (
          <motion.div
            key="shock-panel"
            initial={reducedMotion ? false : { opacity: 0, y: -6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={reducedMotion ? undefined : { opacity: 0, y: -6 }}
            transition={{ duration: 0.22, ease: EASE }}
            className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3.5 space-y-2.5"
          >
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <div className="text-xs text-nm-text-primary">
                Shock <span className="font-semibold text-nm-green">{activeNode?.name ?? 'node'}</span>
              </div>
              <div className="font-mono text-xs font-semibold tabular-nums text-nm-text-primary">
                {shockPct >= 0 ? '+' : ''}
                {shockPct}%
              </div>
            </div>
            <input
              type="range"
              min={-25}
              max={20}
              step={5}
              value={shockPct}
              onChange={(e) => setShockPct(Number(e.target.value))}
              aria-label="Supply chain shock percentage"
              className="w-full h-1.5 rounded-lg appearance-none cursor-pointer bg-nm-bg-elevated accent-[#00D084]"
            />
            {impactSummary && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span
                  className={cn(
                    'font-semibold font-mono tabular-nums',
                    impactSummary.tone === 'positive' ? 'text-nm-green' : 'text-nm-amber'
                  )}
                >
                  {impactSummary.label}
                </span>
                <span className="text-[11px] text-slate-400">{impactSummary.sub}</span>
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ================= DESKTOP 3-COLUMN HORIZONTAL FLOW (lg+) ================= */}
      <div className="hidden lg:block relative rounded-md border border-nm-border-subtle bg-[#0A0A0A] p-3 xl:p-4 overflow-hidden">
        <div className="mb-2 grid grid-cols-3 gap-2 text-[10px] xl:text-[10.5px] uppercase tracking-[0.05em] text-slate-400">
          <span className="min-w-0 truncate">Upstream · Suppliers ({graphSuppliers.length})</span>
          <span className="min-w-0 text-center truncate">Target Company</span>
          <span className="min-w-0 text-right truncate">Downstream · Key Channels ({graphCustomers.length})</span>
        </div>

        <div className="relative" style={{ height: `${SVG_H}px` }}>
          {/* SVG Curved Ribbons Layer */}
          <svg
            viewBox={`0 0 ${SVG_W} ${SVG_H}`}
            className="absolute inset-0 h-full w-full pointer-events-none"
            preserveAspectRatio="none"
            aria-hidden="true"
          >
            {graphSuppliers.map((node, i) => {
              const sy = yPos(i, graphSuppliers.length);
              const isActive = activeId === node.id;
              const isDim = activeId !== null && activeId !== node.id;
              const d = `M ${colLeftX} ${sy} C ${colLeftX + 100} ${sy}, ${centerX - 110} ${centerY}, ${centerX - 78} ${centerY}`;
              return (
                <motion.path
                  key={`edge-${node.id}`}
                  d={d}
                  fill="none"
                  stroke={isActive ? '#3B82F6' : '#334155'}
                  strokeOpacity={isActive ? 0.95 : isDim ? 0.16 : 0.52}
                  strokeWidth={strokeWidthFor(node, isActive)}
                  strokeLinecap="round"
                  style={
                    isActive
                      ? { filter: 'drop-shadow(0 0 6px rgba(59,130,246,0.55))' }
                      : undefined
                  }
                  initial={reducedMotion ? false : { pathLength: 0, opacity: 0.2 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.55, delay: i * 0.04, ease: EASE }}
                />
              );
            })}

            {graphCustomers.map((node, i) => {
              const cy = yPos(i, graphCustomers.length);
              const isActive = activeId === node.id;
              const isDim = activeId !== null && activeId !== node.id;
              const d = `M ${centerX + 78} ${centerY} C ${centerX + 110} ${centerY}, ${colRightX - 100} ${cy}, ${colRightX} ${cy}`;
              return (
                <motion.path
                  key={`edge-${node.id}`}
                  d={d}
                  fill="none"
                  stroke={isActive ? '#00D084' : '#334155'}
                  strokeOpacity={isActive ? 0.95 : isDim ? 0.16 : 0.52}
                  strokeWidth={strokeWidthFor(node, isActive)}
                  strokeLinecap="round"
                  style={
                    isActive
                      ? { filter: 'drop-shadow(0 0 6px rgba(0,208,132,0.5))' }
                      : undefined
                  }
                  initial={reducedMotion ? false : { pathLength: 0, opacity: 0.2 }}
                  animate={{ pathLength: 1, opacity: 1 }}
                  transition={{ duration: 0.55, delay: i * 0.04, ease: EASE }}
                />
              );
            })}
          </svg>

          {/* Left Column: Primary Suppliers */}
          {graphSuppliers.map((node, i) => {
            const href = nodeHref(node);
            const isSelected = activeId === node.id;
            const y = yPos(i, graphSuppliers.length);
            return (
              <div
                key={node.id}
                role="button"
                tabIndex={0}
                style={{ top: `${y}px`, transform: 'translateY(-50%)' }}
                onMouseEnter={() => setHoveredId(node.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(node.id)}
                onBlur={() => setHoveredId(null)}
                onClick={() => scrollToPartnerCard(node)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    scrollToPartnerCard(node);
                  }
                }}
                className={cn(
                  'absolute left-0 w-[28%] rounded-md border px-2.5 xl:px-3 py-2 cursor-pointer transition-all focus:outline-none focus-visible:ring-1 focus-visible:ring-nm-blue',
                  isSelected
                    ? 'border-nm-blue/65 bg-nm-bg-elevated shadow-[0_0_18px_rgba(59,130,246,0.16)]'
                    : 'border-nm-border-subtle bg-nm-bg-card hover:border-nm-border'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-nm-text-primary">{node.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-400">
                      <span className="font-mono tabular-nums truncate">{node.exposureLabel}</span>
                      <span
                        className={cn(
                          'rounded border px-1 py-0 font-mono text-[9px] shrink-0',
                          COUNTRY_BADGE_STYLES[node.countryCode] ?? COUNTRY_BADGE_STYLES.GL
                        )}
                      >
                        {node.countryCode}
                      </span>
                    </div>
                  </div>
                  {href && (
                    <Link
                      to={href}
                      onClick={(e) => e.stopPropagation()}
                      title={`Open ${node.ticker}`}
                      className="inline-flex items-center gap-0.5 rounded border border-nm-border bg-nm-bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-nm-blue hover:border-nm-blue shrink-0"
                    >
                      <span>{node.ticker}</span>
                      <ArrowUpRight className="h-2.5 w-2.5" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}

          {/* Center Hero Node */}
          <div
            style={{ top: `${centerY}px`, left: '50%', transform: 'translate(-50%, -50%)' }}
            className="absolute w-[144px] xl:w-[156px] rounded-lg border border-nm-green/45 bg-nm-bg-elevated px-3 xl:px-3.5 py-3.5 xl:py-4 text-center shadow-[0_0_24px_rgba(0,208,132,0.10)]"
          >
            <div className="font-mono text-xs font-semibold text-nm-green">{profile.symbol}</div>
            <div className="mt-0.5 text-xs font-semibold leading-snug text-nm-text-primary line-clamp-2">
              {profile.companyName}
            </div>
            {fallbackPriceLabel && (
              <div className="mt-1 font-mono text-[11px] tabular-nums text-slate-300">
                {fallbackPriceLabel}
              </div>
            )}
            <div className="mt-1 text-[10px] text-slate-400">{profile.country}</div>
          </div>

          {/* Right Column: Primary Customers / Segments */}
          {graphCustomers.map((node, i) => {
            const href = nodeHref(node);
            const isSelected = activeId === node.id;
            const y = yPos(i, graphCustomers.length);
            return (
              <div
                key={node.id}
                role="button"
                tabIndex={0}
                style={{ top: `${y}px`, transform: 'translateY(-50%)' }}
                onMouseEnter={() => setHoveredId(node.id)}
                onMouseLeave={() => setHoveredId(null)}
                onFocus={() => setHoveredId(node.id)}
                onBlur={() => setHoveredId(null)}
                onClick={() => scrollToPartnerCard(node)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    scrollToPartnerCard(node);
                  }
                }}
                className={cn(
                  'absolute right-0 w-[28%] rounded-md border px-2.5 xl:px-3 py-2 cursor-pointer transition-all focus:outline-none focus-visible:ring-1 focus-visible:ring-nm-green',
                  isSelected
                    ? 'border-nm-green/65 bg-nm-bg-elevated shadow-[0_0_18px_rgba(0,208,132,0.16)]'
                    : 'border-nm-border-subtle bg-nm-bg-card hover:border-nm-border'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-nm-text-primary">{node.name}</div>
                    <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-slate-400">
                      <span className="font-mono tabular-nums text-nm-green truncate">
                        {node.exposureLabel}
                      </span>
                      <span
                        className={cn(
                          'rounded border px-1 py-0 font-mono text-[9px] shrink-0',
                          COUNTRY_BADGE_STYLES[node.countryCode] ?? COUNTRY_BADGE_STYLES.GL
                        )}
                      >
                        {node.countryCode}
                      </span>
                    </div>
                  </div>
                  {href && (
                    <Link
                      to={href}
                      onClick={(e) => e.stopPropagation()}
                      className="inline-flex items-center gap-0.5 rounded border border-nm-border bg-nm-bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-nm-blue hover:border-nm-blue shrink-0"
                    >
                      <span>{node.ticker}</span>
                      <ArrowUpRight className="h-2.5 w-2.5" />
                    </Link>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ================= MOBILE VERTICAL FLOW (< lg, 360px safe) ================= */}
      <div className="lg:hidden space-y-3">
        <div className="space-y-1.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
            Core Suppliers ({graphSuppliers.length})
          </div>
          {graphSuppliers.map((node) => {
            const href = nodeHref(node);
            const active = activeId === node.id;
            return (
              <button
                key={`mob-${node.id}`}
                type="button"
                onClick={() => scrollToPartnerCard(node)}
                className={cn(
                  'w-full rounded-md border p-3 text-left transition-all active:scale-[0.98]',
                  active
                    ? 'border-nm-blue/60 bg-nm-bg-elevated'
                    : 'border-nm-border-subtle bg-nm-bg-secondary'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-nm-text-primary break-words">{node.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px] text-slate-400">
                      <span className="font-mono tabular-nums">{node.exposureLabel}</span>
                      <span
                        className={cn(
                          'rounded border px-1.5 py-0 font-mono text-[9.5px]',
                          COUNTRY_BADGE_STYLES[node.countryCode] ?? COUNTRY_BADGE_STYLES.GL
                        )}
                      >
                        {node.countryCode}
                      </span>
                    </div>
                  </div>
                  {href && (
                    <Link
                      to={href}
                      onClick={(e) => e.stopPropagation()}
                      className="rounded border border-nm-border bg-nm-bg-card px-1.5 py-0.5 font-mono text-[10px] text-nm-blue shrink-0"
                    >
                      {node.ticker} ↗
                    </Link>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        <div className="flex items-center justify-center text-slate-500">
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </div>

        <div className="rounded-md border border-nm-green/45 bg-nm-bg-elevated px-4 py-3 text-center">
          <div className="font-mono text-xs font-semibold text-nm-green">{profile.symbol}</div>
          <div className="text-sm font-semibold text-nm-text-primary">{profile.companyName}</div>
        </div>

        <div className="flex items-center justify-center text-slate-500">
          <ArrowDown className="h-4 w-4" aria-hidden="true" />
        </div>

        <div className="space-y-1.5">
          <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
            Key Channels &amp; Customers ({graphCustomers.length})
          </div>
          {graphCustomers.map((node) => {
            const href = nodeHref(node);
            const active = activeId === node.id;
            const barWidth =
              typeof node.exposurePct === 'number' ? Math.max(4, Math.min(100, node.exposurePct)) : 0;
            return (
              <button
                key={`mob-${node.id}`}
                type="button"
                onClick={() => scrollToPartnerCard(node)}
                className={cn(
                  'w-full rounded-md border p-3 text-left space-y-2 transition-all active:scale-[0.98]',
                  active
                    ? 'border-nm-green/60 bg-nm-bg-elevated'
                    : 'border-nm-border-subtle bg-nm-bg-secondary'
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="text-xs font-medium text-nm-text-primary break-words">{node.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-1.5 text-[10.5px]">
                      <span className="font-mono tabular-nums text-nm-green">{node.exposureLabel}</span>
                      <span
                        className={cn(
                          'rounded border px-1.5 py-0 font-mono text-[9.5px]',
                          COUNTRY_BADGE_STYLES[node.countryCode] ?? COUNTRY_BADGE_STYLES.GL
                        )}
                      >
                        {node.countryCode}
                      </span>
                    </div>
                  </div>
                  {href && (
                    <Link
                      to={href}
                      onClick={(e) => e.stopPropagation()}
                      className="rounded border border-nm-border bg-nm-bg-card px-1.5 py-0.5 font-mono text-[10px] text-nm-blue shrink-0"
                    >
                      {node.ticker} ↗
                    </Link>
                  )}
                </div>
                {barWidth > 0 && (
                  <div className="h-1.5 w-full rounded-full bg-nm-bg-card overflow-hidden">
                    <motion.div
                      initial={reducedMotion ? false : { scaleX: 0 }}
                      animate={{ scaleX: 1 }}
                      transition={{ duration: 0.45, ease: EASE }}
                      style={{ width: `${barWidth}%`, transformOrigin: 'left center' }}
                      className="h-full rounded-full bg-nm-green"
                    />
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Subtle Jump Link to Full Directory */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-400 min-w-0">
        <span className="min-w-0">
          {resolved.tier === 'bronze'
            ? `Showing ${allNodes.length} modeled industry categories · ${profile.sectorLabel} blueprint`
            : hasHiddenGraphPartners
              ? `Showing ${totalGraphNodes} primary nodes on flow graph · Full breakdown includes ${allNodes.length} verified partners`
              : `All ${allNodes.length} verified partners shown on flow graph`}
        </span>
        <button
          type="button"
          onClick={scrollToDirectory}
          className="inline-flex items-center gap-1 font-medium text-nm-blue hover:text-sky-300 cursor-pointer transition-colors whitespace-nowrap shrink-0"
        >
          <span>View all {allNodes.length} partners</span>
          <ArrowDown className="h-3 w-3 shrink-0" />
        </button>
      </div>

      {/* ================= SUPPLIERS & CUSTOMERS BREAKDOWN DIRECTORY ================= */}
      <div
        id="supply-chain-directory"
        ref={directoryRef}
        className="border-t border-nm-border-subtle pt-4 space-y-3 scroll-mt-24"
      >
        <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-semibold text-nm-text-primary">
              Suppliers &amp; Customers Breakdown
            </h3>
            <p className="text-[11px] text-slate-400">
              Tap any row to inspect what is traded, chokepoint risk, impact line, and public filing source.
            </p>
          </div>

          {/* Segmented Toggle with smooth sliding layoutId pill */}
          <div
            role="tablist"
            aria-label="Filter value chain partners"
            className="inline-flex items-center rounded-md border border-nm-border-subtle bg-[#0A0A0A] p-0.5 overflow-x-auto no-scrollbar shrink-0 max-w-full"
          >
            {tabs.map((tab) => {
              const active = directoryTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setDirectoryTab(tab.id)}
                  className={cn(
                    'relative px-2.5 py-1 text-[11px] font-medium whitespace-nowrap rounded cursor-pointer transition-colors tabular-nums shrink-0',
                    active ? 'text-nm-text-primary' : 'text-slate-400 hover:text-slate-200'
                  )}
                >
                  {active && (
                    <motion.span
                      layoutId={`nm-sc-tab-${profile.symbol}`}
                      transition={reducedMotion ? { duration: 0 } : { duration: 0.24, ease: EASE }}
                      className="absolute inset-0 rounded bg-nm-bg-elevated border border-nm-border"
                    />
                  )}
                  <span className="relative z-10">
                    {tab.label} ({tab.count})
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Partner Directory Cards */}
        <div className="grid grid-cols-1 gap-2">
          {filteredDirectoryNodes.map((node) => {
            const isExpanded = expandedNodeId === node.id;
            const isHighlighted = activeId === node.id;
            const href = nodeHref(node);
            const hasCountryRisk = Boolean(getCountryRiskDetail(profile, node.countryCode));
            const isOnGraph =
              graphSuppliers.some((n) => n.id === node.id) ||
              graphCustomers.some((n) => n.id === node.id);

            return (
              <div
                key={`dir-${node.id}`}
                ref={(el) => {
                  cardRefs.current[node.id] = el;
                }}
                onMouseEnter={() => setHoveredId(node.id)}
                onMouseLeave={() => setHoveredId(null)}
                className={cn(
                  'rounded-md border transition-colors bg-[#0A0A0A]',
                  isHighlighted
                    ? node.role === 'supplier'
                      ? 'border-nm-blue/55 bg-nm-bg-secondary/80'
                      : 'border-nm-green/55 bg-nm-bg-secondary/80'
                    : isExpanded
                      ? 'border-nm-border bg-nm-bg-secondary/60'
                      : 'border-nm-border-subtle hover:border-nm-border'
                )}
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(node.id);
                    setExpandedNodeId((prev) => (prev === node.id ? null : node.id));
                  }}
                  aria-expanded={isExpanded}
                  className="w-full p-3 text-left flex flex-col gap-2 cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={cn(
                            'h-1.5 w-1.5 rounded-full shrink-0',
                            node.role === 'supplier' ? 'bg-nm-blue' : 'bg-nm-green'
                          )}
                          title={node.role === 'supplier' ? 'Upstream supplier' : 'Downstream customer'}
                        />
                        <span className="text-xs sm:text-[13px] font-medium text-nm-text-primary break-words">
                          {node.name}
                        </span>
                        {!isOnGraph && (
                          <span className="rounded border border-slate-700 bg-slate-900 px-1.5 py-0 text-[9.5px] font-mono text-slate-400">
                            Extended
                          </span>
                        )}
                      </div>

                      {/* Compact badges row */}
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                        <span
                          className={cn(
                            'inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 font-mono',
                            COUNTRY_BADGE_STYLES[node.countryCode] ?? COUNTRY_BADGE_STYLES.GL
                          )}
                        >
                          <CountryFlagIcon code={node.countryCode} />
                          <span>{node.countryCode}</span>
                        </span>

                        <span
                          className={cn(
                            'rounded border px-1.5 py-0.5 font-medium',
                            RELATIONSHIP_STYLES[node.relationshipType]
                          )}
                        >
                          {displayRelationshipLabel(node)}
                        </span>

                        <span
                          className={cn(
                            'rounded border px-1.5 py-0.5 font-medium',
                            SUBSTITUTABILITY_STYLES[node.substitutability]
                          )}
                        >
                          {node.substitutability}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <div className="text-right">
                        <div
                          className={cn(
                            'font-mono text-[11px] font-medium tabular-nums whitespace-nowrap',
                            node.role === 'customer' && typeof node.exposurePct === 'number'
                              ? 'text-nm-green'
                              : 'text-slate-300'
                          )}
                        >
                          {node.exposureLabel}
                        </div>
                        <div className="font-mono text-[9.5px] text-slate-400">{node.period}</div>
                      </div>
                      <ChevronDown
                        className={cn(
                          'h-4 w-4 text-slate-400 transition-transform duration-200',
                          isExpanded && 'rotate-180 text-nm-text-primary'
                        )}
                      />
                    </div>
                  </div>
                </button>

                <AnimatePresence initial={false}>
                  {isExpanded && (
                    <motion.div
                      key={`body-${node.id}`}
                      initial={reducedMotion ? false : { opacity: 0, height: 0 }}
                      animate={{ opacity: 1, height: 'auto' }}
                      exit={reducedMotion ? undefined : { opacity: 0, height: 0 }}
                      transition={{ duration: 0.22, ease: EASE }}
                      className="overflow-hidden"
                    >
                      <div className="border-t border-nm-border-subtle px-3 pb-3 pt-2.5 space-y-2.5 text-xs">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                          <div className="space-y-0.5">
                            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                              What is traded
                            </div>
                            <p className="text-[11.5px] leading-relaxed text-slate-200">
                              {node.whatIsTraded}
                            </p>
                          </div>

                          <div className="space-y-0.5">
                            <div className="text-[10px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                              Affected product line / impact
                            </div>
                            <p className="text-[11.5px] leading-relaxed text-nm-amber/95">
                              {node.impactLine}
                            </p>
                          </div>
                        </div>

                        <p className="text-[11px] leading-relaxed text-slate-400">{node.note}</p>

                        {node.sourceQuote && (
                          <blockquote className="rounded border border-nm-blue/25 bg-nm-blue/5 px-2.5 py-2 text-[11px] italic leading-relaxed text-slate-300">
                            “{node.sourceQuote}”
                          </blockquote>
                        )}

                        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-nm-border-subtle/70">
                          <div className="font-mono text-[10px] text-slate-400 tabular-nums">
                            Source: <span className="text-slate-300">{node.source}</span> · {node.period}
                            {node.filingUrl && (
                              <>
                                {' · '}
                                <a
                                  href={node.filingUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-nm-blue hover:underline"
                                >
                                  View filing ↗
                                </a>
                              </>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2">
                            {hasCountryRisk && (
                              <button
                                type="button"
                                onClick={() => setOpenCountryCode(node.countryCode)}
                                className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-card px-2 py-0.5 text-[10.5px] text-slate-300 hover:border-nm-blue/50 hover:text-nm-text-primary cursor-pointer transition-colors"
                              >
                                <Globe2 className="h-3 w-3 text-nm-blue" />
                                <span>{node.country} risk</span>
                              </button>
                            )}
                            {href && (
                              <Link
                                to={href}
                                className="inline-flex items-center gap-1 rounded border border-nm-blue/40 bg-nm-blue/10 px-2 py-0.5 font-mono text-[10.5px] text-nm-blue hover:border-nm-blue transition-colors"
                              >
                                <span>Open stock</span>
                                <ArrowRight className="h-3 w-3" />
                              </Link>
                            )}
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  )}
                </AnimatePresence>
              </div>
            );
          })}
        </div>
      </div>

      {/* Collapsible Methodology & Source Disclosure */}
      <div className="border-t border-nm-border-subtle pt-2">
        <button
          type="button"
          onClick={() => setShowDetails((v) => !v)}
          className="inline-flex items-center gap-1 text-[11px] text-slate-400 hover:text-nm-text-primary cursor-pointer"
        >
          <span>Source &amp; methodology details</span>
          <ChevronDown className={cn('h-3.5 w-3.5 transition-transform', showDetails && 'rotate-180')} />
        </button>
        {showDetails && (
          <div className="mt-2 rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 text-[11px] leading-relaxed text-slate-400 space-y-1">
            <p>{profile.summaryNote}</p>
            <p>
              Primary source: <span className="text-nm-text-primary">{profile.primarySource}</span> ({profile.reportingPeriod}). Edges without disclosed `%` values are shown as qualitative partnerships rather than estimated shares.
            </p>
          </div>
        )}
      </div>

      {/* ================= ON-DEMAND COUNTRY RISK DRAWER (Desktop) / BOTTOM SHEET (Mobile) ================= */}
      <AnimatePresence>
        {activeCountryDetail && (
          <div
            className="fixed inset-0 z-50 flex items-end md:items-stretch md:justify-end"
            role="dialog"
            aria-modal="true"
            aria-labelledby="country-risk-title"
          >
            {/* Backdrop */}
            <motion.div
              key="cr-backdrop"
              initial={reducedMotion ? false : { opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={reducedMotion ? undefined : { opacity: 0 }}
              transition={reducedMotion ? { duration: 0 } : { duration: 0.2 }}
              onClick={() => setOpenCountryCode(null)}
              className="fixed inset-0 bg-black/70 backdrop-blur-[2px]"
            />

            {/* Panel: slide-up sheet on mobile (< md), right drawer on desktop (>= md) */}
            <motion.div
              key={`cr-panel-${activeCountryDetail.countryCode}`}
              initial={
                reducedMotion
                  ? false
                  : { opacity: 0, y: 24 }
              }
              animate={{ opacity: 1, y: 0, x: 0 }}
              exit={reducedMotion ? undefined : { opacity: 0, y: 24 }}
              transition={drawerTransition}
              className="relative z-10 w-full max-h-[86vh] md:max-h-none md:h-full md:max-w-md rounded-t-2xl md:rounded-none md:rounded-l-xl border-t md:border-t-0 md:border-l border-nm-border bg-[#0D0F12] shadow-2xl flex flex-col overflow-hidden"
            >
              {/* Mobile grab handle */}
              <div className="md:hidden flex justify-center pt-2.5 pb-1 shrink-0">
                <div className="h-1 w-10 rounded-full bg-slate-700" aria-hidden="true" />
              </div>

              {/* Header */}
              <div className="flex items-start justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-nm-border-subtle shrink-0">
                <div className="min-w-0 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <CountryFlagIcon code={activeCountryDetail.countryCode} className="w-[21px] h-[15px] rounded-[3px]" />
                    <h4
                      id="country-risk-title"
                      className="text-base font-semibold text-nm-text-primary"
                    >
                      {activeCountryDetail.countryName}
                    </h4>
                    <span
                      className={cn(
                        'inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[10.5px] font-semibold',
                        SEVERITY_STYLES[activeCountryDetail.severity].pill
                      )}
                    >
                      <span
                        className={cn(
                          'h-1.5 w-1.5 rounded-full',
                          SEVERITY_STYLES[activeCountryDetail.severity].dot
                        )}
                      />
                      <span>{activeCountryDetail.severity} Risk</span>
                    </span>
                  </div>
                  <p className="text-[11px] font-mono text-slate-400 tabular-nums">
                    {linkedPartnersForCountry.length} linked{' '}
                    {linkedPartnersForCountry.length === 1 ? 'partner' : 'partners'} ·{' '}
                    {activeCountryDetail.period}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setOpenCountryCode(null)}
                  aria-label="Close country risk panel"
                  className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-nm-border-subtle bg-nm-bg-secondary text-slate-300 hover:text-nm-text-primary hover:border-nm-border cursor-pointer shrink-0 transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              {/* Scrollable Body */}
              <div className="flex-1 overflow-y-auto px-4 sm:px-5 py-4 space-y-5 pb-20 md:pb-8">
                {/* Why Exposed */}
                <div className="space-y-2">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                    <AlertTriangle className="h-3.5 w-3.5 text-nm-amber" />
                    <span>Why Exposed</span>
                  </div>
                  <ul className="space-y-1.5">
                    {activeCountryDetail.whyExposed.map((line, idx) => (
                      <li
                        key={idx}
                        className="flex items-start gap-2 text-xs leading-relaxed text-slate-200"
                      >
                        <span className="mt-1.5 h-1.5 w-1.5 rounded-full bg-nm-blue shrink-0" />
                        <span>{line}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* 3 Risk Vector Chips / Breakdown */}
                <div className="space-y-2">
                  <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                    Risk Vectors
                  </div>
                  <div className="space-y-2">
                    {activeCountryDetail.riskVectors.map((vec) => (
                      <div
                        key={vec.label}
                        className="rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-nm-text-primary">
                            {vec.label}
                          </span>
                          <span
                            className={cn(
                              'rounded-full border px-2 py-0.5 text-[10px] font-semibold shrink-0',
                              SEVERITY_STYLES[vec.level].pill
                            )}
                          >
                            {vec.level}
                          </span>
                        </div>
                        <p className="text-[11px] leading-relaxed text-slate-400">{vec.note}</p>
                      </div>
                    ))}
                  </div>
                </div>

                {/* Mitigation */}
                <div className="rounded-md border border-nm-green/25 bg-nm-green/5 p-3 space-y-1">
                  <div className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-[0.06em] text-nm-green">
                    <ShieldCheck className="h-3.5 w-3.5" />
                    <span>Mitigation &amp; Buffering</span>
                  </div>
                  <p className="text-xs leading-relaxed text-slate-200">
                    {activeCountryDetail.mitigation}
                  </p>
                  <div className="pt-1 font-mono text-[10px] text-slate-400">
                    Source: {activeCountryDetail.source} ({activeCountryDetail.period})
                  </div>
                </div>

                {/* Linked Partners */}
                {linkedPartnersForCountry.length > 0 && (
                  <div className="space-y-2">
                    <div className="text-[10.5px] font-semibold uppercase tracking-[0.06em] text-slate-400">
                      Linked Partners ({linkedPartnersForCountry.length})
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {linkedPartnersForCountry.map((partner) => (
                        <button
                          key={`lp-${partner.id}`}
                          type="button"
                          onClick={() => {
                            setOpenCountryCode(null);
                            scrollToPartnerCard(partner);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-full border border-nm-border bg-nm-bg-secondary px-2.5 py-1 text-[11px] text-slate-200 hover:border-nm-blue/50 hover:text-nm-text-primary cursor-pointer transition-colors"
                        >
                          <span
                            className={cn(
                              'h-1.5 w-1.5 rounded-full shrink-0',
                              partner.role === 'supplier' ? 'bg-nm-blue' : 'bg-nm-green'
                            )}
                          />
                          <span className="truncate max-w-[200px]">{partner.name}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* NorthMan Economia Bridge (ONLY when verified economiaSlug exists) */}
                {activeCountryDetail.economiaSlug && (
                  <div className="pt-1">
                    <Link
                      to={`/economia/countries/${encodeURIComponent(activeCountryDetail.economiaSlug)}`}
                      onClick={() => setOpenCountryCode(null)}
                      className="flex w-full items-center justify-between gap-2 rounded-md border border-nm-blue/40 bg-nm-blue/10 px-3.5 py-2.5 text-xs font-medium text-nm-blue hover:bg-nm-blue/15 hover:border-nm-blue/70 transition-colors"
                    >
                      <span>Explore {activeCountryDetail.countryName} macro data</span>
                      <ArrowRight className="h-4 w-4 shrink-0" />
                    </Link>
                  </div>
                )}
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </section>
  );
}
