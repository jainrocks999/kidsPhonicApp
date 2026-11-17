import type * as Ads from 'react-native-google-mobile-ads';

/** Native builds: load the AdMob SDK (it throws in Expo Go, where its native module is missing). */
export function loadAdsModule(): typeof Ads | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('react-native-google-mobile-ads') as typeof Ads;
  } catch {
    return null;
  }
}
