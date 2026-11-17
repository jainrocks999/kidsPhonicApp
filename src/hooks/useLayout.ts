import { useWindowDimensions } from 'react-native';

// Screen ki chhoti side (width) ke hisaab se scale:
//   PHONE_MAX tak → 1 (phone par sab bilkul original size)
//   TABLET_MIN se upar → poora MAX_W / MAX_H
//   beech me dheere-dheere badhta hai, taaki split-screen me jhatka na lage
const PHONE_MAX = 480;
const TABLET_MIN = 768;
const MAX_W = 1.5; // width, size, font
const MAX_H = 1.4; // vertical spacing

export function useLayout() {
  const { width, height } = useWindowDimensions();

  const short = Math.min(width, height); // rotate karne par bhi sahi rahe
  const t = Math.min(Math.max((short - PHONE_MAX) / (TABLET_MIN - PHONE_MAX), 0), 1);

  const wScale = 1 + t * (MAX_W - 1);
  const hScale = 1 + t * (MAX_H - 1);

  return {
    width,
    height,
    columns: width >= 900 ? 3 : width >= 600 ? 2 : 1,
    contentWidth: Math.min(width, 1000),

    // poora scale factor — jab koi poora component ek saath bada karna ho (transform: scale)
    scale: wScale,

    // width, padding, margin, icon, image, borderRadius ke liye
    w: (n: number) => Math.round(n * wScale),

    // vertical cheezon ke liye: height, paddingVertical, marginTop
    h: (n: number) => Math.round(n * hScale),

    // font ke liye: boxes (w) ke barabar badhta hai, taaki tablet par text card ke hisaab se dikhe
    f: (n: number) => Math.round(n * wScale),
  };
}
