import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  DynamicColorIOS,
  Image,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  type ColorValue,
  type StyleProp,
  type TextStyle,
  View,
  type ViewStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import brandMarkSource from '../../assets/logo-aturcuan.png';

function adaptiveColor(light: string, dark: string): ColorValue {
  if (Platform.OS === 'ios') {
    return DynamicColorIOS({ light, dark });
  }
  return light;
}

export const colors = {
  brand: '#10B981',
  brandDark: '#059669',
  brandDeep: '#064E3B',
  brandInk: '#020617',
  mint: adaptiveColor('#D1FAE5', 'rgba(16,185,129,0.18)'),
  mintSoft: adaptiveColor('#ECFDF5', 'rgba(16,185,129,0.10)'),
  lime: '#34D399',
  coral: '#F43F5E',
  coralSoft: adaptiveColor('#FFF1F2', 'rgba(244,63,94,0.10)'),
  amber: '#F59E0B',
  amberSoft: adaptiveColor('#FFFBEB', 'rgba(245,158,11,0.10)'),
  blue: '#3B82F6',
  blueSoft: adaptiveColor('#EFF6FF', 'rgba(59,130,246,0.10)'),
  purple: '#8B5CF6',
  purpleSoft: adaptiveColor('#F5F3FF', 'rgba(139,92,246,0.10)'),
  ink: adaptiveColor('#0F172A', '#F1F5F9'),
  muted: adaptiveColor('#475569', '#94A3B8'),
  mutedLight: adaptiveColor('#94A3B8', '#64748B'),
  canvas: adaptiveColor('#F8FAFC', '#06060B'),
  line: adaptiveColor('rgba(15,23,42,0.08)', 'rgba(255,255,255,0.08)'),
  lineStrong: adaptiveColor(
    'rgba(15,23,42,0.15)',
    'rgba(255,255,255,0.15)'
  ),
  brandLine: adaptiveColor(
    'rgba(16,185,129,0.28)',
    'rgba(52,211,153,0.28)'
  ),
  warningLine: adaptiveColor(
    'rgba(245,158,11,0.30)',
    'rgba(251,191,36,0.24)'
  ),
  negativeLine: adaptiveColor(
    'rgba(244,63,94,0.28)',
    'rgba(251,113,133,0.24)'
  ),
  card: adaptiveColor('#FFFFFF', '#0F0F18'),
  cardMuted: adaptiveColor('#F1F5F9', '#161625'),
  elevated: adaptiveColor('#FFFFFF', '#161625'),
  positive: '#10B981',
  negative: '#F43F5E',
  white: '#FFFFFF',
};

export const radii = {
  small: 8,
  medium: 12,
  large: 16,
  pill: 999,
};

export type IconName = ComponentProps<typeof Ionicons>['name'];

export function BrandMark({ size = 36 }: { size?: number }) {
  return (
    <Image
      source={brandMarkSource}
      accessibilityLabel="AturCuan"
      alt="AturCuan"
      resizeMode="contain"
      style={{ width: size, height: size }}
    />
  );
}

export function formatRupiah(value: unknown) {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0,
  }).format(Number(value || 0));
}

export function formatCompactRupiah(value: unknown) {
  const amount = Number(value || 0);
  const absolute = Math.abs(amount);
  const sign = amount < 0 ? '-' : '';

  if (absolute >= 1_000_000_000) {
    return `${sign}Rp${(absolute / 1_000_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} M`;
  }
  if (absolute >= 1_000_000) {
    return `${sign}Rp${(absolute / 1_000_000).toLocaleString('id-ID', { maximumFractionDigits: 1 })} jt`;
  }
  if (absolute >= 1_000) {
    return `${sign}Rp${(absolute / 1_000).toLocaleString('id-ID', { maximumFractionDigits: 0 })} rb`;
  }
  return formatRupiah(amount);
}

export function getInitials(name?: string | null) {
  const words = (name || 'Atur Cuan').trim().split(/\s+/).filter(Boolean);
  return words.slice(0, 2).map((word) => word[0]?.toUpperCase()).join('');
}

