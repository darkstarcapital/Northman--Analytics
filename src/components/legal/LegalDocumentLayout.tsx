import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, ChevronDown, ChevronRight, Mail, Printer } from 'lucide-react';
import { NORTHMAN_ORGANIZATION_FACTS } from '../../data/aboutNorthManData';
import { LEGAL_DOC_NAV_LINKS } from '../../data/legalDocuments';

export interface LegalSectionItem {
  id: string;
  number: string;
  title: string;
  paragraphs?: string[];
  bullets?: string[];
  table?: {
    headers: string[];
    rows: string[][];
  };
  note?: string;
}

interface LegalDocumentLayoutProps {
  breadcrumbLabel: string;
  categoryLabel: string;
  title: string;
  effectiveDate?: string;
  lastUpdated?: string;
  intro: string;
  sections?: LegalSectionItem[];
  currentPath: string;
  children?: React.ReactNode;
}

function LegalLightLogo() {
  return (
    <Link
      to="/"
      className="inline-flex items-center gap-2.5 text-[#0F172A] hover:opacity-85 transition-opacity"
      aria-label="NorthMan Analytics Home"
    >
      <span className="inline-flex h-8 w-8 items-center justify-center rounded-md border border-[#CBD5E1] bg-[#0F172A] shrink-0">
        <svg viewBox="0 0 24 24" className="h-4.5 w-4.5" fill="none" aria-hidden="true">
          <path
            d="M4 17L9.5 11.5L13.5 15L20 7.5"
            stroke="#00C47D"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M15 7.5H20V12.5"
            stroke="#00C47D"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="leading-none">
        <span className="block text-[14px] font-bold tracking-tight text-[#0F172A]">
          North<span className="text-[#059669]">Man</span>
        </span>
        <span className="block text-[9.5px] font-semibold uppercase tracking-[0.14em] text-[#475569] mt-0.5">
          Analytics
        </span>
      </span>
    </Link>
  );
}

/**
 * Dedicated white / warm-white document-reading layout for all NorthMan legal
 * and governance pages. Intentionally immune to the terminal's dark theme so
 * legal disclosures always read with institutional clarity and print cleanly.
 */
