import { Tabs } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, type IconName } from '@/components/ui';
import {
  nativeThemeColors,
  useTheme,
} from '@/providers/ThemeProvider';

function createTabBarIcon(outline: IconName, filled: IconName) {
  function TabBarIcon({
    color,
    focused,
  }: {
    color: string;
    size: number;
    focused: boolean;
  }) {
    return (
      <View style={[styles.iconWrap, focused && styles.iconWrapActive]}>
        <Ionicons name={focused ? filled : outline} color={color} size={21} />
      </View>
    );
  }

  return TabBarIcon;
}

export default function TabLayout() {
  const insets = useSafeAreaInsets();
  const { resolvedTheme } = useTheme();
  const theme = nativeThemeColors[resolvedTheme];

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: theme.canvas },
        tabBarHideOnKeyboard: true,
        tabBarActiveTintColor: colors.brand,
        tabBarInactiveTintColor: theme.muted,
        tabBarLabelStyle: styles.label,
        tabBarItemStyle: styles.item,
        tabBarStyle: [
          styles.tabBar,
          {
            height: 66 + insets.bottom,
            paddingBottom: Math.max(insets.bottom, 9),
            backgroundColor: theme.card,
            borderTopColor: theme.line,
          },
        ],
      }}
    >
      <Tabs.Screen
        name="index"
        options={{
          title: 'Beranda',
          tabBarIcon: createTabBarIcon('home-outline', 'home'),
        }}
      />
      <Tabs.Screen
        name="transactions"
        options={{
          title: 'Transaksi',
          tabBarIcon: createTabBarIcon('receipt-outline', 'receipt'),
        }}
      />
      <Tabs.Screen
        name="accounts"
        options={{
          title: 'Rekening',
          tabBarIcon: createTabBarIcon('wallet-outline', 'wallet'),
        }}
      />
      <Tabs.Screen
        name="budget"
        options={{
          title: 'Kantong',
          tabBarIcon: createTabBarIcon('pie-chart-outline', 'pie-chart'),
        }}
      />
      <Tabs.Screen
        name="more"
        options={{
          title: 'Lainnya',
          tabBarIcon: createTabBarIcon('grid-outline', 'grid'),
        }}
      />
    </Tabs>
  );
}

const styles = StyleSheet.create({
  tabBar: {
    position: 'absolute',
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 7,
    shadowColor: '#020617',
    shadowOffset: { width: 0, height: -7 },
    shadowOpacity: 0.1,
    shadowRadius: 18,
    elevation: 14,
  },
  item: {
    paddingTop: 1,
  },
  label: {
    fontSize: 10,
    fontWeight: '800',
    marginTop: 1,
  },
  iconWrap: {
    width: 38,
    height: 29,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconWrapActive: {
    backgroundColor: colors.mint,
  },
});
