'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import {
  addMonths,
  differenceInCalendarDays,
  eachDayOfInterval,
  endOfDay,
  endOfMonth,
  endOfWeek,
  format,
  isAfter,
  isBefore,
  isSameDay,
  isSameMonth,
  startOfDay,
  startOfMonth,
  startOfWeek,
  subDays,
  subMonths,
} from 'date-fns';
import { id as idLocale } from 'date-fns/locale';
import { Calendar, ChevronLeft, ChevronRight } from 'lucide-react';

export type SyncDateRange = {
  from: Date;
  to: Date;
};

const MAX_SYNC_DAYS = 366;

type PresetId =
  | 'today'
  | 'yesterday'
  | 'this_week'
  | 'this_month'
  | 'last7'
  | 'last14'
  | 'last30'
  | 'last_month';

const PRESETS: Array<{ id: PresetId; label: string }> = [
  { id: 'today', label: 'Hari ini' },
  { id: 'yesterday', label: 'Kemarin' },
  { id: 'this_week', label: 'Minggu ini' },
  { id: 'this_month', label: 'Bulan ini' },
  { id: 'last7', label: '7 hari terakhir' },
  { id: 'last14', label: '14 hari terakhir' },
  { id: 'last30', label: '30 hari terakhir' },
  { id: 'last_month', label: 'Bulan lalu' },
];

function resolvePreset(id: PresetId, now = new Date()): SyncDateRange {
  const today = startOfDay(now);
  switch (id) {
    case 'today':
      return { from: today, to: endOfDay(today) };
    case 'yesterday': {
      const day = subDays(today, 1);
      return { from: day, to: endOfDay(day) };
    }
    case 'this_week':
      return {
        from: startOfWeek(today, { weekStartsOn: 1 }),
        to: endOfDay(today),
      };
    case 'this_month':
      return { from: startOfMonth(today), to: endOfDay(today) };
    case 'last7':
      return { from: subDays(today, 6), to: endOfDay(today) };
    case 'last14':
      return { from: subDays(today, 13), to: endOfDay(today) };
    case 'last30':
      return { from: subDays(today, 29), to: endOfDay(today) };
    case 'last_month': {
      const previous = subMonths(today, 1);
      return { from: startOfMonth(previous), to: endOfMonth(previous) };
    }
  }
}

export function defaultSyncDateRange(now = new Date()): SyncDateRange {
  // The normal sync only needs recent changes; older history remains available
  // through the explicit range picker when a backfill is needed.
  return resolvePreset('last7', now);
}

function formatRangeLabel(range: SyncDateRange) {
  return `${format(range.from, 'd MMM yyyy', { locale: idLocale })} - ${format(range.to, 'd MMM yyyy', { locale: idLocale })}`;
}

function clampRange(from: Date, to: Date): SyncDateRange | null {
  const start = startOfDay(from);
  const end = endOfDay(to);
  if (isAfter(start, end)) return null;
  if (differenceInCalendarDays(end, start) + 1 > MAX_SYNC_DAYS) return null;
  return { from: start, to: end };
}

function monthMatrix(month: Date) {
  const start = startOfWeek(startOfMonth(month), { weekStartsOn: 0 });
  const end = endOfWeek(endOfMonth(month), { weekStartsOn: 0 });
  return eachDayOfInterval({ start, end });
}

