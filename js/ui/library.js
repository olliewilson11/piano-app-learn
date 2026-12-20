import { el } from './dom.js';
import { icon } from './icons.js';
import { listPieces, getPiece, savePiece, deletePiece } from '../store/db.js';
import { ScoreView } from '../score/view.js';
import { primePlayback, loadPiano } from '../audio/playback.js';

const STARTER = {
  id: 'starter',
  title: 'Ode to Joy',
  by: 'Ludwig van Beethoven',
  level: 'Beginner',
  cover: 2,
  file: 'starter.musicxml',
};
const PIECES_URL = new URL('../../pieces/', import.meta.url);
const ACCEPT = '.musicxml,.xml,.mxl';
const UNREADABLE = 'This file could not be read as sheet music';
const state = { page: 'Library', category: 'All', query: '', layout: 'grid', top: 0 };
const favourites = new Set();
try {
  for (const id of JSON.parse(localStorage.getItem('favourites') || '[]')) favourites.add(id);
} catch {}
const button = (label, glyph, onclick, className = '') =>
  el('button', { className, onclick }, [icon(glyph), label]);
const selected = (node, value) => node.setAttribute('aria-pressed', String(value));
const normalise = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function mountLibrary(host, { onOpen, onDiagnostics }) {
  let closed = false,
    saved = [],
    songs = [],
    loaded = false;
  const nav = el(
    'nav',
    {},
    [
      ['Library', 'library'],
      ['Favourites', 'heart'],
      ['My music', 'folder'],
    ].map(([name, glyph]) => button(name, glyph, () => navigate(name))),
  );
  const brand = el('h1', { className: 'brand' }, [el('span', { className: 'logo' }), 'Piano Practice']);
  const check = button('Microphone check', 'mic', onDiagnostics, 'check');
  const hero = el('section', { className: 'hero' }, [
    el('div', { className: 'eyebrow' }, [icon('star'), 'Featured piece']),
    el('h2', { textContent: STARTER.title }),
    el('div', { className: 'composer' }, [STARTER.by, el('span', { className: 'dot' }), 'Beginner']),
    el('div', { className: 'hero-actions' }, [
      button('Start practice', 'play', () => open(STARTER), 'primary'),
      button(
        'Listen',
        'headphones',
        () => {
          primePlayback();
          loadPiano();
          open(STARTER, STARTER, true);
        },
        'secondary',
      ),
    ]),
  ]);
  const heading = el('h2');
  const count = el('span', { className: 'count' });
  const search = el('input', {
    type: 'search',
    value: state.query,
    placeholder: 'Search songs or composers',
    attrs: { 'aria-label': 'Search songs or composers' },
  });
  const input = el('input', { type: 'file', hidden: true, accept: ACCEPT });
  const add = button(
    'Add a piece',
    'plus',
    () => {
      input.accept = ACCEPT;
      input.click();
    },
    'add',
  );
  const hint = el('div', { className: 'import-hint' }, [
    'Import MusicXML, XML or MXL files from your device. ',
    el('button', {
      className: 'text-link',
      textContent: 'Choose from all files',
      onclick: () => {
        input.removeAttribute('accept');
        input.click();
      },
    }),
  ]);
  const message = el('p', { className: 'library-message', attrs: { role: 'status' } });
  const proof = el('div', { className: 'library-proof', attrs: { 'aria-hidden': 'true' } });
  const categories = el(
    'div',
    { className: 'categories' },
    ['All', 'Beginner', 'Classical', 'Traditional', 'Christmas'].map((category) =>
      el('button', {
        textContent: category,
        onclick: () => {
          state.category = category;
          render();
        },
      }),
    ),
  );
  const layouts = el(
    'div',
    { className: 'layouts' },
    ['grid', 'list'].map((mode) => {
      const control = button('', mode, () => {
        state.layout = mode;
        render();
      });
      control.setAttribute('aria-label', mode + ' view');
      return control;
    }),
  );
  const grid = el('div');
  const empty = el('p', { className: 'empty' });
  const warning = el('p', {
    hidden: true,
    textContent: 'The library could not be loaded. Check the connection and try again.',
  });
  host.replaceChildren(
    el('header', { className: 'mast' }, [el('div', { className: 'wrap' }, [brand, nav, check])]),
    el('div', { className: 'wrap library' }, [
      hero,
      el('div', { className: 'tools' }, [
        heading,
        count,
        el('label', { className: 'search' }, [icon('search'), search]),
        add,
        input,
      ]),
      hint,
      el('div', { className: 'filters' }, [categories, layouts]),
      warning,
      grid,
      empty,
      message,
      proof,
    ]),
  );
  function navigate(page) {
    Object.assign(state, { page, query: '', category: 'All', top: 0 });
    search.value = '';
    message.textContent = '';
    render();
    window.scrollTo(0, 0);
  }
  async function open(piece, version = piece, autoplay = false) {
    const title = version.label ? piece.title + ': ' + version.label : piece.title;
    message.textContent = 'Opening ' + title;
    try {
      let full;
      if (version.file) {
        const response = await fetch(new URL(version.file, PIECES_URL));
        if (!response.ok) throw Error();
        full = { id: piece.id || 'library:' + version.file, title, source: await response.blob(), autoplay };
      } else full = await getPiece(piece.id);
      if (closed) return;
      state.top = window.scrollY;
      onOpen(full);
    } catch {
      message.textContent = 'This piece needs a connection the first time it is opened.';
    }
  }
  const idOf = (p) => p.id || p.file || p.versions[0].file;
  function card(p) {
    const id = idOf(p);
    const heart = button(
      '',
      'heart',
      () => {
        if (favourites.has(id)) favourites.delete(id);
        else favourites.add(id);
        try {
          localStorage.setItem('favourites', JSON.stringify([...favourites]));
        } catch {}
        if (state.page === 'Favourites') render();
        else selected(heart, favourites.has(id));
      },
      'heart',
    );
    heart.setAttribute('aria-label', 'Favourite ' + p.title);
    selected(heart, favourites.has(id));
    const name = el('button', {
      className: p.id ? 'piece-open' : 'shelf-name',
      textContent: p.title,
      onclick: () => open(p, p.versions?.[0] || p),
    });
    const art = el('img', { alt: '', src: 'art/' + (p.cover ?? 6) + '.webp', loading: 'lazy' });
    const detail = el('div', { className: 'detail' }, [
      name,
      el('span', { textContent: p.by?.split(', long thought')[0] || 'My music' }),
    ]);
    const level = p.level === 'Easier' ? 'Easy' : p.level;
    if (level) detail.append(el('div', { className: 'level', attrs: { 'data-level': level } }, [el('i'), level]));
    if (p.versions)
      detail.append(
        el(
          'div',
          { className: 'versions' },
          p.versions.map((v) =>
            el('button', {
              textContent: v.label,
              attrs: { 'aria-label': p.title + ': ' + v.label },
              onclick: () => open(p, v),
            }),
          ),
        ),
      );
    if (!p.file && p.id)
      detail.append(
        el('button', {
          className: 'piece-remove',
          textContent: 'Remove',
          attrs: { 'aria-label': 'Remove ' + p.title },
          onclick: async () => {
            if (!confirm('Remove ' + p.title + ' from this device?')) return;
            await deletePiece(id);
            message.textContent = 'Removed ' + p.title;
            refresh();
          },
        }),
      );
    return el('article', { className: 'shelf-piece' }, [art, detail, heart]);
  }
  function render() {
    hero.hidden = state.page !== 'Library';
    hint.hidden = state.page !== 'My music';
    heading.textContent = state.page === 'Library' ? 'Song library' : state.page;
    for (const b of nav.children) selected(b, b.textContent === state.page);
    for (const b of categories.children) selected(b, b.textContent === state.category);
    for (const b of layouts.children) selected(b, b.getAttribute('aria-label') === state.layout + ' view');
    categories.hidden = !hint.hidden;
    const results = [...saved, ...songs, STARTER].filter((p) => {
      if (state.page === 'Favourites' && !favourites.has(idOf(p))) return false;
      if (state.page === 'My music' && (!p.id || p.file)) return false;
      if (state.category !== 'All' && state.category !== p.level && state.category !== (p.category || 'Classical'))
        return false;
      return normalise(p.title + ' ' + (p.by || '')).includes(normalise(state.query.trim()));
    });
    count.textContent = results.length;
    grid.className = 'songs ' + state.layout;
    grid.replaceChildren(...results.map(card));
    empty.hidden = results.length > 0 || !loaded;
    empty.textContent =
      state.query || state.category !== 'All'
        ? 'No matches. Try another search or category.'
        : state.page === 'Favourites'
          ? 'Tap the heart on a piece to save it here.'
          : 'Add a piece to get started.';
  }
  async function refresh() {
    saved = await listPieces().catch(() => []);
    if (!closed) render();
  }
  async function load() {
    const shelves = await Promise.allSettled(
      ['melodies', 'classics', 'christmas'].map(async (name) => {
        const response = await fetch(new URL('library/' + name + '.json', PIECES_URL));
        return (await response.json()).pieces;
      }),
    );
    if (closed) return;
    warning.hidden = shelves.every((s) => s.status === 'fulfilled');
    const [melodies, classics, carols] = shelves.map((s) => s.value || []);
    for (const p of melodies)
      p.category = p.by.startsWith('Traditional')
        ? 'Traditional'
        : p.title === 'Jingle Bells'
          ? 'Christmas'
          : 'Classical';
    classics.forEach((p, i) => {
      p.cover = [2, 4, 5][i];
    });
    carols.forEach((p, i) => {
      p.category = 'Christmas';
      p.cover = [6, 0, 7, 4][i % 4];
    });
    const picks = ['Für Elise · Theme', 'Sakura Sakura', 'Minuet in G', 'Drunken Sailor'];
    const rank = (p) => (picks.includes(p.title) ? picks.indexOf(p.title) : picks.length);
    songs = [...melodies, ...classics, ...carols].sort((a, b) => rank(a) - rank(b));
  }
  async function addFile(file) {
    message.textContent = 'Reading the file';
    // Downloaded files often come with underscores for spaces.
    const title =
      file.name
        .replace(/\.[^.]+$/, '')
        .replace(/[_\s]+/g, ' ')
        .trim() || file.name;
    try {
      await new ScoreView(proof).load(file);
      await savePiece({ id: crypto.randomUUID?.() ?? `piece-${Date.now()}`, title, source: file });
      message.textContent = `Added ${title}`;
    } catch {
      message.textContent = UNREADABLE;
    }
    proof.replaceChildren();
    if (!closed) refresh();
  }

  search.oninput = () => {
    state.query = search.value;
    render();
  };
  input.onchange = () => {
    const file = input.files[0];
    input.value = '';
    if (file) {
      navigate('My music');
      addFile(file);
    }
  };
  render();
  Promise.all([refresh(), load()]).then(() => {
    if (closed) return;
    loaded = true;
    render();
    if (state.top) window.scrollTo(0, state.top);
    state.top = 0;
  });
  return {
    close() {
      closed = true;
    },
  };
}
