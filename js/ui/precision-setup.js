import { checks, scoreSummary } from '../listen/precision.js';
import { el } from './dom.js';
import { noteNames } from './note-names.js';

const text = (tag, textContent, className = '') => el(tag, { textContent, className });
const titles = {
  tuning: 'Room & tuning', bass: 'Left hand', treble: 'Right hand', chord: 'Right-hand chords',
  even: 'Both hands evenly', left: 'Bring out the left hand', right: 'Bring out the right hand',
  refine: 'Check this key', check: 'Recognition check',
};

export function describeStep(step, index, total, diagram) {
  const { keys, stage } = step;
  const both = keys[0] < 60 && keys.length > 1;
  const hand = (label, notes) => el('div', { className: 'setup-hand' }, [
    text('strong', label + ' · ' + noteNames(notes)), diagram(notes),
  ]);
  let guide;
  if (keys.length === 1) {
    const octave = Math.floor(keys[0] / 12) - 1;
    const c = ['C2, two octaves below middle C', 'C3, one octave below middle C',
      'C4, middle C', 'C5, one octave above middle C'][octave - 2];
    guide = keys[0] === 60
      ? 'Find the pair of black keys near the centre. Middle C is just to their left.'
      : 'Start at ' + c + '. Play only the highlighted key with your ' +
        (keys[0] < 60 ? 'left' : 'right') + ' hand.';
  } else if (stage === 'check') {
    guide = 'Play these keys together once. We’ll score what the mic hears on this attempt.';
  } else if (stage === 'chord') {
    guide = 'Use your right hand only. Play the three highlighted keys together.';
  } else {
    guide = {
      even: 'Play the bass key and the chord together at your normal volume.',
      left: 'Play together. Keep the bass strong and play the right hand more softly.',
      right: 'Play together. Keep the right hand strong and play the bass more softly.',
    }[stage];
  }
  return {
    title: titles[stage],
    label: (stage === 'check' ? 'Check' : 'Precision') + ' · ' + (index + 1) + ' of ' + total,
    guide,
    visual: both ? el('div', { className: 'setup-hands' }, [
      hand('Left', keys.slice(0, 1)), hand('Right', keys.slice(1)),
    ]) : diagram(keys),
  };
}

export function scoreCard(profile) {
  const { results } = profile.precision;
  const { passed, weak } = scoreSummary(results);
  const card = el('div', { className: 'setup-score' }, [
    text('strong', 'Precision · ' + passed + ' of ' + checks.length + ' chords verified'),
    text('p', weak.length ? 'Hard to hear · ' + noteNames(weak) : passed < checks.length
      ? 'The mic also picked up extra notes.' : 'The mic picked up every key in the check.'),
    el('details', {}, [
      text('summary', 'See recognition check'),
      ...results.map(({ missing, extra }, i) => text('p', noteNames(checks[i]) + ' · ' +
        (missing.length ? 'Unclear ' + noteNames(missing) : extra ? '' : 'Verified') +
        (extra ? (missing.length ? ' · ' : '') + 'Extra sound' : ''))),
      text('p', 'These six combinations were left out of calibration. This checks how well the profile matched your playing here. It doesn’t predict your song scores.'),
    ]),
  ]);
  return card;
}

export function choice(label, time, explanation, onclick, recommended = false) {
  return el('button', { type: 'button', onclick, className: 'setup-choice' + (recommended ? ' preferred' : ''),
    attrs: { 'aria-label': label } }, [
    text('span', recommended ? 'Recommended · ' + time : time),
    text('strong', label), text('small', explanation),
  ]);
}
