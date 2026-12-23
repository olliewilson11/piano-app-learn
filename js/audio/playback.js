// Plays steps back through the speaker, so a bar or the whole piece can be heard before it is played.

import { playMedia, playMediaKey, mediaTick, stopMediaVoices, prefersMedia, primeMedia } from './media.js';

const STAFF = { right: 0, left: 1 };
const HARMONICS = [1, 0.4, 0.2, 0.1]; // each note is four harmonics: a plain, clear tone
const DECAY_S = 1.2; // a note dies away over this long
const LEAD_S = 0.05;
const END_FADE_S = 0.08;
const STOP_FADE_S = 0.03;
const NOTE_LEVEL = 0.3,
  MASTER_LEVEL = 0.5;
const AHEAD_S = 1; // notes are handed to the speaker this far ahead and no further: a piece can be long
const HAND_OVER_S = 0.2; // how often the next notes are handed over
const LATE_S = 0.1; // a note later than this is left out: a phone that stalled must not sound a pile of notes at once

let context = null,
  wave = null;
const samples = new Map();
let loading;
// Only explicit choices persist. An interruption should not force a different
// output on the next visit. Within this page all instruments share the switch.
let speakerMode = false;
try {
  speakerMode = localStorage.getItem('piano-audio-output') === 'media';
} catch {}

export function mediaSelected() {
  return speakerMode;
}

export function selectMedia(value) {
  stopPlayback();
  speakerMode = value;
  try {
    localStorage.setItem('piano-audio-output', value ? 'media' : 'direct');
  } catch {}
}

// Salamander Grand Piano, pitched from the nearest recorded key.
export function loadPiano() {
  const ctx = audio();
  if (!ctx) return Promise.resolve();
  const keys = [36, 45, 48, 51, 54, 57, 60, 63, 66, 69, 72, 75, 78, 81, 84, 93];
  loading ??= Promise.allSettled(
    keys.map(async (midi) => {
      const key = ['C', 'Ds', 'Fs', 'A'][(midi % 12) / 3] + (Math.floor(midi / 12) - 1);
      const response = await fetch(new URL('../../samples/' + key + '.mp3', import.meta.url));
      if (response.ok) samples.set(midi, await ctx.decodeAudioData(await response.arrayBuffer()));
    }),
  );
  return loading;
}

const liveKeys = new Set();
let mediaJob;
let generation = 0;
let current = null; // what is playing now: { master, voices, timers, settle }

function pianoWave(ctx) {
  return ctx.createPeriodicWave(new Float32Array(HARMONICS.length + 1), Float32Array.of(0, ...HARMONICS));
}

function audio() {
  if (!context || context.state === 'closed') {
    try {
      context = new AudioContext();
      wave = pianoWave(context);
    } catch {
      speakerMode = true;
      context = null;
    }
  }
  return context;
}

// The speaker route belongs to the engine. Callers only choose what to play.
function usesMedia(ctx) {
  return speakerMode || ctx?.state !== 'running';
}

async function resume(ctx) {
  try {
    await ctx.resume();
  } catch {
    // The caller checks whether the context actually started.
  }
}

/**
 * Make playback ready. Call it at the start of a tap handler: a phone only lets sound start
 * from inside a tap, and playSteps may be reached after a wait.
 */
export function primePlayback() {
  prepareOutput();
  // Unlock the backup while we still have the gesture, even if the live
  // context claims to be running. A later watchdog callback can't do this.
  if (speakerMode || prefersMedia()) primeMedia();
}

function prepareOutput() {
  try {
    const session = navigator.audioSession;
    if (session && session.type !== 'play-and-record') session.type = 'playback';
  } catch {
    // Older Safari versions don't allow the page to select a session type.
  }
  const ctx = audio();
  // iOS needs resume() inside the gesture, before fetching scores, stopping
  // the microphone or rendering anything. Retry after lock-screen interruptions.
  if (!speakerMode && ctx.state !== 'running') resume(ctx);
  return ctx;
}

/** Bring whatever is playing to silence over `fade` seconds and settle its promise now. */
function finish(fade, retryAt) {
  const playing = current;
  if (!playing) return;
  current = null;
  for (const timer of playing.timers) clearTimeout(timer);
  playing.timers.clear();
  const now = playing.master.context.currentTime;
  playing.master.gain.cancelScheduledValues(now);
  playing.master.gain.setValueAtTime(playing.master.gain.value, now);
  playing.master.gain.linearRampToValueAtTime(0, now + fade);
  for (const voice of playing.voices) {
    try {
      voice.stop(now + fade + 0.01);
    } catch {
      /* already stopped */
    }
  }
  setTimeout(() => playing.master.disconnect(), (fade + 0.1) * 1000);
  playing.settle(retryAt);
}

