'use client';

import BrandLogo from '@/components/BrandLogo';

export default function SessionRecoveryFallback({ onRetry }: { onRetry: () => void }) {
  return (
    <div
      style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 24,
      }}
    >
      <div className="glass-card-static" style={{ width: '100%', maxWidth: 440, padding: 24 }}>
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 16 }}>
          <BrandLogo variant="mark" size={40} />
        </div>
        <div className="alert alert-danger" style={{ marginBottom: 16 }}>
          Sesi belum bisa diperiksa karena koneksi ke server sedang bermasalah. Anda belum
          dikeluarkan dari akun.
        </div>
        <button
          type="button"
          className="btn btn-primary"
          style={{ width: '100%' }}
          onClick={onRetry}
        >
          Coba periksa lagi
        </button>
      </div>
    </div>
  );
}
