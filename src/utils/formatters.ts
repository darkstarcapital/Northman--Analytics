/**
 * Institutional financial formatting helpers supporting Indian (lakhs/crores)
 * and international notation, signed percentages, and tabular alignment.
 */

export function formatIndianNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const fixed = abs.toFixed(decimals);
  const [intPart, decPart] = fixed.split('.');

  if (intPart.length <= 3) {
    return `${sign}${intPart}${decPart !== undefined ? `.${decPart}` : ''}`;
  }

  const lastThree = intPart.slice(-3);
  const rest = intPart.slice(0, -3);
  const formattedRest = rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',');
  return `${sign}${formattedRest},${lastThree}${decPart !== undefined ? `.${decPart}` : ''}`;
}

export function formatInternationalNumber(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  return new Intl.NumberFormat('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  }).format(value);
}

export function formatINR(
  value: number,
  decimals = 2,
  mode: 'indian' | 'international' = 'indian'
): string {
  if (!Number.isFinite(value)) return '—';
  const sign = value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const formatted =
    mode === 'indian'
      ? formatIndianNumber(abs, decimals)
      : formatInternationalNumber(abs, decimals);
  return `${sign}₹${formatted}`;
}

export function formatCrores(
  crores: number,
  mode: 'indian' | 'international' = 'indian'
): string {
  if (!Number.isFinite(crores)) return '—';
  const formatted =
    mode === 'indian'
      ? formatIndianNumber(crores, 0)
      : formatInternationalNumber(crores, 0);
  return `₹${formatted} Cr`;
}

export function formatSignedPercent(value: number, decimals = 2): string {
  if (!Number.isFinite(value)) return '—';
  const prefix = value > 0 ? '+' : '';
  return `${prefix}${value.toFixed(decimals)}%`;
}

export function formatSignedNumber(
  value: number,
  decimals = 2,
  mode: 'indian' | 'international' = 'indian'
): string {
  if (!Number.isFinite(value)) return '—';
  const prefix = value > 0 ? '+' : value < 0 ? '-' : '';
  const abs = Math.abs(value);
  const formatted =
    mode === 'indian'
      ? formatIndianNumber(abs, decimals)
      : formatInternationalNumber(abs, decimals);
  return `${prefix}${formatted}`;
}

export function cleanTickerSymbol(raw: string): string {
  if (!raw) return '';
  if (raw.includes('|')) {
    const parts = raw.split('|');
    return parts[parts.length - 1] || raw;
  }
  return raw.trim();
}

export function formatRelativeTime(isoOrMs: string | number, nowMs = Date.now()): string {
  const ts = typeof isoOrMs === 'number' ? isoOrMs : Date.parse(isoOrMs);
  if (!Number.isFinite(ts)) return '—';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Date(ts).toLocaleDateString('en-IN', {
    timeZone: 'Asia/Kolkata',
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatTimestampIST(isoString: string): string {
  const ts = Date.parse(isoString);
  if (!Number.isFinite(ts)) return isoString || '—';
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(new Date(ts)) + ' IST'
  );
}