export function Screen({
  children,
  refreshing,
  onRefresh,
  contentContainerStyle,
  safeTop = false,
}: {
  children: ReactNode;
  refreshing?: boolean;
  onRefresh?: () => void;
  contentContainerStyle?: StyleProp<ViewStyle>;
  safeTop?: boolean;
}) {
  const insets = useSafeAreaInsets();
  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={[styles.content, safeTop && { paddingTop: insets.top + 12 }, contentContainerStyle]}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      refreshControl={
        onRefresh ? (
          <RefreshControl
            refreshing={Boolean(refreshing)}
            onRefresh={onRefresh}
            tintColor={colors.brand}
            colors={[colors.brand]}
            progressBackgroundColor={colors.card}
          />
        ) : undefined
      }
    >
      {children}
    </ScrollView>
  );
}

export function PageTitle({
  title,
  subtitle,
  eyebrow,
  right,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
  right?: ReactNode;
}) {
  return (
    <View style={styles.titleRow}>
      <View style={styles.titleWrap}>
        {eyebrow ? <Text style={styles.eyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.title}>{title}</Text>
        {subtitle ? <Text style={styles.subtitle}>{subtitle}</Text> : null}
      </View>
      {right}
    </View>
  );
}

export function Card({
  children,
  style,
}: {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
}) {
  return <View style={[styles.card, style]}>{children}</View>;
}

export function PrimaryButton({
  title,
  onPress,
  disabled,
  icon,
  compact,
}: {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  icon?: IconName;
  compact?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.primary,
        compact && styles.buttonCompact,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {icon ? <Ionicons name={icon} color={colors.white} size={18} /> : null}
      <Text style={styles.primaryText}>{title}</Text>
    </Pressable>
  );
}

export function SecondaryButton({
  title,
  onPress,
  icon,
  disabled,
  compact,
}: {
  title: string;
  onPress: () => void;
  icon?: IconName;
  disabled?: boolean;
  compact?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.secondary,
        compact && styles.buttonCompact,
        disabled && styles.disabled,
        pressed && !disabled && styles.secondaryPressed,
      ]}
    >
      {icon ? <Ionicons name={icon} color={colors.brandDark} size={18} /> : null}
      <Text style={styles.secondaryText}>{title}</Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  label,
  onPress,
  tone = 'light',
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  tone?: 'light' | 'dark';
}) {
  const dark = tone === 'dark';
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        dark && styles.iconButtonDark,
        pressed && styles.pressed,
      ]}
    >
      <Ionicons
        name={icon}
        size={20}
        color={dark ? colors.white : colors.brandDeep}
      />
    </Pressable>
  );
}

