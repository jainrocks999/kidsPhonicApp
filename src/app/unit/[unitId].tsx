import { useEffect } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { Redirect, router, useLocalSearchParams } from 'expo-router';
import { Image } from 'expo-image';
import { AppText } from '@/components/AppText';
import { Pressy } from '@/components/Pressy';
import { RainbowText } from '@/components/RainbowText';
import { Screen } from '@/components/Screen';
import { WordPicture } from '@/components/WordPicture';
import { promptAudio, storyImage } from '@/assets';
import { LOCK_CONTENT } from '@/config';
import { getUnit, getUnitStory } from '@/data/curriculum';
import { GAME_META, GAMES_FOR_LEVEL } from '@/features/games/types';
import { openLockedPaywall } from '@/features/parental';
import { play } from '@/services/audio';
import { useProgress } from '@/store/progress';
import { usePurchases } from '@/store/purchases';
import { useSettings } from '@/store/settings';
import { useT, type StringKey } from '@/i18n';
import { useLayout } from '@/hooks/useLayout';
import { colors, fonts, levelInk, radius, shadow, space, unitColors, unitDark } from '@/theme';

const PAD = space.md;
const GAP = space.sm + 4;

export default function UnitScreen() {
  const t = useT();
  const { unitId } = useLocalSearchParams<{ unitId: string }>();
  const found = getUnit(unitId);
  const { lessons, stories, games } = useProgress();
  const allLevels = usePurchases((s) => s.allLevels);
  const language = useSettings((s) => s.language);
  const layout = useLayout();
  const { width, w, f } = layout;
  const styles = makeStyles(layout);

  useEffect(() => {
    play(promptAudio('pick_lesson', language));
  }, [language]);

  if (!found) return <Redirect href="/home" />;

  const { level, unit } = found;
  const colorIndex = (unit.number - 1) % unitColors.length;
  const ink = levelInk[level.number - 1];
  const story = getUnitStory(level, unit);
  const cover = story ? storyImage(story, story.scenes[0]?.scene ?? 1) : undefined;
  const doneCount = unit.lessons.filter((l) => lessons[l.id]).length;
  const nextLesson = unit.lessons.findIndex((l) => !lessons[l.id]);
  // A lesson opens once the one before it is done; story + games wait until every lesson is done.
  const unlockAll = allLevels || !LOCK_CONTENT;
  const lessonLocked = (i: number) => !unlockAll && nextLesson !== -1 && i > nextLesson;
  const extrasLocked = !unlockAll && doneCount < unit.lessons.length;
  const gameW = (width - w(PAD) * 2 - w(GAP)) / 2;
  // "Lesson %1$d: %2$s" → "Lesson 2" (keeps the translated word)
  const lessonName = (n: number) => t('lesson_sheet_lesson_label', n, '').replace(/[\s:]+$/, '');

  return (
    <Screen title={t('home_unit_label', unit.number, unit.title)}>
      <ScrollView contentContainerStyle={styles.page} showsVerticalScrollIndicator={false}>
        {/* ---------- lessons ---------- */}
        <SectionHeader emoji="🔤" title={lessonName(0).replace(/[\s\d]+$/, '')} count={`${doneCount}/${unit.lessons.length}`} />
        <View style={styles.stack}>
          {unit.lessons.map((lesson, i) => {
            const locked = lessonLocked(i);
            const color = locked ? colors.locked : unitColors[(colorIndex + i) % unitColors.length];
            const edge = locked ? '#9EA3BF' : unitDark[(colorIndex + i) % unitDark.length];
            const stars = lessons[lesson.id] ?? 0;
            const isNext = i === nextLesson;
            // "ame ake" → two lines so each chunk stays big
            const letters = lesson.displayLetter.replace(/ /g, '\n');
            const twoLines = letters.includes('\n');
            const longest = Math.max(...letters.split('\n').map((l) => l.length));
            const letterSize = f(twoLines ? 30 : 54) * (longest <= 2 ? 1 : longest === 3 ? 0.8 : 0.64);

            return (
              <Pressy
                key={lesson.id}
                onPress={() => (locked ? openLockedPaywall() : router.push(`/lesson/${lesson.id}`))}
                accessibilityLabel={t('lesson_sheet_lesson_label', i + 1, lesson.displayLetter)}
                style={[
                  styles.lesson,
                  { borderColor: isNext ? colors.yellow : '#fff', borderBottomColor: isNext ? '#E0A800' : edge },
                ]}>
                <View style={[styles.letterTile, { backgroundColor: color + '1F', borderColor: color }]}>
                  {locked ? (
                    <AppText style={styles.lockGlyph}>🔒</AppText>
                  ) : (
                    <RainbowText
                      text={letters}
                      size={letterSize}
                      palette={ink}
                      numberOfLines={twoLines ? 2 : 1}
                      style={styles.center}
                    />
                  )}
                </View>

                <View style={styles.lessonInfo}>
                  <AppText style={[styles.lessonTitle, { color: edge }]} numberOfLines={1}>
                    {lessonName(i + 1)}
                  </AppText>
                  <View style={styles.words}>
                    {lesson.words.slice(0, 3).map((word) => (
                      <WordPicture key={word.word} word={word} size={w(36)} />
                    ))}
                  </View>
                  <View style={styles.stars}>
                    {[0, 1, 2].map((s) => (
                      <AppText key={s} style={[styles.star, s >= stars && styles.starOff]}>⭐</AppText>
                    ))}
                  </View>
                </View>

                <View
                  style={[
                    styles.play,
                    { backgroundColor: stars ? colors.green : color, borderBottomColor: stars ? '#13A850' : edge },
                  ]}>
                  <AppText style={styles.playText}>{locked ? '🔒' : stars ? '✓' : '▶'}</AppText>
                </View>

                {isNext && (
                  <View style={styles.nextTag}>
                    <AppText style={styles.nextTagText}>{t('home_start_button')}</AppText>
                  </View>
                )}
              </Pressy>
            );
          })}
        </View>

        {/* ---------- story ---------- */}
        {story && (
          <>
            <SectionHeader emoji="📖" title={t('lesson_sheet_story_label')} />
            <Pressy
              onPress={() => (extrasLocked ? openLockedPaywall() : router.push(`/story/${story.id}`))}
              accessibilityLabel={story.title}
              style={[styles.story, { borderBottomColor: unitDark[unitColors.indexOf(colors.orange)] }]}>
              <View style={styles.cover}>
                {cover ? (
                  <Image source={cover} style={StyleSheet.absoluteFill} contentFit="cover" />
                ) : (
                  <AppText style={styles.coverEmoji}>📖</AppText>
                )}
                <View style={styles.coverPlay}>
                  <AppText style={styles.coverPlayText}>{extrasLocked ? '🔒' : '▶'}</AppText>
                </View>
                {extrasLocked && <View style={styles.lockVeil} pointerEvents="none" />}
                {!!stories[story.id] && (
                  <View style={[styles.doneBadge, { top: w(10), right: w(10) }]}>
                    <AppText style={styles.doneBadgeText}>✓</AppText>
                  </View>
                )}
              </View>
              <AppText style={styles.storyTitle} numberOfLines={2}>{story.title}</AppText>
            </Pressy>
          </>
        )}

        {/* ---------- mini games ---------- */}
        <SectionHeader emoji="🎮" title={t('lesson_map_games_label')} />
        <View style={styles.grid}>
          {GAMES_FOR_LEVEL(level.number).map((g, i) => {
            const meta = GAME_META[g];
            const color = unitColors[(colorIndex + i + 2) % unitColors.length];
            const edge = unitDark[(colorIndex + i + 2) % unitDark.length];
            const played = !!games[`${unit.id}:${g}`];
            const label = meta.title.includes('_') ? t(meta.title as StringKey) : meta.title;
            return (
              <Pressy
                key={g}
                onPress={() => (extrasLocked ? openLockedPaywall() : router.push(`/game/${unit.id}/${g}`))}
                accessibilityLabel={label}
                style={[styles.game, { width: gameW, borderBottomColor: extrasLocked ? '#9EA3BF' : edge }]}>
                <View style={[styles.gameArt, { backgroundColor: extrasLocked ? colors.locked : color }]}>
                  <View style={styles.gameShine} />
                  <AppText style={styles.gameEmoji}>{extrasLocked ? '🔒' : meta.emoji}</AppText>
                </View>
                <AppText style={[styles.gameLabel, { color: extrasLocked ? '#9EA3BF' : edge }]} numberOfLines={2}>{label}</AppText>
                {played && (
                  <View style={[styles.doneBadge, { top: w(-8), right: w(-8) }]}>
                    <AppText style={styles.doneBadgeText}>⭐</AppText>
                  </View>
                )}
              </Pressy>
            );
          })}
        </View>
      </ScrollView>
    </Screen>
  );
}

