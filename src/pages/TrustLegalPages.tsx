import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, Mail } from 'lucide-react';
import { NORTHMAN_ORGANIZATION_FACTS } from '../data/aboutNorthManData';
import { LegalDocumentLayout } from '../components/legal/LegalDocumentLayout';
import {
  AI_DISCLOSURE_SECTIONS,
  COOKIES_STORAGE_SECTIONS,
  LEGAL_DOC_NAV_LINKS,
  LEGAL_EFFECTIVE_DATE,
  MARKET_DATA_SECTIONS,
  PRIVACY_POLICY_SECTIONS,
  PRIVACY_RIGHTS_SECTIONS,
  RISK_DISCLOSURE_SECTIONS,
  TERMS_OF_USE_SECTIONS,
} from '../data/legalDocuments';

export function LegalCenterPage() {
  const docs = LEGAL_DOC_NAV_LINKS.filter((d) => d.to !== '/legal');
  return (
    <LegalDocumentLayout
      breadcrumbLabel="Legal & Governance"
      categoryLabel="NorthMan Governance"
      title="Legal & Governance Center"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      lastUpdated={LEGAL_EFFECTIVE_DATE}
      intro="Authoritative legal policies, privacy disclosures, risk notices, browser storage details, and third-party data boundaries governing NorthMan Analytics."
      currentPath="/legal"
    >
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
        {docs.map((doc) => (
          <Link
            key={doc.to}
            to={doc.to}
            className="group rounded-md border border-[#E2E8F0] bg-[#FAF9F6] p-5 hover:border-[#0F172A] hover:bg-white transition-colors space-y-2"
          >
            <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#059669]">
              {doc.category}
            </div>
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[17px] font-semibold text-[#0F172A] leading-snug">
                {doc.label}
              </h2>
              <ArrowRight
                className="h-4 w-4 text-[#64748B] group-hover:text-[#0F172A] shrink-0 transition-colors"
                aria-hidden="true"
              />
            </div>
            <p className="text-[13.5px] leading-relaxed text-[#475569]">{doc.summary}</p>
          </Link>
        ))}
      </div>

      <div className="mt-8 border-t border-[#E2E8F0] pt-6 grid grid-cols-1 sm:grid-cols-3 gap-4 text-[13.5px]">
        <Link
          to="/methodology"
          className="rounded-md border border-[#E2E8F0] bg-white p-4 hover:border-[#0F172A] transition-colors"
        >
          <div className="font-semibold text-[#0F172A]">Research Methodology</div>
          <p className="mt-1 text-[12.5px] text-[#475569]">
            Formulas, bond DCF conventions, and RiskRay structure.
          </p>
        </Link>
        <Link
          to="/editorial-standards"
          className="rounded-md border border-[#E2E8F0] bg-white p-4 hover:border-[#0F172A] transition-colors"
        >
          <div className="font-semibold text-[#0F172A]">Editorial Standards</div>
          <p className="mt-1 text-[12.5px] text-[#475569]">
            Data freshness taxonomy and zero-fabrication rules.
          </p>
        </Link>
        <Link
          to="/contact"
          className="rounded-md border border-[#E2E8F0] bg-white p-4 hover:border-[#0F172A] transition-colors"
        >
          <div className="font-semibold text-[#0F172A]">Official Contact</div>
          <p className="mt-1 text-[12.5px] text-[#475569]">
            Verified email channel and MSME registration details.
          </p>
        </Link>
      </div>
    </LegalDocumentLayout>
  );
}

export function TermsPage() {
  return (
    <LegalDocumentLayout
      breadcrumbLabel="Terms of Use"
      categoryLabel="Platform Governance"
      title="Terms of Use"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      lastUpdated={LEGAL_EFFECTIVE_DATE}
      intro="These Terms of Use define the rules, informational boundaries, account responsibilities, simulator limits, and legal framework governing access to NorthMan Analytics."
      sections={TERMS_OF_USE_SECTIONS}
      currentPath="/terms"
    />
  );
}

export function PrivacyPolicyPage() {
  return (
    <LegalDocumentLayout
      breadcrumbLabel="Privacy Policy"
      categoryLabel="Data Protection"
      title="Privacy Policy"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      lastUpdated={LEGAL_EFFECTIVE_DATE}
      intro="This policy describes exactly what information NorthMan Analytics handles across public guest browsing, NorthMan AI prompts, optional Google Sign-In, and Paper Trading workspaces — without hiding behind vague boilerplate."
      sections={PRIVACY_POLICY_SECTIONS}
      currentPath="/privacy"
    />
  );
}

export function RiskDisclosurePage() {
  return (
    <LegalDocumentLayout
      breadcrumbLabel="Risk Disclosure"
      categoryLabel="Financial Information & Risk Disclaimer"
      title="Financial Information & Risk Disclaimer"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      lastUpdated={LEGAL_EFFECTIVE_DATE}
      intro="Important notice explaining market risks, non-advisory regulatory boundaries, delayed or cached feeds, analytical formula limits, AI synthesis risks, and Paper Trading simulation constraints."
      sections={RISK_DISCLOSURE_SECTIONS}
      currentPath="/risk-disclosure"
    />
  );
}

export function AiDisclosurePage() {
  return (
    <LegalDocumentLayout
      breadcrumbLabel="AI Disclosure"
      categoryLabel="Automated Systems"
      title="AI Use & Limitations Disclosure"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      lastUpdated={LEGAL_EFFECTIVE_DATE}
      intro="How NorthMan AI processes financial research queries across free-tier language models, how deterministic Data Assist operates during outages, and what limitations users should keep in mind."
      sections={AI_DISCLOSURE_SECTIONS}
      currentPath="/legal/ai-disclosure"
    />
  );
}

export function CookiesPolicyPage() {
  return (
    <LegalDocumentLayout
      breadcrumbLabel="Cookies & Browser Storage"
      categoryLabel="Browser Storage"
      title="Cookies & Browser Storage Policy"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      lastUpdated={LEGAL_EFFECTIVE_DATE}
      intro="A complete, transparent inventory of browser storage, service-worker caches, and authentication SDK storage used by NorthMan Analytics. NorthMan sets zero tracking or advertising cookies."
      sections={COOKIES_STORAGE_SECTIONS}
      currentPath="/legal/cookies"
    />
  );
}

export function MarketDataNoticePage() {
  return (
    <LegalDocumentLayout
      breadcrumbLabel="Market Data Notice"
      categoryLabel="Third-Party Information"
      title="Market Data & Third-Party Information Notice"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      lastUpdated={LEGAL_EFFECTIVE_DATE}
      intro="Details covering public and third-party financial data sources, freshness labels, exchange non-affiliation, proprietary sector groupings, and news attribution."
      sections={MARKET_DATA_SECTIONS}
      currentPath="/legal/market-data"
    />
  );
}

export function PrivacyRightsPage() {
  return (
    <LegalDocumentLayout
      breadcrumbLabel="Privacy Rights & Grievance"
      categoryLabel="User Rights"
      title="Privacy Rights & Grievance Information"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      lastUpdated={LEGAL_EFFECTIVE_DATE}
      intro="Practical guide showing which data-deletion and export controls are available directly inside NorthMan Analytics today and how to submit privacy or grievance inquiries by email."
      sections={PRIVACY_RIGHTS_SECTIONS}
      currentPath="/legal/privacy-rights"
    />
  );
}

export function ContactPage() {
  const facts = NORTHMAN_ORGANIZATION_FACTS;
  return (
    <LegalDocumentLayout
      breadcrumbLabel="Contact"
      categoryLabel="Official Contact"
      title="Contact NorthMan Analytics"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      lastUpdated={LEGAL_EFFECTIVE_DATE}
      intro="Verified electronic contact channel and MSME operational jurisdiction for platform support, editorial corrections, data inquiries, and legal notices."
      currentPath="/contact"
    >
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
        <div className="rounded-md border border-[#E2E8F0] bg-[#FAF9F6] p-5 space-y-2.5">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B]">
            Official Email
          </div>
          <a
            href={`mailto:${facts.officialEmail}`}
            className="inline-flex items-center gap-2 font-mono text-[14px] font-medium text-[#059669] hover:underline break-all"
          >
            <Mail className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>{facts.officialEmail}</span>
          </a>
          <p className="text-[13.5px] leading-relaxed text-[#475569]">
            Use this address for data verification queries, editorial corrections, privacy notices, and platform support.
          </p>
        </div>

        <div className="rounded-md border border-[#E2E8F0] bg-[#FAF9F6] p-5 space-y-2.5">
          <div className="text-[12px] font-semibold uppercase tracking-wider text-[#64748B]">
            Registered Operational Details
          </div>
          <p className="text-[14px] font-semibold text-[#0F172A]">
            {facts.registeredLocation.displayLine}
          </p>
          <p className="text-[13px] font-mono text-[#475569]">
            MSME Udyam Reg: {facts.udyamRegistrationNumber}
          </p>
          <p className="text-[13px] text-[#475569]">
            Classification: Micro Enterprise (Services · NIC 63121, 63122)
          </p>
        </div>
      </div>

      <p className="mt-6 text-[13.5px] leading-relaxed text-[#475569]">
        NorthMan Analytics does not solicit client funds, provide personalized portfolio management, or offer brokerage onboarding.
      </p>
    </LegalDocumentLayout>
  );
}

