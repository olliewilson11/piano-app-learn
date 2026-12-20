// Draws a piece as sheet music with OpenSheetMusicDisplay, colours its notes and shows where the player is.
// A short box (a phone on its side) gets one long line that scrolls sideways.
// A tall box (a tablet, or a phone held upright) gets several lines that scroll down.
import { buildSteps } from './model.js';

const COLOURS = { right: '#1f6feb', wrong: '#d1242f', unchecked: '#8b949e' };
const OTHER_HAND = '#c9d1d9';
const STAFF = { right: 0, left: 1 };
const OPTIONS = { autoResize: false, backend: 'svg', drawTitle: false, drawPartNames: false, drawCredits: false,
                  renderSingleHorizontalStaffline: true, followCursor: false };
const PAGE_MARGIN = 1;         // OSMD units of 10 px: the phone screen has no room for wide margins
const LONGEST_LINE = 2000000;  // px. OSMD squeezes one long line into 32767 px unless told it may be longer
const MARKER_PAD = 5;          // px either side of the noteheads
const STAFF_UNITS = 4;         // a staff is four spaces tall
const BAND_UNITS = 2.5;        // the marker and loop band reach this far above and below the staves
const TAP_UNITS = 4;           // a tap this far above or below the staves still counts as on the bar

// One long line: as tall as the box allows, but always with about two and a half bars in view.
// A line too tall for the box is drawn smaller, down to `smallest`, so that no note is cut off.
const ONE = { smallest: 0.6, from: 0.9, to: 1.5, minVisible: 640 };
// Several lines: used when the box could hold two lines or more. Sized by the width of the box.
const MANY = { from: 0.9, to: 1.4, widthAtFullSize: 800, linesNeeded: 2.1 };
// Where the marker may sit before the music scrolls: fractions of the visible width or height.
const KEEP_FROM = 0.1, KEEP_TO = 0.6, SCROLL_TO = 0.25, LINE_TOP = 0.08;

const clamp = (value, from, to) => Math.min(to, Math.max(from, value));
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
    // Most notation programs write UTF-8. A few write UTF-16, which starts with a byte order mark.
    const utf16 = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : null;
    text = new TextDecoder(utf16 ?? 'utf-8').decode(bytes);
  }
  const doc = new DOMParser().parseFromString(text.trim(), 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0 || doc.documentElement.nodeName !== 'score-partwise') {
    throw new Error('not MusicXML');
  }
  return doc;
}

export class ScoreView {
  /** container: the element the view fills and scrolls. Give it a height to have the music fitted to it. */
  constructor(container) {
    this.container = container;
    this.sheet = document.createElement('div');
    this.sheet.className = 'score-sheet';
    this.sheet.style.cssText = 'position: relative; width: max-content; min-width: 100%;';
    this.music = document.createElement('div');
    this.music.className = 'score-music';
    const band = 'position: absolute; display: none; pointer-events: none; ';
    this.loop = document.createElement('div');
    this.loop.className = 'score-loop';
    this.loop.style.cssText = `${band}background: var(--loop, rgba(11, 122, 117, 0.08)); `
      + 'box-shadow: inset 2px 0 var(--loop-edge, #0b7a75), inset -2px 0 var(--loop-edge, #0b7a75);';
    this.marker = document.createElement('div');
    this.marker.className = 'score-marker';
    this.marker.style.cssText = `${band}border-radius: 4px; background: var(--marker, rgba(255, 170, 0, 0.3));`;
    this.caption=document.createElement('span');
    this.caption.className='note-caption';
    this.sheet.append(this.music, this.loop, this.marker,this.caption);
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
      rules.SheetMaximumWidth = LONGEST_LINE;
      await osmd.load(await readable(source));
      this.osmd = osmd;
      this._draw('one', 1);
      this.lineHeight = this._svg().height.baseVal.value;       // how tall one line of this piece is, as drawn
      if (this.steps.length === 0) throw new Error('no notes');
      this.fit();
      return this.steps;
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
    const behavior = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth';
    if (this.lines === 'many') {
      const visible = this.container.clientHeight;
      const y = place.top - this.container.scrollTop;
      if (y < 0 || y + place.height > visible) {
        this.container.scrollTo({ top: Math.max(0, place.top - LINE_TOP * visible), behavior });
      }
    } else {
      const to = {};
      const visible = this.container.clientWidth;
      const x = place.left - this.container.scrollLeft;
      if (x < KEEP_FROM * visible || x + place.width > KEEP_TO * visible) to.left = Math.max(0, place.left - SCROLL_TO * visible);
      const tall = this.container.clientHeight;
      if (this.container.scrollHeight > tall + 1) {            // a line taller than the box: keep its staves in the middle
        const y = place.top - this.container.scrollTop;
        if (y < 0 || y + place.height > tall) to.top = Math.max(0, place.top - (tall - place.height) / 2);
      }
      if ('left' in to || 'top' in to) this.container.scrollTo({ ...to, behavior });
    }
  }

