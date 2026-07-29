import * as SecureStore from 'expo-secure-store';

const REFRESH_TOKEN_KEY = 'aturcuan.mobile.refresh-token.v1';
const DEVICE_ID_KEY = 'aturcuan.mobile.device-id.v1';

let accessToken: string | null = null;

export function getAccessToken() {
  return accessToken;
}

export function setAccessToken(value: string | null) {
  accessToken = value;
}

export async function getRefreshToken() {
  return SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
}

export async function setRefreshToken(value: string | null) {
  if (value) await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, value);
  else await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
}

export async function getDeviceId() {
  const existing = await SecureStore.getItemAsync(DEVICE_ID_KEY);
  if (existing) return existing;
  const value = `${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`;
  await SecureStore.setItemAsync(DEVICE_ID_KEY, value);
  return value;
}

export async function clearCredentials() {
  accessToken = null;
  await Promise.all([SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY)]);
}
