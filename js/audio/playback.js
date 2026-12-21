// Plays steps back through the speaker, so a bar or the whole piece can be heard before it is played.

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

// Salamander Grand Piano, pitched from the nearest recorded key.
export function loadPiano() {
  const ctx = audio();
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

let generation = 0;
let current = null; // what is playing now: { master, voices, timers, settle }

function audio() {
  if (!context) {
    context = new AudioContext();
    wave = context.createPeriodicWave(new Float32Array(HARMONICS.length + 1), Float32Array.of(0, ...HARMONICS));
  }
  return context;
}

/**
 * Make playback ready. Call it at the start of a tap handler: a phone only lets sound start
 * from inside a tap, and playSteps may be reached after a wait.
 */
export function primePlayback() {
  const ctx = audio();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

/** Bring whatever is playing to silence over `fade` seconds and settle its promise now. */
function finish(fade) {
  const playing = current;
  if (!playing) return;
  current = null;
  for (const timer of playing.timers) clearTimeout(timer);
  playing.timers.clear();
  const now = context.currentTime;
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
  playing.settle();
}

/** End playback early. The promise from playSteps settles at once. */
export function stopPlayback() {
  generation++;
  finish(STOP_FADE_S);
}

/**
 * Play steps at `bpm` quarter notes a minute, in the order of playing: timed from each step's at,
 * or from its t when it has no at (both in whole notes).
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

  const ctx = audio();
  if (ctx.state !== 'running') {
    await Promise.race([ctx.resume(), new Promise((resolve) => setTimeout(resolve, 500))]);
    if (request !== generation || ctx.state !== 'running') return; // the phone will not play sound just now
  }
  const beat = 60 / bpm;
  const start = ctx.currentTime + LEAD_S;
  const whenOf = (moment) => start + (moment.time - moments[0].time) * 4 * beat;
  const master = ctx.createGain();
  master.gain.value = MASTER_LEVEL;
  master.connect(ctx.destination);
  const end = moments.reduce((latest, moment) => {
    const lengths = moment.step.notes
      .filter(mine)
      .map((n) => (n.duration ? n.duration * 4 * beat : Math.min(1, Math.max(0.3, beat))));
    return Math.max(latest, whenOf(moment) + Math.max(...lengths));
  }, start);
  master.gain.setValueAtTime(MASTER_LEVEL, end - END_FADE_S);
  master.gain.linearRampToValueAtTime(0, end);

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
    const sound = (midi, when, duration) => {
      const closest = [...samples.keys()].reduce(
        (a, b) => (Math.abs(b - midi) < Math.abs(a - midi) ? b : a),
        -Infinity,
      );
      if (Math.abs(closest - midi) <= 15) {
        const voice = ctx.createBufferSource();
        voice.buffer = samples.get(closest);
        voice.playbackRate.value = (tuning / 440) * 2 ** ((midi - closest) / 12);
        const envelope = ctx.createGain();
        const release = when + Math.max(0.09, duration * 4 * beat * 0.93);
        envelope.gain.setValueAtTime(0.85, when);
        envelope.gain.setTargetAtTime(0, release, 0.065);
        voice.connect(envelope).connect(master);
        voice.onended = () => {
          playing.voices.delete(voice);
          envelope.disconnect();
        };
        voice.start(when);
        voice.stop(release + 0.4);
        playing.voices.add(voice);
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
        playing.voices.delete(voice);
        envelope.disconnect();
      };
      voice.start(when);
      voice.stop(when + DECAY_S + 0.02);
      playing.voices.add(voice);
    };
    // Timers can arrive out of order when the tab stalls. Advance through
    // any missed markers before showing a later one, never jumping back.
    let shown = 0;
    function showThrough(position) {
      while (current === playing && shown <= position) onStep(moments[shown++].step);
    }
    let next = 0;
    const handOver = () => {
      if (current !== playing) return;
      const now = ctx.currentTime;
      for (; next < moments.length && whenOf(moments[next]) < now + AHEAD_S; next++) {
        const moment = moments[next],
          when = whenOf(moment);
        if (when >= now - LATE_S)
          for (const midi of moment.midis) {
            const lengths = moment.step.notes
              .filter((n) => mine(n) && n.midi === midi)
              .map((n) => n.duration ?? 0.25);
            sound(midi, Math.max(when, now), Math.max(...lengths));
          }
        if (onStep) {
          const position = next;
          later(when - now, () => showThrough(position));
        }
      }
      if (next < moments.length) later(HAND_OVER_S, handOver);
    };
    current = playing;
    handOver();
    // A wall-clock timer can fire before the audio thread has rendered the release.
    const complete = () => {
      if (current !== playing) return;
      const remaining = end + 0.05 - ctx.currentTime;
      if (remaining > 0 && ctx.state === 'running') later(Math.min(remaining, 0.1), complete);
      else finish(0);
    };
    later(end - ctx.currentTime + 0.05, complete);
  });
}

export function tick() {
  const ctx = audio();
  const tone = ctx.createOscillator(),
    gain = ctx.createGain();
  const t = ctx.currentTime;
  tone.frequency.value = 1000;
  gain.gain.setValueAtTime(0.075, t);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.055);
  tone.connect(gain).connect(ctx.destination);
  tone.start(t);
  tone.stop(t + 0.06);
}

// Independent voices for the free keyboard. Releasing one key leaves the others sounding.
export function playKey(midi, velocity = 95) {
  primePlayback();
  const ctx = audio(),
    start = ctx.currentTime;
  const nearest = [...samples.keys()].sort((a, b) => Math.abs(a - midi) - Math.abs(b - midi))[0];
  const sampled = Math.abs(nearest - midi) <= 15;
  const voice = sampled ? ctx.createBufferSource() : ctx.createOscillator();
  if (sampled) {
    voice.buffer = samples.get(nearest);
    voice.playbackRate.value = 2 ** ((midi - nearest) / 12);
  } else {
    voice.setPeriodicWave(wave);
    voice.frequency.value = 440 * 2 ** ((midi - 69) / 12);
  }
  const env = ctx.createGain();
  env.gain.setValueAtTime(((sampled ? 0.45 : 0.13) * velocity) / 127, start);
  if (!sampled) env.gain.setTargetAtTime(0, start + 0.01, 0.4);
  voice.connect(env).connect(ctx.destination);
  voice.onended = () => env.disconnect();
  voice.start(start);
  voice.stop(start + 12);
  return () => {
    env.gain.setTargetAtTime(0, ctx.currentTime, 0.045);
    voice.stop(ctx.currentTime + 0.28);
  };
}
