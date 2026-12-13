export type ThemePreference = 'dark' | 'light' | 'system';
export type ResolvedTheme = 'dark' | 'light';

export const THEME_PREF_STORAGE_KEY = 'northman_theme_pref_v1';
export const THEME_COLORS: Record<ResolvedTheme, string> = {
  dark: '#050505',
  light: '#F6F8FB',
};

export function isValidThemePreference(value: unknown): value is ThemePreference {
  return value === 'dark' || value === 'light' || value === 'system';
}

export function resolveThemePreference(
  preference: ThemePreference,
  systemPrefersDark: boolean
): ResolvedTheme {
  if (preference === 'light') return 'light';
  if (preference === 'dark') return 'dark';
  return systemPrefersDark ? 'dark' : 'light';
}

export function getSystemPrefersDark(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return true;
  }
  return window.matchMedia('(prefers-color-scheme: dark)').matches;
}

export function readStoredThemePreference(): ThemePreference {
  if (typeof window === 'undefined') return 'dark';
  try {
    const direct = window.localStorage.getItem(THEME_PREF_STORAGE_KEY);
    if (isValidThemePreference(direct)) return direct;

    const settingsRaw = window.localStorage.getItem('northman_settings_v1');
    if (settingsRaw) {
      const parsed = JSON.parse(settingsRaw) as { theme?: unknown };
      if (isValidThemePreference(parsed.theme)) return parsed.theme;
    }
  } catch {
    // ignore storage failures
  }
  return 'dark';
}

export function persistThemePreferenceLocally(preference: ThemePreference): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(THEME_PREF_STORAGE_KEY, preference);
  } catch {
    // ignore storage quota errors
  }
}

export function applyThemeToDocument(preference: ThemePreference): ResolvedTheme {
  const resolved = resolveThemePreference(preference, getSystemPrefersDark());
  if (typeof document !== 'undefined') {
    const root = document.documentElement;
    if (resolved === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    root.dataset.theme = resolved;
    root.style.colorScheme = resolved;

    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', THEME_COLORS[resolved]);
    }
  }
  return resolved;
}

export interface ChartThemePalette {
  resolved: ResolvedTheme;
  isDark: boolean;
  background: string;
  surface: string;
  surfaceSubtle: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  grid: string;
  border: string;
  crosshair: string;
  crosshairLabelBg: string;
  green: string;
  red: string;
  blue: string;
  amber: string;
  areaTop: string;
  areaBottom: string;
  volumeUp: string;
  volumeDown: string;
}

export function getChartThemePalette(resolved: ResolvedTheme): ChartThemePalette {
  if (resolved === 'light') {
    return {
      resolved: 'light',
      isDark: false,
      background: '#FFFFFF',
      surface: '#F8FAFC',
      surfaceSubtle: '#F1F5F9',
      text: '#0F172A',
      textSecondary: '#475569',
      textMuted: '#64748B',
      grid: '#E2E8F0',
      border: '#CBD5E1',
      crosshair: '#94A3B8',
      crosshairLabelBg: '#1E293B',
      green: '#059669',
      red: '#DC2626',
      blue: '#2563EB',
      amber: '#D97706',
      areaTop: 'rgba(5, 150, 105, 0.18)',
      areaBottom: 'rgba(5, 150, 105, 0.0)',
      volumeUp: 'rgba(5, 150, 105, 0.25)',
      volumeDown: 'rgba(220, 38, 38, 0.25)',
    };
  }
  return {
    resolved: 'dark',
    isDark: true,
    background: '#0D0F10',
    surface: '#0B0E13',
    surfaceSubtle: '#14181E',
    text: '#F2F4F5',
    textSecondary: '#A0A5AC',
    textMuted: '#686E76',
    grid: '#14171A',
    border: '#242424',
    crosshair: '#3A3E45',
    crosshairLabelBg: '#1C1F24',
    green: '#00D084',
    red: '#FF4567',
    blue: '#3185FF',
    amber: '#F5B942',
    areaTop: 'rgba(0, 208, 132, 0.24)',
    areaBottom: 'rgba(0, 208, 132, 0.0)',
    volumeUp: 'rgba(0, 208, 132, 0.28)',
    volumeDown: 'rgba(255, 69, 103, 0.28)',
  };
}
