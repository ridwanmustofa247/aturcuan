import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { AppState, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as LocalAuthentication from 'expo-local-authentication';
import { StatusBar } from 'expo-status-bar';
import { PrimaryButton, colors, radii } from '@/components/ui';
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
      setLocked(false);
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
      if (
        next === 'active' &&
        status === 'authenticated' &&
        backgroundedAt.current
      ) {
        if (Date.now() - backgroundedAt.current >= BACKGROUND_LOCK_AFTER_MS) {
          setLocked(true);
        }
        backgroundedAt.current = null;
      }
    });
    return () => subscription.remove();
  }, [status]);

  if (!locked || status !== 'authenticated') return <>{children}</>;

  return (
    <View style={styles.root}>
      <StatusBar style="light" />
      <View pointerEvents="none" style={styles.orbit} />
      <View style={styles.brandRow}>
        <View style={styles.brandMark}>
          <View style={styles.brandMarkInner} />
        </View>
        <Text style={styles.brand}>AturCuan</Text>
      </View>

      <View style={styles.lockCard}>
        <View style={styles.lockIcon}>
          <Ionicons name="lock-closed" size={28} color={colors.brandDark} />
        </View>
        <Text style={styles.eyebrow}>DATA TERLINDUNGI</Text>
        <Text style={styles.title}>Workspace dikunci.</Text>
        <Text style={styles.copy}>
          Verifikasi Face ID, Touch ID, atau kode perangkat untuk melihat data
          keuangan Anda.
        </Text>
        <View style={styles.button}>
          <PrimaryButton
            icon="finger-print"
            title="Buka AturCuan"
            onPress={() => void unlock()}
          />
        </View>
        <View style={styles.securityRow}>
          <Ionicons name="shield-checkmark-outline" size={14} color={colors.muted} />
          <Text style={styles.securityText}>Dikunci otomatis setelah 30 detik</Text>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 22,
    backgroundColor: colors.brandDeep,
  },
  orbit: {
    position: 'absolute',
    width: 330,
    height: 330,
    borderRadius: 165,
    borderWidth: 52,
    borderColor: 'rgba(203,233,120,0.08)',
    right: -165,
    top: -154,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    marginBottom: 25,
  },
  brandMark: {
    width: 27,
    height: 27,
    borderRadius: 9,
    backgroundColor: colors.lime,
    alignItems: 'center',
    justifyContent: 'center',
    transform: [{ rotate: '9deg' }],
  },
  brandMarkInner: {
    width: 8,
    height: 8,
    borderRadius: 3,
    backgroundColor: colors.brandInk,
  },
  brand: {
    color: colors.white,
    fontSize: 19,
    fontWeight: '900',
    letterSpacing: -0.45,
  },
  lockCard: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    borderRadius: radii.large,
    backgroundColor: colors.card,
    paddingHorizontal: 24,
    paddingVertical: 28,
  },
  lockIcon: {
    width: 58,
    height: 58,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.mint,
    marginBottom: 18,
  },
  eyebrow: {
    color: colors.brand,
    fontSize: 10,
    fontWeight: '900',
    letterSpacing: 1.35,
  },
  title: {
    color: colors.ink,
    fontSize: 24,
    fontWeight: '900',
    letterSpacing: -0.8,
    marginTop: 5,
  },
  copy: {
    maxWidth: 285,
    color: colors.muted,
    textAlign: 'center',
    lineHeight: 20,
    fontSize: 13,
    marginTop: 9,
  },
  button: {
    alignSelf: 'stretch',
    marginTop: 22,
  },
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 16,
  },
  securityText: {
    color: colors.muted,
    fontSize: 10,
    fontWeight: '600',
  },
});
