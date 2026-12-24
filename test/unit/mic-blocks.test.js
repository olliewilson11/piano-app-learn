import test from 'node:test';
import assert from 'node:assert/strict';
import { untimedBlocks } from '../../js/listen/mic.js';

const chunk = n => Float32Array.from({ length: 128 }, (_, i) => (128 * n + i) / 8192);
const packet = (...ids) => Float32Array.from(ids.flatMap(i => [...chunk(i)]));

test('a stutter across microphone blocks is removed before either listener receives it', () => {
  const output = [];
  const push = untimedBlocks(block => {
    output.push(structuredClone(block, { transfer: [block.buffer] }));
  }, () => false);
  push(packet(0, 1, 2, 3, 4, 5, 6, 7));
  push(packet(7, 8, 9, 10, 10, 10, 11, 12));
  push(packet(13, 14, 15, 16, 17, 18, 19, 20));
  assert.deepEqual(output, [packet(0, 1, 2, 3, 4, 5, 6, 7), packet(8, 9, 10, 11, 12, 13, 14, 15)]);
});

test('silence, similar samples and returning notes retain their original order and length', () => {
  const output = [];
  const push = untimedBlocks(block => output.push(block), () => false);
  const input = packet(1, 2, 2, 3, 1, 3, 1, 3);
  input[383] += .000001;
  const silence = new Float32Array(1024);
  for (const b of [silence, input, silence]) push(b);
  assert.deepEqual(output, [silence, input, silence]);
});

test('one inserted silent quantum at a block boundary is skipped but a longer pause is kept', () => {
  const output = [];
  const push = untimedBlocks(block => output.push(block), () => false);
  const first = packet(1, 2, 3, 4, 5, 6, 7, 8);
  first.fill(0, 7 * 128);
  push(first);
  push(packet(8, 9, 10, 11, 12, 13, 14, 15));
  const last = packet(16, 17, 18, 19, 20, 21, 22, 23);
  last.fill(0, 128, 384);
  push(last);
  const expected = packet(9, 10, 11, 12, 13, 14, 15, 16);
  assert.deepEqual(output, [packet(1, 2, 3, 4, 5, 6, 7, 8), expected]);
  push(packet(24, 25, 26, 27, 28, 29, 30, 31));
  assert.deepEqual(output[2], packet(17, 18, 19, 20, 21, 22, 23, 24).fill(0, 0, 256));
});

test('a timed run starts with its own first block and preserves the microphone clock', () => {
  let timed = false;
  const output = [];
  const push = untimedBlocks(block => output.push(block), () => timed);
  push(packet(0, 1, 2, 3, 3, 4, 5, 6));
  timed = true;
  const run = packet(6, 6, 7, 8, 7, 8, 7, 8);
  push(run);
  timed = false;
  const resume = packet(8, 9, 10, 11, 12, 13, 14, 15);
  push(resume);
  assert.deepEqual(output, [run, resume]);
});

test('a repeating digital input cannot indefinitely block mic delivery', () => {
  const out = [];
  const push = untimedBlocks(b => out.push(b), () => false);
  const tone = packet(4, 4, 4, 4, 4, 4, 4, 4);
  for (let i = 0; i < 8; i++) push(tone);
  assert.deepEqual(out, Array(7).fill(tone));
});
