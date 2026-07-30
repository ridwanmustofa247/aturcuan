import type { Metadata } from 'next';
import PublicSiteLayout from '@/components/PublicSiteLayout';
import { siteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Kebijakan Pengembalian Dana — AturCuan',
  description: 'Kebijakan pengembalian dana dan pembatalan langganan AturCuan.',
  alternates: { canonical: '/refund' },
};

const updatedAt = '14 Juli 2026';

export default function RefundPage() {
  return (
    <PublicSiteLayout>
      <article className="legal-content glass-card-static">
        <h1>Kebijakan Pengembalian Dana & Pembatalan</h1>
        <p className="legal-updated">Terakhir diperbarui: {updatedAt}</p>

        <section>
          <p>
            Kebijakan ini merupakan bagian integral dari{' '}
            <a href="/terms">Syarat & Ketentuan</a> {siteConfig.name} dan mengatur pengembalian dana (refund) serta
            pembatalan langganan untuk layanan software SaaS yang disediakan oleh {siteConfig.legalName} (&quot;Penjual&quot;)
            kepada Pembeli.
          </p>
        </section>

        <section>
          <h2>Pasal 1 — Definisi</h2>
          <ul>
            <li>
              <strong>Pembeli</strong> adalah pengguna yang melakukan pembayaran langganan Starter, Pro, atau Business.
            </li>
            <li>
              <strong>Penjual</strong> adalah {siteConfig.legalName} selaku penyedia Platform {siteConfig.name}.
            </li>
            <li>
              <strong>Refund</strong> adalah pengembalian dana Transaksi kepada Pembeli karena pembatalan atau alasan
              lain sesuai kebijakan ini.
            </li>
            <li>
              <strong>Pembatalan (Cancellation)</strong> adalah penghentian langganan berbayar oleh Pembeli.
            </li>
            <li>
              <strong>Transaksi</strong> adalah pembayaran langganan yang diproses melalui Midtrans.
            </li>
            <li>
              <strong>Order ID</strong> adalah nomor identifikasi transaksi yang diterbitkan oleh Midtrans/Penjual.
            </li>
          </ul>
        </section>

        <section>
          <h2>Pasal 2 — Ruang Lingkup</h2>
          <ol>
            <li>Kebijakan ini berlaku untuk pembayaran paket Starter, Pro, dan Business di {siteConfig.website}.</li>
            <li>
              Layanan kami berupa akses software berlangganan (bukan barang fisik), sehingga tidak ada pengiriman
              barang atau kebijakan pengembalian produk fisik.
            </li>
            <li>
              Semua harga ditampilkan dalam Rupiah (IDR) sesuai ketentuan peraturan yang berlaku di Indonesia.
            </li>
          </ol>
        </section>

        <section>
          <h2>Pasal 3 — Masa Uji Coba Gratis (Trial)</h2>
          <ol>
            <li>Paket Pro menyediakan uji coba gratis 30 hari, satu kali per workspace.</li>
            <li>Selama masa trial, tidak ada penagihan dan tidak diperlukan pengembalian dana.</li>
            <li>
              Jika Pembeli tidak melanjutkan ke paket berbayar setelah trial berakhir, workspace otomatis kembali ke
              paket Free.
            </li>
          </ol>
        </section>

        <section>
          <h2>Pasal 4 — Ketentuan Pengembalian Dana</h2>
          <p>Pengembalian dana dapat diajukan dalam kondisi berikut:</p>
          <ol>
            <li>
              <strong>Gangguan layanan material:</strong> Pengembalian dana penuh dapat diajukan dalam 7 hari
              kalender sejak pembayaran pertama jika Platform tidak dapat digunakan secara material dan masalah
              tidak dapat diperbaiki oleh tim kami dalam waktu wajar.
            </li>
            <li>
              <strong>Duplikasi pembayaran:</strong> Jika terjadi pembayaran ganda (double charge) untuk transaksi
              yang sama, seluruh kelebihan pembayaran akan dikembalikan setelah verifikasi.
            </li>
            <li>
              <strong>Kesalahan nominal:</strong> Jika terjadi kesalahan nominal transaksi yang dibuktikan melalui
              bukti pembayaran resmi dari Midtrans.
            </li>
          </ol>
          <p>Pengembalian dana <strong>tidak berlaku</strong> untuk:</p>
          <ul>
            <li>Periode langganan yang sudah aktif dan digunakan oleh Pembeli.</li>
            <li>Perubahan pikiran setelah akses fitur berbayar telah aktif, kecuali memenuhi syarat di atas.</li>
            <li>Pelanggaran Syarat & Ketentuan yang menyebabkan penangguhan akun.</li>
          </ul>
        </section>

        <section>
          <h2>Pasal 5 — Prosedur Pengajuan Refund</h2>
          <ol>
            <li>
              Kirim permohonan ke <a href={`mailto:${siteConfig.email}`}>{siteConfig.email}</a> dengan subjek
              &quot;Permohonan Refund — [Nama Workspace]&quot;.
            </li>
            <li>
              Sertakan informasi berikut:
              <ul>
                <li>Nama lengkap dan email akun terdaftar</li>
                <li>Nama workspace/perusahaan</li>
                <li>Order ID / ID transaksi Midtrans</li>
                <li>Tanggal dan nominal pembayaran</li>
                <li>Alasan permohonan refund</li>
              </ul>
            </li>
            <li>Tim kami akan meninjau permohonan dalam 3–5 hari kerja.</li>
            <li>
              Jika disetujui, dana dikembalikan ke metode pembayaran asal melalui Midtrans dalam 7–14 hari kerja,
              tergantung kebijakan bank/penyedia pembayaran.
            </li>
          </ol>
        </section>

        <section>
          <h2>Pasal 6 — Pembatalan Langganan</h2>
          <ol>
            <li>
              Pembeli dapat membatalkan langganan kapan saja melalui halaman billing atau dengan menghubungi tim
              support.
            </li>
            <li>
              Pembatalan tidak menghapus kewajiban pembayaran untuk periode yang sudah berjalan.
            </li>
            <li>
              Akses fitur paket berbayar tetap aktif hingga tanggal akhir periode yang telah dibayar.
            </li>
            <li>Setelah periode berakhir, workspace kembali ke paket Free.</li>
          </ol>
        </section>

        <section>
          <h2>Pasal 7 — Pembatalan oleh Penjual</h2>
          <p>
            Penjual berhak membatalkan langganan dan/atau menangguhkan akun apabila Pembeli melanggar Syarat &
            Ketentuan, melakukan aktivitas penipuan, atau penyalahgunaan Platform. Dalam kondisi tersebut, refund
            tidak berlaku kecuali diwajibkan oleh peraturan perundang-undangan.
          </p>
        </section>

        <section>
          <h2>Pasal 8 — Kontak</h2>
          <p>Untuk pertanyaan terkait kebijakan ini, hubungi:</p>
          <ul>
            <li>
              <strong>{siteConfig.legalName}</strong>
            </li>
            <li>Alamat: {siteConfig.address}</li>
            <li>
              Telepon: <a href={`tel:${siteConfig.phone.replace(/\s/g, '')}`}>{siteConfig.phone}</a>
            </li>
            <li>
              Email: <a href={`mailto:${siteConfig.email}`}>{siteConfig.email}</a>
            </li>
            <li>
              Halaman kontak: <a href="/contact">{siteConfig.website}/contact</a>
            </li>
          </ul>
        </section>
      </article>
    </PublicSiteLayout>
  );
}
