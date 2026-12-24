// Replay exactly the same model frames through the lab and practice.
// Run in Node, one replay at a time. Only the worker transport is faked:
// there is no network or CPU backlog. No reference timestamps enter here.
import { ChordListener } from '../hearing-lab/review.js';
import { StepListener } from '../js/listen/stream.js';
import { combinedInput, micTime } from '../js/listen/combined.js';
import { FRAME_MS } from '../hearing-lab/model.js';

function step(notes) {
  const hands = notes.length > 1 ? [[notes[0]], notes.slice(1)] : [notes];
  return { notes, hands };
}

// An optional following chord exercises the untimed player's target
// changes. Advance on a pass, never on the known time of the next attack.
export async function replayListener(pcm, rate, keys, batches, following = null, tuneCents = 0, sensitivity = 1) {
  const current = following ? new StepListener({ sampleRate: rate, tuneCents })
    : new ChordListener(rate, keys, step(keys).hands, tuneCents);
  current.sensitivity = sensitivity;
  if (following) current.expect(step(keys));
  let position = 0;
  const readings = [], results = [], practice = [];
  const original = globalThis.Worker;
  let worker;
  globalThis.Worker = class {
    constructor() { worker = this; }
    postMessage(message) {
      if (message.type === 'load') this.onmessage({ data: { type: 'ready' } });
      if (message.type === 'start') this.id = message.id;
    }
    terminate() {}
  };
  const model = combinedInput(() => {}, event => {
    if (!following) return practice.push(event);
    practice.push({ ...event, position });
    if (event.verdict === 'right') current.expect(++position === 1 ? step(following) : null);
  });
  try {
    model.attach(current);
    await model.enable(true);
    if (!worker?.id) throw Error('Practice listener failed to start');
    let through = 0;
    for (let i = 0, b = 0; i < pcm.length; i += 1024, b++) {
      const block = pcm.subarray(i, i + 1024);
      const events = current.push(block);
      model.block(block);
      for (const e of events) {
        if (e.heard) readings.push(e);
        if (e.type !== 'strike') model.check(e);
      }
      const frames = batches[b];
      through += frames.length * FRAME_MS;
      if (!following) {
        const live = micTime({ frames, through }, current.modelRate / rate);
        results.push(...current.update(live.frames, live.through));
      }
      worker.onmessage({ data: { type: 'listening', id: worker.id, seq: b + 1, frames, through } });
    }
    return { readings, results, practice };
  } finally {
    model.close();
    if (original === undefined) delete globalThis.Worker;
    else globalThis.Worker = original;
  }
}

export function matchedDecision({ readings, results, practice }, at) {
  const match = t => t >= at - 90 && t <= at + 140;
  const result = results.find(e => match(e.at));
  const song = practice.find(e => e.heard && match(e.strike * 1000));
  return {
    result,
    usual: readings.find(e => match(e.strike * 1000)),
    song,
    // Paired excerpts end before the next key press. Ignore the earlier
    // phrase, but a re-trigger on the chord's decay can still give credit.
    lateLabPass: !result?.complete && results.some(e => e.complete && e.at >= at - 90),
    lateSongPass: song?.verdict !== 'right' &&
      practice.some(e => e.verdict === 'right' && e.strike * 1000 >= at - 90),
    // Keep this diagnostic separate from first-response accuracy. A
    // second trigger can still move the player past an incomplete chord.
    anyAdvance: practice.some(e => e.verdict === 'right'),
  };
}

// A spurious early advance is an error even if another attack happens
// to be classified correctly later. Score the first decision per target.
export function passageResult(practice, onset, next) {
  function first(position, at) {
    return practice.find(e => e.position === position && e.heard &&
      (e.verdict === 'right' || e.strike * 1000 >= at - 90));
  }
  const pass = (e, at) => e?.verdict === 'right' && e.strike * 1000 >= at - 90 && e.strike * 1000 <= at + 140;
  const note = first(0, onset), chord = first(1, next);
  const notePassed = pass(note, onset);
  return { notePassed, bothPassed: notePassed && pass(chord, next),
    missing: !note || note.strike * 1000 > onset + 140,
    early: note?.verdict === 'right' && note.strike * 1000 < onset - 90,
    advanced: practice.some(e => e.position === 0 && e.verdict === 'right' &&
      e.strike * 1000 >= onset - 90 && e.strike * 1000 <= onset + 140) };
}

// A bass strike must actually advance the player before the octave can
// be tested. A late false advance during release still counts against
// rejection. No response never earns credit on either kind of trial.
export function octaveDrillResult(practice, onset, next, required) {
  const inWindow = (e, at) => e.strike * 1000 >= at - 90 && e.strike * 1000 <= at + 140;
  const first = position => practice.find(e => e.position === position && !e.decay &&
    (e.heard?.length || e.verdict === 'right' || e.verdict === 'wrong'));
  const bass = first(0);
  if (bass?.verdict !== 'right' || bass.unchecked?.length || !inWindow(bass, onset)) return 'blocked';
  const chord = first(1);
  const advanced = practice.find(e => e.position === 1 && e.verdict === 'right');
  if (advanced && advanced.strike * 1000 < next - 90) return 'early';
  if (!required && advanced) return 'falsePass';
  if (!chord || !inWindow(chord, next)) return 'noDecision';
  if (!required) return 'refused';
  return chord.verdict === 'right' && !chord.unchecked?.length ? 'verified' : 'missed';
}
