import { useEffect, useState } from 'react';
import { getChartThemePalette, type ChartThemePalette, type ResolvedTheme } from '../utils/theme';

function getDomResolvedTheme(): ResolvedTheme {
  if (typeof document === 'undefined') return 'dark';
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
}

export function useResolvedTheme(): {
  resolvedTheme: ResolvedTheme;
  isDark: boolean;
  chartPalette: ChartThemePalette;
} {
  const [resolvedTheme, setResolvedTheme] = useState<ResolvedTheme>(getDomResolvedTheme);

  useEffect(() => {
    setResolvedTheme(getDomResolvedTheme());
    const observer = new MutationObserver(() => {
      setResolvedTheme(getDomResolvedTheme());
    });
    observer.observe(document.documentElement, {
      attributes: true,
      attributeFilter: ['class', 'data-theme'],
    });
    return () => observer.disconnect();
  }, []);

  return {
    resolvedTheme,
    isDark: resolvedTheme === 'dark',
    chartPalette: getChartThemePalette(resolvedTheme),
  };
}
