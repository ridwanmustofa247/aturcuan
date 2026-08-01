import type { ReactNode } from 'react';

export default function DashboardHeaderActions({
  children,
  className = '',
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={`dashboard-header-actions${className ? ` ${className}` : ''}`}>
      {children}
    </div>
  );
}
