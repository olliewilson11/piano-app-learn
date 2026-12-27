// Wait-mode practice: which step comes next, which hand is practised, looping one bar,
// and which bars were played clean. No sound and no drawing here: verdicts in, marks out.

const STAFF = { right: 0, left: 1 };
const ascending = (list) => [...new Set(list)].sort((a, b) => a - b);

export class Session {
  /**
   * steps: Step[] from the score model. hand: 'right' | 'left' | 'both'.
   * cleanTarget: clean passes in a row that clear a loop. cleanBars: bars already clean from an earlier visit.
   */
  constructor(steps, { hand = 'both', cleanTarget = 3, cleanBars = [] } = {}) {
    this.clearPhrase();
    this.steps = steps;
    this.hand = hand;
    this.cleanTarget = cleanTarget;
    this.clean = new Set(cleanBars);
    // A repeat brings a bar round again. Each time a bar is played is a visit of its own, numbered in playing order.
    this.visits = [];
    steps.forEach((step, i) => {
      const before = steps[i - 1];
      this.visits.push(i === 0 ? 0 : this.visits[i - 1] + (step.bar !== before.bar || step.t <= before.t ? 1 : 0));
    });
    this.toCheck = new Set();       // omitted positions to verify before finishing a guided lesson
    this.checking = false;
    this.looping = null;            // { bar, clean } while a bar is looped
    this.slipped = false;           // a wrong verdict since this pass of the bar began
    this.resting = false;           // the piece was just finished: waiting at the top to be started again
    this.stale = false;             // the marks of the finished time through are still on the screen
    this.pos = this._from(0);       // position in steps, -1 when the chosen hand has nothing to play
  }

  /** What the listener should wait for: { index, notes, sounding }, or null when the chosen hand has nothing to play. */
  get current() {
    if (this.pos < 0) return null;
    const step = this.steps[this.pos];
    const notes = ascending(this._mine(step).map((n) => n.midi));
    // Notes of the other hand may be played along, so they count as sounding and are never called wrong.
    const others = step.notes.filter((n) => !this._isMine(n)).map((n) => n.midi);
    const sounding = ascending([...step.sounding, ...others]).filter((midi) => !notes.includes(midi));
    return { index: step.index, notes, sounding };
  }

  /** Bars passed without a wrong verdict, in the hand now chosen. */
  get cleanBars() { return ascending([...this.clean]); }

  /** How many bars the chosen hand has notes in. A repeated bar counts once. */
  get bars() { return new Set(this.steps.filter((s) => this._mine(s).length > 0).map((s) => s.bar)).size; }

  /** Every step of the bar the marker is in, for this time through it only. */
  get barSteps() {
    if (this.pos < 0) return [];
    return this.steps.filter((_, i) => this.visits[i] === this.visits[this.pos]);
  }

  /** The looped bar and its count of clean passes in a row: { bar, clean, target }, or null. */
  get loop() { return this.looping ? { ...this.looping, target: this.cleanTarget } : null; }

  /** Choose a hand. The current bar starts again; after the end of the piece, the piece does. */
  setHand(hand) {
    this.clearPhrase();
    this.toCheck.clear();
    this.checking = false;
    const first = this.pos < 0 ? 0 : this.visits.indexOf(this.visits[this.pos]);
    if (hand !== this.hand) this.clean.clear();
    this.hand = hand;
    this.slipped = false;
    this.resting = false;
    this.stale = false;             // the view clears its marks when the hand changes
    this.pos = this._from(first);
    if (this.looping) this.looping = this._barStart(this.looping.bar) < 0 ? null : { bar: this.looping.bar, clean: 0 };
  }

  /**
   * Loop a bar from its first step, or pass null to stop looping. A bar the hand does not play is ignored.
   * A bar inside a repeat is looped in the time through nearest to where the player is.
   */
  setLoop(bar) {
    this.clearPhrase();
    if (bar === null) { this.looping = null; return; }
    const start = this._barStart(bar);
    if (start < 0) return;
    this.toCheck.clear();
    this.checking = false;
    this.looping = { bar, clean: 0 };
    this.slipped = false;
    this.resting = false;
    this.pos = start;
  }

