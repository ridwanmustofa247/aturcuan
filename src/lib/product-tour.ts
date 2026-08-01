import type { TutorialStep } from '@/lib/tutorial';

export type TourPlacement = 'top' | 'bottom' | 'left' | 'right' | 'auto';

export type TourBeat = {
  /** Matches [data-tour="..."] on the page */
  target: string;
  title: string;
  body: string;
  placement?: TourPlacement;
};

export type PageTourConfig = {
  phase: Exclude<TutorialStep, 'SETUP' | 'DONE'>;
  beats: TourBeat[];
  /** After last beat */
  completeStep: TutorialStep;
  completeHref: string;
  completeLabel: string;
};

export const PAGE_TOURS: Record<Exclude<TutorialStep, 'SETUP' | 'DONE'>, PageTourConfig> = {
  ACCOUNTS: {
    phase: 'ACCOUNTS',
    completeStep: 'ALLOCATION',
    completeHref: '/accounts?tab=kantong&tour=1',
    completeLabel: 'Lanjut ke kantong',
    beats: [
      {
        target: 'accounts-list',
        title: 'Rekening',
        body: 'Semua tempat uangmu (kas, bank, e-wallet) ada di sini. Saldo mengikuti transaksi yang dicatat.',
        placement: 'top',
      },
      {
        target: 'accounts-add',
        title: 'Tambah rekening',
        body: 'Klik di sini untuk menambah rekening baru — kas, bank, atau e-wallet.',
        placement: 'bottom',
      },
      {
        target: 'accounts-transfer',
        title: 'Transfer',
        body: 'Pindahkan uang antar rekening tanpa menghitung sebagai pemasukan/pengeluaran.',
        placement: 'bottom',
      },
    ],
  },
  ALLOCATION: {
    phase: 'ALLOCATION',
    completeStep: 'CATEGORIES',
    completeHref: '/settings?tab=kategori&tour=1',
    completeLabel: 'Lanjut ke kategori',
    beats: [
      {
        target: 'budget-pocket-list',
        title: 'Kantong alokasi',
        body: 'Atur % tiap kantong di sini. Total harus 100% supaya pemasukan otomatis terbagi.',
        placement: 'top',
      },
      {
        target: 'budget-save',
        title: 'Simpan',
        body: 'Klik Simpan agar pengaturan % mulai dipakai.',
        placement: 'bottom',
      },
    ],
  },
  CATEGORIES: {
    phase: 'CATEGORIES',
    completeStep: 'INCOME',
    completeHref: '/transactions?type=income&tour=1',
    completeLabel: 'Lanjut ke pemasukan',
    beats: [
      {
        target: 'settings-cats',
        title: 'Kategori',
        body: 'Ini kategori pemasukan & pengeluaran. Bisa ditambah atau diedit sesuai kebutuhanmu.',
        placement: 'bottom',
      },
    ],
  },
  INCOME: {
    phase: 'INCOME',
    completeStep: 'EXPENSE',
    completeHref: '/transactions?type=expense&tour=1',
    completeLabel: 'Lanjut ke pengeluaran',
    beats: [
      {
        target: 'income-add',
        title: 'Catat pemasukan',
        body: 'Klik di sini untuk menambah uang masuk. Pilih rekening tujuan agar saldo ikut bertambah.',
        placement: 'bottom',
      },
    ],
  },
  EXPENSE: {
    phase: 'EXPENSE',
    completeStep: 'DASHBOARD',
    completeHref: '/dashboard?tour=1',
    completeLabel: 'Lanjut ke dashboard',
    beats: [
      {
        target: 'expense-add',
        title: 'Catat pengeluaran',
        body: 'Klik di sini untuk mencatat uang keluar. Pilih rekening (dan kantong jika ada) yang dipakai.',
        placement: 'bottom',
      },
    ],
  },
  DASHBOARD: {
    phase: 'DASHBOARD',
    completeStep: 'DONE',
    completeHref: '/dashboard',
    completeLabel: 'Selesai',
    beats: [
      {
        target: 'dash-stats',
        title: 'Dashboard',
        body: 'Ringkasan pemasukan, pengeluaran, dan saldo ada di sini. Cek rutin biar keuangan tetap terkontrol.',
        placement: 'bottom',
      },
    ],
  },
};
