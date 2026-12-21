import React from 'react';
import { cn } from '../../utils/cn';

export const NORTHMAN_LOGO_SRC =
  '/assets/aistudio/northman-analytics-icon-color-2048---2_dda8babc.png';

interface BrandLogoImageProps {
  className?: string;
  alt?: string;
  startup?: boolean;
}

export function BrandLogoImage({
  className,
  alt = 'NorthMan Analytics',
  startup = false,
}: BrandLogoImageProps) {
  return (
    <img
      src={NORTHMAN_LOGO_SRC}
      alt={alt}
      draggable={false}
      decoding="async"
      className={cn(
        'aspect-[1324/1372] object-contain select-none',
        startup ? 'nm-startup-logo' : 'nm-brand-logo',
        className
      )}
    />
  );
}

interface BrandMarkProps {
  collapsed?: boolean;
  showTagline?: boolean;
  compact?: boolean;
  className?: string;
}

export function BrandMark({
  collapsed = false,
  showTagline = false,
  compact = false,
  className,
}: BrandMarkProps) {
  return (
    <div className={cn('flex items-center min-w-0', compact ? 'gap-2' : 'gap-2.5', className)}>
      <div
        className={cn(
          'flex shrink-0 items-center justify-center',
          compact ? 'h-6 w-6' : 'h-7 w-7'
        )}
      >
        <BrandLogoImage className="h-full w-full" alt="" />
      </div>
      {!collapsed && (
        <div className="min-w-0 leading-tight">
          <div
            className={cn(
              'font-semibold tracking-[-0.015em] text-nm-text-primary whitespace-nowrap truncate',
              compact ? 'text-[13px]' : 'text-[13.5px]'
            )}
          >
            North<span className="text-nm-green">Man</span>
            <span className={cn('font-medium text-nm-text-secondary', compact && 'hidden min-[420px]:inline')}>
              {' '}
              Analytics
            </span>
          </div>
          {showTagline && (
            <div className="mt-0.5 text-[11px] font-medium tracking-[0.02em] text-nm-text-muted whitespace-nowrap">
              Clarity. Intelligence. Execution.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
