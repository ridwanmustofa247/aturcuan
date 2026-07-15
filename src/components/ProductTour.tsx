'use client';

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useRouter } from 'next/navigation';
import { ArrowLeft, ArrowRight, X } from 'lucide-react';
import type { TutorialStep } from '@/lib/tutorial';
import { PAGE_TOURS, type TourPlacement } from '@/lib/product-tour';

type ProductTourProps = {
  phase: Exclude<TutorialStep, 'SETUP' | 'DONE'>;
};

type Rect = { top: number; left: number; width: number; height: number };
type Side = Exclude<TourPlacement, 'auto'>;

const PAD = 8;
const GAP = 16;
const MARGIN = 12;
const TIP_W = 340;
/** Max spotlight height so tip always has room outside the hole */
const TIP_RESERVE = 200;

function overlapArea(a: Rect, b: Rect) {
  const x = Math.max(0, Math.min(a.left + a.width, b.left + b.width) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.top + a.height, b.top + b.height) - Math.max(a.top, b.top));
  return x * y;
}

function clampTip(top: number, left: number, tipW: number, tipH: number) {
  return {
    top: Math.max(MARGIN, Math.min(top, window.innerHeight - tipH - MARGIN)),
    left: Math.max(MARGIN, Math.min(left, window.innerWidth - tipW - MARGIN)),
  };
}

/** Build tip candidates around the spotlight; score so tip never sits on top of it. */
function placeTipCard(
  spot: Rect,
  tipW: number,
  tipH: number,
  preferred?: TourPlacement
): { top: number; left: number; placement: Side } {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const cx = spot.left + spot.width / 2;

  const raw: { placement: Side; top: number; left: number }[] = [
    { placement: 'bottom', top: spot.top + spot.height + GAP, left: cx - tipW / 2 },
    { placement: 'top', top: spot.top - tipH - GAP, left: cx - tipW / 2 },
    { placement: 'right', top: spot.top, left: spot.left + spot.width + GAP },
    { placement: 'left', top: spot.top, left: spot.left - tipW - GAP },
    // Align mid vertically on the sides (better for medium targets)
    {
      placement: 'right',
      top: spot.top + spot.height / 2 - tipH / 2,
      left: spot.left + spot.width + GAP,
    },
    {
      placement: 'left',
      top: spot.top + spot.height / 2 - tipH / 2,
      left: spot.left - tipW - GAP,
    },
    // Dock fallbacks — always in viewport free space
    { placement: 'bottom', top: vh - tipH - MARGIN, left: MARGIN },
    { placement: 'bottom', top: vh - tipH - MARGIN, left: vw - tipW - MARGIN },
    { placement: 'top', top: MARGIN, left: MARGIN },
    { placement: 'top', top: MARGIN, left: vw - tipW - MARGIN },
  ];

  let best: { top: number; left: number; placement: Side; score: number } | null = null;

  for (const c of raw) {
    const pos = clampTip(c.top, c.left, tipW, tipH);
    const tipRect: Rect = { top: pos.top, left: pos.left, width: tipW, height: tipH };
    const overlap = overlapArea(tipRect, spot);
    const inView =
      pos.top >= MARGIN - 1 &&
      pos.left >= MARGIN - 1 &&
      pos.top + tipH <= vh - MARGIN + 1 &&
      pos.left + tipW <= vw - MARGIN + 1;

    // Prefer preferred side; heavily penalize any overlap with spotlight
    let score = -overlap * 20;
    if (overlap === 0) score += 5000;
    if (inView) score += 200;
    if (preferred && preferred !== 'auto' && c.placement === preferred) score += 80;
    // Prefer side with more natural free space
    if (c.placement === 'bottom') score += Math.max(0, vh - (spot.top + spot.height) - tipH);
    if (c.placement === 'top') score += Math.max(0, spot.top - tipH);
    if (c.placement === 'right') score += Math.max(0, vw - (spot.left + spot.width) - tipW);
    if (c.placement === 'left') score += Math.max(0, spot.left - tipW);

    if (!best || score > best.score) {
      best = { ...pos, placement: c.placement, score };
    }
  }

  return best
    ? { top: best.top, left: best.left, placement: best.placement }
    : { top: MARGIN, left: MARGIN, placement: 'bottom' };
}

/** Spotlight = visible slice of target, capped so tip always has room. */
function buildSpotlight(el: HTMLElement): Rect {
  const r = el.getBoundingClientRect();
  const full: Rect = {
    top: r.top - PAD,
    left: r.left - PAD,
    width: r.width + PAD * 2,
    height: r.height + PAD * 2,
  };

  const vh = window.innerHeight;
  const vw = window.innerWidth;
  // Leave room for the tip card; still allow tall sections (both category cards)
  const maxH = Math.max(180, vh - MARGIN * 2 - TIP_RESERVE);

  // Intersect with viewport first
  const top = Math.max(full.top, MARGIN);
  const left = Math.max(full.left, MARGIN);
  const bottom = Math.min(full.top + full.height, vh - MARGIN);
  const right = Math.min(full.left + full.width, vw - MARGIN);
  let height = Math.max(0, bottom - top);
  let width = Math.max(0, right - left);

  // Cap tall panels — highlight the top portion (header + few rows)
  if (height > maxH) {
    height = maxH;
  }

  return { top, left, width, height };
}