  clearPhrase() { this.phrase = []; }

  // A single bad reading can leave the listener checking a previous bar.
  // Match an ordered suffix against nearby playable positions, including
  // repeats in both directions. Hold on an ambiguous pair and wait for
  // more context. Only the final, independently heard strike can be scored.
  followPhrase(event, checkLater = false) {
    const reset = () => { this.clearPhrase(); return null; };
    if (this.looping || this.checking || this.resting || this.pos < 0 ||
        event.verdict !== 'wrong' || event.decay || event.recovered || event.extra || event.octave ||
        !Number.isFinite(event.strike) || !event.heard?.length || event.unchecked?.length) return reset();
    const heard = ascending(event.heard);
    if (event.wrong.some(n => !heard.includes(n)) ||
        (event.advice && ascending(event.advice.heard).join() !== heard.join())) return reset();
    const last = this.phrase.at(-1);
    if (last && (event.strike - last.event.strike < .18 || event.strike - last.event.strike > 2.5))
      this.clearPhrase();
    const pitches = event.positionNotes ?? heard;
    this.phrase.push({ event, id: pitches.join() });
    if (this.phrase.length > 5) this.phrase.shift();
    if (this.phrase.length < 2 || pitches.join() !== heard.join() ||
        heard.every(n => this.current.notes.includes(n))) return null;

    const nearby = [];
    const visit = this.visits[this.pos];
    for (let i = this.pos - 1; i >= 0 && this.visits[i] >= visit - 2 && nearby.length < 12; i--)
      if (this._mine(this.steps[i]).length) nearby.unshift(i);
    const here = nearby.length;
    for (let i = this.pos; i < this.steps.length && this.visits[i] <= visit + 2 && nearby.length <= here + 12; i++)
      if (this._mine(this.steps[i]).length) nearby.push(i);
    const ids = nearby.map(i => ascending(this._mine(this.steps[i]).map(n => n.midi)).join());
    for (let count = this.phrase.length; count >= 2; count--) {
      const trail = this.phrase.slice(-count);
      const distinct = new Set(trail.map(t => t.id)).size;
      if (distinct < 2) break;
      const ends = [];
      for (let start = 0; start <= ids.length - count; start++) {
        if (trail.every((t, i) => t.id === ids[start + i])) ends.push(start + count - 1);
      }
      if (!ends.length) continue;
      // Leave immediate one-step catches and nearby restarts to followMiss.
      const farther = ends.some(end => end - count + 1 > here + 1);
      if (ends.length !== 1 || count < 3 || distinct < 3)
        return farther ? { waiting: true } : null;
      const end = ends[0];
      if (end === here || (end > here && end - count + 1 <= here)) return null;
      const skipped = nearby.slice(here, end).map(i => {
        if (checkLater) this.toCheck.add(i);
        return { bar: this.steps[i].bar, keys: this._mine(this.steps[i]).map(n => n.key) };
      });
      const bar = this.steps[this.pos].bar;
      const displaced = end < here ? this._mine(this.steps[this.pos]).map(n => n.key) : [];
      this.pos = nearby[end];
      this.slipped = true;
      this.clearPhrase();
      return { skipped, bar, displaced, previous: trail.slice(0, -1).map(t => t.event) };
    }
    return null;
  }

  // An incomplete, ungraded mic reading is different from a wrong key.
  // It can anchor the next step only if that step has a distinct attack.
  partialChord(event) {
    if (this.looping || this.checking || this.resting || this.pos < 0 ||
        event.extra || event.octave || event.verdict || !Number.isFinite(event.strike)) return null;
    const heard = event.type === 'overlap' ? event.heard : event.partial;
    const { notes, index } = this.current;
    if (!heard?.length || notes.length < 2 || heard.some(n => !notes.includes(n))) return null;
    const missing = notes.filter(n => !heard.includes(n));
    const next = this._from(this.pos + 1);
    if (!missing.length || next < 0) return null;
    const target = ascending(this._mine(this.steps[next]).map(n => n.midi));
    if (target.every(n => notes.includes(n))) return null;
    return { index, strike: event.strike, missing, target, next };
  }

