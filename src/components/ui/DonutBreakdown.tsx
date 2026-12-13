import React, { useState } from 'react';
import type { CategorySlice } from '../../types/terminal';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';

interface DonutBreakdownProps {
  slices: CategorySlice[];
  centerValue: string | number;
  centerLabel: string;
}

export function DonutBreakdown({
  slices,
  centerValue,
  centerLabel,
}: DonutBreakdownProps) {
  const { chartPalette } = useResolvedTheme();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const size = 148;
  const strokeWidth = 16;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const total = slices.reduce((acc, s) => acc + s.weight, 0) || 100;

  let cumulative = 0;

  return (
    <div className="flex flex-col gap-5">
      <div className="relative mx-auto flex items-center justify-center" style={{ width: size, height: size }}>
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="-rotate-90">
          <circle
            cx={size / 2}
            cy={size / 2}
            r={radius}
            fill="none"
            stroke={chartPalette.grid}
            strokeWidth={strokeWidth}
          />
          {slices.map((slice, idx) => {
            const fraction = slice.weight / total;
            const dashLength = fraction * circumference;
            const dashOffset = -(cumulative / total) * circumference;
            cumulative += slice.weight;
            const isHovered = hoveredIdx === idx;

            return (
              <circle
                key={slice.name}
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={slice.color}
                strokeWidth={isHovered ? strokeWidth + 3 : strokeWidth}
                strokeDasharray={`${Math.max(0, dashLength - 2)} ${circumference}`}
                strokeDashoffset={dashOffset}
                className="transition-all duration-150 cursor-pointer"
                onMouseEnter={() => setHoveredIdx(idx)}
                onMouseLeave={() => setHoveredIdx(null)}
              />
            );
          })}
        </svg>
        <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center text-center">
          <span className="font-mono text-xl font-semibold tabular-nums text-nm-text-primary">
            {hoveredIdx !== null ? `${slices[hoveredIdx].weight}%` : centerValue}
          </span>
          <span className="text-[11px] text-nm-text-muted max-w-[90px] truncate">
            {hoveredIdx !== null ? slices[hoveredIdx].name : centerLabel}
          </span>
        </div>
      </div>

      <div className="space-y-2.5">
        {slices.map((slice, idx) => (
          <div
            key={slice.name}
            onMouseEnter={() => setHoveredIdx(idx)}
            onMouseLeave={() => setHoveredIdx(null)}
            className="flex items-center justify-between text-xs py-1 px-1.5 rounded transition-colors hover:bg-nm-bg-elevated"
          >
            <div className="flex items-center gap-2 min-w-0">
              <span
                className="h-2 w-2 shrink-0 rounded-xs"
                style={{ backgroundColor: slice.color }}
                aria-hidden="true"
              />
              <span className="text-nm-text-secondary truncate">{slice.name}</span>
            </div>
            <div className="flex items-center gap-3 shrink-0 font-mono tabular-nums">
              {slice.count !== undefined && (
                <span className="text-nm-text-muted">{slice.count} cos</span>
              )}
              <span className="font-medium text-nm-text-primary">{slice.weight}%</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
