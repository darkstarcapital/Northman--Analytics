import React, { useState } from 'react';
import { useResolvedTheme } from '../../hooks/useResolvedTheme';
import { cn } from '../../utils/cn';

interface NewsArticleVisualProps {
  src?: string;
  alt: string;
  source: string;
  category: string;
  tags?: string[];
  className?: string;
}

interface CategoryTheme {
  accent: string;
  secondary: string;
  bgTint: string;
  motif: 'defense' | 'economy' | 'policy' | 'global' | 'indian' | 'company' | 'sector';
}

function getCategoryTheme(category: string, isDark: boolean): CategoryTheme {
  const normalized = category.toLowerCase();
  if (normalized.includes('defense') || normalized.includes('bank')) {
    return {
      accent: isDark ? '#00D084' : '#059669',
      secondary: isDark ? '#3185FF' : '#2563EB',
      bgTint: isDark ? '#091512' : '#ECFDF5',
      motif: 'defense',
    };
  }
  if (normalized.includes('global')) {
    return {
      accent: isDark ? '#5EA1FF' : '#2563EB',
      secondary: isDark ? '#00D084' : '#059669',
      bgTint: isDark ? '#09111B' : '#EFF6FF',
      motif: 'global',
    };
  }
  if (normalized.includes('policy') || normalized.includes('regulat')) {
    return {
      accent: isDark ? '#F5B942' : '#D97706',
      secondary: isDark ? '#5EA1FF' : '#2563EB',
      bgTint: isDark ? '#14110A' : '#FFFBEB',
      motif: 'policy',
    };
  }
  if (normalized.includes('economy') || normalized.includes('macro')) {
    return {
      accent: isDark ? '#3185FF' : '#2563EB',
      secondary: isDark ? '#00D084' : '#059669',
      bgTint: isDark ? '#0A1019' : '#EFF6FF',
      motif: 'economy',
    };
  }
  if (normalized.includes('company')) {
    return {
      accent: isDark ? '#00D084' : '#059669',
      secondary: isDark ? '#F5B942' : '#D97706',
      bgTint: isDark ? '#0A1411' : '#ECFDF5',
      motif: 'company',
    };
  }
  if (normalized.includes('sector')) {
    return {
      accent: isDark ? '#3185FF' : '#2563EB',
      secondary: isDark ? '#F5B942' : '#D97706',
      bgTint: isDark ? '#0A1018' : '#F1F5F9',
      motif: 'sector',
    };
  }
  return {
    accent: isDark ? '#00D084' : '#059669',
    secondary: isDark ? '#3185FF' : '#2563EB',
    bgTint: isDark ? '#091310' : '#F8FAFC',
    motif: 'indian',
  };
}

