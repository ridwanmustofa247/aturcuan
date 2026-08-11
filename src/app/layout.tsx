import type { Metadata, Viewport } from 'next';
import './globals.css';
import Providers from '@/components/Providers';
import { ThemeProvider } from '@/components/ThemeProvider';
import { siteConfig } from '@/lib/site-config';

// Nonce-based CSP requires request-time rendering so Next can apply the
// per-request nonce to every framework script.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  metadataBase: new URL(siteConfig.website),
  title: 'AturCuan - Keuangan Usaha & Pribadi',
  description:
    'Atur keuangan UMKM dan pribadi dalam satu platform. Catat pemasukan & pengeluaran, sisihkan tabungan lewat kantong dana, pantau rekening, dan unduh laporan.',
  applicationName: 'AturCuan',
  keywords: [
    'aplikasi keuangan UMKM',
    'pencatatan keuangan usaha',
    'aplikasi keuangan pribadi',
    'laporan keuangan UMKM',
    'pencatatan pemasukan dan pengeluaran',
    'AturCuan',
  ],
  authors: [{ name: siteConfig.legalName, url: '/about' }],
  creator: siteConfig.name,
  publisher: siteConfig.legalName,
  category: 'finance',
  verification: {
    google: process.env.GOOGLE_SITE_VERIFICATION || undefined,
    other: process.env.BING_SITE_VERIFICATION
      ? { 'msvalidate.01': process.env.BING_SITE_VERIFICATION }
      : undefined,
  },
  manifest: '/site.webmanifest',
  appleWebApp: {
    capable: true,
    statusBarStyle: 'black-translucent',
    title: 'AturCuan',
  },
  formatDetection: {
    telephone: false,
  },
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon-16x16.png', sizes: '16x16', type: 'image/png' },
      { url: '/favicon-32x32.png', sizes: '32x32', type: 'image/png' },
      { url: '/favicon-96x96.png', sizes: '96x96', type: 'image/png' },
      { url: '/android-chrome-192x192.png', sizes: '192x192', type: 'image/png' },
    ],
    apple: [{ url: '/apple-touch-icon.png', sizes: '180x180', type: 'image/png' }],
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#000000' },
    { media: '(prefers-color-scheme: dark)', color: '#000000' },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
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
