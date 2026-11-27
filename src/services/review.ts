import { Linking, Platform } from 'react-native';
import * as StoreReview from 'expo-store-review';
import { APP_STORE_ID, APP_STORE_URL, PLAY_STORE_PACKAGE, PLAY_STORE_URL } from '@/config';
import { useSettings } from '@/store/settings';

/** Native review sheet after a finished unit — at most once per unit, OS rate-limits further. */
export async function maybeRequestReview(unitId: string) {
  const s = useSettings.getState();
  if (s.reviewPrompted.includes(unitId) || s.reviewPrompted.length >= 3) return;
  if (!(await StoreReview.hasAction())) return;
  s.markReviewPrompted(unitId);
  await StoreReview.requestReview().catch(() => {});
}

/** Public store link for this platform — used in the Share message. */
export function storeLink() {
  if (Platform.OS === 'ios') return APP_STORE_URL || PLAY_STORE_URL;
  return PLAY_STORE_URL;
}

/** Settings → "Rate app": open the store listing on its review page (always works, unlike the sheet). */
export async function openStoreListing() {
  if (Platform.OS === 'ios') {
    if (!APP_STORE_ID) {
      await StoreReview.requestReview().catch(() => {});
      return;
    }
    await Linking.openURL(`itms-apps://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`).catch(() =>
      Linking.openURL(`https://apps.apple.com/app/id${APP_STORE_ID}?action=write-review`),
    );
    return;
  }
  await Linking.openURL(`market://details?id=${PLAY_STORE_PACKAGE}`).catch(() => Linking.openURL(PLAY_STORE_URL));
}
