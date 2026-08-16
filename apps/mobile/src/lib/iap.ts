import { isExpoGo } from '@/lib/runtime';

type IapModule = typeof import('react-native-iap');
type IapHook = IapModule['useIAP'];

const expoGoIap = {
  products: [],
  fetchProducts: async () => undefined,
  requestPurchase: async () => {
    throw new Error('Pembelian App Store tidak tersedia di Expo Go.');
  },
  restorePurchases: async () => [],
  finishTransaction: async () => undefined,
};

function useExpoGoIAP() {
  return expoGoIap;
}

// react-native-iap imports Nitro at module evaluation time. Requiring it only
// outside Expo Go keeps that unavailable native module out of the execution
// path while preserving the real hook in development and production builds.
const useStoreIAP = (isExpoGo
  ? useExpoGoIAP
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  : (require('react-native-iap') as IapModule).useIAP) as IapHook;

export const supportsStorePurchases = !isExpoGo;
export { useStoreIAP };