function CategoryEditorialSvg({
  category,
  source,
  tags,
}: {
  category: string;
  source: string;
  tags?: string[];
}) {
  const { isDark } = useResolvedTheme();
  const theme = getCategoryTheme(category, isDark);
  const tagLine = tags && tags.length > 0 ? tags.slice(0, 2).join(' · ') : category;
  const baseFill = isDark ? '#07090C' : '#F8FAFC';
  const gridStroke = isDark ? '#FFFFFF' : '#0F172A';
  const endStop = isDark ? '#050505' : '#EEF2F7';

  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-md border border-nm-border-subtle select-none"
      style={{ backgroundColor: theme.bgTint }}
    >
      <svg
        viewBox="0 0 640 360"
        className="h-full w-full block"
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id={`grad-${theme.motif}`} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor={theme.accent} stopOpacity="0.22" />
            <stop offset="60%" stopColor={theme.secondary} stopOpacity="0.08" />
            <stop offset="100%" stopColor={endStop} stopOpacity="0.95" />
          </linearGradient>
          <pattern id={`grid-${theme.motif}`} width="32" height="32" patternUnits="userSpaceOnUse">
            <path d="M 32 0 L 0 0 0 32" fill="none" stroke={gridStroke} strokeOpacity={isDark ? '0.04' : '0.05'} strokeWidth="1" />
          </pattern>
        </defs>

        <rect width="640" height="360" fill={baseFill} />
        <rect width="640" height="360" fill={`url(#grid-${theme.motif})`} />
        <rect width="640" height="360" fill={`url(#grad-${theme.motif})`} />

        {theme.motif === 'defense' && (
          <g>
            <circle cx="470" cy="165" r="120" fill="none" stroke={theme.accent} strokeOpacity="0.18" strokeWidth="1.5" />
            <circle cx="470" cy="165" r="78" fill="none" stroke={theme.accent} strokeOpacity="0.3" strokeWidth="1.5" strokeDasharray="6 6" />
            <circle cx="470" cy="165" r="36" fill="none" stroke={theme.secondary} strokeOpacity="0.45" strokeWidth="1.5" />
            <path d="M 470 165 L 555 95" stroke={theme.accent} strokeWidth="2.5" strokeLinecap="round" />
            <rect x="82" y="190" width="28" height="72" rx="3" fill={theme.secondary} fillOpacity="0.25" />
            <rect x="122" y="156" width="28" height="106" rx="3" fill={theme.accent} fillOpacity="0.32" />
            <rect x="162" y="128" width="28" height="134" rx="3" fill={theme.accent} fillOpacity="0.52" />
          </g>
        )}

        {theme.motif === 'economy' && (
          <g>
            <path d="M 60 265 L 170 230 L 285 245 L 405 165 L 520 132 L 590 95" fill="none" stroke={theme.accent} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M 60 285 L 170 265 L 285 268 L 405 220 L 520 205 L 590 175" fill="none" stroke={theme.secondary} strokeOpacity="0.45" strokeWidth="2" strokeDasharray="5 5" />
            <circle cx="405" cy="165" r="6" fill={theme.accent} />
            <circle cx="520" cy="132" r="6" fill={theme.secondary} />
          </g>
        )}

        {theme.motif === 'policy' && (
          <g>
            <rect x="180" y="96" width="280" height="14" rx="2" fill={theme.accent} fillOpacity="0.55" />
            <rect x="208" y="124" width="24" height="122" rx="2" fill={theme.accent} fillOpacity="0.24" />
            <rect x="268" y="124" width="24" height="122" rx="2" fill={theme.accent} fillOpacity="0.34" />
            <rect x="348" y="124" width="24" height="122" rx="2" fill={theme.secondary} fillOpacity="0.34" />
            <rect x="408" y="124" width="24" height="122" rx="2" fill={theme.secondary} fillOpacity="0.24" />
            <rect x="160" y="256" width="320" height="14" rx="2" fill={theme.secondary} fillOpacity="0.4" />
          </g>
        )}

        {theme.motif === 'global' && (
          <g>
            <circle cx="390" cy="172" r="115" fill="none" stroke={theme.accent} strokeOpacity="0.35" strokeWidth="2" />
            <ellipse cx="390" cy="172" rx="56" ry="115" fill="none" stroke={theme.accent} strokeOpacity="0.25" strokeWidth="1.5" />
            <ellipse cx="390" cy="172" rx="115" ry="42" fill="none" stroke={theme.secondary} strokeOpacity="0.3" strokeWidth="1.5" />
            <circle cx="445" cy="134" r="5" fill={theme.secondary} />
            <circle cx="344" cy="204" r="5" fill={theme.accent} />
          </g>
        )}

        {theme.motif === 'company' && (
          <g>
            <rect x="96" y="198" width="44" height="74" rx="3" fill={theme.accent} fillOpacity="0.25" />
            <rect x="164" y="168" width="44" height="104" rx="3" fill={theme.accent} fillOpacity="0.38" />
            <rect x="232" y="138" width="44" height="134" rx="3" fill={theme.accent} fillOpacity="0.52" />
            <rect x="300" y="106" width="44" height="166" rx="3" fill={theme.secondary} fillOpacity="0.55" />
            <path d="M 380 120 H 552 M 380 156 H 510 M 380 192 H 480" stroke="#9AA3B2" strokeOpacity="0.35" strokeWidth="3" strokeLinecap="round" />
          </g>
        )}

        {theme.motif === 'sector' && (
          <g>
            <rect x="100" y="84" width="190" height="110" rx="4" fill={theme.accent} fillOpacity="0.22" stroke={theme.accent} strokeOpacity="0.4" />
            <rect x="304" y="84" width="236" height="64" rx="4" fill={theme.secondary} fillOpacity="0.22" stroke={theme.secondary} strokeOpacity="0.4" />
            <rect x="304" y="162" width="114" height="114" rx="4" fill={theme.accent} fillOpacity="0.14" stroke={theme.accent} strokeOpacity="0.3" />
            <rect x="432" y="162" width="108" height="114" rx="4" fill={theme.secondary} fillOpacity="0.16" stroke={theme.secondary} strokeOpacity="0.3" />
            <rect x="100" y="208" width="190" height="68" rx="4" fill={theme.accent} fillOpacity="0.14" stroke={theme.accent} strokeOpacity="0.3" />
          </g>
        )}

        {theme.motif === 'indian' && (
          <g>
            {[
              { x: 110, y: 170, h: 66, wickY1: 152, wickY2: 248, up: true },
              { x: 170, y: 152, h: 52, wickY1: 136, wickY2: 218, up: true },
              { x: 230, y: 162, h: 48, wickY1: 145, wickY2: 226, up: false },
              { x: 290, y: 128, h: 64, wickY1: 112, wickY2: 205, up: true },
              { x: 350, y: 110, h: 56, wickY1: 92, wickY2: 184, up: true },
              { x: 410, y: 122, h: 44, wickY1: 108, wickY2: 182, up: false },
              { x: 470, y: 92, h: 60, wickY1: 76, wickY2: 166, up: true },
              { x: 530, y: 74, h: 54, wickY1: 60, wickY2: 144, up: true },
            ].map((c, idx) => (
              <g key={idx}>
                <line x1={c.x + 12} y1={c.wickY1} x2={c.x + 12} y2={c.wickY2} stroke={c.up ? theme.accent : '#FF4567'} strokeWidth="2.5" strokeOpacity="0.7" />
                <rect x={c.x} y={c.y} width="24" height={c.h} rx="2" fill={c.up ? theme.accent : '#FF4567'} fillOpacity="0.48" />
              </g>
            ))}
          </g>
        )}
      </svg>

      {/* Editorial Corner Overlay */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 flex items-center justify-between gap-2 bg-gradient-to-t from-nm-bg-primary/95 via-nm-bg-primary/70 to-transparent px-3.5 py-2.5">
        <span className="truncate text-[11px] font-semibold tracking-wide text-nm-text-primary">
          {tagLine}
        </span>
        <span className="shrink-0 font-mono text-[10px] uppercase tracking-wider text-nm-text-secondary">
          {source}
        </span>
      </div>
    </div>
  );
}

