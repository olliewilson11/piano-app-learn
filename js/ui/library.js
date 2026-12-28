import { prepareMicContext } from '../listen/mic.js';
import { coachSettings } from './coach.js';
import { soundButton } from './sound.js';
import { pianoSetup } from './piano-setup.js';
import { commercial, premiumAccess, canImport, hasCoach, coachPlan } from './premium.js';
import { editions, levels, versionID } from '../score/arrange.js';
import { readScore, songTools, studyLessons } from './song-study.js';
import { readingScore } from '../score/theory.js';
import { readMidi } from '../score/midi.js';
import { findLesson } from './courses.js';
import { dashboard } from './dashboard.js';
import { forget, historyLog } from '../store/history.js';
import { el } from './dom.js';
import { icon } from './icons.js';
import { listPieces, attachCoachPlan, savePiece, deletePiece } from '../store/db.js';
import { ScoreView } from '../score/view.js';
import { stopPlayback } from '../audio/playback.js';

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
// The main bar owns destinations. Local switches change the view within one
// destination. Playing, listening and practising are actions on a score.
const destinations = [
  { name: 'Home', glyph: 'home', pages: ['Home'] },
  { name: 'Learn', glyph: 'courses', pages: ['Piano year', 'Theory', 'Skill'] },
  { name: 'Songs', glyph: 'theory', pages: ['All songs', 'In progress', 'Favourites', 'My music'] },
  { name: 'Progress', glyph: 'progress', pages: ['Progress'] },
];
const destination = (page) => destinations.find((tab) => tab.pages.includes(page));
const visits = new Map();
const state = {
  page: ['#piano-year', '#syllabus', '#courses'].includes(location.hash) ? 'Piano year' : 'Home',
  topic: undefined,
  origin: null,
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
const preferences = new Map();
const favourites = new Set();
try {
  for (const id of JSON.parse(localStorage.getItem('favourites') || '[]')) favourites.add(id);
} catch {}
const button = (label, glyph, onclick, className = '') =>
  el('button', { className, onclick }, [icon(glyph), label]);
const selected = (node, value) => node.setAttribute('aria-pressed', String(value));
const normalise = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function mountLibrary(host, { onOpen, onDiagnostics, skillSlug, snapshot }) {
  if (snapshot) Object.assign(state, snapshot);
  if (state.page === 'Courses') state.page = 'Piano year';
  if (['Library', 'Practice'].includes(state.page)) state.page = 'All songs';
  if (!destination(state.page)) state.page = 'Home';
  if (skillSlug) Object.assign(state, { page: 'Skill', topic: skillSlug, top: 0 });
  history.replaceState({ library: state }, '');
  // Remember the exact list, scroll position, or lesson to return to. Only
  // navigation state goes into browser history, never the score or recording.
  function rememberPage() {
    if (overview.firstChild?.getTopic) state.topic = overview.firstChild.getTopic();
    state.top = window.scrollY;
    visits.set(destination(state.page), { ...state });
    history.replaceState({ library: state }, '');
  }
  let closed = false,
    saved = [],
    songs = [],
    loaded = false;
  const nav = el('nav', { attrs: { 'aria-label': 'Main' } }, destinations.map((tab) =>
    button(tab.name, tab.glyph, () => {
      if (tab === destination(state.page)) return window.scrollTo(0, 0);
      const last = visits.get(tab);
      navigate(last?.page || tab.pages[0], last?.topic, { restored: last });
    }),
  ));
  function switcher(name) {
    const views = destinations.find((tab) => tab.name === name).pages.filter((page) => page !== 'Skill');
    return el('div', { className: 'views', attrs: { role: 'group', 'aria-label': name + ' views' } },
      views.map((page) => el('button', {
        textContent: page,
        onclick: () => {
          if (state.page === page) return;
          const fromExercise = state.page === 'Skill' && state.origin?.page === page;
          navigate(page, fromExercise ? state.origin.topic : undefined);
        },
      })),
    );
  }
  const learning = switcher('Learn');
  const collections = switcher('Songs');
  const brand = el('h1', { className: 'brand' }, [el('span', { className: 'logo' }), 'Piano Practice']);
  const check = button('Microphone check', 'mic', () => {
    rememberPage();
    onDiagnostics();
  }, 'check');
  const setup = pianoSetup(host, () => {
    overview.firstChild?.pauseInput?.();
    cancelOpening();
    study.stop();
  });
  const heading = el('h2', { textContent: 'Song library' });
  const songHint = el('p', { className: 'song-hint' }, [
    el('strong', { textContent: 'Practice' }), ' teaches you one section at a time. ',
    el('strong', { textContent: 'Free play' }), ' opens the whole score.',
  ]);
  const overview = el('section', { className: 'overview' });
  const count = el('span', { className: 'count' });
  const search = el('input', {
    type: 'search',
    value: state.query,
    placeholder: 'Search music',
    attrs: { 'aria-label': 'Search songs or composers' },
  });
  const input = el('input', { type: 'file', hidden: true, accept: ACCEPT });
  const add = button(
    'Add a piece',
    'plus',
    () => {
      if (!canImport()) return showPremium();
      input.accept = ACCEPT;
      input.click();
    },
    'add',
  );
  const consent = el('input', { type: 'checkbox' });
  const studio = el('div', { className: 'import-studio' });
  const hint = el('div', { className: 'import-hint' }, [
    'Import MusicXML, XML, MXL or MIDI from your device. MIDI simplifies rhythms to sixteenths, splits at middle C and shortens overlapping notes. For printed PDFs, convert to MusicXML with Audiveris first. ',
    el('button', {
      className: 'text-link',
      textContent: 'Choose from all files',
      onclick: () => {
        if (!canImport()) return showPremium();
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
  const difficulty = filter('difficulty', 'Difficulty', 'All levels', levels);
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
    el('header', { className: 'mast' }, [
      el('div', { className: 'wrap' }, [
        brand, nav, el('div', { className: 'audio-tools' }, [soundButton(() => overview.firstChild?.pauseInput?.()), check, setup.open]),
      ]),
    ]),
    el('div', { className: 'wrap library' }, [
      setup.invite, setup.reminder,
      learning,
      overview,
      el('div', { className: 'catalogue' }, [
        collections,
        el('div', { className: 'tools' }, [
          heading,
          count,
          el('label', { className: 'search' }, [icon('search'), search]),
          add,
          input,
        ]),
        studio,
        hint,
        el('div', { className: 'filters' }, [categories, layouts]),
        more,
        warning,
        songHint,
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
  const catalogue = host.querySelector('.catalogue');
  const study = songTools(host, open);
  const showPremium = premiumAccess(host, () => {
    navigate('My music');
    message.textContent = canImport()
      ? 'Premium ready. Choose Add a piece.'
      : 'Free plan active. Your saved music is still here.';
  });
  let request = 0, preparedMic = null;
  function cancelOpening() {
    request++;
    preparedMic?.close().catch(() => {});
    preparedMic = null;
  }
  function navigate(page, topic, { restored, startSession } = {}) {
    cancelOpening();
    const replace = state.page === page;
    rememberPage();
    if (state.page === 'Piano year') stopPlayback();
    const openingSkill = page === 'Skill' && ['Theory', 'Piano year'].includes(state.page);
    Object.assign(state, {
      page, topic, top: 0,
      origin: openingSkill ? { page: state.page, topic: state.topic } : null,
      query: '', difficulty: '', genre: '', signature: '', skill: '', length: '', more: false,
    }, restored);
    if (replace) history.replaceState({ library: state }, '');
    else history.pushState({ library: state }, '');
    search.value = state.query;
    message.textContent = '';
    render();
    window.scrollTo(0, state.top);
    if (loaded) state.top = 0;
    if (startSession) {
      const session = overview.firstChild;
      if (session.startSession) session.startSession();
      else session.querySelector('.year-task.current')?.scrollIntoView({ block: 'start' });
    }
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
    prepared = null,
  ) {
    cancelOpening();
    const sequence = request;
    if (state.page === 'Piano year') stopPlayback();
    study.stop();
    if (!lesson && !autoplay && coachSettings().autoMic) preparedMic = prepareMicContext();
    message.textContent = 'Opening ' + piece.title;
    try {
      const restore = lesson?.id.includes('#auto') && !prepared;
      const reading = piece.seed != null;
      const full = reading
        ? { ...piece, source: readingScore(piece) }
        : piece.source
          ? piece
          : prepared || (await readScore(piece, version, restore));
      if (restore) {
        const list = studyLessons(full, piece.plan);
        const previous = list.find((l) => l.id === lesson.id);
        lesson = lesson.advance && previous?.next ? previous.next : previous || lesson;
        hand = lesson.hand;
      }
      if (closed || sequence !== request) return;
      rememberPage();
      // Transfer ownership before onOpen closes this library.
      const audio = preparedMic;
      preparedMic = null;
      onOpen({
        returnTo: destination(state.page).name,
        sightReading: !lesson && reading && reviewBar === null,
        id: full.id,
        title: full.title,
        source: full.source,
        reviewBar,
        hand: hand || piece.hand,
        resumeBar,
        bpm: bpm || piece.bpm,
        lesson,
        autoplay,
      }, audio);
    } catch {
      if (closed || sequence !== request) return;
      cancelOpening();
      message.textContent = 'This piece needs a connection the first time it is opened.';
    }
  }
  const idOf = (p) => p.id || p.file || p.versions[0].file;
  function matches(version) {
    const f = facts[version.file];
    const skill = version.variant
      ? { Beginner: 'Melody only', Easy: 'Two hands', Intermediate: 'Two hands', Advanced: 'Chords' }[
          version.variant
        ]
      : f?.skill;
    if (state.signature && (version.variant ? 'No sharps or flats' : f?.signature) !== state.signature)
      return false;
    if (state.skill && skill !== state.skill) return false;
    if (
      state.length &&
      (!f || state.length !== (f.bars <= 8 ? '1–8 bars' : f.bars <= 16 ? '9–16 bars' : '17+ bars'))
    )
      return false;
    return !state.difficulty || (version.level || arrangementLevels[version.label]) === state.difficulty;
  }

  // Use the most recently practised arrangement when returning to a song.
  const learningSongs = new Map();
  const seen = new Set();
  for (const e of historyLog()) {
    if (!e.lesson?.startsWith(e.id + '#') || seen.has(e.id)) continue;
    seen.add(e.id);
    const l = e.section || findLesson(e);
    if (l && !(e.lessonPassed && l.number === l.total)) learningSongs.set(e.id, learningSongs.size);
  }
  const rank = (p, v) => learningSongs.get(versionID(p, v)) ?? Infinity;
  const eligible = (p, v) => matches(v) && (state.page !== 'In progress' || learningSongs.has(versionID(p, v)));
  function card(p) {
    // Keep favourites tied to the song even when just one arrangement matches.
    const available = editions(p).filter((v) => eligible(p, v));
    if (state.page === 'In progress') available.sort((a, b) => rank(p, a) - rank(p, b));
    let choice = available.find((v) => versionID(p, v) === preferences.get(idOf(p))) || available[0];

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
      onclick: () => open(p, choice),
    });
    const art = p.file?.startsWith('library/modern/')
      ? el(
          'div',
          {
            className: 'sleeve',
            style: '--hue:' + ((p.cover * 47 + p.bpm * 2) % 360) + 'deg;--tilt:' + (p.bpm - 86) + 'deg',
            attrs: { 'aria-hidden': 'true' },
          },
          [el('i'), el('span', { textContent: p.bpm + ' BPM' })],
        )
      : el('img', { alt: '', src: 'art/' + (p.cover ?? 6) + '.webp', loading: 'lazy' });
    const detail = el('div', { className: 'detail' }, [
      name,
      el('span', {
        attrs: !p.file && p.id ? { 'data-coach-id': p.id } : {},
        textContent:
          p.by?.split(', long thought')[0].replace(' · Piano Practice', '') ||
          (p.plan || p.coached ? 'My music · AI coach' : 'My music'),
      }),
    ]);
    const levelOf = (v) => v.level || arrangementLevels[v.label] || 'Original';
    const levelText = el('span', { textContent: levelOf(choice) });
    function versionLabel(v) {
      return v.variant
        ? { Beginner: 'Simple tune', Easy: 'Bass notes', Intermediate: 'Moving bass', Advanced: 'Octaves' }[
            v.variant
          ]
        : v.label || 'Original';
    }
    const tag = el('div', { className: 'level', attrs: { 'data-level': levelOf(choice) } }, [
      el('i'),
      levelText,
      el('span', { className: 'genre', textContent: p.genre || 'My music' }),
    ]);
    detail.append(tag);
    const actions = el('div', { className: 'song-actions' });
    const preview = el('button', {
      className: 'song-preview', textContent: 'Preview',
      attrs: { 'aria-label': 'Preview ' + p.title, 'aria-pressed': 'false' },
      onclick: () => study.preview(p, choice, preview),
    });
    const selector = el(
      'select',
      { attrs: { 'aria-label': 'Arrangement for ' + p.title } },
      available.map((v, i) => el('option', { textContent: levelOf(v), value: String(i), selected: v === choice })),
    );
    selector.onchange = () => {
      study.stop();
      choice = available[Number(selector.value)];
      preferences.set(id, versionID(p, choice));
      tag.dataset.level = levelOf(choice);
      levelText.textContent = versionLabel(choice);
    };
    if (available.length > 1) {
      levelText.textContent = versionLabel(choice);
      tag.classList.add('edition');
      detail.append(selector);
    }
    actions.append(
      el('button', {
        textContent: 'Free play',
        attrs: { 'aria-label': 'Free play ' + p.title },
        onclick: () => open(p, choice),
      }),
      el('button', {
        textContent: 'Practice',
        attrs: { 'aria-label': 'Practice ' + p.title, 'aria-haspopup': 'dialog' },
        onclick: () => study.teach(p, choice),
      }),
    );
    if (p.versions && available.length === 1) levelText.textContent += ' · ' + choice.label;
    if (!p.file && p.id)
      detail.append(
        el('button', {
          className: 'piece-remove',
          textContent: 'Remove',
          attrs: { 'aria-label': 'Remove ' + p.title },
          onclick: async () => {
            if (!confirm('Remove ' + p.title + ' from this device?')) return;
            await deletePiece(id);
            for (const v of editions(p)) forget(versionID(p, v));
            message.textContent = 'Removed ' + p.title;
            refresh();
          },
        }),
      );
    return el('article', { className: 'shelf-piece' }, [art, detail, preview, actions, heart]);
  }
  function render() {
    if (closed) return;
    setup.offer(state.page === 'Home');
    // If a lesson opens before the catalogue finishes loading, defer the
    // refresh until the dialog closes so the requested score stays active.
    const dialog = host.querySelector('.study-panel[open]');
    if (dialog) {
      dialog.addEventListener('close', render, { once: true });
      return;
    }
    // Late library results must not close a workshop or release its microphone.
    if (state.page === 'Piano year' && overview.querySelector('.first-studio[open]')) return;
    study.stop();
    if (overview.firstChild?.dispose && overview.dataset.page === state.page && state.page !== 'Piano year') {
      overview.firstChild.updatePieces?.([STARTER, ...songs, ...saved]);
      return;
    }
    overview.firstChild?.dispose?.();
    overview.dataset.page = state.page;
    hint.hidden = state.page !== 'My music';
    studio.hidden = hint.hidden || !commercial;
    add.classList.toggle('locked', !canImport());
    add.setAttribute('aria-label', 'Add a piece');
    if (commercial)
      studio.replaceChildren(
        el('strong', {
          textContent: canImport() ? 'Premium · Personal song studio' : 'Premium · Learn your own music',
        }),
        ...(hasCoach()
          ? [
              el('label', {}, [
                consent,
                ' Use AI for the next import. Send note counts, chord sizes, jump distances, bass counts and bar lengths to the coach service and OpenAI. No file or title.',
              ]),
            ]
          : []),
        el('button', {
          className: 'bar-button',
          textContent: canImport() ? 'Manage Premium' : 'Explore Premium',
          onclick: showPremium,
        }),
      );
    if (hint.hidden) consent.checked = false;
    const section = destination(state.page);
    const inLibrary = section.name === 'Songs';
    document.title = (state.page === 'Skill' ? 'Exercise' : state.page) + ' · Piano Practice';
    destinations.forEach((tab, i) => {
      const b = nav.children[i];
      selected(b, tab === section);
      if (tab === section) b.setAttribute('aria-current', 'page');
      else b.removeAttribute('aria-current');
    });
    learning.hidden = section.name !== 'Learn';
    const view = state.page === 'Skill' ? state.origin?.page || 'Theory' : state.page;
    for (const group of [learning, collections]) {
      for (const b of group.children) selected(b, b.textContent === view);
    }
    overview.hidden = inLibrary;
    catalogue.hidden = !inLibrary;
    if (!inLibrary) {
      overview.replaceChildren(
        ...dashboard(state.page, [STARTER, ...songs, ...saved], open, navigate, state.topic, study, state.origin),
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
    const results = [...saved, STARTER, ...songs].filter((p) => {
      if (state.page === 'Favourites' && !favourites.has(idOf(p))) return false;
      if (state.page === 'My music' && (!p.id || p.file)) return false;
      if (state.genre && state.genre !== p.genre && !(state.genre === 'Christmas' && p.holiday)) return false;
      if (!editions(p).some((v) => eligible(p, v))) return false;
      return normalise(p.title + ' ' + (p.by || '')).includes(normalise(state.query.trim()));
    });
    if (state.page === 'In progress') {
      const position = (p) => Math.min(...editions(p).map((v) => rank(p, v)));
      results.sort((a, b) => position(a) - position(b));
    }
    songHint.hidden = !results.length;
    count.textContent = results.length;
    grid.className = 'songs ' + state.layout;
    grid.replaceChildren(...results.map(card));
    empty.hidden = results.length > 0 || !loaded;
    empty.textContent =
      state.query || !clear.hidden
        ? 'No matches. Try another search or filter.'
        : state.page === 'Favourites'
          ? 'Tap the heart on a piece to save it here.'
          : state.page === 'In progress'
            ? 'Choose Practice on a song and play a few notes. Your lessons will appear here.'
            : 'Add a piece to get started.';
  }
  async function refresh() {
    saved = await listPieces().catch(() => []);
    if (!closed) render();
  }
  async function load() {
    const shelves = await Promise.allSettled(
      ['melodies', 'classics', 'christmas', 'repertoire', 'pop', 'modern', 'facts'].map(async (name) => {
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
    const [melodies, classics, carols, repertoire, pop, modern] = shelves.map((s) => s.value || []);
    classics.forEach((p, i) => {
      p.cover = [2, 4, 5][i];
    });
    carols.forEach((p, i) => {
      p.genre = 'Christmas';
      p.cover = [6, 0, 7, 4][i % 4];
    });
    const picks = ['Neon Tide', 'Für Elise · Theme', 'Night Bus', 'Sakura Sakura', 'After Hours', 'Flashback'];
    const rank = (p) => (picks.includes(p.title) ? picks.indexOf(p.title) : picks.length);
    songs = [...modern, ...melodies, ...classics, ...carols, ...pop, ...repertoire].sort(
      (a, b) => rank(a) - rank(b),
    );
  }
  // Keep the first playable lesson independent of the model. Do not interrupt a running preview or lesson.
  async function planInBackground(id, view, pending) {
    const started = performance.now();
    let plan = null;
    try {
      plan = await coachPlan(view);
    } catch {
      // Local lessons are already available, including when offline.
    }
    try {
      if (!(await attachCoachPlan(id, plan))) return;
    } catch {
      plan = null;
    }
    performance.measure('piano.coach.' + (plan ? 'ready' : 'fallback'), { start: started });
    if (!closed && message.textContent === pending) {
      message.textContent = plan
        ? 'AI coaching ready. Open Practice for the new tips.'
        : 'AI unavailable. Local lessons are ready.';
    }
    if (plan) window.dispatchEvent(new CustomEvent('piano-coach-ready', { detail: id }));
  }
  function coachReady(event) {
    const piece = saved.find((p) => p.id === event.detail);
    if (piece) piece.coached = true;
    const badge = grid.querySelector('[data-coach-id="' + CSS.escape(event.detail) + '"]');
    if (badge) badge.textContent = 'My music · AI coach';
  }
  window.addEventListener('piano-coach-ready', coachReady);
  async function addFile(file) {
    const started = performance.now();
    const useAI = consent.checked && hasCoach();
    consent.checked = false;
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
      const view = new ScoreView(proof);
      await view.load(source);
      const id = crypto.randomUUID?.() ?? `piece-${Date.now()}`;
      await savePiece({ id, title, source, awaitingCoach: useAI });
      const pending = 'Added ' + title + ' · Local lessons ready. Preparing AI tips…';
      message.textContent = useAI ? pending : 'Added ' + title;
      if (useAI) void planInBackground(id, view, pending);
      if (!closed) {
        await refresh();
        if (useAI) performance.measure('piano.import.local-ready', { start: started });
      }
    } catch {
      message.textContent = /\.midi?$/i.test(file.name)
        ? 'Use a single-meter MIDI type 0 or 1 file up to 4 MB, 256 bars and 5,000 notes.'
        : UNREADABLE;
    }
    proof.replaceChildren();
  }

  search.oninput = () => {
    state.query = search.value;
    render();
  };
  input.onchange = () => {
    const file = input.files[0];
    input.value = '';
    if (file) {
      if (!canImport()) return showPremium();
      navigate('My music');
      addFile(file);
    }
  };
  render();
  Promise.all([refresh(), load()]).then(() => {
    if (closed) return;
    loaded = true;
    render();
    if (['#piano-year', '#syllabus', '#courses'].includes(location.hash))
      history.replaceState(history.state, '', location.pathname + location.search);
    if (state.top) {
      // The completed check can collapse on return. Aim at the next action instead
      // of restoring a scroll offset from a different-sized lesson plan.
      const next = overview.querySelector('.session-complete, .skills-complete ~ .year-task.current');
      if (next) next.scrollIntoView({ block: 'start' });
      else window.scrollTo(0, state.top);
    }
    state.top = 0;
  });
  return {
    close() {
      setup.dispose();
      cancelOpening();
      if (state.page === 'Piano year') stopPlayback();
      study.stop();
      window.removeEventListener('piano-coach-ready', coachReady);
      overview.firstChild?.dispose?.();
      closed = true;
    },
  };
}
