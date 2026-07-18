'use client';

import { SessionProvider } from 'next-auth/react';
import PwaInstallProvider from '@/components/PwaInstallProvider';
import PwaRegister from '@/components/PwaRegister';

export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <SessionProvider>
      <PwaInstallProvider>
        {children}
        <PwaRegister />
      </PwaInstallProvider>
    </SessionProvider>
  );
}
