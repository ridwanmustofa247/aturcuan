'use client';

import ResilientSessionProvider from '@/components/ResilientSessionProvider';
import PwaInstallProvider from '@/components/PwaInstallProvider';
import PwaRegister from '@/components/PwaRegister';
import PwaSessionBridge from '@/components/PwaSessionBridge';
import WebQueryProvider from '@/components/WebQueryProvider';
import CookieConsent from '@/components/CookieConsent';
import MetaPixel from '@/components/MetaPixel';
import TikTokPixel from '@/components/TikTokPixel';

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ResilientSessionProvider>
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
    </ResilientSessionProvider>
  );
}