export function SectionHeader({
  title,
  eyebrow,
  actionLabel,
  onAction,
}: {
  title: string;
  eyebrow?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  return (
    <View style={styles.sectionHeader}>
      <View>
        {eyebrow ? <Text style={styles.sectionEyebrow}>{eyebrow}</Text> : null}
        <Text style={styles.sectionTitle}>{title}</Text>
      </View>
      {actionLabel && onAction ? (
        <Pressable accessibilityRole="button" onPress={onAction} hitSlop={8}>
          <Text style={styles.sectionAction}>{actionLabel}</Text>
        </Pressable>
      ) : null}
    </View>
  );
}

export function Pill({
  label,
  tone = 'neutral',
  icon,
}: {
  label: string;
  tone?: 'neutral' | 'positive' | 'negative' | 'brand' | 'warning';
  icon?: IconName;
}) {
  const palette = {
    neutral: { backgroundColor: colors.cardMuted, color: colors.muted },
    positive: { backgroundColor: colors.mintSoft, color: colors.positive },
    negative: { backgroundColor: colors.coralSoft, color: colors.negative },
    brand: { backgroundColor: colors.mint, color: colors.brandDark },
    warning: { backgroundColor: colors.amberSoft, color: colors.amber },
  }[tone];

  return (
    <View style={[styles.pill, { backgroundColor: palette.backgroundColor }]}>
      {icon ? <Ionicons name={icon} size={13} color={palette.color} /> : null}
      <Text style={[styles.pillText, { color: palette.color }]}>{label}</Text>
    </View>
  );
}

export function LoadingBlock({ label = 'Menyiapkan data…' }: { label?: string }) {
  return (
    <Card style={styles.loading}>
      <View style={styles.loadingIcon}>
        <ActivityIndicator color={colors.brand} />
      </View>
      <Text style={styles.loadingText}>{label}</Text>
    </Card>
  );
}

export function CachedNotice({ at }: { at: number | null }) {
  if (!at) return null;
  return (
    <View style={styles.cachedRow}>
      <Ionicons name="cloud-done-outline" color={colors.mutedLight} size={13} />
      <Text style={styles.cached}>
        Tersinkron {new Date(at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
      </Text>
    </View>
  );
}

export function Empty({
  message,
  title = 'Belum ada data',
  icon = 'file-tray-outline',
}: {
  message: string;
  title?: string;
  icon?: IconName;
}) {
  return (
    <Card style={styles.emptyCard}>
      <View style={styles.emptyIcon}>
        <Ionicons name={icon} color={colors.brand} size={24} />
      </View>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.empty}>{message}</Text>
    </Card>
  );
}

export const ui = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  label: {
    fontSize: 12,
    color: colors.muted,
    fontWeight: '600',
    letterSpacing: 0.1,
  },
  value: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  money: {
    color: colors.ink,
    fontWeight: '900',
    fontVariant: ['tabular-nums'],
    letterSpacing: -0.4,
  } as TextStyle,
  caption: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    backgroundColor: colors.line,
    marginVertical: 14,
  },
  listItem: {
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
});

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: colors.canvas,
  },
  content: {
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 124,
    gap: 16,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 12,
    marginBottom: 2,
  },
  titleWrap: {
    flex: 1,
  },
  eyebrow: {
    color: colors.brand,
    fontSize: 11,
    fontWeight: '900',
    letterSpacing: 1.25,
    marginBottom: 5,
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 30,
    lineHeight: 35,
    fontWeight: '900',
    color: colors.ink,
    letterSpacing: -1.05,
  },
  subtitle: {
    color: colors.muted,
    marginTop: 6,
    lineHeight: 20,
    fontSize: 14,
  },
  card: {
    backgroundColor: colors.card,
    borderRadius: radii.medium,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 16,
    shadowColor: '#020617',
    shadowOffset: { width: 0, height: 5 },
    shadowOpacity: 0.06,
    shadowRadius: 12,
    elevation: 1,
  },
  primary: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    backgroundColor: colors.brand,
    borderRadius: radii.small,
    paddingVertical: 14,
    paddingHorizontal: 18,
    shadowColor: colors.brand,
    shadowOpacity: 0.18,
    shadowRadius: 12,
  },
  primaryText: {
    color: colors.white,
    fontWeight: '900',
    fontSize: 14,
    letterSpacing: 0.1,
  },
  secondary: {
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    borderColor: colors.brandLine,
    backgroundColor: colors.card,
    borderRadius: radii.small,
    borderWidth: 1,
    paddingVertical: 13,
    paddingHorizontal: 17,
  },
  secondaryText: {
    color: colors.brandDark,
    fontWeight: '800',
    fontSize: 14,
  },
  buttonCompact: {
    minHeight: 44,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  disabled: {
    opacity: 0.42,
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.985 }],
  },
  secondaryPressed: {
    backgroundColor: colors.mint,
  },
  iconButton: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.pill,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  iconButtonDark: {
    backgroundColor: 'rgba(255,255,255,0.13)',
    borderColor: 'rgba(255,255,255,0.18)',
  },
  sectionHeader: {
    minHeight: 32,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: 12,
  },
  sectionEyebrow: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.1,
    marginBottom: 3,
    textTransform: 'uppercase',
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 19,
    lineHeight: 24,
    fontWeight: '900',
    letterSpacing: -0.45,
  },
  sectionAction: {
    color: colors.brand,
    fontSize: 13,
    fontWeight: '800',
    paddingBottom: 2,
  },
  pill: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: radii.pill,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
  pillText: {
    fontSize: 11,
    fontWeight: '800',
  },
  loading: {
    minHeight: 118,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 11,
  },
  loadingIcon: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.mintSoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  loadingText: {
    color: colors.muted,
    fontSize: 13,
    fontWeight: '600',
  },
  cachedRow: {
    alignSelf: 'flex-end',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: -8,
  },
  cached: {
    color: colors.mutedLight,
    fontSize: 10,
    fontWeight: '600',
  },
  emptyCard: {
    alignItems: 'center',
    paddingVertical: 28,
    paddingHorizontal: 24,
  },
  emptyIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: colors.mintSoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  emptyTitle: {
    color: colors.ink,
    fontWeight: '900',
    fontSize: 16,
    marginBottom: 5,
  },
  empty: {
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 20,
    fontSize: 13,
  },
});
