// Microphone capture as mono blocks of samples, with the phone's speech processing switched off.

const CONSTRAINTS = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } };
const RESUME_WAIT_MS = 3000;

// Check the step across a suspected gap against the local slope on
// either side. A real break between two attacks must keep its silence.
function continues(left, right) {
  const end = left.length - 1;
  const step = right[0] - left[end];
  const before = left[end] - left[end - 1], after = right[1] - right[0];
  const change = Math.max(Math.abs(before - (left[end - 1] - left[end - 2])),
    Math.abs(right[2] - right[1] - after));
  return (before !== 0 || after !== 0) &&
    Math.max(Math.abs(step - before), Math.abs(after - step)) <= 2 * change;
}

// WebKit can insert an exact repeat or all-zero quanta into a
// continuing waveform. The splice can sound like another attack.
// An untimed subscriber may transfer its block to a worker, so keep the
// comparison window separate. Never compress a timed performance.
export function untimedBlocks(deliver, isTimed) {
  const quantum = 128, size = 1024;
  const previous = new Float32Array(quantum);
  const silence = new Float32Array(quantum);
  let audible = false, gap = 0;
  let output = new Float32Array(size), used = 0, repeats = 0;
  function append(samples) {
    output.set(samples, used);
    used += quantum;
    if (used === size) {
      const full = output;
      output = new Float32Array(size);
      used = 0;
      deliver(full);
    }
  }
  return block => {
    if (isTimed()) {
      previous.fill(0);
      audible = false;
      used = repeats = gap = 0;
      return deliver(block);
    }
    for (let i = 0; i < block.length; i += quantum) {
      const samples = block.subarray(i, i + quantum);
      const sound = samples.some(v => v !== 0);
      // A zero block can replace missing audio or interrupt an intact
      // waveform. Close the gap only when both sides line up. Always
      // keep longer pauses.
      if (!sound && audible && gap < 2) {
        gap++;
        continue;
      }
      if (gap && (!sound || !continues(previous, samples))) {
        append(silence);
        if (gap === 2) append(silence);
      }
      const duplicate = !gap && sound && audible && samples.every((v, j) => v === previous[j]) &&
        samples.some(v => v !== samples[0]);
      gap = 0;
      audible = sound;
      previous.set(samples);
      // A periodic digital source can repeat indefinitely. Bound the
      // repair to a short stutter and keep feeding both clocks.
      repeats = duplicate ? repeats + 1 : 0;
      if (repeats === 0 || repeats > 2) append(samples);
    }
  };
}

// Free play fetches and draws a score before it is ready to listen. Unlock
// audio during the tap on iOS, without opening a microphone in the library.
export function prepareMicContext() {
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.AudioContext) return null;
  try {
    const context = new AudioContext({ latencyHint: 'interactive' });
    if (context.state !== 'running') context.resume().catch(() => {});
    return context;
  } catch {
    return null;
  }
}

/**
 * Open the microphone from a tap or with an audio context prepared during one.
 * Resolves with { sampleRate, settings, onBlock(cb), onEnded(cb), close() }.
 *   onBlock  cb(Float32Array of 1024 samples) for every block heard. Returns an unsubscribe function.
 *            Supply an isTimed callback to filter input stutters during untimed listening.
 *   onEnded  cb() once if the microphone stops by itself: a call comes in, or the phone takes it away
 * Rejects with Error('mic-denied') when access is refused and Error('mic-unavailable') for anything else.
 */
export async function openMic(prepared = null) {
  if (!navigator.mediaDevices?.getUserMedia || !globalThis.AudioContext) {
    await prepared?.close().catch(() => {});
    throw new Error('mic-unavailable');
  }
  const context = prepared || new AudioContext({ latencyHint: 'interactive' });
  const session = navigator.audioSession;
  let stream = null;
  const release = async () => {
    for (const track of stream?.getTracks() ?? []) track.stop();
    if (session) session.type = 'playback';
    await context.close().catch(() => {});
  };

  try {
    if (session) session.type = 'play-and-record';
    stream = await navigator.mediaDevices.getUserMedia(CONSTRAINTS);
  } catch (error) {
    await release();
    const refused = error?.name === 'NotAllowedError' || error?.name === 'SecurityError';
    throw new Error(refused ? 'mic-denied' : 'mic-unavailable', { cause: error });
  }

  let source, node, mute;
  try {
    await context.audioWorklet.addModule(new URL('./mic-worklet.js', import.meta.url));
    if (context.state !== 'running') {
      await Promise.race([context.resume(), new Promise((_, reject) => setTimeout(() => reject(new Error('audio did not start')), RESUME_WAIT_MS))]);
    }
    source = context.createMediaStreamSource(stream);
    node = new AudioWorkletNode(context, 'mic-blocks', { numberOfInputs: 1, numberOfOutputs: 1, outputChannelCount: [1] });
    // The node only runs while it leads to the speaker, so it is joined to it through a silent gain.
    mute = context.createGain();
    mute.gain.value = 0;
    source.connect(node).connect(mute).connect(context.destination);
  } catch (error) {
    await release();
    throw new Error('mic-unavailable', { cause: error });
  }

  const blockListeners = new Set(), endListeners = new Set();
  let closed = false, lost = false;
  const stopped = () => {
    if (closed || lost) return;
    lost = true;
    for (const cb of endListeners) cb();
  };
  node.port.onmessage = (event) => { if (!closed) for (const cb of blockListeners) cb(event.data); };
  const track = stream.getAudioTracks()[0];
  track.addEventListener('ended', stopped);
  context.addEventListener('statechange', () => { if (context.state === 'interrupted') stopped(); });

  return {
    sampleRate: context.sampleRate,
    settings: track.getSettings(),
    onBlock(cb, isTimed) {
      const subscriber = isTimed ? untimedBlocks(cb, isTimed) : cb;
      blockListeners.add(subscriber);
      return () => blockListeners.delete(subscriber);
    },
    onEnded(cb) { endListeners.add(cb); },
    async close() {
      if (closed) return;
      closed = true;
      node.port.onmessage = null;
      blockListeners.clear();
      endListeners.clear();
      source.disconnect(); node.disconnect(); mute.disconnect();
      await release();
    },
  };
}
