import { openMic } from '../listen/mic.js';
import { profileInput } from '../listen/profile.js';
import { StepListener } from '../listen/stream.js';
import { combinedInput } from '../listen/combined.js';
import { combinedEnabled, coachSettings, pitchReadout, saveSetting, preferredInput, rememberInput, pianoReminder } from './coach.js';
import { el } from './dom.js';

// The current turn owns the expected note. Drop pending strikes during
// demonstrations, tap-pad work, feedback and changes of input.
export function pianoInput(strike, message) {
  const select = el('select', { attrs: { 'aria-label': 'Piano input' } }, [
    el('option', { textContent: 'Microphone', value: 'mic' }),
    el('option', { textContent: 'MIDI piano', value: 'midi' }),
    el('option', { textContent: 'Screen keys', value: 'touch' }),
  ]);
  select.value = preferredInput();
  const connection = el('button', { className: 'input-connect', onclick: () => choose(select.value) });
  const reminder = pianoReminder();
  function showChoice(pending = false) {
    const touch = select.value === 'touch';
    reminder.hidden = !touch;
    connection.hidden = touch || pending || !!(mic || device);
    connection.textContent = select.value === 'mic' ? 'Enable mic' : 'Connect MIDI';
  }
  const settings = coachSettings();
  const heard = pitchReadout();
  const toggle = el('button', { className: 'text-link' });
  const monitor = el('div', { className: 'input-monitor', hidden: true }, [heard.node, toggle]);
  function showMonitor() {
    monitor.hidden = !mic && !device;
    const visible = settings.heard !== false;
    heard.reset(visible ? (device ? 'MIDI' : 'Microphone') : null);
    toggle.textContent = visible ? 'Hide' : 'Show heard notes';
    toggle.setAttribute('aria-label', visible ? 'Hide heard notes' : 'Show heard notes');
  }
  toggle.onclick = () => {
    settings.heard = settings.heard === false;
    saveSetting('heard', settings.heard);
    showMonitor();
  };
  let request = 0,
    mic,
    device,
    listener,
    expected,
    exploring = false,
    speakerTimer,
    ready = false;
  const combined = combinedInput(state => {
    select.title = { active: 'Combined listener', loading: 'Loading piano model', recovering: 'Piano model catching up', fallback: 'Usual listener' }[state] || '';
  }, event => {
    if (!listener || !expected || speakerTimer) return;
    if (event.type === 'overlap') {
      heard.show(event.heard);
      message(event.octave ? 'I heard a different octave. Check the key and try again.' :
        'I heard more than one note. Release the keys and play just one.');
      return;
    }
    if (event.type === 'unclear') heard.show([]);
    if (event.type !== 'verdict') return;
    heard.show(event.heard, !exploring && event.verdict === 'wrong');
    const detected = event.heard.length === 1 ? event.heard[0] : null;
    const different = event.wrong[0] ?? (detected !== expected ? detected : null);
    const note = event.verdict === 'right' && !event.unchecked.length ? expected : different;
    // Worker replies can arrive later than the acoustic verdict. Use the
    // microphone sample clock for timed exercises, including unclear attacks.
    if (note != null) strike(note, performance.now() - (listener.count / listener.rate - event.strike) * 1000);
    else message('I could not hear a clear note. Release the key and try again.');
  });
  function expect(note, explore = false) {
    expected = note;
    exploring = explore;
    listener?.expect(ready && !speakerTimer && note ? { notes: [note] } : null);
  }
  // Silence recognition of the app’s own key sound without releasing access.
  function ignoreSpeaker() {
    if (!mic) return;
    listener.expect(null);
    clearTimeout(speakerTimer);
    speakerTimer = setTimeout(() => {
      speakerTimer = null;
      expect(expected, exploring);
    }, 650);
  }
  function close() {
    clearTimeout(speakerTimer);
    speakerTimer = null;
    request++;
    ready = false;
    if (device) device.onmidimessage = device.onstatechange = null;
    combined.close();
    select.title = '';
    mic?.close();
    mic = device = listener = null;
    monitor.hidden = true;
    showChoice();
  }
  function fallback(reason) {
    close();
    select.value = 'touch';
    showChoice();
    message(reason + ' You can use screen keys.');
  }
  async function choose(choice) {
    close();
    select.value = choice;
    showChoice(true);
    const token = request;
    if (choice === 'touch') {
      rememberInput('touch');
      return message('');
    }
    try {
      if (choice === 'midi') {
        if (coachSettings().autoMic) saveSetting('autoMic', false);
        if (!navigator.requestMIDIAccess) return fallback('This browser doesn’t support MIDI.');
        message('Connecting to your piano…');
        const access = await navigator.requestMIDIAccess({ sysex: false });
        if (token !== request) return;
        device = [...access.inputs.values()][0];
        if (!device) return fallback('No MIDI piano found.');
        device.onstatechange = () => {
          if (device?.state === 'disconnected') fallback('MIDI piano disconnected.');
        };
        device.onmidimessage = ({ data, timeStamp }) => {
          if ((data[0] & 240) === 144 && data[2] > 0) {
            if (expected) heard.show([data[1]], !exploring && data[1] !== expected);
            strike(data[1], timeStamp);
          }
        };
        rememberInput('midi');
        showMonitor();
        message('Connected to ' + device.name + '.');
      } else {
        message('Stay quiet while we measure the room.');
        const stream = await openMic();
        if (token !== request) return stream.close();
        mic = stream;
        listener = new StepListener({
          sampleRate: mic.sampleRate,
          tuneCents: 1200 * Math.log2((settings.tuning || 440) / 440),
        });
        const input = profileInput(settings);
        listener.sensitivity = input.sensitivity;
        listener.signatures = input.signatures;
        listener.precision = input.precision;
        listener.calibrate();
        combined.attach(listener);
        combined.enable(combinedEnabled(coachSettings()));
        rememberInput('mic');
        mic.onEnded(() => { if (stream === mic) fallback('Microphone stopped.'); });
        mic.onBlock((block) => {
          if (stream !== mic) return;
          block = input.prepare(block);
          const events = listener.push(block);
          combined.block(block);
          for (const event of events) if (event.type !== 'strike') combined.check(event);
          if (!ready && !listener.calibration) {
            ready = true;
            showMonitor();
            expect(expected, exploring);
            message('Listening for one piano key at a time.');
          }
        });
      }
    } catch (error) {
      if (token !== request) return;
      if (error.message === 'mic-denied') saveSetting('autoMic', false);
      fallback(error.message === 'mic-denied' ? 'Microphone access is off.' : 'Could not connect.');
    }
  }
  showChoice();
  select.onchange = () => choose(select.value);
  function restore() {
    select.value = preferredInput();
    showChoice();
    if (!document.hidden && (coachSettings().autoMic || select.value === 'midi')) choose(select.value);
  }
  return { listening: () => !!mic, select, connection, reminder, monitor, expect, ignoreSpeaker, close, restore };
}

