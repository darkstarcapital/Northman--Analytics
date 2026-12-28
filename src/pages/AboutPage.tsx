import React from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  ArrowRight,
  BarChart3,
  Building2,
  CandlestickChart,
  Globe2,
  GraduationCap,
  Landmark,
  Layers,
  Mail,
  Radar,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
} from 'lucide-react';
import { NORTHMAN_ORGANIZATION_FACTS } from '../data/aboutNorthManData';

const CAPABILITY_CARDS = [
  {
    title: 'NorthMan Terminal — Equities & Indices',
    description:
      'NSE/BSE and global equity research paired with NorthMan Defense (36), NorthMan Bank (18), and NorthMan IT (13) benchmarks and sector heatmaps.',
    to: '/markets',
    icon: <Activity className="h-4 w-4 text-nm-green" aria-hidden="true" />,
  },
  {
    title: 'NorthMan Economia — Global Macro',
    description:
      'Official global macroeconomic observatory aggregating indicators, country profiles, comparisons, and rankings from World Bank, IMF, Eurostat, UN SDG, WHO GHO, ILOSTAT, and OECD.',
    to: '/economia',
    icon: <Globe2 className="h-4 w-4 text-nm-blue" aria-hidden="true" />,
  },
  {
    title: 'Multi-Asset Intelligence',
    description:
      'AMFI Mutual Fund rolling analytics, ETF Price-vs-NAV tracking, Debt ISIN DCF calculators, and sovereign yield curves.',
    to: '/asset-intelligence',
    icon: <Layers className="h-4 w-4 text-nm-blue" aria-hidden="true" />,
  },
  {
    title: 'RiskRay & Shark Lens',
    description:
      'Structured financial risk diagnostics paired with publicly disclosed institutional ownership, FII/DII flows, and 13F filings.',
    to: '/riskray',
    icon: <Radar className="h-4 w-4 text-nm-amber" aria-hidden="true" />,
  },
  {
    title: 'NorthMan AI Research Analyst',
    description:
      'Multi-step financial intelligence grounded directly in NorthMan tools with explicit freshness labels and zero fabricated catalysts.',
    to: '/ai',
    icon: <Sparkles className="h-4 w-4 text-nm-green" aria-hidden="true" />,
  },
  {
    title: 'Video-First Learning Academy',
    description:
      '67 structured financial lessons explaining valuation multiples, bond mathematics, fund ratios, and RiskRay risk frameworks.',
    to: '/learning',
    icon: <GraduationCap className="h-4 w-4 text-nm-blue" aria-hidden="true" />,
  },
  {
    title: 'Isolated US Paper Trading',
    description:
      'Account-authenticated virtual execution environment with order books, margin math, watchlists, and trade journaling.',
    to: '/paper/terminal',
    icon: <CandlestickChart className="h-4 w-4 text-nm-green" aria-hidden="true" />,
  },
];

