import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/components/ui';

const icon = (name: keyof typeof Ionicons.glyphMap) => ({ color, size }: { color: string; size: number }) => <Ionicons name={name} color={color} size={size} />;

export default function TabLayout() {
  return <Tabs screenOptions={{ headerStyle: { backgroundColor: '#f8fafc' }, headerShadowVisible: false, tabBarActiveTintColor: colors.brand, tabBarStyle: { borderTopColor: '#e2e8f0' } }}><Tabs.Screen name="index" options={{ title: 'Beranda', tabBarIcon: icon('home-outline') }} /><Tabs.Screen name="transactions" options={{ title: 'Transaksi', tabBarIcon: icon('swap-horizontal-outline') }} /><Tabs.Screen name="accounts" options={{ title: 'Rekening', tabBarIcon: icon('wallet-outline') }} /><Tabs.Screen name="budget" options={{ title: 'Kantong', tabBarIcon: icon('pie-chart-outline') }} /><Tabs.Screen name="more" options={{ title: 'Lainnya', tabBarIcon: icon('grid-outline') }} /></Tabs>;
}
