// The list of pieces: the built-in one, then the files added from this device.
import { el } from './dom.js';
import { listPieces, getPiece, savePiece, deletePiece } from '../store/db.js';
import { ScoreView } from '../score/view.js';

const STARTER = { id: 'starter', title: 'Ode to Joy', detail: 'Beethoven. Built in.' };
const STARTER_URL = new URL('../../pieces/starter.musicxml', import.meta.url);
const UNREADABLE = 'This file could not be read as sheet music';
const ACCEPT = '.musicxml,.xml,.mxl';

export function mountLibrary(host, { onOpen, onBack }) {
  const back = el('button', { type: 'button', className: 'back', textContent: 'Home' });
  const list = el('ul', { className: 'pieces' });
  const add = el('button', { type: 'button', className: 'action action-main', textContent: 'Add a piece' });
  const input = el('input', { type: 'file', hidden: true });
  // Some phones grey out files whose kind they do not know. This opens the chooser with no filter.
  const anyFile = el('button', { type: 'button', className: 'text-link', textContent: 'File greyed out? Choose from all files' });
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
      if (full) onOpen(full);
    })));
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

  back.addEventListener('click', onBack);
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

  return { close() { closed = true; } };
}
