import { Stack } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { AuthProvider } from '@/providers/AuthProvider';
import { AppLockGate } from '@/providers/AppLockGate';

export default function RootLayout() {
  const [client] = useState(() => new QueryClient({ defaultOptions: { queries: { retry: 1 } } }));
  return (
    <QueryClientProvider client={client}>
      <AuthProvider>
        <AppLockGate>
          <StatusBar style="dark" />
          <Stack screenOptions={{ headerShown: false }} />
        </AppLockGate>
      </AuthProvider>
    </QueryClientProvider>
  );
}
