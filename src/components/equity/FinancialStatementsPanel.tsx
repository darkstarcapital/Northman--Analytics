import React, { useState } from 'react';
import { AlertCircle } from 'lucide-react';
import type { FinancialStatementBlock, StockResearchProfile } from '../../types/equity';
import { formatIndianNumber, formatInternationalNumber } from '../../utils/formatters';
import { cn } from '../../utils/cn';

type StatementKey = 'income' | 'balance' | 'cashflow';

export function FinancialStatementsPanel({
  statements,
  numberFormat,
  unitLabel = 'Line Item (₹ Cr)',
  showStandaloneToggle = true,
}: {
  statements: StockResearchProfile['statements'];
  numberFormat: 'indian' | 'international';
  unitLabel?: string;
  showStandaloneToggle?: boolean;
}) {
  const [stmt, setStmt] = useState<StatementKey>('income');
  const [freq, setFreq] = useState<'Annual' | 'Quarterly'>('Annual');
  const [basis, setBasis] = useState<'Consolidated' | 'Standalone'>('Consolidated');

  const activeBlock: FinancialStatementBlock =
    stmt === 'income'
      ? freq === 'Annual'
        ? statements.consolidatedAnnualIncome
        : statements.consolidatedQuarterlyIncome
      : stmt === 'balance'
        ? freq === 'Annual'
          ? statements.consolidatedAnnualBalance
          : statements.consolidatedQuarterlyBalance
        : freq === 'Annual'
          ? statements.consolidatedAnnualCashflow
          : statements.consolidatedQuarterlyCashflow;

  const fmtCell = (val: number | null, unit: string) => {
    if (val === null || !Number.isFinite(val)) return '—';
    const d = unit === 'INR' ? 2 : 0;
    return numberFormat === 'indian'
      ? formatIndianNumber(val, d)
      : formatInternationalNumber(val, d);
  };

  return (
    <div className="space-y-4">
      {/* Control Bar */}
      <div className="flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {(
            [
              { id: 'income', label: 'Income Statement' },
              { id: 'balance', label: 'Balance Sheet' },
              { id: 'cashflow', label: 'Cash Flow Statement' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setStmt(item.id)}
              className={cn(
                'rounded-md border px-3.5 h-10 md:h-8 text-xs font-medium cursor-pointer whitespace-nowrap shrink-0',
                stmt === item.id
                  ? 'border-nm-green/40 bg-nm-bg-elevated text-nm-green'
                  : 'border-nm-border-subtle bg-nm-bg-card text-nm-text-secondary hover:text-nm-text-primary'
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
            {(['Annual', 'Quarterly'] as const).map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setFreq(f)}
                className={cn(
                  'rounded px-3 h-8 md:h-6 text-[11px] font-medium cursor-pointer whitespace-nowrap',
                  freq === f ? 'bg-nm-bg-elevated text-nm-text-primary' : 'text-nm-text-muted hover:text-nm-text-primary'
                )}
              >
                {f}
              </button>
            ))}
          </div>

          {showStandaloneToggle && (
            <div className="inline-flex rounded border border-nm-border-subtle bg-nm-bg-secondary p-0.5">
              {(['Consolidated', 'Standalone'] as const).map((b) => (
                <button
                  key={b}
                  type="button"
                  onClick={() => setBasis(b)}
                  className={cn(
                    'rounded px-3 h-8 md:h-6 text-[11px] font-medium cursor-pointer whitespace-nowrap',
                    basis === b ? 'bg-nm-bg-elevated text-nm-blue' : 'text-nm-text-muted hover:text-nm-text-primary'
                  )}
                >
                  {b}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Standalone Limitation View vs Consolidated Matrix */}
      {showStandaloneToggle && basis === 'Standalone' ? (
        <div className="rounded-md border border-nm-amber/30 bg-nm-bg-card p-5 space-y-2">
          <div className="flex items-center gap-2 text-sm font-semibold text-nm-amber">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>Standalone Filings Unavailable</span>
          </div>
          <p className="text-xs leading-relaxed text-nm-text-secondary">
            {statements.standaloneAvailabilityNote}
          </p>
        </div>
      ) : activeBlock.periods.length === 0 ? (
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card p-6 text-xs text-nm-text-muted">
          Audited {freq.toLowerCase()} {stmt} records are currently unavailable for this issuer from upstream fundamental feeds.
        </div>
      ) : (
        <div className="rounded-md border border-nm-border-subtle bg-nm-bg-card overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-nm-border-subtle px-4 py-3 bg-nm-bg-secondary text-xs">
            <span className="font-semibold text-nm-text-primary">{activeBlock.title}</span>
            <span className="font-mono text-[11px] text-nm-text-muted">
              {activeBlock.quality.unit} · Source: {activeBlock.quality.source}
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-nm-border-subtle text-[11px] uppercase tracking-[0.05em] text-nm-text-muted">
                  <th className="sticky left-0 z-10 bg-nm-bg-card py-2.5 pl-4 pr-4 min-w-[210px] shadow-[1px_0_0_var(--nm-border-subtle)]">
                    {unitLabel}
                  </th>
                  {activeBlock.periods.map((p) => (
                    <th key={p} className="py-2.5 px-4 text-right font-mono whitespace-nowrap">
                      {p}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-nm-border-subtle text-xs">
                {activeBlock.rows.map((row) => (
                  <tr
                    key={row.key}
                    className={cn(
                      'hover:bg-nm-bg-elevated/70',
                      row.isHighlighted && 'bg-nm-bg-elevated/30'
                    )}
                  >
                    <td
                      className={cn(
                        'sticky left-0 z-10 bg-nm-bg-card py-2.5 pl-4 pr-4 shadow-[1px_0_0_var(--nm-border-subtle)]',
                        row.isHighlighted ? 'font-semibold text-nm-text-primary' : 'text-nm-text-secondary'
                      )}
                    >
                      {row.label}
                    </td>
                    {activeBlock.periods.map((p) => {
                      const val = row.valuesByPeriod[p] ?? null;
                      return (
                        <td
                          key={`${row.key}-${p}`}
                          className={cn(
                            'py-2.5 px-4 text-right font-mono tabular-nums whitespace-nowrap',
                            row.isHighlighted ? 'font-semibold text-nm-text-primary' : 'text-nm-text-secondary',
                            val !== null && val < 0 && 'text-nm-red'
                          )}
                        >
                          {fmtCell(val, row.unit)}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
