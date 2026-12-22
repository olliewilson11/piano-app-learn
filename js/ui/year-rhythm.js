import { el } from './dom.js';
import { readScore } from './song-study.js';
import { playSteps, primePlayback, stopPlayback, tapPiano } from '../audio/playback.js';

// One tap per attack. Simultaneous notes share a tap, including the bass on a treble rest.
export function rhythmExcerpt(steps, task, bar = task.start) {
  const eligible = steps.filter(
    (s) =>
      s.bar >= task.start - 1 &&
      s.bar < task.end &&
      s.notes.some((n) => task.hand === 'both' || n.staff === (task.hand === 'right' ? 0 : 1)),
  );
  const start = eligible.findIndex((s) => s.bar >= bar - 1);
  const clip = eligible.slice(Math.max(0, Math.min(start, eligible.length - 4))).slice(0, 8);
  return clip.map((s, i) => ({
    i,
    bar: s.bar + 1,
    t: (s.at ?? s.t) - (clip[0].at ?? clip[0].t),
    notes: [{ midi: 67, duration: 0.055 }],
  }));
}
export function tapResult(clip, taps, bpm) {
  // The first tap anchors the attempt, so audio startup and reaction time do not affect the score.
  const delta = clip.slice(1).map((s, i) => taps[i + 1] - taps[0] - (s.t * 240000) / bpm);
  const tolerance = Math.min(160, 10000 / bpm);
  const missed = delta.findIndex((d) => Math.abs(d) > tolerance);
  const correct = delta.filter((d) => Math.abs(d) <= tolerance).length;
  return (
    correct +
    ' / ' +
    delta.length +
    ' taps in time after the first. ' +
    (missed < 0
      ? 'Try the same rhythm on the keys.'
      : 'Tap ' +
        (missed + 2) +
        ' came ' +
        (delta[missed] < 0 ? 'early. Let the previous sound last longer.' : 'late. Prepare the next tap sooner.'))
  );
}

export function rhythmLab(piece, task, bar, study) {
  const info = el('p', {
    attrs: { role: 'status' },
    textContent:
      'Listen to the attacks on one pitch. Copy their spacing on the pad. The first tap sets your start.',
  });
  const dots = el('div', { className: 'rhythm-dots', attrs: { 'aria-hidden': 'true' } });
  const options = el(
    'select',
    { attrs: { 'aria-label': 'Rhythm tempo' } },
    [1, 0.75, 0.5].map((rate) => {
      const value = Math.round(task.bpm * rate);
      return el('option', { textContent: value + ' BPM', value });
    }),
  );
  let taps = [],
    clip,
    serial = 0;
  function reset() {
    serial++;
    stopPlayback();
    taps = [];
    for (const dot of dots.children) dot.className = '';
    pad.disabled = !clip;
    info.textContent = 'Tap the rhythm from the first sound.';
  }
  const pad = el('button', {
    className: 'primary rhythm-pad',
    textContent: 'Tap rhythm',
    disabled: true,
    onclick: (event) => {
      if (taps.length === clip.length) reset();
      taps.push(event.timeStamp);
      tapPiano(67);
      dots.children[taps.length - 1].className = 'played';
      info.textContent =
        taps.length === clip.length
          ? tapResult(clip, taps, Number(options.value))
          : taps.length + ' / ' + clip.length;
    },
  });
  const hear = el('button', {
    className: 'bar-button',
    textContent: 'Hear rhythm',
    onclick: async () => {
      study.stop();
      reset();
      const token = serial;
      pad.disabled = true;
      try {
        primePlayback();
        info.textContent = 'Listen…';
        if (!clip) {
          const score = await readScore(piece, piece, true);
          if (!lab.isConnected || token !== serial) return;
          clip = rhythmExcerpt(score.steps, task, bar);
          const end = clip.at(-1).t;
          dots.replaceChildren(
            ...clip.map((s) => {
              const dot = el('i');
              dot.style.left = (100 * s.t) / end + '%';
              return dot;
            }),
          );
        }
        await playSteps(clip, {
          bpm: Number(options.value),
          onStep: (s) => {
            if (token === serial) dots.children[s.i].className = 'played';
          },
        });
        if (token === serial) {
          for (const dot of dots.children) dot.className = '';
          info.textContent = 'Your turn · ' + clip.length + ' taps from bar ' + clip[0].bar + '.';
          pad.disabled = false;
        }
      } catch {
        if (token === serial) info.textContent = 'Could not play the rhythm. Check your connection and try again.';
      }
    },
  });
  options.onchange = reset;
  const lab = el('details', { className: 'year-task rhythm-lab' }, [
    el('summary', { textContent: 'Tap the rhythm · ' + piece.title }),
    info,
    el('div', { className: 'year-row' }, [
      hear,
      options,
      el('button', { className: 'bar-button', textContent: 'Reset', onclick: reset }),
    ]),
    dots,
    pad,
  ]);
  lab.ontoggle = () => {
    if (!lab.open) reset();
  };
  return lab;
}
