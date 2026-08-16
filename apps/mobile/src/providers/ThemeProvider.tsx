import {
  Appearance,
  useColorScheme,
  type ColorSchemeName,
} from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

const THEME_STORAGE_KEY = 'aturcuan-theme';

export type ThemePreference = 'light' | 'dark' | 'system';
export type ResolvedTheme = 'light' | 'dark';

export const nativeThemeColors = {
  light: {
    canvas: '#F8FAFC',
    card: '#FFFFFF',
    ink: '#0F172A',
    muted: '#94A3B8',
    line: 'rgba(15,23,42,0.08)',
  },
  dark: {
    canvas: '#06060B',
    card: '#0F0F18',
    ink: '#F1F5F9',
    muted: '#64748B',
    line: 'rgba(255,255,255,0.08)',
  },
} as const;

type ThemeContextValue = {
  preference: ThemePreference;
  resolvedTheme: ResolvedTheme;
  setPreference: (preference: ThemePreference) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

function isThemePreference(value: string | null): value is ThemePreference {
  return value === 'light' || value === 'dark' || value === 'system';
}

function resolveTheme(
  preference: ThemePreference,
  systemScheme: ColorSchemeName
): ResolvedTheme {
  if (preference !== 'system') return preference;
  return systemScheme === 'light' ? 'light' : 'dark';
}

export function ThemeProvider({ children }: { children: ReactNode }) {
  const systemScheme = useColorScheme();
  const [preference, setPreferenceState] =
    useState<ThemePreference>('system');

  useEffect(() => {
    let active = true;
    void SecureStore.getItemAsync(THEME_STORAGE_KEY)
      .then((stored) => {
        if (active && isThemePreference(stored)) {
          setPreferenceState(stored);
          Appearance.setColorScheme(stored === 'system' ? null : stored);
        }
      })
      .catch(() => {
        // Theme preference is optional; the system theme remains the fallback.
      });
    return () => {
      active = false;
    };
  }, []);

  const setPreference = useCallback((nextPreference: ThemePreference) => {
    setPreferenceState(nextPreference);
    Appearance.setColorScheme(
      nextPreference === 'system' ? null : nextPreference
    );
    void SecureStore.setItemAsync(THEME_STORAGE_KEY, nextPreference).catch(
      () => {
        // The visual preference still applies for this session.
      }
    );
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({
      preference,
      resolvedTheme: resolveTheme(preference, systemScheme),
      setPreference,
    }),
    [preference, setPreference, systemScheme]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within ThemeProvider');
  }
  return context;
}
