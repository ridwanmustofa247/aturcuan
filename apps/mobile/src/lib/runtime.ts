import Constants, { ExecutionEnvironment } from 'expo-constants';

/**
 * Expo Go only contains the native modules bundled with the store client.
 * Keep this runtime check centralized so production and development builds
 * continue to use every native feature without an environment flag.
 */
export const isExpoGo = Constants.executionEnvironment === ExecutionEnvironment.StoreClient;

