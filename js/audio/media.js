// iOS can advance the Web Audio clock without sending it to the media speaker.
// Play rendered music through the same media element we start inside the tap.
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

export async function playMedia({ duration, render, update, signal }) {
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
  let next = prepare(0);
  for (let start = 0; start < duration && !signal.aborted; start += CHUNK) {
    const data = await next;
    if (signal.aborted) return;
    const url = wav(data);
    let frame, dialog, cancel;
    try {
      const finished = await new Promise((resolve, reject) => {
        cancel = () => resolve(false);
        signal.addEventListener('abort', cancel, { once: true });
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
