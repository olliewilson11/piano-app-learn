// Song and lesson practice use the lab model to resolve uncertain microphone
// readings. The streaming listener owns the clock, strike and score target.
// A model prediction alone can never invent an attack or a new mistake.
export function assist(event, target, frames, peaksAt, review) {
  if (!target?.notes.length || !frames.length) return event;
  const { notes, sounding = [] } = target;
  const hands = target.hands ?? (target.targets && [0, 1]
    .map(staff => target.targets.filter(n => n.staff === staff).map(n => n.midi))
    .filter(group => group.length));
  const allowed = sounding.length ? frames.map(frame => ({
    ...frame, notes: frame.notes.filter(n => !sounding.includes(n) || notes.includes(n)),
  })) : frames;
  const reading = { ...event, at: event.strike * 1000, heard: event.heard ?? [] };
  const result = review(notes, reading, allowed, peaksAt, hands);
  if (notes.length === 1) {
    const [key] = notes;
    const near = allowed.filter(f => f.at >= reading.at + 70 && f.at <= reading.at + 235);
    const attack = near.find(f => f.notes.includes(key));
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
  if (!result.complete) {
    // Contradictory evidence should neither advance nor cost the learner
    // a mistake. Never promote a model-only extra to a wrong note.
    if ((event.recovered || (notes.length > 1 && event.verdict === 'right')) && (result.phrase || result.unexpected.length ||
        allowed.some(f => f.notes.length && f.at >= reading.at + 70 && f.at <= reading.at + 235))) {
      return { type: 'overlap', strike: event.strike, heard: [...result.heard, ...result.unexpected],
        extra: result.unexpected.length > 0 };
    }
    return event;
  }
  if (event.verdict === 'right' && !event.unchecked.length) return event;
  return { ...event, type: 'verdict', verdict: 'right', heard: [...notes],
    wrong: [], missing: [], unchecked: [], combined: true };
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

export function combinedInput(status, deliver) {
  let worker, engine, source, timer, deadline, base, sent, ack, through, history, scale;
  let paused = false, draining = false, slowdowns = [];
  let id = 0, frames = [], pending = [], enabled = false, ready = false;

  function clear() {
    clearTimeout(deadline);
    pending = [];
    frames = [];
  }

  function reset(offset = 0) {
    clear();
    id++;
    if (!ready) return;
    if (!source) {
      worker.postMessage({ type: 'stop' });
      status('idle', 'Ready when you turn on the microphone.');
      return;
    }
    paused = false;
    base = through = (source.count - offset) * 1000 / source.rate;
    sent = ack = 0;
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
    const outstanding = pending;
    release();
    status('fallback', (slow ? 'Model fell behind. ' : 'Model unavailable. ') +
      'Using the usual listener. Switch off and on to retry.');
    for (const item of outstanding) if (valid(item)) deliver(item.event);
  }

  function catchUp() {
    // A burst of blocks after a browser stall can overwhelm a fast device.
    // Let the worker finish its existing queue, but discard those frames.
    // Stop spending battery if the device consistently cannot keep up.
    const now = performance.now();
    slowdowns = slowdowns.filter(t => now - t < 15000);
    if (slowdowns.length >= 2) return fail(true);
    slowdowns.push(now);
    const outstanding = pending;
    clear();
    draining = true;
    ready = false;
    timer = setTimeout(() => fail(true), 3000);
    status('recovering', 'Using the usual listener while the piano model catches up.');
    for (const item of outstanding) if (valid(item)) deliver(item.event);
  }

  function valid(item) {
    return source && item.timeline === source.targetAt &&
      (item.timeline || item.target === source.expected);
  }

  function peaksAt(t) {
    const start = Math.round((t - 120) * source.rate / 1000);
    const end = Math.round((t + 20) * source.rate / 1000);
    const pcm = source._slice(start, end - start);
    return pcm ? engine.pitchPeaks(pcm, source.rate * scale) : {};
  }

  function recover() {
    if (source.targetAt || !source.expected) return;
    const target = source.expected;
    const since = Math.max(base, source.expectedSince);
    for (const at of history.missed(source, frames, through, since, peaksAt)) {
      if (target !== source.expected) break;
      const event = { type: 'unclear', strike: at / 1000, heard: [], recovered: true };
      const result = assist(event, target, frames, peaksAt, engine.reviewChord);
      if (result.combined || result.type === 'overlap') deliver(result);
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
      const result = assist(strike, target, group, peaksAt, engine.reviewChord);
      // A tentative early chord may still be waiting for the other hand.
      // Finish only disputed, untimed chords on the lab's 500 ms clock.
      if (!timeline && target.notes.length > 1 && through >= item.end &&
          item.end < at + 500 && result.verdict !== 'right') {
        item.end = at + 500;
        item.until = performance.now() + Math.max(0, item.end - through) + 125;
        continue;
      }
      pending.shift();
      deliver(result);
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
          if (data.seq !== sent) return;
          clearTimeout(timer);
          draining = false;
          ready = true;
          return reset();
        }
        if (!source) return;
        ack = data.seq;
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
      source = listener;
      if (ready) reset();
    },
    reset() { if (ready) reset(); },
    block(block) {
      if (!ready || !source) return;
      // While measuring the room, reading instructions or playing a demo
      // there is no target. Resume on the first new block, in sample time.
      if (!source.expected && !source.targetAt) {
        paused = true;
        return;
      }
      if (paused || scale !== modelRate(source.rate, source.tuneCents) / source.rate) reset(block.length);
      if ((sent - ack) * 1024 > source.rate * .55) return catchUp();
      // Structured cloning preserves the original for calibration and tuning.
      worker.postMessage({ type: 'block', id, block, seq: ++sent });
    },
    check(event) {
      if (!ready || !source) return deliver(event);
      const timeline = source.targetAt;
      const target = timeline ? timeline(event.strike) : source.expected;
      if (!target?.notes.length || event.strike * 1000 < base) return deliver(event);
      history.mark(event.strike * 1000);
      const at = event.strike * 1000;
      const earliest = target.notes.length === 1 ? at : at + 288;
      const end = Math.min(at + 500, Math.max(earliest, source.count * 1000 / source.rate + 32));
      pending.push({ event, timeline, target, end, until: performance.now() + 125 });
      flush();
    },
    close() { source = null; enabled = false; release(); },
  };
}