// Short drills share a single input across questions. The music demonstration
// owns the speaker until it finishes, even if the learner changes input.
export function exerciseInput() {
  const status = el('div', { className: 'input-message', attrs: { role: 'status' } });
  let receive, target, demo;
  const input = pianoInput(
    (note) => { if (!demo && target != null) receive(note); },
    (text) => { status.textContent = text; },
  );
  const node = el('div', { className: 'exercise-input' }, [
    input.select, input.connection, input.monitor, status, input.reminder,
  ]);
  function bind(handler, note) {
    receive = handler;
    target = note;
    input.expect(demo ? null : target);
  }
  async function demonstrate(play) {
    const token = {};
    demo = token;
    input.expect(null);
    try {
      await play();
    } finally {
      if (token === demo) {
        demo = null;
        input.expect(target);
      }
    }
  }
  function pause() {
    input.close();
    status.textContent = '';
  }
  const hide = () => { if (document.hidden) pause(); };
  document.addEventListener('visibilitychange', hide);
  window.addEventListener('pagehide', pause);
  function dispose() {
    document.removeEventListener('visibilitychange', hide);
    window.removeEventListener('pagehide', pause);
    demo = null;
    bind(null, null);
    pause();
  }
  function tap() {
    input.ignoreSpeaker();
    if (input.monitor.hidden) input.reminder.hidden = false;
  }
  return { node, bind, demonstrate, pause, dispose, tap, restore: input.restore };
}
