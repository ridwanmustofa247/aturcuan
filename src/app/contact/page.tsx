import type { Metadata } from 'next';
import { Mail, MapPin, Phone } from 'lucide-react';
import Link from 'next/link';
import PublicSiteLayout from '@/components/PublicSiteLayout';
import { siteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Kontak — AturCuan',
  description: 'Hubungi tim AturCuan untuk dukungan, penjualan, dan pertanyaan langganan.',
  alternates: { canonical: '/contact' },
};

export default function ContactPage() {
  const phoneHref = siteConfig.phone.replace(/[^\d+]/g, '');
  const waHref = `https://wa.me/${siteConfig.whatsapp.replace(/\D/g, '')}`;

  return (
    <PublicSiteLayout>
      <div className="contact-page-wrap">
        <div className="legal-content glass-card-static" style={{ marginBottom: 20 }}>
          <h1 style={{ marginTop: 0 }}>Hubungi Kami</h1>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            {siteConfig.name} dimiliki dan dioperasikan oleh <strong>{siteConfig.legalName}</strong>. Informasi
            perusahaan selengkapnya tersedia di <Link href="/about">halaman Tentang Kami</Link>.
          </p>
          <p style={{ color: 'var(--text-secondary)', lineHeight: 1.7 }}>
            Tim {siteConfig.name} siap membantu pertanyaan seputar produk, langganan, pembayaran, dan dukungan
            teknis. Jam operasional: Senin–Jumat, 09.00–17.00 WIB.
          </p>
        </div>

        <div className="contact-grid">
          <div className="glass-card-static contact-card">
            <Phone size={22} style={{ color: 'var(--emerald)', marginBottom: 12 }} />
            <h3>Telepon</h3>
            <p>
              <a href={`tel:${phoneHref}`}>{siteConfig.phone}</a>
            </p>
            <p style={{ fontSize: '0.8125rem', color: 'var(--text-tertiary)', margin: 0 }}>
              Dapat dihubungi pada jam operasional
            </p>
          </div>

          <div className="glass-card-static contact-card">
            <Mail size={22} style={{ color: 'var(--blue)', marginBottom: 12 }} />
            <h3>Email</h3>
            <p>
              <a href={`mailto:${siteConfig.email}`}>{siteConfig.email}</a>
            </p>
            <p style={{ fontSize: '0.8125rem', color: 'var(--text-tertiary)', margin: 0 }}>
              Respons dalam 1–2 hari kerja
            </p>
          </div>

          <div className="glass-card-static contact-card">
            <MapPin size={22} style={{ color: 'var(--purple)', marginBottom: 12 }} />
            <h3>Alamat</h3>
            <p style={{ marginBottom: 8 }}>{siteConfig.legalName}</p>
            <p style={{ margin: 0 }}>{siteConfig.address}</p>
          </div>
        </div>

        <div className="glass-card-static" style={{ marginTop: 20, padding: 24 }}>
          <h3 style={{ marginTop: 0 }}>WhatsApp</h3>
          <p style={{ color: 'var(--text-secondary)' }}>
            Butuh bantuan cepat? Chat kami di WhatsApp.
          </p>
          <a href={waHref} className="btn btn-primary" target="_blank" rel="noopener noreferrer">
            Chat WhatsApp
          </a>
        </div>
        <div className="glass-card-static" style={{ marginTop: 20, padding: 24 }}>
          <h3 style={{ marginTop: 0 }}>Sudah memiliki akun?</h3>
          <p style={{ color: 'var(--text-secondary)' }}>
            Buat tiket, lampirkan bukti, dan pantau balasan Tim AturCuan langsung dari Pusat Bantuan.
          </p>
          <Link href="/support" className="btn btn-secondary">
            Buka Pusat Bantuan
          </Link>
        </div>
      </div>
    </PublicSiteLayout>
  );
}