export function NewsArticleVisual({
  src,
  alt,
  source,
  category,
  tags,
  className,
}: NewsArticleVisualProps) {
  const [failed, setFailed] = useState(false);

  if (!src || failed) {
    return (
      <div className={cn('aspect-[16/9] w-full overflow-hidden', className)}>
        <CategoryEditorialSvg category={category} source={source} tags={tags} />
      </div>
    );
  }

  return (
    <div
      className={cn(
        'relative aspect-[16/9] w-full overflow-hidden rounded-md border border-nm-border-subtle bg-nm-bg-secondary',
        className
      )}
    >
      <img
        src={src}
        alt={alt}
        loading="lazy"
        decoding="async"
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth > 0 && img.naturalWidth <= 4 && img.naturalHeight <= 4) {
            setFailed(true);
          }
        }}
        className="h-full w-full object-cover opacity-90 contrast-100 transition-transform duration-300 group-hover:scale-[1.02]"
      />
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 h-14 bg-gradient-to-t from-black/80 via-black/35 to-transparent"
        aria-hidden="true"
      />
      <div className="pointer-events-none absolute bottom-2 left-3 right-3 flex items-center justify-between text-[10px] font-mono uppercase tracking-wider text-white/90">
        <span className="truncate">{category}</span>
        <span className="shrink-0">{source}</span>
      </div>
    </div>
  );
}