function SectionHeader({ emoji, title, count }: { emoji: string; title: string; count?: string }) {
  const styles = makeStyles(useLayout());
  return (
    <View style={styles.header}>
      <AppText style={styles.headerEmoji}>{emoji}</AppText>
      <AppText style={styles.headerTitle}>{title}</AppText>
      {!!count && (
        <View style={styles.headerCount}>
          <AppText style={styles.headerCountText}>{count}</AppText>
        </View>
      )}
    </View>
  );
}

/** Styles built from useLayout: w() = size/horizontal, h() = vertical spacing, f() = font. */
const makeStyles = ({ w, h, f }: ReturnType<typeof useLayout>) => StyleSheet.create({
  page: { paddingHorizontal: w(PAD), paddingBottom: h(space.xl * 2) },
  center: { textAlign: 'center' },

  /* section header */
  header: { flexDirection: 'row', alignItems: 'center', gap: w(10), marginTop: h(space.lg), marginBottom: h(GAP + 4) },
  headerEmoji: { fontSize: f(28), lineHeight: f(36) },
  headerTitle: {
    flex: 1,
    fontFamily: fonts.bold,
    fontSize: f(26),
    lineHeight: f(32),
    color: colors.text,
    textShadowColor: 'rgba(255,255,255,0.9)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 0,
  },
  headerCount: { backgroundColor: '#fff', borderRadius: radius.pill, paddingHorizontal: w(14), paddingVertical: h(4), ...shadow },
  headerCountText: { fontFamily: fonts.bold, fontSize: f(18), lineHeight: f(24), color: colors.text },

  /* lessons */
  stack: { gap: h(GAP + 4) },
  lesson: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: w(14),
    backgroundColor: '#fff',
    borderRadius: w(radius.lg),
    borderWidth: 3,
    borderBottomWidth: 8,
    padding: w(12),
    ...shadow,
  },
  letterTile: {
    width: w(100),
    height: w(100),
    borderRadius: w(24),
    borderWidth: 3,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: w(6),
  },
  lockGlyph: { fontSize: f(46), lineHeight: f(58) },
  lockVeil: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(158,163,191,0.45)' },
  lessonInfo: { flex: 1, gap: h(6) },
  lessonTitle: { fontFamily: fonts.bold, fontSize: f(22), lineHeight: f(28) },
  words: { flexDirection: 'row', gap: w(6) },
  stars: { flexDirection: 'row', gap: w(2) },
  star: { fontSize: f(18), lineHeight: f(22) },
  starOff: { opacity: 0.2 },
  play: {
    width: w(56),
    height: w(56),
    borderRadius: w(18),
    borderBottomWidth: 5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playText: { color: '#fff', fontFamily: fonts.bold, fontSize: f(24), lineHeight: f(30) },
  nextTag: {
    position: 'absolute',
    top: w(-14),
    right: w(18),
    backgroundColor: colors.yellow,
    borderRadius: radius.pill,
    borderWidth: 2,
    borderColor: '#fff',
    paddingHorizontal: w(12),
    paddingVertical: h(2),
  },
  nextTagText: { fontFamily: fonts.bold, fontSize: f(14), lineHeight: f(20), color: colors.text },

  /* story */
  story: {
    backgroundColor: '#fff',
    borderRadius: w(radius.lg),
    borderWidth: 3,
    borderColor: '#fff',
    borderBottomWidth: 8,
    padding: w(10),
    gap: h(10),
    ...shadow,
  },
  cover: {
    aspectRatio: 16 / 9,
    borderRadius: w(20),
    overflow: 'hidden',
    backgroundColor: colors.orange,
    alignItems: 'center',
    justifyContent: 'center',
  },
  coverEmoji: { fontSize: f(72), lineHeight: f(88) },
  coverPlay: {
    width: w(68),
    height: w(68),
    borderRadius: w(22),
    backgroundColor: 'rgba(255,255,255,0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  coverPlayText: { fontSize: f(30), lineHeight: f(36), color: colors.orange, fontFamily: fonts.bold, marginLeft: w(4) },
  storyTitle: { fontFamily: fonts.bold, fontSize: f(22), lineHeight: f(28), color: colors.text, textAlign: 'center', paddingBottom: h(4) },

  /* games */
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: w(GAP) },
  game: {
    backgroundColor: '#fff',
    borderRadius: w(radius.lg),
    borderWidth: 3,
    borderColor: '#fff',
    borderBottomWidth: 8,
    padding: w(8),
    gap: h(8),
    ...shadow,
  },
  gameArt: { height: w(104), borderRadius: w(20), alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  gameShine: {
    position: 'absolute',
    top: w(10),
    left: w(14),
    width: w(30),
    height: w(12),
    borderRadius: w(8),
    backgroundColor: 'rgba(255,255,255,0.4)',
    transform: [{ rotate: '-25deg' }],
  },
  gameEmoji: { fontSize: f(56), lineHeight: f(68) },
  gameLabel: { fontFamily: fonts.bold, fontSize: f(18), lineHeight: f(23), textAlign: 'center', minHeight: f(46), textAlignVertical: 'center' },

  doneBadge: {
    position: 'absolute',
    width: w(34),
    height: w(34),
    borderRadius: w(17),
    backgroundColor: colors.green,
    borderWidth: 3,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  doneBadgeText: { color: '#fff', fontFamily: fonts.bold, fontSize: f(15), lineHeight: f(20) },
});
