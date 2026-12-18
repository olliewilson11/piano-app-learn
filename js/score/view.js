// Draws a piece as one long line of sheet music with OpenSheetMusicDisplay,
// colours its notes and shows where the player is.
import { buildSteps } from './model.js';

const COLOURS = { right: '#1f6feb', wrong: '#d1242f', unchecked: '#8b949e' };
const OTHER_HAND = '#c9d1d9';
const STAFF = { right: 0, left: 1 };
const OPTIONS = { autoResize: false, backend: 'svg', drawTitle: false, drawPartNames: false, drawCredits: false,
                  renderSingleHorizontalStaffline: true, followCursor: false };
const PAGE_MARGIN = 1;         // OSMD units of 10 px: the phone screen has no room for wide margins
const MARKER_PAD = 5;          // px either side of the noteheads
const MIN_VISIBLE = 640;       // px of music at natural size that must stay in view: about two and a half bars
const SCALE_FROM = 0.9, SCALE_TO = 2.2;
const KEEP_FROM = 0.1, KEEP_TO = 0.6, SCROLL_TO = 0.25;   // where the marker may sit, as fractions of the visible width

let libraryLoading = null;

/** Load the vendored OpenSheetMusicDisplay bundle the first time a score is shown. */
function library() {
  if (globalThis.opensheetmusicdisplay) return Promise.resolve();
  libraryLoading ??= new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = new URL('../../vendor/opensheetmusicdisplay.min.js', import.meta.url).href;
    script.onload = () => resolve();
    script.onerror = () => { libraryLoading = null; script.remove(); reject(new Error('library')); };
    document.head.append(script);
  });
  return libraryLoading;
}

/** What OSMD can load: a parsed document for plain MusicXML, a binary string for a compressed .mxl. */
async function readable(source) {
  let text = source;
  if (typeof source !== 'string') {
    const bytes = new Uint8Array(await source.arrayBuffer());
    if (bytes[0] === 0x50 && bytes[1] === 0x4b) {          // 'PK': a zip, which OSMD unpacks itself
      let binary = '';
      for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
      return binary;
    }
    text = new TextDecoder().decode(bytes);
  }
  const doc = new DOMParser().parseFromString(text.trim(), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0 || doc.documentElement.nodeName !== 'score-partwise') {
    throw new Error('not MusicXML');
  }
  return doc;
}

export class ScoreView {
  /** container: a horizontally scrolling element that the view fills. */
  constructor(container) {
    this.container = container;
    this.sheet = document.createElement('div');
    this.sheet.className = 'score-sheet';
    this.sheet.style.cssText = 'position: relative; width: max-content; min-width: 100%;';
    this.music = document.createElement('div');
    this.music.className = 'score-music';
    this.marker = document.createElement('div');
    this.marker.className = 'score-marker';
    this.marker.style.cssText = 'position: absolute; top: 0; bottom: 0; display: none; pointer-events: none; '
      + 'border-radius: 4px; background: var(--marker, rgba(255, 170, 0, 0.3));';
    this.loop = document.createElement('div');
    this.loop.className = 'score-loop';
    this.loop.style.cssText = 'position: absolute; top: 0; bottom: 0; display: none; pointer-events: none; '
      + 'background: var(--loop, rgba(11, 122, 117, 0.08)); '
      + 'box-shadow: inset 2px 0 var(--loop-edge, #0b7a75), inset -2px 0 var(--loop-edge, #0b7a75);';
    this.sheet.append(this.music, this.loop, this.marker);
    container.replaceChildren(this.sheet);
    this.hand = 'both';
    this._forget();
  }

  /** Draw a piece from MusicXML text or a file Blob. Returns its steps. Throws Error('unreadable') for a bad file. */
  async load(source) {
    await library();
    this._forget();
    try {
      const osmd = new globalThis.opensheetmusicdisplay.OpenSheetMusicDisplay(this.music, OPTIONS);
      const rules = osmd.EngravingRules;
      rules.PageTopMargin = rules.PageBottomMargin = rules.PageLeftMargin = rules.PageRightMargin = PAGE_MARGIN;
      await osmd.load(await readable(source));
      osmd.render();
      const { steps, handles } = buildSteps(osmd);
      if (steps.length === 0) throw new Error('no notes');
      this.osmd = osmd;
      this.steps = steps;
      this._index(handles);
      for (const group of this.groups.keys()) this._paint(group);
      this.fit();
      return steps;
    } catch (error) {
      this._forget();
      throw new Error('unreadable', { cause: error });
    }
  }

