// The player screen: the music, the microphone and the practice session, wired together.
import { el } from './dom.js';
import { noteNames } from './note-names.js';
import { ScoreView } from '../score/view.js';
import { Session } from '../practice/session.js';
import { StepListener } from '../listen/stream.js';
import { openMic } from '../listen/mic.js';
import { makeCoach, correction, drawKeys } from './coach.js';
import { loadPiano, playSteps, stopPlayback, primePlayback } from '../audio/playback.js';
import { getProgress, saveProgress } from '../store/db.js';

const CALIBRATE_S = 1.0;
const HANDS = [
  ['right', 'Right'],
  ['left', 'Left'],
  ['both', 'Both'],
];
const FINISHED = 'That is the whole piece. Play the first note to go again.';
const NOTHING = 'This hand has nothing to play in this piece.';
const ON_TRUST = 'Grey notes are too low or overlap other tones. Check them by ear.';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fill `host` with the player for one piece: { id, title, source }.
 * testing: also offer window.__test.verdict(v), to feed verdicts without a microphone.
 * Returns { close() }.
 */
export function mountPlayer(host, { piece, onBack, testing = false }) {
  const back = el('button', {
    type: 'button',
    className: 'back',
    textContent: 'Pieces',
    attrs: { 'aria-label': 'Pieces' },
  });
  const handButtons = HANDS.map(([hand, label]) =>
    el('button', {
      type: 'button',
      textContent: label,
      attrs: { role: 'radio', 'data-hand': hand, 'aria-checked': 'false' },
    }),
  );
  const listen = el('button', { type: 'button', className: 'bar-button', textContent: 'Listen' });
  listen.disabled = true;
  const remeasure = el('button', { type: 'button', className: 'bar-button', textContent: 'Re-measure room' });
  const scoreBox = el('div', { className: 'score' });
  const micButton = el('button', {
    type: 'button',
    className: 'status-mic',
    textContent: 'Allow microphone',
    disabled: true,
  });
  const message = el('p', { className: 'status-message', attrs: { role: 'status' } });
  const loopText = el('span', { className: 'status-loop' });
  const stopLoop = el('button', {
    type: 'button',
    className: 'bar-button',
    textContent: 'Stop loop',
    hidden: true,
  });
  const cleanText = el('span', { className: 'status-clean' });
  const coach = makeCoach(() => {
    pressed.clear();
    if (message.textContent === intro && coach.options.keys) say('');
    if (!coach.options.feedback) feedback.textContent = '';
    if (listener) listener.tuneCents = tuningOffset();
    refresh();
    view.fit();
  });
  const tuningOffset = () => 1200 * Math.log2(coach.options.tuning / 440);
  const settings = el('button', {
    className: 'bar-button coach-button',
    textContent: 'Coach',
    onclick: () => coach.panel.showModal(),
  });
  const tempo = el(
    'select',
    { attrs: { 'aria-label': 'Playback tempo' } },
    [40, 52, 60, 72, 84, 96, 108, 120, 144].map((bpm) =>
      el('option', { value: bpm, textContent: bpm + ' BPM', selected: bpm === 72 }),
    ),
  );
  const cue = el('strong', { className: 'cue' });
  const feedback = el('span', { className: 'feedback' });
  const keys = el('div', { className: 'keyboard', hidden: true });
  const pressed = new Set();
  let misses = 0;
  const hint = el('button', {
    className: 'bar-button',
    textContent: 'Hear note',
    onclick: () => playFromHere(true),
  });
  const mute = el('button', {
    className: 'bar-button',
    textContent: 'Mic off',
    hidden: true,
    onclick: () => {
      stopMic();
      micButton.hidden = false;
      say('');
      refresh();
    },
  });
  const guide = el('div', { className: 'guide' }, [cue, feedback, hint]);
  host.replaceChildren(
    el('div', { className: 'player' }, [
      el('header', { className: 'bar' }, [
        back,
        el('h1', { className: 'bar-title', textContent: piece.title }),
        el(
          'div',
          { className: 'hands', attrs: { role: 'radiogroup', 'aria-label': 'Hand to practise' } },
          handButtons,
        ),
        tempo,
        listen,
        settings,
      ]),
      scoreBox,
      guide,
      keys,
      coach.panel,
      el('footer', { className: 'status' }, [micButton, mute, remeasure, message, loopText, stopLoop, cleanText]),
    ]),
  );

  remeasure.hidden = true;
  loadPiano();
  const view = new ScoreView(scoreBox);
  let steps = [],
    session = null;
  let mic = null,
    listener = null,
    expecting = null;
  let opening = false,
    calibrating = false,
    playing = false,
    closed = false;
  let loopJustCleared = false,
    wakeLock = null;

  const intro = 'Play your piano with the mic or enable the keyboard in Coach.';
  const say = (text) => {
    message.textContent = text;
  };
  const barOf = (current) => (current ? steps[current.index].bar : null);
  const save = () => {
    saveProgress(piece.id, { cleanBars: session.cleanBars, hand: session.hand }).catch(() => {});
  };

  /** Tell the listener which step to wait for, but only when that has changed. */
  function expectCurrent() {
    if (!listener || !mic || calibrating || playing) return;
    const current = session.current;
    const wanted = current ? `${current.index}/${session.hand}` : 'nothing';
    if (wanted === expecting) return;
    expecting = wanted;
    listener.expect(current);
  }

  function tapKey(midi) {
    if (mic || playing || opening || !session.current) return;
    primePlayback();
    playSteps([{ t: 0, notes: [{ midi, duration: 0.12 }] }], { tuning: coach.options.tuning });
    const wanted = session.current.notes;
    if (!wanted.includes(midi)) {
      onVerdict({
        verdict: 'wrong',
        missing: wanted.filter((n) => !pressed.has(n)),
        wrong: [midi],
        unchecked: [],
      });
    } else {
      pressed.add(midi);
      if (wanted.every((n) => pressed.has(n)))
        onVerdict({ verdict: 'right', missing: [], wrong: [], unchecked: [] });
      else refresh();
    }
  }

  function resetHints() {
    pressed.clear();
    misses = 0;
    feedback.textContent = '';
  }

  function showCue(notes, bar) {
    const show = playing || coach.options.names || (misses > 0 && coach.options.feedback);
    cue.textContent = 'Bar ' + (bar + 1) + (show ? (playing ? ' · Playing ' : ' · Next ') + noteNames(notes) : '');
    keys.hidden = !coach.options.keys;
    if (!keys.hidden) drawKeys(keys, notes, show, pressed, playing || mic ? null : tapKey);
  }

  /** Bring the screen in line with the session. */
  function refresh() {
    if (!session) return;

    const current = session.current,
      loop = session.loop;
    guide.hidden = !current;
    if (current) showCue(current.notes, barOf(current));
    else keys.hidden = true;
    listen.disabled = !current || calibrating || opening;
    mute.hidden = remeasure.hidden = !mic;
    hint.disabled = playing || opening || calibrating;
    view.showStep(current ? current.index : null);
    view.showLoop(loop ? loop.bar : null);
    loopText.textContent = loop
      ? `Loop: ${loop.clean} of ${loop.target}`
      : loopJustCleared
        ? `Loop: ${session.cleanTarget} of ${session.cleanTarget}`
        : '';
    stopLoop.hidden = !loop;
    cleanText.textContent = `Clean bars: ${session.cleanBars.length} of ${session.bars}`;
    for (const button of handButtons)
      button.setAttribute('aria-checked', String(button.dataset.hand === session.hand));
    expectCurrent();
  }

  function onVerdict(verdict) {
    if (!session || playing || coach.panel.open) return;
    const barBefore = barOf(session.current);
    const result = session.onVerdict(verdict);
    if (result.ignored) return;
    if (result.moved) resetHints();
    else {
      pressed.clear();
      misses++;
      if (coach.options.feedback) feedback.textContent = correction(verdict);
      if (coach.options.repeat && misses >= 2 && !session.loop) {
        session.setLoop(barBefore);
        view.clearBar(barBefore);
        misses = 0;
        feedback.textContent = 'Try this bar from the start. Aim for three clean passes.';
      }
    }
    if (result.clearAll) view.clearAll(); // a new time through the piece starts with a clean sheet
    for (const { key, state } of result.marks) view.mark(key, state);
    for (const bar of result.clearBars) view.clearBar(bar); // a loop starting again, or a repeat going back
    loopJustCleared = result.loopCleared;
    if (verdict.verdict === 'right')
      say(result.finished ? FINISHED : verdict.unchecked.length > 0 ? ON_TRUST : '');
    else
      say(
        verdict.wrong.length > 0
          ? `Heard: ${noteNames(verdict.wrong)}`
          : `Not heard: ${noteNames(verdict.missing)}`,
      );
    refresh();
    if (result.moved && (barOf(session.current) !== barBefore || result.clearBars.length > 0 || result.finished))
      save(); // after every bar
  }

  async function startMic() {
    if (mic || opening || playing || closed || !session) return;
    stopPlayback();
    pressed.clear();
    opening = true;
    micButton.hidden = true;
    say('Opening the microphone');
    let opened;
    try {
      opened = await openMic();
    } catch (error) {
      opening = false;
      if (closed) return;
      say(error.message === 'mic-denied' ? 'Microphone access is off' : 'The microphone could not be opened');
      micButton.textContent = 'Try again';
      micButton.hidden = false;
      return;
    }
    opening = false;
    if (closed) {
      opened.close();
      return;
    }
    mic = opened;
    refresh();
    const firstTime = !listener || listener.rate !== mic.sampleRate;
    if (firstTime) listener = new StepListener({ sampleRate: mic.sampleRate, tuneCents: tuningOffset() });
    mic.onBlock((block) => {
      for (const event of listener.push(block)) if (event.type === 'verdict') onVerdict(event);
    });
    mic.onEnded(() => {
      stopMic();
      refresh();
      say('The microphone stopped');
      micButton.textContent = 'Try again';
      micButton.hidden = false;
    });
    if (firstTime) {
      await measureRoom();
    } else {
      say(session.current ? '' : NOTHING);
      expectCurrent();
    }
  }

  async function stopMic() {
    const open = mic;
    mic = null;
    expecting = null;
    listener?.expect(null);
    if (open) await open.close();
  }

  /** A second of quiet, so the listener knows the sound of the room. */
  async function measureRoom() {
    if (!mic || calibrating) return;
    calibrating = true;
    refresh();
    expecting = null;
    listener.expect(null);
    listener.calibrate(CALIBRATE_S);
    say('Stay quiet for a moment');
    await wait(CALIBRATE_S * 1000 + 250);
    calibrating = false;
    if (!closed && !playing) refresh();
    if (closed || !mic) return;
    say(session.current ? '' : NOTHING);
    expectCurrent();
  }

  /**
   * Play the music from the bar the marker is in to the end of the piece. With a bar looped, play that bar alone.
   * The marker follows the sound and comes back when it ends. The microphone is closed while the app makes sound.
   */
  async function playFromHere(single = false) {
    if (!session || opening || calibrating || !session.current) return;
    if (playing) {
      stopPlayback();
      return;
    }
    primePlayback();
    // The bar as it stands this time through: in a repeat, the music carries on from there in the order of playing.
    const from = session.current ? session.barSteps[0].index : 0;
    const toPlay = single ? [steps[session.current.index]] : session.loop ? session.barSteps : steps.slice(from);
    const wasListening = Boolean(mic);
    playing = true;
    pressed.clear();
    feedback.textContent = '';
    tempo.disabled = settings.disabled = hint.disabled = stopLoop.disabled = true;
    handButtons.forEach((b) => (b.disabled = true));
    mute.hidden = remeasure.hidden = micButton.hidden = true;
    listen.textContent = 'Stop';
    await stopMic();
    if (closed) return;
    say(
      single
        ? 'Listen to the next notes'
        : session.loop
          ? 'Playing the bar'
          : from === 0
            ? 'Playing the piece'
            : 'Playing from this bar',
    );
    await playSteps(toPlay, {
      hand: session.hand,
      bpm: Number(tempo.value),
      tuning: coach.options.tuning,
      onStep: (step) => {
        view.showStep(step.index);
        showCue(
          step.notes
            .filter((n) => session.hand === 'both' || n.staff === (session.hand === 'right' ? 0 : 1))
            .map((n) => n.midi),
          step.bar,
        );
      },
    });
    tempo.disabled = settings.disabled = hint.disabled = stopLoop.disabled = false;
    handButtons.forEach((b) => (b.disabled = false));
    micButton.hidden = wasListening;
    playing = false;
    listen.textContent = 'Listen';
    if (closed) return;
    say(session.current ? '' : NOTHING);
    refresh(); // the marker goes back to the note the player is on
    if (wasListening) await startMic();
  }

  function chooseHand(hand) {
    if (!session || playing || hand === session.hand) return;
    resetHints();
    session.setHand(hand);
    view.setHand(hand);
    loopJustCleared = false;
    say(session.current ? '' : NOTHING);
    refresh();
    save();
  }

  function tapBar(event) {
    if (!session || playing) return;
    const bar = view.barAt(event.clientX, event.clientY);
    if (bar === null) return;
    resetHints();
    if (session.loop?.bar === bar) {
      session.setLoop(null); // a second tap on the looped bar lets it go
    } else {
      session.setLoop(bar);
      if (session.loop?.bar !== bar) return; // the chosen hand has nothing to play in that bar
      view.clearBar(bar);
    }
    loopJustCleared = false;
    say('');
    refresh();
  }

  async function keepAwake() {
    try {
      const lock = await navigator.wakeLock?.request('screen');
      if (!lock) return;
      if (closed) lock.release().catch(() => {});
      else wakeLock = lock;
    } catch {
      /* the phone would not hold the screen on: nothing to do */
    }
  }
  const onVisible = () => {
    if (document.visibilityState === 'visible' && !closed) keepAwake();
  };
  const onResize = () => {
    // the phone was turned: lay the music out again
    if (!session) return;
    view.fit();
    if (!playing) view.showStep(session.current ? session.current.index : null);
  };

  const resizeObserver = new ResizeObserver(onResize);
  resizeObserver.observe(scoreBox);
  back.addEventListener('click', onBack);
  for (const button of handButtons) button.addEventListener('click', () => chooseHand(button.dataset.hand));
  listen.addEventListener('click', () => playFromHere());
  remeasure.addEventListener('click', () => {
    if (mic) measureRoom();
    else startMic();
  });
  micButton.addEventListener('click', startMic);
  stopLoop.addEventListener('click', () => {
    resetHints();
    session.setLoop(null);
    loopJustCleared = false;
    refresh();
  });
  scoreBox.addEventListener('click', tapBar);
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('resize', onResize);
  keepAwake();

  (async () => {
    try {
      steps = await view.load(piece.source);
    } catch {
      if (closed) return;
      micButton.hidden = true;
      say('This piece could not be opened.');
      return;
    }
    const saved = await getProgress(piece.id).catch(() => null);
    if (closed) return;
    session = new Session(steps, { hand: saved?.hand ?? 'both', cleanBars: saved?.cleanBars ?? [] });
    view.setHand(session.hand);
    say(coach.options.keys ? '' : intro);
    micButton.disabled = false;
    refresh();
    view.fit();
    if (piece.autoplay) playFromHere();
    if (testing) window.__test = { verdict: onVerdict };
  })();

  return {
    close() {
      closed = true;
      stopPlayback();
      stopMic();
      wakeLock?.release().catch(() => {});
      document.removeEventListener('visibilitychange', onVisible);
      resizeObserver.disconnect();
      window.removeEventListener('resize', onResize);
      if (testing) delete window.__test;
    },
  };
}
