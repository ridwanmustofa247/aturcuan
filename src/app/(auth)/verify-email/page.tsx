import { Suspense } from 'react';
import VerifyEmailPage from './VerifyEmailClient';

export default function VerifyEmailPageWrapper() {
  return (
    <Suspense
      fallback={
        <div className="auth-page">
          <div className="auth-card glass-card-static">
            <p className="auth-subtitle">Memuat...</p>
          </div>
        </div>
      }
    >
      <VerifyEmailPage />
    </Suspense>
  );
}