  /** Colour one note: 'right' | 'wrong' | 'unchecked', or 'none' to take the colour away. */
  mark(key, state) {
    const note = this.notes.get(key);
    if (!note) return;
    if (state === 'none') this.states.delete(key); else this.states.set(key, state);
    for (const { group } of note.heads) this._paint(group);
  }

  /** Take away every mark in a bar. */
  clearBar(bar) {
    for (const [key, note] of this.notes) if (note.bar === bar) this.mark(key, 'none');
  }

  /** Move the marker to a step and keep it in view. Pass null to hide the marker. */
  showStep(index) {
    this.shown = index;
    const place = this._placeMarker();
    if (!place) return;
    // Scroll in jumps, like a page turn, so the music holds still while it is read.
    const visible = this.container.clientWidth;
    const x = place.left - this.container.scrollLeft;
    if (x < KEEP_FROM * visible || x + place.width > KEEP_TO * visible) {
      const still = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
      this.container.scrollTo({ left: Math.max(0, place.left - SCROLL_TO * visible), behavior: still ? 'auto' : 'smooth' });
    }
  }

  /** Show which bar is being looped. Pass null to take the band away. */
  showLoop(bar) {
    this.loopBar = bar;
    this._placeLoop();
  }

  /**
   * Scale the music to the box it sits in: as tall as the box allows, but never so large that
   * fewer than about two and a half bars show. A box with no height of its own leaves the music as drawn.
   */
  fit() {
    const svg = this.music.querySelector('svg');
    if (!svg) return;
    this.sheet.style.display = 'none';                       // measure the box without the music in it
    const height = this.container.clientHeight, width = this.container.clientWidth;
    this.sheet.style.display = '';
    const natural = { width: svg.width.baseVal.value, height: svg.height.baseVal.value };
    const wanted = Math.min((height - 6) / natural.height, width / MIN_VISIBLE);
    const scale = height < 50 ? 1 : Math.min(SCALE_TO, Math.max(SCALE_FROM, wanted));
    svg.style.display = 'block';
    svg.style.width = `${natural.width * scale}px`;
    svg.style.height = `${natural.height * scale}px`;
    this._placeMarker();
    this._placeLoop();
  }

  /** 'right' | 'left' | 'both'. Greys the notes of the other hand and starts with no marks. */
  setHand(hand) {
    this.hand = hand;
    this.states.clear();
    for (const group of this.groups.keys()) this._paint(group);
  }

  /** The bar under a point on the screen, or null when the point is off the music. */
  barAt(clientX, clientY) {
    const svg = this.music.querySelector('svg');
    if (!svg || !this.osmd) return null;
    const box = svg.getBoundingClientRect();
    if (clientY < box.top || clientY > box.bottom) return null;
    const x = (clientX - box.left) / this._unit(svg);
    const bars = this.osmd.GraphicSheet.MeasureList;
    for (let bar = 0; bar < bars.length; bar++) {
      const measure = bars[bar].find(Boolean);
      if (!measure) continue;
      const from = measure.PositionAndShape.AbsolutePosition.x;
      if (x >= from && x < from + measure.PositionAndShape.Size.width) return bar;
    }
    return null;
  }

  _forget() {
    this.osmd = null;
    this.steps = [];
    this.notes = new Map();       // key -> { staff, bar, heads: [{ head, group }] }
    this.groups = new Map();      // a drawn note group -> { heads: [{ key, head }], stems, beams }
    this.states = new Map();      // key -> 'right' | 'wrong' | 'unchecked'
    this.original = new WeakMap();
    this.shown = null;            // the step the marker is on
    this.loopBar = null;
    this.music.replaceChildren();
    this.marker.style.display = 'none';
    this.loop.style.display = 'none';
  }

