// Runs on the audio thread: gathers the microphone input into mono blocks of 1024 samples.

const BLOCK = 1024;
const QUANTUM = 128;

// A delayed copy is evidence only when a whole varying channel matches
// sample for sample. Silence and ordinary stereo are still downmixed.
function delayed(channel, previous) {
  let varies = false;
  for (let i = 0; i < QUANTUM; i++) {
    if (channel[i] !== previous[i]) return false;
    if (channel[i] !== channel[0]) varies = true;
  }
  return varies;
}

class MicBlocks extends AudioWorkletProcessor {
  constructor() {
    super();
    this.block = new Float32Array(BLOCK);
    this.filled = 0;
    this.left = new Float32Array(QUANTUM);
    this.right = new Float32Array(QUANTUM);
    this.stereo = false;
  }

  process(inputs) {
    const channels = inputs[0];
    if (channels && channels.length > 0) {
      const frames = channels[0].length;
      // WebKit can deliver the same mono mic on two channels a quantum
      // apart. Averaging those copies cancels pitches near 172 Hz at
      // 44.1 kHz. Use the leading channel for exactly that interval.
      let lead = null;
      if (channels.length === 2 && frames === QUANTUM) {
        if (this.stereo) {
          const leftLate = delayed(channels[0], this.right);
          const rightLate = delayed(channels[1], this.left);
          if (leftLate !== rightLate) lead = channels[leftLate ? 1 : 0];
        }
        this.left.set(channels[0]);
        this.right.set(channels[1]);
        this.stereo = true;
      } else this.stereo = false;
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
    } else this.stereo = false;
    return true;
  }
}

registerProcessor('mic-blocks', MicBlocks);