  /** Show which bar is being looped. Pass null to take the band away. */
  showLoop(bar) {
    this.loopBar = bar;
    this._placeLoop();
  }

  /** Take away every mark. The other hand stays grey. */
  clearAll() {
    this.states.clear();
    for (const group of this.groups.keys()) this._paint(group);
  }

  /** 'right' | 'left' | 'both'. Greys the notes of the other hand and starts with no marks. */
  setHand(hand) {
    this.hand = hand;
    this.clearAll();
  }

  /**
   * Fit the music to the box it sits in. Call it again when the box changes size.
   * A box with no height of its own leaves the music on one line, as drawn.
   */
  fit() {
    if (!this.osmd) return;
    this.sheet.style.display = 'none';                       // measure the box without the music in it
    const height = this.container.clientHeight, width = this.container.clientWidth;
    this.sheet.style.display = '';
    const widest = Math.max(width / ONE.minVisible, ONE.from);
    const scale = height < 50 ? 1 : clamp(Math.min((height - 6) / this.lineHeight, widest), ONE.smallest, ONE.to) * (this.magnify || 1);

    if (height >= MANY.linesNeeded * this.lineHeight * scale) {
      const zoom = clamp(width / MANY.widthAtFullSize, MANY.from, MANY.to) * (this.magnify || 1);
      if (this.lines !== 'many' || this.zoom !== zoom || this.drawnFor !== width) {
        this._draw('many', zoom);
        // A scroll bar that takes room of its own narrows the box once the music is in it: draw once more to fit.
        if (this.container.clientWidth < width - 1) this._draw('many', zoom);
        this.drawnFor = width;
      }
    } else {
      if (this.lines !== 'one') this._draw('one', 1);
      const svg = this._svg();
      svg.style.width = `${svg.width.baseVal.value * scale}px`;
      svg.style.height = `${svg.height.baseVal.value * scale}px`;
      // Too tall even at the smallest size: the box scrolls up and down, and follows the staves.
      this.container.style.overflowY = height >= 50 && this.lineHeight * scale > height ? 'auto' : 'hidden';
    }
    this._placeMarker();
    this._placeLoop();
  }

