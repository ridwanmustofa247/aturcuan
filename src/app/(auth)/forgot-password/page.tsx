import { Suspense } from 'react';
import AuthShell from '@/components/AuthShell';
import ForgotPasswordPage from './ForgotPasswordClient';

export default function ForgotPasswordPageWrapper() {
  return (
    <Suspense
      fallback={
        <AuthShell title="Reset Password" subtitle="Memuat...">
          <p style={{ color: 'var(--text-muted)', margin: 0 }}>Mohon tunggu sebentar.</p>
        </AuthShell>
      }
    >
      <ForgotPasswordPage />
    </Suspense>
  );
}
