import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import * as Speech from 'expo-speech';
import type { AssetId } from '@/assets';
import { sfx as sfxAssets } from '@/assets';
import { useSettings } from '@/store/settings';


let voice: AudioPlayer | null = null;
let sfxPlayer: AudioPlayer | null = null;
let pending: (() => void) | null = null;
let token = 0;
type ProgressListener = (ms: number, playing: boolean, durationMs: number) => void;
const progressListeners = new Set<ProgressListener>();
let speaking = false;
const speakingListeners = new Set<() => void>();
function setSpeaking(v: boolean) {
  if (speaking === v) return;
  speaking = v;
  speakingListeners.forEach((cb) => cb());
}
export const isSpeaking = () => speaking;
export function subscribeSpeaking(cb: () => void) {
  speakingListeners.add(cb);
  return () => {
    speakingListeners.delete(cb);
  };
}

export function subscribeVoiceProgress(cb: ProgressListener) {
  progressListeners.add(cb);
  return () => {
    progressListeners.delete(cb);
  };
}

export async function initAudio() {
  await setAudioModeAsync({ playsInSilentMode: true, interruptionMode: 'duckOthers' });
}
const START_TIMEOUT_MS = 8000;
const END_GRACE_MS = 1500;
let watchdog: ReturnType<typeof setTimeout> | null = null;
function armWatchdog(ms: number) {
  if (watchdog) clearTimeout(watchdog);
  watchdog = setTimeout(settle, ms);
}

function release(p: AudioPlayer | null) {
  if (!p) return;
  try {
    p.pause();
    p.remove();
  } catch {
    // already released
  }
}


// iOS: expo-audio deactivates the audio session ~100 ms after a pause() or a finished clip. Cutting a
// prompt short (leaving a screen early) let that delayed deactivation land on the NEXT clip and
// silence it. keepAudioSessionActive makes each player hold the session until it is removed.
function newVoice(source: AssetId) {
  release(voice);
  const p = createAudioPlayer(source, { updateInterval: 50, keepAudioSessionActive: true });
  voice = p;
  p.addListener('playbackStatusUpdate', (s: AudioStatus) => {
    if (p !== voice) return; // late event from a player we already dropped
    progressListeners.forEach((cb) => cb(s.currentTime * 1000, s.playing, s.duration * 1000));
    if (s.didJustFinish) settle();
    else if (pending && s.playing && s.duration > 0) {
      armWatchdog(Math.max(0, s.duration - s.currentTime) * 1000 + END_GRACE_MS);
    }
  });
  return p;
}

function settle() {
  if (watchdog) clearTimeout(watchdog);
  watchdog = null;
  const done = pending;
  pending = null;
  setSpeaking(false);
  done?.();
}

export function stopVoice() {
  token++;
  settle();
  release(voice);
  voice = null;
  Speech.stop();
}

/** Plays an asset (or speaks `fallbackText`) and resolves when finished or interrupted. */
export function play(source: AssetId | undefined, fallbackText?: string): Promise<void> {
  stopVoice();
  const my = token;
  if (source == null) return fallbackText ? speak(fallbackText) : Promise.resolve();
  return new Promise<void>((resolve) => {
    pending = resolve;
    setSpeaking(true);
    armWatchdog(START_TIMEOUT_MS);
    try {
      const p = newVoice(source);
      if (my === token) p.play(); // starts as soon as the clip has loaded
    } catch {
      settle();
    }
  });
}

/** `onWord(charIndex)` fires as each word starts — for exact word-by-word highlighting. */
export function speak(text: string, opts: { rate?: number; onWord?: (charIndex: number) => void } = {}): Promise<void> {
  stopVoice();
  const my = token;
  setSpeaking(true);
  const finish = (resolve: () => void) => () => {
    if (my === token) setSpeaking(false);
    resolve();
  };
  return new Promise((resolve) => {
    Speech.speak(text, {
      language: 'en-GB',
      rate: opts.rate ?? 0.85,
      pitch: 1.1,
      onBoundary: opts.onWord
        ? (ev: unknown) => {
            const i = (ev as { charIndex?: number } | undefined)?.charIndex;
            if (my === token && typeof i === 'number') opts.onWord?.(i);
          }
        : undefined,
      onDone: finish(resolve),
      onStopped: finish(resolve),
      onError: finish(resolve),
    });
  });
}

export function playSfx(source: AssetId | undefined) {
  if (source == null || !useSettings.getState().soundEffects) return;
  // Fresh player each time, same reason as newVoice(). Dropping the previous one cuts it short,
  // which is fine for clicks and chimes.
  release(sfxPlayer);
  try {
    sfxPlayer = createAudioPlayer(source, { keepAudioSessionActive: true });
    sfxPlayer.play();
  } catch {
    sfxPlayer = null;
  }
}

export const click = () => playSfx(sfxAssets.click);

export function praise() {
  playSfx(sfxAssets.correct);
  const list = sfxAssets.praise.filter((x): x is AssetId => x != null);
  return play(list[Math.floor(Math.random() * list.length)]);
}

export function tryAgain() {
  return play(sfxAssets.tryAgain, 'Try again');
}
