import { noteAccent } from './notes.js';
import { moveHint } from '../practice/first-week.js';
import { checkClock, concertPass, saveYear } from '../practice/piano-year.js';
import { stagesFor } from './syllabus-data.js';
import { finishLesson } from './courses.js';
import { practiceStats, timingStats } from '../practice/analytics.js';
import { measureA4 } from '../listen/tuning.js';
import { profileInput } from '../listen/profile.js';
import { chordName, fingers } from './hints.js';
// The player screen: the music, the microphone and the practice session, wired together.
import { historyLog, record, weakBars } from '../store/history.js';
import { timeline, nearest, strike, assess, percent } from '../practice/performance.js';
import { modeName, showResults } from './results.js';
import { el } from './dom.js';
import { noteName, noteNames } from './note-names.js';
import { ScoreView } from '../score/view.js';
import { Session } from '../practice/session.js';
import { combinedInput } from '../listen/combined.js';
import { StepListener } from '../listen/stream.js';
import { openMic } from '../listen/mic.js';
import { makeCoach, correction, drawKeys, pitchReadout, pianoReminder, preferredInput, rememberInput } from './coach.js';
import { loadPiano, tapPiano, tick, playSteps, stopPlayback, primePlayback } from '../audio/playback.js';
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

/**
 * Fill `host` with the player for one piece: { id, title, source }.
 * testing: also offer window.__test.verdict(v), to feed verdicts without a microphone.
 * Returns { close() }.
 */
