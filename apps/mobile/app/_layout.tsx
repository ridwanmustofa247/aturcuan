import { Stack } from 'expo-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useState } from 'react';
import { AuthProvider } from '@/providers/AuthProvider';
import { AppLockGate } from '@/providers/AppLockGate';
import { ThemeProvider, useTheme } from '@/providers/ThemeProvider';

function AppNavigator() {
  const { resolvedTheme } = useTheme();

  return (
    <AuthProvider>
      <AppLockGate>
        <StatusBar style={resolvedTheme === 'dark' ? 'light' : 'dark'} />
        <Stack screenOptions={{ headerShown: false }} />
      </AppLockGate>
    </AuthProvider>
  );
}

export default function RootLayout() {
  const [client] = useState(
    () =>
      new QueryClient({
        defaultOptions: { queries: { retry: 1 } },
      })
  );

  return (
    <ThemeProvider>
      <QueryClientProvider client={client}>
        <AppNavigator />
      </QueryClientProvider>
    </ThemeProvider>
  );
}
