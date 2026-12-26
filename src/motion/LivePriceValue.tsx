import { useEffect, useRef, useState } from 'react';
import { cn } from '../utils/cn';

export type PriceFlashDirection = 'up' | 'down' | null;

/**
 * Tracks genuine numeric changes in a live price/metric value.
 * - Never flashes on initial mount.
 * - Never flashes when value is unchanged or non-finite.
 * - Never uses intervals or simulated data ticks.
 */
export function useValueChangeFlash(value: number | null | undefined): {
  direction: PriceFlashDirection;
  flashKey: number;
} {
  const prevRef = useRef<number | null>(
    typeof value === 'number' && Number.isFinite(value) ? value : null
  );
  const [state, setState] = useState<{ direction: PriceFlashDirection; flashKey: number }>({
    direction: null,
    flashKey: 0,
  });

  useEffect(() => {
    const next = typeof value === 'number' && Number.isFinite(value) ? value : null;
    const prev = prevRef.current;

    if (prev !== null && next !== null && next !== prev) {
      const direction: PriceFlashDirection = next > prev ? 'up' : 'down';
      setState((current) => ({ direction, flashKey: current.flashKey + 1 }));
    }

    prevRef.current = next;
  }, [value]);

  useEffect(() => {
    if (!state.direction) return;
    const timer = window.setTimeout(() => {
      setState((current) => (current.direction ? { ...current, direction: null } : current));
    }, 620);
    return () => window.clearTimeout(timer);
  }, [state.flashKey, state.direction]);

  return state;
}

/**
 * Illuminates ONLY the changed numeric value briefly (emerald up / red down)
 * on genuine data updates.
 */
export function LivePriceValue({
  value,
  formatted,
  className,
}: {
  value: number | null | undefined;
  formatted: string;
  className?: string;
}) {
  const { direction, flashKey } = useValueChangeFlash(value);

  return (
    <span
      key={direction ? `flash-${flashKey}` : 'stable'}
      className={cn(
        'inline-block rounded-[3px] px-0.5 -mx-0.5 tabular-nums',
        direction === 'up' && 'nm-price-flash-up',
        direction === 'down' && 'nm-price-flash-down',
        className
      )}
    >
      {formatted}
    </span>
  );
}