/** End playback early. The promise from playSteps settles at once. */
export function stopPlayback() {
  generation++;
  mediaJob?.abort();
  stopMediaVoices();
  for (const release of liveKeys) release();
  finish(STOP_FADE_S);
}

// Observe the app's own output only. A running clock alone doesn't prove that
// notes rendered. Check near attacks, never during rests or after a late timer.
function signalCheck(node) {
  const ctx = node.context;
  const meter = ctx.createAnalyser();
  // At 48 kHz the old 8192-sample history expired after 171 ms.
  // A busy main thread can deliver the 95 ms timer much later than that.
  // Retain the attack but only inspect samples from this note onwards.
  meter.fftSize = 32768;
  node.connect(meter);
  const data = new Float32Array(meter.fftSize);
  return (attack) => {
    const elapsed = ctx.currentTime - attack;
    if (elapsed < 0.045 || elapsed > data.length / ctx.sampleRate) return false;
    meter.getFloatTimeDomainData(data);
    const frames = Math.ceil(elapsed * ctx.sampleRate);
    return !data.subarray(-frames).some((sample) => Math.abs(sample) > 0.00001);
  };
}

function output(ctx, end) {
  const master = ctx.createGain();
  master.gain.value = MASTER_LEVEL;
  master.connect(ctx.destination);
  if (end != null) {
    master.gain.setValueAtTime(MASTER_LEVEL, Math.max(0, end - END_FADE_S));
    master.gain.linearRampToValueAtTime(0, end);
  }
  return master;
}

function sound(ctx, master, wave, voices, midi, when, duration, tuning) {
  const closest = [...samples.keys()].reduce(
    (a, b) => (Math.abs(b - midi) < Math.abs(a - midi) ? b : a),
    -Infinity,
  );
  if (Math.abs(closest - midi) <= 15) {
    const voice = ctx.createBufferSource();
    voice.buffer = samples.get(closest);
    voice.playbackRate.value = (tuning / 440) * 2 ** ((midi - closest) / 12);
    const envelope = ctx.createGain();
    const release = when + Math.max(0.09, duration * 0.93);
    envelope.gain.setValueAtTime(0.85, when);
    envelope.gain.setTargetAtTime(0, release, 0.065);
    voice.connect(envelope).connect(master);
    voice.onended = () => {
      voices?.delete(voice);
      envelope.disconnect();
    };
    voice.start(when);
    voice.stop(release + 0.4);
    voices?.add(voice);
    return;
  }
  const voice = ctx.createOscillator();
  voice.setPeriodicWave(wave);
  voice.frequency.value = tuning * 2 ** ((midi - 69) / 12);
  const envelope = ctx.createGain();
  envelope.gain.setValueAtTime(0, when);
  envelope.gain.linearRampToValueAtTime(NOTE_LEVEL, when + 0.005);
  envelope.gain.exponentialRampToValueAtTime(NOTE_LEVEL / 1000, when + DECAY_S);
  voice.connect(envelope).connect(master);
  voice.onended = () => {
    voices?.delete(voice);
    envelope.disconnect();
  };
  voice.start(when);
  voice.stop(when + DECAY_S + 0.02);
  voices?.add(voice);
}

/**
 * Play steps at `bpm` quarter notes a minute, in the order of playing: timed from each step's at,
 * or from its t when it has no at (both in whole notes).
 * All callers use the same speaker route, including single notes and Theory examples.
 * hand: 'right' | 'left' | 'both'. onStep(step) is called as each step sounds, so a marker can follow the music.
 * The last note rings for its written duration (one beat if unknown) and is faded out, so nothing is sounding when the promise resolves
 * and the microphone can be opened again.
 */