  followPartial(previous, now, checkLater) {
    if (!previous || this.looping || this.checking || this.resting || previous.index !== this.current?.index ||
        now.verdict !== 'wrong' || now.unchecked.length || now.decay || now.recovered || now.positionNotes ||
        !(now.strike - previous.strike >= .33 && now.strike - previous.strike <= 2.5)) return null;
    const { target, next } = previous;
    const exact = heard => heard?.length === target.length && target.every(n => heard.includes(n));
    if (!exact(now.heard) || (now.advice && !exact(now.advice.heard)) ||
        !now.wrong.length || now.wrong.some(n => !target.includes(n))) return null;
    const step = this.steps[this.pos];
    if (checkLater) this.toCheck.add(this.pos);
    this.slipped = this.visits[this.pos] === this.visits[next];
    this.pos = next;
    return { bar: step.bar, keys: this._mine(step).map(n => n.key) };
  }

  /**
   * A first miss has already been marked. If the next microphone strike
   * unambiguously belongs nearby, position the marker before grading it.
   * A normal retry always wins. Never search outside this hand or passage.
   */
  followMiss(previous, now, checkLater = false) {
    if (!this.slipped || this.looping || this.resting || this.checking || !previous ||
        now.verdict !== 'wrong' || previous.verdict !== 'wrong' || now.positionNotes || previous.positionNotes ||
        now.recovered || previous.recovered || now.decay || previous.decay ||
        !(now.strike > previous.strike && now.strike - previous.strike <= 2.5) ||
        !now.heard?.length || !previous.heard?.length || now.unchecked.length || previous.unchecked.length)
      return null;
    // Do not award a match if the detector also flagged a conflicting
    // pitch too far out of tune to identify in the readout.
    if ([previous, now].some((v) => v.wrong.some((n) => !v.heard.includes(n)))) return null;
    const matches = (pos, heard) => {
      if (pos < 0) return false;
      const notes = ascending(this._mine(this.steps[pos]).map((n) => n.midi));
      return notes.length === heard.length && notes.every((n, i) => n === heard[i]);
    };
    // Do not interpret a partial chord or a repeated key as a jump.
    const current = this.current.notes;
    if (now.heard.every((n) => current.includes(n)) || previous.heard.join() === now.heard.join()) return null;
    const next = this._from(this.pos + 1);
    const after = next < 0 ? -1 : this._from(next + 1);
    const ahead = matches(next, now.heard);
    const pair = matches(next, previous.heard) && matches(after, now.heard);
    const replays = [];
    // A restart needs two distinct notes in order, within the last six
    // playable steps of this bar or the previous bar.
    let second = this.pos;
    let count = 0;
    for (let i = this.pos - 1; i >= 0 && count < 6 && this.visits[this.pos] - this.visits[i] <= 1; i--) {
      if (!this._mine(this.steps[i]).length) continue;
      if (second !== this.pos && matches(i, previous.heard) && matches(second, now.heard)) replays.push(second);
      second = i;
      count++;
    }
    if (Number(ahead) + Number(pair) + replays.length !== 1) return null;
    const from = this.pos;
    if (replays.length) {
      this.pos = replays[0];
      // The replay is only a fragment. It cannot earn a clean bar.
      this.slipped = true;
      return 'replay';
    }
    if (checkLater) this.toCheck.add(from);
    this.pos = next;
    this.slipped = this.visits[from] === this.visits[next];
    // "pair" means the mic missed an attack entirely and the following
    // two strikes match the next two steps. Both must be graded in order.
    return pair ? 'pair' : 'ahead';
  }

