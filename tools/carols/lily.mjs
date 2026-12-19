// Reads one voice of a LilyPond score: the small part of the language that the carol book uses.
// Anything it does not know stops it with an error, so a note is never dropped in silence.

export const WHOLE = 192;                        // ticks in a whole note

const STEPS = 'CDEFGAB';
const SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const ALTERS = { '': 0, is: 1, isis: 2, es: -1, eses: -2 };
const NAME = /(as(?![a-z])|es(?![a-z])|[a-g](?:isis|eses|is|es)?(?![a-z])|[rsR](?![a-z]))([',]*)[!?]*/y;
const LENGTH = /(\d+)?(\.*)((?:\*\d+(?:\/\d+)?)*)/y;
const TO_END_OF_LINE = new Set(['tempo', 'override', 'set', 'unset', 'revert', 'mark', 'key', 'time', 'clef']);

/**
 * Parse `\relative c' { ... }`.
 * unfold: write a repeated passage out twice. Pass false when the repeat only stands for the verses of a song.
 * Returns { events, checks, partial, length }, with times in ticks.
 *   events   [{ kind: 'note' | 'rest' | 'skip', at, dur, tied, pitches: [{ step, alter, octave, midi }], cue? }]
 *            cue marks a note printed small: one that only some verses of the words need
 *   checks   where the bar checks ("|") fall
 *   partial  the length of the pickup, or null
 */
export function parseVoice(source, { unfold = true } = {}) {
  const text = source.replace(/%.*$/gm, '');
  const head = /\\relative\s+(as|es|[a-g](?:isis|eses|is|es)?)([',]*)\s*\{/.exec(text);
  if (!head) throw new Error('a voice must start with \\relative and a pitch');
  let i = head.index + head[0].length;
  let ref = place(head[1], head[2], null);
  let last = WHOLE / 4;                          // the length a note takes when it gives none
  let at = 0;
  let partial = null;
  let small = false;                             // between \teeny and \normalsize
  const events = [];
  const checks = [];

  /** The octave of a note name read after `from`, with its marks applied. */
  function place(name, marks, from) {
    const letter = name === 'as' ? 'a' : name === 'es' ? 'e' : name[0];
    const suffix = name === 'as' || name === 'es' ? 'es' : name.slice(1);
    const index = STEPS.indexOf(letter.toUpperCase());
    let octave = 3;                              // LilyPond's plain c is the C below middle C
    if (from) {
      octave = from.octave;
      if (index - from.index > 3) octave -= 1;
      else if (index - from.index < -3) octave += 1;
    }
    for (const mark of marks) octave += mark === "'" ? 1 : -1;
    const alter = ALTERS[suffix];
    return { index, octave, pitch: { step: STEPS[index], alter, octave, midi: 12 * (octave + 1) + SEMITONES[index] + alter } };
  }

  function fail(what) {
    const line = text.slice(0, i).split('\n').length;
    throw new Error(`${what} "${text.slice(i, i + 16).replace(/\s+/g, ' ')}" (line ${line} of the voice)`);
  }

  const skipSpace = () => { while (i < text.length && /\s/.test(text[i])) i++; };
  const skipLine = () => { while (i < text.length && text[i] !== '\n') i++; };
  function skipString() {
    i++;
    while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1;
    i++;
  }
  function skipBraces() {
    let depth = 0;
    do {
      if (text[i] === '{') depth++;
      else if (text[i] === '}') depth--;
      i++;
    } while (depth > 0 && i < text.length);
  }
  function skipScheme() {
    i++;                                         // the #
    if (text[i] === "'") i++;
    if (text[i] === '(') {
      let depth = 0;
      do {
        if (text[i] === '(') depth++;
        else if (text[i] === ')') depth--;
        i++;
      } while (depth > 0 && i < text.length);
    } else if (text[i] === '"') skipString();
    else while (i < text.length && !/\s/.test(text[i])) i++;
  }
  /** Pass over what follows \markup: commands, then one string or one braced block. */
  function skipMarkup() {
    for (;;) {
      skipSpace();
      if (text[i] === '\\') { i++; while (/[A-Za-z-]/.test(text[i] ?? '')) i++; }
      else if (text[i] === '#') skipScheme();
      else if (text[i] === '{') { skipBraces(); return; }
      else if (text[i] === '"') { skipString(); return; }
      else return;
    }
  }

  /** A written length at the cursor, in ticks. A note that gives none takes the one before. */
  function length(scale) {
    const spaced = /[ \t]+(?=\d)/y;                // the book now and then writes "bes 2" for "bes2"
    spaced.lastIndex = i;
    i += spaced.exec(text)?.[0].length ?? 0;
    LENGTH.lastIndex = i;
    const [all, number, dots, multipliers] = LENGTH.exec(text);
    i += all.length;
    if (number) {
      let ticks = WHOLE / Number(number);
      let dot = ticks;
      for (let d = 0; d < dots.length; d++) { dot /= 2; ticks += dot; }
      for (const [, n, m] of multipliers.matchAll(/\*(\d+)(?:\/(\d+))?/g)) ticks = ticks * Number(n) / Number(m ?? 1);
      last = ticks;
    }
    const ticks = last * scale[0] / scale[1];
    if (!Number.isInteger(ticks)) fail('a length that does not fit the grid before');
    return ticks;
  }

  function add(kind, pitches, dur) {
    events.push({ kind, at, dur, tied: false, pitches, ...(small && kind === 'note' ? { cue: true } : {}) });
    at += dur;
  }

  /** Read events up to the brace that closes this block. */
  function block(scale) {
    while (step(scale) !== 'end');
  }

  /**
   * << music spacers >>: the book sets spacers beside a note to place a pause sign. Only the music counts.
   * The music is the first thing inside, a braced passage or a single note.
   */
  function together(scale) {
    let music = false;                           // the first line of music has been read
    for (;;) {
      skipSpace();
      if (i >= text.length) fail('<< is never closed near');
      if (text.startsWith('>>', i)) { i += 2; return; }
      if (text.startsWith('\\\\', i)) { i += 2; continue; }
      const keep = { at, last, ref, events: events.length, checks: checks.length };
      if (text[i] === '{') { i++; block(scale); } else if (step(scale) === 'end') fail('a stray closing brace before');
      if (events.length === keep.events) continue;           // a command or a slur mark: nothing to place
      if (!music) { music = true; continue; }
      const beside = events.splice(keep.events);
      checks.length = keep.checks;
      ({ at, last, ref } = keep);
      if (beside.some((e) => e.kind !== 'skip')) fail('two lines of music at once in one voice, before');
    }
  }

  /** Read one thing at the cursor. Returns 'end' at the brace that closes the block. */
  function step(scale) {
    skipSpace();
    if (i >= text.length) fail('the voice ends without its closing brace near');
    const c = text[i];
    if (c === '}') { i++; return 'end'; }
    if (c === '|') { checks.push(at); i++; return 'mark'; }
    if (c === '~') { if (events.length > 0) events[events.length - 1].tied = true; i++; return 'mark'; }
    if ('()[]'.includes(c)) { i++; return 'mark'; }
    if (c === '"') { skipString(); return 'mark'; }
    if (c === '#') { skipScheme(); return 'mark'; }
    if (c === '^' || c === '_') { i++; return 'mark'; }
    if (c === '-' && /[.>^_+!-]/.test(text[i + 1] ?? '')) { i += 2; return 'mark'; }
    if (c === '-' && /["\\]/.test(text[i + 1] ?? '')) { i++; return 'mark'; }
    if (c === '<' && text[i + 1] === '<') { i += 2; together(scale); return 'music'; }
    if (c === '<') {
      i++;
      const pitches = [];
      let inChord = ref;
      for (;;) {
        skipSpace();
        if (text[i] === '>') { i++; break; }
        NAME.lastIndex = i;
        const m = NAME.exec(text);
        if (!m || 'rsR'.includes(m[1])) fail('in a chord, cannot read');
        i += m[0].length;
        inChord = place(m[1], m[2], inChord);
        if (pitches.length === 0) ref = inChord;
        pitches.push(inChord.pitch);
      }
      add('note', pitches, length(scale));
      return 'music';
    }
    if (c === '\\') {
      if ('<>!()[]'.includes(text[i + 1])) { i += 2; return 'mark'; }
      const word = /\\([A-Za-z]+)/y;
      word.lastIndex = i;
      const m = word.exec(text);
      if (!m) fail('cannot read');
      i += m[0].length;
      const name = m[1];
      if (TO_END_OF_LINE.has(name)) skipLine();
    else if (name === 'teeny' || name === 'normalsize') small = name === 'teeny';
      else if (name === 'markup') skipMarkup();
      else if (name === 'bar') { skipSpace(); if (text[i] === '"') skipString(); }
      else if (name === 'partial') {
        skipSpace();
        const before = last;
        const ticks = length([1, 1]);
        last = before;                         // the length of a pickup is not the length of a note
        if (at === 0 && partial === null) partial = ticks;
      } else if (name === 'repeat') {
        const count = /\s*(volta|unfold)\s+(\d+)\s*\{/y;
        count.lastIndex = i;
        const r = count.exec(text);
        if (!r) fail('after \\repeat, cannot read');
        i += r[0].length;
        const firstEvent = events.length, firstCheck = checks.length, start = at;
        block(scale);
        const span = at - start;
        const body = events.slice(firstEvent), bodyChecks = checks.slice(firstCheck);
        const passes = r[1] === 'unfold' || unfold ? Number(r[2]) : 1;     // "unfold" is the music itself, twice
        for (let pass = 1; pass < passes; pass++) {
          for (const e of body) events.push({ ...e, at: e.at + pass * span });
          for (const check of bodyChecks) checks.push(check + pass * span);
          at += span;
        }
      } else if (name === 'times' || name === 'tuplet') {
        const fraction = /\s*(\d+)\/(\d+)\s*\{/y;
        fraction.lastIndex = i;
        const f = fraction.exec(text);
        if (!f) fail(`after \\${name}, cannot read`);
        i += f[0].length;
        const [n, d] = name === 'times' ? [Number(f[1]), Number(f[2])] : [Number(f[2]), Number(f[1])];
        block([scale[0] * n, scale[1] * d]);
      } else if (name === 'alternative' || name === 'new' || name === 'context' || name === 'transpose') {
        i -= m[0].length;
        fail('this part of the language is not supported:');
      }
      return 'mark';                           // any other command changes how the music looks, not what it is
    }
    NAME.lastIndex = i;
    const m = NAME.exec(text);
    if (!m) fail('cannot read');
    i += m[0].length;
    if (m[1] === 'r' || m[1] === 'R') { add('rest', [], length(scale)); return 'music'; }
    if (m[1] === 's') { add('skip', [], length(scale)); return 'music'; }
    ref = place(m[1], m[2], ref);
    const dur = length(scale);
    if (text.startsWith('\\rest', i)) { i += 5; add('rest', [], dur); } else add('note', [ref.pitch], dur);
    return 'music';
  }

  block([1, 1]);
  return { events, checks, partial, length: at };
}