export async function playSteps(steps, { hand = 'both', bpm = 72, tuning = 440, onStep = null } = {}) {
  stopPlayback();
  const request = generation;
  const mine = (note) => hand === 'both' || note.staff === STAFF[hand];
  const moments = steps
    .map((step) => ({
      step,
      time: step.at ?? step.t,
      midis: [...new Set(step.notes.filter(mine).map((note) => note.midi))],
    }))
    .filter((moment) => moment.midis.length > 0);
  if (moments.length === 0) return;

  const beat = 60 / bpm;
  const first = moments[0].time;
  let duration = 0;
  for (const moment of moments) {
    moment.offset = (moment.time - first) * 4 * beat;
    const notes = moment.step.notes.filter(mine);
    moment.lengths = moment.midis.map((midi) =>
      Math.max(...notes.filter((n) => n.midi === midi).map((n) => (n.duration ?? 0.25) * 4 * beat)),
    );
    for (const n of notes) {
      const length = n.duration ? n.duration * 4 * beat : Math.min(1, Math.max(0.3, beat));
      duration = Math.max(duration, moment.offset + length);
    }
  }

  const ctx = prepareOutput();
  if (!speakerMode && ctx.state !== 'running') {
    await Promise.race([resume(ctx), new Promise((resolve) => setTimeout(resolve, 180))]);
    if (request !== generation) return;
  }
  let shown = 0;
  // Both clocks share a cursor so a handoff never duplicates a lesson step.
  function showThrough(time) {
    while (request === generation && shown < moments.length && moments[shown].offset <= time) {
      const moment = moments[shown++];
      onStep?.(moment.step);
    }
  }
  const direct = () => playDirect(ctx, moments, duration, tuning, showThrough);
  const attempted = !usesMedia(ctx);
  let startAt = 0;
  if (attempted) {
    startAt = await direct();
    if (request !== generation || startAt == null) return;
  }
  speakerMode = true;
  const job = new AbortController();
  mediaJob = job;
  try {
    await playMedia({
      signal: job.signal,
      duration,
      startAt,
      update: showThrough,
      render(offline, offset, length) {
        const master = output(offline, offset + length >= duration ? length : null);
        const timbre = pianoWave(offline);
        for (const moment of moments) {
          const when = moment.offset - offset;
          if (when < 0 || when >= length) continue;
          moment.midis.forEach((midi, i) =>
            sound(offline, master, timbre, null, midi, when, moment.lengths[i], tuning),
          );
        }
      },
    });
    return;
  } catch (error) {
    // A manually selected media output may itself be unsupported. Only try
    // direct once, and never replay a passage that already started.
    if (request !== generation) return;
    if (attempted || shown || !ctx) throw error;
    if (ctx.state !== 'running') {
      await Promise.race([resume(ctx), new Promise((resolve) => setTimeout(resolve, 1500))]);
      if (request !== generation) return;
      if (ctx.state !== 'running') throw error;
    }
    speakerMode = false;
    if ((await direct()) != null) {
      speakerMode = true;
      throw error;
    }
  } finally {
    if (job === mediaJob) mediaJob = null;
  }
}

// Resolve with a score offset only if the media player needs to take over.
function playDirect(ctx, moments, duration, tuning, showThrough) {
  const start = ctx.currentTime + LEAD_S;
  const whenOf = (moment) => start + moment.offset;
  const end = start + duration;
  let master, silent;
  try {
    master = output(ctx, end);
    silent = signalCheck(master);
  } catch {
    master?.disconnect();
    return 0;
  }

  return new Promise((resolve) => {
    const playing = { master, voices: new Set(), timers: new Set(), settle: resolve };
    const later = (seconds, action) => {
      const timer = setTimeout(
        () => {
          playing.timers.delete(timer);
          action();
        },
        Math.max(0, seconds) * 1000,
      );
      playing.timers.add(timer);
    };
    function retry(offset) {
      if (current !== playing) return;
      master.disconnect();
      finish(0, Math.max(0, offset));
    }
    let next = 0;
    const handOver = () => {
      if (current !== playing) return;
      const now = ctx.currentTime;
      for (; next < moments.length && whenOf(moments[next]) < now + AHEAD_S; next++) {
        const moment = moments[next],
          when = whenOf(moment);
        if (when >= now - LATE_S) {
          const attack = Math.max(when, now);
          try {
            moment.midis.forEach((midi, i) =>
              sound(ctx, master, wave, playing.voices, midi, attack, moment.lengths[i], tuning),
            );
          } catch {
            return retry(Math.min(now - start, moment.offset));
          }
          later(attack - now + 0.09, () => {
            if (silent(attack)) retry(moment.offset);
          });
        }
        function mark() {
          if (current !== playing) return;
          const wait = when - ctx.currentTime;
          if (wait > 0.03) later(Math.min(wait, 0.05), mark);
          else showThrough(moment.offset);
        }
        later(when - now, mark);
      }
      if (next < moments.length) later(HAND_OVER_S, handOver);
    };
    current = playing;
    handOver();
    if (current !== playing) return;
    // Keep checking during playback. Some interrupted contexts report
    // "running" even when their clock has stopped advancing.
    let lastClock = ctx.currentTime;
    const checkClock = () => {
      if (current !== playing) return;
      const now = ctx.currentTime;
      const remaining = end + 0.05 - now;
      if (remaining <= 0 || (now === lastClock && now >= end)) {
        showThrough(duration);
        if (current === playing) finish(0);
      } else if (ctx.state !== 'running' || (now === lastClock && now < end)) {
        retry(now - start);
      } else {
        lastClock = now;
        later(Math.max(0.05, Math.min(remaining, 0.16)), checkClock);
      }
    };
    later(0.16, checkClock);
  });
}

