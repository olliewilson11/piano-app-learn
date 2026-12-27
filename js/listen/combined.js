// Song and lesson practice use the lab model to resolve uncertain microphone
// readings. The streaming listener owns the clock, strike and score target.
// A model prediction alone can never invent an attack or a new mistake.
import { precisionMatch } from './precision.js';
import { bassOvertone } from './harmonics.js';

export function assist(event, target, frames, peaksAt, review, expectedSince = 0, through = Infinity, signatures, precision) {
  if (!target?.notes.length || !frames.length) return event;
  const { notes, sounding = [] } = target;
  const hands = target.hands ?? (target.targets && [0, 1]
    .map(staff => target.targets.filter(n => n.staff === staff).map(n => n.midi))
    .filter(group => group.length));
  const allowed = sounding.length ? frames.map(frame => ({
    ...frame, notes: frame.notes.filter(n => !sounding.includes(n) || notes.includes(n)),
  })) : frames;
  const reading = { ...event, expectedSince, at: event.strike * 1000, heard: event.heard ?? [] };
  const result = review(notes, reading, allowed, peaksAt, hands);
  if (notes.length === 1) {
    const [key] = notes;
    const near = allowed.filter(f => f.at >= reading.at + 70 && f.at <= reading.at + 235);
    const attack = near.find(f => f.notes.includes(key));
    if (attack?.notes.includes(key + 12)) {
      // An independent strike can sit just beyond the search window.
      const group = allowed.filter(f => near.includes(f) || Math.abs(f.at - attack.at) <= 66);
      if (bassOvertone(event, key, group, attack, result.unexpected, peaksAt, signatures)) return event;
    }
    if (event.wrong?.length) {
      // An old string can swell while a new melody note sounds. Require
      // both listeners to hear the target and no competing attack.
      if (!result.complete || !event.heard?.includes(key) || !attack || attack.confidence[key] < .9 ||
          allowed.some(f => Math.abs(f.at - attack.at) <= 160 && f.notes.some(k => k !== key))) return event;
    }
    // The chord check is deliberately cautious about octave overtones.
    // In melody practice, two distinct simultaneous model attacks can
    // still indicate a second pressed key, including a different octave.
    if (attack && (event.verdict === 'right' || result.complete)) {
      const simultaneous = allowed.filter(f => Math.abs(f.at - attack.at) <= 66);
      const strong = simultaneous.flatMap(f => f.notes.filter(n => n !== key && f.confidence[n] >= .9 &&
        !allowed.some(old => old.at < attack.at - 66 && old.at >= attack.at - 240 && old.active?.includes(n))));
      if (strong.length) return { type: 'overlap', strike: event.strike,
        heard: [...new Set([key, ...strong])], extra: true };
    }
    if (event.verdict === 'right' || event.recovered) {
      // A bass overtone can satisfy the spectral check an octave away.
      // Ask for a retry only if the model clearly prefers the other key.
      if (!attack && !near.some(f => f.confidence[key] >= .1)) {
        const octave = near.flatMap(f => f.notes.filter(k =>
          Math.abs(k - key) === 12 && f.confidence[k] >= .65))[0];
        if (octave) return { type: 'overlap', strike: event.strike, heard: [octave], octave: true };
      }
      // Check simultaneous extras only. A later melody note is a new step.
      if (attack) {
        const extras = result.unexpected.filter(n => allowed.some(f =>
          Math.abs(f.at - attack.at) <= 66 && f.notes.includes(n) && f.confidence[n] >= .70));
        if (extras.length) return { type: 'overlap', strike: event.strike, heard: [key, ...extras], extra: true };
      }
    }
  }
  if (!result.complete && precisionMatch(event, notes, allowed, result, peaksAt, precision)) {
    return { ...event, type: 'verdict', verdict: 'right', heard: [...notes],
      wrong: [], missing: [], unchecked: [], combined: true, personalised: true };
  }
  if (!result.complete) {
    // The acoustic overlap can still list the very pitch the combined
    // check disputed. Keep the retry ungraded and show the verified keys.
    if (result.disputed && (event.type === 'overlap' || event.verdict === 'right')) {
      return { type: 'overlap', strike: event.strike, heard: result.heard, extra: false };
    }
    // Contradictory evidence should neither advance nor cost the learner
    // a mistake. Never promote a model-only extra to a wrong note.
    if ((event.recovered || (notes.length > 1 && event.verdict === 'right')) && (result.phrase || result.unexpected.length ||
        allowed.some(f => f.notes.length && f.at >= reading.at + 70 && f.at <= reading.at + 235))) {
      return { type: 'overlap', strike: event.strike, heard: [...result.heard, ...result.unexpected],
        extra: result.unexpected.length > 0 };
    }
    // A fresh upper attack over a ringing bass can leave the acoustic
    // strike ungraded. Show only the new pitch. A partial readout must
    // never advance the score or turn uncertainty into a marked error.
    if (event.type === 'unclear' && notes.length === 2 && result.phrase && !result.unexpected.length) {
      const low = Math.min(...notes), high = Math.max(...notes);
      const onset = allowed.find(f => f.at >= reading.at + 70 && f.at <= reading.at + 235 &&
        f.notes.includes(high) && f.confidence[high] >= .9);
      if (onset && high - low === 12 && result.heard.includes(high) && result.unresolved.includes(low)) {
        const ringing = key => allowed.some(f => f.at >= onset.at - 130 && f.at < onset.at - 34 && f.active?.includes(key));
        const sustain = allowed.filter(f => f.at > onset.at && f.at <= onset.at + 130 && f.active?.includes(high));
        if (ringing(low) && !ringing(high) && sustain.length >= 2) return { ...event, partial: [high] };
      }
    }
    return chordAdvice(event, notes, reading.at, allowed, result, through);
  }
  if (event.verdict === 'right' && !event.unchecked.length) return event;
  return { ...event, type: 'verdict', verdict: 'right', heard: [...notes],
    wrong: [], missing: [], unchecked: [], combined: true };
}

