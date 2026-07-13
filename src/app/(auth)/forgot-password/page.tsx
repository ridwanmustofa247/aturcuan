import { Suspense } from 'react';
import ForgotPasswordPage from './ForgotPasswordClient';

export default function ForgotPasswordPageWrapper() {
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
      <ForgotPasswordPage />
    </Suspense>
  );
}
