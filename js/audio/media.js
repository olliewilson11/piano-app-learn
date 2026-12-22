// Alternative output for suspended Web Audio and devices with silent direct
// output. Use the same media element that was unlocked inside the tap.
import { encodeWav } from '../listen/wav.js';

const RATE = 24000;
const CHUNK = 90; // bound peak memory for long scores and slow practice tempos
let player;
let primed = false;

export function prefersMedia() {
  return (
    /iPhone|iPad|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
  );
}

function wav(data) {
  return URL.createObjectURL(new Blob([encodeWav(data, RATE)], { type: 'audio/wav' }));
}

export function primeMedia() {
  if (primed) return;
  player ??= new Audio();
  const url = wav(new Float32Array(1200));
  player.src = url;
  primed = true;
  player
    .play()
    .catch(() => {
      primed = false;
    })
    .finally(() => URL.revokeObjectURL(url));
}

// Some Safari versions require a fresh gesture after changing the media source.
function askToPlay(audio, cancel, fail) {
  const dialog = document.createElement('dialog');
  dialog.className = 'study-panel audio-prompt';
  dialog.setAttribute('aria-label', 'Start audio');
  const message = document.createElement('p');
  message.textContent = 'Tap to start the piano on this device.';
  const play = document.createElement('button');
  play.className = 'primary';
  play.textContent = 'Play sound';
  play.onclick = () => {
    audio.play().catch(fail);
    dialog.close();
  };
  const stop = document.createElement('button');
  stop.className = 'bar-button';
  stop.textContent = 'Cancel';
  stop.onclick = dialog.oncancel = cancel;
  dialog.append(message, play, stop);
  document.body.append(dialog);
  dialog.showModal();
  return dialog;
}

export async function playMedia({ duration, render, update, signal, startAt = 0 }) {
  player ??= new Audio();
  const audio = player;
  async function prepare(start) {
    const length = Math.min(CHUNK, duration - start);
    // Include ringing notes from the previous section, then trim the overlap.
    const lead = Math.min(start, 5);
    const ctx = new OfflineAudioContext(1, Math.ceil((length + lead) * RATE), RATE);
    render(ctx, start - lead, length + lead);
    const buffer = await ctx.startRendering();
    if (!signal.aborted) return buffer.getChannelData(0).subarray(lead * RATE);
  }
  let next = prepare(startAt);
  for (let start = startAt; start < duration && !signal.aborted; start += CHUNK) {
    const data = await next;
    if (signal.aborted) return;
    const url = wav(data);
    let frame, dialog, cancel, watchdog;
    try {
      const finished = await new Promise((resolve, reject) => {
        cancel = () => resolve(false);
        signal.addEventListener('abort', cancel, { once: true });
        // A decoder may stall without rejecting play() or firing an error.
        let position = -1;
        watchdog = setInterval(() => {
          if (dialog?.open || document.hidden) return;
          if (position === audio.currentTime) reject(new Error('Piano audio stalled'));
          position = audio.currentTime;
        }, 1500);
        audio.onended = () => resolve(true);
        audio.onerror = () => reject(new Error('Cannot play the piano recording'));
        audio.onplaying = () => {
          const follow = () => {
            update(start + audio.currentTime);
            frame = requestAnimationFrame(follow);
          };
          cancelAnimationFrame(frame);
          follow();
        };
        audio.src = url;
        audio.play().catch((error) => {
          if (signal.aborted) return;
          if (error.name !== 'NotAllowedError') return reject(error);
          dialog = askToPlay(audio, cancel, reject);
        });
        if (start + CHUNK < duration) {
          next = prepare(start + CHUNK);
          next.catch(reject);
        }
      });
      if (!finished) return;
      update(Math.min(duration, start + CHUNK));
    } finally {
      clearInterval(watchdog);
      signal.removeEventListener('abort', cancel);
      cancelAnimationFrame(frame);
      dialog?.remove();
      audio.onended = audio.onerror = audio.onplaying = null;
      audio.pause();
      audio.removeAttribute('src');
      audio.load();
      URL.revokeObjectURL(url);
    }
  }
}