// Keep the acoustic event intact for following a restart. When it has
// already been graded wrong, name only pitches supported by this attack,
// instead of every peak the acoustic listener caught (often overtones).
function chordAdvice(event, keys, at, frames, review, through) {
  if (event.verdict !== 'wrong' || keys.length < 2 || !event.missing) return event;
  const first = frames.find(f => f.at >= at + 70 && f.at <= at + 235 && f.notes.length);
  // A slow worker can reach the feedback deadline with just the bass
  // attack. Keep the mic's readout until the whole group was analysed.
  if (!first || through < first.at + 165) return event;
  const group = frames.filter(f => f.at >= first.at && f.at <= first.at + 165);
  if (!group.some(f => f.notes.some(n => keys.includes(n) && f.confidence[n] >= .7))) return event;
  const hits = new Set(group.flatMap(f => f.notes));
  const wrong = [...hits].filter(n => {
    if (keys.includes(n)) return false;
    if (event.wrong.includes(n) || review.unexpected.includes(n)) return true;
    // Avoid naming a new extra on the strength of one frame, or if the
    // sound could be a held note from just before this chord.
    return group.some(f => f.notes.includes(n) && f.confidence[n] >= .9) &&
      group.filter(f => f.active?.includes(n)).length >= 2 &&
      !frames.some(f => f.at >= first.at - 130 && f.at < first.at - 34 && f.active?.includes(n));
  });
  // Both listeners already agree on an extra key. If the microphone
  // heard a requested pitch and two model frames support it, keep it
  // in the readout instead of accusing the player of a second mistake.
  // This is advice on a rejected chord and never grants credit.
  const agreedExtra = wrong.some(n => event.wrong.includes(n));
  const heard = keys.filter(n => hits.has(n) || review.heard.includes(n) ||
    (agreedExtra && event.heard?.includes(n) && group.filter(f => f.confidence[n] >= .005).length >= 2));
  const missing = keys.filter(n => !heard.includes(n) && (event.missing.includes(n) || review.unresolved.includes(n)));
  return { ...event, advice: { heard: [...heard, ...wrong].sort((a, b) => a - b), wrong, missing } };
}

