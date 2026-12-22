// Microphone capture as mono blocks of samples, with the phone's speech processing switched off.

const CONSTRAINTS = { audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } };
const RESUME_WAIT_MS = 3000;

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
    onBlock(cb) { blockListeners.add(cb); return () => blockListeners.delete(cb); },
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
