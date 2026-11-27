import { AppState, Platform } from 'react-native';
import Constants, { ExecutionEnvironment } from 'expo-constants';
import type * as Iap from 'expo-iap';
import { logEvent, recordError } from './analytics';
import {
  isProductId,
  PRODUCT_ALL_LEVELS,
  PRODUCT_IDS,
  PRODUCT_NO_ADS,
  usePurchases,
  type ProductId,
} from '@/store/purchases';

type IapModule = typeof Iap;

const supported =
  Platform.OS !== 'web' && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient;

let iap: IapModule | null = null;
if (supported) {
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    iap = require('expo-iap') as IapModule;
  } catch {
    iap = null;
  }
}

export const iapAvailable = !!iap;

let started = false;
let connected = false;
let subscriptions: { remove: () => void }[] = [];

function grant(purchase: Iap.Purchase) {
  if (purchase.purchaseState !== 'purchased' || !isProductId(purchase.productId)) return false;
  usePurchases.getState().grant(purchase.productId);
  logEvent('purchase_granted', { product: purchase.productId });
  return true;
}

async function finish(purchase: Iap.Purchase) {
  try {
    await iap?.finishTransaction({ purchase, isConsumable: false });
  } catch (error) {
    recordError(error, 'iap finishTransaction');
  }
}

async function handlePurchase(purchase: Iap.Purchase) {
  if (!grant(purchase)) return;
  usePurchases.getState().setBuying(null);
  await finish(purchase);
}

function whenHydrated() {
  if (usePurchases.persist.hasHydrated()) return Promise.resolve();
  return new Promise<void>((resolve) => {
    const unsub = usePurchases.persist.onFinishHydration(() => {
      unsub();
      resolve();
    });
  });
}

const isUnacknowledged = (purchase: Iap.Purchase) =>
  'isAcknowledgedAndroid' in purchase && purchase.isAcknowledgedAndroid === false;

/**
 * `grantOwned: true` (Restore button) unlocks everything the store account owns.
 * `grantOwned: false` (app start / foreground) never restores old purchases: a fresh install
 * stays locked until the user taps Restore. It only completes purchases that were paid but
 * never acknowledged (app killed mid-purchase), so Google Play doesn't auto-refund them.
 */
export async function syncPurchases({ grantOwned }: { grantOwned: boolean }) {
  if (!iap || !connected) return false;
  try {
    const purchases = await iap.getAvailablePurchases();
    // Debug only: drop unlocks the store no longer has, so transactions deleted in Xcode's
    // StoreKit "Manage Transactions" re-lock the app. Release builds never revoke a saved unlock.
    if (__DEV__) {
      // Wait for the saved state to load first, or it would overwrite the reset afterwards.
      await whenHydrated();
      const state = usePurchases.getState();
      const kept = { noAds: state.noAds, allLevels: state.allLevels };
      state.reset();
      if (!grantOwned) {
        const owned = new Set(purchases.filter((p) => p.purchaseState === 'purchased').map((p) => p.productId));
        if (kept.allLevels && owned.has(PRODUCT_ALL_LEVELS)) state.grant(PRODUCT_ALL_LEVELS);
        if (kept.noAds && (owned.has(PRODUCT_NO_ADS) || owned.has(PRODUCT_ALL_LEVELS))) {
          state.grant(PRODUCT_NO_ADS);
        }
      }
    }
    let found = false;
    for (const purchase of purchases) {
      const unacknowledged = isUnacknowledged(purchase);
      if (!grantOwned && !unacknowledged) continue;
      if (!grant(purchase)) continue;
      found = true;
      if (unacknowledged) await finish(purchase);
    }
    return found;
  } catch (error) {
    recordError(error, 'iap sync');
    return false;
  }
}

export async function initIAP() {
  if (!iap || started) return;
  started = true;
  subscriptions = [
    iap.purchaseUpdatedListener((purchase) => {
      void handlePurchase(purchase);
    }),
    iap.purchaseErrorListener((error) => {
      usePurchases.getState().setBuying(null);
      if (iap?.isUserCancelledError(error)) return;
      recordError(error, 'iap purchase');
    }),
  ];
  // Debug: re-check whenever the app comes back to the foreground, so transactions deleted in
  // Xcode's StoreKit "Manage Transactions" re-lock the app without a reload.
  if (__DEV__) {
    subscriptions.push(
      AppState.addEventListener('change', (state) => {
        if (state === 'active') void syncPurchases({ grantOwned: false });
      }),
    );
  }
  try {
    connected = await iap.initConnection();
    if (!connected) return;
    const products = (await iap.fetchProducts({ skus: [...PRODUCT_IDS], type: 'in-app' })) ?? [];
    usePurchases.getState().setProducts(products.filter((product) => product.type === 'in-app') as Iap.Product[]);
    // No auto-restore: previously bought items unlock only via the Restore button.
    await syncPurchases({ grantOwned: false });
  } catch (error) {
    recordError(error, 'iap init');
  }
}

export async function buyProduct(productId: ProductId) {
  if (!iap || !connected) return;
  usePurchases.getState().setBuying(productId);
  try {
    await iap.requestPurchase({
      request: { apple: { sku: productId }, google: { skus: [productId] } },
      type: 'in-app',
    });
  } catch (error) {
    console.log(error)
    usePurchases.getState().setBuying(null);
    recordError(error, 'iap requestPurchase');
  }
}

export async function restoreAllPurchases() {
  if (!iap || !connected) return false;
  usePurchases.getState().setRestoring(true);
  try {
    await iap.restorePurchases();
    const found = await syncPurchases({ grantOwned: true });
    logEvent('purchases_restored', { found });
    return found;
  } catch (error) {
    recordError(error, 'iap restorePurchases');
    return false;
  } finally {
    usePurchases.getState().setRestoring(false);
  }
}

export async function closeIAP() {
  subscriptions.forEach((subscription) => subscription.remove());
  subscriptions = [];
  started = false;
  connected = false;
  if (iap) await iap.endConnection().catch(() => false);
}