// The model assumes A4 = 440 Hz. Convert the input pitch and then
// convert frame times back to the device clock to avoid cumulative drift.
export function modelRate(rate, cents) {
  const tuned = rate / 2 ** (cents / 1200);
  return tuned >= 16000 && tuned <= 192000 ? tuned : rate;
}

// Model frames are timestamped at the resampled pitch reference. Map them
// back to microphone time before comparing an onset with an acoustic strike.
export function micTime(data, scale, base = 0) {
  if (scale === 1 && !base) return data;
  return { ...data, through: base + data.through * scale,
    frames: data.frames.map(f => ({ ...f, at: base + f.at * scale })) };
}

// A worker can't cancel a long stream of inference calls already in its
// message queue. Keep only a short pipeline there, so changing the trial
// or abandoning a backlog doesn't make the next chord wait behind it.
// Both kinds of microphone send 1024 samples per block.
export function modelBlocks(worker, id, rate, transfer = false) {
  const waiting = [];
  let sent = 0, ack = 0;
  const busy = () => sent - ack >= 4;
  function send(block) {
    const message = { type: 'block', id, block, seq: ++sent };
    if (transfer) worker.postMessage(message, [block.buffer]);
    else worker.postMessage(message);
  }
  return {
    get full() { return (sent - ack + waiting.length) * 1024 > rate * .55; },
    push(block) {
      if (!busy()) return send(block);
      // Practice still owns this array for tuning and calibration.
      waiting.push(transfer ? block : block.slice());
    },
    acknowledge(seq) {
      if (seq <= ack || seq > sent) return;
      ack = seq;
      while (waiting.length && !busy()) send(waiting.shift());
    },
    discard() {
      waiting.length = 0;
      return sent;
    },
  };
}

// A stale target can make the acoustic check report only overtones.
// Keep a corroborated model attack as a location clue. It never replaces
// the verdict, changes the readout or earns credit for this strike.
export function positionNotes(event, frames) {
  const at = event.strike * 1000;
  const near = frames.filter(f => f.at >= at + 70 && f.at <= at + 235);
  const first = near.find(f => f.notes.length);
  if (!first) return;
  const keys = [...new Set(near.flatMap(f => f.notes))].sort((a, b) => a - b);
  if (keys.join() === event.heard.join() || keys.length > 4) return;
  // Two strings in an octave can split their onset scores across frames.
  // For position only, a sustained pair with one strong attack can anchor
  // a phrase even if its weaker key missed the solo confidence threshold.
  const octave = keys.length === 2 && keys[1] - keys[0] === 12 &&
    near.some(f => f.notes.some(n => f.confidence[n] >= .9));
  if (!keys.every(key => near.some(f => {
    if (f.at - first.at > 66 || !f.notes.includes(key)) return false;
    const sustain = frames.filter(g => g.at >= f.at && g.at <= f.at + 110 && g.active?.includes(key));
    return f.confidence[key] >= .9 ? sustain.length >= 2 :
      octave && f.confidence[key] >= .6 && sustain.length >= 3;
  }))) return;
  if (event.heard.every(n => keys.some(k => [0, 12, 19, 24, 28, 31].includes(n - k)))) return keys;
}

