// Strike detection and verdict timing over a stream of sample blocks.
// Pure JavaScript: the same class runs live from the microphone and in tests from recordings.
import { fftMag } from './fft.js';
import { spectrum, noiseProfile } from './spectrum.js';
import { checkStep } from './check.js';

const SLICE_S = 0.139;     // length of each look at the sound
const LOOK1_S = 0.060;     // the first look starts this long after the strike
const LOOK2_S = 0.200;     // the second look, for late notes and to see whether a wrong note is still there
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

  /** The step to listen for: { notes: number[], sounding: number[] }, or null to idle. */
  expect(step) {
    this.expected = step ? { notes: [...step.notes], sounding: [...(step.sounding ?? [])] } : null;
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

      if (p.stage === 1) {
        if (this.count < strike + at(LOOK1_S) + this.sliceLen) { keep.push(p); continue; }
        if (!expected) continue;
        if (!this.targetAt && p.s < this.settledUntil) continue;                  // began inside sound already judged: a late note of that strike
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

  _unclear(events, p) {
    if (p.s - this.lastPitchStrike >= RELEASE_S) events.push({ type: 'unclear', strike: p.s });
  }

  _emit(events, p, verdict) {
    if (verdict.heard.length) this.lastPitchStrike = p.s;
    if (verdict.verdict === 'right') this.lastRightStrike = p.s;
    this.settledUntil = p.s + (p.stage === 2 && verdict.verdict === 'right' ? LOOK2_S : LOOK1_S) + SLICE_S;
    events.push({ type: 'verdict', t: this.count / this.rate, strike: p.s, ...verdict });
  }
}