  /** The bar under a point on the screen, or null when the point is off the music. */
  barAt(clientX, clientY) {
    const svg = this._svg();
    if (!svg) return null;
    const box = svg.getBoundingClientRect(), unit = this._unit(svg);
    const x = (clientX - box.left) / unit, y = (clientY - box.top) / unit;
    const bars = this.osmd.GraphicSheet.MeasureList;
    for (let bar = 0; bar < bars.length; bar++) {
      const span = this._span(bar);
      if (span && x >= span.left && x < span.left + span.width && y >= span.top - TAP_UNITS && y < span.bottom + TAP_UNITS) return bar;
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
    this.lines = null;            // 'one' long line or 'many' lines
    this.zoom = 1;
    this.drawnFor = 0;            // the box width the several-line drawing was made for
    this.lineHeight = 0;
    this.shown = null;            // the step the marker is on
    this.loopBar = null;
    this.music.replaceChildren();
    this.marker.style.display = 'none';
    this.loop.style.display = 'none';
  }

  _svg() { return this.music.querySelector('svg'); }

  /** Draw the piece on one long line or over several, then find every note again and give it back its colour. */
  _draw(lines, zoom) {
    this.lines = lines;
    this.zoom = zoom;
    const many = lines === 'many';
    this.container.dataset.lines = lines;
    Object.assign(this.container.style, many ? { overflowX: 'hidden', overflowY: 'auto' } : { overflowX: 'auto', overflowY: 'hidden' });
    this.sheet.style.width = many ? '100%' : 'max-content';   // several lines wrap at the width of the box
    this.osmd.setOptions({ renderSingleHorizontalStaffline: !many });
    this.osmd.zoom = zoom;
    this.osmd.render();
    this._svg().style.display = 'block';
    const { steps, handles } = buildSteps(this.osmd);
    this.steps = steps;
    this.notes = new Map();
    this.groups = new Map();
    this.original = new WeakMap();
    this._index(handles);
    for (const group of this.groups.keys()) this._paint(group);
  }

  /** Screen px for one OSMD unit, whatever the zoom and scale. */
  _unit(svg) {
    return 10 * this.osmd.zoom * (svg.getBoundingClientRect().width / svg.width.baseVal.value);
  }

  /** Where a bar is drawn, in OSMD units: its left edge and width, and the top and bottom of its staves. */
  _span(bar) {
    const staves = this.osmd.GraphicSheet.MeasureList[bar]?.filter(Boolean) ?? [];
    if (staves.length === 0) return null;
    const tops = staves.map((measure) => measure.PositionAndShape.AbsolutePosition.y);
    return { left: staves[0].PositionAndShape.AbsolutePosition.x, width: staves[0].PositionAndShape.Size.width,
             top: Math.min(...tops), bottom: Math.max(...tops) + STAFF_UNITS };
  }

  /** Top and height, in px inside the sheet, of a band over the line of music that holds a bar. */
  _band(bar, svg, unit) {
    const span = this._span(bar);
    const origin = svg.getBoundingClientRect().top - this.sheet.getBoundingClientRect().top;
    return { top: origin + (span.top - BAND_UNITS) * unit, height: (span.bottom - span.top + 2 * BAND_UNITS) * unit };
  }

  /** Put the marker over the noteheads of the shown step. Returns its place in the sheet, or null. */
  _placeMarker() {
    const step = this.steps[this.shown];
    const heads = step ? step.notes.flatMap((n) => this.notes.get(n.key).heads.slice(0, 1)) : [];
    if (heads.length === 0) { this.caption.hidden=true; this.marker.style.display = 'none'; return null; }
    const svg = this._svg();
    const origin = this.sheet.getBoundingClientRect().left;
    const boxes = heads.map(({ head }) => head.getBoundingClientRect());
    const left = Math.min(...boxes.map((b) => b.left)) - origin - MARKER_PAD;
    const width = Math.max(...boxes.map((b) => b.right)) - origin + MARKER_PAD - left;
    const { top, height } = this._band(step.bar, svg, this._unit(svg));
    Object.assign(this.marker.style, { left: `${left}px`, width: `${width}px`, top: `${top}px`, height: `${height}px`, display: 'block' });
    this.caption.hidden=!this.labels;
    if(this.labels){
      this.caption.textContent=this.labels(step.notes.filter(n=>this.hand==='both'||n.staff===STAFF[this.hand]).map(n=>n.midi));
      Object.assign(this.caption.style,{left:Math.max(0,left-8)+'px',top:Math.max(0,Math.min(top+height-12,svg.getBoundingClientRect().height-22))+'px'});
    }
    return { left, width, top, height };
  }

  _placeLoop() {
    const svg = this._svg();
    const span = svg && this.loopBar !== null ? this._span(this.loopBar) : null;
    if (!span) { this.loop.style.display = 'none'; return; }
    const unit = this._unit(svg);
    const origin = svg.getBoundingClientRect().left - this.sheet.getBoundingClientRect().left;
    const { top, height } = this._band(this.loopBar, svg, unit);
    Object.assign(this.loop.style, { left: `${origin + span.left * unit}px`, width: `${span.width * unit}px`,
                                     top: `${top}px`, height: `${height}px`, display: 'block' });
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
          // A repeated passage is walked more than once, so one notehead can stand for several step notes.
          head.dataset.key ??= note.key;
          head.dataset.keys = head.dataset.keys ? `${head.dataset.keys} ${note.key}` : note.key;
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

  colourHands(enabled) {
    this.colours = enabled;
    for (const group of this.groups.keys()) this._paint(group);
  }

  _colourOf(key) {
    const state = this.states.get(key);
    if (state) return this.colours && state==='right' ? '#098357' : COLOURS[state];
    if (this.colours && this.hand==='both') return this.notes.get(key).staff===1?'#7737aa':'#2653bb';
    return this.hand !== 'both' && this.notes.get(key).staff !== STAFF[this.hand] ? OTHER_HAND : null;
  }

  /** Colour each notehead in a group by its own note. Stem, flag and accidentals follow when every note agrees. */
  _paint(group) {
    const { heads, stems, beams } = this.groups.get(group);
    // In a repeated passage a notehead stands for the note of every time through: it shows whichever mark there is.
    const shown = new Map();
    for (const { key, head } of heads) {
      if (!shown.has(head) || this.states.has(key)) shown.set(head, this._colourOf(key));
    }
    for (const [head, colour] of shown) this._tint(head, colour);
    const colours = [...shown.values()];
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
