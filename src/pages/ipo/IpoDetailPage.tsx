import React, { useCallback, useEffect, useState } from 'react';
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
  Sparkles,
} from 'lucide-react';
import type { IpoDetailResponse } from '../../types/ipo';
import { formatIpoDateIST } from '../../utils/ipoCalculations';
import { IpoShellNav } from '../../components/ipo/IpoShellNav';
import {
  IpoDataStatusBadge,
  IpoStatusBadge,
  UnderstandMetricButton,
} from '../../components/ipo/IpoStatusBadge';
import { AskNorthManAiButton } from '../../components/ai/AskNorthManAiButton';
import { cn } from '../../utils/cn';

function fmtCr(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 2 })} Cr`;
}

function fmtInr(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return `₹${val.toLocaleString('en-IN', { maximumFractionDigits: 2 })}`;
}

function fmtPct(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  return `${val > 0 ? '+' : ''}${val.toFixed(2)}%`;
}

function LayerSection({
  number,
  title,
  subtitle,
  defaultOpen = true,
  children,
}: {
  number: string;
  title: string;
  subtitle: string;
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
        <div className="space-y-0.5">
          <div className="flex items-center gap-2">
            <span className="font-mono text-[10px] text-nm-blue">{number}</span>
            <h2 className="text-sm font-semibold text-nm-text-primary">{title}</h2>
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
  }, [loadDetail]);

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
            This issuer is not currently in NorthMan’s verified archival library. Browse existing studies or check official SEBI, NSE, and BSE public issue portals.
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
    timeline,
    documents,
    financialPeriods,
    useOfProceeds,
    riskFactors,
    promoters,
    subscriptions,
    anchorAllocations,
    allotmentInfo,
    listingPerformance,
    peers,
    computed,
    brief,
  } = detail;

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
        <div className="flex items-center gap-2">
          <IpoDataStatusBadge status={issue.dataStatus} />
          <IpoStatusBadge status={issue.status} />
        </div>
      </div>

      <IpoShellNav />

      {/* Top Snapshot Header (Layer 1: What matters) */}
      <header className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3">
          <div className="space-y-1.5 max-w-3xl">
            <div className="flex flex-wrap items-center gap-2 text-[11px] text-nm-text-muted font-mono">
              <span className="uppercase">{issue.marketSegment}</span>
              <span>·</span>
              <span>{issuer.sector}</span>
              {issue.nseSymbol && (
                <>
                  <span>·</span>
                  <span>NSE: {issue.nseSymbol}</span>
                </>
              )}
              {issue.bseScripCode && (
                <>
                  <span>·</span>
                  <span>BSE: {issue.bseScripCode}</span>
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
                suggestedPrompt: `Explain the disclosed business model, Fresh Issue vs OFS split (${computed.freshVsOfs.note}), and key risks from official filings for ${issue.displayName}. Do not give a buy/sell or subscribe/avoid recommendation.`,
              }}
            />
          </div>
        </div>

        {/* Key Facts Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] text-nm-text-muted">Issue Size</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-nm-text-primary">
              {fmtCr(issue.totalIssueSizeCr)}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] text-nm-text-muted">Issue Price</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-nm-text-primary">
              {issue.issuePrice !== null
                ? fmtInr(issue.issuePrice)
                : issue.priceBandLow !== null && issue.priceBandHigh !== null
                  ? `₹${issue.priceBandLow}–₹${issue.priceBandHigh}`
                  : 'Awaited'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] text-nm-text-muted">Lot Size</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-nm-text-primary">
              {issue.lotSize !== null ? `${issue.lotSize} shares` : 'Unavailable'}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] text-nm-text-muted">Min Application</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-nm-text-primary">
              {fmtInr(issue.minApplicationAmount)}
            </div>
          </div>
          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
            <div className="text-[10px] text-nm-text-muted">Listing Date</div>
            <div className="mt-0.5 font-mono font-semibold tabular-nums text-nm-text-primary">
              {formatIpoDateIST(issue.listingDate, issue.listingDateConfirmed)}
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

        {/* Fresh vs OFS Split Bar */}
        <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-semibold text-nm-text-primary">Fresh Issue vs Offer for Sale (OFS)</span>
              <UnderstandMetricButton term="fresh-vs-ofs" label="What's the difference?" />
            </div>
            <span className="font-mono text-[11px] text-nm-text-secondary">
              {computed.freshVsOfs.reconciled ? 'Reconciled' : 'Check rounding'}
            </span>
          </div>
          {computed.freshVsOfs.freshPct !== null && computed.freshVsOfs.ofsPct !== null ? (
            <>
              <div className="h-2.5 w-full overflow-hidden rounded-sm bg-nm-bg-card flex border border-nm-border-subtle">
                {freshPct > 0 && (
                  <div
                    className="h-full bg-nm-blue"
                    style={{ width: `${Math.min(100, Math.max(0, freshPct))}%` }}
                    title={`Fresh Issue: ${freshPct}%`}
                  />
                )}
                {ofsPct > 0 && (
                  <div
                    className="h-full bg-nm-amber/80"
                    style={{ width: `${Math.min(100, Math.max(0, ofsPct))}%` }}
                    title={`OFS: ${ofsPct}%`}
                  />
                )}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-nm-text-secondary font-mono tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm bg-nm-blue" />
                  <span>Fresh Issue: {fmtCr(issue.freshIssueCr)} ({freshPct}%)</span>
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2 w-2 rounded-sm bg-nm-amber/80" />
                  <span>OFS (to selling shareholders): {fmtCr(issue.ofsCr)} ({ofsPct}%)</span>
                </span>
              </div>
            </>
          ) : (
            <p className="text-[11px] text-nm-text-muted">{computed.freshVsOfs.note}</p>
          )}
        </div>

        {/* Neutral editorial disclaimer */}
        <div className="flex items-start gap-2 text-[11px] text-nm-text-muted">
          <ShieldCheck className="h-3.5 w-3.5 text-nm-green shrink-0 mt-0.5" />
          <span>
            Educational research dossier only — explains what is disclosed in official filings without recommending Subscribe, Avoid, Buy, or Sell. Zero grey-market (GMP) data is included.
          </span>
        </div>
      </header>

      {/* Layer 1 -> 2 -> 3 Sections */}
      <div className="space-y-4">
        {/* 01 Timeline */}
        <LayerSection
          number="01"
          title="Issue Schedule & Timeline"
          subtitle="All dates displayed in IST; confirmed and awaited dates are explicitly labelled."
          defaultOpen={true}
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 text-xs">
            {timeline.map((evt) => (
              <div
                key={evt.id}
                className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5 space-y-1"
              >
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono">
                  <span className="uppercase text-nm-text-muted">{evt.label}</span>
                  <span className={evt.isConfirmed ? 'text-nm-green' : 'text-nm-amber'}>
                    {evt.isConfirmed ? 'Confirmed' : 'Awaited'}
                  </span>
                </div>
                <div className="font-mono font-medium text-nm-text-primary">
                  {formatIpoDateIST(evt.eventDate, evt.isConfirmed)}
                </div>
                {evt.note && <p className="text-[11px] text-nm-text-muted">{evt.note}</p>}
              </div>
            ))}
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px] text-nm-text-secondary border-t border-nm-border-subtle pt-3">
            <div>
              <span className="text-nm-text-muted">Issue Type:</span> {issue.issueType}
            </div>
            <div>
              <span className="text-nm-text-muted">Face Value:</span>{' '}
              {issue.faceValue !== null ? `₹${issue.faceValue}` : 'Unavailable'}
            </div>
            <div>
              <span className="text-nm-text-muted">Exchanges:</span>{' '}
              {issue.exchanges.join(', ') || 'Unavailable'}
            </div>
          </div>
        </LayerSection>

        {/* 02 About the Company */}
        <LayerSection
          number="02"
          title="About the Company"
          subtitle="Plain-English business model summary separated from promotional claims."
          defaultOpen={true}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-nm-text-primary">What it does</div>
              <p className="text-nm-text-secondary leading-relaxed">
                {issuer.businessModel.whatItDoes ?? 'Not yet transcribed from offer document.'}
              </p>
            </div>
            <div className="space-y-1">
              <div className="text-[11px] font-semibold text-nm-text-primary">How it earns revenue</div>
              <p className="text-nm-text-secondary leading-relaxed">
                {issuer.businessModel.revenueModel ?? 'Not yet transcribed from offer document.'}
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
                {issuer.businessModel.operationalScale ?? 'Unavailable'}
              </p>
            </div>
          </div>

          {issuer.businessModel.keySegments.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {issuer.businessModel.keySegments.map((seg) => (
                <span
                  key={seg}
                  className="rounded border border-nm-border-subtle bg-nm-bg-secondary px-2 py-0.5 text-[11px] text-nm-text-secondary"
                >
                  {seg}
                </span>
              ))}
            </div>
          )}

          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary/70 p-2.5 text-[11px] text-nm-text-muted flex items-start gap-2">
            <Info className="h-3.5 w-3.5 text-nm-blue shrink-0 mt-0.5" />
            <span>
              <strong className="text-nm-text-secondary">Issuer-Claim Notice:</strong>{' '}
              {issuer.businessModel.issuerClaimDisclosure}
            </span>
          </div>
        </LayerSection>

        {/* 03 Financial Performance */}
        <LayerSection
          number="03"
          title="Financial Performance"
          subtitle="Reported period-by-period figures with consolidation basis, audit status, and units."
          defaultOpen={true}
        >
          {financialPeriods.length === 0 ? (
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-4 text-xs text-nm-text-secondary space-y-1.5">
              <p className="font-medium text-nm-text-primary">
                Multi-year financial tables not yet transcribed into this archival record
              </p>
              <p className="text-[11px] text-nm-text-muted leading-relaxed">
                NorthMan never fabricates missing RHP financials. Please inspect the restated audited financial statements in the official offer document linked under Section 11 below.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[10px] uppercase tracking-wider text-nm-text-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">Metric (INR Cr)</th>
                      {financialPeriods.map((p) => (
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
                      {financialPeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.revenueFromOperations !== null ? p.revenueFromOperations.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Total Income</td>
                      {financialPeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.totalIncome !== null ? p.totalIncome.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">EBITDA</td>
                      {financialPeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.ebitda !== null ? p.ebitda.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Profit Before Tax (PBT)</td>
                      {financialPeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.pbt !== null ? p.pbt.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr className="bg-nm-bg-secondary/35">
                      <td className="px-3 py-2 font-sans font-semibold text-nm-text-primary">Profit After Tax (PAT)</td>
                      {financialPeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right font-semibold text-nm-text-primary">
                          {p.pat !== null ? p.pat.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">EPS (Basic / ₹)</td>
                      {financialPeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.epsBasic !== null ? `₹${p.epsBasic.toFixed(2)}` : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Total Assets</td>
                      {financialPeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.totalAssets !== null ? p.totalAssets.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Total Equity (Net Worth)</td>
                      {financialPeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.totalEquity !== null ? p.totalEquity.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Total Borrowings</td>
                      {financialPeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.totalBorrowings !== null ? p.totalBorrowings.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="px-3 py-2 font-sans text-nm-text-secondary">Operating Cash Flow (CFO)</td>
                      {financialPeriods.map((p) => (
                        <td key={p.id} className="px-3 py-2 text-right text-nm-text-primary">
                          {p.cfo !== null ? p.cfo.toLocaleString('en-IN') : '—'}
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="text-[11px] text-nm-text-muted">
                Source: {financialPeriods[0].provenance.sourceName} · {financialPeriods[0].provenance.pageAndSection ?? 'Restated financials'}
              </div>
            </div>
          )}
        </LayerSection>

        {/* 04 Valuation & Peer Comparison */}
        <LayerSection
          number="04"
          title="Valuation & Pricing"
          subtitle="Deterministic multiples computed strictly from available verified inputs; suppressed when denominators are zero or negative."
          defaultOpen={true}
        >
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
              <div className="text-[10px] text-nm-text-muted">Post-Issue Market Cap</div>
              <div className="font-mono text-sm font-semibold tabular-nums text-nm-text-primary">
                {fmtCr(computed.postIssueMarketCapCr)}
              </div>
              <div className="text-[10px] text-nm-text-muted">
                {issue.postIssueSharesCr !== null ? `${issue.postIssueSharesCr} Cr shares × issue price` : 'Post-issue shares unavailable'}
              </div>
            </div>

            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] text-nm-text-muted">P/E Ratio</span>
                <UnderstandMetricButton term="pe-ratio" label="?" />
              </div>
              <div className="font-mono text-sm font-semibold tabular-nums text-nm-text-primary">
                {computed.peRatio.value !== null ? `${computed.peRatio.value}x` : 'N/M or —'}
              </div>
              <div className="text-[10px] text-nm-text-muted leading-snug">{computed.peRatio.note}</div>
            </div>

            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] text-nm-text-muted">P/B Ratio</span>
                <UnderstandMetricButton term="pb-ratio" label="?" />
              </div>
              <div className="font-mono text-sm font-semibold tabular-nums text-nm-text-primary">
                {computed.pbRatio.value !== null ? `${computed.pbRatio.value}x` : 'N/M or —'}
              </div>
              <div className="text-[10px] text-nm-text-muted leading-snug">{computed.pbRatio.note}</div>
            </div>

            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1">
              <div className="flex items-center justify-between gap-1">
                <span className="text-[10px] text-nm-text-muted">EV / EBITDA</span>
                <UnderstandMetricButton term="ev-ebitda" label="?" />
              </div>
              <div className="font-mono text-sm font-semibold tabular-nums text-nm-text-primary">
                {computed.evEbitda.value !== null ? `${computed.evEbitda.value}x` : 'N/M or —'}
              </div>
              <div className="text-[10px] text-nm-text-muted leading-snug">{computed.evEbitda.note}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <span className="text-nm-text-muted">ROE / RoNW:</span>{' '}
              <span className="font-mono text-nm-text-primary">
                {computed.roePct.value !== null ? `${computed.roePct.value}%` : 'Unavailable'}
              </span>
              <span className="ml-2 text-[10px] text-nm-text-muted">{computed.roePct.note}</span>
            </div>
            <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
              <span className="text-nm-text-muted">ROCE:</span>{' '}
              <span className="font-mono text-nm-text-primary">
                {computed.rocePct.value !== null ? `${computed.rocePct.value}%` : 'Unavailable'}
              </span>
              <span className="ml-2 text-[10px] text-nm-text-muted">{computed.rocePct.note}</span>
            </div>
          </div>

          <div className="border-t border-nm-border-subtle pt-3 space-y-2">
            <h3 className="text-xs font-semibold text-nm-text-primary">Peer Comparison</h3>
            {peers.length === 0 ? (
              <p className="text-[11px] text-nm-text-muted">
                No verified peer snapshot transcribed for this archival record. Refer to the “Basis for Issue Price” chapter in the official RHP.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-nm-border-subtle bg-nm-bg-secondary text-[10px] uppercase text-nm-text-muted">
                    <tr>
                      <th className="px-2.5 py-2">Peer</th>
                      <th className="px-2.5 py-2">Basis</th>
                      <th className="px-2.5 py-2 text-right">P/E</th>
                      <th className="px-2.5 py-2 text-right">P/B</th>
                      <th className="px-2.5 py-2 text-right">PAT Margin</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-nm-border-subtle">
                    {peers.map((peer) => (
                      <tr key={peer.id}>
                        <td className="px-2.5 py-2 font-medium text-nm-text-primary">{peer.peerName}</td>
                        <td className="px-2.5 py-2 text-[11px] text-nm-text-muted">
                          {peer.selectionBasis === 'issuer_named' ? 'Issuer-named' : 'NorthMan-selected'}
                        </td>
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
          </div>
        </LayerSection>

        {/* 05 Use of IPO Proceeds */}
        <LayerSection
          number="05"
          title="Use of IPO Proceeds"
          subtitle="Fresh Issue funds going to the company are strictly separated from Offer for Sale proceeds going to selling shareholders."
          defaultOpen={true}
        >
          {issue.freshIssueCr === 0 ? (
            <div className="rounded border border-nm-amber/35 bg-nm-amber/10 p-3.5 text-xs text-nm-text-primary space-y-1">
              <div className="font-semibold">100% Offer for Sale — ₹0 proceeds enter the company</div>
              <p className="text-[11px] text-nm-text-secondary">
                All gross proceeds ({fmtCr(issue.ofsCr)}) go to selling shareholders after issue expenses; the company does not receive new capital from this offering.
              </p>
            </div>
          ) : null}

          {useOfProceeds.length === 0 ? (
            <p className="text-xs text-nm-text-muted">
              Detailed line-by-line Objects of the Offer table is not yet transcribed. Please refer to the official prospectus.
            </p>
          ) : (
            <div className="space-y-2.5">
              <div className="divide-y divide-nm-border-subtle border border-nm-border-subtle rounded">
                {useOfProceeds.map((item) => (
                  <div
                    key={item.id}
                    className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 px-3 py-2.5 text-xs"
                  >
                    <div className="space-y-0.5">
                      <div className="font-medium text-nm-text-primary">{item.label}</div>
                      <div className="text-[11px] text-nm-text-muted">
                        {[item.pageRef, item.sourceNote].filter(Boolean).join(' · ') || 'Objects of the Offer'}
                      </div>
                    </div>
                    <div className="font-mono tabular-nums text-right text-nm-text-primary shrink-0">
                      {item.amountCr !== null ? fmtCr(item.amountCr) : '—'}
                      {item.shareOfFreshIssuePct !== null && (
                        <span className="ml-1.5 text-[11px] text-nm-text-muted">
                          ({item.shareOfFreshIssuePct}%)
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
              <p className="text-[11px] text-nm-text-muted">{computed.proceedsReconciliation.note}</p>
            </div>
          )}
        </LayerSection>

        {/* 06 Risks & Disclosures */}
        <LayerSection
          number="06"
          title="Risks & Disclosures"
          subtitle="Neutral summary of risks disclosed by the issuer — no synthetic risk scores."
          defaultOpen={true}
        >
          {riskFactors.length === 0 ? (
            <p className="text-xs text-nm-text-muted">
              No individual risk factors transcribed yet. Review the “Risk Factors” chapter in the official offer document.
            </p>
          ) : (
            <div className="space-y-2.5">
              {riskFactors.map((rf) => (
                <div
                  key={rf.id}
                  className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 space-y-1.5 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="inline-flex items-center gap-1.5 font-semibold text-nm-text-primary">
                      <AlertTriangle className="h-3.5 w-3.5 text-nm-amber shrink-0" />
                      <span>{rf.title}</span>
                    </span>
                    <span className="font-mono text-[10px] text-nm-text-muted">{rf.category}</span>
                  </div>
                  <p className="text-nm-text-secondary leading-relaxed">
                    <span className="font-medium text-nm-text-primary">Risk disclosed by the issuer:</span>{' '}
                    {rf.plainEnglishExplanation}
                  </p>
                  <p className="text-[11px] text-nm-text-secondary leading-relaxed">
                    <span className="font-medium text-nm-text-primary">What this could mean:</span>{' '}
                    {rf.whyItMatters}
                  </p>
                  {(rf.pageAndSection || rf.documentVersion) && (
                    <div className="text-[10px] font-mono text-nm-text-muted">
                      Ref: {[rf.documentVersion, rf.pageAndSection].filter(Boolean).join(' · ')}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </LayerSection>

        {/* 07 Promoters & Ownership */}
        <LayerSection
          number="07"
          title="Promoters, Management & Ownership"
          subtitle="Pre/post-issue holdings and selling shareholder participation where verified."
          defaultOpen={false}
        >
          {promoters.length === 0 ? (
            <p className="text-xs text-nm-text-muted">
              Promoter shareholding table not yet transcribed. Verify in the “Capital Structure” section of the official RHP.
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

        {/* 08 Subscription & Anchor */}
        <LayerSection
          number="08"
          title="Subscription, Demand & Anchor Investors"
          subtitle="Official link-only verification — NorthMan does not scrape live exchange bid tables."
          defaultOpen={false}
        >
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-nm-text-secondary">
              Remember: <strong>5x oversubscription</strong> means bids were placed for five times the offered shares, reducing allotment odds — not promising 5x returns.
            </span>
            <UnderstandMetricButton term="oversubscription" label="Learn more" />
          </div>

          {subscriptions.length === 0 ? (
            <div className="rounded border border-nm-blue/30 bg-nm-blue/[0.06] p-3 text-xs text-nm-text-secondary flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <span>Historical subscription snapshot is not stored locally. Check official exchange archives directly.</span>
              <div className="flex gap-2 shrink-0">
                <a
                  href="https://www.nseindia.com/market-data/all-upcoming-issues-ipo"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-nm-blue hover:underline"
                >
                  <span>NSE</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
                <a
                  href="https://www.bseindia.com/publicissue.html"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 text-nm-blue hover:underline"
                >
                  <span>BSE</span>
                  <ExternalLink className="h-3 w-3" />
                </a>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              {subscriptions.map((snap) => (
                <div
                  key={snap.id}
                  className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 text-xs space-y-2"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-nm-text-primary">{snap.sourceName}</span>
                    <IpoDataStatusBadge status={snap.status} />
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-[11px]">
                    <div>QIB: {snap.qibTimes !== null ? `${snap.qibTimes}x` : '—'}</div>
                    <div>NII: {snap.niiTimes !== null ? `${snap.niiTimes}x` : '—'}</div>
                    <div>Retail: {snap.riiTimes !== null ? `${snap.riiTimes}x` : '—'}</div>
                    <div>Total: {snap.totalTimes !== null ? `${snap.totalTimes}x` : '—'}</div>
                  </div>
                  {snap.note && <p className="text-[11px] text-nm-text-muted">{snap.note}</p>}
                  <a
                    href={snap.sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 text-[11px] text-nm-blue hover:underline"
                  >
                    <span>Verify on official portal</span>
                    <ExternalLink className="h-3 w-3" />
                  </a>
                </div>
              ))}
            </div>
          )}

          <div className="border-t border-nm-border-subtle pt-3 text-xs space-y-1.5">
            <div className="flex items-center gap-2 font-semibold text-nm-text-primary">
              <span>Anchor Investor Allocation</span>
              <UnderstandMetricButton term="anchor-investors" label="What are anchors?" />
            </div>
            {anchorAllocations.length === 0 ? (
              <p className="text-[11px] text-nm-text-muted">
                Individual anchor allotment lists are not transcribed in this archival summary. Check official BSE/NSE anchor allocation notices under Section 11.
              </p>
            ) : (
              <div className="divide-y divide-nm-border-subtle border border-nm-border-subtle rounded">
                {anchorAllocations.map((a) => (
                  <div key={a.id} className="flex items-center justify-between gap-2 px-3 py-2 text-[11px]">
                    <span className="text-nm-text-primary">{a.investorName}</span>
                    <span className="font-mono text-nm-text-secondary">
                      {a.amountCr !== null ? fmtCr(a.amountCr) : '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </LayerSection>

        {/* 09 Allotment Verification */}
        <LayerSection
          number="09"
          title="Allotment Verification (Official Only)"
          subtitle="NorthMan never collects PAN numbers, application IDs, or bank credentials."
          defaultOpen={false}
        >
          <p className="text-xs text-nm-text-secondary leading-relaxed">{allotmentInfo.instructions}</p>
          <div className="flex flex-wrap gap-2">
            {allotmentInfo.registrarUrl && (
              <a
                href={allotmentInfo.registrarUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded border border-nm-blue/45 bg-nm-blue/10 px-3 text-xs font-medium text-nm-blue"
              >
                <span>{allotmentInfo.registrarName ?? 'Official Registrar'}</span>
                <ExternalLink className="h-3 w-3" />
              </a>
            )}
            <a
              href={allotmentInfo.nseVerificationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded border border-nm-border bg-nm-bg-secondary px-3 text-xs text-nm-text-primary hover:border-nm-blue"
            >
              <span>NSE Bid Verification</span>
              <ExternalLink className="h-3 w-3" />
            </a>
            <a
              href={allotmentInfo.bseVerificationUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-8 items-center gap-1.5 rounded border border-nm-border bg-nm-bg-secondary px-3 text-xs text-nm-text-primary hover:border-nm-blue"
            >
              <span>BSE Allotment Status</span>
              <ExternalLink className="h-3 w-3" />
            </a>
          </div>
        </LayerSection>

        {/* 10 Listing Performance */}
        <LayerSection
          number="10"
          title="Listing & Post-Listing Performance"
          subtitle="Transparent listing-day formulas showing actual opening and closing outcomes."
          defaultOpen={true}
        >
          {!listingPerformance ? (
            <p className="text-xs text-nm-text-muted">Listing performance data is not yet available for this issue.</p>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                  <div className="text-[10px] text-nm-text-muted">Final Issue Price</div>
                  <div className="mt-0.5 font-mono font-semibold text-nm-text-primary">
                    {fmtInr(listingPerformance.issuePrice)}
                  </div>
                </div>
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                  <div className="text-[10px] text-nm-text-muted">Listing Open Price</div>
                  <div className="mt-0.5 font-mono font-semibold text-nm-text-primary">
                    {fmtInr(listingPerformance.listingOpenPrice)}
                  </div>
                  <div
                    className={cn(
                      'font-mono text-[11px]',
                      computed.listingGainOpenPct !== null && computed.listingGainOpenPct > 0
                        ? 'text-nm-green'
                        : computed.listingGainOpenPct !== null && computed.listingGainOpenPct < 0
                          ? 'text-nm-red'
                          : 'text-nm-text-muted'
                    )}
                  >
                    {fmtPct(computed.listingGainOpenPct)} vs issue
                  </div>
                </div>
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                  <div className="text-[10px] text-nm-text-muted">First-Day Close</div>
                  <div className="mt-0.5 font-mono font-semibold text-nm-text-primary">
                    {fmtInr(listingPerformance.listingDayClosePrice)}
                  </div>
                  <div
                    className={cn(
                      'font-mono text-[11px]',
                      computed.firstDayCloseReturnPct !== null && computed.firstDayCloseReturnPct > 0
                        ? 'text-nm-green'
                        : computed.firstDayCloseReturnPct !== null && computed.firstDayCloseReturnPct < 0
                          ? 'text-nm-red'
                          : 'text-nm-text-muted'
                    )}
                  >
                    {fmtPct(computed.firstDayCloseReturnPct)} vs issue
                  </div>
                </div>
                <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-2.5">
                  <div className="text-[10px] text-nm-text-muted">Current Reference Price</div>
                  <div className="mt-0.5 font-mono font-semibold text-nm-text-primary">
                    {listingPerformance.referenceCurrentPrice !== null
                      ? fmtInr(listingPerformance.referenceCurrentPrice)
                      : 'Link Only'}
                  </div>
                  <div className="text-[10px] text-nm-text-muted">
                    {listingPerformance.referencePriceStatus.replace(/_/g, ' ')}
                  </div>
                </div>
              </div>
              <p className="text-[11px] text-nm-text-muted leading-relaxed">
                Formula: Listing return at open = ((Listing Open / Issue Price) − 1) × 100. {listingPerformance.note ?? ''}{' '}
                <a
                  href={listingPerformance.sourceUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-nm-blue hover:underline inline-flex items-center gap-0.5"
                >
                  <span>{listingPerformance.sourceName}</span>
                  <ExternalLink className="h-2.5 w-2.5" />
                </a>
              </p>
            </div>
          )}
        </LayerSection>

        {/* 11 Official Documents & Provenance */}
        <LayerSection
          number="11"
          title="Official Documents & Provenance"
          subtitle="Direct links to regulatory filings and metadata describing record verification."
          defaultOpen={true}
        >
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {documents.map((doc) => (
              <a
                key={doc.id}
                href={doc.officialUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 hover:border-nm-blue/50 transition-colors flex items-start justify-between gap-3"
              >
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <FileText className="h-3.5 w-3.5 text-nm-blue shrink-0" />
                    <span className="text-xs font-semibold text-nm-text-primary">{doc.title}</span>
                  </div>
                  <div className="text-[11px] text-nm-text-muted">
                    {doc.docType} · Version {doc.version}
                    {doc.filingDate ? ` · ${formatIpoDateIST(doc.filingDate, true)}` : ''}
                  </div>
                  {doc.note && <p className="text-[11px] text-nm-text-secondary">{doc.note}</p>}
                </div>
                <ExternalLink className="h-3.5 w-3.5 text-nm-text-muted shrink-0 mt-0.5" />
              </a>
            ))}
          </div>

          <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary/60 p-3 text-[11px] text-nm-text-muted grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <span className="text-nm-text-secondary font-medium">Primary Source:</span>{' '}
              {issue.provenance.sourceName}
            </div>
            <div>
              <span className="text-nm-text-secondary font-medium">Document Version:</span>{' '}
              {issue.provenance.documentVersion ?? 'Not specified'}
            </div>
            <div>
              <span className="text-nm-text-secondary font-medium">Last Validated:</span>{' '}
              {issue.provenance.lastValidatedAt
                ? formatIpoDateIST(issue.provenance.lastValidatedAt, true)
                : 'Awaiting validation'}
            </div>
          </div>
        </LayerSection>

        {/* 12 Deterministic NorthMan IPO Brief */}
        <section className="rounded-md border border-nm-blue/35 bg-nm-bg-card p-4 sm:p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 border-b border-nm-border-subtle pb-3">
            <div className="space-y-0.5">
              <div className="inline-flex items-center gap-1.5 text-sm font-semibold text-nm-text-primary">
                <Sparkles className="h-4 w-4 text-nm-green" />
                <span>NorthMan IPO Brief (Deterministic Grounded Summary)</span>
              </div>
              <p className="text-[11px] text-nm-text-muted">{brief.disclaimer}</p>
            </div>
            <AskNorthManAiButton
              compact
              label="Ask Follow-up"
              context={{
                sourcePage: 'IPO Research',
                assetClass: 'equity',
                market: 'india',
                symbolOrId: issue.nseSymbol ?? issue.slug,
                label: issue.displayName,
                suggestedPrompt: `What key questions should an investor investigate about ${issue.displayName}'s business model, financials, and disclosed risks before deciding independently?`,
              }}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
            <div className="space-y-1.5">
              <h3 className="font-semibold text-nm-text-primary">Disclosed Business &amp; Revenue Model</h3>
              <p className="text-nm-text-secondary leading-relaxed">{brief.whatCompanyDoes}</p>
              <p className="text-nm-text-secondary leading-relaxed">{brief.howItMakesMoney}</p>
            </div>

            <div className="space-y-1.5">
              <h3 className="font-semibold text-nm-text-primary">Calculated Observations &amp; Valuation</h3>
              <ul className="space-y-1 text-nm-text-secondary list-disc pl-4">
                {[...brief.financialTrendObservations, ...brief.valuationSummary].map((line, idx) => (
                  <li key={idx}>{line}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5">
              <h3 className="font-semibold text-nm-text-primary">Purpose of Issue &amp; Disclosed Risks</h3>
              <ul className="space-y-1 text-nm-text-secondary list-disc pl-4">
                {brief.purposeOfIpo.map((line, idx) => (
                  <li key={`p-${idx}`}>{line}</li>
                ))}
                {brief.disclosedRisks.map((line, idx) => (
                  <li key={`r-${idx}`}>{line}</li>
                ))}
              </ul>
            </div>

            <div className="space-y-1.5">
              <h3 className="font-semibold text-nm-text-primary">Questions to Investigate Independently</h3>
              <ul className="space-y-1 text-nm-text-secondary list-disc pl-4">
                {brief.questionsToInvestigate.map((q, idx) => (
                  <li key={idx}>{q}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
