import { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, router } from 'expo-router';
import { useAuth } from '@/providers/AuthProvider';

export default function AppLayout() {
  const { status, user } = useAuth();
  useEffect(() => {
    if (status === 'unauthenticated') router.replace('/(auth)/sign-in');
    if (status === 'authenticated' && user?.needsOnboarding) router.replace('/(auth)/onboarding');
  }, [status, user]);
  if (status !== 'authenticated' || user?.needsOnboarding) return <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator /></View>;
  return <Stack screenOptions={{ headerStyle: { backgroundColor: '#f8fafc' }, headerTintColor: '#0f766e', headerShadowVisible: false }}><Stack.Screen name="(tabs)" options={{ headerShown: false }} /><Stack.Screen name="transaction-new" options={{ title: 'Catat transaksi', presentation: 'modal' }} /><Stack.Screen name="transfer-new" options={{ title: 'Transfer rekening', presentation: 'modal' }} /><Stack.Screen name="account-new" options={{ title: 'Tambah rekening', presentation: 'modal' }} /><Stack.Screen name="debt-new" options={{ title: 'Catat utang/piutang', presentation: 'modal' }} /><Stack.Screen name="debts" options={{ title: 'Utang & Piutang' }} /><Stack.Screen name="reports" options={{ title: 'Laporan' }} /><Stack.Screen name="settings" options={{ title: 'Pengaturan' }} /><Stack.Screen name="billing" options={{ title: 'Paket & Langganan' }} /></Stack>;
}
