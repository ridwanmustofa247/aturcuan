import type { Metadata } from 'next';
import PublicSiteLayout from '@/components/PublicSiteLayout';
import { siteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Kebijakan Privasi — AturCuan',
  description: 'Kebijakan privasi dan perlindungan data pengguna AturCuan.',
  alternates: { canonical: '/privacy' },
};

const updatedAt = '12 Agustus 2026';

export default function PrivacyPage() {
  return (
    <PublicSiteLayout>
      <article className="legal-content glass-card-static">
        <h1>Kebijakan Privasi</h1>
        <p className="legal-updated">Terakhir diperbarui: {updatedAt}</p>

        <section>
          <p>
            <strong>{siteConfig.name}</strong> adalah merek dan platform perangkat lunak yang dimiliki serta
            dioperasikan oleh <strong>{siteConfig.legalName}</strong>. Kebijakan Privasi ini mengatur pengumpulan,
            penggunaan, dan perlindungan data pribadi pengguna platform tersebut.
          </p>
        </section>

        <section>
          <h2>Pasal 1 — Informasi yang Kami Kumpulkan</h2>
          <ul>
            <li>Data akun: nama, email, dan informasi profil.</li>
            <li>
              Jika Anda memilih Masuk dengan Google: nama, alamat email, dan foto profil
              yang diberikan Google setelah Anda memberikan persetujuan.
            </li>
            <li>Data bisnis: nama perusahaan, transaksi keuangan, kategori, dan anggota tim.</li>
            <li>
              Data dukungan: isi tiket, riwayat percakapan, serta screenshot atau PDF yang
              Anda lampirkan untuk membantu penyelesaian masalah.
            </li>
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
          <h2>Pasal 3 — Masuk dengan Google dan Data Google</h2>
          <p>
            Masuk dengan Google adalah pilihan opsional untuk membuat atau mengakses akun AturCuan.
            Melalui Google OAuth, setelah persetujuan Anda, AturCuan hanya menerima nama,
            alamat email, dan foto profil.
          </p>
          <ul>
            <li>
              Data tersebut digunakan untuk memverifikasi identitas, membuat dan mengelola akun,
              serta menampilkan profil pengguna.
            </li>
            <li>
              Data disimpan sebagai bagian dari akun AturCuan selama akun aktif atau sampai Anda
              meminta penghapusan akun.
            </li>
            <li>
              Data Google tidak dijual, tidak digunakan untuk iklan, dan tidak dibagikan kepada
              pihak lain kecuali penyedia layanan yang diperlukan atau jika diwajibkan oleh hukum.
            </li>
          </ul>
          <p>
            AturCuan tidak meminta akses ke Gmail, Google Drive, kontak, kalender, maupun data
            keuangan dari akun Google Anda.
          </p>
        </section>

        <section>
          <h2>Pasal 4 — Penyimpanan & Keamanan</h2>
          <p>
            Kami menerapkan langkah keamanan wajar untuk melindungi data. Password disimpan dalam bentuk hash dan
            komunikasi dilakukan melalui koneksi terenkripsi (HTTPS).
          </p>
          <p>
            Lampiran tiket dukungan disimpan secara privat dan hanya dapat diakses oleh pengguna
            workspace yang berhak serta petugas AturCuan yang menangani dukungan. Data dukungan
            disimpan selama diperlukan untuk menyelesaikan masalah dan memenuhi kewajiban hukum.
          </p>
        </section>

        <section>
          <h2>Pasal 5 — Berbagi Data dengan Pihak Ketiga</h2>
          <p>
            Kami dapat membagikan data terbatas kepada penyedia layanan penting, seperti gateway pembayaran (Midtrans)
            untuk memproses transaksi langganan, dan penyedia email untuk notifikasi akun.
          </p>
        </section>

        <section>
          <h2>Pasal 6 — Hak Pengguna</h2>
          <p>
            Anda dapat meminta akses, koreksi, atau penghapusan data pribadi dengan menghubungi{' '}
            <a href={`mailto:${siteConfig.email}`}>{siteConfig.email}</a>, sesuai peraturan yang berlaku.
          </p>
        </section>

        <section>
          <h2>Pasal 7 — Cookie</h2>
          <p>
            Kami menggunakan cookie esensial untuk autentikasi, keamanan sesi, dan preferensi
            tampilan. Cookie ini diperlukan agar layanan dapat berfungsi.
          </p>
          <p>
            Dengan persetujuan Anda, kami juga menggunakan Meta Pixel dan TikTok Pixel pada
            halaman publik untuk mengukur efektivitas iklan Facebook, Instagram, dan TikTok.
            Pelacakan pemasaran tidak dimuat sebelum persetujuan diberikan dan tidak digunakan
            pada halaman keuangan yang telah diautentikasi. Kami tidak mengirimkan saldo,
            transaksi, invoice, payroll, password, OTP, atau isi akun kepada Meta maupun TikTok.
          </p>
          <p>
            Anda dapat menolak cookie non-esensial tanpa kehilangan akses ke fungsi AturCuan dan
            dapat mengubah pilihan melalui tombol Pengaturan cookie pada halaman publik.
          </p>
        </section>

        <section>
          <h2>Pasal 8 — Kontak</h2>
          <p>
            Untuk pertanyaan privasi, hubungi kami di <a href="/contact">halaman Kontak</a> atau{' '}
            <a href={`mailto:${siteConfig.email}`}>{siteConfig.email}</a>.
          </p>
        </section>
      </article>
    </PublicSiteLayout>
  );
}