export default function ProductTour({ phase }: ProductTourProps) {
  const router = useRouter();
  const config = PAGE_TOURS[phase];
  const [active, setActive] = useState(false);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [rect, setRect] = useState<Rect | null>(null);
  const [mounted, setMounted] = useState(false);
  const [tipSize, setTipSize] = useState({ w: TIP_W, h: 200 });
  const [tipPos, setTipPos] = useState<{ top: number; left: number; placement: Side }>({
    top: 80,
    left: 24,
    placement: 'bottom',
  });
  const tipRef = useRef<HTMLDivElement>(null);

  const beat = config.beats[index];
  const isLast = index >= config.beats.length - 1;

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await fetch('/api/setup');
        if (!res.ok || cancelled) return;
        const data = await res.json();
        if (!cancelled && data.isComplete && data.tutorialStep === phase) {
          setActive(true);
          setIndex(0);
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [phase]);

  const measure = useCallback(
    (scroll = false) => {
      if (!active || !beat) return;
      const el = document.querySelector(`[data-tour="${beat.target}"]`) as HTMLElement | null;
      if (!el) {
        setRect(null);
        return;
      }
      if (scroll) {
        el.scrollIntoView({ block: 'start', behavior: 'smooth', inline: 'nearest' });
      }
      // After scroll, re-read bounds
      const spot = buildSpotlight(el);
      setRect(spot);
    },
    [active, beat]
  );

  useLayoutEffect(() => {
    measure(true);
  }, [measure, index]);

  useEffect(() => {
    if (!active) return;
    const onResize = () => measure(false);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);

    const retry = window.setInterval(() => measure(false), 200);
    const stopRetry = window.setTimeout(() => window.clearInterval(retry), 4000);
    const afterScroll = window.setTimeout(() => measure(false), 450);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
      window.clearInterval(retry);
      window.clearTimeout(stopRetry);
      window.clearTimeout(afterScroll);
    };
  }, [active, measure, index]);

  // Measure tip + place without overlapping spotlight
  useLayoutEffect(() => {
    if (!active) return;
    const tipEl = tipRef.current;
    const w = tipEl?.offsetWidth || TIP_W;
    const h = tipEl?.offsetHeight || 200;
    setTipSize({ w, h });
    if (rect) {
      setTipPos(placeTipCard(rect, w, h, beat?.placement));
    } else {
      setTipPos({ top: 80, left: MARGIN, placement: 'bottom' });
    }
  }, [active, rect, beat, index, beat?.body, beat?.title]);

  const persist = useCallback(
    async (step: TutorialStep, href?: string) => {
      setBusy(true);
      try {
        await fetch('/api/setup', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ step }),
        });
        setActive(false);
        if (href) router.push(href);
      } finally {
        setBusy(false);
      }
    },
    [router]
  );

  const onNext = useCallback(async () => {
    if (!isLast) {
      setIndex((i) => i + 1);
      return;
    }
    await persist(config.completeStep, config.completeHref);
  }, [isLast, persist, config.completeStep, config.completeHref]);

  const onPrev = useCallback(() => {
    if (index > 0) setIndex((i) => i - 1);
  }, [index]);

  useEffect(() => {
    if (!active) return;
    const onKey = (e: KeyboardEvent) => {
      if (busy) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        void persist('DONE');
      } else if (e.key === 'ArrowRight' || e.key === 'Enter') {
        e.preventDefault();
        void onNext();
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        onPrev();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [active, busy, persist, onNext, onPrev]);

  if (!mounted || !active || !beat) return null;

  return createPortal(
    <div className="product-tour" role="dialog" aria-modal="true" aria-labelledby="product-tour-title">
      <svg className="product-tour-overlay" width="100%" height="100%">
        <defs>
          <mask id={`tour-mask-${phase}`}>
            <rect x="0" y="0" width="100%" height="100%" fill="white" />
            {rect && (
              <rect
                x={rect.left}
                y={rect.top}
                width={rect.width}
                height={rect.height}
                rx="10"
                fill="black"
              />
            )}
          </mask>
        </defs>
        <rect
          x="0"
          y="0"
          width="100%"
          height="100%"
          fill="rgba(2, 6, 14, 0.78)"
          mask={`url(#tour-mask-${phase})`}
        />
      </svg>

      {rect && (
        <div
          className="product-tour-spotlight"
          style={{
            top: rect.top,
            left: rect.left,
            width: rect.width,
            height: rect.height,
          }}
        />
      )}

      <div
        ref={tipRef}
        className={`product-tour-card product-tour-card--${tipPos.placement}`}
        style={{ top: tipPos.top, left: tipPos.left, width: tipSize.w }}
      >
        <div className="product-tour-card-meta">
          Langkah {index + 1} / {config.beats.length}
        </div>
        <h3 id="product-tour-title">{beat.title}</h3>
        <p>{beat.body}</p>
        {!rect && (
          <p className="product-tour-missing">
            Area belum siap ditampilkan. Klik Lanjut untuk langkah berikutnya.
          </p>
        )}
        <div className="product-tour-card-actions">
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy}
            onClick={() => persist('DONE')}
          >
            Lewati
          </button>
          <div className="product-tour-card-nav">
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              disabled={busy || index === 0}
              onClick={onPrev}
              aria-label="Sebelumnya"
            >
              <ArrowLeft size={14} />
            </button>
            <button
              type="button"
              className="btn btn-primary btn-sm"
              disabled={busy}
              onClick={onNext}
            >
              {isLast ? config.completeLabel : 'Lanjut'}
              {!isLast && <ArrowRight size={14} />}
            </button>
          </div>
        </div>
        <button
          type="button"
          className="btn-ghost product-tour-close"
          aria-label="Tutup tutorial"
          disabled={busy}
          onClick={() => persist('DONE')}
        >
          <X size={16} />
        </button>
      </div>
    </div>,
    document.body
  );
}
