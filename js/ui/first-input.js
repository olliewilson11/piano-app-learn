import { openMic } from '../listen/mic.js';
import { profileInput } from '../listen/profile.js';
import { StepListener } from '../listen/stream.js';
import { combinedInput } from '../listen/combined.js';
import { combinedEnabled, coachSettings, pitchReadout, saveSetting } from './coach.js';
import { el } from './dom.js';

// The current turn owns the expected note. Drop pending strikes during
// demonstrations, tap-pad work, feedback and changes of input.
export function pianoInput(strike, message) {
  const select = el('select', { attrs: { 'aria-label': 'Piano input' } }, [
    el('option', { textContent: 'Screen keys', value: 'touch' }),
    el('option', { textContent: 'Microphone', value: 'mic' }),
    el('option', { textContent: 'MIDI piano', value: 'midi' }),
  ]);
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
    heard.show(event.heard, event.verdict === 'wrong');
    const detected = event.heard.length === 1 ? event.heard[0] : null;
    const different = event.wrong[0] ?? (detected !== expected ? detected : null);
    const note = event.verdict === 'right' && !event.unchecked.length ? expected : different;
    // Worker replies can arrive later than the acoustic verdict. Use the
    // microphone sample clock for timed exercises, including unclear attacks.
    if (note != null) strike(note, performance.now() - (listener.count / listener.rate - event.strike) * 1000);
    else message('I could not hear a clear note. Release the key and try again.');
  });
  function expect(note) {
    expected = note;
    listener?.expect(ready && !speakerTimer && note ? { notes: [note] } : null);
  }
  // A learner using the mic can choose a creative note on screen, then
  // return to the piano on the next beat without requesting access again.
  function ignoreSpeaker() {
    if (!mic) return;
    listener.expect(null);
    clearTimeout(speakerTimer);
    speakerTimer = setTimeout(() => {
      speakerTimer = null;
      expect(expected);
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
    select.value = 'touch';
    monitor.hidden = true;
  }
  function fallback(reason) {
    close();
    message(reason + ' Use the screen keys.');
  }
  async function choose(choice) {
    close();
    select.value = choice;
    if (choice !== 'mic') saveSetting('autoMic', false);
    const token = request;
    if (choice === 'touch') return message('Tap the keyboard below.');
    try {
      if (choice === 'midi') {
        const access = await navigator.requestMIDIAccess();
        if (token !== request) return;
        device = [...access.inputs.values()][0];
        if (!device) return fallback('No MIDI piano found.');
        device.onstatechange = () => {
          if (device?.state === 'disconnected') fallback('MIDI piano disconnected.');
        };
        device.onmidimessage = ({ data, timeStamp }) => {
          if ((data[0] & 240) === 144 && data[2] > 0) {
            if (expected) heard.show([data[1]], data[1] !== expected);
            strike(data[1], timeStamp);
          }
        };
        showMonitor();
        message('Connected to ' + device.name + '.');
      } else {
        message('Stay quiet while we measure the room.');
        const stream = await openMic();
        if (token !== request) return stream.close();
        mic = stream;
        saveSetting('autoMic', true);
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
        mic.onEnded(() => fallback('Microphone stopped.'));
        mic.onBlock((block) => {
          if (stream !== mic) return;
          block = input.prepare(block);
          const events = listener.push(block);
          combined.block(block);
          for (const event of events) if (event.type !== 'strike') combined.check(event);
          if (!ready && !listener.calibration) {
            ready = true;
            showMonitor();
            expect(expected);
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
  select.onchange = () => choose(select.value);
  function restore() {
    if (coachSettings().autoMic && !document.hidden) choose('mic');
  }
  return { select, monitor, expect, ignoreSpeaker, close, restore };
}