  /**
   * Take the listener's verdict for the current step.
   * Returns { marks: [{ key, state }], moved, clearBars, clearAll, loopCleared, finished, ignored }.
   *   state     'right' | 'unchecked' | 'wrong' | 'none' ('none' clears a red left by an earlier try)
   *   clearBars bars to take the marks from: a looped bar starting again, or bars a repeat is about to play again
   *   clearAll  take every mark away first: a new time through the piece has begun
   *   finished  this verdict ended the piece. The session is back at the top, waiting to be started again
   *   ignored   the verdict changed nothing
   */
  onVerdict(verdict) {
    const result = { marks: [], moved: false, clearBars: [], clearAll: false, loopCleared: false, finished: false, ignored: false };
    // After the end, only a right first step starts the piece again. A stray sound must not turn a finished piece red.
    if (this.pos < 0 || (this.resting && verdict.verdict !== 'right')) {
      result.ignored = true;
      return result;
    }
    // A sound without a single verified target cannot advance or earn a clean pass.
    if (verdict.verdict === 'right' && this.current.notes.every((n) => verdict.unchecked.includes(n))) {
      result.ignored = true;
      return result;
    }
    result.clearAll = this.stale;
    this.resting = false;
    this.stale = false;
    const step = this.steps[this.pos];
    const mine = this._mine(step);

    if (verdict.verdict !== 'right') {
      result.marks = mine.map((n) => ({ key: n.key, state: verdict.missing.includes(n.midi) ? 'wrong' : 'none' }));
      this.slipped = true;
      if (this.looping) this.looping.clean = 0;
      return result;
    }

    this.clearPhrase();
    result.marks = mine.map((n) => ({ key: n.key, state: verdict.unchecked.includes(n.midi) ? 'unchecked' : 'right' }));
    result.moved = true;
    this.toCheck.delete(this.pos);
    const visit = this.visits[this.pos];
    let next = this.checking ? -1 : this._from(this.pos + 1);
    if (!this.checking && (next < 0 || this.visits[next] !== visit)) {            // that was the last step of the bar, this time through
      const cleanPass = !this.slipped;
      this.slipped = false;
      if (cleanPass) this.clean.add(step.bar);
      let again = false;
      if (this.looping && this.looping.bar === step.bar) {
        this.looping.clean = cleanPass ? this.looping.clean + 1 : 0;
        if (this.looping.clean >= this.cleanTarget) {
          this.looping = null;
          result.loopCleared = true;
        } else {
          again = true;
          next = this._visitStart(visit);
          result.clearBars = [step.bar];
        }
      }
      // A repeat sign sends the music back: the bars about to be played again start with a clean sheet.
      if (!again && next >= 0 && this.steps[next].bar <= step.bar) result.clearBars = this._barsFrom(next, step.bar);
    }
    if (next < 0 && this.toCheck.size) {
      this.checking = true;
      this.slipped = true;
      next = this.toCheck.values().next().value;
    } else if (next < 0) {
      this.checking = false;
      this.slipped = false;
      result.finished = true;
      this.resting = true;
      this.stale = true;
      next = this._from(0);
    }
    this.pos = next;
    return result;
  }

  _isMine(note) { return this.hand === 'both' || note.staff === STAFF[this.hand]; }
  _mine(step) { return step.notes.filter((n) => this._isMine(n)); }

  /** First position at or after `from` with a note for the chosen hand, or -1. */
  _from(from) {
    for (let i = from; i < this.steps.length; i++) if (this._mine(this.steps[i]).length > 0) return i;
    return -1;
  }

  /** First position in one visit of a bar with a note for the chosen hand, or -1. */
  _visitStart(visit) {
    for (let i = this.visits.indexOf(visit); i >= 0 && this.visits[i] === visit; i++) {
      if (this._mine(this.steps[i]).length > 0) return i;
    }
    return -1;
  }

  /**
   * Where to start `bar`: its first position with a note for the chosen hand, or -1.
   * A repeated bar has several visits: the one nearest to where the player is now is taken, the earlier on a tie.
   */
  _barStart(bar) {
    const here = this.pos < 0 ? 0 : this.visits[this.pos];
    let best = -1;
    for (let i = 0; i < this.steps.length; i++) {
      if (this.steps[i].bar !== bar || this.visits[i] === this.visits[i - 1]) continue;     // not the start of a visit
      const start = this._visitStart(this.visits[i]);
      if (start >= 0 && (best < 0 || Math.abs(this.visits[i] - here) < Math.abs(this.visits[best] - here))) best = start;
    }
    return best;
  }

  /** The bars played from position `from` until the music moves on past bar `last`. */
  _barsFrom(from, last) {
    const bars = [];
    for (let i = from; i < this.steps.length && this.steps[i].bar <= last; i++) bars.push(this.steps[i].bar);
    return ascending(bars);
  }
}
