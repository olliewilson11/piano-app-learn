// Reads a carol from "A Collection of Christmas Carols" (Benjamin Bloomfield, public domain):
// its key, its metre and its four voice parts, each written as a LilyPond variable.
import { parseVoice, WHOLE } from './lily.mjs';

const VOICES = { S: 'sopMusic', A: 'altoMusic', T: 'tenorMusic', B: 'bassMusic' };
const MAJOR = { c: 0, g: 1, d: 2, a: 3, e: 4, b: 5, fis: 6, cis: 7, f: -1, bes: -2, ees: -3, es: -3, aes: -4, as: -4, des: -5, ges: -6, ces: -7 };
const MINOR = { a: 0, e: 1, b: 2, fis: 3, cis: 4, gis: 5, dis: 6, d: -1, g: -2, c: -3, f: -4, bes: -5, ees: -6, es: -6 };

/** The text from an opening brace to the brace that closes it. */
function braces(text, open) {
  let depth = 0, i = open;
  do {
    if (text[i] === '{') depth++;
    else if (text[i] === '}') depth--;
    i++;
  } while (depth > 0 && i < text.length);
  return text.slice(open, i);
}

/**
 * Read one tune from the text of a file.
 * index: which tune, for a file that holds more than one. unfold: write repeated passages out.
 * cues: false leaves out the notes printed small, which only some verses of the words need.
 * from: start this many ticks in, to leave out an introduction.
 * Returns { key: { fifths, mode }, time: [beats, unit], bar, partial, length, voices: { S, A, T, B } }.
 * bar, partial and length are in ticks. Each voice is a list of events as parseVoice gives them.
 */
export function readCarol(fileText, { index = 0, unfold = false, cues = true, from = 0 } = {}) {
  const text = fileText.replace(/^\uFEFF/, '').replace(/%.*$/gm, '');
  const starts = [...text.matchAll(/^global\s*=\s*\{/gm)].map((m) => m.index);
  if (index >= starts.length) throw new Error(`the file holds ${starts.length} tune(s), not ${index + 1}`);
  const part = text.slice(starts[index], starts[index + 1] ?? text.length);

  const global = braces(part, part.indexOf('{'));
  const key = /\\key\s+([a-z]+)\s+\\(major|minor)/.exec(global);
  const time = /\\time\s+(\d+)\/(\d+)/.exec(global);
  if (!key || !time) throw new Error('the tune gives no key or no metre');
  const fifths = (key[2] === 'major' ? MAJOR : MINOR)[key[1]];
  if (fifths === undefined) throw new Error(`unknown key ${key[1]} ${key[2]}`);

  const voices = {};
  let partial = 0;
  for (const [voice, name] of Object.entries(VOICES)) {
    const found = new RegExp(`^${name}\\s*=\\s*(?=\\\\relative)`, 'm').exec(part);
    if (!found) throw new Error(`the tune has no ${name}`);
    const from = found.index + found[0].length;
    let parsed;
    try {
      parsed = parseVoice(part.slice(from, part.indexOf('{', from)) + braces(part, part.indexOf('{', from)), { unfold });
    } catch (error) {
      throw new Error(`${name}: ${error.message}`);
    }
    voices[voice] = parsed.events;
    if (voice === 'S') partial = parsed.partial ?? 0;
  }
  const bar = WHOLE * Number(time[1]) / Number(time[2]);
  let length = Math.max(...Object.values(voices).map((events) => events.reduce((end, e) => Math.max(end, e.at + e.dur), 0)));

  if (!cues) {
    for (const events of Object.values(voices)) {
      events.forEach((event, k) => {
        if (!event.cue) return;
        Object.assign(event, { kind: 'rest', pitches: [], tied: false });
        if (k > 0) events[k - 1].tied = false;
      });
    }
    // A pickup that held nothing but small notes is no pickup.
    const empty = Object.values(voices).every((events) => events.every((e) => e.kind !== 'note' || e.at >= partial));
    if (empty) from = Math.max(from, partial);
  }
  if (from > 0) {
    for (const [voice, events] of Object.entries(voices)) {
      if (events.some((e) => e.at < from && e.at + e.dur > from && e.kind === 'note')) throw new Error(`${VOICES[voice]}: a note is cut by starting at tick ${from}`);
      voices[voice] = events.filter((e) => e.at >= from).map((e) => ({ ...e, at: e.at - from }));
    }
    const firstLine = partial || bar;
    partial = from <= firstLine ? firstLine - from : (bar - ((from - firstLine) % bar)) % bar;
    if (partial === bar) partial = 0;
    length -= from;
  }
  return { key: { fifths, mode: key[2] }, time: [Number(time[1]), Number(time[2])], bar, partial, length, voices };
}

/** Where the barlines fall, from the first to the one that ends the tune. */
export function barlines(carol) {
  const lines = [];
  for (let at = carol.partial || carol.bar; at < carol.length; at += carol.bar) lines.push(at);
  return lines;
}

/** Things that suggest the reading went wrong. An empty list means none were found. */
export function problems(carol) {
  const found = [];
  const lines = barlines(carol);
  const barOf = (at) => lines.filter((line) => line <= at).length + 1;
  const end = (events) => events.reduce((latest, e) => Math.max(latest, e.at + e.dur), 0);
  for (const [voice, events] of Object.entries(carol.voices)) {
    const difference = end(events) - end(carol.voices.S);
    if (difference !== 0) found.push(`${voice} is ${Math.abs(difference)} ticks ${difference < 0 ? 'shorter' : 'longer'} than S`);
    let before = null;
    for (const event of events) {
      if (event.kind === 'skip') continue;
      const crossed = lines.find((line) => event.at < line && line < event.at + event.dur);
      if (crossed !== undefined) found.push(`${voice}: a ${event.kind} crosses the barline into bar ${barOf(crossed)}`);
      if (event.kind !== 'note') continue;
      const midi = event.pitches[0].midi;
      if (before !== null && Math.abs(midi - before) > 12) found.push(`${voice}: a leap of ${Math.abs(midi - before)} semitones in bar ${barOf(event.at)}`);
      before = midi;
    }
  }
  return found;
}
