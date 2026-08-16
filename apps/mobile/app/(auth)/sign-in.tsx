import { useEffect, useState } from 'react';
import { Alert, Platform, StyleSheet, Text, View } from 'react-native';
import { Link, router } from 'expo-router';
import * as AppleAuthentication from 'expo-apple-authentication';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import {
  AuthDivider,
  AuthField,
  AuthNotice,
  AuthShell,
  SocialButton,
} from '@/components/auth-ui';
import { PrimaryButton, colors } from '@/components/ui';
import { isExpoGo } from '@/lib/runtime';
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
      <SocialButton
        disabled
        icon="logo-google"
        label="Google belum dikonfigurasi"
      />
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
    const identityToken =
      response.authentication?.idToken || response.params.id_token;
    if (!identityToken) {
      Alert.alert(
        'Google',
        'Google tidak mengembalikan token login. Periksa client ID OAuth.'
      );
      return;
    }

    void (async () => {
      setLoading(true);
      try {
        const result = await signInSocial('GOOGLE', identityToken);
        if (result) {
          router.push({
            pathname: '/(auth)/verify-2fa',
            params: { challenge: result.challenge },
          });
        } else {
          router.replace('/');
        }
      } catch (error) {
        Alert.alert(
          'Google',
          error instanceof Error ? error.message : 'Login Google gagal'
        );
      } finally {
        setLoading(false);
      }
    })();
  }, [response, signInSocial]);

  return (
    <SocialButton
      icon="logo-google"
      label="Lanjutkan dengan Google"
      loading={loading}
      disabled={!request || loading}
      onPress={() => void promptAsync()}
    />
  );
}

export default function SignInScreen() {
  const { signIn, signInSocial } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const continueResult = async (result: Awaited<ReturnType<typeof signIn>>) => {
    if (result) {
      router.push({
        pathname: '/(auth)/verify-2fa',
        params: { challenge: result.challenge },
      });
    } else {
      router.replace('/');
    }
  };

  const submit = async () => {
    setLoading(true);
    try {
      await continueResult(await signIn(email.trim(), password));
    } catch (error) {
      Alert.alert(
        'Masuk gagal',
        error instanceof Error ? error.message : 'Silakan coba lagi'
      );
    } finally {
      setLoading(false);
    }
  };

  const signInApple = async () => {
    try {
      const credential = await AppleAuthentication.signInAsync({
        requestedScopes: [
          AppleAuthentication.AppleAuthenticationScope.FULL_NAME,
          AppleAuthentication.AppleAuthenticationScope.EMAIL,
        ],
      });
      if (!credential.identityToken) {
        throw new Error('Apple tidak mengembalikan token login');
      }
      await continueResult(
        await signInSocial('APPLE', credential.identityToken, {
          email: credential.email || undefined,
          name:
            [credential.fullName?.givenName, credential.fullName?.familyName]
              .filter(Boolean)
              .join(' ') || undefined,
        })
      );
    } catch (error) {
      if ((error as { code?: string }).code !== 'ERR_REQUEST_CANCELED') {
        Alert.alert(
          'Apple',
          error instanceof Error ? error.message : 'Login Apple gagal'
        );
      }
    }
  };

  return (
    <AuthShell
      eyebrow="Selamat datang kembali"
      title="Uang lebih tenang, usaha lebih fokus."
      subtitle="Masuk untuk melihat arus kas dan melanjutkan pencatatan hari ini."
      icon="wallet-outline"
      footer={
        <View style={styles.accountLink}>
          <Text style={styles.footerText}>Belum punya akun?</Text>
          <Link href="/(auth)/register" style={styles.footerLink}>
            Buat akun gratis
          </Link>
        </View>
      }
    >
      <AuthField
        label="Email"
        icon="mail-outline"
        value={email}
        onChangeText={setEmail}
        autoCapitalize="none"
        autoCorrect={false}
        keyboardType="email-address"
        textContentType="emailAddress"
        placeholder="nama@email.com"
      />
      <AuthField
        label="Kata sandi"
        icon="lock-closed-outline"
        value={password}
        onChangeText={setPassword}
        secure
        textContentType="password"
        placeholder="Masukkan kata sandi"
        onSubmitEditing={() => {
          if (email && password && !loading) void submit();
        }}
      />
      <Link href="/(auth)/forgot-password" style={styles.forgotLink}>
        Lupa kata sandi?
      </Link>
      <PrimaryButton
        icon="arrow-forward"
        title={loading ? 'Memproses…' : 'Masuk ke workspace'}
        disabled={loading || !email || !password}
        onPress={() => void submit()}
      />

      <AuthDivider />
      <GoogleSignInButton />

      {Platform.OS === 'ios' ? (
        isExpoGo ? (
          <AuthNotice
            icon="logo-apple"
            title="Apple Sign In di build iOS"
            message="Expo Go memakai identitas bundle yang berbeda. Login Apple aktif saat aplikasi di-build."
          />
        ) : (
          <AppleAuthentication.AppleAuthenticationButton
            buttonType={
              AppleAuthentication.AppleAuthenticationButtonType.CONTINUE
            }
            buttonStyle={
              AppleAuthentication.AppleAuthenticationButtonStyle.BLACK
            }
            cornerRadius={12}
            style={styles.apple}
            onPress={() => void signInApple()}
          />
        )
      ) : null}
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  forgotLink: {
    alignSelf: 'flex-end',
    color: colors.brand,
    fontSize: 11,
    fontWeight: '800',
    marginTop: -3,
  },
  apple: {
    height: 52,
  },
  accountLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  footerText: {
    color: colors.muted,
    fontSize: 12,
    fontWeight: '600',
  },
  footerLink: {
    color: colors.brand,
    fontSize: 12,
    fontWeight: '900',
  },
});
