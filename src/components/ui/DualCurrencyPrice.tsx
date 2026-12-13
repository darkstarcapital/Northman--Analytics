import React from 'react';
import type { CurrencyDisplayPreference } from '../../types/global';
import { formatCurrencyAmount, formatInrEquivalent } from '../../utils/globalCalculations';
import { cn } from '../../utils/cn';

/**
 * Institutional Dual-Currency Price Presentation:
 * - Primary display: Original listing currency (e.g. $250.00)
 * - Secondary subtle line: Indicative INR equivalent (e.g. ≈ ₹22,500.00)
 * Honors workspace currency preference ('both' | 'original' | 'inr').
 */
export function DualCurrencyPrice({
  amount,
  currency,
  amountInr,
  displayMode = 'both',
  numberFormat = 'indian',
  decimals,
  align = 'right',
  size = 'md',
}: {
  amount: number | null;
  currency: string;
  amountInr: number | null;
  displayMode?: CurrencyDisplayPreference;
  numberFormat?: 'indian' | 'international';
  decimals?: number;
  align?: 'left' | 'right' | 'responsive-right';
  size?: 'sm' | 'md' | 'lg';
}) {
  const isDomestic = (currency || '').toUpperCase() === 'INR';
  const origText = formatCurrencyAmount(amount, currency, numberFormat, decimals);
  const inrText = formatInrEquivalent(amountInr, numberFormat, decimals ?? 2, true);

  const alignCls =
    align === 'right'
      ? 'text-right'
      : align === 'responsive-right'
        ? 'text-left sm:text-right'
        : 'text-left';

  const primaryCls =
    size === 'lg'
      ? 'font-mono text-2xl font-semibold tabular-nums text-nm-text-primary'
      : size === 'sm'
        ? 'font-mono text-xs font-medium tabular-nums text-nm-text-primary'
        : 'font-mono text-sm font-semibold tabular-nums text-nm-text-primary';

  const secondaryCls =
    size === 'lg'
      ? 'font-mono text-xs tabular-nums text-nm-text-secondary'
      : 'font-mono text-[11px] tabular-nums text-nm-text-muted';

  if (isDomestic) {
    return (
      <div className={alignCls}>
        <div className={primaryCls}>{origText}</div>
      </div>
    );
  }

  if (displayMode === 'original') {
    return (
      <div className={alignCls}>
        <div className={primaryCls}>{origText}</div>
      </div>
    );
  }

  if (displayMode === 'inr') {
    return (
      <div className={alignCls}>
        <div className={primaryCls}>
          {amountInr !== null ? formatCurrencyAmount(amountInr, 'INR', numberFormat, decimals) : 'INR Unavailable'}
        </div>
        <div className={secondaryCls}>{origText}</div>
      </div>
    );
  }

  return (
    <div className={alignCls}>
      <div className={primaryCls}>{origText}</div>
      <div className={secondaryCls}>{inrText}</div>
    </div>
  );
}
