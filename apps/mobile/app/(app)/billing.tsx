/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from 'react';
import { Alert, Platform, Text, TouchableOpacity, View } from 'react-native';
import { supportsStorePurchases, useStoreIAP } from '@/lib/iap';
import { Card, Empty, LoadingBlock, PageTitle, Screen, colors, ui } from '@/components/ui';
import { apiFetch } from '@/lib/api';
import { useApiData } from '@/hooks/use-api-data';
import { useAuth } from '@/providers/AuthProvider';

const SKUS = ['aturcuan.basic.monthly', 'aturcuan.basic.yearly', 'aturcuan.pro.monthly', 'aturcuan.pro.yearly', 'aturcuan.business.monthly', 'aturcuan.business.yearly'];

export default function BillingScreen() {
  const { refreshProfile } = useAuth();
  const { data, loading, error, refresh } = useApiData<any>('billing', '/api/billing');
  const [busy, setBusy] = useState(false);
  const iap = useStoreIAP({
    onPurchaseSuccess: async (purchase: any) => {
      try {
        setBusy(true);
        await apiFetch('/api/mobile/billing/verify', {
          method: 'POST',
          body: JSON.stringify(Platform.OS === 'ios'
            ? { source: 'APPLE_APP_STORE', transactionId: purchase.transactionId || purchase.id, environment: __DEV__ ? 'Sandbox' : undefined }
            : { source: 'GOOGLE_PLAY', purchaseToken: purchase.purchaseToken, packageName: 'com.aturcuan.mobile' }),
        });
        await (iap as any).finishTransaction({ purchase, isConsumable: false });
        await Promise.all([refresh(), refreshProfile()]);
        Alert.alert('Paket aktif', 'Pembelian Anda sudah diverifikasi oleh server AturCuan.');
      } catch (purchaseError) { Alert.alert('Verifikasi tertunda', purchaseError instanceof Error ? purchaseError.message : 'Kami akan mencoba menyinkronkan ulang pembelian Anda.'); }
      finally { setBusy(false); }
    },
    onPurchaseError: (purchaseError: any) => { if (purchaseError?.code !== 'E_USER_CANCELLED') Alert.alert('Pembelian gagal', purchaseError?.message || 'Silakan coba lagi'); },
  } as any) as any;
  // The store hook owns its connection lifecycle; products load once per screen mount.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (supportsStorePurchases) void iap.fetchProducts?.({ skus: SKUS, type: 'subs' }); }, []);
  const buy = async (sku: string) => { setBusy(true); try { await iap.requestPurchase({ request: { apple: { sku }, google: { skus: [sku] } }, type: 'subs' }); } catch (purchaseError) { Alert.alert('Pembelian gagal', purchaseError instanceof Error ? purchaseError.message : 'Silakan coba lagi'); setBusy(false); } };
  const restore = async () => { try { setBusy(true); const purchases = await iap.restorePurchases?.(); const items = (purchases || []).map((purchase: any) => Platform.OS === 'ios' ? { source: 'APPLE_APP_STORE', transactionId: purchase.transactionId || purchase.id, environment: __DEV__ ? 'Sandbox' : undefined } : { source: 'GOOGLE_PLAY', purchaseToken: purchase.purchaseToken, packageName: 'com.aturcuan.mobile' }); await apiFetch('/api/mobile/billing/restore', { method: 'POST', body: JSON.stringify({ purchases: items }) }); await Promise.all([refresh(), refreshProfile()]); Alert.alert('Pemulihan selesai', 'Status langganan Anda telah disinkronkan.'); } catch (restoreError) { Alert.alert('Pemulihan gagal', restoreError instanceof Error ? restoreError.message : 'Silakan coba lagi'); } finally { setBusy(false); } };
  const products = (iap.products || []) as any[];

  if (!supportsStorePurchases) {
    return (
      <Screen refreshing={loading} onRefresh={() => void refresh()}>
        <PageTitle title="Paket & Langganan" subtitle={`Paket aktif: ${data?.planLabel || 'Free'}`} />
        {loading && !data ? <LoadingBlock /> : null}
        {error && !data ? <Empty message={error} /> : null}
        <Card>
          <Text style={ui.value}>Langganan aktif</Text>
          <Text style={{ color: colors.brand, fontWeight: '800', fontSize: 22, marginTop: 8 }}>
            {data?.planLabel || 'Free'}
          </Text>
        </Card>
        <Card style={{ backgroundColor: colors.mintSoft, borderColor: colors.brandLine }}>
          <Text style={ui.value}>Mode Expo Go</Text>
          <Text style={{ color: colors.muted, lineHeight: 21, marginTop: 8 }}>
            Pembelian dan pemulihan langganan dinonaktifkan karena Expo Go tidak membawa modul App Store milik AturCuan. Fitur aplikasi lainnya tetap dapat diuji.
          </Text>
        </Card>
      </Screen>
    );
  }

  return <Screen refreshing={loading} onRefresh={() => void refresh()}><PageTitle title="Paket & Langganan" subtitle={`Paket aktif: ${data?.planLabel || 'Free'}`}/>{loading && !data ? <LoadingBlock/> : null}{error && !data ? <Empty message={error}/> : null}<Card><Text style={ui.value}>Langganan aktif</Text><Text style={{ color: colors.brand, fontWeight: '800', fontSize: 22, marginTop: 8 }}>{data?.planLabel || 'Free'}</Text><Text style={[ui.label, { marginTop: 6 }]}>Pembelian aplikasi dikelola aman oleh App Store atau Google Play.</Text></Card><Card><Text style={ui.value}>Pilih paket</Text>{products.length ? products.map((product) => <View key={product.id} style={ui.listItem}><View style={ui.row}><View><Text style={ui.value}>{product.title || product.id}</Text><Text style={ui.label}>{product.displayPrice || product.localizedPrice || ''}</Text></View><TouchableOpacity disabled={busy || data?.role !== 'OWNER'} onPress={() => void buy(product.id)}><Text style={{ color: colors.brand, fontWeight: '800' }}>{busy ? 'Memproses…' : 'Pilih'}</Text></TouchableOpacity></View></View>) : <Text style={[ui.label, { marginTop: 10 }]}>Produk akan tampil setelah SKU dikonfigurasi di App Store Connect atau Play Console.</Text>}</Card><TouchableOpacity disabled={busy} onPress={() => void restore()} style={{ alignItems: 'center', padding: 14 }}><Text style={{ color: colors.brand, fontWeight: '700' }}>Pulihkan pembelian</Text></TouchableOpacity></Screen>;
}
