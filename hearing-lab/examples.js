export const chords = [
  { name: 'C major', notes: [48, 60, 64, 67] },
  { name: 'F major', notes: [41, 53, 57, 60] },
  { name: 'G major', notes: [43, 55, 59, 62] },
];

// Assemble three simultaneous bass + triad examples from the app's
// licensed piano samples. There is no playback or microphone access here.
export async function examples() {
  const sampleRate = 44100;
  const context = new OfflineAudioContext(1, sampleRate, sampleRate);
  const samples = new Map();
  const keys = [[45, 'A2'], [48, 'C3'], [54, 'Fs3'], [57, 'A3'], [60, 'C4'], [63, 'Ds4'], [66, 'Fs4']];
  await Promise.all(keys.map(async ([key, name]) => {
    const response = await fetch('../samples/' + name + '.mp3');
    if (!response.ok) throw new Error('Missing piano sample');
    const buffer = await context.decodeAudioData(await response.arrayBuffer());
    samples.set(key, buffer.getChannelData(0));
  }));
  return chords.map(({ notes }) => {
    const out = new Float32Array(sampleRate);
    for (const note of notes) {
      const [base] = keys.reduce((a, b) => Math.abs(note - a[0]) <= Math.abs(note - b[0]) ? a : b);
      const wave = samples.get(base);
      const speed = 2 ** ((note - base) / 12);
      for (let i = sampleRate / 4; i < out.length; i++) {
        const x = (i - sampleRate / 4) * speed, k = Math.floor(x);
        if (k + 1 >= wave.length) break;
        out[i] += (wave[k] + (wave[k + 1] - wave[k]) * (x - k)) / 4;
      }
    }
    return { sampleRate, notes, samples: out };
  });
}
