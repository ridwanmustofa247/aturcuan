'use client';

import { SessionProvider } from 'next-auth/react';
import PwaInstallProvider from '@/components/PwaInstallProvider';
import PwaRegister from '@/components/PwaRegister';
import PwaSessionBridge from '@/components/PwaSessionBridge';
import WebQueryProvider from '@/components/WebQueryProvider';
import CookieConsent from '@/components/CookieConsent';
import MetaPixel from '@/components/MetaPixel';
import TikTokPixel from '@/components/TikTokPixel';

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <WebQueryProvider>
        <PwaInstallProvider>
          {children}
          <PwaRegister />
          <PwaSessionBridge />
          <MetaPixel />
          <TikTokPixel />
          <CookieConsent />
        </PwaInstallProvider>
      </WebQueryProvider>
    </SessionProvider>
  );
}
