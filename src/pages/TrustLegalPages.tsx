import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, BookOpen, FileText, Lock, Mail, Scale, ShieldAlert } from 'lucide-react';
import { NORTHMAN_ORGANIZATION_FACTS } from '../data/aboutNorthManData';

function TrustShell({
  badge,
  title,
  subtitle,
  icon,
  children,
}: {
  badge: string;
  title: string;
  subtitle: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="mx-auto max-w-4xl space-y-5 pb-10">
      <Link
        to="/about"
        className="inline-flex items-center gap-1.5 text-xs font-mono text-nm-text-secondary hover:text-nm-green transition-colors"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Back to About NorthMan Analytics</span>
      </Link>

      <header className="rounded-xl border border-nm-border bg-nm-bg-card p-6 space-y-2.5">
        <div className="inline-flex items-center gap-1.5 text-xs font-mono uppercase tracking-wider text-nm-green">
          {icon}
          <span>{badge}</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-nm-text-primary">{title}</h1>
        <p className="text-xs sm:text-sm text-nm-text-secondary leading-relaxed">{subtitle}</p>
      </header>

      <div className="rounded-xl border border-nm-border bg-nm-bg-card p-6 space-y-5 text-xs sm:text-[13.5px] leading-relaxed text-nm-text-secondary">
        {children}
      </div>
    </div>
  );
}

export function ContactPage() {
  const facts = NORTHMAN_ORGANIZATION_FACTS;
  return (
    <TrustShell
      badge="Official Contact"
      title="Contact NorthMan Analytics"
      subtitle="Verified electronic contact channel and MSME operational jurisdiction."
      icon={<Mail className="h-4 w-4" aria-hidden="true" />}
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-4 space-y-2">
          <div className="text-xs font-semibold text-nm-text-primary">Official Email</div>
          <a
            href={`mailto:${facts.officialEmail}`}
            className="inline-flex items-center gap-1.5 font-mono text-xs text-nm-green hover:underline break-all"
          >
            <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span>{facts.officialEmail}</span>
          </a>
          <p className="text-xs text-nm-text-muted">
            Use this address for data verification queries, editorial corrections, and platform support.
          </p>
        </div>

        <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-4 space-y-2">
          <div className="text-xs font-semibold text-nm-text-primary">Registered Location</div>
          <p className="text-xs text-nm-text-primary font-medium">
            {facts.registeredLocation.displayLine}
          </p>
          <p className="text-xs font-mono text-nm-text-muted">
            URN: {facts.udyamRegistrationNumber}
          </p>
        </div>
      </div>

      <p className="text-xs text-nm-text-muted">
        NorthMan Analytics does not solicit client funds, provide personalized portfolio management, or
        offer brokerage onboarding.
      </p>
    </TrustShell>
  );
}

export function PrivacyPolicyPage() {
  return (
    <TrustShell
      badge="Privacy & Data Protection"
      title="Privacy Policy"
      subtitle="How NorthMan Analytics treats guest research sessions, browser storage, and optional Google Sign-In workspaces."
      icon={<Lock className="h-4 w-4" aria-hidden="true" />}
    >
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">1. Guest Research &amp; Local Preferences</h2>
        <p>
          Public market research, asset intelligence, learning lessons, and Sector Indices operate without
          requiring an account. Browser local storage is used strictly to remember your theme choice
          (Dark, Light, or System), watchlist items, and guest NorthMan AI thread identifier.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">2. Optional Google Sign-In &amp; Paper Trading</h2>
        <p>
          When you voluntarily sign in with Google for Paper Trading or theme/preference synchronization,
          authentication tokens and workspace records are isolated per user UID in Firebase Authentication /
          Firestore and the Paper Trading database.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">3. Data Deletion &amp; Contact</h2>
        <p>
          Signed-in users can delete Paper Trading accounts and conversation threads directly within settings.
          Formal privacy compliance contact details beyond{' '}
          <span className="font-mono text-nm-text-primary">northmananalytics@gmail.com</span> are marked
          [Owner Review Required] before publication of any statutory Grievance Officer schedule.
        </p>
      </section>
    </TrustShell>
  );
}

