import { el } from './dom.js';
import { weakBars } from '../store/history.js';

// Keep the original mode ID for saved history and scoring.
export const modeName = (value) => value === 'Learn' ? 'Note by note' : value;
export const scoreText = (value) => (value == null ? '—' : value + '%');
export function showResults(panel, result, practise, retry) {
  const bars = weakBars(result.errors);
  const metric = (name, value) => el('div', {}, [el('strong', { textContent: value }), name]);
  const delta = result.previous != null && result.accuracy != null ? result.accuracy - result.previous : null;
  panel.replaceChildren(
    el('div', {
      className: 'eyebrow',
      textContent: modeName(result.mode) + ' · ' + result.hand + ' · ' + result.bpm + ' BPM',
    }),
    el('h2', { textContent: result.title }),
    el('div', { className: 'metrics' }, [
      metric('Notes', scoreText(result.accuracy)),
      metric('Clean bars', result.clean + ' / ' + result.bars),
      ...(result.tolerance
        ? [metric('On beat', scoreText(result.rhythm)), metric('Steadiness', scoreText(result.consistency))]
        : []),
    ]),
    el('p', {
      textContent: result.tolerance
        ? 'On beat counts attacks within ' +
          result.tolerance +
          ' ms. Steadiness compares gaps between consecutive attacks with the score.'
        : 'Notes shows the share of checked attempts played correctly. Timing is free.',
    }),
  );
  if (result.lessonPassed)
    panel.append(el('strong', { textContent: 'Lesson complete ✓' }));
  if (result.timing) {
    const { early, late, silent } = result.timing;
    panel.append(
      el('p', { textContent: early + ' early · ' + late + ' late · ' + silent + ' without an attack' }),
    );
  }
  if (result.longest) panel.append(el('p', { textContent: 'Best run · ' + result.longest + ' correct in a row' }));
  if (delta !== null)
    panel.append(
      el('p', {
        textContent: (delta > 0 ? '+' : '') + delta + ' percentage points since the last matching practice.',
      }),
    );
  if (result.uncertain)
    panel.append(
      el('p', {
        textContent:
          result.uncertain +
          ' notes could not be verified by the microphone and were excluded from pitch scoring.',
      }),
    );
  if (result.unclearBars?.length)
    panel.append(el('p', {
      textContent: 'The mic heard only part of a chord in ' +
        (result.unclearBars.length === 1 ? 'bar ' : 'bars ') +
        result.unclearBars.map(bar => bar + 1).join(', ') + '. Those attempts were left unscored.',
    }));
  if (result.extras)
    panel.append(el('p', { textContent: result.extras + ' extra notes outside the timing windows.' }));
  if (bars.length)
    panel.append(
      el('h3', { textContent: 'Practise mistakes' }),
      el('p', { textContent: 'Choose a bar to repeat. The trickiest bars come first.' }),
      el(
        'div',
        { className: 'review' },
        bars.map((bar) =>
          el('button', {
            textContent: 'Bar ' + (bar + 1),
            onclick: () => {
              panel.close();
              practise(bar);
            },
          }),
        ),
      ),
    );
  panel.append(
    el('button', {
      className: 'primary',
      textContent: 'Try again',
      onclick: () => {
        panel.close();
        retry();
      },
    }),
    el('button', { textContent: 'Back to score', onclick: () => panel.close() }),
  );
  panel.showModal();
}
