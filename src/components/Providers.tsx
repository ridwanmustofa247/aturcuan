'use client';

import { SessionProvider } from 'next-auth/react';
import PwaInstallProvider from '@/components/PwaInstallProvider';
import PwaRegister from '@/components/PwaRegister';
import PwaSessionBridge from '@/components/PwaSessionBridge';
import WebQueryProvider from '@/components/WebQueryProvider';

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <WebQueryProvider>
        <PwaInstallProvider>
          {children}
          <PwaRegister />
          <PwaSessionBridge />
        </PwaInstallProvider>
      </WebQueryProvider>
    </SessionProvider>
  );
}
