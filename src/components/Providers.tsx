'use client';

import { SessionProvider } from 'next-auth/react';
import PwaInstallProvider from '@/components/PwaInstallProvider';
import PwaRegister from '@/components/PwaRegister';
import PwaSessionBridge from '@/components/PwaSessionBridge';

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <PwaInstallProvider>
        {children}
        <PwaRegister />
        <PwaSessionBridge />
      </PwaInstallProvider>
    </SessionProvider>
  );
}
