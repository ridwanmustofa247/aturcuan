'use client';

import { useCallback, useEffect, useState } from 'react';

export const SUPPORT_UNREAD_EVENT = 'aturcuan:support-unread-changed';

export function notifySupportUnreadChanged() {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event(SUPPORT_UNREAD_EVENT));
  }
}

export default function SupportUnreadBadge({ admin = false }: { admin?: boolean }) {
  const [count, setCount] = useState(0);

  const load = useCallback(async () => {
    try {
      const response = await fetch(admin ? '/api/admin/support/unread' : '/api/support/unread', {
        cache: 'no-store',
      });
      if (!response.ok) return;
      const data = (await response.json()) as { count?: number };
      setCount(Math.max(0, Number(data.count) || 0));
    } catch {
      // Badge is supplementary; navigation must remain usable when it cannot load.
    }
  }, [admin]);

  useEffect(() => {
    const initialTimer = window.setTimeout(() => void load(), 0);
    const onVisible = () => {
      if (document.visibilityState === 'visible') void load();
    };
    const timer = window.setInterval(() => void load(), 60_000);
    window.addEventListener(SUPPORT_UNREAD_EVENT, load);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(timer);
      window.removeEventListener(SUPPORT_UNREAD_EVENT, load);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  if (count <= 0) return null;
  return (
    <span className="nav-link-count" aria-label={`${count} tiket belum dibaca`}>
      {count > 99 ? '99+' : count}
    </span>
  );
}
