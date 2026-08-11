import type { Metadata } from 'next';
import Link from 'next/link';
import PublicSiteLayout from '@/components/PublicSiteLayout';
import { siteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Tentang Kami - AturCuan',
  description:
    'Kenali ' + siteConfig.legalName + ', perusahaan teknologi Indonesia yang memiliki dan mengoperasikan AturCuan.',
  alternates: { canonical: '/about' },
};

const businessFacts = [
  { label: 'Nama badan hukum', value: siteConfig.legalName },
  { label: 'Nama produk dan merek', value: siteConfig.name },
  { label: 'Situs resmi', value: siteConfig.website, href: siteConfig.website },
  { label: 'Negara operasi', value: 'Indonesia' },
  { label: 'Jenis usaha', value: 'Perusahaan teknologi / Software as a Service (SaaS)' },
  { label: 'Email perusahaan', value: siteConfig.email, href: 'mailto:' + siteConfig.email },
];

export default function AboutPage() {
  return (
    <PublicSiteLayout>
      <article
        className="legal-content glass-card-static about-content"
        itemScope
        itemType="https://schema.org/Organization"
      >
        <header>
          <p className="about-eyebrow">Perusahaan di balik AturCuan</p>
          <h1>Tentang AturCuan</h1>
          <p className="about-lead">
            <strong itemProp="alternateName">{siteConfig.name}</strong> adalah platform perangkat lunak keuangan
            yang dimiliki dan dioperasikan oleh <strong itemProp="legalName">{siteConfig.legalName}</strong>,
            perusahaan teknologi yang beroperasi di Indonesia.
          </p>
          <p className="about-english-statement" lang="en">
            AturCuan is owned and operated by {siteConfig.legalName}.
          </p>
        </header>

        <section className="about-identity-panel" aria-labelledby="business-identity-title">
          <h2 id="business-identity-title">Identitas perusahaan</h2>
          <dl className="about-identity-grid">
            {businessFacts.map((fact) => (
              <div className="about-identity-item" key={fact.label}>
                <dt>{fact.label}</dt>
                <dd>
                  {fact.href ? (
                    <a
                      href={fact.href}
                      itemProp={
                        fact.label === 'Situs resmi'
                          ? 'url'
                          : fact.label === 'Email perusahaan'
                            ? 'email'
                            : undefined
                      }
                    >
                      {fact.value}
                    </a>
                  ) : (
                    fact.value
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </section>

        <section>
          <h2>Apa yang kami bangun</h2>
          <p>
            {siteConfig.legalName} mengembangkan {siteConfig.name} sebagai layanan software berbasis langganan
            untuk membantu UMKM dan pengguna pribadi mencatat pemasukan serta pengeluaran, mengelola rekening dan
            alokasi dana, membuat invoice, memantau operasional, dan menyusun laporan keuangan.
          </p>
        </section>

        <section>
          <h2>Layanan dan integrasi</h2>
          <p>
            Fokus layanan kami adalah penyediaan teknologi, pengolahan data yang diotorisasi pengguna, serta
            pelaporan. Integrasi marketplace dan platform pihak ketiga digunakan untuk membantu pengguna menyatukan
            data operasional dan kinerja usahanya di dalam {siteConfig.name}.
          </p>
        </section>

        <section>
          <h2>Transparansi perusahaan</h2>
          <p>
            Informasi mengenai pengelolaan data, penggunaan layanan, dan dukungan pelanggan tersedia dalam{' '}
            <Link href="/privacy">Kebijakan Privasi</Link>, <Link href="/terms">Syarat &amp; Ketentuan</Link>, serta{' '}
            <Link href="/contact">halaman Kontak</Link> kami.
          </p>
        </section>
      </article>
    </PublicSiteLayout>
  );
}
