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
    this.steps = steps;
    this.hand = hand;
    this.cleanTarget = cleanTarget;
    this.clean = new Set(cleanBars);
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

  /** The looped bar and its count of clean passes in a row: { bar, clean, target }, or null. */
  get loop() { return this.looping ? { ...this.looping, target: this.cleanTarget } : null; }

  /** Choose a hand. The current bar starts again; after the end of the piece, the piece does. */
  setHand(hand) {
    const first = this.pos < 0 ? 0 : this.steps.findIndex((s) => s.bar === this.steps[this.pos].bar);
    if (hand !== this.hand) this.clean.clear();
    this.hand = hand;
    this.slipped = false;
    this.resting = false;
    this.stale = false;             // the view clears its marks when the hand changes
    this.pos = this._from(first);
    if (this.looping) this.looping = this._barStart(this.looping.bar) < 0 ? null : { bar: this.looping.bar, clean: 0 };
  }

  /** Loop a bar from its first step, or pass null to stop looping. A bar the hand does not play is ignored. */
  setLoop(bar) {
    if (bar === null) { this.looping = null; return; }
    const start = this._barStart(bar);
    if (start < 0) return;
    this.looping = { bar, clean: 0 };
    this.slipped = false;
    this.resting = false;
    this.pos = start;
  }

  /**
   * Take the listener's verdict for the current step.
   * Returns { marks: [{ key, state }], moved, clearBar, clearAll, loopCleared, finished, ignored }.
   *   state     'right' | 'unchecked' | 'wrong' | 'none' ('none' clears a red left by an earlier try)
   *   clearAll  take every mark away first: a new time through the piece has begun
   *   finished  this verdict ended the piece. The session is back at the top, waiting to be started again
   *   ignored   the verdict changed nothing
   */
  onVerdict(verdict) {
    const result = { marks: [], moved: false, clearBar: null, clearAll: false, loopCleared: false, finished: false, ignored: false };
    // After the end, only a right first step starts the piece again. A stray sound must not turn a finished piece red.
    if (this.pos < 0 || (this.resting && verdict.verdict !== 'right')) {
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

    result.marks = mine.map((n) => ({ key: n.key, state: verdict.unchecked.includes(n.midi) ? 'unchecked' : 'right' }));
    result.moved = true;
    let next = this._from(this.pos + 1);
    if (next < 0 || this.steps[next].bar !== step.bar) {      // that was the last step of the bar
      const cleanPass = !this.slipped;
      this.slipped = false;
      if (cleanPass) this.clean.add(step.bar);
      if (this.looping && this.looping.bar === step.bar) {
        this.looping.clean = cleanPass ? this.looping.clean + 1 : 0;
        if (this.looping.clean >= this.cleanTarget) {
          this.looping = null;
          result.loopCleared = true;
        } else {
          next = this._barStart(step.bar);
          result.clearBar = step.bar;
        }
      }
    }
    if (next < 0) {                                           // the end of the piece: back to the top, and wait there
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

  /** First position in `bar` with a note for the chosen hand, or -1. */
  _barStart(bar) {
    return this.steps.findIndex((s) => s.bar === bar && this._mine(s).length > 0);
  }
}
