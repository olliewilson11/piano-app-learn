// Writes a carol read by book.mjs as MusicXML, in one of three steps:
//   'tune'  the soprano alone, on one staff
//   'bass'  the soprano over the bass, on two staves
//   'full'  all four parts, two to a staff, as a hymn is played on the piano
import { WHOLE } from './lily.mjs';
import { barlines } from './book.mjs';

const QUARTER = WHOLE / 4;
const STEPS = 'CDEFGAB';
const SEMITONES = [0, 2, 4, 5, 7, 9, 11];
const TYPES = [['whole', WHOLE], ['half', WHOLE / 2], ['quarter', WHOLE / 4], ['eighth', WHOLE / 8], ['16th', WHOLE / 16], ['32nd', WHOLE / 32]];
// The major key for each count of sharps (or, below zero, flats): its tonic as [step, alter].
const TONICS = { '-7': ['C', -1], '-6': ['G', -1], '-5': ['D', -1], '-4': ['A', -1], '-3': ['E', -1], '-2': ['B', -1], '-1': ['F', 0],
                 0: ['C', 0], 1: ['G', 0], 2: ['D', 0], 3: ['A', 0], 4: ['E', 0], 5: ['B', 0], 6: ['F', 1], 7: ['C', 1] };
const LEVELS = {
  tune: [{ voice: 'S', number: 1, staff: 1, pick: 'top' }],
  bass: [{ voice: 'S', number: 1, staff: 1, pick: 'top' }, { voice: 'B', number: 5, staff: 2, pick: 'bottom' }],
  full: [{ voice: 'S', number: 1, staff: 1, stem: 'up' }, { voice: 'A', number: 2, staff: 1, stem: 'down' },
         { voice: 'T', number: 5, staff: 2, stem: 'up' }, { voice: 'B', number: 6, staff: 2, stem: 'down' }],
};

function movePitch({ step, alter, octave, midi }, steps, semitones) {
  const index = STEPS.indexOf(step) + steps;
  const letter = ((index % 7) + 7) % 7;
  const newOctave = octave + Math.floor(index / 7);
  const newMidi = midi + semitones;
  return { step: STEPS[letter], alter: newMidi - (12 * (newOctave + 1) + SEMITONES[letter]), octave: newOctave, midi: newMidi };
}

/** Move a carol by an interval: so many note names and so many semitones, up or down. */
export function transpose(carol, { steps, semitones }) {
  const [step, alter] = TONICS[carol.key.fifths];           // the major key with this signature: a minor key moves with it
  const tonic = movePitch({ step, alter, octave: 4, midi: 60 + SEMITONES[STEPS.indexOf(step)] + alter }, steps, semitones);
  const fifths = Object.keys(TONICS).map(Number).find((f) => TONICS[f][0] === tonic.step && TONICS[f][1] === tonic.alter);
  if (fifths === undefined) throw new Error('that interval leads to a key with more than seven sharps or flats');
  const voices = {};
  for (const [voice, events] of Object.entries(carol.voices)) {
    voices[voice] = events.map((e) => ({ ...e, pitches: e.pitches.map((p) => movePitch(p, steps, semitones)) }));
  }
  return { ...carol, key: { ...carol.key, fifths }, voices };
}

/** A length in ticks as note values: [{ type, dots, ticks }], largest first. Most lengths are one value. */
function values(ticks) {
  const out = [];
  let left = ticks;
  while (left > 0) {
    let best = null;
    for (const [type, base] of TYPES) {
      for (const [dots, factor] of [[2, 1.75], [1, 1.5], [0, 1]]) {
        if (base * factor <= left && Number.isInteger(base * factor) && (!best || base * factor > best.ticks)) best = { type, dots, ticks: base * factor };
      }
    }
    if (!best) throw new Error(`a length of ${ticks} ticks cannot be written in note values`);
    out.push(best);
    left -= best.ticks;
  }
  return out;
}

/** How long one beam group is: a beat, or three eighths in a compound metre. */
function beat([beats, unit]) {
  return unit === 8 && beats % 3 === 0 ? 3 * WHOLE / 8 : WHOLE / unit;
}

/** Give the notes of one voice in one bar their beams: notes shorter than a quarter that share a beat. */
function beam(items, barStart, time) {
  const group = beat(time);
  const level = (item) => (item.kind === 'note' && item.value.ticks < QUARTER && item.first ? (item.value.type === 'eighth' ? 1 : item.value.type === '16th' ? 2 : 3) : 0);
  const mains = items.filter((item) => item.first !== false);         // chord members follow their first note
  let run = [];
  const close = () => {
    if (run.length > 1) {
      run.forEach((item, k) => {
        item.beams = [];
        for (let n = 1; n <= level(item); n++) {
          const before = k > 0 && level(run[k - 1]) >= n, after = k < run.length - 1 && level(run[k + 1]) >= n;
          item.beams.push([n, before && after ? 'continue' : after ? 'begin' : before ? 'end' : k === 0 ? 'forward hook' : 'backward hook']);
        }
      });
    }
    run = [];
  };
  for (const item of mains) {
    const sameBeat = run.length > 0 && Math.floor((item.at - barStart) / group) === Math.floor((run[0].at - barStart) / group);
    if (level(item) === 0 || !sameBeat) close();
    if (level(item) > 0) run.push(item);
  }
  close();
}

const esc = (text) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

