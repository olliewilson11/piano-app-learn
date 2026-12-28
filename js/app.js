import { primePlayback } from './audio/playback.js';
import { prefersMedia } from './audio/media.js';
// Screen switching: the list of pieces, the player and the microphone check.
import { el } from './ui/dom.js';
import { mountLibrary } from './ui/library.js';
import { mountPlayer } from './ui/player.js';
import { mountDiagnostics } from './ui/diagnostics.js';

const host = document.getElementById('app');
const testing = new URLSearchParams(location.search).has('test');
let screen = null;
let lastScore;
history.scrollRestoration = 'manual';

function enter(name, piece, preparedMic) {
  history.pushState({ screen: name, id: piece?.id, library: history.state.library }, '');
  show(name, piece, preparedMic);
}

window.addEventListener('popstate', ({ state }) => {
  if (state?.screen === 'diagnostics') return show('diagnostics');
  if (state?.screen === 'player' && lastScore && lastScore.id === state.id)
    return show('player', { ...lastScore, autoplay: false });
  show('library', { snapshot: state?.library });
});

const screens = {
  library: (destination) =>
    mountLibrary(host, {
      snapshot: destination?.snapshot,
      skillSlug: typeof destination === 'string' ? destination : undefined,
      onOpen: (piece, preparedMic) => enter('player', piece, preparedMic),
      onDiagnostics: () => enter('diagnostics'),
    }),
  player: (piece, preparedMic) =>
    mountPlayer(host, {
      piece,
      preparedMic,
      testing,
      onBack: () => {
        // A checkpoint resumed from Home can return directly to its exercise.
        const { lesson } = piece;
        if (lesson?.slug && history.state.library.page !== 'Skill') return show('library', lesson.id);
        if (lesson?.yearWeek && history.state.library.page !== 'Piano year') {
          return show('library', {
            snapshot: { page: 'Piano year', topic: lesson.yearWeek + '-' + lesson.day, top: 0 },
          });
        }
        history.back();
      },
      onSkill: (slug) => show('library', slug),
      onNext: (lesson) => show('player', { ...piece, lesson, hand: lesson.hand }),
    }),
  diagnostics: () => {
    document.title = 'Microphone check · Piano Practice';
    const back = el('button', {
      type: 'button', className: 'back', textContent: 'Back', attrs: { 'aria-label': 'Back' },
    });
    const body = el('div');
    back.addEventListener('click', () => history.back());
    host.replaceChildren(el('div', { className: 'page' }, [back, body]));
    return mountDiagnostics(body);
  },
};

function show(name, detail, preparedMic) {
  screen?.close();
  window.scrollTo(0, 0);
  if (name === 'player') {
    lastScore = detail;
    document.title = detail.title + ' · Piano Practice';
  }
  host.dataset.screen = name;
  screen = screens[name](detail, preparedMic);
}

// The acknowledgement is independent of audio permissions and calibration.
// Keep it outside #app so navigation cannot dismiss it.
function welcomePianist(start) {
  const key = 'piano-input-ack-v1';
  const stores = ['localStorage', 'sessionStorage'];
  for (const store of stores) {
    let seen;
    try { seen = window[store].getItem(key); } catch {}
    if (seen === 'yes') return start();
  }
  const accept = el('button', { type: 'button', className: 'setup-main', textContent: 'I acknowledge' });
  const dialog = el('dialog', {
    className: 'piano-setup input-welcome',
    attrs: { 'aria-labelledby': 'input-title', 'aria-describedby': 'input-recommendation input-alternative' },
  }, [
    el('div', { className: 'setup-kicker', textContent: 'Welcome to Piano Practice' }),
    el('h2', { id: 'input-title', tabIndex: -1, autofocus: true, textContent: 'Playing on a real piano' }),
    el('div', { className: 'setup-content' }, [
      el('p', { id: 'input-recommendation', textContent:
        'We recommend a real piano or keyboard. Use your microphone, or connect a digital piano via MIDI if your browser supports it.' }),
      el('p', { id: 'input-alternative', textContent:
        'You can use on-screen keys in lessons. Real keys make it easier to learn finger spacing and how firmly to play each note.' }),
      el('p', { className: 'setup-privacy', textContent: 'You choose when to turn on the microphone.' }),
      accept,
    ]),
  ]);
  dialog.oncancel = (event) => event.preventDefault();
  accept.onclick = () => {
    for (const store of stores) {
      try {
        window[store].setItem(key, 'yes');
        break;
      } catch {}
    }
    dialog.close();
    dialog.remove();
    start();
  };
  document.body.append(dialog);
  dialog.showModal();
}
welcomePianist(() => show('library'));

// Unlock the shared piano on an actual iPhone gesture. Re-arm after returning
// from the lock screen. No note or microphone starts on page load.
if (prefersMedia()) {
  const unlock = () => {
    primePlayback();
    document.removeEventListener('touchend', unlock, true);
    document.removeEventListener('click', unlock, true);
  };
  const arm = () => {
    document.addEventListener('touchend', unlock, { capture: true, passive: true });
    document.addEventListener('click', unlock, true);
  };
  arm();
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) arm();
  });
}

// Keep the app's files on the device, so it opens from the home screen with no connection.
if (!testing && 'serviceWorker' in navigator) {
  navigator.serviceWorker.register(new URL('../sw.js', import.meta.url)).catch(() => {});
}
