// Drive the real audio worklet without opening a hardware microphone.
// Use only the app's existing isolated key samples. Never connect a speaker.
export async function virtualPiano(page, url) {
  await page.goto(url);
  await page.evaluate(async () => {
    window.tracks = [];
    const audio = new AudioContext();
    const clips = {};
    for (const [midi, name] of [[60, 'C4'], [63, 'Ds4'], [66, 'Fs4'], [69, 'A4'], [72, 'C5'], [75, 'Ds5']]) {
      const data = await (await fetch('samples/' + name + '.mp3')).arrayBuffer();
      clips[midi] = await audio.decodeAudioData(data);
    }
    let input;
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => {
      await audio.resume();
      input = audio.createMediaStreamDestination();
      window.tracks.push(input.stream.getAudioTracks()[0]);
      return input.stream;
    } } });
    window.hit = notes => {
      const at = audio.currentTime + .07;
      for (const midi of notes) {
        const anchor = Math.round(midi / 3) * 3;
        const key = audio.createBufferSource();
        key.buffer = clips[anchor];
        key.playbackRate.value = 432 / 440 * 2 ** ((midi - anchor) / 12);
        const gain = audio.createGain();
        gain.gain.value = .3;
        key.connect(gain).connect(input);
        key.start(at);
        key.stop(at + .83);
      }
    };
  });
}
