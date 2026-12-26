import React, { useId } from 'react';
import { motion } from 'motion/react';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { NM_MOTION_EASE, useNmReducedMotion } from '../../motion';

interface SparklineProps {
  values: number[];
  tone?: 'green' | 'blue' | 'red';
  height?: number;
  width?: number;
  className?: string;
}

export function Sparkline({
  values,
  tone = 'green',
  height = 36,
  width = 120,
  className = '',
}: SparklineProps) {
  const gradId = useId();
  const { chartPalette } = useResolvedTheme();
  const reduced = useNmReducedMotion();

  if (values.length < 2) {
    return <div style={{ height }} className={className} />;
  }

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;
  const padY = 4;

  const points = values.map((v, i) => {
    const x = (i / (values.length - 1)) * width;
    const y = height - padY - ((v - min) / range) * (height - padY * 2);
    return { x, y };
  });

  const linePath = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');
  const areaPath = `${linePath} L ${width} ${height} L 0 ${height} Z`;
  const stroke =
    tone === 'green'
      ? chartPalette.green
      : tone === 'blue'
        ? chartPalette.blue
        : chartPalette.red;

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      className={`w-full overflow-visible ${className}`}
      style={{ height }}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={stroke} stopOpacity="0.22" />
          <stop offset="100%" stopColor={stroke} stopOpacity="0.0" />
        </linearGradient>
      </defs>
      {reduced ? (
        <>
          <path d={areaPath} fill={`url(#${gradId})`} />
          <path
            d={linePath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      ) : (
        <>
          <motion.path
            d={areaPath}
            fill={`url(#${gradId})`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.45, delay: 0.12, ease: NM_MOTION_EASE.out }}
          />
          <motion.path
            d={linePath}
            fill="none"
            stroke={stroke}
            strokeWidth="1.75"
            strokeLinecap="round"
            strokeLinejoin="round"
            initial={{ pathLength: 0, opacity: 0.3 }}
            animate={{ pathLength: 1, opacity: 1 }}
            transition={{ duration: 0.56, ease: NM_MOTION_EASE.out }}
          />
        </>
      )}
    </svg>
  );
}
