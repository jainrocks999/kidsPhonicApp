import { createAudioPlayer, setAudioModeAsync, type AudioPlayer, type AudioStatus } from 'expo-audio';
import * as Speech from 'expo-speech';
import { Platform } from 'react-native';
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

const AUDIO_MODE = { playsInSilentMode: true, interruptionMode: 'duckOthers' } as const;
export async function initAudio() {
  await setAudioModeAsync(AUDIO_MODE);
}

// Bundled clips load in < 100 ms, so a clip still not playing after this is stuck, not slow.
const START_TIMEOUT_MS = 2500;
const END_GRACE_MS = 1500;
let watchdog: ReturnType<typeof setTimeout> | null = null;
/** Set while a clip is starting: what to do if it never starts (one retry with a fresh player). */
let startRetry: (() => void) | null = null;
/** Token of the clip that has been asked to play but hasn't started yet. */
let startingTok: number | null = null;

function armWatchdog(ms: number, kind: 'start' | 'end') {
  if (watchdog) clearTimeout(watchdog);
  watchdog = setTimeout(() => {
    watchdog = null;
    if (kind === 'start') startFailed();
    else settle();
  }, ms);
}

/** The current clip failed to start: retry once with a fresh player, else give up. */
function startFailed() {
  if (watchdog) clearTimeout(watchdog);
  watchdog = null;
  const retry = startRetry;
  startRetry = null;
  if (retry) retry();
  else settle();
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
function newVoice(source: AssetId, tok: number) {
  dropVoice();
  const p = createAudioPlayer(source, { updateInterval: 50, keepAudioSessionActive: true });
  voice = p;
  p.addListener('playbackStatusUpdate', (s: AudioStatus) => {
    if (p !== voice) return; // late event from a player we already dropped
    onVoiceStatus(s, tok, false);
  });
  return p;
}

// Android: a fresh ExoPlayer per clip (two clips back to back, e.g. "A is for" → "apple") could
// leave the next one stuck loading, so the clip was silently skipped. Keep ONE voice player for the
// app's lifetime and swap its source instead. A stuck start still gets a brand-new player (retry).
let androidVoice: AudioPlayer | null = null;
let androidTok = 0;
function androidVoicePlayer(source: AssetId, tok: number) {
  if (voice && voice !== androidVoice) release(voice);
  if (!androidVoice) {
    const p = createAudioPlayer(null, { updateInterval: 50, keepAudioSessionActive: true });
    p.addListener('playbackStatusUpdate', (s: AudioStatus) => {
      if (p !== voice) return; // stopped, or replaced after a stuck start
      onVoiceStatus(s, androidTok, true);
    });
    androidVoice = p;
  }
  androidTok = tok;
  androidVoice.pause();
  androidVoice.replace(source);
  voice = androidVoice;
  return androidVoice;
}

function onVoiceStatus(s: AudioStatus, tok: number, shared: boolean) {
  if (startingTok === tok) {
    if (s.error) return startFailed(); // don't sit out the watchdog — retry right away
    if (s.playing) startingTok = null;
    // A shared player can still report the previous clip's end right after replace(): only
    // count a finish once this clip has actually been seen playing.
    else if (shared) return;
  }
  progressListeners.forEach((cb) => cb(s.currentTime * 1000, s.playing, s.duration * 1000));
  if (s.didJustFinish) settle();
  else if (pending && s.playing && s.duration > 0) {
    armWatchdog(Math.max(0, s.duration - s.currentTime) * 1000 + END_GRACE_MS, 'end');
  }
}

/** Stop the voice player: the shared Android one is only paused, a per-clip one is released. */
function dropVoice() {
  if (voice && voice === androidVoice) {
    try {
      voice.pause();
    } catch {
      androidVoice = null; // unusable — make a new one next time
    }
  } else release(voice);
  voice = null;
}

/** A clip got stuck: throw the player away entirely so the retry starts from scratch. */
function discardVoice() {
  if (voice === androidVoice) androidVoice = null;
  release(voice);
  voice = null;
}

function settle() {
  if (watchdog) clearTimeout(watchdog);
  watchdog = null;
  startRetry = null;
  startingTok = null;
  const done = pending;
  pending = null;
  setSpeaking(false);
  done?.();
}

/** Stops whatever the voice channel is playing (clip or TTS) and resolves its promise. */
export function stopVoice() {
  token++;
  settle();
  dropVoice();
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
    const start = (attempt: number) => {
      if (my !== token) return; // something newer took over while we were recovering
      startingTok = my;
      startRetry =
        attempt === 0
          ? () => {
              // Drop the stuck player, re-assert the audio session, then try a fresh player.
              discardVoice();
              setAudioModeAsync(AUDIO_MODE)
                .catch(() => {})
                .finally(() => start(1));
            }
          : null;
      armWatchdog(START_TIMEOUT_MS, 'start');
      try {
        const p = Platform.OS === 'android' ? androidVoicePlayer(source, my) : newVoice(source, my);
        p.play(); // starts as soon as the clip has loaded
      } catch {
        settle();
      }
    };
    start(0);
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
  if (Platform.OS === 'android') return playSfxAndroid(source);
  // iOS: fresh player each time, same reason as newVoice(). Dropping the previous one cuts it
  // short, which is fine for clicks and chimes.
  release(sfxPlayer);
  try {
    sfxPlayer = createAudioPlayer(source, { keepAudioSessionActive: true });
    sfxPlayer.play();
  } catch {
    sfxPlayer = null;
  }
}

// Android: creating + destroying an ExoPlayer for every click/chime (often in the same instant
// as the voice clip, e.g. praise()) left the player pipeline wedged — later players stuck in
// buffering and never loaded. There are only a handful of sfx files, so keep one player per
// file for the app's lifetime and rewind it instead.
const sfxCache = new Map<AssetId, AudioPlayer>();
let lastSfx: AudioPlayer | null = null;
function playSfxAndroid(source: AssetId) {
  try {
    let p = sfxCache.get(source);
    if (lastSfx && lastSfx !== p) lastSfx.pause(); // one sfx at a time, like before
    if (!p) {
      p = createAudioPlayer(source, { keepAudioSessionActive: true });
      sfxCache.set(source, p);
      p.play();
    } else {
      const player = p;
      player.pause();
      player
        .seekTo(0)
        .then(() => player.play())
        .catch(() => {});
    }
    lastSfx = p;
  } catch {
    const bad = sfxCache.get(source);
    sfxCache.delete(source);
    release(bad ?? null);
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
