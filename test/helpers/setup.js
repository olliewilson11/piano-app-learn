// Drive the real audio worklet without opening a hardware microphone.
// Use only the app's existing isolated key samples. Never connect a speaker.
export async function virtualPiano(page, url) {
  await page.goto(url);
  await page.evaluate(async () => {
    window.tracks = [];
    const audio = new AudioContext();
    const clips = {};
    for (const [midi, name] of [[36, 'C2'], [45, 'A2'], [48, 'C3'], [51, 'Ds3'], [54, 'Fs3'], [57, 'A3'], [60, 'C4'], [63, 'Ds4'], [66, 'Fs4'], [69, 'A4'], [72, 'C5'], [75, 'Ds5']]) {
      const data = await (await fetch('samples/' + name + '.mp3')).arrayBuffer();
      clips[midi] = await audio.decodeAudioData(data);
    }
    // Use the worklet's clock for the notes. Streaming between two
    // independently scheduled audio contexts in a headless browser
    // can drop part of a key press. A real silent track still exercises
    // open, close and cancellation. mic.test.js covers stream transport.
    let input, stream;
    const createSource = AudioContext.prototype.createMediaStreamSource;
    AudioContext.prototype.createMediaStreamSource = function (media) {
      const source = createSource.call(this, media);
      if (media !== stream) return source;
      input = this.createGain();
      source.connect(input);
      return input;
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () => {
      await audio.resume();
      stream = audio.createMediaStreamDestination().stream;
      window.tracks.push(stream.getAudioTracks()[0]);
      return stream;
    } } });
    window.hit = (notes, balance) => {
      const context = input.context;
      const at = context.currentTime + .07;
      for (const midi of notes) {
        const anchor = Object.keys(clips).map(Number).sort((a, b) => Math.abs(a - midi) - Math.abs(b - midi))[0];
        const key = context.createBufferSource();
        key.buffer = clips[anchor];
        key.playbackRate.value = 432 / 440 * 2 ** ((midi - anchor) / 12);
        const gain = context.createGain();
        gain.gain.value = (balance === 'left' && midi >= 60) || (balance === 'right' && midi < 60) ? .125 : .3;
        key.connect(gain).connect(input);
        key.start(at);
        key.stop(at + .83);
      }
    };
  });
}