export function LegalDocumentLayout({
  breadcrumbLabel,
  categoryLabel,
  title,
  effectiveDate = '20 December 2026',
  lastUpdated = '20 December 2026',
  intro,
  sections = [],
  currentPath,
  children,
}: LegalDocumentLayoutProps) {
  const [mobileTocOpen, setMobileTocOpen] = useState(false);
  const facts = NORTHMAN_ORGANIZATION_FACTS;

  return (
    <div
      className="nm-legal-document min-h-screen w-full bg-[#FAF9F6] text-[#1E293B]"
      style={{ colorScheme: 'light' }}
      data-testid="legal-document-shell"
    >
      {/* Top Corporate Header Bar */}
      <header className="nm-legal-no-print sticky top-0 z-30 border-b border-[#E2E8F0] bg-white/95 backdrop-blur-sm">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <LegalLightLogo />
          <div className="flex items-center gap-3 sm:gap-5 text-[13px]">
            <Link
              to="/legal"
              className="hidden sm:inline-block font-medium text-[#475569] hover:text-[#0F172A] transition-colors"
            >
              Legal Center
            </Link>
            <button
              type="button"
              onClick={() => window.print()}
              className="hidden md:inline-flex items-center gap-1.5 rounded-md border border-[#CBD5E1] bg-white px-2.5 py-1.5 text-[12px] font-medium text-[#334155] hover:bg-[#F8FAFC] cursor-pointer transition-colors"
            >
              <Printer className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Print</span>
            </button>
            <Link
              to="/"
              className="inline-flex items-center gap-1.5 rounded-md border border-[#0F172A] bg-[#0F172A] px-3 py-1.5 text-[12px] font-medium text-white hover:bg-[#1E293B] transition-colors"
            >
              <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Back to Terminal</span>
            </Link>
          </div>
        </div>
      </header>

      {/* Main White Paper Sheet */}
      <main className="mx-auto max-w-6xl px-5 sm:px-8 py-8 sm:py-12">
        {/* Breadcrumb */}
        <nav
          aria-label="Breadcrumb"
          className="nm-legal-no-print mb-6 flex flex-wrap items-center gap-1.5 text-[12.5px] text-[#64748B]"
        >
          <Link to="/" className="hover:text-[#0F172A] transition-colors">
            Home
          </Link>
          <ChevronRight className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
          <Link to="/legal" className="hover:text-[#0F172A] transition-colors">
            Legal &amp; Governance
          </Link>
          {currentPath !== '/legal' && (
            <>
              <ChevronRight className="h-3.5 w-3.5 text-[#94A3B8]" aria-hidden="true" />
              <span className="text-[#0F172A] font-medium">{breadcrumbLabel}</span>
            </>
          )}
        </nav>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-start">
          {/* Desktop Sticky Table of Contents */}
          {sections.length > 0 && (
            <aside className="nm-legal-no-print hidden lg:block lg:col-span-3 lg:sticky lg:top-24">
              <div className="border-l-2 border-[#E2E8F0] pl-4 space-y-4">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
                  On This Page
                </div>
                <ol className="space-y-2 text-[13px] leading-snug">
                  {sections.map((sec) => (
                    <li key={sec.id}>
                      <a
                        href={`#${sec.id}`}
                        className="block text-[#475569] hover:text-[#0F172A] transition-colors"
                      >
                        <span className="text-[#94A3B8] mr-1.5 font-mono text-[11px]">
                          {sec.number}.
                        </span>
                        {sec.title}
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            </aside>
          )}

          {/* Document Body */}
          <article
            className={
              sections.length > 0
                ? 'lg:col-span-9 rounded-lg border border-[#E2E8F0] bg-white px-6 py-8 sm:px-10 sm:py-12 shadow-[0_1px_3px_rgba(15,23,42,0.04)]'
                : 'lg:col-span-12 rounded-lg border border-[#E2E8F0] bg-white px-6 py-8 sm:px-10 sm:py-12 shadow-[0_1px_3px_rgba(15,23,42,0.04)]'
            }
          >
            {/* Title Block */}
            <header className="border-b border-[#E2E8F0] pb-6 mb-8 space-y-3">
              <div className="text-[11.5px] font-semibold uppercase tracking-[0.14em] text-[#059669]">
                {categoryLabel}
              </div>
              <h1 className="text-[28px] sm:text-[34px] font-bold tracking-tight leading-[1.18] text-[#0F172A]">
                {title}
              </h1>
              <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-[13px] text-[#64748B] pt-1">
                <span>
                  <strong className="font-medium text-[#334155]">Effective Date:</strong>{' '}
                  {effectiveDate}
                </span>
                <span>
                  <strong className="font-medium text-[#334155]">Last Updated:</strong>{' '}
                  {lastUpdated}
                </span>
                <span>
                  <strong className="font-medium text-[#334155]">Udyam Reg:</strong>{' '}
                  <span className="font-mono text-[12px]">{facts.udyamRegistrationNumber}</span>
                </span>
              </div>
              <p className="pt-2 text-[15px] sm:text-[16px] leading-[1.68] text-[#334155] max-w-[72ch]">
                {intro}
              </p>
            </header>

            {/* Mobile Collapsible TOC */}
            {sections.length > 0 && (
              <div className="nm-legal-no-print lg:hidden mb-8 rounded-md border border-[#E2E8F0] bg-[#F8FAFC]">
                <button
                  type="button"
                  onClick={() => setMobileTocOpen((v) => !v)}
                  className="flex w-full items-center justify-between px-4 py-3 text-[13px] font-semibold text-[#0F172A] cursor-pointer"
                >
                  <span>Contents ({sections.length} sections)</span>
                  <ChevronDown
                    className={`h-4 w-4 text-[#64748B] transition-transform ${mobileTocOpen ? 'rotate-180' : ''}`}
                    aria-hidden="true"
                  />
                </button>
                {mobileTocOpen && (
                  <ol className="border-t border-[#E2E8F0] px-4 py-3 space-y-2 text-[13px]">
                    {sections.map((sec) => (
                      <li key={sec.id}>
                        <a
                          href={`#${sec.id}`}
                          onClick={() => setMobileTocOpen(false)}
                          className="block text-[#334155] hover:text-[#0F172A]"
                        >
                          <span className="text-[#94A3B8] mr-1.5 font-mono text-[11px]">
                            {sec.number}.
                          </span>
                          {sec.title}
                        </a>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            )}

            {/* Structured Numbered Sections */}
            {sections.length > 0 && (
              <div className="space-y-9 max-w-[74ch]">
                {sections.map((sec) => (
                  <section
                    key={sec.id}
                    id={sec.id}
                    className="scroll-mt-24 space-y-3.5"
                  >
                    <h2 className="text-[19px] sm:text-[21px] font-semibold tracking-tight text-[#0F172A] leading-snug">
                      <span className="text-[#64748B] font-mono text-[15px] mr-2">
                        {sec.number}.
                      </span>
                      {sec.title}
                    </h2>

                    {sec.paragraphs?.map((p, idx) => (
                      <p
                        key={idx}
                        className="text-[15px] leading-[1.72] text-[#334155]"
                      >
                        {p}
                      </p>
                    ))}

                    {sec.bullets && sec.bullets.length > 0 && (
                      <ul className="list-disc pl-5 space-y-2 text-[14.5px] leading-[1.68] text-[#334155]">
                        {sec.bullets.map((b, idx) => (
                          <li key={idx}>{b}</li>
                        ))}
                      </ul>
                    )}

                    {sec.table && (
                      <div className="overflow-x-auto pt-1">
                        <table className="w-full border-collapse border border-[#CBD5E1] text-left text-[13.5px]">
                          <thead className="bg-[#F1F5F9]">
                            <tr>
                              {sec.table.headers.map((h) => (
                                <th
                                  key={h}
                                  className="border border-[#CBD5E1] px-3.5 py-2.5 font-semibold text-[#0F172A] whitespace-nowrap"
                                >
                                  {h}
                                </th>
                              ))}
                            </tr>
                          </thead>
                          <tbody>
                            {sec.table.rows.map((row, rIdx) => (
                              <tr key={rIdx} className={rIdx % 2 === 1 ? 'bg-[#F8FAFC]' : 'bg-white'}>
                                {row.map((cell, cIdx) => (
                                  <td
                                    key={cIdx}
                                    className="border border-[#CBD5E1] px-3.5 py-2.5 align-top text-[#334155] leading-relaxed"
                                  >
                                    {cell}
                                  </td>
                                ))}
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}

                    {sec.note && (
                      <div className="rounded-md border-l-4 border-[#059669] bg-[#F8FAFC] px-4 py-3 text-[13.5px] leading-[1.62] text-[#334155]">
                        {sec.note}
                      </div>
                    )}
                  </section>
                ))}
              </div>
            )}

            {/* Custom Content (for Legal Center Hub / Contact) */}
            {children}

            {/* Standard Contact & Related Documents Footer inside Document */}
            <footer className="mt-12 border-t border-[#E2E8F0] pt-8 space-y-6">
              <div className="rounded-md border border-[#E2E8F0] bg-[#F8FAFC] p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="text-[13px] font-semibold text-[#0F172A]">
                    Questions or Governance Inquiries
                  </div>
                  <p className="text-[13px] text-[#475569]">
                    NorthMan Analytics · {facts.registeredLocation.displayLine}
                  </p>
                </div>
                <a
                  href={`mailto:${facts.officialEmail}`}
                  className="inline-flex items-center gap-2 rounded-md border border-[#CBD5E1] bg-white px-3.5 py-2 text-[13px] font-medium text-[#0F172A] hover:border-[#0F172A] transition-colors shrink-0"
                >
                  <Mail className="h-4 w-4 text-[#059669]" aria-hidden="true" />
                  <span>{facts.officialEmail}</span>
                </a>
              </div>

              <div className="nm-legal-no-print space-y-2.5">
                <div className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[#64748B]">
                  Legal &amp; Governance Documents
                </div>
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-[13px]">
                  {LEGAL_DOC_NAV_LINKS.map((item) => (
                    <Link
                      key={item.to}
                      to={item.to}
                      className={
                        currentPath === item.to
                          ? 'font-semibold text-[#059669] underline underline-offset-4'
                          : 'text-[#475569] hover:text-[#0F172A] transition-colors'
                      }
                    >
                      {item.label}
                    </Link>
                  ))}
                </div>
              </div>
            </footer>
          </article>
        </div>
      </main>

      {/* Bottom Legal Document Footer */}
      <footer className="nm-legal-no-print border-t border-[#E2E8F0] bg-white mt-12">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-5 sm:px-8 py-6 text-[12px] text-[#64748B]">
          <span>
            &copy; 2026 NorthMan Analytics · MSME Udyam Reg: {facts.udyamRegistrationNumber}
          </span>
          <span>Clarity. Intelligence. Execution.</span>
        </div>
      </footer>
    </div>
  );
}
