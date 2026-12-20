// Plays steps back through the speaker, so a bar or the whole piece can be heard before it is played.

const STAFF = { right: 0, left: 1 };
const HARMONICS = [1, 0.4, 0.2, 0.1];   // each note is four harmonics: a plain, clear tone
const DECAY_S = 1.2;                    // a note dies away over this long
const LEAD_S = 0.05;
const END_FADE_S = 0.08;
const STOP_FADE_S = 0.03;
const NOTE_LEVEL = 0.3, MASTER_LEVEL = 0.5;
const AHEAD_S = 1;                      // notes are handed to the speaker this far ahead and no further: a piece can be long
const HAND_OVER_S = 0.2;                // how often the next notes are handed over
const LATE_S = 0.1;                     // a note later than this is left out: a phone that stalled must not sound a pile of notes at once

let context = null, wave = null;
let current = null;                     // what is playing now: { master, voices, timers, settle }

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
    try { voice.stop(now + fade + 0.01); } catch { /* already stopped */ }
  }
  setTimeout(() => playing.master.disconnect(), (fade + 0.1) * 1000);
  playing.settle();
}

/** End playback early. The promise from playSteps settles at once. */
export function stopPlayback() {
  finish(STOP_FADE_S);
}

/**
 * Play steps at `bpm` quarter notes a minute, in the order of playing: timed from each step's at,
 * or from its t when it has no at (both in whole notes).
 * hand: 'right' | 'left' | 'both'. onStep(step) is called as each step sounds, so a marker can follow the music.
 * The last note rings for one beat and is faded out, so nothing is sounding when the promise resolves
 * and the microphone can be opened again.
 */
export async function playSteps(steps, { hand = 'both', bpm = 72, onStep = null } = {}) {
  stopPlayback();
  const mine = (note) => hand === 'both' || note.staff === STAFF[hand];
  const moments = steps
    .map((step) => ({ step, time: step.at ?? step.t, midis: [...new Set(step.notes.filter(mine).map((note) => note.midi))] }))
    .filter((moment) => moment.midis.length > 0);
  if (moments.length === 0) return;

  const ctx = audio();
  if (ctx.state !== 'running') {
    await Promise.race([ctx.resume(), new Promise((resolve) => setTimeout(resolve, 500))]);
    if (ctx.state !== 'running') return;                 // the phone will not play sound just now
  }
  const beat = 60 / bpm;
  const start = ctx.currentTime + LEAD_S;
  const whenOf = (moment) => start + (moment.time - moments[0].time) * 4 * beat;
  const master = ctx.createGain();
  master.gain.value = MASTER_LEVEL;
  master.connect(ctx.destination);
  const end = moments.reduce((latest, moment) => Math.max(latest, whenOf(moment)), start) + Math.min(1, Math.max(0.3, beat));
  master.gain.setValueAtTime(MASTER_LEVEL, end - END_FADE_S);
  master.gain.linearRampToValueAtTime(0, end);

  return new Promise((resolve) => {
    const playing = { master, voices: new Set(), timers: new Set(), settle: resolve };
    const later = (seconds, action) => {
      const timer = setTimeout(() => { playing.timers.delete(timer); action(); }, Math.max(0, seconds) * 1000);
      playing.timers.add(timer);
    };
    const sound = (midi, when) => {
      const voice = ctx.createOscillator();
      voice.setPeriodicWave(wave);
      voice.frequency.value = 440 * 2 ** ((midi - 69) / 12);
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0, when);
      envelope.gain.linearRampToValueAtTime(NOTE_LEVEL, when + 0.005);
      envelope.gain.exponentialRampToValueAtTime(NOTE_LEVEL / 1000, when + DECAY_S);
      voice.connect(envelope).connect(master);
      voice.onended = () => { playing.voices.delete(voice); envelope.disconnect(); };
      voice.start(when);
      voice.stop(when + DECAY_S + 0.02);
      playing.voices.add(voice);
    };
    let next = 0;
    const handOver = () => {
      if (current !== playing) return;
      const now = ctx.currentTime;
      for (; next < moments.length && whenOf(moments[next]) < now + AHEAD_S; next++) {
        const moment = moments[next], when = whenOf(moment);
        if (when >= now - LATE_S) for (const midi of moment.midis) sound(midi, Math.max(when, now));
        if (onStep) later(when - now, () => onStep(moment.step));
      }
      if (next < moments.length) later(HAND_OVER_S, handOver);
    };
    current = playing;
    handOver();
    later(end - ctx.currentTime + 0.02, () => { if (current === playing) finish(0); });
  });
}
