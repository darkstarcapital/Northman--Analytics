import React from 'react';
import type { StockResearchProfile } from '../../types/equity';
import { LearnTermButton } from '../learning/LearnTermButton';
import { cn } from '../../utils/cn';

export function RatiosDashboard({ ratios }: { ratios: StockResearchProfile['ratios'] }) {
  return (
    <div className="space-y-4">
      {ratios.isFinancialSector && (
        <div className="rounded-md border border-nm-blue/30 bg-nm-bg-card px-4 py-3 text-xs text-nm-text-secondary">
          <span className="font-semibold text-nm-blue">Financial Sector Accounting Mode: </span>
          Industrial ratios such as ROCE, EBITDA Margin, EV/EBITDA, Current Ratio, and Inventory
          Turnover are structurally not applicable to banks and lending institutions and are marked{' '}
          <span className="font-mono text-nm-text-primary">N/A</span> cleanly.
        </div>
      )}

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {ratios.groups.map((group) => (
          <section
            key={group.category}
            className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-4 md:p-5 space-y-3"
          >
            <div className="flex items-center justify-between border-b border-nm-border-subtle pb-2">
              <h3 className="text-sm font-semibold text-nm-text-primary">{group.category}</h3>
              <span className="text-[11px] font-mono text-nm-text-muted">
                {group.items.filter((i) => i.status === 'Available').length} / {group.items.length} Computed
              </span>
            </div>

            <div className="divide-y divide-nm-border-subtle">
              {group.items.map((item) => (
                <div key={item.key} className="py-2.5 flex items-start justify-between gap-4">
                  <div className="min-w-0">
                    <div className="inline-flex items-center gap-1 text-xs font-medium text-nm-text-primary">
                      <span>{item.label}</span>
                      <LearnTermButton term={item.label} />
                    </div>
                    <div className="mt-0.5 text-[11px] text-nm-text-muted leading-snug">
                      {item.methodology}
                    </div>
                  </div>
                  <div className="text-right shrink-0 font-mono tabular-nums">
                    <div
                      className={cn(
                        'text-sm font-semibold',
                        item.status === 'Available'
                          ? 'text-nm-text-primary'
                          : item.status === 'Not applicable'
                            ? 'text-nm-text-muted'
                            : 'text-nm-text-secondary'
                      )}
                    >
                      {item.formatted}
                    </div>
                    <div
                      className={cn(
                        'text-[10px]',
                        item.status === 'Available'
                          ? 'text-nm-green'
                          : item.status === 'Not applicable'
                            ? 'text-nm-text-muted'
                            : 'text-nm-amber'
                      )}
                    >
                      {item.status}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ))}
      </div>
    </div>
  );
}
