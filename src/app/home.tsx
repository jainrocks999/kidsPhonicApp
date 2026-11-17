import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { router } from 'expo-router';
import { Image } from 'expo-image';
import { AppText } from '@/components/AppText';
import { IconButton } from '@/components/IconButton';
import { useIntroDone } from '@/components/IntroSplash';
import { ProgressBar } from '@/components/ProgressBar';
import { Pressy } from '@/components/Pressy';
import { Screen } from '@/components/Screen';
import { levelImage, promptAudio } from '@/assets';
import { LOCK_CONTENT } from '@/config';
import { levels } from '@/data/curriculum';
import { openGated, openLockedPaywall } from '@/features/parental';
import { play } from '@/services/audio';
import { isLevelComplete, levelProgress, useProgress } from '@/store/progress';
import { usePurchases } from '@/store/purchases';
import { useSettings } from '@/store/settings';
import { useT, type StringKey } from '@/i18n';
import { colors, levelColors, levelDark, radius, shadow, space } from '@/theme';
import { useLayout } from '@/hooks/useLayout';

export default function Home() {
  const t = useT();
  const lessons = useProgress((s) => s.lessons);
  const allLevels = usePurchases((s) => s.allLevels);
  const language = useSettings((s) => s.language);

  // A level opens only once the one before it is fully finished — level 1 is always open.
  const unlocked = (i: number) =>
    allLevels || !LOCK_CONTENT || i === 0 || isLevelComplete(levels[i - 1], lessons);

  // Home mounts underneath the launch intro: hold the prompt until the intro is gone.
  const introDone = useIntroDone((s) => s.done);
  useEffect(() => {
    if (introDone) play(promptAudio('pick_level', language));
  }, [language, introDone]);

  const all = levels.map((l) => levelProgress(l, lessons));
  const overall = Math.round((all.reduce((a, b) => a + b, 0) / Math.max(all.length, 1)) * 100);

  const { w, h, f } = useLayout();
  return (
    <Screen
      title={t('home_title')}
      back={false}
      right={<IconButton icon="settings" color={colors.primary} onPress={() => openGated('/settings')} accessibilityLabel={t('nav_settings')} />}>
      <ScrollView
        contentContainerStyle={{ padding: w(space.lg), gap: h(space.lg), paddingBottom: h(space.xl * 2) }}
        showsVerticalScrollIndicator={false}>
        <View
          style={[
            styles.summary,
            { gap: w(space.sm), paddingVertical: h(space.sm), paddingHorizontal: w(space.md) },
          ]}>
          <AppText variant="heading" style={{ fontSize: f(22) }}>⭐</AppText>
          <View style={{ flex: 1, gap: h(6) }}>
            <ProgressBar value={overall / 100} color={colors.yellow} height={h(12)} />
          </View>
          <AppText variant="heading" style={{ color: colors.primaryDark }}>{overall}%</AppText>
        </View>

        {levels.map((level, i) => {
          const progress = levelProgress(level, lessons);
          const open = unlocked(i);
          const accent = open ? levelColors[i] : colors.locked;
          const dark = open ? levelDark[i] : '#9EA3BF';
          const badge = !open
            ? t('home_badge_locked')
            : progress >= 1
            ? t('common_completed')
            : progress > 0
            ? t('home_badge_active')
            : t('home_badge_ready');
          const tilt = i % 2 === 0 ? '-3deg' : '3deg';

          return (
            <Pressy
              key={level.id}
              onPress={() => (open ? router.push(`/level/${level.id}`) : openLockedPaywall())}
              style={[
                styles.card,
                {
                  backgroundColor: accent,
                  borderBottomColor: dark,
                  gap: w(space.md),
                  padding: w(space.md),
                  borderRadius: w(radius.lg),
                },
              ]}>
              <View style={[styles.bubble, { top: w(-24), left: w(-20), width: w(90), height: w(90) }]} />
              <View style={[styles.bubble, { bottom: w(-30), right: w(70), width: w(70), height: w(70) }]} />

              <View style={[styles.info, { gap: h(8) }]}>
                <View style={[styles.topRow, { gap: w(8) }]}>
                  <View
                    style={[
                      styles.numCircle,
                      { borderColor: dark, width: w(34), height: w(34), borderRadius: w(17) },
                    ]}>
                    <AppText variant="heading" style={{ color: accent }}>{level.number}</AppText>
                  </View>
                  <AppText variant="caption" style={styles.age}>{level.ageRange}</AppText>
                </View>

                <AppText variant="heading" style={styles.title} numberOfLines={2}>
                  {t(`home_level_${level.number}_title` as StringKey)}
                </AppText>

                <View style={[styles.badge, { paddingHorizontal: w(12), paddingVertical: h(3) }]}>
                  <AppText variant="caption" style={{ color: dark }}>{open ? badge : `🔒 ${badge}`}</AppText>
                </View>

                <ProgressBar value={progress} color={colors.yellow} height={h(10)} />
              </View>

              <View
                style={[
                  styles.imageWrap,
                  {
                    transform: [{ rotate: tilt }],
                    borderColor: dark,
                    width: w(104),
                    height: w(104),
                    borderRadius: w(radius.md),
                  },
                ]}>
                {open ? (
                  <Image
                    source={levelImage(level.number)}
                    style={{ width: w(90), height: w(90) }}
                    contentFit="contain"
                  />
                ) : (
                  <AppText style={{ fontSize: f(52), lineHeight: f(64) }}>🔒</AppText>
                )}
              </View>
            </Pressy>
          );
        })}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Sizes / spacing / fonts are applied inline via useLayout so they scale on tablets.
  summary: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.9)',
    borderRadius: radius.pill,
    ...shadow,
  },

  card: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 8,   // 3D chunky edge
    overflow: 'hidden',
    ...shadow,
  },
  bubble: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)' },

  info: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center' },
  numCircle: {
    backgroundColor: '#fff',
    borderBottomWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  age: { color: '#fff', opacity: 0.95 },
  title: { color: '#fff' },
  badge: {
    alignSelf: 'flex-start',
    backgroundColor: '#fff',
    borderRadius: radius.pill,
  },

  imageWrap: {
    backgroundColor: '#fff',
    borderWidth: 3,
    borderBottomWidth: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
});