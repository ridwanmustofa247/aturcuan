'use client';

import { type KeyboardEvent, useState } from 'react';
import BrandLogo from '@/components/BrandLogo';
import LandingFeaturePreview from '@/components/LandingFeaturePreview';
import { LANDING_FEATURE_PREVIEWS } from '@/lib/landing-feature-previews';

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
          {LANDING_FEATURE_PREVIEWS.map((item, index) => (
            <button
              key={item.id}
              id={`feature-tab-${item.id}`}
              type="button"
              role="tab"
              aria-selected={active === index}
              aria-controls="feature-panel"
              tabIndex={active === index ? 0 : -1}
              className={`lp-showcase-tab${active === index ? ' is-active' : ''}`}
              onClick={() => setActive(index)}
              onKeyDown={(event) => handleTabKeyDown(event, index)}
            >
              <span className="lp-showcase-tab-index">0{index + 1}</span>
              <span className="lp-showcase-tab-label">{item.label}</span>
              <span className="lp-showcase-tab-title">{item.title}</span>
              <span className="lp-showcase-tab-desc">{item.description}</span>
            </button>
          ))}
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
              <BrandLogo variant="mark" size={22} />
              <span>{current.label} · AturCuan</span>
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
