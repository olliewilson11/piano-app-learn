// Screen switching: home, the list of pieces, the player and the microphone check.
import { el } from './ui/dom.js';
import { mountHome } from './ui/home.js';
import { mountLibrary } from './ui/library.js';
import { mountPlayer } from './ui/player.js';
import { mountDiagnostics } from './ui/diagnostics.js';

const host = document.getElementById('app');
const testing = new URLSearchParams(location.search).has('test');
let screen = null;

const screens = {
  home: () => mountHome(host, { onPlay: () => show('library'), onDiagnostics: () => show('diagnostics') }),
  library: () => mountLibrary(host, { onOpen: (piece) => show('player', piece), onBack: () => show('home') }),
  player: (piece) => mountPlayer(host, { piece, testing, onBack: () => show('library') }),
  diagnostics: () => {
    const back = el('button', { type: 'button', className: 'back', textContent: 'Home' });
    const body = el('div');
    back.addEventListener('click', () => show('home'));
    host.replaceChildren(el('div', { className: 'page' }, [back, body]));
    return mountDiagnostics(body);
  },
};

function show(name, detail) {
  screen?.close();
  host.dataset.screen = name;
  screen = screens[name](detail);
}

show('home');

// Keep the app's files on the device, so it opens from the home screen with no connection.
if (!testing && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => {});
}