export function AboutPage() {
  const facts = NORTHMAN_ORGANIZATION_FACTS;

  return (
    <div className="mx-auto max-w-5xl space-y-6 pb-10">
      {/* 1. Platform Overview & Mission Hero */}
      <section className="rounded-xl border border-nm-border bg-nm-bg-card p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-nm-green/30 bg-nm-green/10 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-nm-green">
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            About NorthMan Analytics
          </span>
          <span className="font-mono text-xs text-nm-text-muted">
            Est. {facts.commencementDate} · India
          </span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-nm-text-primary text-balance">
          Institutional-Grade Financial Research &amp; Multi-Asset Risk Intelligence
        </h1>

        <p className="max-w-3xl text-sm sm:text-[15px] leading-relaxed text-nm-text-secondary">
          <strong className="text-nm-text-primary">{facts.enterpriseName}</strong> is a financial intelligence
          and web-portal platform uniting <strong className="text-nm-text-primary">NorthMan Terminal</strong>{' '}
          (equities, proprietary Defense/Bank/IT indices, multi-asset research, Shark Lens, IPO Centre, and
          Learning Academy), <strong className="text-nm-text-primary">NorthMan Economia</strong> (official
          global macroeconomic observatory), and <strong className="text-nm-text-primary">RiskRay</strong>{' '}
          (structured multi-factor risk intelligence).
        </p>

        <div className="border-l-2 border-nm-green bg-nm-bg-elevated px-4 py-3 rounded-r-lg">
          <div className="text-[11px] font-mono uppercase tracking-wider text-nm-text-muted">
            Core Guiding Principle
          </div>
          <div className="mt-0.5 text-sm sm:text-base font-semibold tracking-wide text-nm-text-primary">
            {facts.tagline}
          </div>
        </div>
      </section>

      {/* 2. Analytical Capabilities */}
      <section className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base sm:text-lg font-semibold text-nm-text-primary">
            Platform Architecture &amp; Capabilities
          </h2>
          <Link
            to="/methodology"
            className="inline-flex items-center gap-1 text-xs font-medium text-nm-blue hover:underline"
          >
            Read Methodology <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {CAPABILITY_CARDS.map((card) => (
            <Link
              key={card.title}
              to={card.to}
              className="group nm-interactive rounded-xl border border-nm-border bg-nm-bg-card p-4 flex flex-col justify-between gap-3"
            >
              <div className="space-y-2">
                <div className="flex items-center gap-2">
                  {card.icon}
                  <h3 className="text-sm font-semibold text-nm-text-primary group-hover:text-nm-green transition-colors">
                    {card.title}
                  </h3>
                </div>
                <p className="text-xs leading-relaxed text-nm-text-secondary">
                  {card.description}
                </p>
              </div>
              <div className="inline-flex items-center gap-1 text-[11px] font-medium text-nm-text-muted group-hover:text-nm-text-primary">
                <span>Open module</span>
                <ArrowRight className="h-3 w-3" aria-hidden="true" />
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* 3. Founder & Developer */}
      <section
        aria-labelledby="founder-heading"
        className="rounded-xl border border-nm-border bg-nm-bg-card p-5 sm:p-6 space-y-3"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle pb-3">
          <h2
            id="founder-heading"
            className="text-base sm:text-lg font-semibold text-nm-text-primary"
          >
            Founder &amp; Developer
          </h2>
          <Link
            to="/founder"
            className="nm-interactive-subtle inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs font-medium text-nm-green hover:underline"
          >
            <span>View Founder Profile</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>
        <div className="space-y-1.5">
          <div className="text-lg sm:text-xl font-semibold tracking-tight text-nm-text-primary">
            {facts.founder.name}
          </div>
          <div className="text-xs sm:text-sm font-medium text-nm-green">
            {facts.founder.statement}
          </div>
          <p className="max-w-2xl pt-1 text-xs sm:text-[13px] leading-relaxed text-nm-text-secondary">
            {facts.founder.summary}
          </p>
        </div>
      </section>

      {/* 4. Verified MSME Udyam Registration Profile */}
      <section
        aria-labelledby="udyam-registry-heading"
        className="rounded-xl border border-nm-border bg-nm-bg-card p-5 sm:p-6 space-y-5"
      >
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-nm-border-subtle pb-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-nm-green">
              <ShieldCheck className="h-4 w-4" aria-hidden="true" />
              <span>Verified Business Registration</span>
            </div>
            <h2
              id="udyam-registry-heading"
              className="text-lg font-semibold text-nm-text-primary"
            >
              MSME Udyam Registration Profile
            </h2>
          </div>
          <span className="rounded border border-nm-border bg-nm-bg-elevated px-3 py-1 font-mono text-xs font-semibold text-nm-text-primary">
            {facts.udyamRegistrationNumber}
          </span>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Name of Enterprise</dt>
            <dd className="font-semibold text-nm-text-primary">{facts.enterpriseName}</dd>
          </div>
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Udyam Registration Number</dt>
            <dd className="font-mono font-semibold text-nm-green">{facts.udyamRegistrationNumber}</dd>
          </div>
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Enterprise Type &amp; Year</dt>
            <dd className="font-semibold text-nm-text-primary">
              {facts.enterpriseType} ({facts.classificationYear})
            </dd>
          </div>
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Major Activity</dt>
            <dd className="font-semibold text-nm-text-primary">{facts.majorActivity}</dd>
          </div>
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Incorporation &amp; Commencement Date</dt>
            <dd className="font-semibold text-nm-text-primary">{facts.commencementDate}</dd>
          </div>
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Udyam Registration Date</dt>
            <dd className="font-semibold text-nm-text-primary">{facts.udyamRegistrationDate}</dd>
          </div>
          <div className="sm:col-span-2 lg:col-span-3 rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Registered Operational Jurisdiction</dt>
            <dd className="font-medium text-nm-text-primary">
              {facts.registeredLocation.displayLine}
            </dd>
          </div>
        </dl>

        {/* NIC Activity Codes */}
        <div className="space-y-2.5">
          <div className="text-xs font-semibold uppercase tracking-wider text-nm-text-secondary">
            Registered NIC 5-Digit Activity Classification
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {facts.nicCodes.map((nic) => (
              <div
                key={nic.code}
                className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1"
              >
                <div className="font-mono text-xs font-semibold text-nm-blue">
                  NIC {nic.code}
                </div>
                <p className="text-xs leading-relaxed text-nm-text-secondary">
                  {nic.description}
                </p>
              </div>
            ))}
          </div>
        </div>

        {/* Non-SEBI Boundary Clarification */}
        <div className="flex items-start gap-3 rounded-lg border border-nm-amber/35 bg-nm-amber/10 p-4 text-xs leading-relaxed text-nm-text-primary">
          <ShieldAlert className="h-4 w-4 text-nm-amber shrink-0 mt-0.5" aria-hidden="true" />
          <p>{facts.regulatoryBoundaryNote}</p>
        </div>
      </section>

      {/* 4. Data Integrity & Trust Standards */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border border-nm-border bg-nm-bg-card p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-nm-blue">
            <BarChart3 className="h-4 w-4" aria-hidden="true" />
            <span>Data Integrity &amp; Feed Transparency</span>
          </div>
          <p className="text-xs sm:text-[13px] leading-relaxed text-nm-text-secondary">
            Every quote, ratio, NAV, bond DCF yield curve, and institutional holding carries explicit status
            signaling (<span className="font-mono text-nm-text-primary">LIVE</span>,{' '}
            <span className="font-mono text-nm-text-primary">DELAYED</span>,{' '}
            <span className="font-mono text-nm-text-primary">CLOSED</span>,{' '}
            <span className="font-mono text-nm-text-primary">HISTORICAL</span>,{' '}
            <span className="font-mono text-nm-text-primary">CALCULATED</span>, or{' '}
            <span className="font-mono text-nm-text-primary">UNAVAILABLE</span>). Closed market snapshots
            are never mislabeled as live feeds, and missing regulatory disclosures are explicitly marked unavailable
            rather than imputed.
          </p>
          <div className="flex flex-wrap gap-3 pt-1 text-xs">
            <Link to="/editorial-standards" className="text-nm-blue hover:underline font-medium">
              Editorial Standards →
            </Link>
            <Link to="/risk-disclosure" className="text-nm-blue hover:underline font-medium">
              Risk Disclosure →
            </Link>
          </div>
        </div>

        <div className="rounded-xl border border-nm-border bg-nm-bg-card p-5 space-y-3">
          <div className="flex items-center gap-2 text-xs font-mono uppercase tracking-wider text-nm-green">
            <Landmark className="h-4 w-4" aria-hidden="true" />
            <span>Official Contact &amp; Trust Pages</span>
          </div>
          <p className="text-xs sm:text-[13px] leading-relaxed text-nm-text-secondary">
            For data-accuracy corrections, editorial questions, or partnership inquiries, contact the
            NorthMan Analytics team via official electronic mail:
          </p>
          <a
            href={`mailto:${facts.officialEmail}`}
            className="nm-interactive inline-flex items-center gap-2 rounded-lg border border-nm-border bg-nm-bg-elevated px-3.5 py-2 text-xs font-mono text-nm-green"
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{facts.officialEmail}</span>
          </a>
          <div className="flex flex-wrap gap-3 pt-1 text-xs text-nm-text-secondary">
            <Link to="/privacy" className="hover:text-nm-green underline-offset-4 hover:underline">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-nm-green underline-offset-4 hover:underline">
              Terms of Use
            </Link>
            <Link to="/contact" className="hover:text-nm-green underline-offset-4 hover:underline">
              Contact Page
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}
