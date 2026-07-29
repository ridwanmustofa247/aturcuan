import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { AppState, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as LocalAuthentication from 'expo-local-authentication';
import { useAuth } from '@/providers/AuthProvider';

const BACKGROUND_LOCK_AFTER_MS = 30_000;

export function AppLockGate({ children }: { children: ReactNode }) {
  const { status, signOut } = useAuth();
  const backgroundedAt = useRef<number | null>(null);
  const [locked, setLocked] = useState(false);

  const unlock = useCallback(async () => {
    const hardware = await LocalAuthentication.hasHardwareAsync();
    const enrolled = await LocalAuthentication.isEnrolledAsync();
    if (!hardware || !enrolled) {
      // Android device credential is offered by the native prompt where available;
      // without any enrolled credential, a fresh app session is safer than bypassing lock.
      await signOut();
      return;
    }
    const result = await LocalAuthentication.authenticateAsync({
      promptMessage: 'Buka AturCuan',
      cancelLabel: 'Batal',
      disableDeviceFallback: false,
    });
    if (result.success) setLocked(false);
  }, [signOut]);

  useEffect(() => {
    const subscription = AppState.addEventListener('change', (next) => {
      if (next === 'background' || next === 'inactive') {
        backgroundedAt.current = Date.now();
        return;
      }
      if (next === 'active' && status === 'authenticated' && backgroundedAt.current) {
        if (Date.now() - backgroundedAt.current >= BACKGROUND_LOCK_AFTER_MS) setLocked(true);
        backgroundedAt.current = null;
      }
    });
    return () => subscription.remove();
  }, [status]);

  // A revoked session or a device without a usable biometric/passcode must
  // return to the sign-in flow instead of leaving a stale lock screen visible.
  useEffect(() => {
    if (status !== 'authenticated') setLocked(false);
  }, [status]);

  if (!locked) return <>{children}</>;
  return (
    <View style={styles.root}>
      <Text style={styles.logo}>AturCuan</Text>
      <Text style={styles.title}>Aplikasi terkunci</Text>
      <Text style={styles.copy}>Verifikasi identitas Anda untuk melihat data keuangan.</Text>
      <TouchableOpacity style={styles.button} onPress={() => void unlock()}>
        <Text style={styles.buttonText}>Buka aplikasi</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, alignItems: 'center', justifyContent: 'center', padding: 28, backgroundColor: '#f0fdfa' },
  logo: { color: '#0f766e', fontSize: 28, fontWeight: '800', marginBottom: 32 },
  title: { color: '#0f172a', fontSize: 22, fontWeight: '700' },
  copy: { color: '#475569', textAlign: 'center', lineHeight: 22, marginTop: 10, marginBottom: 24 },
  button: { backgroundColor: '#0f766e', borderRadius: 12, paddingVertical: 14, paddingHorizontal: 28 },
  buttonText: { color: '#fff', fontWeight: '700' },
});