export function MethodologyPage() {
  return (
    <LegalDocumentLayout
      breadcrumbLabel="Methodology"
      categoryLabel="Quantitative Architecture"
      title="Research & Calculation Methodology"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      lastUpdated={LEGAL_EFFECTIVE_DATE}
      intro="Transparent overview of formulas, deterministic engines, and benchmark constructions across NorthMan Analytics."
      currentPath="/methodology"
      sections={[
        {
          id: 'indices',
          number: '1',
          title: 'NorthMan Sector Benchmarks',
          paragraphs: [
            'Curated Defense, Bank, and IT views group listed NSE sector constituents with documented weightings, aggregate valuation multiples, and explicit market-status annotations. They are informational thematic views rather than official exchange-traded indices.',
          ],
        },
        {
          id: 'fixed-income',
          number: '2',
          title: 'Fixed Income & Bond DCF Engine',
          paragraphs: [
            'Debt valuations discount remaining coupon and principal cashflows using ACT/365, ACT/ACT, or 30/360 day-count conventions to compute YTM, Macaulay and Modified Duration, Convexity, DV01, and ±50/±100 bps shock tables.',
          ],
        },
        {
          id: 'ai-workflow',
          number: '3',
          title: 'NorthMan AI Verification Workflow',
          paragraphs: [
            'When primary AI services are active, NorthMan AI routes security lookups through deterministic backend analytical tools before synthesis, separates fundamental context from short-term technical momentum, and explicitly flags unavailable disclosures.',
          ],
        },
      ]}
    />
  );
}