export function combinedInput(status, deliver) {
  let worker, engine, source, timer, deadline, base, blocks, drainUntil, through, history, scale;
  let lastAdvice, retry, interrupted;
  let paused = false, draining = false, slowdowns = [];
  let id = 0, frames = [], pending = [], enabled = false, ready = false;

  function clear() {
    clearTimeout(deadline);
    blocks = null;
    pending = [];
    frames = [];
    lastAdvice = null;
    retry = null;
    interrupted = null;
  }

  function reset(offset = 0, gap = null) {
    clear();
    interrupted = gap;
    id++;
    if (!ready) return;
    if (!source) {
      worker.postMessage({ type: 'stop' });
      status('idle', 'Ready when you turn on the microphone.');
      return;
    }
    paused = false;
    base = through = (source.count - offset) * 1000 / source.rate;
    blocks = modelBlocks(worker, id, source.rate);
    history = new engine.AttackHistory();
    const sampleRate = modelRate(source.rate, source.tuneCents);
    scale = sampleRate / source.rate;
    worker.postMessage({ type: 'start', id, sampleRate });
    status('active', 'Active. The number beside Combined counts extra steps verified in this song.');
  }

  function release() {
    clearTimeout(timer);
    clear();
    id++;
    worker?.terminate();
    worker = null;
    draining = false;
    slowdowns = [];
    ready = false;
  }

  function fail(slow = false) {
    const outstanding = retry ? [retry] : pending;
    release();
    status('fallback', (slow ? 'Model fell behind. ' : 'Model unavailable. ') +
      'Using the usual listener. Switch off and on to retry.');
    for (const item of outstanding) if (valid(item)) deliver(item.event);
  }

  function catchUp() {
    // A burst of blocks after a browser stall can overwhelm a fast device.
    // Drop unsent blocks and wait only for the ones already posted.
    // Stop spending battery if the device consistently cannot keep up.
    const now = performance.now();
    slowdowns = slowdowns.filter(t => now - t < 15000);
    if (slowdowns.length >= 2) return fail(true);
    slowdowns.push(now);
    const outstanding = pending;
    drainUntil = blocks.discard();
    clear();
    if (!source.targetAt && source.expected) interrupted = { target: source.expected, base };
    beginDrain();
    for (const item of outstanding) if (valid(item)) deliver(item.event);
  }

  function beginDrain() {
    draining = true;
    ready = false;
    timer = setTimeout(() => fail(true), 3000);
    status('recovering', 'Using the usual listener while the piano model catches up.');
  }

  function valid(item) {
    return source && item.timeline === source.targetAt &&
      (item.timeline || item.target === source.expected);
  }

  // The worker can be draining a backlog exactly when a chord arrives.
  // Give one ungraded, isolated chord a chance on its own sample clock.
  // Never repeat a grade, replay a timed step or queue a second clip.
  function retryOverlap(event, gap) {
    const target = source.expected;
    if ((!drainUntil && !gap) || source.targetAt || source.calibration || !target || target.notes.length < 2 ||
        event.type !== 'overlap' || event.verdict || event.extra || event.wrong?.length || !event.heard?.length ||
        !event.heard.every(n => target.notes.includes(n))) return false;
    const { rate, count } = source;
    const start = Math.round((event.strike - .16) * rate);
    const length = count - start;
    if (start * 1000 / rate < Math.max(gap?.base ?? base, source.expectedSince) ||
        length < .48 * rate || length > .72 * rate) return false;
    const block = source._slice(start, length);
    if (!block) return false;
    const energy = offset => block.subarray(Math.round(offset * rate), Math.round((offset + .12) * rate))
      .reduce((sum, v) => sum + v * v, 0);
    // Resetting the model on a held chord can make old notes look new.
    if (!(energy(.19) > 100 * energy(0))) return false;
    const sampleRate = modelRate(rate, source.tuneCents);
    if (gap) {
      clear();
      beginDrain();
    }
    retry = { event, target, timeline: source.targetAt, start: start * 1000 / rate,
      scale: sampleRate / rate, until: performance.now() + 500 };
    deadline = setTimeout(() => finishRetry(), 500);
    // Older acknowledgements have a different id. The normal reset
    // after draining keeps these frames out of subsequent decisions.
    worker.postMessage({ type: 'start', id: ++id, sampleRate });
    drainUntil = 0;
    worker.postMessage({ type: 'block', id, block, seq: drainUntil });
    return true;
  }

  function finishRetry(data) {
    const item = retry;
    if (!item) return;
    retry = null;
    clearTimeout(deadline);
    if (!valid(item) || source.calibration) return;
    const { event, target, start, scale, until } = item;
    if (data && performance.now() <= until && scale === modelRate(source.rate, source.tuneCents) / source.rate) {
      const { frames } = micTime(data, scale, start);
      const at = event.strike * 1000;
      if (engine.clearRetry?.(target.notes, frames, at, peaksAt)) {
        const result = assist(event, target, frames, peaksAt, engine.reviewChord, start);
        if (result.combined && result.verdict === 'right') return deliver(result);
      }
    }
    deliver(event);
  }

  function peaksAt(t) {
    const start = Math.round((t - 120) * source.rate / 1000);
    const end = Math.round((t + 20) * source.rate / 1000);
    const pcm = source._slice(start, end - start);
    return pcm ? engine.pitchPeaks(pcm, source.rate * scale) : {};
  }

  // After an extra key has been identified, the same chord can trigger a
  // second onset during release. Phrase review normally ignores a held
  // pitch. Don't award model-only credit if it attacked again alongside
  // the target. A clean retry works immediately, even with pedal down.
  function repeatsExtra(result, target, group) {
    if (!result.combined || lastAdvice?.target !== target || target.notes.length < 2) return false;
    const extras = lastAdvice.heard.filter(n => !target.notes.includes(n) && !target.sounding?.includes(n));
    if (!extras.length) return false;
    const at = result.strike * 1000;
    const attack = group.find(f => f.at >= at + 70 && f.at <= at + 235 &&
      f.notes.some(n => target.notes.includes(n)));
    if (!attack) return false;
    const near = group.filter(f => Math.abs(f.at - attack.at) <= 66);
    // If the entire rejected chord triggers again, even a quieter
    // model attack on the extra key rules out a clean retry.
    const repeated = lastAdvice.heard.every(n => near.some(f => f.notes.includes(n)));
    return repeated || near.some(f => f.notes.some(n => extras.includes(n) && f.confidence[n] >= .9));
  }

  // A rejected chord can trigger more than one reading while the same
  // strings are still sounding. The mic may now hear only a high partial
  // of the extra key. Keep the original correction unless the player
  // releases the keys, strikes a new pitch or adds energy to the sound.
  function fadingExtra(event, result, target, group) {
    if (target.notes.length < 2 || lastAdvice?.target !== target) return false;
    const { heard } = lastAdvice;
    const at = result.strike * 1000;
    if (at <= lastAdvice.at || at > lastAdvice.at + 1500 || !target.notes.every(n => heard.includes(n))) return false;
    const extras = heard.filter(n => !target.notes.includes(n) && !target.sounding?.includes(n));
    if (!extras.length) return false;
    const near = group.filter(f => f.at >= at + 70 && f.at <= at + 330);
    // A weak model re-trigger on a decaying chord can also look like a
    // successful correction. Keep a clear attack or any corroborating
    // acoustic pitch. Withhold credit only while the full rejected
    // chord keeps ringing and its energy has not risen.
    if (result.verdict === 'right' && (!result.combined || event.heard?.length ||
        near.some(f => f.notes.some(n => f.confidence[n] >= .8)) ||
        !near.length || !near.every(f => heard.every(n => f.active?.includes(n))))) return false;
    const hits = near.flatMap(f => f.notes);
    if (hits.some(n => !heard.includes(n)) ||
        !group.some(f => f.at >= at - 100 && f.at < at + 70 && heard.every(n => f.active?.includes(n)))) return false;
    if (result.verdict === 'wrong') {
      // Only suppress a wrong verdict for an unsupported overtone. A
      // repeated, independently detected mistake still gets feedback.
      if (!hits.some(n => extras.includes(n)) || !result.wrong?.length ||
          !result.wrong.every(n => !hits.includes(n) && extras.some(k => [12, 19, 24].includes(n - k)))) return false;
    } else if (!(result.heard ?? []).every(n => heard.includes(n))) return false;
    const power = start => {
      const pcm = source._slice(Math.round(start * source.rate / 1000), Math.round(.12 * source.rate));
      return pcm?.reduce((sum, v) => sum + v * v, 0);
    };
    const before = power(at - 140);
    return before > 0 && power(at + 40) <= before;
  }

  function recover() {
    if (source.targetAt || !source.expected) return;
    const target = source.expected;
    const since = Math.max(base, source.expectedSince);
    const rejected = lastAdvice?.target === target ? lastAdvice.heard : null;
    for (const at of history.missed(source, frames, through, since, peaksAt, rejected)) {
      if (target !== source.expected) break;
      const event = { type: 'unclear', strike: at / 1000, heard: [], recovered: true };
      const result = assist(event, target, frames, peaksAt, engine.reviewChord, since);
      if (result.combined || result.type === 'overlap') {
        const echo = result.type === 'overlap' && lastAdvice?.target === target &&
          at > lastAdvice.at && at < lastAdvice.at + 1000 && result.heard.every(n => lastAdvice.heard.includes(n));
        if (!echo && !repeatsExtra(result, target, frames) && !fadingExtra(event, result, target, frames)) deliver(result);
      }
    }
  }

  function flush() {
    clearTimeout(deadline);
    while (pending.length) {
      const item = pending[0];
      const remaining = item.until - performance.now();
      if (through < item.end && remaining > 0) {
        deadline = setTimeout(flush, remaining);
        return;
      }
      if (!valid(item)) {
        pending.shift();
        continue;
      }
      const { target, timeline, event } = item;
      // A neural onset trails the key by about 160 ms. Do not borrow
      // evidence from another beat or from a later retry.
      const group = frames.filter(f => f.at <= item.end &&
        (!timeline || timeline((f.at - 160) / 1000) === target));
      const at = event.strike * 1000;
      if (!timeline && !item.aligned) {
        const adjusted = history.align(source, group, at);
        if (adjusted !== at) item.aligned = adjusted;
      }
      const strike = item.aligned ? { ...event, strike: item.aligned / 1000 } : event;
      const result = assist(strike, target, group, peaksAt, engine.reviewChord,
        timeline ? base : Math.max(base, source.expectedSince), Math.min(through, item.end), source.signatures, source.precision);
      // A tentative early chord may still be waiting for the other hand.
      // Finish only disputed, untimed chords on the lab's 500 ms clock.
      if (!timeline && target.notes.length > 1 &&
          item.end < at + 500 && result.verdict !== 'right') {
        item.end = at + 500;
        // Anchor the deadline to the microphone clock, even when the
        // first batch missed its deadline. A stalled worker must not
        // narrow the gap allowed between hands or extend it indefinitely.
        item.until = item.finalDeadline;
        continue;
      }
      pending.shift();
      if (!timeline && (repeatsExtra(result, target, group) || fadingExtra(event, result, target, group))) continue;
      // A dying chord can trigger another acoustic look. Preserve the
      // correction on screen if that ungraded look contains only old
      // pitches and the model confirms there was no further attack.
      // Do not discard a verdict, suppress a retry or change the clock.
      const decay = !timeline && lastAdvice?.target === target &&
        (result.type === 'overlap' || result.type === 'unclear') &&
        at > lastAdvice.at && at < lastAdvice.at + 1000 && through >= at + 235 &&
        (result.heard ?? []).every(n => lastAdvice.heard.includes(n)) &&
        !group.some(f => f.at >= at + 70 && (f.notes.length || Object.values(f.confidence).some(p => p >= .35)));
      if (!decay) {
        const heard = result.advice?.heard ?? (result.type === 'overlap' && result.extra ? result.heard : null);
        lastAdvice = heard ? { target, at, heard } : null;
      }
      const location = !timeline && result.verdict === 'wrong' && result.heard?.length && positionNotes(result, group);
      deliver(decay ? { ...result, decay: true } : location ? { ...result, positionNotes: location } : result);
    }
  }

  async function enable(value) {
    if (enabled === value) return;
    // Settings can change before a microphone has ever been requested.
    if (value && !source) return;
    enabled = value;
    release();
    if (!enabled) return status('off', '');
    status('loading', 'Loading the piano model. The usual listener is available.');
    const request = id;
    try {
      const module = await import('../../hearing-lab/review.js');
      if (request !== id) return;
      engine = module;
      const current = worker = new Worker(new URL('../../hearing-lab/worker.js', import.meta.url), { type: 'module' });
      timer = setTimeout(() => fail(), 180000);
      current.onerror = current.onmessageerror = () => { if (worker === current) fail(); };
      current.onmessage = ({ data }) => {
        if (worker !== current) return;
        if (data.type === 'failure') return fail();
        if (data.type === 'ready') {
          clearTimeout(timer);
          ready = true;
          return reset();
        }
        if (data.type !== 'listening' || data.id !== id) return;
        if (draining) {
          if (data.seq !== drainUntil) return;
          clearTimeout(timer);
          finishRetry(data);
          if (worker !== current || data.id !== id) return;
          draining = false;
          ready = true;
          // The strike may precede this reset while the acoustic verdict
          // arrives just after it. Retain only the old target and clock.
          return reset(0, interrupted);
        }
        if (!source) return;
        blocks.acknowledge(data.seq);
        const audio = micTime(data, scale, base);
        through = audio.through;
        frames.push(...audio.frames);
        frames = frames.filter(f => f.at >= through - 1200);
        flush();
        if (ready && source) recover();
      };
      current.postMessage({ type: 'load', warmup: true });
    } catch {
      if (request === id) fail();
    }
  }

  return {
    enable,
    attach(listener) {
      interrupted = null;
      retry = null;
      source = listener;
      if (ready) reset();
    },
    reset() { interrupted = retry = null; if (ready) reset(); },
    block(block) {
      if (!ready || !source) return;
      // While measuring the room, reading instructions or playing a demo
      // there is no target. Resume on the first new block, in sample time.
      if (!source.expected && !source.targetAt) {
        paused = true;
        return;
      }
      if (paused || scale !== modelRate(source.rate, source.tuneCents) / source.rate) reset(block.length);
      if (blocks.full) return catchUp();
      blocks.push(block);
    },
    check(event) {
      if (retry) finishRetry();
      const gap = interrupted;
      interrupted = null;
      if (source && draining && retryOverlap(event)) return;
      if (!ready || !source) return deliver(event);
      if (gap && gap.target === source.expected && !pending.length &&
          event.strike * 1000 < base && retryOverlap(event, gap)) return;
      const timeline = source.targetAt;
      const target = timeline ? timeline(event.strike) : source.expected;
      if (!target?.notes.length || event.strike * 1000 < base) return deliver(event);
      history.mark(event.strike * 1000);
      const at = event.strike * 1000;
      const earliest = target.notes.length === 1 ? at : at + 288;
      const recorded = source.count * 1000 / source.rate;
      const end = Math.min(at + 500, Math.max(earliest, recorded + 32));
      const until = performance.now() + 125;
      pending.push({ event, timeline, target, end, until, finalDeadline: until + Math.max(0, at + 500 - recorded) });
      flush();
    },
    close() { source = null; enabled = false; release(); },
  };
}
