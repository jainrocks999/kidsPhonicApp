import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { AppText } from '@/components/AppText';
import { NextStopBoard } from '@/components/NextStopBoard';
import { PhonicsTrain, type TrainCar } from '@/components/PhonicsTrain';
import { ProgressBar } from '@/components/ProgressBar';
import { Screen } from '@/components/Screen';
import { levelImage, promptAudio } from '@/assets';
import { LOCK_CONTENT } from '@/config';
import { getLevel } from '@/data/curriculum';
import type { Unit } from '@/data/types';
import { openLockedPaywall } from '@/features/parental';
import { play } from '@/services/audio';
import { isUnitComplete, levelProgress, useProgress } from '@/store/progress';
import { usePurchases } from '@/store/purchases';
import { useSettings } from '@/store/settings';
import { useT, type StringKey } from '@/i18n';
import { useLayout } from '@/hooks/useLayout';
import { colors, levelColors, levelDark, levelInk, radius, shadow, space, unitColors, unitDark } from '@/theme';

export default function LevelScreen() {
  const t = useT();
  const { levelId } = useLocalSearchParams<{ levelId: string }>();
  const level = getLevel(levelId);
  const lessons = useProgress((s) => s.lessons);
  const allLevels = usePurchases((s) => s.allLevels);
  const language = useSettings((s) => s.language);
  const { w, h } = useLayout();

  useEffect(() => {
    play(promptAudio('pick_unit', language));
  }, [language]);

  // on small screens the train sits below the fold: scroll down to it first, then let it chug in
  const scroll = useRef<ScrollViewInstance>(null);
  const viewH = useRef(0);
  const contentH = useRef(0);
  const checked = useRef(false);
  const [trainGo, setTrainGo] = useState(false);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const revealTrain = () => {
    if (checked.current || !viewH.current || !contentH.current) return;
    checked.current = true;
    if (contentH.current <= viewH.current + 1) {
      setTrainGo(true);
      return;
    }
    timers.current.push(
      setTimeout(() => scroll.current?.scrollToEnd({ animated: true }), 350),
      setTimeout(() => setTrainGo(true), 900), // after the scroll has settled
    );
  };

  if (!level) return <Redirect href="/home" />;

  const accent = levelColors[level.number - 1];
  const dark = levelDark[level.number - 1];
  const overall = levelProgress(level, lessons);

  // A unit opens only once the one before it is finished — the first unit is always open.
  const unitUnlocked = (i: number) =>
    allLevels || !LOCK_CONTENT || i === 0 || isUnitComplete(level.units[i - 1], lessons);
  // Within the open unit, a lesson opens once the previous one is done.
  const lessonUnlocked = (unit: Unit, i: number) =>
    allLevels || !LOCK_CONTENT || i === 0 || !!lessons[unit.lessons[i - 1].id];

  const cars: TrainCar[] = level.units.map((unit, i) => {
    const locked = !unitUnlocked(i);
    return {
      key: unit.id,
      number: unit.number,
      title: unit.title,
      color: unitColors[i % unitColors.length],
      edge: unitDark[i % unitDark.length],
      seats: unit.lessons.map((l) => !!lessons[l.id]),
      locked,
      onPress: () => (locked ? openLockedPaywall() : router.push(`/unit/${unit.id}`)),
      accessibilityLabel: t('home_unit_label', unit.number, unit.title),
    };
  });
  const current = level.units.findIndex((u) => !isUnitComplete(u, lessons));

  return (
    <Screen
      title={t('level_name', level.number, t(`home_level_${level.number}_title` as StringKey))}>
      <ScrollView
        ref={scroll}
        contentContainerStyle={[
          styles.list,
          { gap: h(space.lg + 4), paddingTop: h(space.sm), paddingBottom: h(space.lg) },
        ]}
        showsVerticalScrollIndicator={false}
        onLayout={(e) => {
          viewH.current = e.nativeEvent.layout.height;
          revealTrain();
        }}
        onContentSizeChange={(_w, h) => {
          contentH.current = h;
          revealTrain();
        }}>
        {/* ---------- level banner ---------- */}
        <View
          style={[
            styles.banner,
            {
              backgroundColor: accent,
              borderBottomColor: dark,
              gap: w(space.md),
              marginHorizontal: w(space.md),
              borderRadius: w(radius.lg),
              padding: w(space.md),
            },
          ]}>
          <View style={[styles.bubble, { top: w(-24), left: w(-20), width: w(90), height: w(90) }]} />
          <View style={[styles.bubble, { bottom: w(-30), right: w(70), width: w(70), height: w(70) }]} />

          <View style={[styles.bannerInfo, { gap: h(8) }]}>
            <View style={[styles.topRow, { gap: w(8) }]}>
              <View
                style={[
                  styles.numCircle,
                  { borderBottomColor: dark, width: w(34), height: w(34), borderRadius: w(17) },
                ]}>
                <AppText variant="heading" style={{ color: accent }}>{level.number}</AppText>
              </View>
              <AppText variant="caption" style={styles.age}>{level.ageRange}</AppText>
            </View>
            <AppText variant="heading" style={{ color: '#fff' }} numberOfLines={2}>
              {t(`home_level_${level.number}_title` as StringKey)}
            </AppText>
            <View style={[styles.progressRow, { gap: w(8) }]}>
              <View style={{ flex: 1 }}>
                <ProgressBar value={overall} color={colors.yellow} height={h(10)} />
              </View>
              <AppText variant="caption" style={{ color: '#fff' }}>{Math.round(overall * 100)}%</AppText>
            </View>
          </View>

          <View
            style={[
              styles.imageWrap,
              {
                borderColor: dark,
                transform: [{ rotate: '3deg' }],
                width: w(96),
                height: w(96),
                borderRadius: w(radius.md),
              },
            ]}>
            <Image source={levelImage(level.number)} style={{ width: w(82), height: w(82) }} contentFit="contain" />
          </View>
        </View>

        {/* ---------- next stop: what to play now ---------- */}
        <NextStopBoard
          unit={level.units[current]}
          colorIndex={current}
          done={lessons}
          startLabel={t('home_start_button')}
          replayLabel={t('level_complete_replay')}
          onStart={() => router.push(`/unit/${level.units[current === -1 ? 0 : current].id}`)}
          onLesson={(id) => router.push(`/lesson/${id}`)}
          lessonUnlocked={(i) => (current === -1 ? true : lessonUnlocked(level.units[current], i))}
          onLocked={openLockedPaywall}
          palette={levelInk[level.number - 1]}
        />

        {/* ---------- units as train cars ---------- */}
        <PhonicsTrain
          levelNumber={level.number}
          color={accent}
          edge={dark}
          cars={cars}
          current={current}
          allDone={current === -1}
          palette={levelInk[level.number - 1]}
          startLabel={t('home_start_button')}
          start={trainGo}
        />
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  // Sizes / spacing are applied inline via useLayout so they scale on tablets.
  list: { flexGrow: 1, justifyContent: 'space-between' },

  /* banner */
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    borderBottomWidth: 8,
    overflow: 'hidden',
    ...shadow,
  },
  bubble: { position: 'absolute', borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)' },
  bannerInfo: { flex: 1 },
  topRow: { flexDirection: 'row', alignItems: 'center' },
  numCircle: {
    backgroundColor: '#fff',
    borderBottomWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  age: { color: '#fff', opacity: 0.95 },
  progressRow: { flexDirection: 'row', alignItems: 'center' },
  imageWrap: {
    backgroundColor: '#fff',
    borderWidth: 3,
    borderBottomWidth: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
});