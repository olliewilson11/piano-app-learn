import { openMic } from '../listen/mic.js';
import { StepListener } from '../listen/stream.js';
import { el } from './dom.js';

// The current turn owns the expected note. Drop pending strikes during
// demonstrations, tap-pad work, feedback and changes of input.
export function pianoInput(strike, message) {
  const select = el('select', { attrs: { 'aria-label': 'Piano input' } }, [
    el('option', { textContent: 'Screen keys', value: 'touch' }),
    el('option', { textContent: 'Microphone', value: 'mic' }),
    el('option', { textContent: 'MIDI piano', value: 'midi' }),
  ]);
  let request = 0,
    mic,
    device,
    listener,
    expected,
    speakerTimer,
    ready = false;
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
    mic?.close();
    mic = device = listener = null;
    select.value = 'touch';
  }
  function fallback(reason) {
    close();
    message(reason + ' Use the screen keys.');
  }
  select.onchange = async () => {
    const choice = select.value;
    close();
    select.value = choice;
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
          if ((data[0] & 240) === 144 && data[2] > 0) strike(data[1], timeStamp);
        };
        message('Connected to ' + device.name + '.');
      } else {
        message('Stay quiet while we measure the room.');
        const stream = await openMic();
        if (token !== request) return stream.close();
        mic = stream;
        listener = new StepListener({ sampleRate: mic.sampleRate });
        listener.calibrate();
        mic.onEnded(() => fallback('Microphone stopped.'));
        mic.onBlock((block) => {
          for (const event of listener.push(block)) {
            if (event.type !== 'verdict' || !expected) continue;
            const note = event.verdict === 'right' && !event.unchecked.length ? expected : event.wrong[0];
            if (note != null) strike(note, performance.now() - (event.t - event.strike) * 1000);
            else message('I could not hear a clear note. Release the key and try again.');
          }
          if (!ready && !listener.calibration) {
            ready = true;
            expect(expected);
            message('Listening for one piano key at a time.');
          }
        });
      }
    } catch {
      if (token === request) fallback('Could not connect.');
    }
  };
  return { select, expect, ignoreSpeaker, close };
}
