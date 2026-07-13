'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import ThemeSelect from '@/components/ThemeSelect';

export default function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { resolvedTheme, setThemePreference } = useTheme();
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  if (compact) {
    return <ThemeSelect compact />;
  }

  const isLight = mounted && resolvedTheme === 'light';
  const isDark = mounted && resolvedTheme === 'dark';

  return (
    <div className="theme-toggle" role="group" aria-label="Tema tampilan">
      <button
        type="button"
        className={`theme-toggle-btn ${isLight ? 'active' : ''}`}
        onClick={() => setThemePreference('light')}
        aria-pressed={isLight}
      >
        <Sun size={16} />
        <span>Terang</span>
      </button>
      <button
        type="button"
        className={`theme-toggle-btn ${isDark ? 'active' : ''}`}
        onClick={() => setThemePreference('dark')}
        aria-pressed={isDark}
      >
        <Moon size={16} />
        <span>Gelap</span>
      </button>
    </div>
  );
}
