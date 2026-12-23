import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Search } from 'lucide-react';
import { IPO_GLOSSARY, type IpoGlossaryItem } from '../../data/ipoEducationData';
import { IpoShellNav } from '../../components/ipo/IpoShellNav';
import { cn } from '../../utils/cn';

const CATEGORIES: Array<'All' | IpoGlossaryItem['category']> = [
  'All',
  'Basics',
  'Issue Structure',
  'Bidding & Allotment',
  'Financials & Valuation',
];

export function IpoLearningPage() {
  const [category, setCategory] = useState<'All' | IpoGlossaryItem['category']>('All');
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return IPO_GLOSSARY.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.term.toLowerCase().includes(q) ||
        item.summary.toLowerCase().includes(q) ||
        item.example.toLowerCase().includes(q) ||
        (item.shortAliases?.some((a) => a.toLowerCase().includes(q)) ?? false)
      );
    });
  }, [category, query]);

  return (
    <div className="space-y-5">
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div className="space-y-1">
          <div className="font-mono text-[10px] uppercase tracking-wider text-nm-blue">
            IPO Intelligence Centre · Plain-English Guides
          </div>
          <h1 className="text-xl sm:text-2xl font-semibold tracking-tight text-nm-text-primary">
            IPO Learning Centre
          </h1>
          <p className="max-w-3xl text-xs sm:text-sm text-nm-text-secondary">
            Concise explanations of {IPO_GLOSSARY.length} core IPO concepts — written for retail investors without removing financial accuracy.
          </p>
        </div>
        <Link
          to="/learning"
          className="inline-flex h-9 items-center gap-1.5 rounded-md border border-nm-border bg-nm-bg-card px-3 text-xs font-medium text-nm-text-primary hover:border-nm-blue shrink-0"
        >
          <BookOpen className="h-3.5 w-3.5 text-nm-blue" />
          <span>Full Learning Academy</span>
          <ArrowRight className="h-3 w-3" />
        </Link>
      </header>

      <IpoShellNav />

      {/* Search & Category Pills */}
      <section className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-3.5 space-y-3">
        <div className="relative max-w-md">
          <Search className="h-3.5 w-3.5 text-nm-text-muted absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search terms (e.g., OFS, P/E, QIB, 5x, Anchor)…"
            className="h-9 w-full rounded-md border border-nm-border bg-nm-bg-secondary pl-8 pr-2.5 text-xs text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          {CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={cn(
                'h-8 rounded-md border px-3 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap',
                category === cat
                  ? 'border-nm-blue/50 bg-nm-blue/10 text-nm-blue'
                  : 'border-nm-border-subtle bg-nm-bg-secondary text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              {cat}
            </button>
          ))}
        </div>
      </section>

      {filtered.length === 0 ? (
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 text-center text-xs text-nm-text-secondary">
          No IPO glossary topics match “{query}”.
        </div>
      ) : (
        <section className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
          {filtered.map((item) => (
            <article
              key={item.id}
              className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 space-y-2.5 flex flex-col justify-between"
            >
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[10px] uppercase tracking-wider text-nm-blue">
                    {item.category}
                  </span>
                </div>
                <h2 className="text-sm font-semibold text-nm-text-primary">{item.term}</h2>
                <p className="text-xs text-nm-text-secondary leading-relaxed">{item.summary}</p>
              </div>
              <div className="space-y-1.5 border-t border-nm-border-subtle pt-2.5 text-[11px]">
                <p className="text-nm-text-secondary leading-relaxed">
                  <span className="font-medium text-nm-text-primary">Example:</span> {item.example}
                </p>
                <p className="text-nm-amber leading-relaxed">
                  <span className="font-medium">Watch out:</span> {item.watchOut}
                </p>
              </div>
            </article>
          ))}
        </section>
      )}
    </div>
  );
}
