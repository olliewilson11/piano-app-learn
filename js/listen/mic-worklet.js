// Runs on the audio thread: gathers the microphone input into mono blocks of 1024 samples.

const BLOCK = 1024;
const QUANTUM = 128;
// Look back up to two packets, plus one quantum to confirm longer delays.
const HISTORY = 2 * BLOCK / QUANTUM + 1;

// A delayed copy is evidence only when a whole varying channel matches
// sample for sample. Silence and ordinary stereo are still downmixed.
function varies(channel) {
  for (let i = 1; i < QUANTUM; i++) if (channel[i] !== channel[0]) return true;
  return false;
}

function same(channel, previous) {
  for (let i = 0; i < QUANTUM; i++) {
    if (channel[i] !== previous[i]) return false;
  }
  return true;
}

// Compare the two channels without delaying the live stream. For larger
// offsets require two consecutive varying blocks at the same distance.
function isLate(channel, own, other, next, count) {
  if (!count || !varies(channel)) return false;
  const last = (next + HISTORY - 1) % HISTORY;
  if (same(channel, other[last])) return true;
  for (let lag = 2; lag < count; lag++) {
    const index = (next + HISTORY - lag) % HISTORY;
    if (same(channel, other[index]) && varies(own[last]) &&
        same(own[last], other[(index + HISTORY - 1) % HISTORY])) return true;
  }
  return false;
}

class MicBlocks extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(BLOCK);
    this.filled = 0;
    this.left = Array.from({ length: HISTORY }, () => new Float32Array(QUANTUM));
    this.right = Array.from({ length: HISTORY }, () => new Float32Array(QUANTUM));
    this.next = this.count = 0;
  }

  process(inputs) {
    const channels = inputs[0];
    if (channels && channels.length > 0) {
      const frames = channels[0].length;
      // WebKit can return two copies of the same mic up to 15 quanta
      // apart after a gap. Averaging them can cancel entire pitches.
      let lead = null;
      if (channels.length === 2 && frames === QUANTUM) {
        const leftLate = isLate(channels[0], this.left, this.right, this.next, this.count);
        const rightLate = isLate(channels[1], this.right, this.left, this.next, this.count);
        if (leftLate !== rightLate) lead = channels[leftLate ? 1 : 0];
        this.left[this.next].set(channels[0]);
        this.right[this.next].set(channels[1]);
        this.next = (this.next + 1) % HISTORY;
        this.count = Math.min(this.count + 1, HISTORY);
      } else this.count = 0;
      for (let i = 0; i < frames; i++) {
        if (lead) this.block[this.filled++] = lead[i];
        else {
          let sum = 0;
          for (let c = 0; c < channels.length; c++) sum += channels[c][i];
          this.block[this.filled++] = sum / channels.length;
        }
        if (this.filled === BLOCK) {
          this.port.postMessage(this.block, [this.block.buffer]);
          this.block = new Float32Array(BLOCK);
          this.filled = 0;
        }
      }
    } else this.count = 0;
    return true;
  }
}

registerProcessor('mic-blocks', MicBlocks);
