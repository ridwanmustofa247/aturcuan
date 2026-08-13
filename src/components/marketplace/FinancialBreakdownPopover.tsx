'use client';

import { CircleHelp } from 'lucide-react';
import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { formatCurrency } from '@/lib/utils';
import styles from './FinancialBreakdown.module.css';

export type FinancialBreakdownLine = {
  label: string;
  value: number;
  operation?: 'subtract' | 'add' | 'result';
  divider?: boolean;
};

type FinancialBreakdownProps = {
  title: string;
  description?: string;
  lines: FinancialBreakdownLine[];
  totalLabel: string;
  totalValue: number;
  totalOperation?: 'subtract' | 'result';
  tone?: 'cost' | 'profit' | 'loss';
  estimated?: boolean;
  ariaLabel: string;
};

type PanelPosition = {
  left: number;
  top: number;
  width: number;
  side: 'top' | 'bottom';
};

const VIEWPORT_GUTTER = 12;
const PANEL_MAX_WIDTH = 320;

function displayedValue(value: number, operation: FinancialBreakdownLine['operation']) {
  if (operation === 'subtract') return `−${formatCurrency(Math.abs(value))}`;
  if (operation === 'add') return `+${formatCurrency(Math.abs(value))}`;
  return formatCurrency(value);
}

export default function FinancialBreakdown({
  title,
  description,
  lines,
  totalLabel,
  totalValue,
  totalOperation = 'result',
  tone = 'cost',
  estimated = false,
  ariaLabel,
}: FinancialBreakdownProps) {
  const [open, setOpen] = useState(false);
  const [position, setPosition] = useState<PanelPosition | null>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const pinnedRef = useRef(false);
  const closeTimerRef = useRef<number | null>(null);
  const panelId = useId();

  const cancelClose = useCallback(() => {
    if (closeTimerRef.current != null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
  }, []);

  const close = useCallback(() => {
    cancelClose();
    pinnedRef.current = false;
    setOpen(false);
  }, [cancelClose]);

  const closeSoon = useCallback(() => {
    if (pinnedRef.current) return;
    cancelClose();
    closeTimerRef.current = window.setTimeout(() => setOpen(false), 120);
  }, [cancelClose]);

  const updatePosition = useCallback(() => {
    const trigger = triggerRef.current;
    const panel = panelRef.current;
    if (!trigger || !panel) return;

    const triggerRect = trigger.getBoundingClientRect();
    const width = Math.min(PANEL_MAX_WIDTH, window.innerWidth - VIEWPORT_GUTTER * 2);
    const panelHeight = panel.offsetHeight;
    const idealLeft = triggerRect.left + triggerRect.width / 2 - width / 2;
    const left = Math.min(
      Math.max(VIEWPORT_GUTTER, idealLeft),
      window.innerWidth - width - VIEWPORT_GUTTER
    );
    const fitsBelow = triggerRect.bottom + 10 + panelHeight <= window.innerHeight - VIEWPORT_GUTTER;
    const side = fitsBelow ? 'bottom' : 'top';
    const top = fitsBelow
      ? triggerRect.bottom + 10
      : Math.max(VIEWPORT_GUTTER, triggerRect.top - panelHeight - 10);

    setPosition({ left, top, width, side });
  }, []);

  const setPanelNode = useCallback(
    (node: HTMLDivElement | null) => {
      panelRef.current = node;
      if (node) updatePosition();
    },
    [updatePosition]
  );

  useEffect(() => {
    if (!open) return;

    const onPointerDown = (event: PointerEvent) => {
      const target = event.target as Node;
      if (triggerRef.current?.contains(target) || panelRef.current?.contains(target)) return;
      close();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        close();
        triggerRef.current?.focus();
      }
    };

    document.addEventListener('pointerdown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [close, open, updatePosition]);

  useEffect(() => () => cancelClose(), [cancelClose]);

  const toneClass = tone === 'profit' ? styles.profit : tone === 'loss' ? styles.loss : '';
  const panel = open ? (
    <div
      ref={setPanelNode}
      id={panelId}
      role="tooltip"
      className={`${styles.panel} ${toneClass} ${
        position?.side === 'top' ? styles.opensTop : styles.opensBottom
      }`}
      style={
        position
          ? { left: position.left, top: position.top, width: position.width }
          : { visibility: 'hidden', left: 0, top: 0, width: PANEL_MAX_WIDTH }
      }
      onPointerEnter={(event) => {
        if (event.pointerType === 'mouse') cancelClose();
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') closeSoon();
      }}
    >
      <div className={styles.header}>
        <div>
          <span className={styles.kicker}>Rincian hitungan</span>
          <strong>{title}</strong>
        </div>
        {estimated ? <span className={styles.badge}>Estimasi</span> : null}
      </div>
      {description ? <p>{description}</p> : null}
      <div className={styles.lines}>
        {lines.map((line, index) => (
          <div
            className={`${styles.line} ${line.divider ? styles.hasDivider : ''}`}
            key={`${line.label}-${index}`}
          >
            <span>{line.label}</span>
            <strong
              className={`${styles.lineValue} ${
                line.operation === 'subtract'
                  ? styles.deduction
                  : line.operation === 'add'
                    ? styles.addition
                    : ''
              }`}
            >
              {displayedValue(line.value, line.operation)}
            </strong>
          </div>
        ))}
      </div>
      <div className={styles.total}>
        <span>{totalLabel}</span>
        <strong>{displayedValue(totalValue, totalOperation)}</strong>
      </div>
    </div>
  ) : null;

  return (
    <span
      className={styles.triggerWrap}
      onPointerEnter={(event) => {
        if (event.pointerType !== 'mouse') return;
        cancelClose();
        setOpen(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === 'mouse') closeSoon();
      }}
    >
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-label={ariaLabel}
        aria-expanded={open}
        aria-describedby={open ? panelId : undefined}
        onClick={(event) => {
          if (event.detail === 0) {
            setOpen(true);
            return;
          }
          pinnedRef.current = !pinnedRef.current;
          setOpen(pinnedRef.current);
        }}
        onFocus={() => {
          cancelClose();
          setOpen(true);
        }}
        onBlur={closeSoon}
      >
        <CircleHelp size={14} strokeWidth={2.2} aria-hidden />
      </button>
      {typeof document !== 'undefined' && panel ? createPortal(panel, document.body) : null}
    </span>
  );
}
