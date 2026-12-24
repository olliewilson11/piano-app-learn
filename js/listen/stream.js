// Strike detection and verdict timing over a stream of sample blocks.
// Pure JavaScript: the same class runs live from the microphone and in tests from recordings.
import { fftMag } from './fft.js';
import { spectrum, noiseProfile } from './spectrum.js';
import { checkStep, LOWEST_CHECKED } from './check.js';

const SLICE_S = 0.139;     // length of each look at the sound
const LOOK1_S = 0.060;     // the first look starts this long after the strike
const LOOK2_S = 0.200;     // the second look, for late notes and to see whether a wrong note is still there
const LAST_CHORD_S = 0.330;  // the last look for a delayed second hand in untimed practice
const PRE_GAP_S = 0.020;   // the 'before' slice ends this long before the strike
const FRAME = 2048;        // strike-detection frame, in samples
const HOP_S = 0.010;
const MIN_GAP_S = 0.120;   // shortest time between two strikes
const QUICK_S = 0.250;     // this soon after an accepted strike, a strike is believed only when it is right
const RELEASE_S = 0.5;     // a release with no new pitch must not erase the last reading
const RING_S = 2.0;
const CALIBRATION_HOP_S = 0.035;
const FLUX_HISTORY = 1000; // 10 s of frames
const MEDIAN_FRAMES = 40;  // 0.4 s

export class StepListener {
  constructor({ sampleRate, tuneCents = 0 }) {
    this.rate = sampleRate;
    this.tuneCents = tuneCents;
    this.ring = new Float32Array(Math.round(RING_S * sampleRate));
    this.count = 0;                                   // samples pushed so far
    this.sliceLen = Math.round(SLICE_S * sampleRate);
    this.hop = Math.max(1, Math.round(HOP_S * sampleRate));
    this.nextFrameEnd = FRAME;
    this.prevLog = null;
    this.flux = [];                                   // recent { v, t }, newest last
    this.lastStrike = -Infinity;
    this.lastRightStrike = -Infinity;
    this.lastPitchStrike = -Infinity;
    this.settledUntil = -Infinity;                    // end of the sound the last verdict was based on
    this.pending = [];                                // strikes waiting for their looks
    this.expected = null;
    this.expectedSince = 0;
    this.targetAt = null; // Timed runs resolve the expected step at strike time.
    this.sensitivity = 1;
    this.noise = null;
    this.fluxFloor = 0;
    this.calibration = null;
    const binHz = sampleRate / FRAME;
    this.bandLo = Math.ceil(80 / binHz);
    this.bandHi = Math.min(FRAME / 2, Math.floor(6000 / binHz));
  }

  /** The next `seconds` of pushed audio become the room-noise profile. Nothing is judged meanwhile. */
  calibrate(seconds = 1.0) {
    this.calibration = { until: this.count + Math.round(seconds * this.rate), frames: [],
                         nextSliceEnd: this.count + this.sliceLen, fluxMax: 0 };
    this.pending = [];
  }

  /** The next step, with optional MIDI groups per hand. Pass null to idle. */
  expect(step) {
    this.expectedSince = this.count * 1000 / this.rate;
    this.expected = step ? {
      notes: [...step.notes],
      sounding: [...(step.sounding ?? [])],
      hands: step.hands?.map(group => group.filter(n => n >= LOWEST_CHECKED)),
    } : null;
    if (!step) this.pending = [];                    // strikes heard so far are not for whatever comes next
  }

  /** Feed a block of mono samples. Returns strikes, pitched verdicts and unclear attacks. */
  push(block) {
    const events = [];
    const size = this.ring.length;
    for (let i = 0; i < block.length; i++) this.ring[(this.count + i) % size] = block[i];
    this.count += block.length;

    while (this.nextFrameEnd <= this.count) {
      this._frame(this.nextFrameEnd, events);
      this.nextFrameEnd += this.hop;
    }
    if (this.calibration) this._calibrate();
    this._looks(events);
    return events;
  }

  _slice(start, length) {
    if (start < 0 || start + length > this.count || start < this.count - this.ring.length) return null;
    const out = new Float32Array(length);
    const size = this.ring.length;
    for (let i = 0; i < length; i++) out[i] = this.ring[(start + i) % size];
    return out;
  }

