// Plays steps back through the speaker, so a bar can be heard before it is played.

const STAFF = { right: 0, left: 1 };
const HARMONICS = [1, 0.4, 0.2, 0.1];   // each note is four harmonics: a plain, clear tone
const DECAY_S = 1.2;                    // a note dies away over this long
const LEAD_S = 0.05;
const END_FADE_S = 0.08;
const STOP_FADE_S = 0.03;
const NOTE_LEVEL = 0.3, MASTER_LEVEL = 0.5;

let context = null, wave = null;
let current = null;                     // what is playing now: { master, voices, timer, settle }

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
  clearTimeout(playing.timer);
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
 * Play steps at `bpm` quarter notes a minute, timed from each step's t (in whole notes).
 * hand: 'right' | 'left' | 'both'. The last note rings for one beat and is faded out,
 * so nothing is sounding when the promise resolves and the microphone can be opened again.
 */
export async function playSteps(steps, { hand = 'both', bpm = 72 } = {}) {
  stopPlayback();
  const mine = (note) => hand === 'both' || note.staff === STAFF[hand];
  const moments = steps
    .map((step) => ({ t: step.t, midis: [...new Set(step.notes.filter(mine).map((note) => note.midi))] }))
    .filter((moment) => moment.midis.length > 0);
  if (moments.length === 0) return;

  const ctx = audio();
  if (ctx.state !== 'running') {
    await Promise.race([ctx.resume(), new Promise((resolve) => setTimeout(resolve, 500))]);
    if (ctx.state !== 'running') return;                 // the phone will not play sound just now
  }
  const beat = 60 / bpm;
  const start = ctx.currentTime + LEAD_S;
  const master = ctx.createGain();
  master.gain.value = MASTER_LEVEL;
  master.connect(ctx.destination);
  const voices = [];
  let lastAt = 0;
  for (const moment of moments) {
    const at = (moment.t - moments[0].t) * 4 * beat;
    lastAt = Math.max(lastAt, at);
    for (const midi of moment.midis) {
      const voice = ctx.createOscillator();
      voice.setPeriodicWave(wave);
      voice.frequency.value = 440 * 2 ** ((midi - 69) / 12);
      const envelope = ctx.createGain();
      envelope.gain.setValueAtTime(0, start + at);
      envelope.gain.linearRampToValueAtTime(NOTE_LEVEL, start + at + 0.005);
      envelope.gain.exponentialRampToValueAtTime(NOTE_LEVEL / 1000, start + at + DECAY_S);
      voice.connect(envelope).connect(master);
      voice.start(start + at);
      voice.stop(start + at + DECAY_S + 0.02);
      voices.push(voice);
    }
  }
  const end = start + lastAt + Math.min(1, Math.max(0.3, beat));
  master.gain.setValueAtTime(MASTER_LEVEL, end - END_FADE_S);
  master.gain.linearRampToValueAtTime(0, end);

  return new Promise((resolve) => {
    const playing = { master, voices, settle: resolve, timer: null };
    playing.timer = setTimeout(() => { if (current === playing) finish(0); }, (end - ctx.currentTime) * 1000 + 20);
    current = playing;
  });
}
