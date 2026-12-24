// The pinned Online AMT graph computes a 2048-point DFT using a dense
// convolution. Supply the same 1025 magnitudes via FFT, leaving the mel
// filters, learned weights, silence gate and recurrent state in ONNX.
import { windowedMagnitude } from '../js/listen/fft.js';
import { verify } from './assets.js';

const size = 2048;
const hann = Float32Array.from({ length: size }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / size));

export function frameSpectrum(frame, history) {
  const samples = new Float32Array(size);
  if (history) samples.set(history.subarray(frame.length - size));
  samples.set(frame, size - frame.length);
  return windowedMagnitude(samples, size, hann);
}

// In this export, after 100 quiet frames the graph freezes every
// recurrent tensor except the audio history and silence counter. Once
// the model itself has closed that gate, only advance those two while
// the entire new 320 ms window still meets its float32 range test.
export function continueSilence(frame, history, count) {
  if (count[0] <= 100n) return false;
  let lo = Infinity, hi = -Infinity;
  for (let i = frame.length; i < history.length; i++) {
    lo = Math.min(lo, history[i]);
    hi = Math.max(hi, history[i]);
  }
  for (let i = 0; i < frame.length; i++) {
    lo = Math.min(lo, frame[i]);
    hi = Math.max(hi, frame[i]);
  }
  if (!(Math.fround(hi - lo) < Math.fround(.001))) return false;
  history.copyWithin(0, frame.length);
  history.set(frame, history.length - frame.length);
  count[0]++;
  return true;
}

// Recipe for the verified export at 9b61d159. See tools/check-spectrum-model.py
// for the equivalent ONNX graph edit. No protobuf dependency on the phone.
// Check the complete result before passing it to the runtime.
const expected = {
  name: 'FFT input graph', bytes: 55153752,
  hash: '811a9bc10d90f0fa6e6251fa91fbca6a11d81d5e966276bf06653ee8cd41c4ee',
};

export async function spectrumModel(original) {
  const data = new Uint8Array(expected.bytes);
  let pos = 0;
  function append(bytes) {
    data.set(bytes, pos);
    pos += bytes.length;
  }
  append(original.subarray(0, 24));
  append([182, 168, 166, 26]); // updated graph length
  append(original.subarray(28, 12931));
  append(original.subarray(21261, 24322318)); // omit nodes 20 through 28
  append(original.subarray(41115979, 41116169)); // omit the DFT matrix
  append(original.subarray(41116257, 71936829)); // omit unused slice constants
  append(original.subarray(71936848, 71938938)); // omit the unused exponent
  // GraphProto.input for the old magnitude output "sqrt", float[1,1025,1].
  append([90, 27, 10, 4, 115, 113, 114, 116, 18, 19, 10, 17, 8, 1, 18, 13,
    10, 2, 8, 1, 10, 3, 8, 129, 8, 10, 2, 8, 1]);
  append(original.subarray(71938938));
  return verify(expected, data);
}
