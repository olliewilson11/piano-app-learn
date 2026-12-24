import test from 'node:test';
import assert from 'node:assert/strict';
import { projectionKernel } from '../../hearing-lab/projection.js';

test('sparse projection uses every column, skips only zeros and clears previous frames', async () => {
  const { input, output, matrix, project } = await projectionKernel();
  const rows = new Float32Array(matrix.buffer, matrix.byteOffset, matrix.byteLength / 4);
  assert.equal(rows.length, 7296 * 1024);
  // Exercise both boundaries, a zero row and an input too small to
  // survive a magnitude cut-off.
  const cases = [[0, .3], [1, -.125], [88, 0], [231, -0], [255, .4], [256, .2], [257, -.7],
    [7168, -.55], [7295, 1e-12]];
  const expected = new Float32Array(1024);
  for (const [i, x] of cases) {
    input[i] = x;
    for (let j = 0; j < expected.length; j++) {
      const k = i * 1024 + j;
      rows[k] = ((j * 7 + i) % 43 - 21) * (i === 7295 ? 1e12 : .2);
    }
  }
  for (let j = 0; j < expected.length; j++) {
    for (const start of [0, 256, 7168]) {
      let sum = 0;
      for (let i = start; i < Math.min(input.length, start + 256); i++) {
        sum = Math.fround(sum + Math.fround(input[i] * rows[i * 1024 + j]));
      }
      expected[j] += sum;
    }
  }
  project();
  assert.deepEqual(output, expected);
  input.fill(0);
  project();
  assert.deepEqual(output, new Float32Array(1024));
});
