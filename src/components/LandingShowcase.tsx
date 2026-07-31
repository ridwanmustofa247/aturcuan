'use client';

import { type KeyboardEvent, useState } from 'react';
import {
  ArrowLeftRight,
  BarChart3,
  Check,
  FileText,
  HandCoins,
  LayoutDashboard,
  MessageCircle,
  ShoppingBag,
  Users,
  Wallet,
  type LucideIcon,
} from 'lucide-react';
import BrandLogo from '@/components/BrandLogo';
import LandingFeaturePreview from '@/components/LandingFeaturePreview';
import {
  LANDING_FEATURE_PREVIEWS,
  type LandingPreviewId,
} from '@/lib/landing-feature-previews';

const FEATURE_ICONS: Record<LandingPreviewId, LucideIcon> = {
  dashboard: LayoutDashboard,
  transactions: ArrowLeftRight,
  budget: Wallet,
  invoicing: FileText,
  debts: HandCoins,
  payroll: Users,
  marketplace: ShoppingBag,
  reports: BarChart3,
  whatsapp: MessageCircle,
};

export default function LandingShowcase() {
  const [active, setActive] = useState(0);
  const current = LANDING_FEATURE_PREVIEWS[active];

  const selectTab = (index: number) => {
    setActive(index);
    document.getElementById(`feature-tab-${LANDING_FEATURE_PREVIEWS[index].id}`)?.focus();
  };

  const handleTabKeyDown = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    let next = index;

    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      next = (index + 1) % LANDING_FEATURE_PREVIEWS.length;
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      next = (index - 1 + LANDING_FEATURE_PREVIEWS.length) % LANDING_FEATURE_PREVIEWS.length;
    } else if (event.key === 'Home') {
      next = 0;
    } else if (event.key === 'End') {
      next = LANDING_FEATURE_PREVIEWS.length - 1;
    } else {
      return;
    }

    event.preventDefault();
    selectTab(next);
  };

  return (
    <div className="lp-showcase">
      <div className="lp-showcase-copy">
        <p className="lp-section-eyebrow">Lihat produknya</p>
        <h2>Satu ruang kerja untuk seluruh alur keuangan Anda</h2>
        <p className="lp-section-lead">
          Pilih fitur dan lihat bagaimana AturCuan mengubah data harian menjadi keputusan yang lebih jelas.
        </p>

        <div className="lp-showcase-tabs" role="tablist" aria-label="Fitur produk" aria-orientation="vertical">
          {LANDING_FEATURE_PREVIEWS.map((item, index) => {
            const Icon = FEATURE_ICONS[item.id];
            const isActive = active === index;

            return (
              <button
                key={item.id}
                id={`feature-tab-${item.id}`}
                type="button"
                role="tab"
                aria-selected={isActive}
                aria-controls="feature-panel"
                tabIndex={isActive ? 0 : -1}
                className={`lp-showcase-tab${isActive ? ' is-active' : ''}`}
                onClick={() => setActive(index)}
                onKeyDown={(event) => handleTabKeyDown(event, index)}
              >
                <span className="lp-showcase-tab-icon" aria-hidden>
                  <Icon size={17} strokeWidth={2} />
                </span>
                <span className="lp-showcase-tab-content">
                  <span className="lp-showcase-tab-meta">
                    <span className="lp-showcase-tab-label">{item.label}</span>
                    <span className={`lp-showcase-tab-badge${item.badge === 'Pro' ? ' is-pro' : ''}`}>
                      {item.badge}
                    </span>
                  </span>
                  <span className="lp-showcase-tab-title">{item.title}</span>
                </span>
                <span className="lp-showcase-tab-index" aria-hidden>
                  {String(index + 1).padStart(2, '0')}
                </span>
              </button>
            );
          })}
        </div>

        <div className="lp-showcase-active-detail" aria-live="polite">
          <div className="lp-showcase-active-detail-head">
            <span>Detail fitur</span>
            <span className={`lp-showcase-tab-badge${current.badge === 'Pro' ? ' is-pro' : ''}`}>
              {current.badge}
            </span>
          </div>
          <strong>{current.title}</strong>
          <p>{current.description}</p>
          <div className="lp-showcase-active-points">
            {current.points.map((point) => (
              <span key={point}>
                <Check size={13} />
                {point}
              </span>
            ))}
          </div>
        </div>
      </div>

      <div
        id="feature-panel"
        className="lp-showcase-stage"
        role="tabpanel"
        aria-labelledby={`feature-tab-${current.id}`}
        tabIndex={0}
      >
        <div className="lp-window lp-window-glow">
          <div className="lp-window-bar">
            <div className="lp-window-dots" aria-hidden>
              <span />
              <span />
              <span />
            </div>
            <div className="lp-window-brand">
              <BrandLogo variant="wordmark" size={17} className="lp-window-wordmark" />
              <span className="lp-window-feature-name">{current.label}</span>
            </div>
            <span className="lp-window-status">Live preview</span>
          </div>
          <div className="lp-window-body lp-window-body--preview">
            <LandingFeaturePreview key={current.id} id={current.id} />
          </div>
        </div>
      </div>
    </div>
  );
}
