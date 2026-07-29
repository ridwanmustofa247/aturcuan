import type { ReactNode } from 'react';
import { ActivityIndicator, RefreshControl, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native';

export const colors = {
  brand: '#0f766e',
  brandDark: '#115e59',
  ink: '#0f172a',
  muted: '#64748b',
  canvas: '#f8fafc',
  line: '#e2e8f0',
  card: '#ffffff',
  positive: '#16a34a',
  negative: '#dc2626',
};

export function Screen({ children, refreshing, onRefresh }: { children: ReactNode; refreshing?: boolean; onRefresh?: () => void }) {
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.content}
      refreshControl={onRefresh ? <RefreshControl refreshing={Boolean(refreshing)} onRefresh={onRefresh} tintColor={colors.brand} /> : undefined}
    >
      {children}
    </ScrollView>
  );
}

export function PageTitle({ title, subtitle }: { title: string; subtitle?: string }) {
  return <View style={styles.titleWrap}><Text style={styles.title}>{title}</Text>{subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}</View>;
}

export function Card({ children, style }: { children: ReactNode; style?: object }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function PrimaryButton({ title, onPress, disabled }: { title: string; onPress: () => void; disabled?: boolean }) {
  return <TouchableOpacity disabled={disabled} onPress={onPress} style={[styles.primary, disabled && styles.disabled]}><Text style={styles.primaryText}>{title}</Text></TouchableOpacity>;
}

export function SecondaryButton({ title, onPress }: { title: string; onPress: () => void }) {
  return <TouchableOpacity onPress={onPress} style={styles.secondary}><Text style={styles.secondaryText}>{title}</Text></TouchableOpacity>;
}

export function LoadingBlock() {
  return <View style={styles.loading}><ActivityIndicator color={colors.brand} /></View>;
}

export function CachedNotice({ at }: { at: number | null }) {
  if (!at) return null;
  return <Text style={styles.cached}>Data tersimpan · {new Date(at).toLocaleString('id-ID')}</Text>;
}

export function Empty({ message }: { message: string }) {
  return <Card><Text style={styles.empty}>{message}</Text></Card>;
}

export const ui = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  label: { fontSize: 12, color: colors.muted, fontWeight: '600' },
  value: { color: colors.ink, fontSize: 16, fontWeight: '700' },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: colors.line, marginVertical: 12 },
  listItem: { paddingVertical: 13, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.line },
});

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.canvas },
  content: { padding: 18, paddingBottom: 36, gap: 14 },
  titleWrap: { marginBottom: 2 },
  title: { fontSize: 27, fontWeight: '800', color: colors.ink, letterSpacing: -0.5 },
  subtitle: { color: colors.muted, marginTop: 5, lineHeight: 20 },
  card: { backgroundColor: colors.card, borderRadius: 16, borderWidth: 1, borderColor: colors.line, padding: 16 },
  primary: { alignItems: 'center', backgroundColor: colors.brand, borderRadius: 12, paddingVertical: 14, paddingHorizontal: 16 },
  primaryText: { color: '#fff', fontWeight: '800' },
  secondary: { alignItems: 'center', borderColor: colors.brand, borderRadius: 12, borderWidth: 1, paddingVertical: 13, paddingHorizontal: 16 },
  secondaryText: { color: colors.brandDark, fontWeight: '700' },
  disabled: { opacity: 0.45 },
  loading: { padding: 36, alignItems: 'center' },
  cached: { color: colors.muted, fontSize: 12, textAlign: 'right' },
  empty: { color: colors.muted, textAlign: 'center', paddingVertical: 8 },
});
