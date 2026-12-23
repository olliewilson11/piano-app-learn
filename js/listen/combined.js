// Song and lesson practice use the lab model to resolve uncertain microphone
// readings. The streaming listener owns the clock, strike and score target.
// A model prediction alone can never invent an attack or a new mistake.
export function assist(event, target, frames, peaksAt, review) {
  if (!target?.notes.length || event.wrong?.length || !frames.length) return event;
  const { notes, sounding = [] } = target;
  const hands = target.hands ?? (target.targets && [0, 1]
    .map(staff => target.targets.filter(n => n.staff === staff).map(n => n.midi))
    .filter(group => group.length));
  const allowed = frames.map(frame => ({
    ...frame, notes: frame.notes.filter(n => !sounding.includes(n)),
  }));
  const reading = { ...event, at: event.strike * 1000, heard: event.heard ?? [] };
  const result = review(notes, reading, allowed, peaksAt, hands);
  if (!result.complete) return event;
  return { ...event, type: 'verdict', verdict: 'right', heard: [...notes],
    wrong: [], missing: [], unchecked: [], combined: true };
}

export function combinedInput(status, deliver) {
  let worker, engine, source, timer, deadline, base, sent, ack, through;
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
    worker.postMessage({ type: 'start', id, sampleRate: source.rate });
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

  function flush() {
    clearTimeout(deadline);
    while (pending.length) {
      const item = pending[0];
      const remaining = item.until - performance.now();
      if (through < item.end && remaining > 0) {
        deadline = setTimeout(flush, remaining);
        return;
      }
      pending.shift();
      if (!valid(item)) continue;
      const { target, timeline, event } = item;
      // A neural onset trails the key by about 160 ms. Do not borrow
      // evidence from another beat or from a later retry.
      const group = frames.filter(f => f.at <= item.end &&
        (!timeline || timeline((f.at - 160) / 1000) === target));
      const peaksAt = t => {
        const start = Math.round((t - 120) * source.rate / 1000);
        const end = Math.round((t + 20) * source.rate / 1000);
        const pcm = source._slice(start, end - start);
        return pcm ? engine.pitchPeaks(pcm, source.rate) : {};
      };
      deliver(assist(event, target, group, peaksAt, engine.reviewChord));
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
        through = base + data.through;
        for (const f of data.frames) frames.push({ ...f, at: base + f.at });
        frames = frames.filter(f => f.at >= through - 1200);
        flush();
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
      if (paused) reset(block.length);
      if ((sent - ack) * 1024 > source.rate * .55) return catchUp();
      // Structured cloning preserves the original for calibration and tuning.
      worker.postMessage({ type: 'block', id, block, seq: ++sent });
    },
    check(event) {
      if (!ready || !source || event.wrong?.length ||
          (event.verdict === 'right' && !event.unchecked.length)) return deliver(event);
      const timeline = source.targetAt;
      const target = timeline ? timeline(event.strike) : source.expected;
      if (!target?.notes.length || event.strike * 1000 < base) return deliver(event);
      const end = Math.min(event.strike * 1000 + 500, source.count * 1000 / source.rate + 32);
      pending.push({ event, timeline, target, end, until: performance.now() + 125 });
      flush();
    },
    close() { source = null; enabled = false; release(); },
  };
}
