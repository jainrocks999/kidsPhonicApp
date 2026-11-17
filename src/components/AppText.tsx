import { Text, type TextProps, StyleSheet } from 'react-native';
import { colors, fonts } from '@/theme';
import { useLayout } from '@/hooks/useLayout';

type Variant = 'title' | 'heading' | 'body' | 'caption' | 'huge';

/** Base font sizes per variant — scaled for the screen width via useLayout's f(). */
const SIZES: Record<Variant, { fontSize: number; lineHeight?: number }> = {
  huge: { fontSize: 96, lineHeight: 112 },
  title: { fontSize: 28 },
  heading: { fontSize: 20 },
  body: { fontSize: 16 },
  caption: { fontSize: 13 },
};

export function AppText({ variant = 'body', style, ...rest }: TextProps & { variant?: Variant }) {
  const { f } = useLayout();
  const size = SIZES[variant];
  const scaled = {
    fontSize: f(size.fontSize),
    ...(size.lineHeight != null && { lineHeight: f(size.lineHeight) }),
  };
  return <Text {...rest} style={[styles.base, styles[variant], scaled, style]} />;
}

const styles = StyleSheet.create({
  base: { color: colors.text, fontFamily: fonts.regular },
  huge: { fontFamily: fonts.bold },
  title: { fontFamily: fonts.bold },
  heading: { fontFamily: fonts.bold },
  body: { fontFamily: fonts.sansMedium },
  caption: { color: colors.textMuted, fontFamily: fonts.sansMedium },
});