  // A copied packet during a sustained chord creates a sharp splice.
  // It can trigger both listeners a second time. Only veto a transient
  // overlapping an exact, varying worklet quantum at a whole-quantum
  // delay. Leave sample times and every earlier strike intact.
  isReplay(seconds) {
    const quantum = 128, maxLag = 1024;
    const radius = this.hop + quantum;
    const start = Math.round(seconds * this.rate) - radius - maxLag;
    const samples = this._slice(start, maxLag + 2 * radius);
    if (!samples) return false;
    for (let lag = quantum; lag <= maxLag; lag += quantum) {
      let run = 0, changes = 0;
      for (let i = maxLag; i < samples.length; i++) {
        if (samples[i] !== samples[i - lag]) {
          run = 0;
          changes = 0;
          continue;
        }
        if (run && samples[i] !== samples[i - 1]) changes++;
        if (++run >= quantum && changes >= quantum / 2) return true;
      }
    }
    return false;
  }

  _frame(end, events) {
    const frame = this._slice(end - FRAME, FRAME);
    if (!frame) return;
    const mag = fftMag(frame, FRAME);
    const log = new Float32Array(this.bandHi - this.bandLo + 1);
    let value = 0;
    for (let k = this.bandLo; k <= this.bandHi; k++) {
      const l = Math.log1p(1000 * mag[k]);
      log[k - this.bandLo] = l;
      if (this.prevLog) { const rise = l - this.prevLog[k - this.bandLo]; if (rise > 0) value += rise; }
    }
    this.prevLog = log;
    this.flux.push({ v: value, t: (end - FRAME / 2) / this.rate });
    if (this.flux.length > FLUX_HISTORY) this.flux.shift();
    if (this.calibration) {
      if (value > this.calibration.fluxMax) this.calibration.fluxMax = value;
      return;
    }

    const n = this.flux.length;
    if (n < 3) return;
    const before = this.flux[n - 3], peak = this.flux[n - 2], after = this.flux[n - 1];
    if (!(peak.v > after.v && peak.v >= before.v) || peak.t - this.lastStrike < MIN_GAP_S) return;
    const recent = this.flux.slice(Math.max(0, n - 1 - MEDIAN_FRAMES), n - 1).map((f) => f.v).sort((a, b) => a - b);
    const median = recent[recent.length >> 1];
    let highest = 0;
    for (const f of this.flux) if (f.v > highest) highest = f.v;
    if (peak.v < Math.max(1.5 * median + 0.08 * highest, this.fluxFloor) / this.sensitivity) return;

    // An abrupt key release broadens the spectrum, too. A sharp loss of
    // energy across the attack frame is a release, not another key press.
    const attack = this._slice(end - this.hop - FRAME, FRAME);
    if (attack) {
      let beforePower = 0, afterPower = 0;
      for (let i = 0; i < FRAME / 4; i++) {
        beforePower += attack[i] ** 2;
        afterPower += attack[FRAME - 1 - i] ** 2;
      }
      if (afterPower < beforePower / 16) return;
    }

    if (this.isReplay(peak.t)) return;
    this.lastStrike = peak.t;
    events.push({ type: 'strike', t: peak.t });
    this.pending.push({ s: peak.t, stage: 1, target: this.targetAt?.(peak.t) });
  }

  _calibrate() {
    const c = this.calibration;
    const hop = Math.round(CALIBRATION_HOP_S * this.rate);
    while (c.nextSliceEnd <= Math.min(this.count, c.until)) {
      const frame = this._slice(c.nextSliceEnd - this.sliceLen, this.sliceLen);
      if (frame) c.frames.push(frame);
      c.nextSliceEnd += hop;
    }
    if (this.count < c.until) return;
    this.noise = c.frames.length ? noiseProfile(c.frames, this.rate) : null;
    this.fluxFloor = 3 * c.fluxMax;
    this.calibration = null;
  }

