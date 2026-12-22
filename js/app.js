// Screen switching: the list of pieces, the player and the microphone check.
import { el } from './ui/dom.js';
import { mountLibrary } from './ui/library.js';
import { mountPlayer } from './ui/player.js';
import { mountDiagnostics } from './ui/diagnostics.js';

const host = document.getElementById('app');
const testing = new URLSearchParams(location.search).has('test');
let screen = null;

const screens = {
  library: (destination) =>
    mountLibrary(host, {
      syllabusSlug: typeof destination === 'string' ? destination : undefined,
      yearSession: destination?.yearSession,
      onOpen: (piece) => show('player', piece),
      onDiagnostics: () => show('diagnostics'),
    }),
  player: (piece) =>
    mountPlayer(host, {
      piece,
      testing,
      onBack: () =>
        show(
          'library',
          piece.lesson?.yearWeek
            ? { yearSession: piece.lesson.yearWeek + '-' + piece.lesson.day }
            : piece.lesson?.slug && piece.lesson.id,
        ),
      onSyllabus: (slug) => show('library', slug),
      onNext: (lesson) => show('player', { ...piece, lesson, hand: lesson.hand }),
    }),
  diagnostics: () => {
    const back = el('button', { type: 'button', className: 'back', textContent: 'Home' });
    const body = el('div');
    back.addEventListener('click', () => show('library'));
    host.replaceChildren(el('div', { className: 'page' }, [back, body]));
    return mountDiagnostics(body);
  },
};

function show(name, detail) {
  screen?.close();
  window.scrollTo(0, 0);
  host.dataset.screen = name;
  screen = screens[name](detail);
}

show('library');

// Keep the app's files on the device, so it opens from the home screen with no connection.
if (!testing && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => {});
}
