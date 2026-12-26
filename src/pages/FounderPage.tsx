import React from 'react';
import { Link } from 'react-router-dom';
import {
  ArrowRight,
  Building2,
  Mail,
  ShieldAlert,
  ShieldCheck,
  User,
} from 'lucide-react';
import { NORTHMAN_ORGANIZATION_FACTS } from '../data/aboutNorthManData';

export function FounderPage() {
  const facts = NORTHMAN_ORGANIZATION_FACTS;

  return (
    <div className="mx-auto max-w-4xl space-y-6 pb-10">
      <section className="rounded-xl border border-nm-border bg-nm-bg-card p-6 sm:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 rounded border border-nm-green/30 bg-nm-green/10 px-2.5 py-1 font-mono text-[11px] font-semibold uppercase tracking-wider text-nm-green">
            <User className="h-3.5 w-3.5" aria-hidden="true" />
            Founder Profile
          </span>
          <span className="font-mono text-xs text-nm-text-muted">
            {facts.enterpriseName}
          </span>
        </div>

        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight text-nm-text-primary text-balance">
          {facts.founder.name}
        </h1>

        <p className="text-base sm:text-lg font-medium text-nm-green">
          {facts.founder.statement}
        </p>

        <p className="max-w-2xl text-sm sm:text-[15px] leading-relaxed text-nm-text-secondary">
          {facts.founder.summary}
        </p>

        <div className="flex flex-wrap gap-2.5 pt-2">
          <Link
            to="/about"
            className="nm-interactive inline-flex items-center gap-1.5 rounded-lg border border-nm-green/40 bg-nm-green/10 px-3.5 py-2 text-xs font-medium text-nm-green"
          >
            <Building2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>About NorthMan Analytics</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
          <a
            href={`mailto:${facts.officialEmail}`}
            className="nm-interactive inline-flex items-center gap-1.5 rounded-lg border border-nm-border bg-nm-bg-elevated px-3.5 py-2 font-mono text-xs text-nm-text-primary"
          >
            <Mail className="h-3.5 w-3.5 text-nm-green" aria-hidden="true" />
            <span>{facts.officialEmail}</span>
          </a>
        </div>
      </section>

      <section
        aria-labelledby="verified-founder-facts"
        className="rounded-xl border border-nm-border bg-nm-bg-card p-5 sm:p-6 space-y-4"
      >
        <div className="flex items-center gap-2 border-b border-nm-border-subtle pb-3">
          <ShieldCheck className="h-4 w-4 text-nm-green" aria-hidden="true" />
          <h2
            id="verified-founder-facts"
            className="text-base font-semibold text-nm-text-primary"
          >
            Verified Facts
          </h2>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-xs">
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Founder</dt>
            <dd className="font-semibold text-nm-text-primary">{facts.founder.name}</dd>
          </div>
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Role</dt>
            <dd className="font-semibold text-nm-text-primary">{facts.founder.role}</dd>
          </div>
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Platform / Enterprise</dt>
            <dd className="font-semibold text-nm-text-primary">{facts.enterpriseName}</dd>
          </div>
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Official Website</dt>
            <dd className="font-mono font-semibold text-nm-green">
              <a
                href={facts.websiteUrl}
                className="hover:underline"
              >
                {facts.websiteUrl}
              </a>
            </dd>
          </div>
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Commencement Date</dt>
            <dd className="font-semibold text-nm-text-primary">{facts.commencementDate}</dd>
          </div>
          <div className="rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">MSME Udyam Registration</dt>
            <dd className="font-mono font-semibold text-nm-text-primary">
              {facts.udyamRegistrationNumber}
            </dd>
          </div>
          <div className="sm:col-span-2 rounded-lg border border-nm-border-subtle bg-nm-bg-elevated p-3.5 space-y-1">
            <dt className="text-nm-text-muted">Registered Operational Jurisdiction</dt>
            <dd className="font-medium text-nm-text-primary">
              {facts.registeredLocation.displayLine}
            </dd>
          </div>
        </dl>

        <div className="flex items-start gap-3 rounded-lg border border-nm-amber/35 bg-nm-amber/10 p-4 text-xs leading-relaxed text-nm-text-primary">
          <ShieldAlert className="h-4 w-4 text-nm-amber shrink-0 mt-0.5" aria-hidden="true" />
          <p>{facts.regulatoryBoundaryNote}</p>
        </div>
      </section>

      <section className="rounded-xl border border-nm-border bg-nm-bg-card p-5 space-y-3">
        <h2 className="text-sm font-semibold text-nm-text-primary">
          Explore NorthMan Analytics
        </h2>
        <div className="flex flex-wrap gap-2.5 text-xs">
          <Link
            to="/"
            className="nm-interactive rounded-lg border border-nm-border-subtle bg-nm-bg-elevated px-3 py-2 text-nm-text-primary"
          >
            Terminal Overview
          </Link>
          <Link
            to="/about"
            className="nm-interactive rounded-lg border border-nm-border-subtle bg-nm-bg-elevated px-3 py-2 text-nm-text-primary"
          >
            About NorthMan
          </Link>
          <Link
            to="/methodology"
            className="nm-interactive rounded-lg border border-nm-border-subtle bg-nm-bg-elevated px-3 py-2 text-nm-text-primary"
          >
            Methodology
          </Link>
          <Link
            to="/editorial-standards"
            className="nm-interactive rounded-lg border border-nm-border-subtle bg-nm-bg-elevated px-3 py-2 text-nm-text-primary"
          >
            Editorial Standards
          </Link>
          <Link
            to="/contact"
            className="nm-interactive rounded-lg border border-nm-border-subtle bg-nm-bg-elevated px-3 py-2 text-nm-text-primary"
          >
            Contact
          </Link>
        </div>
      </section>
    </div>
  );
}