// Keys can overlap. Give each held note its own output and release it independently.
// Prepare the PCM synchronously so play() still runs in the original touch gesture.
const voices = new Set();
export function playMediaKey({ buffer, rate, frequency, velocity, key, duration }) {
  const source = buffer?.getChannelData(0);
  const stride = source ? (rate * buffer.sampleRate) / RATE : 0;
  const available = source ? Math.floor((source.length - 1) / stride) : RATE * 2;
  // Only render the short feedback cue on Theory and practice taps.
  const length = Math.min(available, Math.round((duration || 12) * RATE));
  const data = new Float32Array(length);
  for (let i = 0; i < length; i++) {
    if (source) {
      const pos = i * stride,
        k = Math.floor(pos);
      data[i] = (source[k] + (source[k + 1] - source[k]) * (pos - k)) * 0.55 * velocity;
    } else {
      // The keyboard is immediately usable while the recorded samples load.
      const t = i / RATE,
        phase = 2 * Math.PI * frequency * t;
      data[i] =
        (Math.sin(phase) + 0.4 * Math.sin(2 * phase) + 0.2 * Math.sin(3 * phase)) *
        0.17 *
        velocity *
        Math.min(t / 0.004, 1) *
        Math.exp(-4 * t);
    }
  }
  const fade = Math.min(length, Math.round(RATE * 0.05));
  for (let i = 0; i < fade; i++) data[length - 1 - i] *= i / fade;
  const url = wav(data);
  const audio = new Audio(url);
  let released = false,
    started = false,
    timer,
    retryTimer,
    dialog;
  function stop() {
    if (!voices.delete(stop)) return;
    clearTimeout(timer);
    clearTimeout(retryTimer);
    key?.removeEventListener('click', retry);
    dialog?.remove();
    audio.onended = audio.onerror = audio.onplaying = null;
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
    URL.revokeObjectURL(url);
  }
  function release() {
    released = true;
    if (started && voices.has(stop)) timer = setTimeout(stop, Math.max(0, 220 - 1000 * audio.currentTime));
  }
  voices.add(stop);
  audio.onended = audio.onerror = stop;
  audio.onplaying = () => {
    started = true;
    if (released) release();
  };
  function prompt(error) {
    if (!voices.has(stop)) return;
    if (error.name === 'NotAllowedError') dialog = askToPlay(audio, stop, stop);
    else stop();
  }
  function retry() {
    clearTimeout(retryTimer);
    audio.play().catch(prompt);
  }
  audio.play().catch((error) => {
    if (!voices.has(stop)) return;
    if (!key || error.name !== 'NotAllowedError') return prompt(error);
    // Safari may require the completed tap. Showing a dialog during pointerdown
    // can send that tap to Cancel instead of the key.
    key.addEventListener('click', retry, { once: true });
    retryTimer = setTimeout(() => {
      key.removeEventListener('click', retry);
      prompt(error);
    }, 800);
  });
  return release;
}

// Reuse one short click throughout a run. It must not cut off the keys or
// depend on a fresh user gesture on every beat.
let click,
  clickDialog,
  clickCancelled = false;
export function mediaTick() {
  if (clickCancelled || clickDialog?.open) return;
  if (!click) {
    const data = Float32Array.from(
      { length: RATE * 0.06 },
      (_, i) => 0.12 * Math.sin((2 * Math.PI * 1000 * i) / RATE) * Math.exp((-120 * i) / RATE),
    );
    click = new Audio(wav(data));
  }
  const beat = click;
  beat.currentTime = 0;
  beat.play().catch((error) => {
    if (beat === click && error.name === 'NotAllowedError' && !clickDialog?.open)
      clickDialog = askToPlay(beat, cancelTick, cancelTick);
  });
}

function cancelTick() {
  clickCancelled = true;
  stopTick();
}

function stopTick() {
  clickDialog?.remove();
  clickDialog = null;
  if (click) {
    click.pause();
    URL.revokeObjectURL(click.src);
    click = null;
  }
}

export function stopMediaVoices() {
  clickCancelled = false;
  for (const stop of voices) stop();
  stopTick();
}
