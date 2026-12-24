// Optional WebKit input fault check. Supply the alignment-432 directory
// from prepare-acoustic.py. No microphone, speakers or network required.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { untimedBlocks } from '../../js/listen/mic.js';
import { worklet } from '../helpers/microphone.js';

const dir = process.argv[2];
if (!dir) throw Error('Usage: node test/integration/mic-transport.mjs ALIGNMENT_432_DIR');
const rows = JSON.parse(await readFile(join(dir, 'manifest.json'), 'utf8'));
assert.equal(rows.length, 96);
const quantum = 128;
const silence = new Float32Array(quantum);

function exercise(input, fault) {
  const { output, push } = worklet();
  const start = Math.floor(input.findIndex(v => Math.abs(v) > .001) / quantum);
  assert.ok(start > 0);
  for (let i = 0; i < input.length; i += quantum) {
    const offset = i / quantum - start;
    if ((fault === 'single' || fault === 'double') && offset === 17) {
      push(silence, silence);
      if (fault === 'double') push(silence, silence);
    }
    const current = input.subarray(i, i + quantum);
    const delayed = offset >= 3 && offset < 215 ? input.subarray(i - quantum, i) : current;
    push(fault === 'left' ? delayed : current, fault === 'right' ? delayed : current);
  }
  let position = 0;
  const filter = untimedBlocks(block => {
    assert.deepEqual(block, input.subarray(position, position + block.length));
    position += block.length;
  }, () => false);
  for (const block of output) filter(block);
  return position;
}

// WebKit delivered 15 silent quanta followed by the same waveform on
// two channels 15 quanta apart. Neither the silence nor the mixed
// samples before the second exact match can be recovered in real time.
function channelDrift(input, leftLeads) {
  const { output, push } = worklet();
  const start = Math.floor(input.findIndex(v => Math.abs(v) > .001) / quantum);
  const expected = input.slice();
  for (let i = 0; i < input.length; i += quantum) {
    const offset = i / quantum - start;
    const current = input.subarray(i, i + quantum);
    if (offset >= 7 && offset < 22) {
      push(silence, silence);
      expected.fill(0, i, i + quantum);
    } else if (offset >= 22 && offset < 215) {
      const late = input.subarray(i - 15 * quantum, i - 14 * quantum);
      if (leftLeads) push(current, late);
      else push(late, current);
      if (offset < 38) expected.set(current.map((v, j) => (v + late[j]) / 2), i);
    } else push(current, current);
  }
  assert.equal(output.length * 1024, input.length);
  output.forEach((block, i) => assert.deepEqual(block, expected.subarray(i * 1024, (i + 1) * 1024)));
}

for (const { file, sha256 } of rows) {
  const pcm = await readFile(join(dir, 'excerpts', file));
  assert.equal(createHash('sha256').update(pcm).digest('hex'), sha256);
  // Two trailing packets let the processor and re-packer drain.
  const count = pcm.length / 4;
  const input = new Float32Array((Math.ceil(count / 1024) + 2) * 1024);
  for (let i = 0; i < count; i++) input[i] = pcm.readInt16LE(i * 4) / 32768;
  for (const fault of ['left', 'right', 'single', 'double']) {
    assert.ok(exercise(input, fault) >= count, file + ' truncated after ' + fault);
  }
  channelDrift(input, true);
  channelDrift(input, false);
}
console.log('Preserved the input in ' + rows.length * 4 + ' microphone fault checks.');
console.log('Preserved the gap and selected the leading channel in ' + rows.length * 2 + ' drift checks.');
