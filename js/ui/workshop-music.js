import { el } from './dom.js';
import { noteName } from './note-names.js';
import { drawKeys } from './coach.js';
import { names, beats } from '../practice/workshops.js';

// One short reading line in even crotchets. The complete score, with
// original spelling, key signatures and rhythm, remains in the player.
export function pitchStaff(notes, hand) {
  const bass = hand === 'left';
  const bottom = bass ? 25 : 37; // G2 and E4, counting letters up from MIDI 0
  const xy = notes.map(({key}) => {
    const step = 7 * Math.floor(key / 12) + 'CDEFGAB'.indexOf(noteName(key)[0]) - bottom;
    return { y: 76 - step * 7, step, sharp: noteName(key).includes('♯') };
  });
  const width = 52 + notes.length * 44;
  const top = Math.min(0, ...xy.map(n => n.y - 17));
  const height = Math.max(108, ...xy.map(n => n.y + 18)) - top;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', [0, top, width, height].join(' '));
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', (bass ? 'Bass' : 'Treble') + ' clef. ' + names(notes));
  function shape(tag, attrs, parent = svg) {
    const node = document.createElementNS(svg.namespaceURI, tag);
    for (const [k,v] of Object.entries(attrs)) node.setAttribute(k, v);
    parent.append(node);
    return node;
  }
  const line = (x,y,x2,y2, parent) => shape('line', { x1:x, y1:y, x2, y2, stroke:'currentColor', 'stroke-width':1.4 }, parent);
  for (let j=0; j<5; j++) line(2, 20 + j*14, width-2, 20 + j*14);
  const dot = (cx,cy,r) => shape('circle', { cx,cy,r,fill:'currentColor' });
  if (bass) {
    shape('path', { d:'M10 39 C4 18 38 12 35 35 Q34 53 8 61 Q28 49 28 32 C27 19 10 20 10 39', fill:'currentColor' });
    dot(12,36,5); dot(42,27,2.4); dot(42,41,2.4);
  } else {
    shape('path', { d:'M31 71 C5 63 31 43 38 59 C47 82 9 88 9 62 C9 45 44 30 27 7 C13 22 34 67 32 89 Q28 104 19 89',
      stroke:'currentColor', 'stroke-width':3.5, fill:'none' });
    dot(19,89,4);
  }
  const altered = new Set();
  xy.forEach(({ step, sharp, y }, j) => {
    const x = 78 + j * 44;
    const g = shape('g', { 'data-hit':j });
    for (let k=10; k<=step; k+=2) line(x-12,76-k*7,x+12,76-k*7,g);
    for (let k=-2; k>=step; k-=2) line(x-12,76-k*7,x+12,76-k*7,g);
    if (sharp !== altered.has(step)) {
      shape('text', { x:x-24,y:y+7,'font-size':23,fill:'currentColor' },g).textContent = sharp ? '♯' : '♮';
      if (sharp) altered.add(step); else altered.delete(step);
    }
    const direction = step < 4 ? 1 : -1;
    line(x+7*direction,y,x+7*direction,y-32*direction,g);
    shape('ellipse', { cx:x,cy:y,rx:8,ry:5.6,fill:'currentColor',transform:'rotate(-17 '+x+' '+y+')' },g);
  });
  return svg;
}

export function strip(notes, pad = false) {
  return el('div', { className:'note-line' }, notes.map(({key, gap, pitches, chord}, j) =>
    el('span', { attrs:{'data-hit':j} }, [
      el('b', { textContent: chord ? 'All 3' : pitches ? ['','L','L+R','R'][key] : pad ? j + 1 : noteName(key) }),
      el('small', { textContent: j === notes.length - 1 ? 'end' : beats(gap) }),
    ])));
}

// Fit just the needed range plus neighbours. Leave a minimum touch
// width for each white key and centre the next key on a wide leap.
export function playKeys(notes, play) {
  const keys = el('div', { className: 'keyboard' });
  const pitches = notes.map(n => n.key);
  drawKeys(keys, pitches, false, new Set(), play);
  const whites = [...keys.querySelectorAll('.white')];
  const first = Math.max(0, whites.findLastIndex(n => +n.dataset.midi <= Math.min(...pitches)) - 1);
  const last = Math.min(whites.length - 1, whites.findIndex(n => +n.dataset.midi >= Math.max(...pitches)) + 1);
  const from = Math.min(first, Math.max(0, last - 7));
  const to = Math.min(whites.length - 1, Math.max(last, from + 7));
  for (const key of [...keys.children]) {
    const n = +key.dataset.midi;
    if (n < +whites[from].dataset.midi || n > +whites[to].dataset.midi) key.remove();
    else key.style.setProperty('--index', Number(key.style.getPropertyValue('--index')) - from);
  }
  keys.style.setProperty('--width', 100 / (to - from + 1) + '%');
  keys.style.minWidth = 29 * (to - from + 1) + 'px';
  return el('div', { className: 'key-window' }, [keys]);
}
