// The list of pieces: the built-in one, the files added from this device, and the shelves of the library.
import { el } from './dom.js';
import { listPieces, getPiece, savePiece, deletePiece } from '../store/db.js';
import { ScoreView } from '../score/view.js';

const STARTER = { id: 'starter', title: 'Ode to Joy', detail: 'Beethoven. Built in.' };
const STARTER_URL = new URL('../../pieces/starter.musicxml', import.meta.url);
const PIECES_URL = new URL('../../pieces/', import.meta.url);
const SHELVES = ['christmas', 'classics'];       // pieces/library/<name>.json, in the order shown
const UNREADABLE = 'This file could not be read as sheet music';
const NEEDS_CONNECTION = 'This piece needs a connection the first time it is opened.';
const NO_LIBRARY = 'The library could not be loaded. Check the connection and open this screen again.';
const ACCEPT = '.musicxml,.xml,.mxl';
let place = 0;                                   // how far down the list a library piece was opened from

export function mountLibrary(host, { onOpen, onBack }) {
  const back = el('button', { type: 'button', className: 'back', textContent: 'Home' });
  const list = el('ul', { className: 'pieces' });
  const add = el('button', { type: 'button', className: 'action action-main', textContent: 'Add a piece' });
  const input = el('input', { type: 'file', hidden: true });
  // Some phones grey out files whose kind they do not know. This opens the chooser with no filter.
  const anyFile = el('button', { type: 'button', className: 'text-link', textContent: 'File greyed out? Choose from all files' });
  const shelves = el('div', { className: 'shelves' });
  const message = el('p', { className: 'library-message', attrs: { role: 'status' } });
  // A new file is drawn once in this off-screen box, to prove it can be read before it is kept.
  const proof = el('div', { className: 'library-proof', attrs: { 'aria-hidden': 'true' } });
  input.setAttribute('accept', ACCEPT);
  host.replaceChildren(el('div', { className: 'library' }, [
    back,
    el('h1', { textContent: 'Pieces' }),
    list,
    add, input,
    el('p', { className: 'library-hint', textContent: 'Notation files from this device: .musicxml, .xml or .mxl.' }),
    anyFile,
    shelves,
    message, proof,
  ]));
  let closed = false;

  function row({ id, title, detail }, open) {
    const openButton = el('button', { type: 'button', className: 'piece-open', textContent: title });
    openButton.addEventListener('click', open);
    const parts = [openButton];
    if (detail) parts.push(el('span', { className: 'piece-detail', textContent: detail }));
    if (id !== STARTER.id) {
      const remove = el('button', { type: 'button', className: 'piece-remove', textContent: 'Remove', attrs: { 'aria-label': `Remove ${title}` } });
      remove.addEventListener('click', async () => {
        if (!confirm(`Remove ${title} from this device?`)) return;
        await deletePiece(id);
        message.textContent = `Removed ${title}`;
        refresh();
      });
      parts.push(remove);
    }
    return el('li', { className: 'piece' }, parts);
  }

  async function openStarter() {
    try {
      const response = await fetch(STARTER_URL);
      if (!response.ok) throw new Error('missing');
      place = 0;
      onOpen({ id: STARTER.id, title: STARTER.title, source: await response.text() });
    } catch {
      message.textContent = 'The built-in piece could not be loaded. Check the connection and try again.';
    }
  }

  async function refresh() {
    const saved = await listPieces().catch(() => []);
    if (closed) return;
    list.replaceChildren(row(STARTER, openStarter), ...saved.map((piece) => row(piece, async () => {
      const full = await getPiece(piece.id);
      place = 0;
      if (full) onOpen(full);
    })));
  }

  /** Open one version of a library piece. Its file is fetched now, and kept by the browser for the next time. */
  async function openFromLibrary(title, file) {
    message.textContent = `Opening ${title}`;
    try {
      const response = await fetch(new URL(file, PIECES_URL));
      if (!response.ok) throw new Error('missing');
      const source = await response.blob();
      if (closed) return;
      place = document.scrollingElement.scrollTop;
      onOpen({ id: `library:${file}`, title, source });
    } catch {
      if (!closed) message.textContent = NEEDS_CONNECTION;
    }
  }

  /** One piece of a shelf. A piece that comes in steps gets a button for each, easiest first. */
  function shelfRow(piece) {
    const detail = [piece.by, piece.level].filter(Boolean).map((part) => `${part}.`).join(' ');
    const parts = [];
    if (piece.versions) {
      parts.push(el('span', { className: 'shelf-name', textContent: piece.title }));
      if (detail) parts.push(el('span', { className: 'piece-detail', textContent: detail }));
      parts.push(el('span', { className: 'shelf-steps' }, piece.versions.map((version) => {
        const title = `${piece.title}: ${version.label}`;
        const button = el('button', { type: 'button', className: 'shelf-step', textContent: version.label, attrs: { 'aria-label': title } });
        button.addEventListener('click', () => openFromLibrary(title, version.file));
        return button;
      })));
    } else {
      const button = el('button', { type: 'button', className: 'shelf-name', textContent: piece.title });
      button.addEventListener('click', () => openFromLibrary(piece.title, piece.file));
      parts.push(button);
      if (detail) parts.push(el('span', { className: 'piece-detail', textContent: detail }));
    }
    return el('li', { className: 'piece shelf-piece' }, parts);
  }

  async function showShelves() {
    let loaded;
    try {
      loaded = await Promise.all(SHELVES.map(async (name) => {
        const response = await fetch(new URL(`library/${name}.json`, PIECES_URL));
        if (!response.ok) throw new Error('missing');
        return response.json();
      }));
    } catch {
      if (!closed) shelves.replaceChildren(el('p', { className: 'shelf-note', textContent: NO_LIBRARY }));
      return;
    }
    if (closed) return;
    shelves.replaceChildren(...loaded.map((shelf) => el('section', { className: 'shelf' }, [
      el('h2', { className: 'shelf-title', textContent: shelf.title }),
      el('p', { className: 'shelf-note', textContent: shelf.note }),
      el('ul', { className: 'pieces' }, shelf.pieces.map(shelfRow)),
    ])));
    if (place > 0) document.scrollingElement.scrollTop = place;      // back from a piece: the list is where it was left
  }

  async function addFile(file) {
    message.textContent = 'Reading the file';
    // Downloaded files often come with underscores for spaces.
    const title = file.name.replace(/\.[^.]+$/, '').replace(/[_\s]+/g, ' ').trim() || file.name;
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

  back.addEventListener('click', () => { place = 0; onBack(); });
  const choose = (filtered) => {
    if (filtered) input.setAttribute('accept', ACCEPT); else input.removeAttribute('accept');
    input.click();
  };
  add.addEventListener('click', () => choose(true));
  anyFile.addEventListener('click', () => choose(false));
  input.addEventListener('change', () => {
    const file = input.files[0];
    input.value = '';
    if (file) addFile(file);
  });
  refresh();
  showShelves();

  return { close() { closed = true; } };
}
