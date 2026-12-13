import React from 'react';

interface BrandMarkProps {
  collapsed?: boolean;
  showTagline?: boolean;
}

export function BrandMark({ collapsed = false, showTagline = false }: BrandMarkProps) {
  return (
    <div className="flex items-center gap-2 min-w-0">
      <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-nm-border bg-nm-bg-card">
        <svg
          width="16"
          height="16"
          viewBox="0 0 24 24"
          fill="none"
          aria-hidden="true"
          className="text-nm-green"
        >
          <path
            d="M4 17L9.5 11.5L13.5 15L20 7.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M15 7.5H20V12.5"
            stroke="currentColor"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
      {!collapsed && (
        <div className="min-w-0">
          <div className="text-[12px] font-semibold tracking-[0.04em] text-nm-text-primary whitespace-nowrap">
            NORTHMAN ANALYTICS
          </div>
          {showTagline && (
            <div className="text-[11px] text-nm-text-muted whitespace-nowrap">
              Clarity. Intelligence. Execution.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
