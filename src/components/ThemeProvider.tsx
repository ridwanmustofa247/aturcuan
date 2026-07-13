'use client';

import { createContext, useContext, useEffect, useState } from 'react';
import {
  applyThemePreference,
  getStoredThemePreference,
  resolveTheme,
  type Theme,
  type ThemePreference,
} from '@/lib/theme';

type ThemeContextValue = {
  themePreference: ThemePreference;
  resolvedTheme: Theme;
  setThemePreference: (preference: ThemePreference) => void;
  /** @deprecated use setThemePreference */
  theme: Theme;
  /** @deprecated use setThemePreference */
  setTheme: (theme: Theme) => void;
  /** @deprecated use setThemePreference */
  toggleTheme: () => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [themePreference, setThemePreferenceState] = useState<ThemePreference>('dark');
  const [resolvedTheme, setResolvedTheme] = useState<Theme>('dark');

  useEffect(() => {
    const initial = getStoredThemePreference();
    setThemePreferenceState(initial);
    const resolved = resolveTheme(initial);
    setResolvedTheme(resolved);
    applyThemePreference(initial);
  }, []);

  useEffect(() => {
    if (themePreference !== 'system') return;

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const syncSystemTheme = () => {
      const resolved = resolveTheme('system');
      setResolvedTheme(resolved);
      document.documentElement.setAttribute('data-theme', resolved);
    };

    syncSystemTheme();
    media.addEventListener('change', syncSystemTheme);
    return () => media.removeEventListener('change', syncSystemTheme);
  }, [themePreference]);

  const setThemePreference = (preference: ThemePreference) => {
    setThemePreferenceState(preference);
    const resolved = resolveTheme(preference);
    setResolvedTheme(resolved);
    applyThemePreference(preference);
  };

  const setTheme = (theme: Theme) => {
    setThemePreference(theme);
  };

  const toggleTheme = () => {
    setThemePreference(resolvedTheme === 'dark' ? 'light' : 'dark');
  };

  return (
    <ThemeContext.Provider
      value={{
        themePreference,
        resolvedTheme,
        setThemePreference,
        theme: resolvedTheme,
        setTheme,
        toggleTheme,
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
}