export function mountPlayer(host, { piece, onBack, onNext, onSkill, testing = false, preparedMic = null }) {
  const backText = piece.lesson?.yearWeek ? 'Piano year' : piece.lesson?.slug ? 'Exercise' : 'Back';
  const back = el('button', {
    type: 'button',
    className: 'back',
    textContent: backText,
    attrs: { 'aria-label': backText },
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
  let cancelMeasurement;
  async function measurePitch() {
    const stream = mic || (await openMic());
    if (closed || !coach.panel.open) {
      if (stream !== mic) await stream.close();
      return null;
    }
    const measurement = measureA4(stream);
    cancelMeasurement = measurement.cancel;
    try {
      return await measurement.result;
    } finally {
      if (cancelMeasurement === measurement.cancel) cancelMeasurement = null;
      if (stream !== mic) await stream.close();
    }
  }
  // A generated sight-reading exercise is a theory lesson without a lesson id.
  const lessonKeys = !!(piece.lesson || piece.sightReading);
  const coach = makeCoach(
    () => {
      pressed.clear();
      if (mic) combined.enable(coach.options.combined);
      if (message.textContent === intro && lessonKeys && coach.options.keys) say('');
      if (!coach.options.feedback) feedback.textContent = '';
      if (listener) {
        listener.tuneCents = tuningOffset();
        listener.sensitivity = profileInput(coach.options).sensitivity;
      }
      view.magnify = coach.options.scale;
      view.colourHands(coach.options.colours);
      host.classList.toggle('night', !!coach.options.dark);
      refresh();
      view.fit();
    },
    measurePitch,
    { lessonKeys, firstWeek: piece.lesson?.yearWeek === 1 },
  );
  coach.panel.addEventListener('close', () => cancelMeasurement?.());
  const tuningOffset = () => 1200 * Math.log2(coach.options.tuning / 440);
  const settings = el('button', {
    className: 'bar-button coach-button',
    textContent: 'Coach',
    onclick: () => {
      pauseDetection();
      coach.panel.showModal();
    },
  });
  const modelBadge = el('span', { className: 'model-badge', hidden: true, attrs: { role: 'status' } });
  let assisted = 0;
  const combined = combinedInput((state, text) => {
    coach.modelStatus.textContent = text;
    settings.dataset.listener = state;
    settings.title = modelBadge.title = text || 'Practice coach';
    modelBadge.textContent = { active: assisted ? 'Combined · ' + assisted : 'Combined', loading: 'Loading AI…', recovering: 'Usual mic', fallback: 'Usual mic' }[state] || '';
    modelBadge.hidden = !mic || !modelBadge.textContent;
  }, event => {
    if (event.combined) modelBadge.textContent = 'Combined · ' + ++assisted;
    acoustic(event);
  });
  const tempo = el(
    'select',
    { attrs: { 'aria-label': 'Playback tempo' } },
    [40, 52, 60, 72, 84, 96, 108, 120, 144].map((bpm) =>
      el('option', { value: bpm, textContent: bpm + ' BPM', selected: bpm === 72 }),
    ),
  );
  const readout = pitchReadout();
  const cue = el('strong', { className: 'cue' });
  const feedback = el('span', { className: 'feedback' });
  const followHint = 'Miss a note? Retry it or keep playing.';
  const keys = el('div', { className: 'keyboard', hidden: true });
  const reminder = pianoReminder();
  const screenKeys = el('button', { className: 'bar-button', textContent: 'Screen keys', onclick: useScreen });
  function useScreen() {
    if (!coach.options.autoMic && preferredInput() !== 'touch') rememberInput('touch');
    if (!coach.options.keys) {
      coach.useScreen();
      view.fit();
    }
    say('');
  }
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
      coach.rememberMic(false);
      combined.enable(false);
      stopMic();
      micButton.hidden = false;
      say('');
      refresh();
    },
  });
  const mode = el(
    'select',
    { disabled: true, attrs: { 'aria-label': 'Practice mode' }, onchange: selectMode },
    ['Learn', 'Follow along', 'Performance', 'Echo', 'Memory', 'Smart'].map((value) =>
      el('option', { value, textContent: modeName(value) }),
    ),
  );
  const go = el('button', {
    className: 'bar-button primary',
    hidden: true,
    textContent: 'Start run',
    onclick: startRun,
  });
  const results = el('button', { className: 'bar-button', hidden: true, textContent: 'Results', onclick: report });
  const summary = el('dialog', { className: 'coach summary', attrs: { 'aria-label': 'Practice results' } });
  const connect = el('button', { className: 'bar-button', textContent: 'Connect MIDI', onclick: toggleMidi });
  const pedal = el('span', { className: 'pedal', hidden: true, textContent: 'Sustain' });
  function flash(notes) {
    if (keys.hidden) return;
    for (const n of notes) {
      const key = keys.querySelector('[data-midi="' + n + '"]');
      key?.animate([{ background: '#09a580', color: 'white' }, { opacity: 1 }], { duration: 280 });
    }
  }
  const lesson = piece.lesson;
  const check = checkClock(lesson);
  const independent = !!lesson?.independent;
  const firstWeek = lesson?.yearWeek === 1;
  const target = independent && !firstWeek ? 90 : 80;
  listen.hidden = independent;
  const directions = el('div', { className: 'directions' });
  const lessonDialog = el(
    'dialog',
    {
      className: firstWeek ? 'lesson-panel first-instructions' : 'lesson-panel',
      attrs: { 'aria-label': 'Lesson instructions' },
    },
    [directions],
  );
  const lessonButton = el('button', {
    className: 'bar-button lesson-button',
    textContent: 'Lesson',
    attrs: { 'aria-haspopup': 'dialog' },
    onclick: () => showLesson('Resume'),
  });
  const guide = el('div', { className: 'guide' }, [
    mode,
    go,
    el('div', { className: 'pitch-cues' }, [cue, readout.node]),
    pedal,
    feedback,
    results,
    hint,
    ...(lesson ? [lessonButton] : []),
  ]);
  const controls = el('button', {
    className: 'bar-button controls-toggle',
    textContent: lesson ? 'Controls' : 'Hide controls',
    attrs: { 'aria-controls': 'player-controls', 'aria-expanded': String(!lesson) },
    onclick: () => {
      const expanded = player.classList.toggle('controls-open');
      controls.setAttribute('aria-expanded', String(expanded));
      controls.textContent = expanded ? 'Hide controls' : 'Controls';
    },
  });
  function showLesson(action, result = '', passed = false, reviewBar = null) {
    // Pause judgement and discard pending strikes while reading the instructions.
    pauseDetection();
    const bars = lesson.start === lesson.end ? 'Bar ' + lesson.start : 'Bars ' + lesson.start + '–' + lesson.end;
    const hand = { right: 'Right hand', left: 'Left hand', both: 'Both hands' }[lesson.hand];
    const button = (textContent, onclick, primary = false) =>
      el('button', { className: primary ? 'primary' : 'bar-button', textContent, onclick });
    const actions = el('div', { className: 'lesson-actions' });
    if (passed && lesson.yearWeek) actions.append(button('Back to session', onBack, true));
    if (passed && lesson.slug) {
      if (!independent) {
        const stages = stagesFor(lesson);
        const nextStage = stages[stages.findIndex((stage) => stage.id === lesson.id) + 1];
        actions.append(
          button(nextStage.independent ? 'Independent check' : 'New song', () => onSkill(nextStage.id), true),
        );
      } else actions.append(button('Finish exercise', onBack, true));
    }
    if (passed && lesson.next) actions.append(button('Next lesson', () => onNext(lesson.next), true));
    const starting = action === 'Start' && !mic && !midi;
    const withMic = starting && coach.options.autoMic;
    const begin = () => lessonDialog.close();
    const beginListening = () => {
      begin();
      startMic({ manual: !withMic });
    };
    if (starting) {
      const preferred = preferredInput();
      const choices = [
        ['mic', withMic ? 'Start' : 'Start with mic', beginListening],
        ...(navigator.requestMIDIAccess ? [['midi', 'Start with MIDI', () => { begin(); toggleMidi(); }]] : []),
        ['touch', withMic ? 'Start without mic' : 'Start with screen keys', () => { begin(); useScreen(); }],
      ];
      choices.sort(([a], [b]) => Number(b === preferred) - Number(a === preferred));
      for (const [, title, run] of choices) actions.append(button(title, run, !actions.childElementCount));
      if (!coach.options.keys) actions.append(button('Score only', begin));
    } else actions.append(button(action, begin, !actions.childElementCount));
    if (reviewBar !== null) actions.append(button('Practise bar ' + (reviewBar + 1), () => practise(reviewBar)));
    if (lesson.yearWeek ? !passed : !lesson.slug || !passed)
      actions.append(button(backText === 'Back' ? 'Back to ' + piece.returnTo : backText, onBack));
    directions.replaceChildren(
      el('div', {
        className: 'lesson-meta',
        textContent:
          (lesson.slug ? '' : (lesson.yearWeek ? 'Week ' : '') + lesson.number + '/' + lesson.total + ' · ') +
          piece.title +
          ' · ' +
          bars +
          ' · ' +
          hand,
      }),
      el('h2', { textContent: lesson.stage ? lesson.stage + ' · ' + lesson.title : lesson.title }),
      ...(result ? [el('p', { className: 'lesson-result', textContent: result })] : []),
      ...(!passed
        ? [
            el('p', { textContent: lesson.tip }),
            el('small', {
              textContent: lesson.concert
                ? 'Press Start run after setup. Play at ' +
                  lesson.bpm +
                  ' BPM or faster with ' +
                  lesson.pitchGoal +
                  '% pitch and ' +
                  lesson.beatGoal +
                  '% on time. Count in for four beats.'
                : 'Play every step in Note by note mode with at least ' +
                  target +
                  '% accuracy.' +
                  (lesson.hand === 'both' ? '' : ' The other hand is dimmed.'),
            }),
          ]
        : []),
      ...(starting ? [el('small', {
        textContent: withMic
          ? 'Start uses your mic. Start without mic gives you screen keys for this lesson.'
          : 'We’ll remember your input. For the best practice, use a real piano or keyboard.',
      })] : []),
      actions,
    );
    lessonDialog.showModal();
    lessonDialog.scrollTop = 0;
  }
  for (const panel of [lessonDialog, coach.panel, summary])
    panel.addEventListener('close', () => {
      if (!closed) expectCurrent();
    });
  const inLesson = (step) => !lesson || (step.bar >= lesson.start - 1 && step.bar < lesson.end);
  const player = el('div', { className: lesson ? 'player' : 'player controls-open' }, [
    el('div', {}, [
      el('header', { className: 'bar', id: 'player-controls' }, [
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
      ...(lesson ? [lessonDialog] : []),
    ]),
    scoreBox,
    guide,
    ...(lessonKeys ? [keys] : []),
    coach.panel,
    summary,
    el('footer', { className: 'status' }, [
      controls,
      micButton,
      mute,
      modelBadge,
      remeasure,
      connect,
      ...(lessonKeys ? [screenKeys, reminder] : []),
      message,
      loopText,
      stopLoop,
      cleanText,
    ]),
  ]);
  host.replaceChildren(player);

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
    calibrationTimer,
    playing = false,
    closed = false;
  let loopJustCleared = false,
    wakeLock = null;

  const intro = lessonKeys
    ? 'Use your piano with the microphone or MIDI.'
    : 'Allow the mic for this and future songs, or connect MIDI.';
  const say = (text) => {
    message.textContent = text;
  };
  const barOf = (current) => (current ? steps[current.index].bar : null);
  const save = () => {
    if (lesson || piece.sightReading) return;
    saveProgress(piece.id, { cleanBars: session.cleanBars, hand: session.hand }).catch(() => {});
  };

  let lastMiss = null, partial = null;
  function pauseDetection() {
    session?.clearPhrase();
    check?.flush();
    lastMiss = partial = null;
    expecting = null;
    listener?.expect(null);
    combined.reset();
  }
  function readoutSource() {
    return coach.options.heard && !calibrating && !playing && (mic || midi) ? inputSource() : null;
  }
  function resetReadout() {
    readout.reset(readoutSource());
  }
  /** Tell the listener which step to wait for, but only when that has changed. */
  function expectCurrent() {
    if (document.hidden || !listener || !mic || calibrating || playing || run || lessonDialog.open || coach.panel.open || summary.open)
      return;
    const current = session.current;
    const wanted = current ? `${current.index}/${session.hand}` : 'nothing';
    if (wanted === expecting) return;
    expecting = wanted;
    if (current && session.hand === 'both' && current.notes.length > 1) {
      const notes = steps[current.index].notes;
      const hands = [0, 1].map((staff) => notes.filter((n) => n.staff === staff).map((n) => n.midi));
      if (hands.every((hand) => hand.length)) current.hands = hands;
    }
    listener.expect(current);
  }

  let run = null,
    midi = null,
    lastReport = null;
  const timed = () => ['Follow along', 'Performance'].includes(mode.value);
  let attempts, correct, uncertain, trouble, passed, completed, analytics, covered, unclearBars;
  const inputSource = () => (midi ? 'MIDI' : mic ? 'Microphone' : lessonKeys ? 'Keyboard' : null);
  function resetStats() {
    session?.clearPhrase();
    attempts = correct = uncertain = 0;
    trouble = {};
    analytics = practiceStats();
    covered = new Set();
    passed = new Set();
    completed = new Set();
    unclearBars = new Set();
  }
  resetStats();
  function track(v, bar, finished, endedBar, index) {
    uncertain += v.unchecked.length;
    attempts++;
    analytics.add(v, performance.now());
    if (v.verdict === 'right') {
      correct++;
      if (lesson) covered.add(index);
    }
    passed.add(bar);
    if (endedBar) completed.add(bar);
    if (v.verdict !== 'right') trouble[bar] = (trouble[bar] || 0) + 1;
    if (finished) saveRound(true);
  }
  function saveRound(finished = false) {
    check?.flush();
    if (!attempts) {
      if (lesson && finished)
        showLesson('Try again', 'No steps verified. Try one hand or use the practice keyboard.');
      resetStats();
      return;
    }
    let lessonPassed = false;
    if (lesson?.repair && finished) {
      session.setLoop(lesson.start - 1);
      showLesson('Play again', 'Three clean repeats. Try the full performance again.', true);
    } else if (lesson && finished && !lesson.concert) {
      const allPlayed = session.steps.every(
        (step) =>
          covered.has(step.index) ||
          !step.notes.some((n) => lesson.hand === 'both' || n.staff === (lesson.hand === 'left' ? 1 : 0)),
      );
      lessonPassed =
        allPlayed && mode.value === 'Learn' && session.hand === lesson.hand && 100 * correct >= target * attempts;
      let result;
      if (lessonPassed) {
        const saved = lesson.yearWeek
          ? saveYear(lesson, true, { accuracy: percent(correct, attempts), uncertain })
          : finishLesson(lesson);
        result =
          (lesson.yearWeek || (lesson.slug && !independent) ? 'Checkpoint complete · ' : 'Lesson complete · ') +
          percent(correct, attempts) +
          '% accuracy';
        if (!saved) result += ' · Could not save on this device.';
      } else if (session.hand !== lesson.hand || mode.value !== 'Learn') {
        result =
          'Select ' +
          (lesson.hand === 'both' ? 'both hands' : 'the ' + lesson.hand + ' hand') +
          ' and choose Note by note.';
      } else if (!allPlayed) {
        result = 'Play the whole passage from bar ' + lesson.start + ' to finish this lesson.';
      } else {
        result = percent(correct, attempts) + '% accuracy. Slow down and try again.';
      }
      if (lesson.yearWeek && !lessonPassed)
        saveYear(lesson, false, { accuracy: percent(correct, attempts), errors: trouble, uncertain });
      if (lesson.slug || lesson.yearWeek) {
        const [weakest] = weakBars(trouble);
        if (!lessonPassed && weakest !== undefined && session.hand === lesson.hand) {
          result +=
            ' Focus on bar ' +
            (weakest + 1) +
            '. Tap its rhythm, then play it slowly twice before retrying the whole passage.';
        }
        if (uncertain) result += ' Some pitches were unchecked. Verify them with MIDI or the practice keyboard.';
      }
      showLesson(lessonPassed ? 'Play again' : 'Try again', result, lessonPassed);
    }
    lastReport = record(piece, session.hand, mode.value, Number(tempo.value), {
      ...analytics.stats,
      source: inputSource(),
      lesson: lesson?.id,
      lessonPassed,
      finished,
      accuracy: percent(correct, attempts),
      errors: trouble,
      uncertain,
      resumeBar: barOf(session.current),
      clean: [...completed].filter((bar) => !trouble[bar] && !unclearBars.has(bar)).length,
      ...(unclearBars.size && { unclearBars: [...unclearBars] }),
      bars: passed.size,
    });
    results.hidden = false;
    resetStats();
  }
  function practise(bar) {
    if (!session) return;
    if (lesson?.concert) {
      // A repair is a separate one-bar Learn run. It cannot replace the concert score.
      onNext({
        ...lesson,
        id: lesson.id + '-repair-' + bar,
        concert: false,
        repair: true,
        independent: false,
        start: bar + 1,
        end: bar + 1,
        stage: 'Repair bar ' + (bar + 1),
        tip: 'Count the rhythm, then play this bar slowly three times without a miss. Return to the session for a full timed attempt.',
      });
      return;
    }
    saveRound();
    mode.value = mode.dataset.previous = 'Learn';
    session.setLoop(null);
    session.setLoop(bar);
    if (!session.loop) {
      say(NOTHING);
      return;
    }
    resetHints();
    view.clearBar(bar);
    loopJustCleared = false;
    say('Repeat bar ' + (bar + 1) + ' three times without a mistake.');
    refresh();
  }
  function report() {
    if (!lastReport || playing || run) return;
    saveRound();
    pauseDetection();
    showResults(summary, lastReport, practise, () => {
      session = new Session(steps.filter(inLesson), { hand: session.hand, cleanBars: session.cleanBars });
      resetHints();
      view.clearAll();
      refresh();
      if (timed()) startRun();
      else if (mode.value === 'Echo') playFromHere(false, true);
      else say('');
    });
  }
  function selectMode() {
    if (!session || run || playing) return;
    pauseDetection();
    resetReadout();
    const next = mode.value;
    mode.value = mode.dataset.previous || 'Learn';
    saveRound();
    mode.value = next;
    mode.dataset.previous = next;
    resetHints();
    session.setLoop(null);
    if (next === 'Smart') {
      const previous = historyLog().find(
        (e) =>
          e.id === piece.id && e.hand === session.hand && e.lesson === lesson?.id && weakBars(e.errors).length,
      );
      const bar = previous ? weakBars(previous.errors)[0] : barOf(session.current);
      if (bar != null) practise(bar);
      if (!previous) say('No previous mistakes. Start with this bar.');
      mode.dataset.previous = 'Learn';
      return;
    }
    refresh();
    if (next === 'Echo') playFromHere(false, true);
    else
      say(
        {
          Learn: 'Take your time. Play the highlighted notes.',
          Memory: 'The music is hidden. Use Hear note for a clue or Listen to reveal the score.',
          Performance: 'Four beats in, then play without hints. Results appear at the end.',
          'Follow along': 'Watch the beat and follow the marker. It keeps moving even if you miss a note.',
        }[next],
      );
  }

  function noteInput(notes, ms) {
    if (closed || !session || playing || coach.panel.open || summary.open || lessonDialog.open || !session.current)
      return;
    if (run) {
      const relative = ms - run.start;
      if (relative < -250) return;
      check?.play();
      const e = nearest(run.events, relative);
      if (midi) readout.show(notes);
      if (e) strike(e, notes, relative);
      else run.extras += notes.length;
      return;
    }
    if (timed()) return;
    const wanted = session.current.notes;
    const wrong = notes.filter((n) => !wanted.includes(n) && !session.current.sounding.includes(n));
    if (midi) readout.show([...new Set([...pressed, ...notes])], !independent && !!wrong.length);
    if (wrong.length) {
      onVerdict({
        verdict: 'wrong',
        missing: wanted.filter((n) => !pressed.has(n) && !notes.includes(n)),
        wrong,
        unchecked: [],
      });
      return;
    }
    for (const n of notes) if (wanted.includes(n)) pressed.add(n);
    if (wanted.every((n) => pressed.has(n)))
      onVerdict({ verdict: 'right', missing: [], wrong: [], unchecked: [] });
    else refresh();
  }

  function disconnectMidi() {
    if (!midi) return;
    midi.onstatechange = null;
    for (const input of midi.inputs.values()) input.onmidimessage = null;
    midi = null;
    pedal.hidden = true;
    connect.textContent = 'Connect MIDI';
    micButton.hidden = false;
  }
  async function toggleMidi() {
    if (midi) {
      disconnectMidi();
      pressed.clear();
      say('MIDI disconnected');
      refresh();
      return;
    }
    if (!navigator.requestMIDIAccess) {
      say('Web MIDI needs a supported browser such as Chrome or Edge.');
      return;
    }
    if (opening || calibrating || playing || run) return;
    connect.disabled = true;
    try {
      const access = await navigator.requestMIDIAccess({ sysex: false });
      if (closed || mic || opening || playing || run) return;
      if (!access.inputs.size) {
        say('Connect a MIDI keyboard and try again.');
        return;
      }
      pressed.clear();
      midi = access;
      coach.rememberMic(false);
      rememberInput('midi');
      micButton.hidden = true;
      connect.textContent = 'Disconnect MIDI';
      function bind() {
        if (!midi) return;
        const inputs = [...midi.inputs.values()];
        if (!inputs.length) {
          if (run) endRun(false);
          disconnectMidi();
          say('MIDI disconnected');
          refresh();
          return;
        }
        for (const input of inputs)
          input.onmidimessage = (event) => {
            const [status, n, velocity] = event.data;
            if ((status & 240) === 176 && n === 64) pedal.hidden = velocity < 64;
            if ((status & 240) === 144 && velocity > 0) {
              noteInput([n], event.timeStamp);
              flash([n]);
            }
          };
        say('MIDI · ' + inputs.map((i) => i.name).join(', '));
      }
      access.onstatechange = bind;
      bind();
      refresh();
    } catch {
      say('MIDI access unavailable. Check your browser permissions.');
    } finally {
      connect.disabled = false;
    }
  }

  function startRun() {
    if (run) {
      endRun(false);
      return;
    }
    if (!session || !session.current || opening || calibrating || playing) return;
    const bpm = Number(tempo.value),
      beat = 60000 / bpm;
    const events = timeline(steps.filter(inLesson), session.hand, bpm, !!mic);
    if (!events.length) return;
    if (!mic) primePlayback();
    pressed.clear();
    lastMiss = partial = null;
    resetReadout();
    view.clearAll();
    view.showLoop(null);
    const last = events.at(-1);
    const duration = last.time + Math.max(800, ...last.targets.map((n) => 4 * beat * n.duration));
    const start = performance.now() + 4 * beat;
    run = { start, events, extras: 0, source: inputSource() };
    lessonButton.disabled = true;
    if (mic) {
      listener.expect(null);
      combined.reset();
      expecting = null;
      const offset = listener.count / listener.rate + (4 * beat) / 1000;
      run.offset = offset;
      // Hold on to the target for the original strike through both spectral checks.
      listener.targetAt = (t) => nearest(events, (t - offset) * 1000) || { notes: [], sounding: [] };
    }
    host.dataset.timed = 'true';
    for (const control of [mode, tempo, settings, ...handButtons]) control.disabled = true;
    go.textContent = 'End run';
    const falling = lessonKeys && mode.value === 'Follow along' && coach.options.falling;
    keys.hidden = !lessonKeys || (!!(mic || midi) && !coach.options.keys && !falling);
    screenKeys.hidden = true;
    reminder.hidden = keys.hidden || !!(mic || midi);
    keys.classList.toggle('with-roll', falling);
    let next = 0,
      pulse = -5;
    const frame = () => {
      if (!run) return;
      const elapsed = performance.now() - start;
      if (elapsed >= duration) {
        endRun(true);
        return;
      }
      const currentBeat = Math.floor(elapsed / beat);
      if (pulse !== currentBeat) {
        pulse = currentBeat;
        if (coach.options.metronome && !mic) tick();
        feedback.textContent = pulse < 0 ? 'Count in · ' + (firstWeek ? 5 + pulse : -pulse) : 'Beat ' + (pulse + 1);
        feedback.animate(
          [
            { opacity: 1, transform: 'scale(1.1)' },
            { opacity: 0.65, transform: 'scale(1)' },
          ],
          { duration: beat },
        );
      }
      if (!next || (events[next] && events[next].time <= elapsed)) {
        while (events[next + 1] && events[next + 1].time <= elapsed) next++;
        const event = events[next++];
        view.showStep(event.step.index);
        const guideNotes = mode.value === 'Follow along';
        cue.textContent = 'Bar ' + (event.step.bar + 1) + (guideNotes ? ' · ' + noteNames(event.notes) : '');
        if (!keys.hidden)
          drawKeys(
            keys,
            event.notes,
            guideNotes && (!falling || elapsed >= 0),
            pressed,
            mic || midi ? null : tapKey,
            firstWeek,
          );
        if (falling) {
          for (let i = next - 1; i < events.length && events[i].time <= event.time + beat * 4; i++) {
            for (const n of events[i].targets) {
              const key = keys.querySelector('[data-midi="' + n.midi + '"]');
              if (!key) continue;
              const block = el('i', { className: 'fall', attrs: { 'aria-hidden': 'true' } });
              block.style.background = n.staff ? '#925ade' : '#315de9';
              key.append(block);
              block.animate(
                [
                  { top: '-96px', opacity: 1 },
                  { top: '-13px', opacity: 1 },
                ],
                { duration: 2 * beat, delay: events[i].time - elapsed - 2 * beat },
              );
            }
          }
        }
      }
      run.frame = requestAnimationFrame(frame);
    };
    say(
      mic
        ? 'Follow the visual beat. Low and masked pitches are excluded.'
        : midi
          ? 'Play your MIDI keyboard.'
          : lessonKeys
            ? 'Tap the on-screen keys in time.'
            : 'Play along on your piano. This run is unscored.',
    );
    frame();
  }

  function endRun(completed) {
    if (!run) return;
    check?.flush();
    const { events, frame, extras, source } = run;
    stopPlayback();
    cancelAnimationFrame(frame);
    keys.classList.remove('with-roll');
    run = null;
    if (listener) {
      listener.targetAt = null;
      listener.expect(null);
      combined.reset();
      expecting = null;
    }
    delete host.dataset.timed;
    for (const control of [mode, tempo, settings, ...handButtons]) control.disabled = false;
    resetHints();
    refresh();
    if (!completed) {
      say('Run stopped. No score saved.');
      return;
    }
    if (!source) {
      say('Run complete. Connect a microphone or MIDI before starting to get a score.');
      return;
    }
    const bpm = Number(tempo.value);
    const score = assess(events, bpm, extras);
    for (const e of events)
      for (const n of e.targets)
        view.mark(
          n.key,
          e.hidden.has(n.midi)
            ? 'unchecked'
            : e.played.has(n.midi) && !e.extra && Math.abs(e.onset - e.time) <= score.tolerance
              ? 'right'
              : 'wrong',
        );
    const passed =
      lesson?.concert && mode.value === 'Performance' && concertPass(lesson, session.hand, bpm, score);
    lastReport = record(piece, session.hand, mode.value, bpm, {
      ...score,
      lessonPassed: passed,
      ...timingStats(events, bpm),
      source,
      lesson: lesson?.id,
      finished: true,
    });
    results.hidden = false;
    say('Red marks show missed, extra or mistimed attacks.');
    if (lesson?.concert) {
      const saved = saveYear(lesson, passed, { ...score, bpm });
      const [bar] = weakBars(score.errors);
      let result =
        (passed ? 'Performance passed' : 'Try again') +
        ' · ' +
        (score.accuracy ?? 0) +
        '% pitch · ' +
        (score.rhythm ?? 0) +
        '% on time.';
      if (!passed && bpm < lesson.bpm) result += ' Return to the target tempo of ' + lesson.bpm + ' BPM.';
      if (!passed && firstWeek && bar !== undefined) {
        const missed = events.findIndex(
          (e) =>
            e.step.bar === bar &&
            (e.onset === null ||
              !e.played.has(e.notes[0]) ||
              e.extra ||
              Math.abs(e.onset - e.time) > score.tolerance),
        );
        if (missed >= 0) {
          const event = events[missed];
          const key = noteName(event.notes[0]);
          const issue = !event.played.has(event.notes[0])
            ? 'was missing'
            : event.extra
              ? 'had an extra sound'
              : event.onset < event.time
                ? 'came early'
                : 'came late';
          result += ' Bar ' + (bar + 1) + ', beat ' + ((missed % 4) + 1) + ' · ' + key + ' ' + issue + '. ';
          result +=
            missed === 4
              ? 'Let the thumb rise between the two Cs and press again on one.'
              : missed === 0
                ? 'Count four beats and bring your thumb down on the next beat.'
                : 'Try just ' + noteName(events[missed - 1].notes[0]) + ' to ' + key + ', one beat apart.';
        }
      } else if (!passed && bar !== undefined)
        result +=
          ' Rehearse bar ' +
          (bar + 1) +
          (score.rhythm < lesson.beatGoal ? ' by clapping it over a steady beat.' : ' slowly with each hand.');
      if (score.uncertain)
        result += ' Some pitches were unchecked. Use MIDI or the practice keyboard to verify them.';
      if (!saved) result += ' Could not save on this device.';
      showLesson(passed ? 'Play again' : 'Retry', result, passed, passed ? null : (bar ?? null));
    } else report();
  }
  function canFollow() {
    return coach.options.follow && mode.value === 'Learn' && !independent && !lesson?.repair &&
      !session.loop && !session.checking && !session.resting;
  }

  function acoustic(v) {
    if (closed || document.hidden || !mic || playing || calibrating || coach.panel.open || summary.open || lessonDialog.open) return;
    if (v.decay) return;
    // A delayed, empty reading from the previous step must not erase
    // the chord that just advanced the score. Keep every actual pitch
    // and verdict, including a player moving ahead of the display.
    if (!run && (v.type === 'overlap' || v.type === 'unclear') &&
        !v.heard?.length && v.strike * 1000 < listener?.expectedSince) return;
    if (!run && (v.type === 'overlap' || v.type === 'unclear')) {
      session.clearPhrase();
      partial = canFollow() ? session.partialChord(v) : null;
      if (partial) {
        lastMiss = null;
        readout.show(v.partial ?? v.heard);
        if (coach.options.feedback) {
          say('');
          feedback.textContent = 'Couldn’t confirm ' + noteNames(partial.missing) + '. Retry or keep playing.';
        }
        return;
      }
    }
    if (v.type === 'overlap') {
      lastMiss = null;
      readout.show(v.heard);
      if (!independent && coach.options.feedback) {
        say('');
        feedback.textContent = v.octave ? 'I heard a different octave. Check the key and try again.' :
          v.extra ? 'I heard another note too. Release the keys and try again.' :
          'Notes overlap. Try again with one hand slightly ahead of the other.';
      } else say('Unclear chord. Try again.');
      return;
    }
    if (v.type === 'unclear') {
      lastMiss = null;
      readout.show(v.partial ?? []);
      if (v.partial && !run && !independent && coach.options.feedback) {
        say('');
        feedback.textContent = 'I couldn’t confirm the lower note. Lift both keys and play them together.';
      }
      return;
    }
    const shown = v.advice ? { ...v, ...v.advice } : v;
    if (!run) {
      if (timed() || !session.current) return;
      const follow = canFollow();
      const phrase = follow && session.followPhrase(v, !!lesson);
      const found = phrase && !phrase.waiting;
      const deferred = follow && !phrase && session.followPartial(partial, v, !!lesson);
      partial = null;
      const match = found ? 'phrase' : deferred ? 'partial' :
        follow && !phrase && session.followMiss(lastMiss, v, !!lesson);
      readout.show(match ? v.heard : shown.heard, !independent && !match && v.verdict === 'wrong');
      if (match) {
        // Grade only the pitches of the matched step. A partial chord
        // receives neither credit nor an error, even when we move on.
        if (found) {
          for (const key of phrase.displaced) view.mark(key, 'none');
          for (const previous of phrase.previous) {
            analytics.retractMiss(previous.advice ? { ...previous, ...previous.advice } : previous);
            attempts--;
            if (--trouble[phrase.bar] === 0) delete trouble[phrase.bar];
          }
          analytics.breakChain();
        }
        for (const step of found ? phrase.skipped : deferred ? [deferred] : []) {
          for (const key of step.keys) view.mark(key, 'unchecked');
          uncertain += step.keys.length;
          unclearBars.add(step.bar);
          passed.add(step.bar);
          analytics.breakChain();
        }
        const matched = { verdict: 'right', wrong: [], missing: [], unchecked: [] };
        if (match === 'pair' || match === 'replay') analytics.reassignExtras(lastMiss.advice?.wrong ?? lastMiss.wrong);
        const landed = barOf(session.current) + 1;
        if (match === 'pair') onVerdict(matched);
        onVerdict(matched);
        if (!session.resting && !session.checking && coach.options.feedback)
          feedback.textContent = found ? 'Back in sync at bar ' + landed + '.' +
            (phrase.skipped.length ? (lesson ? ' We’ll check skipped notes later.' : ' Skipped notes stay grey.') : '') :
            deferred ? (lesson ? 'We’ll check that chord at the end.' : 'Unclear chord left grey.') :
            match === 'replay' ? 'Following your restart.' : 'Kept going after a miss.';
      } else {
        onVerdict(shown);
        if (phrase?.waiting && !session.loop && coach.options.feedback)
          feedback.textContent = 'Keep playing. Listening for your place.';
        lastMiss = follow && v.verdict === 'wrong' && !session.loop ? v : null;
      }
      flash(match ? v.heard : shown.heard);
      return;
    }
    const ms = (v.strike - run.offset) * 1000;
    if (ms < -250) return;
    check?.play();
    readout.show(shown.heard);
    const event = nearest(run.events, ms);
    if (!event) {
      run.extras += v.wrong.length;
      return;
    }
    // For timed playing, the sound can reveal masking that the score alone cannot.
    for (const n of v.unchecked) if (!event.played.has(n)) event.hidden.add(n);
    for (const n of event.notes) if (!v.unchecked.includes(n)) event.hidden.delete(n);
    const heard = [...event.notes.filter((n) => !v.missing.includes(n) && !v.unchecked.includes(n)), ...v.wrong];
    strike(event, heard, ms);
    flash(shown.heard);
  }

  function tapKey(note) {
    if (mic || midi || playing || opening || !session.current) return;
    tapPiano(note, coach.options.tuning);
    noteInput([note], performance.now());
  }

  function resetHints() {
    lastMiss = partial = null;
    pressed.clear();
    misses = 0;
    feedback.textContent = '';
  }

  function showCue(notes, bar) {
    const mastered = coach.options.fade && session.clean.has(bar);
    const show =
      !independent &&
      (playing ||
        (!['Memory', 'Performance'].includes(mode.value) &&
          ((coach.options.names && !mastered) || (misses > 0 && coach.options.feedback))));
    const action = playing ? 'Playing' : session.checking ? 'Check' : 'Next';
    cue.textContent = 'Bar ' + (bar + 1) + (show ? ' · ' + action + ' ' + noteNames(notes) : '');
    if (show && coach.options.chords && chordName(notes)) cue.textContent += ' · ' + chordName(notes);
    if (show && coach.options.fingers && fingers(piece, notes, session.hand))
      cue.textContent += ' · ' + fingers(piece, notes, session.hand);
    keys.hidden = !lessonKeys || !coach.options.keys;
    if (!keys.hidden) drawKeys(keys, notes, show, pressed, playing || mic || midi ? null : tapKey, firstWeek);
  }

  /** Bring the screen in line with the session. */
  function refresh() {
    if (!session || run) return;
    lessonButton.disabled = playing || opening || calibrating;
    mode.disabled = independent || !!lesson?.yearWeek || playing || opening || calibrating;
    if (lesson?.concert || lesson?.repair) handButtons.forEach((b) => (b.disabled = true));
    go.hidden = !timed() || !session.current;
    go.textContent = 'Start run';
    go.disabled = playing || opening || calibrating;
    hint.hidden = independent || timed();
    results.disabled = playing;
    scoreBox.classList.toggle('concealed', mode.value === 'Memory' && !playing);
    connect.hidden = !!mic || playing || opening;
    view.labels =
      !independent &&
      coach.options.labels &&
      mode.value !== 'Performance' &&
      !(coach.options.fade && session.clean.has(barOf(session.current)) && !misses)
        ? noteNames
        : null;
    const current = session.current,
      loop = session.loop;
    guide.hidden = !current;
    if (readout.source !== readoutSource()) resetReadout();
    if (!feedback.textContent || feedback.textContent === followHint) {
      const following = mic && !playing && !calibrating && canFollow() && coach.options.feedback;
      feedback.textContent = following ? followHint : '';
    }
    if (current) showCue(current.notes, barOf(current));
    else keys.hidden = true;
    const canTap = lessonKeys && current && !(playing || opening || mic || midi);
    screenKeys.hidden = !canTap || !keys.hidden;
    reminder.hidden = !canTap || keys.hidden;
    listen.disabled = !current || calibrating || opening;
    mute.hidden = remeasure.hidden = !mic;
    modelBadge.hidden = !mic || !modelBadge.textContent;
    hint.disabled = playing || opening || calibrating;
    view.showStep(current ? current.index : null);
    view.showLoop(loop ? loop.bar : null);
    loopText.textContent = loop
      ? `Loop: ${loop.clean} of ${loop.target}`
      : loopJustCleared
        ? `Loop: ${session.cleanTarget} of ${session.cleanTarget}`
        : '';
    stopLoop.hidden = !loop || !!lesson?.repair;
    cleanText.textContent = `Clean bars: ${session.cleanBars.length} of ${session.bars}`;
    for (const button of handButtons)
      button.setAttribute('aria-checked', String(button.dataset.hand === session.hand));
    expectCurrent();
  }

  function onVerdict(verdict) {
    if (!session || playing || coach.panel.open || summary.open || lessonDialog.open || timed()) return;
    const barBefore = barOf(session.current);
    const index = session.current?.index;
    const expectedCount = session.current?.notes.length;
    check?.play();
    const result = session.onVerdict(verdict);
    if (result.ignored) {
      if (verdict.verdict === 'right' && session.current)
        say(
          independent
            ? 'Pitch unclear. Try again or use the practice keyboard.'
            : 'Pitch unclear. Release the pedal and play ' +
                noteNames(session.current.notes) +
                (lessonKeys ? ' again, or use the practice keyboard.' : ' again.'),
        );
      return;
    }
    track(
      verdict,
      barBefore,
      result.finished,
      result.moved && (barOf(session.current) !== barBefore || result.finished || result.clearBars.length > 0),
      index,
    );
    if (result.loopCleared && coach.options.accelerate && tempo.selectedIndex < tempo.options.length - 1) {
      tempo.selectedIndex++;
    }
    if (result.moved) resetHints();
    else {
      pressed.clear();
      misses++;
      if (firstWeek && coach.options.feedback && verdict.missing.length)
        feedback.textContent = moveHint(verdict.wrong[0], verdict.missing[0]);
      else if (!independent && coach.options.feedback) feedback.textContent = correction(verdict);
      if (
        !independent &&
        coach.options.feedback &&
        misses >= 2 &&
        session.hand === 'both' &&
        expectedCount > 1
      )
        feedback.textContent += ' Try each hand separately.';
      if (!independent && coach.options.repeat && misses >= 2 && !session.loop && !session.checking) {
        session.setLoop(barBefore);
        view.clearBar(barBefore);
        misses = 0;
        feedback.textContent = 'Try this bar from the start. Aim for three clean passes.';
      }
    }
    if (result.clearAll) view.clearAll(); // a new time through the piece starts with a clean sheet
    for (const { key, state } of result.marks) view.mark(key, state);
    const played = result.marks.find((mark) => mark.state === 'right');
    if (played) noteAccent(view.notes.get(played.key)?.heads[0]?.head);
    for (const bar of result.clearBars) view.clearBar(bar); // a loop starting again, or a repeat going back
    loopJustCleared = result.loopCleared;
    if (session.checking && result.moved) {
      feedback.textContent = unclearBars.has(barOf(session.current))
        ? (session.current.notes.length > 1 ? 'Check this chord to finish.' : 'Check this note to finish.') : 'Play the missed notes to finish.';
      say('');
    } else if (verdict.verdict === 'right')
      say(
        result.finished && lesson ? '' : result.finished ? FINISHED : verdict.unchecked.length > 0 ? ON_TRUST : '',
      );
    else if (independent) say('Try again.');
    else if (mic && feedback.textContent) say('');
    else if (mic && canFollow()) say('Retry or keep playing.');
    else if (!verdict.wrong.length && verdict.missing.length) say(`Not heard: ${noteNames(verdict.missing)}`);
    else if (mic || midi || !coach.options.heard) say('Try again.');
    else say(`Heard: ${noteNames(verdict.wrong)}`);
    refresh();
    if (result.moved && (barOf(session.current) !== barBefore || result.clearBars.length > 0 || result.finished))
      save(); // after every bar
    if (result.loopCleared && coach.options.accelerate)
      feedback.textContent = 'Next tempo · ' + tempo.value + ' BPM';
    if (
      result.moved &&
      !result.finished &&
      mode.value === 'Echo' &&
      (barBefore !== barOf(session.current) || result.clearBars.length)
    )
      playFromHere(false, true);
  }

  function releasePreparedMic() {
    preparedMic?.close().catch(() => {});
    preparedMic = null;
  }

  async function startMic({ manual = false } = {}) {
    if (mic || midi || run || opening || playing || closed || !session) return;
    stopPlayback();
    pressed.clear();
    opening = true;
    micButton.hidden = true;
    refresh();
    say('Opening the microphone');
    const context = preparedMic;
    preparedMic = null;
    let opened;
    try {
      opened = await openMic(context);
    } catch (error) {
      opening = false;
      if (closed) return;
      // A refusal must not keep prompting on every new song.
      if (error.message === 'mic-denied') coach.rememberMic(false);
      refresh();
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
    if (manual) coach.rememberMic(true);
    refresh();
    const firstTime = !listener || listener.rate !== mic.sampleRate;
    if (firstTime) listener = new StepListener({ sampleRate: mic.sampleRate, tuneCents: tuningOffset() });
    const input = profileInput(coach.options);
    listener.sensitivity = input.sensitivity;
    listener.signatures = input.signatures;
    listener.precision = input.precision;
    combined.attach(listener);
    combined.enable(coach.options.combined);
    mic.onBlock((block) => {
      if (opened !== mic) return;
      block = input.prepare(block);
      const events = listener.push(block);
      combined.block(block);
      for (const event of events) if (event.type !== 'strike') combined.check(event);
      if (calibrating && !listener.calibration) {
        clearTimeout(calibrationTimer);
        calibrating = false;
        say(session.current ? '' : NOTHING);
        refresh();
      }
    }, () => !!run || calibrating || !listener?.expected);
    mic.onEnded(() => micStopped('The microphone stopped'));
    if (firstTime) {
      measureRoom();
    } else {
      say(session.current ? '' : NOTHING);
      expectCurrent();
    }
  }

  function micStopped(reason) {
    combined.enable(false);
    if (run) endRun(false);
    stopMic();
    refresh();
    say(reason);
    micButton.textContent = 'Try again';
    micButton.hidden = false;
  }

  async function stopMic() {
    const open = mic;
    mic = null;
    modelBadge.hidden = true;
    combined.attach(null);
    if (calibrating) {
      clearTimeout(calibrationTimer);
      calibrating = false;
      listener = null;
    }
    pauseDetection();
    resetReadout();
    if (open) await open.close();
  }

  // The microphone can take a moment to start delivering samples. Only
  // its block callback can tell when a full second has actually arrived.
  function measureRoom() {
    if (!mic || calibrating) return;
    calibrating = true;
    pauseDetection();
    listener.calibrate(CALIBRATE_S);
    say('Stay quiet for a moment');
    refresh();
    calibrationTimer = setTimeout(() => micStopped('No audio from the microphone.'), 6000);
  }

  /**
   * Play the music from the bar the marker is in to the end of the piece. With a bar looped, play that bar alone.
   * The marker follows the sound and comes back when it ends. The microphone is closed while the app makes sound.
   */
  async function playFromHere(single = false, oneBar = false) {
    if (independent) return;
    if (!session || run || opening || calibrating || !session.current) return;
    if (playing) {
      stopPlayback();
      return;
    }
    primePlayback();
    // The bar as it stands this time through: in a repeat, the music carries on from there in the order of playing.
    const from = session.current ? session.barSteps[0].index : 0;
    const toPlay = single
      ? [steps[session.current.index]]
      : session.loop || oneBar
        ? session.barSteps
        : steps.slice(from).filter(inLesson);
    const wasListening = Boolean(mic);
    playing = true;
    player.classList.add('listening');
    lessonButton.disabled = true;
    scoreBox.classList.remove('concealed');
    connect.hidden = true;
    mode.disabled = go.disabled = results.disabled = true;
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
    let failed = false;
    try {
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
    } catch {
      failed = true;
    }
    tempo.disabled = settings.disabled = hint.disabled = stopLoop.disabled = false;
    handButtons.forEach((b) => (b.disabled = false));
    micButton.hidden = wasListening || !!midi;
    playing = false;
    player.classList.remove('listening');
    listen.textContent = 'Listen';
    if (closed) return;
    say(failed ? 'Could not play audio. Tap Listen to retry.' : session.current ? '' : NOTHING);
    refresh(); // the marker goes back to the note the player is on
    if (wasListening) await startMic();
  }

  function chooseHand(hand) {
    if (!session || run || playing || hand === session.hand) return;
    saveRound();
    lastReport = null;
    results.hidden = true;
    resetHints();
    pauseDetection();
    resetReadout();
    session.setHand(hand);
    view.setHand(hand);
    loopJustCleared = false;
    say(session.current ? '' : NOTHING);
    refresh();
    save();
  }

  function tapBar(event) {
    if (!session || run || playing || timed() || lesson?.repair) return;
    const bar = view.barAt(event.clientX, event.clientY);
    if (bar === null) return;
    resetHints();
    pauseDetection();
    resetReadout();
    if (session.loop?.bar === bar) {
      session.setLoop(null); // a second tap on the looped bar lets it go
    } else {
      session.setLoop(bar);
      if (session.loop?.bar !== bar) return refresh(); // the chosen hand has nothing to play in that bar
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
    if (document.hidden && run) endRun(false);
    if (document.hidden) {
      pauseDetection();
      resetReadout();
    } else expectCurrent();
    if (document.visibilityState === 'visible' && !closed) keepAwake();
  };
  const onResize = () => {
    // the phone was turned: lay the music out again
    if (!session) return;
    view.fit();
    if (!playing && !run) view.showStep(session.current ? session.current.index : null);
  };

  // Switching between playback and the keyboard changes the score's height.
  // Refit in the next frame, outside Safari's resize notification loop.
  let pendingFit;
  const resizeObserver = new ResizeObserver(() => {
    cancelAnimationFrame(pendingFit);
    pendingFit = requestAnimationFrame(onResize);
  });
  resizeObserver.observe(scoreBox);
  back.addEventListener('click', onBack);
  for (const button of handButtons) button.addEventListener('click', () => chooseHand(button.dataset.hand));
  listen.addEventListener('click', () => playFromHere());
  remeasure.addEventListener('click', () => {
    if (mic) measureRoom();
    else startMic({ manual: true });
  });
  micButton.addEventListener('click', () => startMic({ manual: true }));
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
      releasePreparedMic();
      micButton.hidden = true;
      say('This piece could not be opened.');
      return;
    }
    const saved = await getProgress(piece.id).catch(() => null);
    if (closed) return;
    const hand = piece.hand || saved?.hand || 'both';
    session = new Session(steps.filter(inLesson), {
      hand,
      cleanBars: !lesson && hand === saved?.hand ? saved.cleanBars : [],
    });
    view.setHand(session.hand);
    view.magnify = coach.options.scale;
    view.colourHands(coach.options.colours);
    host.classList.toggle('night', !!coach.options.dark);
    say(lessonKeys && coach.options.keys ? '' : intro);
    micButton.disabled = false;
    refresh();
    view.fit();
    if (piece.resumeBar != null) {
      session.setLoop(piece.resumeBar);
      session.setLoop(null);
      refresh();
    }
    if (piece.bpm) tempo.value = String(piece.bpm);
    if (piece.sightReading || lesson?.concert) {
      mode.value = 'Performance';
      selectMode();
    }
    if (piece.reviewBar != null) practise(piece.reviewBar);
    if (lesson?.repair) practise(lesson.start - 1);
    // Only a deliberate song selection supplies a prepared context.
    // Do not start capture on browser history navigation or during playback.
    if (preparedMic && (!coach.options.autoMic || !session.current || document.hidden || lesson || piece.autoplay))
      releasePreparedMic();
    if (lesson) showLesson('Start');
    else if (piece.autoplay) playFromHere();
    else if (preparedMic) startMic();
    if (testing) window.__test = { verdict: onVerdict };
  })();

  return {
    close() {
      closed = true;
      releasePreparedMic();
      cancelMeasurement?.();
      if (run) cancelAnimationFrame(run.frame);
      run = null;
      saveRound();
      disconnectMidi();
      delete host.dataset.timed;
      host.classList.remove('night');
      stopPlayback();
      stopMic();
      combined.close();
      wakeLock?.release().catch(() => {});
      document.removeEventListener('visibilitychange', onVisible);
      resizeObserver.disconnect();
      cancelAnimationFrame(pendingFit);
      window.removeEventListener('resize', onResize);
      if (testing) delete window.__test;
    },
  };
}
