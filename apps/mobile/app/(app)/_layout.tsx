import { useEffect } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { colors } from '@/components/ui';
import { useAuth } from '@/providers/AuthProvider';
import {
  nativeThemeColors,
  useTheme,
} from '@/providers/ThemeProvider';

export default function AppLayout() {
  const { status, user } = useAuth();
  const { resolvedTheme } = useTheme();
  const theme = nativeThemeColors[resolvedTheme];

  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/(auth)/sign-in');
    if (status === 'authenticated' && user?.needsOnboarding) {
      router.replace('/(auth)/onboarding');
    }
  }, [status, user]);

  if (status !== 'authenticated' || user?.needsOnboarding) {
    return (
      <View style={styles.loading}>
        <View style={styles.loadingMark}>
          <ActivityIndicator color={colors.brand} />
        </View>
        <Text style={styles.loadingText}>Menyiapkan workspace…</Text>
      </View>
    );
  }

  return (
    <Stack
      screenOptions={{
        headerStyle: { backgroundColor: theme.canvas },
        headerTintColor: theme.ink,
        headerTitleStyle: styles.headerTitle,
        headerShadowVisible: false,
        contentStyle: { backgroundColor: theme.canvas },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
      <Stack.Screen
        name="transaction-new"
        options={{ title: 'Catat transaksi', presentation: 'modal' }}
      />
      <Stack.Screen
        name="transfer-new"
        options={{ title: 'Transfer rekening', presentation: 'modal' }}
      />
      <Stack.Screen
        name="account-new"
        options={{ title: 'Tambah rekening', presentation: 'modal' }}
      />
      <Stack.Screen
        name="debt-new"
        options={{ title: 'Catat utang/piutang', presentation: 'modal' }}
      />
      <Stack.Screen name="debts" options={{ title: 'Utang & Piutang' }} />
      <Stack.Screen name="reports" options={{ title: 'Laporan' }} />
      <Stack.Screen name="settings" options={{ title: 'Pengaturan' }} />
      <Stack.Screen
        name="billing"
        options={{ title: 'Paket & Langganan' }}
      />
    </Stack>
  );
}

const styles = StyleSheet.create({
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    backgroundColor: colors.canvas,
  },
  loadingMark: {
    width: 48,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.mint,
  },
  loadingText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
});