// Short sounds have no score scheduler. Check the attack once, even if the
// player lifted their finger quickly. Stop/navigation invalidates the retry.
function watchAttack(node, start, retry) {
  const request = generation;
  const silent = signalCheck(node);
  setTimeout(() => {
    if (request !== generation) return;
    const ctx = node.context;
    if (ctx.currentTime > start && !silent(start)) return;
    node.disconnect();
    speakerMode = true;
    retry();
  }, 95);
}

export function tick() {
  const ctx = prepareOutput();
  if (usesMedia(ctx)) return mediaTick();
  let gain;
  try {
    gain = ctx.createGain();
    const tone = ctx.createOscillator();
    const t = ctx.currentTime;
    tone.frequency.value = 1000;
    gain.gain.setValueAtTime(0.075, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
    tone.connect(gain).connect(ctx.destination);
    tone.start(t);
    tone.stop(t + 0.06);
    watchAttack(gain, t, mediaTick);
  } catch {
    gain?.disconnect();
    speakerMode = true;
    mediaTick();
  }
}

// Independent piano voices. Releasing one key leaves the others sounding.
export function playKey(midi, velocity = 95, { tuning = 440, key, duration } = {}) {
  const ctx = prepareOutput();
  const nearest = [...samples.keys()].sort((a, b) => Math.abs(a - midi) - Math.abs(b - midi))[0];
  const sampled = Math.abs(nearest - midi) <= 15;
  const rate = (tuning / 440) * 2 ** ((midi - nearest) / 12);
  const frequency = tuning * 2 ** ((midi - 69) / 12);
  const media = () =>
    playMediaKey({
      buffer: sampled ? samples.get(nearest) : null,
      rate,
      frequency,
      velocity: velocity / 127,
      key,
      duration,
    });
  if (usesMedia(ctx)) return media();

  let env, voice, releaseMedia;
  const release = () => {
    if (releaseMedia) return releaseMedia();
    if (!liveKeys.delete(release)) return;
    const at = ctx.currentTime;
    env.gain.cancelScheduledValues(at);
    env.gain.setTargetAtTime(0, at, 0.045);
    voice.stop(at + 0.28);
  };
  try {
    const start = ctx.currentTime;
    voice = sampled ? ctx.createBufferSource() : ctx.createOscillator();
    if (sampled) {
      voice.buffer = samples.get(nearest);
      voice.playbackRate.value = rate;
    } else {
      voice.setPeriodicWave(wave);
      voice.frequency.value = frequency;
    }
    env = ctx.createGain();
    env.gain.setValueAtTime(((sampled ? 0.45 : 0.13) * velocity) / 127, start);
    if (!sampled) env.gain.setTargetAtTime(0, start + 0.01, 0.4);
    voice.connect(env).connect(ctx.destination);
    voice.onended = () => {
      liveKeys.delete(release);
      env.disconnect();
    };
    voice.start(start);
    if (duration) env.gain.setTargetAtTime(0, start + duration, 0.045);
    voice.stop(start + (duration ? duration + 0.28 : 12));
    watchAttack(env, start, () => {
      const held = liveKeys.delete(release);
      releaseMedia = media();
      if (!held) releaseMedia();
    });
    liveKeys.add(release);
    return release;
  } catch {
    env?.disconnect();
    speakerMode = true;
    return media();
  }
}

// A tap has no sustained key-up event. Keep the attack audible even on a fast tap.
export function tapPiano(midi, tuning = 440) {
  playKey(midi, 95, { tuning, duration: 0.5 });
}
