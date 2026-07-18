export type LandingPreviewId =
  | 'dashboard'
  | 'transactions'
  | 'budget'
  | 'debts'
  | 'payroll'
  | 'reports';

export type LandingFeaturePreviewItem = {
  id: LandingPreviewId;
  label: string;
  title: string;
  description: string;
};

export const LANDING_FEATURE_PREVIEWS: LandingFeaturePreviewItem[] = [
  {
    id: 'dashboard',
    label: 'Dashboard',
    title: 'Pantau keuangan dalam satu layar',
    description:
      'Pemasukan, pengeluaran, selisih, dan margin tersaji real-time. Tren bulanan dan breakdown kategori membantu Anda ambil keputusan lebih cepat.',
  },
  {
    id: 'transactions',
    label: 'Transaksi',
    title: 'Catat pemasukan & pengeluaran tanpa ribet',
    description:
      'Input cepat, filter fleksibel, dan kategori jelas. Semua arus kas terorganisir agar buku keuangan Anda selalu rapi.',
  },
  {
    id: 'budget',
    label: 'Alokasi Dana',
    title: 'Bagi dana ke kantong — termasuk tabungan',
    description:
      'Tetapkan persentase untuk operasional, belanja, tabungan, dan rencana lain. Cocok untuk usaha maupun keuangan pribadi, dengan peringatan otomatis saat alokasi melebihi anggaran.',
  },
  {
    id: 'debts',
    label: 'Utang Piutang',
    title: 'Pantau utang & piutang sampai lunas',
    description:
      'Catat siapa yang berhutang, jadwal jatuh tempo, dan pembayaran bertahap. Cocok untuk usaha maupun pinjaman pribadi.',
  },
  {
    id: 'payroll',
    label: 'Gaji Karyawan',
    title: 'Absensi dan gajian dalam satu alur',
    description:
      'Kelola karyawan, absensi harian, hitung gaji otomatis, lalu unduh slip gaji — fitur Pro untuk usaha yang punya tim.',
  },
  {
    id: 'reports',
    label: 'Laporan',
    title: 'Laporan keuangan siap unduh kapan saja',
    description:
      'Ringkasan dan arus kas otomatis tersusun. Export PDF atau Excel untuk bank, evaluasi usaha, atau cek tabungan pribadi.',
  },
];
