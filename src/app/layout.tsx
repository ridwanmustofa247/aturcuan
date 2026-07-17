import type { Metadata } from 'next';
import './globals.css';
import Providers from '@/components/Providers';
import { ThemeProvider } from '@/components/ThemeProvider';

export const metadata: Metadata = {
  title: 'AturCuan - Keuangan Usaha & Pribadi',
  description:
    'Atur keuangan UMKM dan pribadi dalam satu platform. Catat pemasukan & pengeluaran, sisihkan tabungan lewat kantong dana, pantau rekening, dan unduh laporan.',
  manifest: '/site.webmanifest',
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
      { url: '/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
    ],
    apple: '/apple-touch-icon.png',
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