/**
 * MusicXML for one step of a carol.
 * level: 'tune' | 'bass' | 'full'. title goes into the file as its work title.
 */
export function toMusicXml(carol, { title, level }) {
  const parts = LEVELS[level];
  if (!parts) throw new Error(`unknown level ${level}`);
  const staves = Math.max(...parts.map((p) => p.staff));
  const lines = barlines(carol);
  const starts = [0, ...lines];
  const ends = [...lines, carol.length];
  const out = [];
  out.push('<?xml version="1.0" encoding="UTF-8"?>');
  out.push('<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 4.0 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">');
  out.push('<score-partwise version="4.0">');
  out.push(`  <work><work-title>${esc(title)}</work-title></work>`);
  out.push('  <part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list>');
  out.push('  <part id="P1">');

  starts.forEach((start, m) => {
    const end = ends[m];
    const pickup = m === 0 && carol.partial > 0;
    out.push(`    <measure number="${carol.partial > 0 ? m : m + 1}"${pickup ? ' implicit="yes"' : ''}>`);
    if (m === 0) {
      const clefs = staves === 2
        ? '<staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef>'
        : '<clef><sign>G</sign><line>2</line></clef>';
      out.push(`      <attributes><divisions>${QUARTER}</divisions><key><fifths>${carol.key.fifths}</fifths></key>`
        + `<time><beats>${carol.time[0]}</beats><beat-type>${carol.time[1]}</beat-type></time>${clefs}</attributes>`);
    }
    // In the last bar of a tune with a pickup the bar is short. Beats are counted from where a full bar would start.
    const barStart = pickup ? end - carol.bar : start;
    parts.forEach((part, p) => {
      const alone = parts.filter((other) => other.staff === part.staff).length === 1;
      const items = [];
      let at = start;
      const fill = (until) => {                   // time the voice leaves empty
        if (until > at) items.push({ kind: alone ? 'rest' : 'skip', at, dur: until - at });
        at = Math.max(at, until);
      };
      const events = carol.voices[part.voice];
      for (const [k, event] of events.entries()) {
        if (event.at + event.dur <= start || event.at >= end) continue;
        // What runs over a barline is cut there. A note cut in two is tied across the barline.
        const from = Math.max(event.at, start), to = Math.min(event.at + event.dur, end);
        fill(from);
        const kind = event.kind === 'skip' && alone ? 'rest' : event.kind;
        let pitches = event.pitches;
        if (kind === 'note' && part.pick) {
          const sorted = [...pitches].sort((a, b) => a.midi - b.midi);
          pitches = [part.pick === 'top' ? sorted[sorted.length - 1] : sorted[0]];
        }
        const tiedFromBefore = k > 0 && events[k - 1].tied && events[k - 1].kind === 'note';
        items.push({
          kind, at: from, dur: to - from, pitches,
          tied: kind === 'note' && (to < event.at + event.dur || event.tied),
          stop: kind === 'note' && (from > event.at || tiedFromBefore),
        });
        at = to;
      }
      fill(end);

      // One <note> for each written value and each note of a chord.
      const written = [];
      for (const item of items) {
        if (item.kind === 'skip') { written.push(item); continue; }
        const parts_ = values(item.dur);
        let offset = item.at;
        parts_.forEach((value, v) => {
          const lastPart = v === parts_.length - 1;
          (item.kind === 'note' ? item.pitches : [null]).forEach((pitch, c) => {
            written.push({
              kind: item.kind, at: offset, value, pitch, first: c === 0,
              start: item.kind === 'note' && (item.tied || !lastPart), stop: item.kind === 'note' && (item.stop || v > 0),
            });
          });
          offset += value.ticks;
        });
      }
      beam(written, barStart, carol.time);

      if (p > 0) out.push(`      <backup><duration>${end - start}</duration></backup>`);
      for (const w of written) {
        if (w.kind === 'skip') {
          out.push(`      <forward><duration>${w.dur}</duration><voice>${part.number}</voice><staff>${part.staff}</staff></forward>`);
          continue;
        }
        let note = '      <note>';
        if (w.kind === 'note' && !w.first) note += '<chord/>';
        note += w.kind === 'note'
          ? `<pitch><step>${w.pitch.step}</step>${w.pitch.alter ? `<alter>${w.pitch.alter}</alter>` : ''}<octave>${w.pitch.octave}</octave></pitch>`
          : '<rest/>';
        note += `<duration>${w.value.ticks}</duration>`;
        if (w.stop) note += '<tie type="stop"/>';
        if (w.start) note += '<tie type="start"/>';
        note += `<voice>${part.number}</voice><type>${w.value.type}</type>${'<dot/>'.repeat(w.value.dots)}`;
        if (w.kind === 'note' && part.stem) note += `<stem>${part.stem}</stem>`;
        if (staves === 2) note += `<staff>${part.staff}</staff>`;
        for (const [number, what] of w.beams ?? []) note += `<beam number="${number}">${what}</beam>`;
        if (w.stop || w.start) note += `<notations>${w.stop ? '<tied type="stop"/>' : ''}${w.start ? '<tied type="start"/>' : ''}</notations>`;
        out.push(note + '</note>');
      }
    });
    if (m === starts.length - 1) out.push('      <barline location="right"><bar-style>light-heavy</bar-style></barline>');
    out.push('    </measure>');
  });

  out.push('  </part>');
  out.push('</score-partwise>');
  return out.join('\n') + '\n';
}
