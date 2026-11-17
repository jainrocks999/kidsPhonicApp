import type * as Ads from 'react-native-google-mobile-ads';

/**
 * Web: no ads. The SDK imports native-only React Native internals, so it must never be
 * bundled for web — the real loader lives in adsModule.native.ts.
 */
export function loadAdsModule(): typeof Ads | null {
  return null;
}
