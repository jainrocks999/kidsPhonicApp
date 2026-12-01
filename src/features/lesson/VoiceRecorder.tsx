import { useEffect, useRef, useState } from 'react';
import { Alert, StyleSheet } from 'react-native';
import Animated, { useAnimatedStyle, withSpring } from 'react-native-reanimated';
import {
  ExpoSpeechRecognitionModule,
  useSpeechRecognitionEvent,
  type ExpoSpeechRecognitionErrorCode,
} from 'expo-speech-recognition';
import { AppText } from '@/components/AppText';
import { Celebration } from '@/components/Celebration';
import { Pressy } from '@/components/Pressy';
import { initAudio, play, praise, stopVoice, tryAgain } from '@/services/audio';
import { recordError } from '@/services/analytics';
import { useT } from '@/i18n';
import { colors, shadow } from '@/theme';
import { useLayout } from '@/hooks/useLayout';

const LISTEN_MS = 3000;

const NOT_HEARD: ExpoSpeechRecognitionErrorCode[] = ['no-speech', 'speech-timeout'];

const norm = (s: string) => s.toLowerCase().replace(/[^a-z\s]/g, '').trim();

function matches(heard: string, word: string) {
  const target = norm(word);
  return norm(heard)
    .split(/\s+/)
    .some((w) => w === target || w === `${target}s` || `${w}s` === target);
}

export function VoiceRecorder({ word, onSuccess }: { word: string; onSuccess?: () => void }) {
  const layout = useLayout();
  const { f } = layout;
  const styles = makeStyles(layout);
  const t = useT();
  const [listening, setListening] = useState(false);
  const [result, setResult] = useState<'ok' | 'fail' | null>(null);

  const heard = useRef<string[]>([]);
  const audioUri = useRef<string | null>(null);
  const error = useRef<ExpoSpeechRecognitionErrorCode | null>(null);
  const stopTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mounted = useRef(true);

  const clearTimer = () => {
    if (stopTimer.current != null) clearTimeout(stopTimer.current);
    stopTimer.current = null;
  };

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      clearTimer();
      ExpoSpeechRecognitionModule.abort();
    };
  }, []);

  useSpeechRecognitionEvent('start', () => {
    setListening(true);
    clearTimer();
    stopTimer.current = setTimeout(() => ExpoSpeechRecognitionModule.stop(), LISTEN_MS);
  });

  useSpeechRecognitionEvent('result', (e) => {
    if (e.isFinal) heard.current = e.results.map((r) => { console.log(r.transcript); return r.transcript });
  });

  useSpeechRecognitionEvent('audioend', (e) => {
    audioUri.current = e.uri ?? null;
  });

  useSpeechRecognitionEvent('error', (e) => {
    error.current = e.error;
    if (e.error !== 'aborted' && !NOT_HEARD.includes(e.error)) {
      recordError(new Error(`${e.error}: ${e.message}`), 'speech recognition');
    }
  });

  useSpeechRecognitionEvent('end', async () => {
    clearTimer();
    setListening(false);
    const err = error.current;
    if (!mounted.current || err === 'aborted') return;

    if (err && !NOT_HEARD.includes(err)) {
      Alert.alert(t('common_error'), t('vocabulary_mic_unavailable'));
      return;
    }

    await initAudio().catch(() => { });
    if (audioUri.current) await play({ uri: audioUri.current });
    if (!mounted.current) return;

    const ok = heard.current.some((h) => matches(h, word));
    setResult(ok ? 'ok' : 'fail');
    if (ok) praise();
    else tryAgain();
  });

  const start = async () => {
    if (listening) return;
    try {
      const perm = await ExpoSpeechRecognitionModule.requestPermissionsAsync();
      if (!perm.granted) {
        Alert.alert(t('common_denied'), t('vocabulary_mic_cd'));
        return;
      }
      if (!ExpoSpeechRecognitionModule.isRecognitionAvailable()) {
        Alert.alert(t('common_error'), t('vocabulary_mic_unavailable'));
        return;
      }

      stopVoice();
      heard.current = [];
      audioUri.current = null;
      error.current = null;
      ExpoSpeechRecognitionModule.start({
        lang: 'en-US',
        interimResults: false,
        maxAlternatives: 5,
        contextualStrings: [word],
        iosTaskHint: 'confirmation',
        androidIntentOptions: { EXTRA_LANGUAGE_MODEL: 'web_search' },
        iosCategory: { category: 'playAndRecord', categoryOptions: ['defaultToSpeaker'], mode: 'default' },
        recordingOptions: { persist: ExpoSpeechRecognitionModule.supportsRecording() },
      });
    } catch (e) {
      recordError(e, 'voice record start');
    }
  };

  const pulse = useAnimatedStyle(() => ({
    transform: [{ scale: withSpring(listening ? 1.15 : 1) }],
  }));

  return (
    <>
      <Pressy silent disabled={listening} onPress={start} accessibilityLabel={t('vocabulary_mic_cd')}>
        <Animated.View style={[styles.mic, listening && { backgroundColor: colors.red }, pulse]}>
          <AppText style={{ fontSize: f(30) }}>{listening ? '🔴' : '🎤'}</AppText>
        </Animated.View>
      </Pressy>
      <Celebration
        visible={result != null}
        onClose={() => (stopVoice(), setResult(null))}
        silent={result === 'fail'}
        emoji={result === 'ok' ? '🌟' : '🙈'}
        title={result === 'ok' ? t('score_success_title') : t('score_fail_title')}
        subtitle={result === 'ok' ? t('score_success_subtitle') : t('score_fail_subtitle')}
        primary={
          result === 'ok'
            ? { label: t('score_success_primary'), onPress: () => (setResult(null), onSuccess?.()) }
            : { label: t('score_fail_primary'), onPress: () => (setResult(null), start()) }
        }
        secondary={{
          label: `🔊 ${word}`,
          onPress: () => (audioUri.current ? play({ uri: audioUri.current }) : play(undefined, word)),
        }}
      />
    </>
  );
}

const makeStyles = ({ w }: ReturnType<typeof useLayout>) => StyleSheet.create({
  mic: {
    width: w(64),
    height: w(64),
    borderRadius: w(32),
    backgroundColor: colors.yellow,
    alignItems: 'center',
    justifyContent: 'center',
    ...shadow,
  },
});