export function TermsPage() {
  return (
    <TrustShell
      badge="Platform Governance"
      title="Terms of Use"
      subtitle="Conditions governing informational use of NorthMan Analytics and its isolated simulator tools."
      icon={<Scale className="h-4 w-4" aria-hidden="true" />}
    >
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">1. Informational &amp; Educational Scope</h2>
        <p>
          NorthMan Analytics provides financial telemetry, structured calculators, RiskRay framework diagnostics,
          educational videos, and AI research synthesis strictly for informational and educational study. Nothing
          published on this platform constitutes personalized investment advice, buy/sell recommendations, or
          tax/legal counsel.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">2. Paper Trading Simulator</h2>
        <p>
          NorthMan Paper Trading operates exclusively on virtual capital. Simulated fills, margin balances, and
          journal statistics involve zero real-money execution and do not guarantee equivalent live brokerage liquidity.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">3. Governing Terms</h2>
        <p>
          Specific commercial licensing clauses and formal arbitration venue wording remain [Owner Review Required]
          prior to commercial enterprise subscriptions.
        </p>
      </section>
    </TrustShell>
  );
}

export function RiskDisclosurePage() {
  return (
    <TrustShell
      badge="Important Notice"
      title="Risk Disclosure"
      subtitle="Market volatility, feed latency boundaries, and regulatory classification clarity."
      icon={<ShieldAlert className="h-4 w-4" aria-hidden="true" />}
    >
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">1. Regulatory Classification</h2>
        <p>{NORTHMAN_ORGANIZATION_FACTS.regulatoryBoundaryNote}</p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">2. Market &amp; Fixed-Income Risks</h2>
        <p>
          Equities, mutual funds, ETFs, and debt instruments carry capital, liquidity, credit-spread, and
          interest-rate duration risks. Historical volatility or past scheme returns do not assure future results.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">3. Feed Status &amp; Offline Caching</h2>
        <p>
          Quotes may reflect delayed public exchange feeds or prior market-close snapshots depending on exchange
          hours and connectivity. Cached PWA pages display an offline indicator and must never be treated as
          real-time trading prices.
        </p>
      </section>
    </TrustShell>
  );
}

export function MethodologyPage() {
  return (
    <TrustShell
      badge="Quantitative Architecture"
      title="Research & Calculation Methodology"
      subtitle="Transparent formulas, deterministic engines, and benchmark constructions across NorthMan Analytics."
      icon={<FileText className="h-4 w-4" aria-hidden="true" />}
    >
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">1. NorthMan Proprietary Indices</h2>
        <p>
          Defense, Bank, and IT benchmarks track curated NSE-listed sector constituents with transparent weightings,
          aggregate valuation ratios, and market-status annotations.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">2. Fixed Income &amp; Bond DCF Engine</h2>
        <p>
          Debt valuations discount exact remaining coupon and principal cashflows using ACT/365, ACT/ACT, or 30/360
          day-count conventions to compute YTM, Macaulay/Modified Duration, Convexity, DV01, and ±50/±100 bps shock tables.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">3. NorthMan AI Verification Workflow</h2>
        <p>
          NorthMan AI routes security lookups through deterministic backend analytical tools before synthesis, separates
          fundamentals from technical momentum, and explicitly labels unavailable disclosures.
        </p>
      </section>
    </TrustShell>
  );
}

export function EditorialStandardsPage() {
  return (
    <TrustShell
      badge="Transparency & Accuracy"
      title="Editorial & Data Integrity Standards"
      subtitle="Principles governing data sourcing, citation, and zero fabrication across NorthMan Analytics."
      icon={<BookOpen className="h-4 w-4" aria-hidden="true" />}
    >
      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">1. Zero Fabricated Market Figures</h2>
        <p>
          Missing fundamentals, institutional holdings, credit ratings, or intraday iNAV values are marked UNAVAILABLE
          rather than substituted with estimates or zeros.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">2. Clear Status Taxonomy</h2>
        <p>
          Every widget communicates data freshness honestly (LIVE, DELAYED, CLOSED, HISTORICAL, DISCLOSED, CALCULATED,
          ESTIMATED) alongside observation dates.
        </p>
      </section>

      <section className="space-y-2">
        <h2 className="text-sm font-semibold text-nm-text-primary">3. Illustrative Educational Examples</h2>
        <p>
          Every worked calculation inside the Learning Academy is explicitly labeled as an illustrative example rather
          than live issuer performance.
        </p>
      </section>
    </TrustShell>
  );
}
