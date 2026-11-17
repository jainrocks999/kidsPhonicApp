import { StyleSheet, View } from 'react-native';
import { AppText } from './AppText';
import { Pressy } from './Pressy';
import { WavyRainbow } from './RainbowText';
import { colors, fonts, radius, shadow, space, unitColors, unitDark } from '@/theme';
import type { Unit } from '@/data/types';
import { useLayout } from '@/hooks/useLayout';

/**
 * Station sign above the train: the next unit's letters, big and bouncy,
 * its lessons as tappable tiles, and one big Start button.
 * With no `unit` (level finished) it shows a trophy and a replay button.
 */
export function NextStopBoard({
  unit,
  colorIndex,
  done,
  startLabel,
  replayLabel,
  onStart,
  onLesson,
  lessonUnlocked,
  onLocked,
  palette,
}: {
  unit?: Unit;
  /** Letter colours (the level's ink). */
  palette?: readonly string[];
  colorIndex: number;
  /** lessonId → finished */
  done: Record<string, unknown>;
  startLabel: string;
  replayLabel: string;
  onStart: () => void;
  onLesson: (lessonId: string) => void;
  /** Whether the lesson at this index is open yet (defaults to always open). */
  lessonUnlocked?: (index: number) => boolean;
  /** Tapped a locked lesson tile — handled by the grown-up gate. */
  onLocked?: () => void;
}) {
  const { w, h, f } = useLayout();
  const color = unit ? unitColors[colorIndex % unitColors.length] : colors.yellow;
  const edge = unit ? unitDark[colorIndex % unitDark.length] : '#E0A800';
  const title = unit?.title ?? '';
  const size = title.length <= 9 ? 58 : title.length <= 14 ? 46 : 36;

  return (
    <View style={{ marginHorizontal: w(space.md), paddingBottom: h(18) }}>
      {/* posts */}
      <View style={[styles.post, { left: '14%', top: h(40), width: w(14), borderRadius: w(7) }]} />
      <View style={[styles.post, { right: '14%', top: h(40), width: w(14), borderRadius: w(7) }]} />

      <View
        style={[
          styles.board,
          {
            borderColor: color,
            borderBottomColor: edge,
            gap: h(space.sm + 4),
            borderRadius: w(radius.lg),
            paddingTop: h(space.lg + 4),
            paddingBottom: h(space.md),
            paddingHorizontal: w(space.md),
          },
        ]}>
        <View style={[styles.dot, { backgroundColor: color, top: w(10), left: w(10), width: w(10), height: w(10), borderRadius: w(5) }]} />
        <View style={[styles.dot, { backgroundColor: color, top: w(10), right: w(10), width: w(10), height: w(10), borderRadius: w(5) }]} />

        <View
          style={[
            styles.tag,
            {
              backgroundColor: color,
              borderBottomColor: edge,
              top: h(-20),
              paddingHorizontal: w(16),
              paddingVertical: h(4),
            },
          ]}>
          <AppText style={[styles.tagText, { fontSize: f(18), lineHeight: f(24) }]}>🚉 {unit ? unit.number : '🏁'}</AppText>
        </View>

        {unit ? (
          <>
            <WavyRainbow text={title} size={f(size)} palette={palette} />

            <View style={[styles.tiles, { gap: w(space.sm + 2), paddingTop: h(4) }]}>
              {unit.lessons.map((lesson, i) => {
                const c = unitColors[(colorIndex + i + 1) % unitColors.length];
                const e = unitDark[(colorIndex + i + 1) % unitDark.length];
                // "ame ake" → two lines so each chunk stays big
                const text = lesson.displayLetter.replace(/ /g, '\n');
                const twoLines = text.includes('\n');
                const longest = Math.max(...text.split('\n').map((l) => l.length));
                const fontSize = f(twoLines ? 28 : 50) * (longest <= 2 ? 1 : longest === 3 ? 0.82 : 0.68);
                const locked = lessonUnlocked ? !lessonUnlocked(i) : false;
                return (
                  <Pressy
                    key={lesson.id}
                    onPress={() => (locked ? onLocked?.() : onLesson(lesson.id))}
                    accessibilityLabel={lesson.displayLetter}
                    style={[
                      styles.tile,
                      {
                        backgroundColor: locked ? colors.locked : c,
                        borderBottomColor: locked ? '#9EA3BF' : e,
                        height: w(104),
                        paddingHorizontal: w(6),
                        borderRadius: w(22),
                      },
                    ]}>
                    <View
                      style={[
                        styles.tileShine,
                        { top: w(8), left: w(10), width: w(22), height: w(10), borderRadius: w(6) },
                      ]}
                    />
                    {locked ? (
                      <AppText style={{ fontSize: f(40), lineHeight: f(50) }}>🔒</AppText>
                    ) : (
                      <AppText
                        numberOfLines={twoLines ? 2 : 1}
                        adjustsFontSizeToFit
                        minimumFontScale={0.5}
                        style={[styles.tileText, { fontSize, lineHeight: fontSize * 1.15 }]}>
                        {text}
                      </AppText>
                    )}
                    {!!done[lesson.id] && (
                      <View
                        style={[
                          styles.check,
                          { top: w(-10), right: w(-10), width: w(30), height: w(30), borderRadius: w(15) },
                        ]}>
                        <AppText style={[styles.checkText, { fontSize: f(14), lineHeight: f(18) }]}>✓</AppText>
                      </View>
                    )}
                  </Pressy>
                );
              })}
            </View>
          </>
        ) : (
          <AppText style={{ fontSize: f(72), lineHeight: f(88) }}>🏆</AppText>
        )}

        <Pressy
          onPress={onStart}
          accessibilityRole="button"
          style={[styles.start, { paddingVertical: h(12), backgroundColor: unit ? colors.green : colors.primary, borderBottomColor: unit ? '#13A850' : colors.primaryDark }]}>
          <AppText style={[styles.startText, { fontSize: f(22), lineHeight: f(28) }]}>{unit ? `▶  ${startLabel}` : `🔁  ${replayLabel}`}</AppText>
        </Pressy>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  // Sizes / spacing / fonts are applied inline via useLayout so they scale on tablets.
  post: { position: 'absolute', bottom: 0, backgroundColor: '#A0724E' },
  board: {
    alignItems: 'center',
    backgroundColor: '#FFFDF5',
    borderWidth: 5,
    borderBottomWidth: 10,
    ...shadow,
  },
  dot: { position: 'absolute' },
  tag: {
    position: 'absolute',
    borderRadius: 999,
    borderWidth: 3,
    borderColor: '#fff',
    borderBottomWidth: 5,
  },
  tagText: { color: '#fff', fontFamily: fonts.bold },
  tiles: { flexDirection: 'row', alignSelf: 'stretch' },
  tile: {
    flex: 1,
    borderWidth: 4,
    borderColor: '#fff',
    borderBottomWidth: 9,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
  tileShine: { position: 'absolute', backgroundColor: 'rgba(255,255,255,0.35)', transform: [{ rotate: '-25deg' }] },
  tileText: {
    color: '#fff',
    fontFamily: fonts.bold,
    textAlign: 'center',
    textShadowColor: 'rgba(0,0,0,0.22)',
    textShadowOffset: { width: 0, height: 3 },
    textShadowRadius: 0,
  },
  check: {
    position: 'absolute',
    backgroundColor: colors.green,
    borderWidth: 3,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkText: { color: '#fff', fontFamily: fonts.bold },
  start: {
    alignSelf: 'stretch',
    alignItems: 'center',
    borderRadius: 999,
    borderBottomWidth: 6,
  },
  startText: { color: '#fff', fontFamily: fonts.bold },
});
