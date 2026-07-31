'use client';

import {
  QueryClient,
  QueryClientProvider,
  useQueryClient,
} from '@tanstack/react-query';
import { useSession } from 'next-auth/react';
import { useEffect, useRef, useState } from 'react';

function QuerySessionGuard() {
  const { data: session, status } = useSession();
  const queryClient = useQueryClient();
  const companyId = (session?.user as { companyId?: string | null } | undefined)
    ?.companyId;
  const scope = status === 'authenticated' ? companyId || 'authenticated' : status;
  const previousScope = useRef<string | null>(null);

  useEffect(() => {
    if (previousScope.current && previousScope.current !== scope) {
      queryClient.clear();
    }
    previousScope.current = scope;
  }, [queryClient, scope]);

  return null;
}

export default function WebQueryProvider({
  children,
}: {
  children: React.ReactNode;
}) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 0,
            gcTime: 5 * 60_000,
            retry: 1,
            refetchOnMount: true,
            refetchOnReconnect: true,
            refetchOnWindowFocus: true,
          },
          mutations: {
            retry: 0,
          },
        },
      })
  );

  return (
    <QueryClientProvider client={queryClient}>
      <QuerySessionGuard />
      {children}
    </QueryClientProvider>
  );
}

