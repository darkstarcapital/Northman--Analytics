import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  FileText,
  Info,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import type { IpoBasis, IpoDetailResponse } from '../../types/ipo';
import { formatIpoDateIST } from '../../utils/ipoCalculations';
import { IpoShellNav } from '../../components/ipo/IpoShellNav';
import {
  IpoCompletenessBadge,
  IpoDataStatusBadge,
  IpoStatusBadge,
  UnderstandMetricButton,
} from '../../components/ipo/IpoStatusBadge';
import { AskNorthManAiButton } from '../../components/ai/AskNorthManAiButton';
import { cn } from '../../utils/cn';

function fmtCr(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`;
}

function fmtInr(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function fmtPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

function fmtBytes(bytes: number | null | undefined): string {
  if (!bytes || !Number.isFinite(bytes)) return '—';
  if (bytes >= 1024 * 1024) return `${(bytes / 1024 / 1024).toFixed(2)} MB`;
  return `${Math.round(bytes / 1024)} KB`;
}

const DISCLOSURE_CATEGORY_LABELS: Record<string, string> = {
  litigation: 'Litigation & Material Developments',
  contingent_liabilities: 'Contingent Liabilities',
  related_party: 'Related-Party Transactions',
  credit_rating: 'Credit Rating',
  capital_structure: 'Capital Structure & Lock-In',
  dividend_history: 'Dividend Policy',
  material_contracts: 'Material Contracts',
  indebtedness: 'Financial Indebtedness',
  lock_in: 'Lock-In Disclosures',
  auditor_qualification: 'Auditor Qualification',
  industry_specific: 'Industry-Specific Disclosure',
};

function LayerSection({
  number,
  title,
  subtitle,
  badge,
  defaultOpen = true,
  children,
}: {
  number: string;
  title: string;
  subtitle: string;
  badge?: React.ReactNode;
  defaultOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="w-full flex items-start justify-between gap-3 px-4 py-3.5 text-left hover:bg-nm-bg-secondary/40 transition-colors cursor-pointer"
      >
        <div className="space-y-0.5 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[10px] text-nm-blue">{number}</span>
            <h2 className="text-sm font-semibold text-nm-text-primary">{title}</h2>
            {badge}
          </div>
          <p className="text-[11px] text-nm-text-muted">{subtitle}</p>
        </div>
        {open ? (
          <ChevronUp className="h-4 w-4 text-nm-text-muted shrink-0 mt-0.5" />
        ) : (
          <ChevronDown className="h-4 w-4 text-nm-text-muted shrink-0 mt-0.5" />
        )}
      </button>
      {open && (
        <div className="border-t border-nm-border-subtle px-4 py-4 space-y-4">
          {children}
        </div>
      )}
    </section>
  );
}

export function IpoDetailPage() {
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<IpoDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notFound, setNotFound] = useState(false);
  const [selectedBasis, setSelectedBasis] = useState<IpoBasis | 'all'>('all');

  const loadDetail = useCallback(async () => {
    if (!slug) return;
    setLoading(true);
    setError(null);
    setNotFound(false);
    try {
      const res = await fetch(`/api/ipo/issues/${encodeURIComponent(slug)}`);
      if (res.status === 404) {
        setNotFound(true);
        return;
      }
      if (!res.ok) {
        throw new Error(`Unable to load IPO research dossier (HTTP ${res.status})`);
      }
      setDetail((await res.json()) as IpoDetailResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load IPO research dossier.');
    } finally {
      setLoading(false);
    }
  }, [slug]);

  useEffect(() => {
    void loadDetail();
    setSelectedBasis('all');
  }, [loadDetail]);

  const availableBases = useMemo(() => {
    if (!detail) return [];
    return Array.from(new Set(detail.financialPeriods.map((p) => p.basis)));
  }, [detail]);

  const visiblePeriods = useMemo(() => {
    if (!detail) return [];
    if (selectedBasis === 'all') return detail.financialPeriods;
    return detail.financialPeriods.filter((p) => p.basis === selectedBasis);
  }, [detail, selectedBasis]);

  if (loading) {
    return (
      <div className="space-y-4">
        <IpoShellNav />
        <div className="h-40 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
        <div className="h-64 rounded-md border border-nm-border-subtle bg-nm-bg-card animate-pulse" />
      </div>
    );
  }

  if (notFound) {
    return (
      <div className="space-y-4">
        <IpoShellNav />
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-8 text-center space-y-3">
          <h1 className="text-lg font-semibold text-nm-text-primary">IPO Record Not Found</h1>
          <p className="text-xs text-nm-text-secondary max-w-md mx-auto">
            This issuer is not currently in NorthMan’s IPO research library. Browse indexed filings or verify directly on SEBI, NSE, and BSE portals.
          </p>
          <div className="flex flex-wrap justify-center gap-2 pt-2">
            <Link
              to="/ipo/library"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-nm-blue/45 bg-nm-blue/10 px-3 text-xs font-medium text-nm-blue"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>Back to IPO Library</span>
            </Link>
            <a
              href="https://www.sebi.gov.in/filings/public-issues.html"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-9 items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-secondary px-3 text-xs text-nm-text-primary"
            >
              <span>SEBI Public Issues</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      </div>
    );
  }

  if (error || !detail) {
    return (
      <div className="space-y-4">
        <IpoShellNav />
        <div className="rounded-md border border-nm-red/40 bg-nm-red/10 p-4 text-xs text-nm-text-primary flex items-center justify-between gap-3">
          <span>{error ?? 'Unable to display IPO dossier.'}</span>
          <button
            type="button"
            onClick={() => void loadDetail()}
            className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-card px-2.5 py-1 cursor-pointer"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            <span>Retry</span>
          </button>
        </div>
      </div>
    );
  }

  const {
    issuer,
    issue,
    filings,
    businessSegments,
    timeline,
    documents,
    financialPeriods,
    valuationMetrics,
    useOfProceeds,
    riskFactors,
    promoters,
    otherDisclosures,
    allotmentInfo,
    listingPerformance,
    peers,
    researchProfile,
    provenanceRecords,
    computed,
  } = detail;

  const completeness = researchProfile?.completeness ?? issue.completeness ?? 'documents_available';
  const freshPct = computed.freshVsOfs.freshPct ?? 0;
  const ofsPct = computed.freshVsOfs.ofsPct ?? 0;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Link
          to="/ipo/library"
          className="inline-flex items-center gap-1.5 text-xs text-nm-text-secondary hover:text-nm-blue"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          <span>Back to IPO Library</span>
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <IpoCompletenessBadge completeness={completeness} />
          <IpoStatusBadge status={issue.status} />
        </div>
      </div>

      <IpoShellNav />

      {/* 01. IPO Snapshot */}
      <header className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-nm-text-muted font-mono">
              <span className="text-nm-blue">01 SNAPSHOT</span>
              <span>·</span>
              <span className="uppercase">{issue.marketSegment}</span>
              <span>·</span>
              <span>{issuer.sector}</span>
              {(issue.cin ?? issuer.cin) && (
                <>
                  <span>·</span>
                  <span>CIN: {issue.cin ?? issuer.cin}</span>
                </>
              )}
              {issue.nseSymbol && (
                <>
                  <span>·</span>
                  <span>NSE: {issue.nseSymbol}</span>
                </>
              )}
            </div>
            <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-nm-text-primary">
              {issue.displayName}
            </h1>
            <p className="text-xs sm:text-sm text-nm-text-secondary leading-relaxed">
              {issuer.shortSummary}
            </p>
          </div>
          <div className="shrink-0">
            <AskNorthManAiButton
              label="Explore with NorthMan AI"
              context={{
                sourcePage: 'IPO Research',
                assetClass: 'equity',
                market: 'india',
                symbolOrId: issue.nseSymbol ?? issue.slug,
                label: issue.displayName,
                suggestedPrompt: `Explain the disclosed business model, Fresh Issue vs OFS split (${computed.freshVsOfs.note}), and key filing risks for ${issue.displayName}. Do not give a buy/sell or subscribe/avoid recommendation.`,
              }}
            />
          </div>
        </div>

        {/* Key Snapshot Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] text-nm-text-muted">Issue Size</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-nm-text-primary">
              {fmtCr(issue.totalIssueSizeCr)}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] text-nm-text-muted">Price / Band</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-nm-text-primary">
              {issue.issuePrice !== null
                ? fmtInr(issue.issuePrice)
                : issue.priceBandLow !== null && issue.priceBandHigh !== null
                  ? `₹${issue.priceBandLow}–₹${issue.priceBandHigh}`
                  : 'Awaited'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] text-nm-text-muted">Face Value</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-nm-text-primary">
              {issue.faceValue !== null ? `₹${issue.faceValue}` : '—'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] text-nm-text-muted">Lot Size</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-nm-text-primary">
              {issue.lotSize !== null ? `${issue.lotSize} sh` : '—'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] text-nm-text-muted">Financial Periods</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-nm-text-primary">
              {financialPeriods.length > 0 ? `${financialPeriods.length} parsed` : 'Not parsed'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] text-nm-text-muted">Listing Open Return</div>
            <div
              className={cn(
                'mt-0.5 font-mono font-semibold tabular-nums',
                computed.listingGainOpenPct !== null && computed.listingGainOpenPct > 0
                  ? 'text-nm-green'
                  : computed.listingGainOpenPct !== null && computed.listingGainOpenPct < 0
                    ? 'text-nm-red'
                    : 'text-nm-text-primary'
              )}
            >
              {fmtPct(computed.listingGainOpenPct)}
            </div>
          </div>
        </div>

        {/* Research completeness notice */}
        {researchProfile && (
          <div
            className={cn(
              'rounded border p-3 text-xs flex items-start gap-2.5',
              completeness === 'research_complete' || completeness === 'financials_verified'
                ? 'border-nm-green/30 bg-nm-green/[0.06] text-nm-text-secondary'
                : completeness === 'manual_review_required' || completeness === 'source_unavailable'
                  ? 'border-nm-amber/35 bg-nm-amber/[0.08] text-nm-text-secondary'
                  : 'border-nm-blue/30 bg-nm-blue/[0.05] text-nm-text-secondary'
            )}
          >
            <Info className="h-4 w-4 shrink-0 mt-0.5 text-nm-blue" />
            <div className="space-y-0.5">
              <div className="flex flex-wrap items-center gap-2 font-medium text-nm-text-primary">
                <span>Research Status:</span>
                <IpoCompletenessBadge completeness={completeness} />
                {researchProfile.pdfPageCount && (
                  <span className="font-mono text-[10px] text-nm-text-muted">
                    {researchProfile.pdfPageCount} PDF pages parsed
                  </span>
                )}
              </div>
              <p className="text-[11px] leading-relaxed">{researchProfile.completenessReason}</p>
            </div>
          </div>
        )}

        {/* Neutral editorial disclaimer */}
        <div className="flex items-start gap-2 text-[11px] text-nm-text-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-nm-green shrink-0 mt-0.5" />
          <span>
            Source-backed educational dossier only — zero buy/sell/subscribe recommendations, zero grey-market (GMP) figures, zero PAN collection.
          </span>
        </div>
      </header>

      <div className="space-y-4">
        {/* 02. Company Overview */}
        <LayerSection
          number="02"
          title="Company Overview"
          subtitle="Legal corporate identity, sector classification, and filing metadata."
          defaultOpen={true}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-0.5">
              <div className="text-[10px] text-nm-text-muted">Legal Name</div>
              <div className="font-medium text-nm-text-primary">{issuer.legalName}</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-0.5">
              <div className="text-[10px] text-nm-text-muted">Corporate Identity Number (CIN)</div>
              <div className="font-mono text-nm-text-primary">{issuer.cin ?? issue.cin ?? 'Not extracted'}</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-0.5">
              <div className="text-[10px] text-nm-text-muted">ISIN</div>
              <div className="font-mono text-nm-text-primary">{issuer.isin ?? issue.isin ?? 'Not disclosed in cover'}</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-0.5">
              <div className="text-[10px] text-nm-text-muted">Sector &amp; Industry</div>
              <div className="text-nm-text-primary">{issuer.sector} · {issuer.industry}</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-0.5">
              <div className="text-[10px] text-nm-text-muted">Registered Office / HQ</div>
              <div className="text-nm-text-primary">{issuer.headquarters ?? 'See offer document'}</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-0.5">
              <div className="text-[10px] text-nm-text-muted">Incorporation Year &amp; Website</div>
              <div className="text-nm-text-primary flex flex-wrap items-center gap-2">
                <span>{issuer.foundedYear ?? '—'}</span>
                {issuer.websiteUrl && (
                  <a
                    href={issuer.websiteUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-nm-blue hover:underline text-[11px]"
                  >
                    <span>Website</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          </div>

          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary/70 p-2.5 text-[11px] text-nm-text-muted flex items-start gap-2">
            <Info className="h-3.5 w-3.5 text-nm-blue shrink-0 mt-0.5" />
            <span>{issuer.businessModel.issuerClaimDisclosure}</span>
          </div>
        </LayerSection>

        {/* 03. Business Model */}
        <LayerSection
          number="03"
          title="Business Model"
          subtitle="How the company operates, serves customers, and generates revenue — extracted from the SEBI filing."
          defaultOpen={true}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-nm-text-primary">What it does</div>
              <p className="text-nm-text-secondary leading-relaxed">
                {issuer.businessModel.whatItDoes ?? 'Not yet extracted from the official SEBI PDF.'}
              </p>
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-nm-text-primary">How it earns revenue</div>
              <p className="text-nm-text-secondary leading-relaxed">
                {issuer.businessModel.revenueModel ?? 'Not yet extracted from the official SEBI PDF.'}
              </p>
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-nm-text-primary">Customers &amp; Geography</div>
              <p className="text-nm-text-secondary leading-relaxed">
                {[issuer.businessModel.customerGroups, issuer.businessModel.geography]
                  .filter(Boolean)
                  .join(' · ') || 'Unavailable'}
              </p>
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-nm-text-primary">Operational Scale</div>
              <p className="text-nm-text-secondary leading-relaxed">
                {issuer.businessModel.operationalScale ?? 'Refer to Our Business section of official offer document.'}
              </p>
            </div>
          </div>

          {(businessSegments.length > 0 || issuer.businessModel.keySegments.length > 0) && (
            <div className="space-y-2 border-t border-nm-border-subtle pt-3">
              <div className="text-[11px] font-semibold text-nm-text-primary">Key Segments &amp; Product Lines</div>
              <div className="flex flex-wrap gap-1.5">
                {businessSegments.length > 0
                  ? businessSegments.map((seg) => (
                      <span
                        key={seg.id}
                        className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2 py-0.5 text-[11px] text-nm-text-secondary"
                        title={seg.pageRef ? `Source: ${seg.pageRef}` : undefined}
                      >
                        {seg.segmentName}
                        {seg.pageRef ? <span className="ml-1 font-mono text-[9.5px] text-nm-text-muted">({seg.pageRef})</span> : null}
                      </span>
                    ))
                  : issuer.businessModel.keySegments.map((seg) => (
                      <span
                        key={seg}
                        className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2 py-0.5 text-[11px] text-nm-text-secondary"
                      >
                        {seg}
                      </span>
                    ))}
              </div>
            </div>
          )}
        </LayerSection>

        {/* 04. Financial Performance */}
        <LayerSection
          number="04"
          title="Financial Performance"
          subtitle="Restated financial periods normalised to INR Cr with original filing unit, basis, audit status, and exact PDF page references."
          badge={
            financialPeriods.length > 0 ? (
              <span className="rounded border border-nm-green/35 bg-nm-green/10 px-1.5 py-0.5 font-mono text-[10px] text-nm-green">
                {financialPeriods.length} period{financialPeriods.length === 1 ? '' : 's'}
              </span>
            ) : undefined
          }
          defaultOpen={true}
        >
          {financialPeriods.length === 0 ? (
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-4 text-xs text-nm-text-secondary space-y-1.5">
              <p className="font-medium text-nm-text-primary">
                Restated financial tables not yet extracted for this filing
              </p>
              <p className="text-[11px] text-nm-text-muted leading-relaxed">
                NorthMan never fabricates missing financials or renders empty placeholder charts. Inspect the official offer document linked in Section 11 below.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {availableBases.length > 1 && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="text-[11px] text-nm-text-muted mr-1">Basis:</span>
                  {(['all', ...availableBases] as Array<'all' | IpoBasis>).map((b) => (
                    <button
                      key={b}
                      type="button"
                      onClick={() => setSelectedBasis(b)}
                      className={cn(
                        'rounded border px-2 py-0.5 text-[11px] capitalize cursor-pointer',
                        selectedBasis === b
                          ? 'border-nm-blue/50 bg-nm-blue/10 text-nm-blue font-medium'
                          : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary'
                      )}
                    >
                      {b === 'all' ? 'All Bases' : b}
                    </button>
                  ))}
                </div>
              )}

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[10px] uppercase tracking-wider text-nm-text-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">Metric (INR Cr)</th>
                      {visiblePeriods.map((p) => (
                        <th key={p.id} className="px-3 py-2 font-medium text-right whitespace-nowrap">
                          <div>{p.periodLabel}</div>
                          <div className="text-[9px] font-normal normal-case text-nm-text-muted">
                            {p.basis} · {p.auditStatus.replace(/_/g, ' ')}
                          </div>
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nm-border-subtle font-mono tabular-nums">
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Revenue from Operations</td>
                      {visiblePeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.revenueFromOperations !== null ? p.revenueFromOperations.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Total Income</td>
                      {visiblePeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.totalIncome !== null ? p.totalIncome.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">EBITDA</td>
                      {visiblePeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.ebitda !== null ? p.ebitda.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Profit / (Loss) Before Tax</td>
                      {visiblePeriods.map((p) => (
                        <td
                          key={p.id}
                          className={cn(
                            'px-3 py-2 text-right',
                            p.pbt !== null && p.pbt < 0 ? 'text-nm-red' : 'text-nm-text-primary'
                          )}
                        >
                          {p.pbt !== null ? p.pbt.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-nm-bg-secondary/35">
                      <td className="px-3 py-2 font-sans font-semibold text-nm-text-primary">Profit / (Loss) After Tax (PAT)</td>
                      {visiblePeriods.map((p) => (
                        <td
                          key={p.id}
                          className={cn(
                            'px-3 py-2 text-right font-semibold',
                            p.pat !== null && p.pat < 0 ? 'text-nm-red' : 'text-nm-text-primary'
                          )}
                        >
                          {p.pat !== null ? p.pat.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">EPS (Basic / ₹)</td>
                      {visiblePeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.epsBasic !== null ? `₹${p.epsBasic.toFixed(2)}` : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Total Assets</td>
                      {visiblePeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.totalAssets !== null ? p.totalAssets.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Total Equity (Net Worth)</td>
                      {visiblePeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.totalEquity !== null ? p.totalEquity.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Total Borrowings</td>
                      {visiblePeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.totalBorrowings !== null ? p.totalBorrowings.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Operating Cash Flow (CFO)</td>
                      {visiblePeriods.map((p) => (
                        <td
                          key={p.id}
                          className={cn(
                            'px-3 py-2 text-right',
                            p.cfo !== null && p.cfo < 0 ? 'text-nm-red' : 'text-nm-text-primary'
                          )}
                        >
                          {p.cfo !== null ? p.cfo.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">EBITDA Margin / PAT Margin</td>
                      {visiblePeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-[11px] text-nm-text-secondary">
                          {p.ebitdaMarginPct !== null && p.ebitdaMarginPct !== undefined ? `${p.ebitdaMarginPct}%` : '—'} /{' '}
                          {p.patMarginPct !== null && p.patMarginPct !== undefined ? `${p.patMarginPct}%` : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">ROE / Debt-to-Equity</td>
                      {visiblePeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-[11px] text-nm-text-secondary">
                          {p.roePct !== null && p.roePct !== undefined ? `${p.roePct}%` : '—'} /{' '}
                          {p.debtToEquity !== null && p.debtToEquity !== undefined ? `${p.debtToEquity}x` : '—'}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-nm-text-muted">
                <span>
                  Original filing unit: {visiblePeriods[0]?.originalUnit ?? 'INR Cr'} → Normalised to INR Cr.
                  {visiblePeriods[0]?.sourcePageRef ? ` Source: ${visiblePeriods[0].sourcePageRef}.` : ''}
                </span>
                <span>{visiblePeriods[0]?.provenance.documentVersion ?? ''}</span>
              </div>
            </div>
          )}
        </LayerSection>

        {/* 05. Valuation */}
        <LayerSection
          number="05"
          title="Valuation"
          subtitle="Deterministic multiples with explicit formulas, inputs, and suppression when denominators are zero, negative, or missing."
          defaultOpen={true}
        >
          {valuationMetrics.length > 0 ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
              {valuationMetrics.map((vm) => (
                <div key={vm.id} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-nm-text-primary">{vm.label}</span>
                    <span
                      className={cn(
                        'font-mono text-[9.5px] uppercase rounded border px-1.5 py-0',
                        vm.status === 'computed'
                          ? 'border-nm-green/35 bg-nm-green/10 text-nm-green'
                          : vm.status === 'not_meaningful'
                            ? 'border-nm-amber/35 bg-nm-amber/10 text-nm-amber'
                            : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-muted'
                      )}
                    >
                      {vm.status.replace('_', ' ')}
                    </span>
                  </div>
                  <div className="font-mono text-sm font-semibold tabular-nums text-nm-text-primary">
                    {vm.value !== null
                      ? vm.unit === 'INR Cr'
                        ? fmtCr(vm.value)
                        : `${vm.value}${vm.unit}`
                      : vm.status === 'not_meaningful'
                        ? 'N/M'
                        : '—'}
                  </div>
                  <div className="text-[10px] font-mono text-nm-text-muted">{vm.formula}</div>
                  <p className="text-[10.5px] text-nm-text-secondary leading-snug">{vm.note}</p>
                  {(vm.periodLabel || vm.pageRefs) && (
                    <div className="text-[9.5px] font-mono text-nm-text-muted">
                      {[vm.periodLabel, vm.pageRefs].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
                <div className="text-[10px] text-nm-text-muted">Post-Issue Market Cap</div>
                <div className="font-mono text-sm font-semibold text-nm-text-primary">{fmtCr(computed.postIssueMarketCapCr)}</div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-[10px] text-nm-text-muted">P/E Ratio</span>
                  <UnderstandMetricButton term="pe-ratio" label="?" />
                </div>
                <div className="font-mono text-sm font-semibold text-nm-text-primary">
                  {computed.peRatio.value !== null ? `${computed.peRatio.value}x` : '—'}
                </div>
                <div className="text-[10px] text-nm-text-muted">{computed.peRatio.note}</div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
                <div className="text-[10px] text-nm-text-muted">P/B Ratio</div>
                <div className="font-mono text-sm font-semibold text-nm-text-primary">
                  {computed.pbRatio.value !== null ? `${computed.pbRatio.value}x` : '—'}
                </div>
                <div className="text-[10px] text-nm-text-muted">{computed.pbRatio.note}</div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
                <div className="text-[10px] text-nm-text-muted">ROE / RoNW</div>
                <div className="font-mono text-sm font-semibold text-nm-text-primary">
                  {computed.roePct.value !== null ? `${computed.roePct.value}%` : '—'}
                </div>
                <div className="text-[10px] text-nm-text-muted">{computed.roePct.note}</div>
              </div>
            </div>
          )}

          {peers.length > 0 && (
            <div className="border-t border-nm-border-subtle pt-3 overflow-x-auto">
              <div className="text-xs font-semibold text-nm-text-primary mb-2">Peer Comparison</div>
              <table className="w-full text-left text-xs">
                <thead className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[10px] uppercase text-nm-text-muted">
                  <tr>
                    <th className="px-2.5 py-2">Peer</th>
                    <th className="px-2.5 py-2 text-right">P/E</th>
                    <th className="px-2.5 py-2 text-right">P/B</th>
                    <th className="px-2.5 py-2 text-right">PAT Margin</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle">
                  {peers.map((peer) => (
                    <tr key={peer.id}>
                      <td className="px-2.5 py-2 font-medium text-nm-text-primary">{peer.peerName}</td>
                      <td className="px-2.5 py-2 text-right font-mono">{peer.peRatio ?? '—'}</td>
                      <td className="px-2.5 py-2 text-right font-mono">{peer.pbRatio ?? '—'}</td>
                      <td className="px-2.5 py-2 text-right font-mono">
                        {peer.patMarginPct !== null ? `${peer.patMarginPct}%` : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </LayerSection>

        {/* 06. Issue Structure */}
        <LayerSection
          number="06"
          title="Issue Structure"
          subtitle="Fresh Issue vs Offer for Sale (OFS), bidding parameters, exchanges, intermediaries, and schedule."
          defaultOpen={true}
        >
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-semibold text-nm-text-primary">Fresh Issue vs Offer for Sale (OFS)</span>
                <UnderstandMetricButton term="fresh-vs-ofs" label="What's the difference?" />
              </div>
              <span className="font-mono text-[11px] text-nm-text-secondary">
                {computed.freshVsOfs.reconciled ? 'Reconciled' : 'Verify in offer document'}
              </span>
            </div>
            {computed.freshVsOfs.freshPct !== null && computed.freshVsOfs.ofsPct !== null ? (
              <>
                <div className="h-2.5 w-full overflow-hidden rounded-sm bg-nm-bg-card flex border border-nm-border-subtle">
                  {freshPct > 0 && <div className="h-full bg-nm-blue" style={{ width: `${Math.min(100, freshPct)}%` }} />}
                  {ofsPct > 0 && <div className="h-full bg-nm-amber/80" style={{ width: `${Math.min(100, ofsPct)}%` }} />}
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-nm-text-secondary font-mono tabular-nums">
                  <span>Fresh Issue (enters company): {fmtCr(issue.freshIssueCr)} ({freshPct}%)</span>
                  <span>OFS (selling shareholders): {fmtCr(issue.ofsCr)} ({ofsPct}%)</span>
                </div>
              </>
            ) : (
              <p className="text-[11px] text-nm-text-muted">{computed.freshVsOfs.note}</p>
            )}
            {issue.issueSizeNote && (
              <p className="text-[10.5px] text-nm-text-muted">{issue.issueSizeNote}</p>
            )}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-xs">
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="text-[10px] text-nm-text-muted">Issue Type</div>
              <div className="text-nm-text-primary mt-0.5">{issue.issueType}</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="text-[10px] text-nm-text-muted">Exchanges</div>
              <div className="text-nm-text-primary mt-0.5">{issue.exchanges.join(', ') || '—'}</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="text-[10px] text-nm-text-muted">Registrar</div>
              <div className="text-nm-text-primary mt-0.5">{issue.registrarName ?? 'See offer document'}</div>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <div className="text-[10px] text-nm-text-muted">Min Application</div>
              <div className="font-mono text-nm-text-primary mt-0.5">{fmtInr(issue.minApplicationAmount)}</div>
            </div>
          </div>

          {issue.leadManagers.length > 0 && (
            <div className="text-[11px] text-nm-text-secondary">
              <span className="font-medium text-nm-text-primary">Book Running Lead Managers:</span>{' '}
              {issue.leadManagers.join(' · ')}
            </div>
          )}

          {timeline.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 text-xs pt-2 border-t border-nm-border-subtle">
              {timeline.map((evt) => (
                <div key={evt.id} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-0.5">
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                    <span className="uppercase text-nm-text-muted">{evt.label}</span>
                    <span className={evt.isConfirmed ? 'text-nm-green' : 'text-nm-amber'}>
                      {evt.isConfirmed ? 'Confirmed' : 'Awaited'}
                    </span>
                  </div>
                  <div className="font-mono text-nm-text-primary">
                    {formatIpoDateIST(evt.eventDate, evt.isConfirmed)}
                  </div>
                </div>
              ))}
            </div>
          )}

          {listingPerformance && (
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 text-xs grid grid-cols-2 sm:grid-cols-4 gap-2">
              <div>
                <div className="text-[10px] text-nm-text-muted">Issue Price</div>
                <div className="font-mono font-medium text-nm-text-primary">{fmtInr(listingPerformance.issuePrice)}</div>
              </div>
              <div>
                <div className="text-[10px] text-nm-text-muted">Listing Open ({listingPerformance.listingExchange ?? 'Exch'})</div>
                <div className="font-mono font-medium text-nm-text-primary">{fmtInr(listingPerformance.listingOpenPrice)}</div>
              </div>
              <div>
                <div className="text-[10px] text-nm-text-muted">Day-1 Close</div>
                <div className="font-mono font-medium text-nm-text-primary">{fmtInr(listingPerformance.listingDayClosePrice)}</div>
              </div>
              <div>
                <div className="text-[10px] text-nm-text-muted">Open / Day-1 Return</div>
                <div className="font-mono font-medium text-nm-text-primary">
                  {fmtPct(computed.listingGainOpenPct)} / {fmtPct(computed.firstDayCloseReturnPct)}
                </div>
              </div>
            </div>
          )}
        </LayerSection>

        {/* 07. Use of Proceeds */}
        <LayerSection
          number="07"
          title="Use of Proceeds"
          subtitle="Objects of the Fresh Issue strictly separated from Offer for Sale proceeds going to selling shareholders."
          defaultOpen={true}
        >
          {issue.freshIssueCr === 0 && (
            <div className="rounded border border-nm-amber/35 bg-nm-amber/10 p-3.5 text-xs text-nm-text-primary space-y-1">
              <div className="font-semibold">100% Offer for Sale — ₹0 fresh capital enters the company</div>
              <p className="text-[11px] text-nm-text-secondary">
                All gross proceeds ({fmtCr(issue.ofsCr)}) go to selling shareholders net of offer expenses.
              </p>
            </div>
          )}
          {useOfProceeds.length === 0 ? (
            <p className="text-xs text-nm-text-muted">
              Line-by-line Objects of the Offer table not yet transcribed. Verify directly in the official SEBI PDF below.
            </p>
          ) : (
            <div className="space-y-2">
              <div className="divide-y divide-nm-border-subtle border border-nm-border-subtle rounded">
                {useOfProceeds.map((item) => (
                  <div key={item.id} className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-3 py-2.5 text-xs">
                    <div className="space-y-0.5">
                      <div className="font-medium text-nm-text-primary">{item.label}</div>
                      <div className="text-[11px] text-nm-text-muted">
                        {[item.pageRef, item.sourceNote].filter(Boolean).join(' · ') || 'Objects of the Offer'}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums text-right text-nm-text-primary shrink-0">
                      {item.amountCr !== null ? fmtCr(item.amountCr) : '—'}
                      {item.shareOfFreshIssuePct !== null && (
                        <span className="ml-1.5 text-[11px] text-nm-text-muted">({item.shareOfFreshIssuePct}%)</span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-nm-text-muted">{computed.proceedsReconciliation.note}</p>
            </div>
          )}
        </LayerSection>

        {/* 08. Promoters and Ownership */}
        <LayerSection
          number="08"
          title="Promoters and Ownership"
          subtitle="Disclosed promoters, selling shareholder participation, and lock-in citations."
          defaultOpen={promoters.length > 0}
        >
          {promoters.length === 0 ? (
            <p className="text-xs text-nm-text-muted">
              Promoter table not yet extracted. Inspect the “Our Promoters and Promoter Group” and “Capital Structure” sections of the official SEBI PDF.
            </p>
          ) : (
            <div className="divide-y divide-nm-border-subtle border border-nm-border-subtle rounded text-xs">
              {promoters.map((p) => (
                <div key={p.id} className="p-3 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <span className="font-semibold text-nm-text-primary">{p.name}</span>
                      <span className="ml-2 text-[11px] text-nm-text-muted">{p.role}</span>
                    </div>
                    {p.isSellingShareholder && (
                      <span className="rounded border border-nm-amber/40 bg-nm-amber/10 px-1.5 py-0.5 font-mono text-[10px] text-nm-amber">
                        Selling Shareholder (OFS)
                      </span>
                    )}
                  </div>
                  <div className="font-mono text-[11px] text-nm-text-secondary">
                    Pre-issue: {p.preIssueHoldingPct !== null ? `${p.preIssueHoldingPct}%` : '—'} · Post-issue:{' '}
                    {p.postIssueHoldingPct !== null ? `${p.postIssueHoldingPct}%` : '—'}
                  </div>
                  {(p.lockInNote || p.sourceNote) && (
                    <p className="text-[11px] text-nm-text-muted">
                      {[p.lockInNote, p.sourceNote].filter(Boolean).join(' · ')}
                    </p>
                  )}
                </div>
              ))}
            </div>
          )}
        </LayerSection>

        {/* 09. Risk Disclosures */}
        <LayerSection
          number="09"
          title="Risk Disclosures"
          subtitle="Neutral issuer-disclosed risks with exact PDF page citations — zero synthetic risk scores."
          badge={
            riskFactors.length > 0 ? (
              <span className="rounded border border-nm-amber/35 bg-nm-amber/10 px-1.5 py-0.5 font-mono text-[10px] text-nm-amber">
                {riskFactors.length} disclosed
              </span>
            ) : undefined
          }
          defaultOpen={true}
        >
          {riskFactors.length === 0 ? (
            <p className="text-xs text-nm-text-muted">
              No individual risk factors extracted yet. Read the “Risk Factors” chapter in the official offer document linked below.
            </p>
          ) : (
            <div className="space-y-2.5">
              {riskFactors.map((rf) => (
                <div key={rf.id} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-start gap-1.5 font-semibold text-nm-text-primary">
                      <AlertTriangle className="h-3.5 w-3.5 text-nm-amber shrink-0 mt-0.5" />
                      <span>{rf.title}</span>
                    </span>
                    <span className="rounded border border-nm-border-subtle bg-nm-bg-card px-1.5 py-0.5 font-mono text-[9.5px] text-nm-text-muted">
                      {rf.category}
                    </span>
                  </div>
                  <p className="text-nm-text-secondary leading-relaxed">{rf.plainEnglishExplanation}</p>
                  <p className="text-[11px] text-nm-text-muted">{rf.whyItMatters}</p>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-nm-text-muted">
                    <span>Ref: {[rf.documentVersion, rf.pageAndSection].filter(Boolean).join(' · ')}</span>
                    {rf.sourceUrl && (
                      <a href={rf.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-nm-blue hover:underline inline-flex items-center gap-1">
                        <span>Verify in PDF</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </LayerSection>

        {/* 10. Other Important Disclosures */}
        <LayerSection
          number="10"
          title="Other Important Disclosures"
          subtitle="Contingent liabilities, related-party transactions, indebtedness, litigation, dividend policy, capital structure, and material contracts."
          badge={
            otherDisclosures.length > 0 ? (
              <span className="rounded border border-nm-blue/35 bg-nm-blue/10 px-1.5 py-0.5 font-mono text-[10px] text-nm-blue">
                {otherDisclosures.length} sections
              </span>
            ) : undefined
          }
          defaultOpen={otherDisclosures.length > 0}
        >
          {otherDisclosures.length === 0 ? (
            <p className="text-xs text-nm-text-muted">
              No secondary disclosure chapters indexed yet. Consult the table of contents inside the official SEBI offer document below.
            </p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
              {otherDisclosures.map((od) => (
                <div key={od.id} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1.5">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-mono text-[9.5px] uppercase text-nm-blue">
                        {DISCLOSURE_CATEGORY_LABELS[od.category] ?? od.category}
                      </div>
                      <div className="font-semibold text-nm-text-primary">{od.title}</div>
                    </div>
                    {od.amountCr !== null && (
                      <span className="font-mono text-[11px] font-medium text-nm-text-primary shrink-0">
                        {fmtCr(od.amountCr)}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-nm-text-secondary leading-relaxed">{od.summary}</p>
                  <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-nm-text-muted">
                    <span>{[od.documentVersion, od.pageRef].filter(Boolean).join(' · ')}</span>
                    {od.sourceUrl && (
                      <a href={od.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-nm-blue hover:underline">
                        Open PDF
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </LayerSection>

        {/* 11. Official Offer Documents & Filing History */}
        <LayerSection
          number="11"
          title="Official Offer Documents & Filing History"
          subtitle="Separates regulatory filing events (DRHP / RHP / Final Prospectus) from resolved downloadable PDF metadata and integrity checksums."
          defaultOpen={true}
        >
          {filings.length > 0 && (
            <div className="space-y-2">
              <div className="text-xs font-semibold text-nm-text-primary">Regulatory Filing History ({filings.length})</div>
              <div className="divide-y divide-nm-border-subtle border border-nm-border-subtle rounded text-xs">
                {filings.map((fil) => (
                  <div key={fil.id} className="p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-[10px] uppercase rounded border border-nm-border bg-nm-bg-secondary px-1.5 py-0.5 text-nm-text-primary">
                          {fil.stage}
                        </span>
                        <span className="font-medium text-nm-text-primary truncate">{fil.title}</span>
                        {fil.isFinalAuthoritative && (
                          <span className="font-mono text-[9.5px] rounded border border-nm-green/35 bg-nm-green/10 px-1.5 py-0 text-nm-green">
                            Authoritative
                          </span>
                        )}
                        {fil.ambiguousMatchFlag && (
                          <span className="font-mono text-[9.5px] rounded border border-nm-amber/40 bg-nm-amber/10 px-1.5 py-0 text-nm-amber">
                            Review Match
                          </span>
                        )}
                      </div>
                      <div className="text-[10.5px] text-nm-text-muted font-mono">
                        Filed: {formatIpoDateIST(fil.filingDate, true)} · Dedup: {fil.dedupConfidence} ({fil.dedupMethod})
                      </div>
                    </div>
                    <div className="flex items-center gap-3 shrink-0 text-[11px]">
                      <a href={fil.sebiHtmlUrl} target="_blank" rel="noopener noreferrer" className="text-nm-blue hover:underline inline-flex items-center gap-1">
                        <span>SEBI Page</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                      {fil.pdfUrl && (
                        <a href={fil.pdfUrl} target="_blank" rel="noopener noreferrer" className="text-nm-green hover:underline inline-flex items-center gap-1">
                          <span>PDF</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-2">
            <div className="text-xs font-semibold text-nm-text-primary">Document Metadata &amp; Integrity ({documents.length})</div>
            <div className="grid grid-cols-1 gap-2 text-xs">
              {documents.map((doc) => (
                <div key={doc.id} className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1.5">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="inline-flex items-center gap-2 font-medium text-nm-text-primary">
                      <FileText className="h-4 w-4 text-nm-blue shrink-0" />
                      <span>{doc.title}</span>
                    </div>
                    <IpoDataStatusBadge status={doc.verificationStatus} />
                  </div>
                  <div className="flex flex-wrap gap-x-4 gap-y-1 text-[10.5px] font-mono text-nm-text-muted">
                    <span>Type: {doc.docType}</span>
                    {doc.pageCount ? <span>Pages: {doc.pageCount}</span> : null}
                    {doc.fileSizeBytes ? <span>Size: {fmtBytes(doc.fileSizeBytes)}</span> : null}
                    {doc.extractionStatus ? <span>Extraction: {doc.extractionStatus}</span> : null}
                    {doc.sha256 ? <span>SHA-256: {doc.sha256.slice(0, 16)}…</span> : null}
                  </div>
                  <div className="flex flex-wrap gap-3 text-[11px]">
                    <a href={doc.officialUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-nm-blue hover:underline">
                      <span>Open SEBI Filing Page</span>
                      <ExternalLink className="h-3 w-3" />
                    </a>
                    {doc.pdfUrl && (
                      <a href={doc.pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-nm-green hover:underline">
                        <span>Open Official SEBI PDF</span>
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </LayerSection>

        {/* 12. Sources and Methodology */}
        <LayerSection
          number="12"
          title="Sources and Methodology"
          subtitle="Field-level provenance ledger, completeness criteria, extraction notes, and official allotment verification links."
          defaultOpen={true}
        >
          {researchProfile && (
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1.5 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold text-nm-text-primary">Extraction &amp; Completeness Ledger</span>
                <IpoCompletenessBadge completeness={completeness} />
              </div>
              <p className="text-[11px] text-nm-text-secondary">{researchProfile.completenessReason}</p>
              {researchProfile.extractionNotes.length > 0 && (
                <ul className="list-disc pl-4 text-[11px] text-nm-text-muted space-y-0.5">
                  {researchProfile.extractionNotes.map((n, i) => (
                    <li key={i}>{n}</li>
                  ))}
                </ul>
              )}
              {researchProfile.conflictNotes.length > 0 && (
                <div className="rounded border border-nm-amber/35 bg-nm-amber/10 p-2 text-[11px] text-nm-amber space-y-0.5">
                  <div className="font-semibold">Detected Conflicts Requiring Review:</div>
                  {researchProfile.conflictNotes.map((c, i) => (
                    <div key={i}>• {c}</div>
                  ))}
                </div>
              )}
              {researchProfile.lastExtractedAt && (
                <div className="text-[10px] font-mono text-nm-text-muted">
                  Last extracted: {formatIpoDateIST(researchProfile.lastExtractedAt, true)} · Pure-JS pdfjs-dist extraction (₹0 paid OCR/AI)
                </div>
              )}
            </div>
          )}

          {provenanceRecords.length > 0 && (
            <div className="overflow-x-auto border border-nm-border-subtle rounded">
              <table className="w-full text-left text-[11px]">
                <thead className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[10px] uppercase text-nm-text-muted">
                  <tr>
                    <th className="px-2.5 py-2">Section / Field</th>
                    <th className="px-2.5 py-2">Source &amp; Version</th>
                    <th className="px-2.5 py-2">Page Ref</th>
                    <th className="px-2.5 py-2">Unit</th>
                    <th className="px-2.5 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-nm-border-subtle">
                  {provenanceRecords.map((pv) => (
                    <tr key={pv.id}>
                      <td className="px-2.5 py-2 font-medium text-nm-text-primary">{pv.fieldOrSection}</td>
                      <td className="px-2.5 py-2 text-nm-text-secondary">
                        <a href={pv.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-nm-blue hover:underline">
                          {pv.sourceName}
                        </a>
                        {pv.documentVersion ? <div className="text-[10px] text-nm-text-muted">{pv.documentVersion}</div> : null}
                      </td>
                      <td className="px-2.5 py-2 font-mono text-nm-text-secondary">{pv.pageRef ?? '—'}</td>
                      <td className="px-2.5 py-2 font-mono text-nm-text-muted">
                        {pv.originalUnit ? `${pv.originalUnit} → ${pv.normalizedUnit ?? 'same'}` : pv.normalizedUnit ?? '—'}
                      </td>
                      <td className="px-2.5 py-2">
                        <IpoDataStatusBadge status={pv.verificationStatus} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="border-t border-nm-border-subtle pt-3 flex flex-wrap items-center gap-2 text-xs">
            <span className="text-nm-text-muted">Official Allotment Verification (Zero PAN collected on NorthMan):</span>
            {allotmentInfo.registrarUrl && (
              <a href={allotmentInfo.registrarUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-2 py-1 text-[11px] text-nm-blue hover:border-nm-blue">
                <span>{allotmentInfo.registrarName ?? 'Registrar'}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <a href={allotmentInfo.nseVerificationUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-2 py-1 text-[11px] text-nm-text-primary hover:border-nm-blue">
              <span>NSE Verification</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <a href={allotmentInfo.bseVerificationUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded border border-nm-border bg-nm-bg-secondary px-2 py-1 text-[11px] text-nm-text-primary hover:border-nm-blue">
              <span>BSE Status</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </LayerSection>
      </div>
    </div>
  );
}
