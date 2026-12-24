import { el } from './dom.js';

const paths = {
  settings: 'M3 6h4m4 0h10M3 12h10m4 0h4M3 18h5m4 0h9M7 6a2 2 0 1 0 4 0 2 2 0 1 0-4 0M13 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M8 18a2 2 0 1 0 4 0 2 2 0 1 0-4 0',
  close: 'M6 6l12 12M18 6 6 18',
  speaker: 'M3 9h4l6-5v16l-6-5H3ZM16 8q4 4 0 8m3-11q7 7 0 14',
  courses: 'M2 6.5 12 2l10 4.5L12 11 2 6.5ZM5 8v8q7 5 14 0V8M22 7v8',
  theory: 'M9 17V5l12-3v12M9 9l12-3M9 17a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0ZM21 14a3.5 3 0 1 1-7 0 3.5 3 0 1 1 7 0Z',
  home: 'M3 10 12 2l9 8v11h-6v-7H9v7H3Z',
  progress: 'M4 20V12M11 20V4M18 20V8',
  library: 'M3 4v16M8 4v16M13 4v16M17 5l4 14',
  heart: 'M12 21C9 18 2 14 2 8a5.4 5.4 0 0 1 10-2 5.4 5.4 0 0 1 10 2c0 6-7 10-10 13Z',
  folder: 'M2 6q0-2 2-2h5l3 3h8q2 0 2 2v9q0 2-2 2H4q-2 0-2-2Z',
  mic: 'M9 5a3 3 0 0 1 6 0v6a3 3 0 0 1-6 0ZM5 10v1a7 7 0 0 0 14 0v-1M12 18v4M9 22h6',
  search: 'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 6 6',
  plus: 'M12 4v16M4 12h16',
  play: 'M6 4v16l14-8Z',
  headphones: 'M3 15v-3a9 9 0 0 1 18 0v3M3 14h4v7H5q-2 0-2-2ZM21 14h-4v7h2q2 0 2-2Z',
  star: 'M12 2l2.8 6.5L22 9l-5.5 5 1.8 7-6.3-3.8L5.7 21l1.8-7L2 9l7.2-.5Z',
  grid: 'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h7v7h-7Z',
  list: 'M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13',
};
export function icon(name) {
  return el('span', {
    className: 'icon',
    attrs: { 'aria-hidden': 'true' },
    innerHTML: `<svg viewBox="0 0 24 24" fill="${['play', 'star'].includes(name) ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[name]}"/></svg>`,
  });
}
