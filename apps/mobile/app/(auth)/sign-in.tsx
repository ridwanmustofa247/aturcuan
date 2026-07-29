import { useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native';
import { Link, router } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { PrimaryButton, colors } from '@/components/ui';
import { useAuth } from '@/providers/AuthProvider';

WebBrowser.maybeCompleteAuthSession();

function GoogleSignInButton() {
  const clientId = Platform.select({
    android: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    ios: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    default: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  });

  if (!clientId) {
    return (
      <TouchableOpacity disabled style={[styles.social, styles.socialDisabled]}>
        <Text style={[styles.socialText, styles.socialTextDisabled]}>Google belum dikonfigurasi</Text>
      </TouchableOpacity>
    );
  }

  return <ConfiguredGoogleSignInButton />;
}

function ConfiguredGoogleSignInButton() {
  const { signInSocial } = useAuth();
  const [loading, setLoading] = useState(false);
  const [request, response, promptAsync] = Google.useAuthRequest({
    iosClientId: process.env.EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
    androidClientId: process.env.EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID,
    webClientId: process.env.EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID,
  });

  useEffect(() => {
    if (response?.type !== 'success') return;
    const identityToken = response.authentication?.idToken || response.params.id_token;
    if (!identityToken) {
      Alert.alert('Google', 'Google tidak mengembalikan token login. Periksa client ID OAuth.');
      return;
    }
    void (async () => {
      setLoading(true);
      try {
        const result = await signInSocial('GOOGLE', identityToken);
        if (result) {
          router.push({ pathname: '/(auth)/verify-2fa', params: { challenge: result.challenge } });
        } else {
          router.replace('/');
        }
      } catch (error) {
        Alert.alert('Google', error instanceof Error ? error.message : 'Login Google gagal');
      } finally {
        setLoading(false);
      }
    })();
  }, [response, signInSocial]);

  return (
    <TouchableOpacity disabled={!request || loading} onPress={() => void promptAsync()} style={styles.social}>
      <Text style={styles.socialText}>{loading ? 'Menghubungkan…' : 'Lanjutkan dengan Google'}</Text>
    </TouchableOpacity>
  );
}

export default function SignInScreen() {
  const { signIn, signInSocial } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const continueResult = async (result: Awaited<ReturnType<typeof signIn>>) => {
    if (result) {
      router.push({ pathname: '/(auth)/verify-2fa', params: { challenge: result.challenge } });
    } else {
      router.replace('/');
    }
  };

  const submit = async () => {
    setLoading(true);
    try { await continueResult(await signIn(email, password)); }
    catch (error) { Alert.alert('Masuk gagal', error instanceof Error ? error.message : 'Silakan coba lagi'); }
    finally { setLoading(false); }
  };

  const signInApple = async () => {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [AppleAuthentication.AppleAuthenticationScope.FULL_NAME, AppleAuthentication.AppleAuthenticationScope.EMAIL],
      });
      if (!credential.identityToken) throw new Error('Apple tidak mengembalikan token login');
      await continueResult(await signInSocial('APPLE', credential.identityToken, {
        email: credential.email || undefined,
        name: [credential.fullName?.givenName, credential.fullName?.familyName].filter(Boolean).join(' ') || undefined,
      }));
    } catch (error) {
      if ((error as { code?: string }).code !== 'ERR_REQUEST_CANCELED') Alert.alert('Apple', error instanceof Error ? error.message : 'Login Apple gagal');
    }
  };

  return (
    <View style={styles.root}>
      <Text style={styles.brand}>AturCuan</Text>
      <Text style={styles.title}>Masuk ke keuangan Anda</Text>
      <Text style={styles.subtitle}>Catat dan pantau usaha dari mana saja.</Text>
      <TextInput value={email} onChangeText={setEmail} autoCapitalize="none" keyboardType="email-address" placeholder="Email" style={styles.input} />
      <TextInput value={password} onChangeText={setPassword} secureTextEntry placeholder="Kata sandi" style={styles.input} />
      <PrimaryButton title={loading ? 'Memproses…' : 'Masuk'} disabled={loading || !email || !password} onPress={() => void submit()} />
      <GoogleSignInButton />
      {Platform.OS === 'ios' ? <AppleAuthentication.AppleAuthenticationButton buttonType={AppleAuthentication.AppleAuthenticationButtonType.CONTINUE} buttonStyle={AppleAuthentication.AppleAuthenticationButtonStyle.BLACK} cornerRadius={12} style={styles.apple} onPress={() => void signInApple()} /> : null}
      <View style={styles.links}><Link href="/(auth)/register" style={styles.link}>Buat akun</Link><Link href="/(auth)/forgot-password" style={styles.link}>Lupa kata sandi?</Link></View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, justifyContent: 'center', padding: 24, backgroundColor: '#f8fafc' },
  brand: { color: colors.brand, fontWeight: '900', fontSize: 30, marginBottom: 30 },
  title: { fontSize: 26, fontWeight: '800', color: colors.ink },
  subtitle: { color: colors.muted, marginTop: 8, marginBottom: 26 },
  input: { backgroundColor: '#fff', borderWidth: 1, borderColor: colors.line, padding: 14, borderRadius: 12, marginBottom: 12, fontSize: 16 },
  social: { borderWidth: 1, borderColor: colors.line, borderRadius: 12, alignItems: 'center', padding: 14, marginTop: 12, backgroundColor: '#fff' },
  socialText: { color: colors.ink, fontWeight: '700' },
  socialDisabled: { backgroundColor: '#f1f5f9' },
  socialTextDisabled: { color: colors.muted },
  apple: { height: 48, marginTop: 12 },
  links: { flexDirection: 'row', justifyContent: 'space-between', marginTop: 26 },
  link: { color: colors.brand, fontWeight: '700' },
});
