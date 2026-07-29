import { format } from 'date-fns';
import { id } from 'date-fns/locale';

export function formatCurrency(amount: number): string {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    minimumFractionDigits: 0,
    maximumFractionDigits: 0,
  }).format(amount);
}

export function formatNumber(num: number): string {
  return new Intl.NumberFormat('id-ID').format(num);
}

/** Format angka untuk input dengan pemisah ribuan (1.000.000) */
export function formatInputCurrency(value: string | number): string {
  const digits = String(value ?? '').replace(/\D/g, '');
  if (!digits) return '';
  return new Intl.NumberFormat('id-ID').format(Number(digits));
}

/** Ambil angka murni dari input berformat ribuan */
export function parseInputCurrency(value: string): string {
  return String(value ?? '').replace(/\D/g, '');
}

export function formatCompactCurrency(amount: number): string {
  if (amount >= 1_000_000_000) {
    return `Rp${(amount / 1_000_000_000).toFixed(1)}M`;
  }
  if (amount >= 1_000_000) {
    return `Rp${(amount / 1_000_000).toFixed(1)}jt`;
  }
  if (amount >= 1_000) {
    return `Rp${(amount / 1_000).toFixed(0)}rb`;
  }
  return formatCurrency(amount);
}

export function formatDate(date: string | Date | null | undefined): string {
  if (!date) return '';
  return format(new Date(date), 'd MMM yyyy', { locale: id });
}

export function formatDateFull(date: string | Date): string {
  return format(new Date(date), 'd MMMM yyyy', { locale: id });
}

export function formatMonth(date: string | Date): string {
  return format(new Date(date), 'MMMM yyyy', { locale: id });
}

export function formatPeriod(period: string): string {
  const [year, month] = period.split('-');
  const date = new Date(parseInt(year), parseInt(month) - 1);
  return format(date, 'MMMM yyyy', { locale: id });
}

export function getCurrentPeriod(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function getPercentageChange(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0;
  return ((current - previous) / previous) * 100;
}

export function classNames(...classes: (string | boolean | undefined | null)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function getInitials(name: string): string {
  return name
    .split(' ')
    .map(n => n[0])
    .join('')
    .toUpperCase()
    .slice(0, 2);
}

export function generateId(): string {
  const bytes = new Uint8Array(12);
  globalThis.crypto.getRandomValues(bytes);
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  const token = btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
  return token + Date.now().toString(36);
}

export function getAccountTypeLabel(type: string): string {
  switch (type) {
    case 'CASH':
      return 'Kas';
    case 'BANK':
      return 'Bank';
    case 'EWALLET':
      return 'E-Wallet';
    default:
      return type;
  }
}

export const MONTHS_ID = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];
