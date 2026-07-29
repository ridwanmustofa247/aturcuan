import { useEffect, useState } from 'react';
import { Alert, Image, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { CachedNotice, Card, LoadingBlock, PageTitle, PrimaryButton, Screen, colors, ui } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { useApiData } from '@/hooks/use-api-data';
import { useAuth } from '@/providers/AuthProvider';

export default function SettingsScreen() {
  const { user, signOut, switchWorkspace } = useAuth();
  const { data: profile, loading, cachedAt, refresh } = useApiData<any>('profile', '/api/profile');
  const { data: workspaces, refresh: refreshWorkspaces } = useApiData<any>('workspaces', '/api/workspaces');
  const { data: devices, refresh: refreshDevices } = useApiData<any>('devices', '/api/profile/devices');
  const { data: categories, refresh: refreshCategories } = useApiData<any[]>('categories-settings', '/api/categories');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [newCategory, setNewCategory] = useState('');
  const [categoryType, setCategoryType] = useState<'INCOME' | 'EXPENSE'>('EXPENSE');
  const [otp, setOtp] = useState('');
  useEffect(() => { if (profile) { setName(profile.name || ''); setPhone(profile.phone || ''); } }, [profile]);

  const saveProfile = async (photo = false) => {
    try {
      let body: BodyInit = JSON.stringify({ name, phone, gender: profile?.gender || null });
      if (photo) {
        const result = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.8 });
        if (result.canceled) return;
        const asset = result.assets[0];
        const form = new FormData(); form.append('name', name); form.append('phone', phone);
        form.append('avatar', { uri: asset.uri, name: asset.fileName || 'avatar.jpg', type: asset.mimeType || 'image/jpeg' } as any); body = form;
      }
      await apiFetch('/api/profile', { method: 'PUT', body });
      await refresh(); Alert.alert('Tersimpan', 'Profil Anda telah diperbarui.');
    } catch (error) { Alert.alert('Gagal menyimpan', error instanceof Error ? error.message : 'Silakan coba lagi'); }
  };

  const addCategory = async () => {
    try { await apiFetch('/api/categories', { method: 'POST', body: JSON.stringify({ name: newCategory, type: categoryType }) }); setNewCategory(''); await refreshCategories(); }
    catch (error) { Alert.alert('Kategori gagal dibuat', error instanceof Error ? error.message : 'Silakan coba lagi'); }
  };
  const toggleTwoFactor = async () => {
    try { const response = await apiFetch<any>('/api/profile/two-factor', { method: 'POST', body: JSON.stringify({ action: profile?.twoFactorEnabled ? 'disable' : 'enable' }) }); Alert.alert('Kode terkirim', response.message || 'Masukkan kode di bawah untuk mengonfirmasi.'); }
    catch (error) { Alert.alert('Gagal', error instanceof Error ? error.message : 'Silakan coba lagi'); }
  };
  const confirmTwoFactor = async () => {
    try { await apiFetch('/api/profile/two-factor', { method: 'PUT', body: JSON.stringify({ action: profile?.twoFactorEnabled ? 'disable' : 'enable', code: otp }) }); setOtp(''); await refresh(); Alert.alert('Berhasil', 'Pengaturan 2FA diperbarui.'); }
    catch (error) { Alert.alert('Kode tidak valid', error instanceof Error ? error.message : 'Silakan coba lagi'); }
  };
  const revokeDevice = async (deviceSessionId: string) => {
    try { await apiFetch('/api/profile/devices', { method: 'DELETE', body: JSON.stringify({ deviceSessionId }) }); await refreshDevices(); }
    catch (error) { Alert.alert('Gagal mencabut perangkat', error instanceof Error ? error.message : 'Silakan coba lagi'); }
  };

  return <Screen refreshing={loading} onRefresh={() => void refresh()}><PageTitle title="Pengaturan" subtitle={user?.email}/><CachedNotice at={cachedAt}/>{loading && !profile ? <LoadingBlock/> : null}<Card><Text style={ui.value}>Profil</Text>{profile?.avatar ? <Image source={{ uri: `${process.env.EXPO_PUBLIC_API_URL || ''}${profile.avatar}` }} style={styles.avatar}/> : null}<TextInput value={name} onChangeText={setName} placeholder="Nama" style={styles.input}/><TextInput value={phone} onChangeText={setPhone} placeholder="Nomor telepon" keyboardType="phone-pad" style={styles.input}/><View style={{ gap: 8 }}><PrimaryButton title="Simpan profil" onPress={() => void saveProfile()}/><TouchableOpacity style={styles.outline} onPress={() => void saveProfile(true)}><Text style={styles.outlineText}>Ubah foto profil</Text></TouchableOpacity></View></Card><Card><Text style={ui.value}>Workspace</Text>{workspaces?.workspaces?.map((workspace: any) => <TouchableOpacity key={workspace.id} style={ui.listItem} onPress={() => void switchWorkspace(workspace.id)}><View style={ui.row}><Text>{workspace.name}</Text><Text style={{ color: workspace.isCurrent ? colors.brand : colors.muted }}>{workspace.isCurrent ? 'Aktif' : workspace.role}</Text></View></TouchableOpacity>)}</Card><Card><Text style={ui.value}>Kategori</Text><View style={styles.inline}><TextInput value={newCategory} onChangeText={setNewCategory} placeholder="Kategori baru" style={[styles.input, { flex: 1, marginBottom: 0 }]}/><TouchableOpacity style={styles.mini} onPress={() => setCategoryType(categoryType === 'EXPENSE' ? 'INCOME' : 'EXPENSE')}><Text>{categoryType === 'EXPENSE' ? 'Keluar' : 'Masuk'}</Text></TouchableOpacity></View><TouchableOpacity style={styles.outline} onPress={() => void addCategory()}><Text style={styles.outlineText}>Tambah kategori</Text></TouchableOpacity>{categories?.slice(0, 8).map((category: any) => <Text key={category.id} style={[ui.listItem, { color: colors.muted }]}>{category.name}</Text>)}</Card><Card><Text style={ui.value}>Keamanan 2FA</Text><Text style={styles.copy}>{profile?.twoFactorEnabled ? '2FA aktif. Anda dapat menonaktifkannya dengan kode email.' : 'Tambahkan kode email untuk login penting.'}</Text><TouchableOpacity style={styles.outline} onPress={() => void toggleTwoFactor()}><Text style={styles.outlineText}>{profile?.twoFactorEnabled ? 'Nonaktifkan 2FA' : 'Aktifkan 2FA'}</Text></TouchableOpacity><View style={styles.inline}><TextInput value={otp} onChangeText={(value) => setOtp(value.replace(/\D/g, '').slice(0, 6))} placeholder="Kode 6 digit" keyboardType="number-pad" style={[styles.input, { flex: 1, marginBottom: 0 }]}/><TouchableOpacity style={styles.mini} onPress={() => void confirmTwoFactor()}><Text>Konfirmasi</Text></TouchableOpacity></View></Card><Card><Text style={ui.value}>Perangkat</Text>{devices?.devices?.map((device: any) => <View key={device.id} style={ui.listItem}><View style={ui.row}><View><Text>{device.deviceLabel}</Text><Text style={ui.label}>{new Date(device.lastActiveAt).toLocaleDateString('id-ID')}</Text></View>{device.isCurrent ? <Text style={ui.label}>Perangkat ini</Text> : <TouchableOpacity onPress={() => void revokeDevice(device.id)}><Text style={{ color: colors.negative, fontWeight: '700' }}>Keluarkan</Text></TouchableOpacity>}</View></View>)}</Card><TouchableOpacity style={styles.signout} onPress={() => void signOut()}><Text style={{ color: '#fff', fontWeight: '800' }}>Keluar dari aplikasi</Text></TouchableOpacity></Screen>;
}
const styles = StyleSheet.create({ avatar: { width: 56, height: 56, borderRadius: 28, marginVertical: 12 }, input: { backgroundColor: '#fff', borderWidth: 1, borderColor: '#e2e8f0', borderRadius: 10, padding: 12, marginTop: 12, marginBottom: 10 }, outline: { borderWidth: 1, borderColor: colors.brand, borderRadius: 10, padding: 11, alignItems: 'center', marginTop: 10 }, outlineText: { color: colors.brand, fontWeight: '700' }, inline: { flexDirection: 'row', gap: 8, alignItems: 'center', marginTop: 10 }, mini: { backgroundColor: '#f0fdfa', borderRadius: 10, padding: 12 }, copy: { color: colors.muted, marginTop: 8, lineHeight: 20 }, signout: { backgroundColor: '#dc2626', padding: 14, borderRadius: 12, alignItems: 'center' } });
