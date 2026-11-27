/**
 * Master switch for level / unit / lesson locks.
 *   true  → normal gating (unlock by finishing whatever comes before)
 *   false → everything unlocked
 */
export const LOCK_CONTENT = true;

/** Store listings — used by Settings → "Rate app" and "Share app". */
export const PLAY_STORE_PACKAGE = 'com.phonicsflashcards.kids';
/** Numeric Apple ID from App Store Connect → App Information (e.g. '1234567890'). Empty = not set yet. */
export const APP_STORE_ID = '6837600166';

export const PLAY_STORE_URL = `https://play.google.com/store/apps/details?id=${PLAY_STORE_PACKAGE}`;
export const APP_STORE_URL = APP_STORE_ID ? `https://apps.apple.com/app/id${APP_STORE_ID}` : '';
