'use client';

import { useEffect, useRef, useState } from 'react';
import { format, startOfMonth } from 'date-fns';
import { Calendar, Check, ChevronDown } from 'lucide-react';
import {
  DASHBOARD_PERIOD_OPTIONS,
  type DashboardPeriodInput,
  type DashboardPeriodPreset,
  buildDashboardPeriodQuery,
} from '@/lib/dashboard-period';
import { formatDate } from '@/lib/utils';
import { useSubscriptionCapabilities } from '@/components/SubscriptionCapabilitiesProvider';

const STORAGE_KEY = 'dashboard-period';

function loadStoredPeriod(): DashboardPeriodInput {
  if (typeof window === 'undefined') {
    return { preset: 'this_month' };
  }
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { preset: 'this_month' };
    const parsed = JSON.parse(raw) as DashboardPeriodInput;
    if (!parsed?.preset) return { preset: 'this_month' };
    return parsed;
  } catch {
    return { preset: 'this_month' };
  }
}

function savePeriod(input: DashboardPeriodInput) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(input));
  } catch {
    // ignore storage errors
  }
}

function defaultCustomRange() {
  const now = new Date();
  return {
    startDate: format(startOfMonth(now), 'yyyy-MM-dd'),
    endDate: format(now, 'yyyy-MM-dd'),
  };
}

export default function DashboardPeriodFilter({
  value,
  onChange,
}: {
  value: DashboardPeriodInput;
  onChange: (next: DashboardPeriodInput) => void;
}) {
  const { features } = useSubscriptionCapabilities();
  const allowCustom = features.custom_dashboard_period;
  const [open, setOpen] = useState(false);
  const [customStart, setCustomStart] = useState(value.startDate || '');
  const [customEnd, setCustomEnd] = useState(value.endDate || '');
  const wrapRef = useRef<HTMLDivElement>(null);
  const customStartRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    // Keep draft fields aligned when the controlled period changes externally.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setCustomStart(value.startDate || '');
    setCustomEnd(value.endDate || '');
  }, [value.startDate, value.endDate]);

  useEffect(() => {
    if (!open) return;
    const handleClickOutside = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const current =
    DASHBOARD_PERIOD_OPTIONS.find(
      (option) => option.value === value.preset && (allowCustom || option.value !== 'custom')
    ) ??
    DASHBOARD_PERIOD_OPTIONS[3];

  const triggerLabel =
    value.preset === 'custom' && value.startDate && value.endDate
      ? `${formatDate(value.startDate)} – ${formatDate(value.endDate)}`
      : current.label;

  const handleSelect = (preset: DashboardPeriodPreset) => {
    if (preset === 'custom') {
      const defaults = defaultCustomRange();
      const start = customStart || defaults.startDate;
      const end = customEnd || defaults.endDate;
      setCustomStart(start);
      setCustomEnd(end);
      if (start <= end) {
        const next = { preset, startDate: start, endDate: end };
        onChange(next);
        savePeriod(next);
      }
      customStartRef.current?.focus();
      return;
    }
    const next = { preset };
    onChange(next);
    savePeriod(next);
    setOpen(false);
  };

  const applyCustom = () => {
    if (!customStart || !customEnd || customStart > customEnd) return;
    const next = { preset: 'custom' as const, startDate: customStart, endDate: customEnd };
    onChange(next);
    savePeriod(next);
    setOpen(false);
  };

  return (
    <div className="dashboard-period-filter" ref={wrapRef}>
      <button
        type="button"
        className="dashboard-period-trigger"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="listbox"
        aria-expanded={open}
      >
        <Calendar size={16} />
        <span className="dashboard-period-label">{triggerLabel}</span>
        <ChevronDown size={14} className={`theme-select-chevron ${open ? 'open' : ''}`} />
      </button>

      {open && (
        <div className="dashboard-period-menu" role="listbox">
          {DASHBOARD_PERIOD_OPTIONS.filter(
            (option) => allowCustom || option.value !== 'custom'
          ).map((option) => {
            const isActive = value.preset === option.value;
            return (
              <button
                key={option.value}
                type="button"
                role="option"
                aria-selected={isActive}
                className={`dashboard-period-option ${isActive ? 'active' : ''}`}
                onClick={() => handleSelect(option.value)}
              >
                <span>{option.label}</span>
                {isActive && <Check size={14} />}
              </button>
            );
          })}

          {allowCustom ? <div className="dashboard-period-custom">
            <div className="dashboard-period-custom-title">Rentang custom</div>
            <div className="dashboard-period-custom-fields">
              <input
                ref={customStartRef}
                type="date"
                className="form-input"
                aria-label="Tanggal mulai"
                value={customStart}
                onChange={(e) => setCustomStart(e.target.value)}
              />
              <span className="dashboard-period-custom-sep">s/d</span>
              <input
                type="date"
                className="form-input"
                aria-label="Tanggal selesai"
                value={customEnd}
                onChange={(e) => setCustomEnd(e.target.value)}
              />
            </div>
            <button
              type="button"
              className="btn btn-primary btn-sm dashboard-period-apply"
              onClick={applyCustom}
              disabled={!customStart || !customEnd || customStart > customEnd}
            >
              Terapkan
            </button>
          </div> : null}
        </div>
      )}
    </div>
  );
}

export { loadStoredPeriod, buildDashboardPeriodQuery };
