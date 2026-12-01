import { useEffect, useRef, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/AppText';
import { Pressy } from '@/components/Pressy';
import { RainbowText } from '@/components/RainbowText';
import { WordPicture } from '@/components/WordPicture';
import { lessonAudio, patternSound } from '@/assets';
import { getVoiceTiming } from '@/data/curriculum';
import { play, speak } from '@/services/audio';
import { useSpeaking } from '@/hooks/useSpeaking';
import { useVoiceTime } from '@/hooks/useVoiceTime';
import { useT } from '@/i18n';
import { colors, fonts, levelColors, levelInk, radius, shadow, space } from '@/theme';
import { Bouncy, KaraokeLine, SoundWaves, StepGuide, spanAt, wordAt } from '../fx';
import type { StepProps } from '../types';
import { useLayout } from '@/hooks/useLayout';

type Part = 'idle' | 'sound' | 'stretch' | 'sentence' | 'teacher';

export function SoundIntro({ lessonRef, onReady }: StepProps) {
  const layout = useLayout();
  const { w, f } = layout;
  const styles = makeStyles(layout);
  const t = useT();
  const { lesson, level, assetKey } = lessonRef;
  const accent = levelColors[level.number - 1];
  const speaking = useSpeaking();
  const narration = lessonAudio.soundIntro(lessonRef);
  const phoneme = patternSound(lesson.letter.replace(/^SHORT-/, ''));
  const [part, setPart] = useState<Part>('idle');
  const [word, setWord] = useState(-1);
  const runId = useRef(0);
  const stretchClip = lessonAudio.stretch(lessonRef);
  const sentenceClip = lessonAudio.sentence(lessonRef);
  const { ms, duration } = useVoiceTime((part === 'teacher' || (part === 'sentence' && sentenceClip != null)) && speaking);

  const sounds = [lesson.soundSpelling, lesson.stretchedWord].filter(Boolean);
  const sentence = lesson.sentence.split(' ').filter(Boolean);
  const first = lesson.letter.replace(/^SHORT-/, '').charAt(0).toLowerCase();
  const isKey = (w: string) => w.toLowerCase().startsWith(first);

  // teacher narration has no transcript — the letter "boings" on every measured burst instead
  const bursts = getVoiceTiming(assetKey)?.intro;
  const burst = part === 'teacher' && speaking ? spanAt(bursts, ms) : -1;

  /** Read-along: we say each piece ourselves, so we always know exactly what's being heard. */
  const readAlong = async () => {
    const my = ++runId.current;
    const alive = () => my === runId.current;
    setWord(-1);
    setPart('sound');
    await play(phoneme, lesson.soundSpelling);
    if (!alive()) return;
    setPart('stretch');
    // Recorded clips when generated (scripts/generate-tts-lines.py), device TTS otherwise.
    if (stretchClip != null) await play(stretchClip);
    else await speak(lesson.stretchedWord.replace(/-/g, '... '), { rate: 0.7 });
    if (!alive()) return;
    setPart('sentence');
    setWord(0);
    if (sentenceClip != null) await play(sentenceClip);
    else await speak(lesson.sentence, { rate: 0.8, onWord: (i) => setWord(wordAt(lesson.sentence, i)) });
    if (!alive()) return;
    setPart('idle');
    setWord(-1);
    onReady();
    // then the teacher's "Listen to Sound" narration follows on its own
    if (narration) await teacher();
  };

  const teacher = async () => {
    if (!narration) return readAlong();
    const my = ++runId.current;
    setWord(-1);
    setPart('teacher');
    await play(narration);
    if (my === runId.current) setPart('idle');
  };

  useEffect(() => {
    const id = setTimeout(readAlong, 350);
    return () => {
      clearTimeout(id);
      // leaving the step: cancel the running sequence so the narration can't start on the next screen
      // (runId is a plain counter, not a DOM ref: bumping its latest value is exactly what we want)
      // eslint-disable-next-line react-hooks/exhaustive-deps
      runId.current++;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.id]);

  const letterTalks = part === 'sound' || part === 'stretch' || burst >= 0;
  const chip = part === 'sound' ? 0 : part === 'stretch' ? 1 : -1;
  // A clip has no word events: move the highlight along by how far through the clip we are.
  const clipWord =
    sentenceClip != null && duration > 0 && ms >= 0
      ? wordAt(lesson.sentence, Math.floor((Math.min(ms, duration) / duration) * lesson.sentence.length))
      : word;
  const sentenceWord = part === 'sentence' ? clipWord : -1;

  return (
    // Scrolls when long words / sentences don't fit (small phones, split-screen) instead of being cut off.
    <ScrollView style={styles.scroll} contentContainerStyle={styles.root} showsVerticalScrollIndicator={false}>
      <StepGuide emoji="👂" text={t('step_guide_sound_intro')} />

      <Pressy onPress={readAlong} silent style={[styles.card, { borderBottomColor: accent }]} accessibilityLabel={t('sound_intro_listen')}>
        <View style={styles.letterBox}>
          <SoundWaves active={letterTalks} size={w(170)} color={accent} />
          <Bouncy active={part === 'sound' || part === 'stretch'} beatKey={burst} strength={0.4}>
            <RainbowText text={lesson.displayLetter} size={f(120)} palette={levelInk[level.number - 1]} />
          </Bouncy>
        </View>
        <KaraokeLine chunks={sounds} active={chip} accent={accent} size={f(32)} isKey={() => true} />
        {/* while the narration plays the button lights up (accent ring + bounce) so the child sees what's speaking */}
        <Bouncy active={part === 'teacher'} beatKey={burst} strength={0.25}>
          <Pressy
            onPress={teacher}
            style={[
              styles.listen,
              { backgroundColor: accent },
              part === 'teacher' && { borderColor: '#fff', ...styles.listenOn },
            ]}>
            <AppText style={styles.listenText}>{part === 'teacher' ? '🔊🎶' : '🔊'} {t('sound_intro_listen')}</AppText>
          </Pressy>
        </Bouncy>
      </Pressy>

      <View style={styles.example}>
        <Bouncy active={false} beatKey={sentenceWord >= 0 && isKey(sentence[sentenceWord] ?? '') ? sentenceWord : -1} strength={0.8}>
          <WordPicture word={lesson.words[0]} size={w(100)} />
        </Bouncy>
        <KaraokeLine chunks={sentence} active={sentenceWord} accent={accent} size={f(26)} isKey={isKey} />
      </View>
    </ScrollView>
  );
}

const makeStyles = ({ f, h, w }: ReturnType<typeof useLayout>) => StyleSheet.create({
  scroll: { flex: 1 },
  root: { flexGrow: 1, paddingHorizontal: w(space.md), paddingTop: h(space.sm), paddingBottom: h(space.md), gap: w(space.md), justifyContent: 'center' },
  card: {
    backgroundColor: colors.surface,
    borderRadius: w(radius.lg),
    borderWidth: 4,
    borderColor: '#fff',
    borderBottomWidth: 10,
    alignItems: 'center',
    paddingTop: h(space.md),
    paddingBottom: h(space.lg),
    paddingHorizontal: w(space.md),
    gap: w(space.md),
    overflow: 'hidden',
    ...shadow,
  },
  letterBox: { height: w(160), alignSelf: 'stretch', alignItems: 'center', justifyContent: 'center' },
  listen: { borderRadius: radius.pill, paddingHorizontal: w(18), paddingVertical: h(8), borderWidth: 3, borderColor: 'transparent' },
  listenOn: { ...shadow, transform: [{ scale: 1.08 }] },
  listenText: { color: '#fff', fontFamily: fonts.bold, fontSize: f(18), lineHeight: f(24) },
  example: {
    alignItems: 'center',
    gap: w(space.sm),
    backgroundColor: colors.surface,
    borderRadius: w(radius.lg),
    borderWidth: 4,
    borderColor: '#fff',
    borderBottomWidth: 8,
    borderBottomColor: colors.border,
    paddingVertical: h(space.md),
    paddingHorizontal: w(space.md),
    ...shadow,
  },
});