export function EditorialStandardsPage() {
  return (
    <LegalDocumentLayout
      breadcrumbLabel="Editorial Standards"
      categoryLabel="Transparency & Accuracy"
      title="Editorial & Data Integrity Standards"
      effectiveDate={LEGAL_EFFECTIVE_DATE}
      lastUpdated={LEGAL_EFFECTIVE_DATE}
      intro="Principles governing data sourcing, freshness attribution, and zero fabrication across NorthMan Analytics."
      currentPath="/editorial-standards"
      sections={[
        {
          id: 'zero-fabrication',
          number: '1',
          title: 'Zero Fabricated Market Figures',
          paragraphs: [
            'Missing fundamentals, institutional holdings, credit ratings, or intraday iNAV values are marked UNAVAILABLE rather than substituted with estimates or zeros.',
          ],
        },
        {
          id: 'status-taxonomy',
          number: '2',
          title: 'Clear Status Taxonomy',
          paragraphs: [
            'Widgets communicate data freshness honestly (LIVE, DELAYED, CLOSED, HISTORICAL, DISCLOSED, CALCULATED, ESTIMATED, UNAVAILABLE) alongside observation dates.',
          ],
        },
        {
          id: 'illustrative-examples',
          number: '3',
          title: 'Illustrative Educational Examples',
          paragraphs: [
            'Every worked calculation inside the Learning Academy is explicitly labeled as an illustrative example rather than live issuer performance.',
          ],
        },
      ]}
    />
  );
}
