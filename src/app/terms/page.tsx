import type { Metadata } from 'next';
import PublicSiteLayout from '@/components/PublicSiteLayout';
import { siteConfig } from '@/lib/site-config';

export const metadata: Metadata = {
  title: 'Syarat & Ketentuan — AturCuan',
  description: 'Syarat dan ketentuan penggunaan layanan AturCuan.',
  alternates: { canonical: '/terms' },
};

const updatedAt = '12 Agustus 2026';

export default function TermsPage() {
  return (
    <PublicSiteLayout>
      <article className="legal-content glass-card-static">
        <h1>Syarat & Ketentuan</h1>
        <p className="legal-updated">Terakhir diperbarui: {updatedAt}</p>

        <section>
          <p>
            Syarat dan Ketentuan sebagaimana dijabarkan di bawah ini merupakan perjanjian antara pengguna layanan{' '}
            <strong>{siteConfig.website}</strong> (&quot;Pembeli&quot;) dengan{' '}
            <strong>{siteConfig.legalName}</strong> (&quot;Penjual&quot; atau &quot;Kami&quot;) sebagai penyedia
            platform {siteConfig.name}. <strong>{siteConfig.name}</strong> adalah merek dan platform perangkat lunak
            yang dimiliki serta dioperasikan oleh <strong>{siteConfig.legalName}</strong>.
          </p>
          <p>
            Pembeli wajib membaca, memahami, menerima, dan menyetujui seluruh syarat di bawah ini sebelum
            menggunakan layanan. Dengan mendaftar, mengakses, atau menggunakan {siteConfig.name}, Pembeli dianggap
            telah menyetujui Syarat & Ketentuan ini.
          </p>
        </section>

        <section>
          <h2>Pasal 1 — Definisi</h2>
          <ul>
            <li>
              <strong>Pembeli</strong> adalah individu atau badan usaha yang mendaftar dan menggunakan Platform
              serta/atau melakukan pembayaran langganan.
            </li>
            <li>
              <strong>Penjual</strong> adalah {siteConfig.legalName} selaku penyedia Platform {siteConfig.name}.
            </li>
            <li>
              <strong>Platform</strong> adalah situs web dan aplikasi {siteConfig.name} yang dapat diakses melalui{' '}
              {siteConfig.website}.
            </li>
            <li>
              <strong>Layanan</strong> adalah fitur pencatatan, pelaporan, dan manajemen keuangan UMKM yang
              disediakan melalui Platform, termasuk paket Free, Starter, Pro, dan Business.
            </li>
            <li>
              <strong>Transaksi</strong> adalah pembayaran langganan yang dilakukan Pembeli melalui Payment Gateway.
            </li>
            <li>
              <strong>Payment Gateway</strong> adalah penyedia layanan pembayaran (Midtrans) yang memproses
              pembayaran atas nama Penjual.
            </li>
            <li>
              <strong>Order ID</strong> adalah nomor identifikasi transaksi yang diterbitkan setelah Pembeli
              melakukan checkout dan menjadi bukti transaksi yang sah.
            </li>
            <li>
              <strong>Refund</strong> adalah pengembalian dana Transaksi kepada Pembeli sesuai{' '}
              <a href="/refund">Kebijakan Pengembalian Dana</a>.
            </li>
          </ul>
        </section>

        <section>
          <h2>Pasal 2 — Ketentuan Umum</h2>
          <ol>
            <li>Platform hanya dapat digunakan melalui alamat resmi: {siteConfig.website}.</li>
            <li>
              Penjual menyediakan deskripsi paket langganan, harga dalam Rupiah (IDR), dan fitur secara jelas di
              halaman pricing dan billing.
            </li>
            <li>
              Pembeli dilarang menggunakan Platform untuk aktivitas melanggar hukum, penipuan, pencucian uang, atau
              konten yang melanggar norma hukum, sosial, agama, dan moral.
            </li>
            <li>
              Penjual berhak menolak, menangguhkan, atau menghentikan akses apabila ditemukan pelanggaran terhadap
              ketentuan ini.
            </li>
          </ol>
        </section>

        <section>
          <h2>Pasal 3 — Harga</h2>
          <ol>
            <li>
              Harga paket berbayar ditampilkan dalam IDR di halaman pricing. Harga dapat berubah dengan pemberitahuan
              sebelumnya.
            </li>
            <li>
              Paket Pro dapat diuji coba gratis selama 30 hari, satu kali per workspace, tanpa kartu kredit di awal.
            </li>
            <li>
              Layanan berupa software SaaS (bukan barang fisik). Tidak ada biaya pengiriman atau ongkos kirim.
            </li>
          </ol>
        </section>

        <section>
          <h2>Pasal 4 — Pemesanan</h2>
          <ol>
            <li>
              Pembeli memilih paket langganan (Starter, Pro, atau Business) melalui halaman billing di dalam Platform.
            </li>
            <li>
              Pembeli wajib memberikan data yang benar, akurat, dan terkini saat registrasi dan checkout.
            </li>
            <li>
              Pembeli bertanggung jawab menjaga kerahasiaan email dan kata sandi akun. Segala aktivitas melalui
              akun Pembeli menjadi tanggung jawab Pembeli.
            </li>
          </ol>
        </section>

        <section>
          <h2>Pasal 5 — Pembayaran</h2>
          <ol>
            <li>
              Pembayaran langganan diproses melalui <strong>Midtrans</strong> sebagai Payment Gateway resmi Penjual.
            </li>
            <li>
              Metode pembayaran yang tersedia meliputi antara lain: Virtual Account, transfer bank, kartu kredit,
              QRIS, dan e-wallet lain sesuai ketersediaan di Midtrans.
            </li>
            <li>
              Pembeli wajib menyelesaikan pembayaran sesuai instruksi hingga muncul konfirmasi transaksi berhasil.
            </li>
            <li>
              Penjual tidak menyimpan data kartu kredit Pembeli. Seluruh data pembayaran sensitif diproses oleh
              Midtrans.
            </li>
            <li>
              Bukti transaksi disimpan oleh Penjual minimal 24 bulan sejak tanggal transaksi untuk keperluan
              rekonsiliasi dan dukungan pelanggan.
            </li>
          </ol>
        </section>

        <section>
          <h2>Pasal 6 — Konfirmasi Pembayaran</h2>
          <ol>
            <li>
              Apabila transaksi pembayaran berhasil, Penjual akan mengirimkan konfirmasi melalui email ke alamat
              yang terdaftar pada akun Pembeli.
            </li>
            <li>
              <strong>Order ID</strong> merupakan bukti transaksi yang sah sebagai acuan pembelian dan dukungan
              pelanggan. Pembeli disarankan menyimpan Order ID setiap transaksi.
            </li>
            <li>
              Akses fitur paket berbayar diaktifkan setelah pembayaran berhasil dikonfirmasi oleh sistem.
            </li>
          </ol>
        </section>

        <section>
          <h2>Pasal 7 — Pembatalan Pesanan</h2>
          <ol>
            <li>
              Pesanan/langganan dapat dibatalkan otomatis apabila pembayaran tidak diterima dalam 24 jam setelah
              checkout.
            </li>
            <li>
              Pembeli dapat membatalkan langganan kapan saja. Akses paket berbayar tetap aktif hingga akhir periode
              yang telah dibayar.
            </li>
            <li>
              Setelah periode berakhir tanpa perpanjangan, workspace kembali ke paket Free sesuai batas fitur yang
              berlaku.
            </li>
          </ol>
        </section>

        <section>
          <h2>Pasal 8 — Pengembalian Dana (Refund)</h2>
          <p>
            Penjual memiliki kebijakan pengembalian dana yang wajar. Ketentuan lengkap mengenai kondisi refund,
            jangka waktu pengajuan, dan prosedur pengembalian dana diatur dalam dokumen terpisah:
          </p>
          <p>
            <a href="/refund"><strong>Kebijakan Pengembalian Dana & Pembatalan</strong></a>
          </p>
        </section>

        <section>
          <h2>Pasal 9 — Penolakan Pesanan</h2>
          <p>
            Penjual berhak menolak atau menangguhkan pemesanan/langganan apabila data Pembeli tidak lengkap, tidak
            akurat, atau terindikasi melanggar Syarat & Ketentuan ini.
          </p>
        </section>

        <section>
          <h2>Pasal 10 — Aktivasi Layanan</h2>
          <ol>
            <li>
              Karena Layanan berupa software digital, tidak ada pengiriman barang fisik. Akses fitur diberikan
              secara otomatis setelah pembayaran berhasil.
            </li>
            <li>
              Pembeli dapat menggunakan Layanan selama periode langganan aktif sesuai paket yang dibeli.
            </li>
          </ol>
        </section>

        <section>
          <h2>Pasal 11 — Hak Kekayaan Intelektual</h2>
          <p>
            Seluruh hak cipta, merek dagang, logo, dan konten Platform adalah milik {siteConfig.legalName}. Pembeli
            diberikan lisensi terbatas, non-eksklusif, dan tidak dapat dialihkan untuk menggunakan Platform sesuai
            paket langganan.
          </p>
        </section>

        <section>
          <h2>Pasal 12 — Batasan Tanggung Jawab</h2>
          <p>
            Platform disediakan &quot;sebagaimana adanya&quot;. Penjual berupaya menjaga ketersediaan layanan, namun
            tidak menjamin bebas dari gangguan teknis. Keputusan bisnis dan keuangan yang diambil berdasarkan data di
            Platform tetap menjadi tanggung jawab Pembeli.
          </p>
        </section>

        <section>
          <h2>Pasal 13 — Privasi Data</h2>
          <p>
            Pengumpulan dan penggunaan data pribadi diatur dalam{' '}
            <a href="/privacy">Kebijakan Privasi</a> kami.
          </p>
        </section>

        <section>
          <h2>Pasal 14 — Perubahan Ketentuan</h2>
          <p>
            Penjual dapat memperbarui Syarat & Ketentuan ini sewaktu-waktu. Perubahan material akan diberitahukan
            melalui email atau notifikasi di Platform minimal 7 hari sebelum berlaku.
          </p>
        </section>

        <section>
          <h2>Pasal 15 — Hukum yang Berlaku</h2>
          <p>
            Syarat & Ketentuan ini diatur dan ditafsirkan berdasarkan hukum Republik Indonesia. Sengketa yang tidak
            dapat diselesaikan secara musyawarah akan diselesaikan melalui pengadilan yang berwenang di Indonesia.
          </p>
        </section>

        <section>
          <h2>Pasal 16 — Kontak</h2>
          <p>Untuk pertanyaan terkait Syarat & Ketentuan ini, hubungi Kami melalui:</p>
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
