import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { colors } from '@/components/ui';

function createTabBarIcon(name: keyof typeof Ionicons.glyphMap) {
  function TabBarIcon({ color, size }: { color: string; size: number }) {
    return <Ionicons name={name} color={color} size={size} />;
  }

  return TabBarIcon;
}

export default function TabLayout() {
  return (
    <Tabs
      screenOptions={{
        headerStyle: { backgroundColor: '#f8fafc' },
        headerShadowVisible: false,
        tabBarActiveTintColor: colors.brand,
        tabBarStyle: { borderTopColor: '#e2e8f0' },
      }}
    >
      <Tabs.Screen
        name="index"
        options={{ title: 'Beranda', tabBarIcon: createTabBarIcon('home-outline') }}
      />
      <Tabs.Screen
        name="transactions"
        options={{
          title: 'Transaksi',
          tabBarIcon: createTabBarIcon('swap-horizontal-outline'),
        }}
      />
      <Tabs.Screen
        name="accounts"
        options={{ title: 'Rekening', tabBarIcon: createTabBarIcon('wallet-outline') }}
      />
      <Tabs.Screen
        name="budget"
        options={{ title: 'Kantong', tabBarIcon: createTabBarIcon('pie-chart-outline') }}
      />
      <Tabs.Screen
        name="more"
        options={{ title: 'Lainnya', tabBarIcon: createTabBarIcon('grid-outline') }}
      />
    </Tabs>
  );
}
