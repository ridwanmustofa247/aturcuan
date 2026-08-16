import { Pressable, StyleSheet, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import {
  BrandMark,
  PageTitle,
  Pill,
  Screen,
  SectionHeader,
  colors,
  getInitials,
  radii,
  type IconName,
} from "@/components/ui";
import { useAuth } from "@/providers/AuthProvider";

type MenuItem = {
  label: string;
  description: string;
  href: Href;
  icon: IconName;
  tone: "brand" | "coral" | "amber" | "neutral";
};

const insightLinks: MenuItem[] = [
  {
    label: "Laporan",
    description: "Tren laba, pemasukan, dan pengeluaran",
    href: "/(app)/reports",
    icon: "analytics-outline",
    tone: "brand",
  },
  {
    label: "Utang & Piutang",
    description: "Pantau kewajiban dan tagihan berjalan",
    href: "/(app)/debts",
    icon: "people-outline",
    tone: "coral",
  },
];

const operationsLinks: MenuItem[] = [
  {
    label: "Payroll",
    description: "Karyawan, absensi, dan pembayaran gaji",
    href: "/(app)/payroll" as Href,
    icon: "people-circle-outline",
    tone: "amber",
  },
  {
    label: "Marketplace",
    description: "Pesanan, HPP, laba, dan sinkronisasi toko",
    href: "/(app)/marketplace" as Href,
    icon: "storefront-outline",
    tone: "brand",
  },
];

const accountLinks: MenuItem[] = [
  {
    label: "Paket & Langganan",
    description: "Fitur aktif dan status paket Anda",
    href: "/(app)/billing",
    icon: "diamond-outline",
    tone: "amber",
  },
  {
    label: "Pengaturan",
    description: "Profil, keamanan, dan preferensi aplikasi",
    href: "/(app)/settings",
    icon: "settings-outline",
    tone: "neutral",
  },
];

function MenuCard({ items }: { items: MenuItem[] }) {
  const palette = {
    brand: { surface: colors.mintSoft, icon: colors.brand },
    coral: { surface: colors.coralSoft, icon: colors.coral },
    amber: { surface: colors.amberSoft, icon: colors.amber },
    neutral: { surface: colors.cardMuted, icon: colors.muted },
  };

  return (
    <View style={styles.menuCard}>
      {items.map((item, index) => {
        const tone = palette[item.tone];
        return (
          <Pressable
            key={item.label}
            accessibilityRole="button"
            onPress={() => router.push(item.href)}
            style={({ pressed }) => [
              styles.menuRow,
              index < items.length - 1 && styles.menuDivider,
              pressed && styles.pressed,
            ]}
          >
            <View style={[styles.menuIcon, { backgroundColor: tone.surface }]}>
              <Ionicons name={item.icon} size={21} color={tone.icon} />
            </View>
            <View style={styles.menuCopy}>
              <Text style={styles.menuTitle}>{item.label}</Text>
              <Text style={styles.menuDescription} numberOfLines={2}>
                {item.description}
              </Text>
            </View>
            <View style={styles.chevron}>
              <Ionicons
                name="chevron-forward"
                size={17}
                color={colors.mutedLight}
              />
            </View>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function MoreScreen() {
  const { user } = useAuth();
  const roleLabel = user?.role
    ? user.role.charAt(0) + user.role.slice(1).toLocaleLowerCase("id-ID")
    : "Anggota";

  return (
    <Screen safeTop contentContainerStyle={styles.screenContent}>
      <PageTitle
        eyebrow="Workspace"
        title="Lainnya"
        subtitle="Insight, paket, dan pengaturan akun."
      />

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/(app)/settings")}
        style={({ pressed }) => [styles.profileCard, pressed && styles.pressed]}
      >
        <View pointerEvents="none" style={styles.profileOrbit} />
        <View style={styles.profileAvatar}>
          <Text style={styles.profileAvatarText}>
            {getInitials(user?.name)}
          </Text>
        </View>
        <View style={styles.profileCopy}>
          <Text style={styles.profileName} numberOfLines={1}>
            {user?.name || "Pengguna AturCuan"}
          </Text>
          <Text style={styles.profileEmail} numberOfLines={1}>
            {user?.email}
          </Text>
          <View style={styles.profileMeta}>
            <Pill
              label={roleLabel}
              tone="brand"
              icon="shield-checkmark-outline"
            />
            <Text style={styles.profileCompany} numberOfLines={1}>
              {user?.companyName || "Workspace aktif"}
            </Text>
          </View>
        </View>
        <Ionicons
          name="chevron-forward"
          size={20}
          color="rgba(255,255,255,0.72)"
        />
      </Pressable>

      <SectionHeader eyebrow="Analisis" title="Pantau usaha" />
      <MenuCard items={insightLinks} />

      <SectionHeader eyebrow="Operasional" title="Kelola bisnis" />
      <MenuCard items={operationsLinks} />

      <SectionHeader eyebrow="Akun" title="Kelola aplikasi" />
      <MenuCard items={accountLinks} />

      <View style={styles.tipCard}>
        <View style={styles.tipIcon}>
          <Ionicons name="bulb-outline" size={20} color={colors.brand} />
        </View>
        <View style={styles.tipCopy}>
          <Text style={styles.tipTitle}>Tip hari ini</Text>
          <Text style={styles.tipText}>
            Pisahkan rekening usaha dan pribadi agar laporan arus kas lebih
            akurat.
          </Text>
        </View>
      </View>

      <View style={styles.footer}>
        <View style={styles.brandMark}>
          <BrandMark size={28} />
          <Text style={styles.brandName}>AturCuan</Text>
        </View>
        <Text style={styles.version}>Mobile workspace · v1.0</Text>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenContent: {
    gap: 17,
  },
  profileCard: {
    minHeight: 143,
    overflow: "hidden",
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
    borderRadius: radii.large,
    backgroundColor: colors.brandDeep,
    padding: 18,
    shadowColor: colors.brandInk,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.16,
    shadowRadius: 21,
    elevation: 7,
  },
  profileOrbit: {
    position: "absolute",
    width: 155,
    height: 155,
    borderRadius: 78,
    borderWidth: 24,
    borderColor: "rgba(203,233,120,0.09)",
    right: -71,
    top: -72,
  },
  profileAvatar: {
    width: 57,
    height: 57,
    borderRadius: 20,
    backgroundColor: colors.lime,
    alignItems: "center",
    justifyContent: "center",
  },
  profileAvatarText: {
    color: colors.brandInk,
    fontSize: 17,
    fontWeight: "900",
  },
  profileCopy: {
    flex: 1,
    minWidth: 0,
  },
  profileName: {
    color: colors.white,
    fontSize: 17,
    fontWeight: "900",
    letterSpacing: -0.3,
  },
  profileEmail: {
    color: "rgba(255,255,255,0.62)",
    fontSize: 11,
    fontWeight: "600",
    marginTop: 3,
  },
  profileMeta: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    marginTop: 10,
  },
  profileCompany: {
    flex: 1,
    color: "rgba(255,255,255,0.76)",
    fontSize: 10,
    fontWeight: "700",
  },
  menuCard: {
    overflow: "hidden",
    borderRadius: radii.medium,
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
    paddingHorizontal: 14,
  },
  menuRow: {
    minHeight: 84,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingVertical: 13,
  },
  menuDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  menuIcon: {
    width: 45,
    height: 45,
    borderRadius: 15,
    alignItems: "center",
    justifyContent: "center",
  },
  menuCopy: {
    flex: 1,
  },
  menuTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: "900",
  },
  menuDescription: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 16,
    marginTop: 4,
  },
  chevron: {
    width: 29,
    height: 29,
    borderRadius: 15,
    backgroundColor: colors.cardMuted,
    alignItems: "center",
    justifyContent: "center",
  },
  tipCard: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: 11,
    borderRadius: radii.medium,
    borderWidth: 1,
    borderColor: colors.brandLine,
    backgroundColor: colors.mintSoft,
    padding: 15,
  },
  tipIcon: {
    width: 38,
    height: 38,
    borderRadius: 13,
    backgroundColor: colors.card,
    alignItems: "center",
    justifyContent: "center",
  },
  tipCopy: {
    flex: 1,
  },
  tipTitle: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "900",
  },
  tipText: {
    color: colors.muted,
    fontSize: 11,
    lineHeight: 17,
    marginTop: 3,
  },
  footer: {
    alignItems: "center",
    gap: 5,
    paddingTop: 9,
    paddingBottom: 6,
  },
  brandMark: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  brandDot: {
    width: 9,
    height: 9,
    borderRadius: 3,
    backgroundColor: colors.brand,
    transform: [{ rotate: "45deg" }],
  },
  brandName: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: -0.2,
  },
  version: {
    color: colors.mutedLight,
    fontSize: 9,
    fontWeight: "600",
  },
  pressed: {
    opacity: 0.8,
    transform: [{ scale: 0.988 }],
  },
});
