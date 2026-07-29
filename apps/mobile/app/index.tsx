import { ActivityIndicator, View } from 'react-native';
import { Redirect } from 'expo-router';
import { useAuth } from '@/providers/AuthProvider';

export default function Index() {
  const { status, user } = useAuth();
  if (status === 'loading') return <View style={{ flex: 1, justifyContent: 'center' }}><ActivityIndicator /></View>;
  if (status !== 'authenticated') return <Redirect href="/(auth)/sign-in" />;
  return <Redirect href={user?.needsOnboarding ? '/(auth)/onboarding' : '/(app)/(tabs)'} />;
}
