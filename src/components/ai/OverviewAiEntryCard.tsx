import React, { useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowRight, Search, Sparkles } from 'lucide-react';
import { cn } from '../../utils/cn';

interface Props {
  compact?: boolean;
  className?: string;
}

const SUGGESTED_ACTIONS = [
  {
    label: 'Analyse a Stock',
    prompt: "Analyse HAL's business, financial performance, valuation and key risks.",
  },
  {
    label: "Explain Today's Market",
    prompt: "What is driving today's movement in the Indian stock market?",
  },
  {
    label: 'Compare Investments',
    prompt: 'Compare TCS and Infosys across fundamentals, growth, ROE/ROCE and valuation.',
  },
] as const;

export function OverviewAiEntryCard({ compact = false, className }: Props) {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  const launchAi = (promptText?: string) => {
    const clean = (promptText ?? query).trim();
    if (!clean) {
      navigate('/ai');
      return;
    }
    navigate('/ai', {
      state: {
        autoPrompt: clean,
        freshThread: true,
      },
    });
  };

  return (
    <section
      aria-label="NorthMan AI research assistant"
      className={cn(
        'rounded-xl border border-nm-border-subtle bg-nm-bg-card transition-colors hover:border-nm-border',
        compact ? 'p-3.5 space-y-2.5' : 'p-5 space-y-3.5',
        className
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="space-y-0.5">
          <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] sm:text-xs">
            <Sparkles className="h-3.5 w-3.5 text-nm-green shrink-0" aria-hidden="true" />
            <span className="font-semibold tracking-tight text-nm-text-primary">NorthMan AI</span>
            <span className="text-nm-text-muted" aria-hidden="true">
              ·
            </span>
            <span className="text-nm-text-secondary">Your Financial Intelligence Analyst</span>
          </div>
          <h2 className="text-[14.5px] sm:text-base font-semibold tracking-tight text-nm-text-primary">
            Have a question about the market?
          </h2>
        </div>

        {!compact && (
          <Link
            to="/ai"
            className="inline-flex items-center gap-1 text-xs font-medium text-nm-blue hover:underline transition-colors whitespace-nowrap"
          >
            <span>Open AI workspace</span>
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          launchAi();
        }}
        className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
      >
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-nm-text-muted"
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Ask anything about stocks, companies, indices, funds..."
            aria-label="Ask NorthMan AI"
            className="w-full min-h-[42px] sm:min-h-[44px] rounded-lg border border-nm-border bg-nm-bg-secondary pl-9 pr-3 py-2 text-[13px] sm:text-[13.5px] text-nm-text-primary placeholder:text-nm-text-muted focus:border-nm-blue focus:outline-hidden"
          />
        </div>

        <button
          type="submit"
          className="inline-flex min-h-[42px] sm:min-h-[44px] items-center justify-center gap-1.5 rounded-lg bg-nm-green px-4 sm:px-5 py-2 text-[13px] font-semibold text-white hover:opacity-90 transition-opacity cursor-pointer shrink-0 whitespace-nowrap"
        >
          <span>Ask AI</span>
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-1.5 sm:gap-2 pt-0.5">
        <span className="text-[11px] text-nm-text-muted mr-0.5">Quick prompts:</span>
        {SUGGESTED_ACTIONS.map((action) => (
          <button
            key={action.label}
            type="button"
            onClick={() => launchAi(action.prompt)}
            className="inline-flex items-center gap-1 rounded-lg border border-nm-border-subtle bg-nm-bg-elevated px-2.5 py-1.5 text-[11.5px] sm:text-xs text-nm-text-secondary hover:border-nm-border hover:bg-nm-bg-hover hover:text-nm-text-primary transition-colors cursor-pointer"
          >
            <span>{action.label}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
