// The home screen: Play music, and Theory for later.
import { el } from './dom.js';

// The opening of the built-in piece on a treble staff: E E F, then G G F E D still to come.
// Played notes are blue, the marker sits on the next one. The staff lines are drawn by the stylesheet.
const NOTES = [[30, 64], [68, 64], [106, 58], [145, 52], [183, 52], [221, 58], [259, 64], [297, 70]];
const PLAYED = 3;

function staffArt() {
  const note = ([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="7.4" ry="5.2" transform="rotate(-22 ${x} ${y})"/>`
    + `<line x1="${x + 6.6}" y1="${y - 1.5}" x2="${x + 6.6}" y2="${y - 37}" stroke-width="1.5"/>`;
  const [markerX] = NOTES[PLAYED];
  return `<svg viewBox="0 0 330 80" width="330" height="80" focusable="false">`
    + `<rect x="${markerX - 12}" y="4" width="24" height="72" rx="4" fill="#ffaa00" fill-opacity="0.4"/>`
    + `<g fill="#1f6feb" stroke="#1f6feb">${NOTES.slice(0, PLAYED).map(note).join('')}</g>`
    + `<g fill="#14213d" stroke="#14213d">${NOTES.slice(PLAYED).map(note).join('')}</g></svg>`;
}

export function mountHome(host, { onPlay, onDiagnostics }) {
  const play = el('button', { type: 'button', className: 'action action-main', textContent: 'Play music' });
  const theory = el('button', { type: 'button', className: 'action', disabled: true }, ['Theory', el('small', { textContent: 'Coming later' })]);
  const check = el('button', { type: 'button', className: 'text-link', textContent: 'Microphone check' });
  play.addEventListener('click', onPlay);
  check.addEventListener('click', onDiagnostics);
  host.replaceChildren(el('div', { className: 'home' }, [
    el('div', { className: 'home-staff', innerHTML: staffArt(), attrs: { 'aria-hidden': 'true' } }),
    el('h1', { textContent: 'Piano practice' }),
    el('p', { className: 'home-line', textContent: 'Real sheet music that listens while you play.' }),
    el('div', { className: 'home-actions' }, [play, theory]),
    check,
  ]));
  return { close() {} };
}
