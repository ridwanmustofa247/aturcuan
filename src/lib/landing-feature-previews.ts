export type LandingPreviewId =
  | 'dashboard'
  | 'transactions'
  | 'budget'
  | 'invoicing'
  | 'debts'
  | 'payroll'
  | 'marketplace'
  | 'reports'
  | 'whatsapp';

export type LandingFeaturePreviewItem = {
  id: LandingPreviewId;
  label: string;
  title: string;
  description: string;
  badge: 'Semua paket' | 'Pro';
  points: [string, string, string];
};

export const LANDING_FEATURE_PREVIEWS: LandingFeaturePreviewItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    title: 'Pantau kondisi usaha dalam satu layar',
    description:
      'Pemasukan, pengeluaran, selisih, margin, dan saldo rekening tersaji dalam satu ringkasan yang mudah dibaca.',
    badge: 'Semua paket',
    points: ['Filter periode fleksibel', 'Tren arus kas 6 bulan', 'Saldo semua rekening'],
  },
  {
    id: 'transactions',
    label: 'Arus Kas',
    title: 'Catat pemasukan dan pengeluaran tanpa ribet',
    description:
      'Input cepat, kategori yang jelas, pencarian, dan filter bulanan membuat seluruh transaksi tetap rapi dan mudah ditelusuri.',
    badge: 'Semua paket',
    points: ['Kategori pemasukan & biaya', 'Filter dan pencarian cepat', 'Saldo berjalan otomatis'],
  },
  {
    id: 'budget',
    label: 'Rekening & Kantong',
    title: 'Pisahkan uang sesuai tujuan',
    description:
      'Kelola kas, bank, dan e-wallet; lalu bagi dana ke kantong operasional, belanja, tabungan, dan kebutuhan lainnya.',
    badge: 'Semua paket',
    points: ['Multi rekening', 'Alokasi persentase otomatis', 'Saran transfer antarkantong'],
  },
  {
    id: 'invoicing',
    label: 'Invoice & Inventori',
    title: 'Penjualan dan stok selalu terhubung',
    description:
      'Buat invoice profesional, catat pembayaran, kelola pelanggan dan produk, serta perbarui stok saat invoice diterbitkan.',
    badge: 'Pro',
    points: ['Invoice berlogo usaha', 'Pembayaran bertahap', 'Peringatan stok menipis'],
  },
  {
    id: 'debts',
    label: 'Utang Piutang',
    title: 'Pantau utang & piutang sampai lunas',
    description:
      'Catat siapa yang berhutang, jadwal jatuh tempo, dan pembayaran bertahap. Cocok untuk usaha maupun pinjaman pribadi.',
    badge: 'Pro',
    points: ['Jatuh tempo terpantau', 'Cicilan dan riwayat bayar', 'Ringkasan sisa tagihan'],
  },
  {
    id: 'payroll',
    label: 'Gaji Karyawan',
    title: 'Absensi dan gajian dalam satu alur',
    description:
      'Kelola karyawan, absensi harian, hitung gaji otomatis, lalu unduh slip gaji untuk seluruh anggota tim.',
    badge: 'Pro',
    points: ['Absensi harian', 'Perhitungan gaji otomatis', 'Slip gaji siap unduh'],
  },
  {
    id: 'marketplace',
    label: 'Marketplace',
    title: 'Lihat laba asli dari setiap toko',
    description:
      'Hubungkan Shopee dan TikTok Shop untuk memantau omzet, biaya platform, pesanan, produk, dan laba bersih.',
    badge: 'Pro',
    points: ['Sinkronisasi multi-toko', 'Biaya platform terurai', 'Analitik laba per produk'],
  },
  {
    id: 'reports',
    label: 'Laporan',
    title: 'Laporan keuangan siap unduh kapan saja',
    description:
      'Ringkasan dan arus kas otomatis tersusun. Export PDF atau Excel untuk bank, evaluasi usaha, atau cek tabungan pribadi.',
    badge: 'Semua paket',
    points: ['Ringkasan laba rugi', 'Arus kas per kategori', 'Export PDF & Excel'],
  },
  {
    id: 'whatsapp',
    label: 'WhatsApp',
    title: 'Catat transaksi lewat percakapan',
    description:
      'Kirim pesan seperti biasa untuk mencatat pemasukan atau pengeluaran, lalu terima konfirmasi dan ringkasan langsung.',
    badge: 'Pro',
    points: ['Input bahasa natural', 'Konfirmasi sebelum disimpan', 'Ringkasan keuangan instan'],
  },
];
