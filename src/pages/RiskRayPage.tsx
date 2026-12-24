import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, ShieldAlert } from 'lucide-react';
import { RISKRAY_TAXONOMY } from '../data/indicesData';
import { useTerminalData } from '../hooks/useTerminalData';
import type { RiskFactorNode } from '../types/terminal';
import { cn } from '../utils/cn';
import {
  evaluateBondRiskRay,
  evaluateEtfRiskRay,
  evaluateMutualFundRiskRay,
} from '../utils/multiAssetRiskRay';
import { MultiAssetRiskRayPanel } from '../components/multiasset/MultiAssetRiskRayPanel';
import { AskNorthManAiButton } from '../components/ai/AskNorthManAiButton';
import { LearnTermButton } from '../components/learning/LearnTermButton';

const LAYERS: ('All' | RiskFactorNode['layer'])[] = [
  'All',
  'Universal',
  'Conditional',
  'Industry-Specific',
];

type RiskRayAssetTab = 'equity' | 'mutual_fund' | 'etf' | 'corporate_bond' | 'gsec_tbill';

export function RiskRayPage() {
  const { allConstituents } = useTerminalData();
  const [assetTab, setAssetTab] = useState<RiskRayAssetTab>('equity');
  const [selectedLayer, setSelectedLayer] = useState<'All' | RiskFactorNode['layer']>('All');
  const [previewSymbol, setPreviewSymbol] = useState(allConstituents[0]?.symbol ?? 'HAL');

  const filteredFactors = useMemo(
    () =>
      RISKRAY_TAXONOMY.filter(
        (f) => selectedLayer === 'All' || f.layer === selectedLayer
      ),
    [selectedLayer]
  );

  const selectedCompany =
    allConstituents.find((c) => c.symbol === previewSymbol) ?? allConstituents[0];

  const mfPreview = useMemo(
    () =>
      evaluateMutualFundRiskRay({
        schemeCode: '122639',
        broadCategory: 'Equity',
        volatilityPct: 12.8,
        maxDrawdownPct: -15.4,
        downsideCapturePct: 76.0,
        sharpeRatio: 1.25,
        expenseRatioPct: null,
        topHoldingsWeightPct: null,
        navAsOfDate: 'Reference Model Preview',
        disclosureAsOfDate: null,
      }),
    []
  );

  const etfPreview = useMemo(
    () =>
      evaluateEtfRiskRay({
        symbol: 'NIFTYBEES',
        trackingError1YPct: 0.09,
        avgAbsPremiumDiscountPct: 0.11,
        avgDailyTurnoverInr: 180_00_00_000,
        volatilityPct: 13.4,
        maxDrawdownPct: -14.8,
        asOfDate: 'Reference Model Preview',
      }),
    []
  );

  const corpBondPreview = useMemo(
    () =>
      evaluateBondRiskRay({
        isin: 'INE053F08411',
        isSovereign: false,
        creditRating: null,
        modifiedDurationYears: 2.85,
        convexity: 9.8,
        creditSpreadBps: 85,
        remainingYears: 3.1,
        issuerDebtToEquity: null,
        issuerInterestCoverage: null,
        hasLiveSecondaryQuote: false,
        asOfDate: 'Reference Model Preview',
      }),
    []
  );

  const gsecPreview = useMemo(
    () =>
      evaluateBondRiskRay({
        isin: 'IN0020240126',
        isSovereign: true,
        creditRating: 'SOV',
        modifiedDurationYears: 6.1,
        convexity: 44.2,
        creditSpreadBps: 0,
        remainingYears: 8.0,
        issuerDebtToEquity: null,
        issuerInterestCoverage: null,
        hasLiveSecondaryQuote: false,
        asOfDate: 'Reference Model Preview',
      }),
    []
  );

  return (
    <div className="space-y-4 md:space-y-6">
      {/* Header */}
      <section className="flex flex-col gap-2.5 border-b border-nm-border-subtle pb-3 md:pb-5 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="hidden sm:flex items-center gap-1.5 text-xs font-medium text-nm-amber">
            <ShieldAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>RiskRay</span>
          </div>
          <h1 className="sm:mt-1 text-lg md:text-2xl font-semibold tracking-tight text-nm-text-primary">
            <span className="sm:hidden">RiskRay</span>
            <span className="hidden sm:inline">Multi-Asset Investment Risk Architecture</span>
          </h1>
          <p className="mt-0.5 max-w-3xl text-xs md:text-sm text-nm-text-secondary">
            <span className="sm:hidden">5 asset-class risk models — Equities, Mutual Funds, ETFs, Bonds &amp; G-Secs.</span>
            <span className="hidden sm:inline">Dedicated asset-class risk taxonomies across Equities, Mutual Funds, ETFs, Corporate Bonds, and Sovereign G-Secs/T-Bills — never forcing equity volatility formulas onto debt instruments.</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <LearnTermButton term="RiskRay" label="Explain RiskRay" compact={false} />
          <AskNorthManAiButton
            context={{
              sourcePage: 'RiskRay Intelligence',
              assetClass: 'riskray',
              symbolOrId: assetTab === 'equity' ? previewSymbol : undefined,
              label: `RiskRay · ${assetTab.replace('_', ' ')}`,
              suggestedPrompt:
                assetTab === 'equity'
                  ? `Explain the RiskRay risk architecture and key universal/industry risk drivers for ${previewSymbol}.`
                  : `Explain NorthMan's RiskRay ${assetTab.replace('_', ' ')} risk model, coverage, and blind spots.`,
            }}
          />
          <div className="hidden sm:block rounded-md border border-nm-amber/35 bg-nm-amber/10 px-3.5 py-2 text-xs text-nm-amber shrink-0">
            <div className="font-semibold">5 Asset-Class Models Active</div>
            <div className="text-[11px] text-nm-text-secondary">
              Transparent factor coverage · Zero fabricated scores
            </div>
          </div>
        </div>
      </section>

      {/* Asset-Class Switcher */}
      <section className="flex items-center gap-1.5 overflow-x-auto no-scrollbar md:flex-wrap pb-0.5">
        {(
          [
            ['equity', 'Equities (Original Model)'],
            ['mutual_fund', 'Mutual Funds (MF-v1.0)'],
            ['etf', 'ETFs (ETF-v1.0)'],
            ['corporate_bond', 'Corporate Bonds & NCDs (DEBT-v1.0)'],
            ['gsec_tbill', 'G-Secs & T-Bills (SOV-v1.0)'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setAssetTab(id)}
            className={cn(
              'rounded-md border px-3 min-h-[40px] md:min-h-0 md:py-1.5 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0',
              assetTab === id
                ? 'border-nm-amber/45 bg-nm-amber/10 text-nm-amber'
                : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
            )}
          >
            {label}
          </button>
        ))}
      </section>

      {assetTab === 'equity' && (
        <>
          {/* Preserved Equity Architecture Preview Grid */}
          <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-4 md:space-y-5">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-nm-border-subtle pb-3.5">
              <div>
                <h2 className="text-sm font-semibold text-nm-text-primary">
                  Equity Assessment Schema Preview
                </h2>
                <p className="text-xs text-nm-text-muted">
                  Inspect how a company dossier maps onto RiskRay slots once quantitative scoring connects
                </p>
              </div>
              <select
                value={previewSymbol}
                onChange={(e) => setPreviewSymbol(e.target.value)}
                aria-label="Select company for RiskRay preview"
                className="h-11 md:h-8 w-full sm:w-auto rounded-md border border-nm-border bg-nm-bg-secondary px-3 text-base md:text-xs text-nm-text-primary focus:border-nm-blue focus:outline-none"
              >
                {allConstituents.map((c) => (
                  <option key={`${c.indexId}-${c.symbol}`} value={c.symbol}>
                    {c.symbol} — {c.name} ({c.indexId.toUpperCase()})
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-2 gap-2.5 md:gap-4 md:grid-cols-4">
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3 md:p-4">
                <div className="text-[11px] text-nm-text-muted">Overall Risk Assessment</div>
                <div className="mt-1 font-mono text-[15px] md:text-lg font-semibold text-nm-text-muted">
                  Pending Engine
                </div>
                <div className="mt-1 text-[11px] text-nm-text-secondary">
                  Target: {selectedCompany?.name ?? '—'}
                </div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3.5 md:p-4">
                <div className="text-[11px] text-nm-text-muted">Industry Exposure</div>
                <div className="mt-1.5 text-sm font-semibold text-nm-text-primary">
                  {selectedCompany?.sector ?? '—'}
                </div>
                <div className="mt-1 text-[11px] text-nm-text-muted">
                  {selectedCompany?.category ?? '—'}
                </div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3.5 md:p-4">
                <div className="text-[11px] text-nm-text-muted">Data Confidence</div>
                <div className="mt-1.5 font-mono text-lg font-semibold text-nm-text-muted">
                  — / 100%
                </div>
                <div className="mt-1 text-[11px] text-nm-text-secondary">
                  Awaiting filing ingestion pipeline
                </div>
              </div>
              <div className="rounded border border-nm-border-subtle bg-nm-bg-secondary p-3.5 md:p-4">
                <div className="text-[11px] text-nm-text-muted">Active Risk Factors</div>
                <div className="mt-1.5 font-mono text-lg font-semibold text-nm-text-primary">
                  {RISKRAY_TAXONOMY.length} Defined
                </div>
                <div className="mt-1 text-[11px] text-nm-text-muted">
                  3 Universal · 2 Conditional · 3 Sector
                </div>
              </div>
            </div>
          </section>

          {/* Equity Risk Taxonomy Explorer */}
          <section className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-nm-text-primary">
                  Equity RiskRay Factor Taxonomy
                </h2>
                <p className="text-xs text-nm-text-muted">
                  Universal, conditional, and industry-specific risk dimensions and evidence sources
                </p>
              </div>

              <div className="flex md:inline-flex md:flex-wrap items-center gap-1 overflow-x-auto no-scrollbar rounded-md border border-nm-border-subtle bg-nm-bg-secondary p-1">
                {LAYERS.map((layer) => (
                  <button
                    key={layer}
                    type="button"
                    onClick={() => setSelectedLayer(layer)}
                    className={cn(
                      'px-3 md:px-2.5 min-h-[38px] md:min-h-0 md:py-1 text-xs font-medium rounded transition-colors cursor-pointer whitespace-nowrap shrink-0',
                      selectedLayer === layer
                        ? 'bg-nm-bg-elevated text-nm-amber border border-nm-border'
                        : 'text-nm-text-secondary hover:text-nm-text-primary border border-transparent'
                    )}
                  >
                    {layer}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3 md:gap-4 md:grid-cols-2">
              {filteredFactors.map((factor) => (
                <div
                  key={factor.id}
                  className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-medium text-nm-blue">
                        {factor.layer} · {factor.category}
                      </div>
                      <h3 className="mt-1 text-sm font-semibold text-nm-text-primary">
                        {factor.name}
                      </h3>
                    </div>
                    <span className="font-mono text-[11px] text-nm-text-muted shrink-0">
                      Awaiting Score
                    </span>
                  </div>

                  <p className="text-xs leading-relaxed text-nm-text-secondary">
                    {factor.description}
                  </p>

                  <div className="border-t border-nm-border-subtle pt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-nm-text-muted">
                    <span>Sectors: {factor.applicableSectors.join(', ')}</span>
                    <span>Evidence: {factor.evidenceSources.join(' · ')}</span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        </>
      )}

      {assetTab === 'mutual_fund' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded border border-nm-border-subtle bg-nm-bg-card px-4 py-3 text-xs text-nm-text-secondary">
            <span>Inspect live RiskRay scoring on any mutual fund research profile (Example below: Parag Parikh Flexi Cap Direct).</span>
            <Link to="/asset-intelligence/mutual-funds/122639" className="inline-flex min-h-[36px] sm:min-h-0 items-center gap-1 text-nm-green hover:underline whitespace-nowrap shrink-0">
              <span>Open Live MF Dossier</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <MultiAssetRiskRayPanel assessment={mfPreview} />
        </div>
      )}

      {assetTab === 'etf' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded border border-nm-border-subtle bg-nm-bg-card px-4 py-3 text-xs text-nm-text-secondary">
            <span>Inspect live RiskRay scoring on any NSE ETF research page (Example below: NIFTYBEES).</span>
            <Link to="/asset-intelligence/etfs/NIFTYBEES" className="inline-flex min-h-[36px] sm:min-h-0 items-center gap-1 text-nm-green hover:underline whitespace-nowrap shrink-0">
              <span>Open Live ETF Dossier</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <MultiAssetRiskRayPanel assessment={etfPreview} />
        </div>
      )}

      {assetTab === 'corporate_bond' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded border border-nm-border-subtle bg-nm-bg-card px-4 py-3 text-xs text-nm-text-secondary">
            <span>Inspect live RiskRay scoring on any Corporate Bond ISIN (Example below: IRFC 7.37% 2029 INE053F08411).</span>
            <Link to="/asset-intelligence/debt/INE053F08411" className="inline-flex min-h-[36px] sm:min-h-0 items-center gap-1 text-nm-green hover:underline whitespace-nowrap shrink-0">
              <span>Open Live Bond Dossier</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <MultiAssetRiskRayPanel assessment={corpBondPreview} />
        </div>
      )}

      {assetTab === 'gsec_tbill' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 rounded border border-nm-border-subtle bg-nm-bg-card px-4 py-3 text-xs text-nm-text-secondary">
            <span>Inspect live Sovereign RiskRay scoring on any G-Sec or T-Bill ISIN (Example below: GOI 6.79% 2034 IN0020240126).</span>
            <Link to="/asset-intelligence/debt/IN0020240126" className="inline-flex min-h-[36px] sm:min-h-0 items-center gap-1 text-nm-green hover:underline whitespace-nowrap shrink-0">
              <span>Open Live G-Sec Dossier</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <MultiAssetRiskRayPanel assessment={gsecPreview} />
        </div>
      )}
    </div>
  );
}
