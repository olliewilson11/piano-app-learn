import { el } from './dom.js';
import { icon } from './icons.js';
import { mediaSelected, selectMedia, primePlayback, playSteps, stopPlayback } from '../audio/playback.js';

// A browser can report successful playback even when the physical speaker is
// silent. Let the listener compare outputs with exactly the same three notes.
export function soundButton(beforeTest) {
  const open = el(
    'button',
    {
      className: 'sound-check',
      attrs: { 'aria-label': 'Sound check', 'aria-haspopup': 'dialog' },
      title: 'Sound check',
      onclick: () => {
        beforeTest?.();
        const panel = el('dialog', {
          className: 'study-panel audio-prompt',
          attrs: { 'aria-label': 'Sound check' },
        });
        const status = el('p', { attrs: { role: 'status' } });
        const toggle = el('button', { className: 'bar-button' });
        let request = 0;
        function describe(media) {
          toggle.onclick = () => test(!media);
          toggle.textContent = media ? 'Try direct audio' : 'Try media audio';
          status.textContent =
            (media ? 'Media' : 'Direct') + ' audio selected. Listen for three rising notes.';
        }
        async function test(choice) {
          const id = ++request;
          if (choice !== undefined) selectMedia(choice);
          describe(mediaSelected());
          try {
            primePlayback();
            await playSteps(
              [60, 64, 67].map((midi, i) => ({
                t: i / 4,
                notes: [{ midi, duration: 0.24 }],
              })),
              { bpm: 112 },
            );
            if (id === request) describe(mediaSelected());
          } catch {
            if (id === request) status.textContent = 'Audio could not start. Try the other output.';
          }
        }
        panel.append(
          el('h2', { textContent: 'Sound check' }),
          status,
          el('p', {
            textContent:
              'Audio switches automatically if playback fails. If you still hear nothing, try the other output.',
          }),
          toggle,
          el('button', {
            className: 'bar-button',
            textContent: 'Replay notes',
            onclick: () => test(),
          }),
          el('button', { className: 'primary', textContent: 'Done', onclick: () => panel.close() }),
        );
        panel.onclose = () => {
          request++;
          stopPlayback();
          panel.remove();
        };
        document.body.append(panel);
        panel.showModal();
        test();
      },
    },
    [icon('speaker'), 'Sound'],
  );
  return open;
}
