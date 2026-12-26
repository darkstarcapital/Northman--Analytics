import React from 'react';
import { Link } from 'react-router-dom';
import { Mail } from 'lucide-react';
import { BrandMark } from '../ui/BrandMark';
import { useTerminalData } from '../../hooks/useTerminalData';

const CONTACT_EMAIL = 'northmananalytics@gmail.com';

const FOOTER_COLUMNS: {
  title: string;
  links: { label: string; to: string; external?: boolean }[];
}[] = [
  {
    title: 'NorthMan & Trust',
    links: [
      { label: 'About NorthMan', to: '/about' },
      { label: 'Founder — Manas Shukla', to: '/founder' },
      { label: 'Methodology', to: '/methodology' },
      { label: 'Editorial Standards', to: '/editorial-standards' },
      { label: 'Risk Disclosure', to: '/risk-disclosure' },
      { label: 'Contact', to: '/contact' },
    ],
  },
  {
    title: 'Markets & Indices',
    links: [
      { label: 'Terminal Overview', to: '/' },
      { label: 'Indian Markets', to: '/markets' },
      { label: 'International Markets', to: '/markets?region=global' },
      { label: 'Market News', to: '/news' },
      { label: 'NorthMan Indices', to: '/indices' },
    ],
  },
  {
    title: 'Research & Multi-Asset',
    links: [
      { label: 'Company Research', to: '/research' },
      { label: 'Asset Intelligence', to: '/asset-intelligence' },
      { label: 'Shark Lens', to: '/shark-lens' },
      { label: 'RiskRay', to: '/riskray' },
      { label: 'Learning Academy', to: '/learning' },
    ],
  },
  {
    title: 'Legal & Governance',
    links: [
      { label: 'Legal Center', to: '/legal' },
      { label: 'Terms of Use', to: '/terms' },
      { label: 'Privacy Policy', to: '/privacy' },
      { label: 'AI Disclosure', to: '/legal/ai-disclosure' },
      { label: 'Cookies & Storage', to: '/legal/cookies' },
      { label: 'Market Data Notice', to: '/legal/market-data' },
      { label: 'Privacy Rights & Grievance', to: '/legal/privacy-rights' },
      { label: 'Settings', to: '/settings' },
    ],
  },
];

export function DesktopFooter() {
  const { lastUpdated } = useTerminalData();
  const parsedYear = new Date(lastUpdated).getUTCFullYear();
  const year = Number.isFinite(parsedYear) ? parsedYear : 2026;

  return (
    <footer
      className="hidden lg:block w-full border-t border-nm-border bg-nm-bg-card text-nm-text-primary"
      aria-label="NorthMan Analytics global footer"
      data-testid="desktop-global-footer"
    >
      <div className="mx-auto w-full max-w-[1600px] px-6 xl:px-8 pt-12 pb-8">
        <div className="grid grid-cols-12 gap-6 xl:gap-8 pb-10">
          {/* Left Section — NorthMan Brand */}
          <div className="col-span-12 lg:col-span-3 xl:col-span-4 space-y-4 pr-2">
            <Link
              to="/"
              className="inline-block rounded focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-nm-green"
            >
              <BrandMark showTagline />
            </Link>

            <p className="max-w-xs text-xs leading-relaxed text-nm-text-secondary">
              Financial research, market intelligence and proprietary analytics.
            </p>

            <div className="pt-2 space-y-1.5">
              <div className="text-xs font-semibold text-nm-text-primary">Contact Us</div>
              <a
                href={`mailto:${CONTACT_EMAIL}`}
                className="inline-flex items-center gap-1.5 text-xs text-nm-text-secondary hover:text-nm-green transition-colors break-all"
              >
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{CONTACT_EMAIL}</span>
              </a>
            </div>
          </div>

          {/* Right Section — 4 Navigation Columns */}
          <div className="col-span-12 lg:col-span-9 xl:col-span-8 grid grid-cols-4 gap-4 xl:gap-6">
            {FOOTER_COLUMNS.map((col) => (
              <div key={col.title} className="min-w-0">
                <h2 className="text-[12px] xl:text-[13px] font-semibold text-nm-text-primary mb-3.5">
                  {col.title}
                </h2>
                <ul className="space-y-2.5">
                  {col.links.map((item) => (
                    <li key={item.label}>
                      {item.external ? (
                        <a
                          href={item.to}
                          className="nm-interactive-subtle inline-block rounded px-0.5 text-xs text-nm-text-secondary hover:text-nm-green"
                        >
                          {item.label}
                        </a>
                      ) : (
                        <Link
                          to={item.to}
                          className="nm-interactive-subtle inline-block rounded px-0.5 text-xs text-nm-text-secondary hover:text-nm-green"
                        >
                          {item.label}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>

        {/* Footer Bottom Row */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-t border-nm-border-subtle pt-6 text-xs text-nm-text-muted">
          <span>
            &copy; {year} NorthMan Analytics · MSME Udyam Reg: UDYAM-MH-17-0267029
          </span>
          <span className="text-[11px] text-nm-text-muted">
            Clarity. Intelligence. Execution.
          </span>
        </div>
      </div>
    </footer>
  );
}
