'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { ArrowUpRight, Info, Link2, X } from 'lucide-react';
import MarketplacePlatformLogo from './MarketplacePlatformLogo';
import styles from './AdsIntegrationPanel.module.css';

const AD_PLATFORMS = [
  {
    id: 'tiktok',
    name: 'TikTok Ads',
    shopPlatform: 'tiktok_shop',
    description: 'Biaya iklan, performa kampanye, dan ROAS TikTok.',
    portalName: 'TikTok API for Business',
    portalUrl: 'https://business-api.tiktok.com/portal',
    steps: [
      {
        title: 'Siapkan aplikasi TikTok for Business',
        description: 'Pastikan akun developer dan aplikasi yang akan digunakan sudah disetujui TikTok.',
      },
      {
        title: 'Siapkan akses laporan iklan',
        description: 'Aplikasi membutuhkan izin membaca akun iklan dan laporan performa kampanye.',
      },
      {
        title: 'Tentukan akun iklan',
        description: 'Gunakan akun TikTok for Business yang memiliki akses ke akun iklan yang ingin ditautkan.',
      },
    ],
  },
  {
    id: 'shopee',
    name: 'Shopee Ads',
    shopPlatform: 'shopee',
    description: 'Biaya iklan, penjualan dari iklan, dan performa kampanye Shopee.',
    portalName: 'Shopee Open Platform',
    portalUrl: 'https://open.shopee.com/',
    steps: [
      {
        title: 'Siapkan aplikasi Shopee Open Platform',
        description: 'Pastikan aplikasi partner yang akan digunakan sudah mendapat persetujuan Shopee.',
      },
      {
        title: 'Pastikan akses laporan iklan',
        description: 'Ketersediaan laporan iklan mengikuti izin yang diberikan Shopee kepada aplikasi partner.',
      },
      {
        title: 'Tentukan toko yang akan ditautkan',
        description: 'Siapkan akun yang memiliki izin mengelola toko dan mengakses laporan iklannya.',
      },
    ],
  },
] as const;

type AdsPlatform = (typeof AD_PLATFORMS)[number];

export default function AdsIntegrationPanel({
  shopeeAvailable,
}: {
  shopeeAvailable: boolean;
}) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [selectedPlatform, setSelectedPlatform] = useState<AdsPlatform | null>(null);

  useEffect(() => {
    if (!selectedPlatform) return;
    const dialog = dialogRef.current;
    if (!dialog) return;

    dialog.showModal();
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
      if (dialog.open) dialog.close();
    };
  }, [selectedPlatform]);

  const closeDialog = () => dialogRef.current?.close();

  return (
    <section className={styles.section} aria-labelledby={`${id}-heading`}>
      <div className="marketplace-section-heading">
        <div>
          <h2 id={`${id}-heading`}>Koneksi iklan</h2>
          <p>Siapkan akses laporan biaya dan performa iklan untuk setiap platform.</p>
        </div>
      </div>
      <p className={styles.availability} id={`${id}-availability`}>
        <Info size={16} aria-hidden="true" />
        Penyambungan akun iklan belum tersedia. Tombol di bawah membuka panduan setup.
      </p>
      <div className="marketplace-integrations-grid">
        {AD_PLATFORMS.map((platform) => (
          <article
            key={platform.id}
            className={`glass-card-static marketplace-connect-card ${platform.id} ${styles.card}`}
          >
            <MarketplacePlatformLogo platform={platform.shopPlatform} label={platform.name} />
            <div className="marketplace-connect-copy">
              <div className="marketplace-connect-eyebrow-row">
                <span className="marketplace-connect-eyebrow">Integrasi iklan</span>
              </div>
              <h3>{platform.name}</h3>
              <p>{platform.description}</p>
            </div>
            <span className={`badge amber ${styles.status}`}>
              {platform.id === 'shopee' && !shopeeAvailable ? 'Beta terbatas' : 'Perlu setup'}
            </span>
            <button
              type="button"
              className={`btn btn-secondary ${styles.connectButton}`}
              aria-haspopup="dialog"
              aria-controls={`${id}-dialog`}
              aria-describedby={`${id}-availability`}
              onClick={() => setSelectedPlatform(platform)}
            >
              <Link2 size={16} aria-hidden="true" /> Hubungkan {platform.name}
            </button>
          </article>
        ))}
      </div>

      <dialog
        ref={dialogRef}
        id={`${id}-dialog`}
        className={styles.dialog}
        aria-labelledby={`${id}-dialog-title`}
        aria-describedby={`${id}-dialog-description`}
        onClose={() => setSelectedPlatform(null)}
        onKeyDown={(event) => {
          if (event.key !== 'Tab') return;
          const controls = event.currentTarget.querySelectorAll<HTMLElement>(
            'button:not([disabled]), a[href]'
          );
          const first = controls[0];
          const last = controls[controls.length - 1];
          if (event.shiftKey && document.activeElement === first) {
            event.preventDefault();
            last?.focus();
          } else if (!event.shiftKey && document.activeElement === last) {
            event.preventDefault();
            first?.focus();
          }
        }}
        onClick={(event) => {
          if (event.target === event.currentTarget) closeDialog();
        }}
      >
        {selectedPlatform ? (
          <div className={styles.dialogPanel}>
            <header className={styles.dialogHeader}>
              <MarketplacePlatformLogo
                platform={selectedPlatform.shopPlatform}
                label={selectedPlatform.name}
              />
              <div>
                <p className={styles.eyebrow}>Panduan integrasi iklan</p>
                <h2 id={`${id}-dialog-title`}>Siapkan {selectedPlatform.name}</h2>
              </div>
              <button
                type="button"
                className={`btn btn-ghost ${styles.closeButton}`}
                aria-label="Tutup panduan integrasi iklan"
                onClick={closeDialog}
              >
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <div className={styles.dialogBody}>
              <div className={styles.notice} id={`${id}-dialog-description`}>
                <Info size={18} aria-hidden="true" />
                <div>
                  <strong>Koneksi iklan belum aktif</strong>
                  <p>
                    Panduan ini membantu menyiapkan akses {selectedPlatform.name}.
                    Penyambungan akun iklan di AturCuan belum tersedia.
                  </p>
                </div>
              </div>
              {selectedPlatform.id === 'shopee' && !shopeeAvailable ? (
                <p className={styles.betaNote}>
                  Integrasi Shopee masih dalam beta terbatas. Hubungi admin AturCuan untuk akses beta.
                </p>
              ) : null}
              <ol className={styles.steps}>
                {selectedPlatform.steps.map((step, index) => (
                  <li key={step.title}>
                    <span className={styles.stepNumber} aria-hidden="true">{index + 1}</span>
                    <div>
                      <h3>{step.title}</h3>
                      <p>{step.description}</p>
                    </div>
                  </li>
                ))}
              </ol>
            </div>
            <footer className={styles.dialogFooter}>
              <button type="button" className="btn btn-secondary" onClick={closeDialog}>
                Tutup
              </button>
              <a
                className="btn btn-primary"
                href={selectedPlatform.portalUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                Buka {selectedPlatform.portalName}
                <ArrowUpRight size={16} aria-hidden="true" />
                <span className={styles.srOnly}> (tab baru)</span>
              </a>
            </footer>
          </div>
        ) : null}
      </dialog>
    </section>
  );
}