export default function SyncDateRangePicker({
  value,
  onChange,
  disabled,
}: {
  value: SyncDateRange;
  onChange: (next: SyncDateRange) => void;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<SyncDateRange>(value);
  const [hoverDay, setHoverDay] = useState<Date | null>(null);
  const [picking, setPicking] = useState<'start' | 'end'>('start');
  const [leftMonth, setLeftMonth] = useState(startOfMonth(value.from));
  const wrapRef = useRef<HTMLDivElement>(null);

  const toggleOpen = () => {
    if (open) {
      setOpen(false);
      return;
    }
    setDraft(value);
    setPicking('start');
    setHoverDay(null);
    setLeftMonth(startOfMonth(value.from));
    setOpen(true);
  };

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const rightMonth = addMonths(leftMonth, 1);
  const dayCount = differenceInCalendarDays(draft.to, draft.from) + 1;
  const previewRange = useMemo(() => {
    if (picking !== 'end' || !hoverDay) return draft;
    if (isBefore(hoverDay, draft.from)) {
      return { from: startOfDay(hoverDay), to: endOfDay(draft.from) };
    }
    return { from: draft.from, to: endOfDay(hoverDay) };
  }, [draft, hoverDay, picking]);

  const activePreset = PRESETS.find((preset) => {
    const resolved = resolvePreset(preset.id);
    return (
      isSameDay(resolved.from, value.from) && isSameDay(resolved.to, value.to)
    );
  })?.id;

  const selectDay = (day: Date) => {
    if (picking === 'start') {
      const next = { from: startOfDay(day), to: endOfDay(day) };
      setDraft(next);
      setPicking('end');
      setHoverDay(null);
      return;
    }
    const clamped = clampRange(
      isBefore(day, draft.from) ? day : draft.from,
      isBefore(day, draft.from) ? draft.from : day
    );
    if (!clamped) return;
    setDraft(clamped);
    setPicking('start');
    setHoverDay(null);
  };

  const applyPreset = (id: PresetId) => {
    const next = resolvePreset(id);
    setDraft(next);
    setLeftMonth(startOfMonth(next.from));
    setPicking('start');
    onChange(next);
    setOpen(false);
  };

  const applyDraft = () => {
    const clamped = clampRange(draft.from, draft.to);
    if (!clamped) return;
    onChange(clamped);
    setOpen(false);
  };

  const resetDraft = () => {
    const next = defaultSyncDateRange();
    setDraft(next);
    setLeftMonth(startOfMonth(next.from));
    setPicking('start');
  };

  const renderMonth = (month: Date) => {
    const days = monthMatrix(month);
    return (
      <div className="marketplace-sync-calendar-month" key={month.toISOString()}>
        <div className="marketplace-sync-calendar-caption">
          {format(month, 'MMMM yyyy', { locale: idLocale })}
        </div>
        <div className="marketplace-sync-calendar-weekdays">
          {['M', 'S', 'S', 'R', 'K', 'J', 'S'].map((label, index) => (
            <span key={`${label}-${index}`}>{label}</span>
          ))}
        </div>
        <div className="marketplace-sync-calendar-grid">
          {days.map((day) => {
            const inMonth = isSameMonth(day, month);
            const selectedStart = isSameDay(day, previewRange.from);
            const selectedEnd = isSameDay(day, previewRange.to);
            const inRange =
              !selectedStart &&
              !selectedEnd &&
              isAfter(day, previewRange.from) &&
              isBefore(day, previewRange.to);
            return (
              <button
                key={day.toISOString()}
                type="button"
                className={[
                  'marketplace-sync-calendar-day',
                  inMonth ? '' : 'is-outside',
                  selectedStart || selectedEnd ? 'is-selected' : '',
                  selectedStart ? 'is-start' : '',
                  selectedEnd ? 'is-end' : '',
                  inRange ? 'is-in-range' : '',
                ]
                  .filter(Boolean)
                  .join(' ')}
                onClick={() => selectDay(day)}
                onMouseEnter={() => setHoverDay(day)}
                onMouseLeave={() => setHoverDay(null)}
              >
                {format(day, 'd')}
              </button>
            );
          })}
        </div>
      </div>
    );
  };

  return (
    <div className="marketplace-sync-range" ref={wrapRef}>
      <button
        type="button"
        className="marketplace-sync-range-trigger"
        onClick={toggleOpen}
        disabled={disabled}
        aria-expanded={open}
        aria-haspopup="dialog"
      >
        <Calendar size={16} />
        <span>{formatRangeLabel(value)}</span>
      </button>
      {open ? (
        <div className="marketplace-sync-range-popover" role="dialog" aria-label="Pilih rentang sinkronisasi">
          <div className="marketplace-sync-range-body">
            <aside className="marketplace-sync-range-presets">
              {PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={activePreset === preset.id || (
                    isSameDay(resolvePreset(preset.id).from, draft.from) &&
                    isSameDay(resolvePreset(preset.id).to, draft.to)
                  ) ? 'is-active' : undefined}
                  onClick={() => applyPreset(preset.id)}
                >
                  {preset.label}
                </button>
              ))}
            </aside>
            <div className="marketplace-sync-range-calendars">
              <div className="marketplace-sync-calendar-nav">
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setLeftMonth((current) => subMonths(current, 1))}
                  aria-label="Bulan sebelumnya"
                >
                  <ChevronLeft size={16} />
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setLeftMonth((current) => addMonths(current, 1))}
                  aria-label="Bulan berikutnya"
                >
                  <ChevronRight size={16} />
                </button>
              </div>
              <div className="marketplace-sync-calendar-pair">
                {renderMonth(leftMonth)}
                {renderMonth(rightMonth)}
              </div>
            </div>
          </div>
          <div className="marketplace-sync-range-footer">
            <span>
              {formatRangeLabel(draft)} ({dayCount} hari)
            </span>
            <div className="marketplace-sync-range-footer-actions">
              <button type="button" className="btn btn-ghost btn-sm" onClick={resetDraft}>
                Reset
              </button>
              <small>Maks {MAX_SYNC_DAYS} hari</small>
              <button type="button" className="btn btn-primary btn-sm" onClick={applyDraft}>
                Terapkan
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
