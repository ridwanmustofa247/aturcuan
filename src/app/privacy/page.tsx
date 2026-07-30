import type { Metadata } from 'next';
import PublicSiteLayout from '@/components/PublicSiteLayout';
import { siteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Kebijakan Privasi — AturCuan',
  description: 'Kebijakan privasi dan perlindungan data pengguna AturCuan.',
  alternates: { canonical: '/privacy' },
};

const updatedAt = '14 Juli 2026';

export default function PrivacyPage() {
  return (
    <PublicSiteLayout>
      <article className="legal-content glass-card-static">
        <h1>Kebijakan Privasi</h1>
        <p className="legal-updated">Terakhir diperbarui: {updatedAt}</p>

        <section>
          <p>
            Kebijakan Privasi ini mengatur pengumpulan, penggunaan, dan perlindungan data pribadi Pembeli yang
            menggunakan Platform {siteConfig.name} yang disediakan oleh {siteConfig.legalName}.
          </p>
        </section>

        <section>
          <h2>Pasal 1 — Informasi yang Kami Kumpulkan</h2>
          <ul>
            <li>Data akun: nama, email, dan informasi profil.</li>
            <li>Data bisnis: nama perusahaan, transaksi keuangan, kategori, dan anggota tim.</li>
            <li>Data teknis: log akses, perangkat, dan alamat IP untuk keamanan.</li>
          </ul>
        </section>

        <section>
          <h2>Pasal 2 — Penggunaan Data</h2>
          <p>
            Data digunakan untuk menyediakan layanan, autentikasi, dukungan pelanggan, penagihan langganan, dan
            peningkatan produk.
          </p>
        </section>

        <section>
          <h2>Pasal 3 — Penyimpanan & Keamanan</h2>
          <p>
            Kami menerapkan langkah keamanan wajar untuk melindungi data. Password disimpan dalam bentuk hash dan
            komunikasi dilakukan melalui koneksi terenkripsi (HTTPS).
          </p>
        </section>

        <section>
          <h2>Pasal 4 — Berbagi Data dengan Pihak Ketiga</h2>
          <p>
            Kami dapat membagikan data terbatas kepada penyedia layanan penting, seperti gateway pembayaran (Midtrans)
            untuk memproses transaksi langganan, dan penyedia email untuk notifikasi akun.
          </p>
        </section>

        <section>
          <h2>Pasal 5 — Hak Pengguna</h2>
          <p>
            Anda dapat meminta akses, koreksi, atau penghapusan data pribadi dengan menghubungi{' '}
            <a href={`mailto:${siteConfig.email}`}>{siteConfig.email}</a>, sesuai peraturan yang berlaku.
          </p>
        </section>

        <section>
          <h2>Pasal 6 — Cookie</h2>
          <p>Kami menggunakan cookie sesi untuk autentikasi dan preferensi tampilan (misalnya tema gelap/terang).</p>
        </section>

        <section>
          <h2>Pasal 7 — Kontak</h2>
          <p>
            Untuk pertanyaan privasi, hubungi kami di <a href="/contact">halaman Kontak</a> atau{' '}
            <a href={`mailto:${siteConfig.email}`}>{siteConfig.email}</a>.
          </p>
        </section>
      </article>
    </PublicSiteLayout>
  );
}
