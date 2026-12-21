import { readMidi } from '../score/midi.js';
import { dashboard } from './dashboard.js';
import { forget } from '../store/history.js';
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
  genre: 'Classical',
  cover: 2,
  file: 'starter.musicxml',
};
const PIECES_URL = new URL('../../pieces/', import.meta.url);
const ACCEPT = '.musicxml,.xml,.mxl,.mid,.midi';
const UNREADABLE = 'This file could not be read as sheet music';
const state = {
  page: location.hash === '#courses' ? 'Courses' : 'Home',
  difficulty: '',
  genre: '',
  signature: '',
  skill: '',
  length: '',
  query: '',
  layout: 'grid',
  top: 0,
};
const arrangementLevels = { Tune: 'Beginner', 'With bass': 'Easy', Full: 'Intermediate' };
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
      ['Home', 'home'],
      ['Library', 'library'],

      ['Progress', 'progress'],
    ].map(([name, glyph]) => button(name, glyph, () => navigate(name))),
  );
  const extra = el(
    'div',
    { className: 'collections' },
    [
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
  const overview = el('section', { className: 'overview' });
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
    'Import MusicXML, XML, MXL or MIDI from your device. MIDI simplifies rhythms to sixteenths, splits at middle C and shortens overlapping notes. For printed PDFs, convert to MusicXML with Audiveris first. ',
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
  function filter(field, label, all, choices) {
    const select = el('select', { attrs: { 'aria-label': label } }, [
      el('option', { value: '', textContent: all }),
      ...choices.map((textContent) => el('option', { textContent })),
    ]);
    select.onchange = () => {
      state[field] = select.value;
      render();
    };
    return el('label', {}, [label, select]);
  }
  const difficulty = filter('difficulty', 'Difficulty', 'All levels', ['Beginner', 'Easy', 'Intermediate']);
  const genre = filter('genre', 'Genre / type', 'All types', [
    'Classical',
    'Traditional',
    'Christmas',
    'Pop',
    'Ragtime',
    'Study',
    'Scales',
    'Arpeggios',
  ]);
  let facts = {};
  const signature = filter('signature', 'Key signature', 'All signatures', [
    'No sharps or flats',
    '1 sharp',
    '2 sharps',
    '3 sharps',
    '4 sharps',
    '5 sharps',
    '6 sharps',
    '1 flat',
    '2 flats',
    '3 flats',
    '4 flats',
    '5 flats',
  ]);
  const skill = filter('skill', 'Technique', 'All techniques', ['Melody only', 'Two hands', 'Chords']);
  const length = filter('length', 'Length', 'All lengths', ['1–8 bars', '9–16 bars', '17+ bars']);
  const more = el('div', { className: 'categories advanced', hidden: true }, [signature, skill, length]);
  const toggleMore = el('button', {
    textContent: 'More filters',
    attrs: { 'aria-expanded': 'false' },
    onclick: () => {
      state.more = !state.more;
      render();
    },
  });
  const clear = el('button', {
    textContent: 'Clear filters',
    onclick: () => {
      state.difficulty = state.genre = state.skill = state.length = state.signature = '';
      render();
    },
  });
  const categories = el('div', { className: 'categories' }, [difficulty, genre, toggleMore, clear]);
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
      overview,
      el('div', { className: 'catalogue' }, [
        hero,
        el('div', { className: 'tools' }, [
          heading,
          count,
          extra,
          el('label', { className: 'search' }, [icon('search'), search]),
          add,
          input,
        ]),
        hint,
        el('div', { className: 'filters' }, [categories, layouts]),
        more,
        warning,
        grid,
        empty,
      ]),
      message,
      el('footer', { className: 'about-links' }, [
        el('a', { href: 'welcome.html', textContent: 'Getting started' }),
        el('a', { href: 'welcome.html#privacy', textContent: 'Privacy & credits' }),
      ]),
      proof,
    ]),
  );
  function navigate(page, topic) {
    Object.assign(state, {
      page,
      topic,
      query: '',
      difficulty: '',
      genre: '',
      signature: '',
      skill: '',
      length: '',
      top: 0,
    });
    search.value = '';
    message.textContent = '';
    render();
    window.scrollTo(0, 0);
  }
  async function open(
    piece,
    version = piece,
    autoplay = false,
    reviewBar = null,
    hand = null,
    resumeBar = null,
    bpm = null,
    lesson = null,
  ) {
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
      onOpen({ ...full, reviewBar, hand, resumeBar, bpm, lesson });
    } catch {
      message.textContent = 'This piece needs a connection the first time it is opened.';
    }
  }
  const idOf = (p) => p.id || p.file || p.versions[0].file;
  function matches(version) {
    const f = facts[version.file];
    if (state.signature && f?.signature !== state.signature) return false;
    if (state.skill && f?.skill !== state.skill) return false;
    if (
      state.length &&
      (!f || state.length !== (f.bars <= 8 ? '1–8 bars' : f.bars <= 16 ? '9–16 bars' : '17+ bars'))
    )
      return false;
    return !state.difficulty || (version.level || arrangementLevels[version.label]) === state.difficulty;
  }
  function card(p) {
    // Keep favourites tied to the song even when just one arrangement matches.
    const versions = p.versions?.filter(matches);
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
      onclick: () => open(p, versions?.[0] || p),
    });
    const art = el('img', { alt: '', src: 'art/' + (p.cover ?? 6) + '.webp', loading: 'lazy' });
    const detail = el('div', { className: 'detail' }, [
      name,
      el('span', { textContent: p.by?.split(', long thought')[0] || 'My music' }),
    ]);
    const level =
      p.level || (versions && (versions.length === 1 ? arrangementLevels[versions[0].label] : 'All levels'));
    if (level)
      detail.append(
        el('div', { className: 'level', attrs: { 'data-level': level } }, [
          el('i'),
          level,
          el('span', { className: 'genre', textContent: p.genre }),
        ]),
      );
    if (versions)
      detail.append(
        el(
          'div',
          { className: 'versions' },
          versions.map((v) =>
            el('button', {
              textContent: v.label,
              attrs: { 'aria-label': p.title + ': ' + v.label, title: arrangementLevels[v.label] },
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
            forget(id);
            message.textContent = 'Removed ' + p.title;
            refresh();
          },
        }),
      );
    return el('article', { className: 'shelf-piece' }, [art, detail, heart]);
  }
  function render() {
    if (overview.firstChild?.dispose && overview.dataset.page === state.page) return;
    overview.firstChild?.dispose?.();
    overview.dataset.page = state.page;
    hero.hidden = state.page !== 'Library';
    hint.hidden = state.page !== 'My music';
    heading.textContent = state.page === 'Library' ? 'Song library' : state.page;
    const inLibrary = ['Library', 'My music', 'Favourites'].includes(state.page);
    for (const b of nav.children)
      selected(b, b.textContent === (inLibrary ? 'Library' : state.page === 'Progress' ? 'Progress' : 'Home'));
    for (const b of extra.children) selected(b, b.textContent === state.page);
    overview.hidden = inLibrary;
    overview.nextElementSibling.hidden = !inLibrary;
    if (!inLibrary) {
      overview.replaceChildren(
        ...dashboard(state.page, [STARTER, ...songs, ...saved], open, navigate, state.topic),
      );
      return;
    }
    overview.replaceChildren();
    difficulty.control.value = state.difficulty;
    genre.control.value = state.genre;
    signature.control.value = state.signature;
    skill.control.value = state.skill;
    length.control.value = state.length;
    const advanced = [state.skill, state.length, state.signature].filter(Boolean).length;
    toggleMore.textContent =
      (state.more ? 'Fewer filters' : 'More filters') + (advanced ? ' (' + advanced + ')' : '');
    toggleMore.setAttribute('aria-expanded', String(!!state.more));
    more.hidden = !state.more || !hint.hidden;
    clear.hidden = !state.difficulty && !state.genre && !advanced;
    for (const b of layouts.children) selected(b, b.getAttribute('aria-label') === state.layout + ' view');
    categories.hidden = !hint.hidden;
    const results = [...saved, ...songs, STARTER].filter((p) => {
      if (state.page === 'Favourites' && !favourites.has(idOf(p))) return false;
      if (state.page === 'My music' && (!p.id || p.file)) return false;
      if (state.genre && state.genre !== p.genre && !(state.genre === 'Christmas' && p.holiday)) return false;
      if (!(p.versions || [p]).some(matches)) return false;
      return normalise(p.title + ' ' + (p.by || '')).includes(normalise(state.query.trim()));
    });
    count.textContent = results.length;
    grid.className = 'songs ' + state.layout;
    grid.replaceChildren(...results.map(card));
    empty.hidden = results.length > 0 || !loaded;
    empty.textContent =
      state.query || !clear.hidden
        ? 'No matches. Try another search or filter.'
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
      ['melodies', 'classics', 'christmas', 'repertoire', 'pop', 'facts'].map(async (name) => {
        const response = await fetch(new URL('library/' + name + '.json', PIECES_URL));
        const data = await response.json();
        if (name === 'facts') {
          facts = data;
          return [];
        }
        return data.pieces;
      }),
    );
    if (closed) return;
    warning.hidden = shelves.every((s) => s.status === 'fulfilled');
    const [melodies, classics, carols, repertoire, pop] = shelves.map((s) => s.value || []);
    classics.forEach((p, i) => {
      p.cover = [2, 4, 5][i];
    });
    carols.forEach((p, i) => {
      p.genre = 'Christmas';
      p.cover = [6, 0, 7, 4][i % 4];
    });
    const picks = ['Für Elise · Theme', 'Sakura Sakura', 'Minuet in G', 'Drunken Sailor'];
    const rank = (p) => (picks.includes(p.title) ? picks.indexOf(p.title) : picks.length);
    songs = [...melodies, ...classics, ...carols, ...pop, ...repertoire].sort((a, b) => rank(a) - rank(b));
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
      const midi = /\.midi?$/i.test(file.name);
      if (midi && file.size > 4 * 1024 * 1024) throw Error('Too large');
      const source = midi ? readMidi(await file.arrayBuffer()) : file;
      await new ScoreView(proof).load(source);
      await savePiece({ id: crypto.randomUUID?.() ?? `piece-${Date.now()}`, title, source });
      message.textContent = `Added ${title}`;
    } catch {
      message.textContent = /\.midi?$/i.test(file.name)
        ? 'Use a single-meter MIDI type 0 or 1 file up to 4 MB, 256 bars and 5,000 notes.'
        : UNREADABLE;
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
    if (location.hash === '#courses' && state.page === 'Courses') {
      const first = overview.querySelector('.course');
      if (first) {
        first.open = true;
        first.scrollIntoView({ block: 'start' });
      }
      history.replaceState(null, '', location.pathname + location.search);
    } else if (state.top) window.scrollTo(0, state.top);
    state.top = 0;
  });
  return {
    close() {
      overview.firstChild?.dispose?.();
      closed = true;
    },
  };
}
