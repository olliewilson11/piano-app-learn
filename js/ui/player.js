// The player screen: the music, the microphone and the practice session, wired together.
import { el } from './dom.js';
import { noteNames } from './note-names.js';
import { ScoreView } from '../score/view.js';
import { Session } from '../practice/session.js';
import { StepListener } from '../listen/stream.js';
import { openMic } from '../listen/mic.js';
import { playSteps, stopPlayback, primePlayback } from '../audio/playback.js';
import { getProgress, saveProgress } from '../store/db.js';

const CALIBRATE_S = 1.0;
const HANDS = [['right', 'Right'], ['left', 'Left'], ['both', 'Both']];
const FINISHED = 'That is the whole piece. Play the first note to go again.';
const NOTHING = 'This hand has nothing to play in this piece.';
const ON_TRUST = 'Grey notes are taken on trust: the microphone cannot tell them from the note below.';
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Fill `host` with the player for one piece: { id, title, source }.
 * testing: also offer window.__test.verdict(v), to feed verdicts without a microphone.
 * Returns { close() }.
 */
export function mountPlayer(host, { piece, onBack, testing = false }) {
  const back = el('button', { type: 'button', className: 'back', textContent: 'Pieces' });
  const handButtons = HANDS.map(([hand, label]) => el('button', {
    type: 'button', textContent: label, attrs: { role: 'radio', 'data-hand': hand, 'aria-checked': 'false' },
  }));
  const listen = el('button', { type: 'button', className: 'bar-button', textContent: 'Listen' });
  const remeasure = el('button', { type: 'button', className: 'bar-button', textContent: 'Re-measure room' });
  const scoreBox = el('div', { className: 'score' });
  const micButton = el('button', { type: 'button', className: 'status-mic', textContent: 'Allow microphone', disabled: true });
  const message = el('p', { className: 'status-message', attrs: { role: 'status' } });
  const loopText = el('span', { className: 'status-loop' });
  const stopLoop = el('button', { type: 'button', className: 'bar-button', textContent: 'Stop loop', hidden: true });
  const cleanText = el('span', { className: 'status-clean' });
  host.replaceChildren(el('div', { className: 'player' }, [
    el('header', { className: 'bar' }, [
      back,
      el('h1', { className: 'bar-title', textContent: piece.title }),
      el('div', { className: 'hands', attrs: { role: 'radiogroup', 'aria-label': 'Hand to practise' } }, handButtons),
      listen, remeasure,
    ]),
    scoreBox,
    el('footer', { className: 'status' }, [micButton, message, loopText, stopLoop, cleanText]),
  ]));

  const view = new ScoreView(scoreBox);
  let steps = [], session = null;
  let mic = null, listener = null, expecting = null;
  let opening = false, calibrating = false, playing = false, closed = false;
  let loopJustCleared = false, wakeLock = null;

  const say = (text) => { message.textContent = text; };
  const barOf = (current) => (current ? steps[current.index].bar : null);
  const save = () => { saveProgress(piece.id, { cleanBars: session.cleanBars, hand: session.hand }).catch(() => {}); };

  /** Tell the listener which step to wait for, but only when that has changed. */
  function expectCurrent() {
    if (!listener || !mic || calibrating || playing) return;
    const current = session.current;
    const wanted = current ? `${current.index}/${session.hand}` : 'nothing';
    if (wanted === expecting) return;
    expecting = wanted;
    listener.expect(current);
  }

  /** Bring the screen in line with the session. */
  function refresh() {
    const current = session.current, loop = session.loop;
    view.showStep(current ? current.index : null);
    view.showLoop(loop ? loop.bar : null);
    loopText.textContent = loop ? `Loop: ${loop.clean} of ${loop.target}`
      : loopJustCleared ? `Loop: ${session.cleanTarget} of ${session.cleanTarget}` : '';
    stopLoop.hidden = !loop;
    cleanText.textContent = `Clean bars: ${session.cleanBars.length} of ${session.bars}`;
    for (const button of handButtons) button.setAttribute('aria-checked', String(button.dataset.hand === session.hand));
    expectCurrent();
  }

  function onVerdict(verdict) {
    if (!session || playing) return;
    const barBefore = barOf(session.current);
    const result = session.onVerdict(verdict);
    if (result.ignored) return;
    if (result.clearAll) view.clearAll();          // a new time through the piece starts with a clean sheet
    for (const { key, state } of result.marks) view.mark(key, state);
    for (const bar of result.clearBars) view.clearBar(bar);      // a loop starting again, or a repeat going back
    loopJustCleared = result.loopCleared;
    if (verdict.verdict === 'right') say(result.finished ? FINISHED : verdict.unchecked.length > 0 ? ON_TRUST : '');
    else say(verdict.wrong.length > 0 ? `Heard: ${noteNames(verdict.wrong)}` : `Not heard: ${noteNames(verdict.missing)}`);
    refresh();
    if (result.moved && (barOf(session.current) !== barBefore || result.clearBars.length > 0 || result.finished)) save();   // after every bar
  }

  async function startMic() {
    if (mic || opening || playing || closed || !session) return;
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
    if (closed) { opened.close(); return; }
    mic = opened;
    const firstTime = !listener || listener.rate !== mic.sampleRate;
    if (firstTime) listener = new StepListener({ sampleRate: mic.sampleRate });
    mic.onBlock((block) => {
      for (const event of listener.push(block)) if (event.type === 'verdict') onVerdict(event);
    });
    mic.onEnded(() => {
      stopMic();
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
    expecting = null;
    listener.expect(null);
    listener.calibrate(CALIBRATE_S);
    say('Stay quiet for a moment');
    await wait(CALIBRATE_S * 1000 + 250);
    calibrating = false;
    if (closed || !mic) return;
    say(session.current ? '' : NOTHING);
    expectCurrent();
  }

  /**
   * Play the music from the bar the marker is in to the end of the piece. With a bar looped, play that bar alone.
   * The marker follows the sound and comes back when it ends. The microphone is closed while the app makes sound.
   */
  async function playFromHere() {
    if (!session || opening) return;
    if (playing) { stopPlayback(); return; }
    primePlayback();
    // The bar as it stands this time through: in a repeat, the music carries on from there in the order of playing.
    const from = session.current ? session.barSteps[0].index : 0;
    const toPlay = session.loop ? session.barSteps : steps.slice(from);
    const wasListening = Boolean(mic);
    playing = true;
    listen.textContent = 'Stop';
    await stopMic();
    say(session.loop ? 'Playing the bar' : from === 0 ? 'Playing the piece' : 'Playing from this bar');
    await playSteps(toPlay, { hand: session.hand, onStep: (step) => view.showStep(step.index) });
    playing = false;
    listen.textContent = 'Listen';
    if (closed) return;
    say(session.current ? '' : NOTHING);
    refresh();                                     // the marker goes back to the note the player is on
    if (wasListening) await startMic();
  }

  function chooseHand(hand) {
    if (!session || playing || hand === session.hand) return;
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
    if (session.loop?.bar === bar) {
      session.setLoop(null);                       // a second tap on the looped bar lets it go
    } else {
      session.setLoop(bar);
      if (session.loop?.bar !== bar) return;       // the chosen hand has nothing to play in that bar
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
      if (closed) lock.release().catch(() => {}); else wakeLock = lock;
    } catch { /* the phone would not hold the screen on: nothing to do */ }
  }
  const onVisible = () => { if (document.visibilityState === 'visible' && !closed) keepAwake(); };
  const onResize = () => {                     // the phone was turned: lay the music out again
    view.fit();
    if (session) view.showStep(session.current ? session.current.index : null);
  };

  back.addEventListener('click', onBack);
  for (const button of handButtons) button.addEventListener('click', () => chooseHand(button.dataset.hand));
  listen.addEventListener('click', playFromHere);
  remeasure.addEventListener('click', () => { if (mic) measureRoom(); else startMic(); });
  micButton.addEventListener('click', startMic);
  stopLoop.addEventListener('click', () => { session.setLoop(null); loopJustCleared = false; refresh(); });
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
    say('The app needs the microphone to hear the piano.');
    micButton.disabled = false;
    refresh();
    if (testing) window.__test = { verdict: onVerdict };
  })();

  return {
    close() {
      closed = true;
      stopPlayback();
      stopMic();
      wakeLock?.release().catch(() => {});
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('resize', onResize);
      if (testing) delete window.__test;
    },
  };
}