  _looks(events) {
    const at = (seconds) => Math.round(seconds * this.rate);
    const keep = [];
    for (const p of this.pending) {
      const strike = at(p.s);
      const expected = this.targetAt ? p.target : this.expected;
      const options = expected && { tuneCents: this.tuneCents, sounding: expected.sounding };

      if (p.chord) {
        if (expected !== p.step) continue;
        const offset = p.stage === 2 ? LOOK2_S : LAST_CHORD_S;
        if (this.count < strike + at(offset) + this.sliceLen) { keep.push(p); continue; }
        // Avoid analysing the noisy leading edge of a late second
        // attack. Take the last look once it has had time to speak.
        if (p.stage === 2 && !this.targetAt && this.pending.some(q =>
          at(q.s) >= strike + at(LOOK2_S) && at(q.s) < strike + at(LAST_CHORD_S))) {
          if (p.chord.provisional) {
            // We already heard both hands. The first look was sufficient
            // and this later attack can play the next melody note.
            p.stage = 1;
            this._emit(events, p, p.chord.provisional);
          } else {
            p.chord.delayed = true;
            p.stage++;
            keep.push(p);
          }
          continue;
        }
        // An onset outside the chord window belongs to a new attempt.
        // Leave that attack for its own verdict, even if its pitch fits.
        // A release from the first hand can't cancel a second hand
        // that already landed inside the window.
        const next = p.stage === 3 && !p.chord.delayed && this.pending.find(q =>
          at(q.s) >= strike + at(LAST_CHORD_S) && at(q.s) < strike + at(LAST_CHORD_S + SLICE_S / 2));
        if (next) {
          this._chord(events, p, null, { nextStrike: next.s });
          continue;
        }
        const slice = this._slice(strike + at(offset), this.sliceLen);
        if (!slice) continue;
        const later = spectrum(slice, this.rate);
        const look = checkStep({ now: later, pre: p.pre, noise: this.noise }, expected.notes,
          { ...options, earlier: p.now });
        if (!this._chord(events, p, look)) keep.push(p);
        continue;
      }

      if (p.stage === 1) {
        if (this.count < strike + at(LOOK1_S) + this.sliceLen) { keep.push(p); continue; }
        if (!expected) continue;
        // A second onset can be the other hand. The existing chord gets
        // first use of that sound, but never borrows from another timed beat.
        if (keep.some(q => q.chord && q.step === expected && p.s < q.s + LAST_CHORD_S)) continue;
        if (p.s < this.settledUntil && (!this.targetAt || this.settledStep === expected)) continue;
        const now = this._slice(strike + at(LOOK1_S), this.sliceLen);
        const before = this._slice(strike - at(PRE_GAP_S) - this.sliceLen, this.sliceLen);
        if (!now) continue;
        p.now = spectrum(now, this.rate);
        p.pre = before ? spectrum(before, this.rate) : null;
        const first = checkStep({ now: p.now, pre: p.pre, noise: this.noise }, expected.notes, options);
        if (!first) {
          this._unclear(events, p);
          continue;
        }
        if (expected.notes.length > 1 && (first.heard.some(n => expected.notes.includes(n)) ||
            this._leadingOctave(first, strike, p.pre, expected, options))) {
          p.step = expected;
          p.chord = {
            seen: new Set(), masked: new Set(), gaps: new Set(), faint: new Set(),
            wrong: new Set(), previous: [],
          };
          if (!this._chord(events, p, first)) keep.push(p);
          continue;
        }
        if (first.verdict === 'right') { this._emit(events, p, first); continue; }
        if (!this.targetAt && p.s - this.lastRightStrike < QUICK_S) continue;      // too soon after an accepted strike to call it wrong
        p.stage = 2; p.first = first; p.step = expected;
        keep.push(p);
        continue;
      }

      if (this.count < strike + at(LOOK2_S) + this.sliceLen) { keep.push(p); continue; }
      if (expected !== p.step) continue;                    // the session has moved on
      const second = this._slice(strike + at(LOOK2_S), this.sliceLen);
      if (!second) continue;
      const later = spectrum(second, this.rate);
      const persisting = checkStep({ now: p.now, pre: p.pre, later, noise: this.noise }, expected.notes, options);
      if (!persisting) {
        this._unclear(events, p);
        continue;
      }
      const lateLook = checkStep({ now: later, pre: p.pre, noise: this.noise }, expected.notes, options);
      const missing = p.first.missing.filter((note) => !lateLook || lateLook.missing.includes(note) || lateLook.unchecked.includes(note));
      // A second attack outside the first window may be a retry. Do not
      // fold it into the missed note and then discard its own verdict.
      const separate = !this.targetAt && this.pending.some((q) =>
        q.s >= p.s + LOOK1_S + SLICE_S && q.s < p.s + LOOK2_S + SLICE_S);
      const absent = separate ? p.first.missing : missing;
      const lateNotes = p.first.missing.filter((n) => !absent.includes(n) && lateLook?.heard.includes(n));
      const heard = [...new Set([...persisting.heard, ...lateNotes])].sort((a, b) => a - b);
      const wrong = persisting.wrong;
      if (absent.length && !heard.length) {
        this._unclear(events, p);
        continue;
      }
      this._emit(events, p, { verdict: absent.length === 0 && wrong.length === 0 ? 'right' : 'wrong',
                              heard, missing: absent, wrong, unchecked: p.first.unchecked });
    }
    this.pending = keep;
  }

