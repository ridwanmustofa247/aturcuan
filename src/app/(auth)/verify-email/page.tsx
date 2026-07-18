import { Suspense } from 'react';
import AuthShell from '@/components/AuthShell';
import VerifyEmailPage from './VerifyEmailClient';

export default function VerifyEmailPageWrapper() {
  return (
    <Suspense
      fallback={
        <AuthShell title="Verifikasi Email" subtitle="Memuat...">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>Mohon tunggu sebentar.</p>
        </AuthShell>
      }
    >
      <VerifyEmailPage />
    </Suspense>
  );
}