  /** Screen px for one OSMD unit, whatever the scale. */
  _unit(svg) {
    return 10 * this.osmd.zoom * (svg.getBoundingClientRect().width / svg.width.baseVal.value);
  }

  /** Put the marker over the noteheads of the shown step. Returns { left, width } in the sheet, or null. */
  _placeMarker() {
    const step = this.steps[this.shown];
    const heads = step ? step.notes.flatMap((n) => this.notes.get(n.key).heads.slice(0, 1)) : [];
    if (heads.length === 0) { this.marker.style.display = 'none'; return null; }
    const origin = this.sheet.getBoundingClientRect().left;
    const boxes = heads.map(({ head }) => head.getBoundingClientRect());
    const left = Math.min(...boxes.map((b) => b.left)) - origin - MARKER_PAD;
    const width = Math.max(...boxes.map((b) => b.right)) - origin + MARKER_PAD - left;
    this.marker.style.left = `${left}px`;
    this.marker.style.width = `${width}px`;
    this.marker.style.display = 'block';
    return { left, width };
  }

  _placeLoop() {
    const svg = this.music.querySelector('svg');
    const measure = svg && this.loopBar !== null ? this.osmd.GraphicSheet.MeasureList[this.loopBar]?.find(Boolean) : null;
    if (!measure) { this.loop.style.display = 'none'; return; }
    const unit = this._unit(svg);
    const origin = svg.getBoundingClientRect().left - this.sheet.getBoundingClientRect().left;
    this.loop.style.left = `${origin + measure.PositionAndShape.AbsolutePosition.x * unit}px`;
    this.loop.style.width = `${measure.PositionAndShape.Size.width * unit}px`;
    this.loop.style.display = 'block';
  }

  /** Find the drawn notehead of every step note and remember which note group it sits in. */
  _index(handles) {
    for (const step of this.steps) {
      for (const note of step.notes) {
        const heads = [];
        for (const handle of handles.get(note.key)) {
          const group = handle.getSVGGElement?.();
          const head = group?.querySelectorAll('.vf-notehead')[handle.vfnoteIndex ?? 0];
          if (!head) continue;
          head.dataset.key = note.key;
          head.dataset.staff = String(note.staff);
          heads.push({ head, group });
          if (!this.groups.has(group)) this.groups.set(group, { heads: [], stems: new Set(), beams: new Set() });
          const drawn = this.groups.get(group);
          drawn.heads.push({ key: note.key, head });
          // A beamed note's stem and its beams are drawn outside the note's own group.
          try {
            const stem = handle.getStemSVG();
            if (stem && !group.contains(stem)) drawn.stems.add(stem);
            for (const beam of handle.getBeamSVGs()) if (beam) drawn.beams.add(beam);
          } catch { /* drawn without a stem or a beam */ }
        }
        this.notes.set(note.key, { staff: note.staff, bar: step.bar, heads });
      }
    }
  }

  _colourOf(key) {
    const state = this.states.get(key);
    if (state) return COLOURS[state];
    return this.hand !== 'both' && this.notes.get(key).staff !== STAFF[this.hand] ? OTHER_HAND : null;
  }

  /** Colour each notehead in a group by its own note. Stem, flag and accidentals follow when every note agrees. */
  _paint(group) {
    const { heads, stems, beams } = this.groups.get(group);
    const colours = heads.map(({ key }) => this._colourOf(key));
    heads.forEach(({ head }, i) => this._tint(head, colours[i]));
    const shared = colours.every((c) => c === colours[0]) ? colours[0] : null;
    for (const path of group.querySelectorAll('path')) if (!path.dataset.key) this._tint(path, shared);
    for (const stem of stems) this._tint(stem, shared);
    // A beam joins several notes, so it only follows the hand: a mark on one note leaves it alone.
    for (const beam of beams) this._tint(beam, shared === OTHER_HAND ? shared : null);
  }

  _tint(path, colour) {
    if (!this.original.has(path)) this.original.set(path, { fill: path.getAttribute('fill'), stroke: path.getAttribute('stroke') });
    const was = this.original.get(path);
    for (const attribute of ['fill', 'stroke']) {
      const value = colour ?? was[attribute];
      if (value === null) path.removeAttribute(attribute); else path.setAttribute(attribute, value);
    }
  }
}