  // A gap can split the first hand's pitch into two peaks and leave
  // only its octave recognisable. A clean earlier window lets us wait
  // for the second hand. It adds nothing to the set of heard keys.
  _leadingOctave(first, strike, pre, expected, options) {
    if (this.targetAt || first.heard.length !== 1) return false;
    const key = first.heard[0] - 12;
    if (!expected.notes.includes(key)) return false;
    const start = this._slice(strike + Math.round(.020 * this.rate), this.sliceLen);
    if (!start) return false;
    const early = checkStep({ now: spectrum(start, this.rate), pre, noise: this.noise }, expected.notes, options);
    return early && !early.wrong.length && early.heard.length === 1 && early.heard[0] === key &&
      !early.faint.includes(key) && !early.unchecked.includes(key);
  }

  // Collect evidence for one written chord over overlapping keystrokes.
  // The pre-strike spectrum stays fixed so the first hand can fade before
  // the other arrives. A note already ringing before both is not a hit.
  _chord(events, p, look, boundary) {
    const { notes, hands } = p.step;
    const c = p.chord;
    if (look) {
      for (const n of look.unchecked) c.masked.add(n);
      // A late bass note can mask a gap that was audible while only
      // the treble was playing. Conversely, when the bass came first,
      // check for a change at the covered pitches as the treble enters.
      for (const hand of hands ?? []) {
        if (hand.some(n => c.seen.has(n)) || !hand.some(n => look.heard.includes(n))) continue;
        for (const n of hand) {
          if (look.missing.includes(n) || look.unchanged.includes(n)) c.gaps.add(n);
        }
      }
      for (const n of look.heard) {
        if (!this.targetAt && p.stage < 3 && look.faint.includes(n) && !c.faint.has(n)) {
          c.faint.add(n);
          continue;
        }
        if (notes.includes(n) && !look.unchecked.includes(n) && !look.missing.includes(n)) c.seen.add(n);
      }
    }
    const unchecked = notes.filter(n => c.masked.has(n) && !c.seen.has(n));
    const missing = notes.filter(n => !c.seen.has(n) && !c.masked.has(n));
    // Short, noisy attack transients can look like neighbouring keys.
    // Confirm an extra in a second window before counting it.
    const extra = (look?.wrong ?? []).filter(n => !notes.includes(n));
    for (const n of extra) if (c.previous.includes(n)) c.wrong.add(n);
    c.previous = extra;
    const overlap = hands?.some(group => group.length && group.every(n => unchecked.includes(n))) ||
      unchecked.some(n => c.gaps.has(n));
    // If both hands arrived, one more look can clear individual grey
    // notes, provided a new strike does not interrupt that look.
    const pending = missing.length || overlap || extra.length;
    if (!pending && p.stage === 1 && unchecked.length) {
      c.provisional = { verdict: 'right', heard: [...c.seen].sort((a, b) => a - b), missing, wrong: [], unchecked };
    }
    const more = this.targetAt ? p.stage === 1 && this.targetAt(p.s + LOOK2_S + SLICE_S) === p.step
      : p.stage < 3;
    if ((pending || (p.stage === 1 && c.provisional)) && more && !c.wrong.size) {
      p.stage++;
      return false;
    }
    if (p.stage === 3 || this.targetAt) for (const n of extra) c.wrong.add(n);
    const wrong = [...c.wrong].sort((a, b) => a - b);
    const heard = [...c.seen, ...wrong].sort((a, b) => a - b);
    // When a whole hand is indistinguishable from the other hand's
    // harmonics, ask for a slightly spread retry without adding an error.
    if (!this.targetAt && overlap && !missing.length && !wrong.length) {
      events.push({ type: 'overlap', strike: p.s, heard, ...boundary });
      this.settledUntil = p.s + LAST_CHORD_S;
      this.lastPitchStrike = this.settledUntil;
    } else {
      this._emit(events, p, { verdict: missing.length || wrong.length ? 'wrong' : 'right',
        heard, missing, wrong, unchecked, ...boundary });
    }
    return true;
  }

  _unclear(events, p) {
    if (p.s - this.lastPitchStrike >= RELEASE_S) events.push({ type: 'unclear', strike: p.s });
  }

  _emit(events, p, verdict) {
    if (verdict.verdict === 'right') this.lastRightStrike = p.s;
    const end = p.stage === 2 && verdict.verdict === 'right' ? LOOK2_S : LOOK1_S;
    this.settledStep = p.step;
    this.settledUntil = p.s + (p.chord && p.stage > 1 ? LAST_CHORD_S : end + SLICE_S);
    // Give the second hand the same release grace as the first. Its
    // release should never erase the chord just shown in the readout.
    if (verdict.heard.length) this.lastPitchStrike = p.chord ? this.settledUntil : p.s;
    events.push({ type: 'verdict', t: this.count / this.rate, strike: p.s, ...verdict });
  }
}
