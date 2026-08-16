import { useMemo, useState, type ReactNode } from 'react';
import {
  Alert,
  Image,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as ImagePicker from 'expo-image-picker';
import {
  CachedNotice,
  Card,
  LoadingBlock,
  PageTitle,
  Pill,
  PrimaryButton,
  Screen,
  colors,
  getInitials,
  radii,
  type IconName,
} from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { API_URL } from '@/lib/config';
import { useApiData } from '@/hooks/use-api-data';
import { useAuth } from '@/providers/AuthProvider';
import {
  useTheme,
  type ThemePreference,
} from '@/providers/ThemeProvider';

type Profile = {
  name?: string | null;
  phone?: string | null;
  gender?: string | null;
  avatar?: string | null;
  twoFactorEnabled?: boolean;
};

type Workspace = {
  id: string;
  name: string;
  role: string;
  isCurrent?: boolean;
};

type Device = {
  id: string;
  deviceLabel: string;
  lastActiveAt: string;
  isCurrent?: boolean;
};

type Category = {
  id: string;
  name: string;
  type?: 'INCOME' | 'EXPENSE';
};

const themeOptions: {
  value: ThemePreference;
  label: string;
  detail: string;
  icon: IconName;
}[] = [
  {
    value: 'light',
    label: 'Terang',
    detail: 'Latar slate terang',
    icon: 'sunny-outline',
  },
  {
    value: 'dark',
    label: 'Gelap',
    detail: 'Nyaman saat malam',
    icon: 'moon-outline',
  },
  {
    value: 'system',
    label: 'Perangkat',
    detail: 'Ikuti iPhone',
    icon: 'phone-portrait-outline',
  },
];

function resolveRemoteImageUri(value?: string | null) {
  const source = value?.trim();
  if (!source) return null;
  if (/^data:image\/[a-z0-9.+-]+;base64,/i.test(source)) return source;

  try {
    const resolved = new URL(source, `${API_URL}/`);
    if (resolved.protocol !== 'http:' && resolved.protocol !== 'https:') {
      return null;
    }
    return resolved.toString();
  } catch {
    return null;
  }
}

function SectionHeading({
  icon,
  title,
  description,
  trailing,
}: {
  icon: IconName;
  title: string;
  description?: string;
  trailing?: ReactNode;
}) {
  return (
    <View style={styles.sectionHeading}>
      <View style={styles.sectionIcon}>
        <Ionicons name={icon} size={18} color={colors.brand} />
      </View>
      <View style={styles.sectionHeadingCopy}>
        <Text style={styles.sectionTitle}>{title}</Text>
        {description ? (
          <Text style={styles.sectionDescription}>{description}</Text>
        ) : null}
      </View>
      {trailing}
    </View>
  );
}

export default function SettingsScreen() {
  const { user, signOut, switchWorkspace } = useAuth();
  const { preference, resolvedTheme, setPreference } = useTheme();
  const {
    data: profile,
    loading,
    cachedAt,
    refresh,
  } = useApiData<Profile>('profile', '/api/profile');
  const { data: workspaces } = useApiData<{ workspaces?: Workspace[] }>(
    'workspaces',
    '/api/workspaces'
  );
  const {
    data: devices,
    refresh: refreshDevices,
  } = useApiData<{ devices?: Device[] }>(
    'devices',
    '/api/profile/devices'
  );
  const {
    data: categories,
    refresh: refreshCategories,
  } = useApiData<Category[]>('categories-settings', '/api/categories');

  const profileSourceKey = `${profile?.name || ''}:${profile?.phone || ''}`;
  const [profileDraft, setProfileDraft] = useState({
    sourceKey: '',
    name: '',
    phone: '',
  });
  const name =
    profileDraft.sourceKey === profileSourceKey
      ? profileDraft.name
      : profile?.name || '';
  const phone =
    profileDraft.sourceKey === profileSourceKey
      ? profileDraft.phone
      : profile?.phone || '';
  const updateName = (nextName: string) => {
    setProfileDraft({
      sourceKey: profileSourceKey,
      name: nextName,
      phone,
    });
  };
  const updatePhone = (nextPhone: string) => {
    setProfileDraft({
      sourceKey: profileSourceKey,
      name,
      phone: nextPhone,
    });
  };

  const [newCategory, setNewCategory] = useState('');
  const [categoryType, setCategoryType] =
    useState<'INCOME' | 'EXPENSE'>('EXPENSE');
  const [otp, setOtp] = useState('');
  const [failedAvatarUri, setFailedAvatarUri] = useState<string | null>(null);
  const [savingProfile, setSavingProfile] = useState(false);

  const avatarUri = useMemo(
    () => resolveRemoteImageUri(profile?.avatar),
    [profile?.avatar]
  );
  const avatarFailed =
    avatarUri != null && failedAvatarUri === avatarUri;

  const saveProfile = async (withPhoto = false) => {
    setSavingProfile(true);
    try {
      let body: BodyInit = JSON.stringify({
        name,
        phone,
        gender: profile?.gender || null,
      });

      if (withPhoto) {
        const result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          quality: 0.8,
        });
        if (result.canceled) return;

        const asset = result.assets[0];
        const form = new FormData();
        form.append('name', name);
        form.append('phone', phone);
        if (profile?.gender) form.append('gender', profile.gender);
        form.append(
          'avatar',
          {
            uri: asset.uri,
            name: asset.fileName || 'avatar.jpg',
            type: asset.mimeType || 'image/jpeg',
          } as never
        );
        body = form;
      }

      await apiFetch('/api/profile', { method: 'PUT', body });
      await refresh();
      Alert.alert('Tersimpan', 'Profil Anda telah diperbarui.');
    } catch (error) {
      Alert.alert(
        'Gagal menyimpan',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    } finally {
      setSavingProfile(false);
    }
  };

  const addCategory = async () => {
    if (!newCategory.trim()) {
      Alert.alert('Nama kategori kosong', 'Masukkan nama kategori terlebih dahulu.');
      return;
    }

    try {
      await apiFetch('/api/categories', {
        method: 'POST',
        body: JSON.stringify({
          name: newCategory.trim(),
          type: categoryType,
        }),
      });
      setNewCategory('');
      await refreshCategories();
    } catch (error) {
      Alert.alert(
        'Kategori gagal dibuat',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    }
  };

  const toggleTwoFactor = async () => {
    try {
      const response = await apiFetch<{ message?: string }>(
        '/api/profile/two-factor',
        {
          method: 'POST',
          body: JSON.stringify({
            action: profile?.twoFactorEnabled ? 'disable' : 'enable',
          }),
        }
      );
      Alert.alert(
        'Kode terkirim',
        response.message || 'Masukkan kode di bawah untuk mengonfirmasi.'
      );
    } catch (error) {
      Alert.alert(
        'Gagal',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    }
  };

  const confirmTwoFactor = async () => {
    try {
      await apiFetch('/api/profile/two-factor', {
        method: 'PUT',
        body: JSON.stringify({
          action: profile?.twoFactorEnabled ? 'disable' : 'enable',
          code: otp,
        }),
      });
      setOtp('');
      await refresh();
      Alert.alert('Berhasil', 'Pengaturan 2FA diperbarui.');
    } catch (error) {
      Alert.alert(
        'Kode tidak valid',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    }
  };

  const revokeDevice = async (deviceSessionId: string) => {
    try {
      await apiFetch('/api/profile/devices', {
        method: 'DELETE',
        body: JSON.stringify({ deviceSessionId }),
      });
      await refreshDevices();
    } catch (error) {
      Alert.alert(
        'Gagal mencabut perangkat',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    }
  };

  return (
    <Screen
      refreshing={loading}
      onRefresh={() => void refresh()}
      contentContainerStyle={styles.screenContent}
    >
      <PageTitle
        eyebrow="Akun & aplikasi"
        title="Pengaturan"
        subtitle={user?.email}
      />
      <CachedNotice at={cachedAt} />
      {loading && !profile ? (
        <LoadingBlock label="Menyiapkan pengaturan…" />
      ) : null}

      <Card>
        <SectionHeading
          icon="color-palette-outline"
          title="Tampilan"
          description={`Mode aktif: ${resolvedTheme === 'dark' ? 'gelap' : 'terang'}`}
        />
        <View style={styles.themeGrid}>
          {themeOptions.map((option) => {
            const active = preference === option.value;
            return (
              <Pressable
                key={option.value}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setPreference(option.value)}
                style={({ pressed }) => [
                  styles.themeOption,
                  active && styles.themeOptionActive,
                  pressed && styles.pressed,
                ]}
              >
                <View
                  style={[
                    styles.themeIcon,
                    active && styles.themeIconActive,
                  ]}
                >
                  <Ionicons
                    name={option.icon}
                    size={19}
                    color={active ? colors.brand : colors.muted}
                  />
                </View>
                <Text
                  style={[
                    styles.themeLabel,
                    active && styles.themeLabelActive,
                  ]}
                >
                  {option.label}
                </Text>
                <Text style={styles.themeDetail}>{option.detail}</Text>
                {active ? (
                  <Ionicons
                    name="checkmark-circle"
                    size={17}
                    color={colors.brand}
                    style={styles.themeCheck}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card>
        <SectionHeading
          icon="person-outline"
          title="Profil"
          description="Identitas yang tampil di workspace."
        />
        <View style={styles.profileRow}>
          {avatarUri && !avatarFailed ? (
            <Image
              source={{ uri: avatarUri }}
              style={styles.avatar}
              alt="Foto profil"
              onError={() => setFailedAvatarUri(avatarUri)}
            />
          ) : (
            <View style={styles.avatarFallback}>
              <Text style={styles.avatarFallbackText}>
                {getInitials(name || user?.name)}
              </Text>
            </View>
          )}
          <View style={styles.profileCopy}>
            <Text style={styles.profileName}>
              {name || user?.name || 'Pengguna AturCuan'}
            </Text>
            <Text style={styles.profileEmail} numberOfLines={1}>
              {user?.email}
            </Text>
            <Pressable
              accessibilityRole="button"
              disabled={savingProfile}
              onPress={() => void saveProfile(true)}
              hitSlop={8}
            >
              <Text style={styles.photoAction}>Ubah foto profil</Text>
            </Pressable>
          </View>
        </View>

        <Text style={styles.fieldLabel}>Nama</Text>
        <TextInput
          value={name}
          onChangeText={updateName}
          placeholder="Nama lengkap"
          placeholderTextColor={colors.mutedLight}
          style={styles.input}
        />
        <Text style={styles.fieldLabel}>Nomor telepon</Text>
        <TextInput
          value={phone}
          onChangeText={updatePhone}
          placeholder="08xxxxxxxxxx"
          placeholderTextColor={colors.mutedLight}
          keyboardType="phone-pad"
          style={styles.input}
        />
        <PrimaryButton
          title={savingProfile ? 'Menyimpan…' : 'Simpan profil'}
          disabled={savingProfile}
          onPress={() => void saveProfile()}
        />
      </Card>

      <Card>
        <SectionHeading
          icon="business-outline"
          title="Workspace"
          description="Pilih ruang kerja yang sedang digunakan."
        />
        <View style={styles.list}>
          {workspaces?.workspaces?.map((workspace) => (
            <Pressable
              key={workspace.id}
              accessibilityRole="button"
              accessibilityState={{ selected: Boolean(workspace.isCurrent) }}
              onPress={() => void switchWorkspace(workspace.id)}
              style={({ pressed }) => [
                styles.listRow,
                pressed && styles.pressed,
              ]}
            >
              <View style={styles.workspaceIcon}>
                <Text style={styles.workspaceInitial}>
                  {getInitials(workspace.name)}
                </Text>
              </View>
              <View style={styles.listCopy}>
                <Text style={styles.listTitle}>{workspace.name}</Text>
                <Text style={styles.listDetail}>{workspace.role}</Text>
              </View>
              {workspace.isCurrent ? (
                <Pill label="Aktif" tone="brand" icon="checkmark" />
              ) : (
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.mutedLight}
                />
              )}
            </Pressable>
          ))}
        </View>
      </Card>

      <Card>
        <SectionHeading
          icon="pricetags-outline"
          title="Kategori"
          description="Tambahkan kategori transaksi baru."
        />
        <View style={styles.segment}>
          {(['EXPENSE', 'INCOME'] as const).map((type) => {
            const active = categoryType === type;
            return (
              <Pressable
                key={type}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                onPress={() => setCategoryType(type)}
                style={[
                  styles.segmentOption,
                  active && styles.segmentOptionActive,
                ]}
              >
                <Text
                  style={[
                    styles.segmentLabel,
                    active && styles.segmentLabelActive,
                  ]}
                >
                  {type === 'EXPENSE' ? 'Pengeluaran' : 'Pemasukan'}
                </Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.inline}>
          <TextInput
            value={newCategory}
            onChangeText={setNewCategory}
            placeholder="Nama kategori"
            placeholderTextColor={colors.mutedLight}
            style={[styles.input, styles.flexInput]}
          />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Tambah kategori"
            onPress={() => void addCategory()}
            style={({ pressed }) => [
              styles.addButton,
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="add" size={22} color={colors.white} />
          </Pressable>
        </View>
        <View style={styles.categoryWrap}>
          {categories?.slice(0, 8).map((category) => (
            <View key={category.id} style={styles.categoryChip}>
              <View
                style={[
                  styles.categoryDot,
                  {
                    backgroundColor:
                      category.type === 'INCOME'
                        ? colors.positive
                        : colors.negative,
                  },
                ]}
              />
              <Text style={styles.categoryText}>{category.name}</Text>
            </View>
          ))}
        </View>
      </Card>

      <Card>
        <SectionHeading
          icon="shield-checkmark-outline"
          title="Keamanan 2FA"
          description={
            profile?.twoFactorEnabled
              ? 'Kode email aktif untuk tindakan penting.'
              : 'Tambahkan lapisan keamanan melalui email.'
          }
          trailing={
            <Pill
              label={profile?.twoFactorEnabled ? 'Aktif' : 'Nonaktif'}
              tone={profile?.twoFactorEnabled ? 'positive' : 'neutral'}
            />
          }
        />
        <Pressable
          accessibilityRole="button"
          onPress={() => void toggleTwoFactor()}
          style={({ pressed }) => [
            styles.outlineButton,
            pressed && styles.pressed,
          ]}
        >
          <Text style={styles.outlineButtonText}>
            {profile?.twoFactorEnabled ? 'Nonaktifkan 2FA' : 'Aktifkan 2FA'}
          </Text>
        </Pressable>
        <View style={styles.inline}>
          <TextInput
            value={otp}
            onChangeText={(value) =>
              setOtp(value.replace(/\D/g, '').slice(0, 6))
            }
            placeholder="Kode 6 digit"
            placeholderTextColor={colors.mutedLight}
            keyboardType="number-pad"
            maxLength={6}
            style={[styles.input, styles.flexInput]}
          />
          <Pressable
            accessibilityRole="button"
            disabled={otp.length !== 6}
            onPress={() => void confirmTwoFactor()}
            style={({ pressed }) => [
              styles.confirmButton,
              otp.length !== 6 && styles.disabled,
              pressed && otp.length === 6 && styles.pressed,
            ]}
          >
            <Text style={styles.confirmButtonText}>Konfirmasi</Text>
          </Pressable>
        </View>
      </Card>

      <Card>
        <SectionHeading
          icon="laptop-outline"
          title="Perangkat"
          description="Sesi yang masih memiliki akses ke akun."
        />
        <View style={styles.list}>
          {devices?.devices?.map((device) => (
            <View key={device.id} style={styles.listRow}>
              <View style={styles.deviceIcon}>
                <Ionicons
                  name="phone-portrait-outline"
                  size={18}
                  color={colors.blue}
                />
              </View>
              <View style={styles.listCopy}>
                <Text style={styles.listTitle}>{device.deviceLabel}</Text>
                <Text style={styles.listDetail}>
                  Aktif {new Date(device.lastActiveAt).toLocaleDateString('id-ID')}
                </Text>
              </View>
              {device.isCurrent ? (
                <Text style={styles.currentDevice}>Perangkat ini</Text>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => void revokeDevice(device.id)}
                  hitSlop={8}
                >
                  <Text style={styles.revoke}>Keluarkan</Text>
                </Pressable>
              )}
            </View>
          ))}
        </View>
      </Card>

      <Pressable
        accessibilityRole="button"
        onPress={() => void signOut()}
        style={({ pressed }) => [
          styles.signOut,
          pressed && styles.pressed,
        ]}
      >
        <Ionicons name="log-out-outline" size={19} color={colors.white} />
        <Text style={styles.signOutText}>Keluar dari aplikasi</Text>
      </Pressable>

      <Text style={styles.footer}>AturCuan Mobile · v1.0</Text>
    </Screen>
  );
}

const styles = StyleSheet.create({
  screenContent: {
    gap: 16,
  },
  sectionHeading: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    marginBottom: 16,
  },
  sectionIcon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.small,
    backgroundColor: colors.mintSoft,
    borderWidth: 1,
    borderColor: colors.brandLine,
  },
  sectionHeadingCopy: {
    minWidth: 0,
    flex: 1,
  },
  sectionTitle: {
    color: colors.ink,
    fontSize: 16,
    fontWeight: '800',
  },
  sectionDescription: {
    color: colors.muted,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 2,
  },
  themeGrid: {
    flexDirection: 'row',
    gap: 8,
  },
  themeOption: {
    minHeight: 112,
    flex: 1,
    position: 'relative',
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.medium,
    backgroundColor: colors.cardMuted,
    padding: 11,
  },
  themeOptionActive: {
    borderColor: colors.brand,
    backgroundColor: colors.mintSoft,
  },
  themeIcon: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.small,
    backgroundColor: colors.card,
    marginBottom: 9,
  },
  themeIconActive: {
    backgroundColor: colors.mint,
  },
  themeLabel: {
    color: colors.ink,
    fontSize: 13,
    fontWeight: '800',
  },
  themeLabelActive: {
    color: colors.brandDark,
  },
  themeDetail: {
    color: colors.muted,
    fontSize: 10,
    lineHeight: 14,
    marginTop: 3,
  },
  themeCheck: {
    position: 'absolute',
    right: 8,
    top: 8,
  },
  profileRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    paddingBottom: 16,
    marginBottom: 2,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.line,
  },
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: colors.cardMuted,
  },
  avatarFallback: {
    width: 64,
    height: 64,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 32,
    backgroundColor: colors.brandDeep,
    borderWidth: 3,
    borderColor: colors.mint,
  },
  avatarFallbackText: {
    color: colors.white,
    fontSize: 18,
    fontWeight: '900',
  },
  profileCopy: {
    minWidth: 0,
    flex: 1,
  },
  profileName: {
    color: colors.ink,
    fontSize: 17,
    fontWeight: '800',
  },
  profileEmail: {
    color: colors.muted,
    fontSize: 12,
    marginTop: 2,
  },
  photoAction: {
    color: colors.brand,
    fontSize: 12,
    fontWeight: '800',
    marginTop: 7,
  },
  fieldLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
    marginTop: 14,
    marginBottom: 7,
  },
  input: {
    minHeight: 50,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.small,
    backgroundColor: colors.card,
    color: colors.ink,
    paddingHorizontal: 13,
    paddingVertical: 12,
    fontSize: 15,
    marginBottom: 12,
  },
  list: {
    marginBottom: -12,
  },
  listRow: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
    paddingVertical: 12,
  },
  workspaceIcon: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.small,
    backgroundColor: colors.brandDeep,
  },
  workspaceInitial: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '900',
  },
  listCopy: {
    minWidth: 0,
    flex: 1,
  },
  listTitle: {
    color: colors.ink,
    fontSize: 14,
    fontWeight: '700',
  },
  listDetail: {
    color: colors.muted,
    fontSize: 11,
    marginTop: 3,
  },
  segment: {
    flexDirection: 'row',
    gap: 4,
    borderRadius: radii.small,
    backgroundColor: colors.cardMuted,
    padding: 4,
    marginBottom: 12,
  },
  segmentOption: {
    flex: 1,
    alignItems: 'center',
    borderRadius: 6,
    paddingVertical: 9,
  },
  segmentOptionActive: {
    backgroundColor: colors.card,
    borderWidth: 1,
    borderColor: colors.line,
  },
  segmentLabel: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '700',
  },
  segmentLabelActive: {
    color: colors.ink,
  },
  inline: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 8,
  },
  flexInput: {
    minWidth: 0,
    flex: 1,
    marginBottom: 0,
  },
  addButton: {
    width: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.small,
    backgroundColor: colors.brand,
  },
  categoryWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
    marginTop: 12,
  },
  categoryChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: radii.pill,
    backgroundColor: colors.cardMuted,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  categoryDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  categoryText: {
    color: colors.muted,
    fontSize: 11,
    fontWeight: '700',
  },
  outlineButton: {
    minHeight: 46,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: colors.brandLine,
    borderRadius: radii.small,
    backgroundColor: colors.mintSoft,
    marginBottom: 10,
  },
  outlineButtonText: {
    color: colors.brand,
    fontSize: 13,
    fontWeight: '800',
  },
  confirmButton: {
    minHeight: 50,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.small,
    backgroundColor: colors.brandDeep,
    paddingHorizontal: 13,
  },
  confirmButtonText: {
    color: colors.white,
    fontSize: 12,
    fontWeight: '800',
  },
  disabled: {
    opacity: 0.42,
  },
  deviceIcon: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.small,
    backgroundColor: colors.blueSoft,
  },
  currentDevice: {
    color: colors.brand,
    fontSize: 11,
    fontWeight: '800',
  },
  revoke: {
    color: colors.negative,
    fontSize: 11,
    fontWeight: '800',
  },
  signOut: {
    minHeight: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    borderRadius: radii.small,
    backgroundColor: colors.negative,
  },
  signOutText: {
    color: colors.white,
    fontSize: 14,
    fontWeight: '800',
  },
  pressed: {
    opacity: 0.78,
  },
  footer: {
    color: colors.mutedLight,
    fontSize: 10,
    textAlign: 'center',
    marginTop: -4,
  },
});
