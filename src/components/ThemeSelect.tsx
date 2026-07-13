'use client';

import { useEffect, useRef, useState } from 'react';
import { Check, ChevronDown, Monitor, Moon, Sun } from 'lucide-react';
import { useTheme } from '@/components/ThemeProvider';
import { THEME_OPTIONS, type ThemePreference } from '@/lib/theme';

const THEME_ICONS = {
  light: Sun,
  dark: Moon,
  system: Monitor,
} as const;

export default function ThemeSelect({
  compact = false,
  inline = false,
}: {
  compact?: boolean;
  inline?: boolean;
}) {
  const { themePreference, setThemePreference } = useTheme();
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!open) return;

    const handleClickOutside = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const current =
    THEME_OPTIONS.find((option) => option.value === (mounted ? themePreference : 'system')) ??
    THEME_OPTIONS[2];
  const CurrentIcon = THEME_ICONS[current.value];

  const handleSelect = (value: ThemePreference) => {
    setThemePreference(value);
    setOpen(false);
  };

  return (
    <div
      className={`theme-select ${compact ? 'theme-select-compact' : ''} ${inline ? 'theme-select-inline' : ''}`}
      ref={wrapRef}
    >
      <button
        type="button"
        className="theme-select-trigger"
        onClick={() => setOpen((value) => !value)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <CurrentIcon size={16} />
        <span className="theme-select-label">{current.label}</span>
        <ChevronDown size={14} className={`theme-select-chevron ${open ? 'open' : ''}`} />
      </button>

      {open && (
        <div className="theme-select-menu" role="listbox">
          {THEME_OPTIONS.map((option) => {
            const Icon = THEME_ICONS[option.value];
            const isActive = mounted && themePreference === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isActive}
                className={`theme-select-option ${isActive ? 'active' : ''}`}
                onClick={() => handleSelect(option.value)}
              >
                <span style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                  <Icon size={16} />
                  {option.label}
                </span>
                {isActive && <Check size={14} />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
