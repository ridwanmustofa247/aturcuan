import type { Metadata } from 'next';
import './globals.css';
import Providers from '@/components/Providers';
import { ThemeProvider } from '@/components/ThemeProvider';

export const metadata: Metadata = {
  title: 'AturCuan - Laporan Keuangan UMKM',
  description: 'Platform SaaS untuk manajemen dan pelaporan keuangan UMKM. Kelola omzet, pengeluaran, alokasi dana, dan laporan keuangan dalam satu platform.',
  icons: {
    icon: '/logo-aturcuan.png',
    apple: '/logo-aturcuan.png',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="id" data-theme="dark" suppressHydrationWarning>
      <body>
        <Providers>
          <ThemeProvider>{children}</ThemeProvider>
        </Providers>
      </body>
    </html>
  );
}
