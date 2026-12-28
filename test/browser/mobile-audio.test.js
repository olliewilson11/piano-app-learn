import test from 'node:test';
import assert from 'node:assert/strict';
import { withPage } from '../helpers/browser.js';

const tap = (page, name) => page.getByRole('button', { name, exact: true }).tap();

async function openOnPhone(page, baseUrl) {
  page.setDefaultTimeout(10000);
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'audioSession', { value: { type: 'auto' } });
    // The live context never starts, even after a tap.
    window.AudioContext = class extends AudioContext {
      get state() {
        return 'suspended';
      }
      resume() {
        return new Promise(() => {});
      }
    };
    window.clips = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () {
      window.audio = this;
      if (window.blockNext) {
        window.blockNext = false;
        return Promise.reject(new DOMException('Tap required', 'NotAllowedError'));
      }
      const url = this.src;
      const playing = play.call(this);
      playing
        .then(async () => {
          if (url !== this.src) return;
          const bytes = await (await fetch(url)).arrayBuffer();
          const data = new Int16Array(bytes, 44);
          // Exclude the silent clip used to unlock Safari and record actual starts.
          if (data.some((n) => Math.abs(n) > 100))
            clips.push({ audio: this, data, seconds: data.length / 24000 });
        })
        .catch(() => {});
      return playing;
    };
  });
  await page.goto(baseUrl + '/?test');
  await tap(page, 'Songs');
}

async function checkMusic(page) {
  await page.waitForFunction(() => window.audio?.currentTime > 0.15 && !audio.paused);
  const peak = await page.evaluate(async () => {
    const bytes = await (await fetch(audio.src)).arrayBuffer();
    const pcm = new Int16Array(bytes, 44);
    return Math.max(...pcm.subarray(0, 20000).map(Math.abs));
  });
  assert.ok(peak > 100, 'the recording contains notes beyond the silent unlock tap');
  assert.equal(await page.evaluate(() => navigator.audioSession.type), 'playback');
}

test('Preview and both Listen buttons play on a phone with stalled Web Audio and missing samples', async () => {
  await withPage(
    async (page, baseUrl, errors) => {
      await page.route('**/samples/*.mp3', () => {});
      await openOnPhone(page, baseUrl);
      await tap(page, 'Preview Neon Tide');
      await checkMusic(page);
      await tap(page, 'Preview Neon Tide');
      await page.waitForFunction(() => audio.paused && !audio.src);
      await tap(page, 'Practice Ode to Joy');
      await tap(page, 'Listen');
      await checkMusic(page);
      await tap(page, 'Stop');
      await page.waitForFunction(() => audio.paused && !audio.src);
      await tap(page, 'Listen');
      await checkMusic(page);
      await tap(page, 'Stop');
      await page.waitForFunction(() => audio.paused && !audio.src);
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('after Safari blocks a new source, the user can cancel or start the piano with a fresh tap', async () => {
  await withPage(
    async (page, baseUrl, errors) => {
      await openOnPhone(page, baseUrl);
      await tap(page, 'Preview Neon Tide');
      await checkMusic(page);
      await tap(page, 'Preview Neon Tide');
      await page.evaluate(() => {
        window.blockNext = true;
      });
      await tap(page, 'Practice Ode to Joy');
      await tap(page, 'Listen');
      await tap(page, 'Cancel');
      await page.waitForFunction(() => audio.paused && !audio.src);
      await page.evaluate(() => {
        window.blockNext = true;
      });
      await tap(page, 'Listen');
      await tap(page, 'Play sound');
      await checkMusic(page);
      await tap(page, 'Stop');
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('the score follows the media clock across a long piece and returns to rest at the end', async () => {
  await withPage(
    async (page, baseUrl, errors) => {
      await openOnPhone(page, baseUrl);
      await page.evaluate(async () => {
        const { primePlayback, playSteps } = await import('/js/audio/playback.js');
        primePlayback();
        const steps = [0, 89, 90, 90.5].map((t) => ({ t: t / 4, notes: [{ midi: 60, duration: 0.25 }] }));
        window.markers = [];
        playSteps(steps, { bpm: 60, onStep: (step) => markers.push(step.t * 4) }).then(() => {
          window.finished = true;
        });
      });
      await checkMusic(page);
      assert.deepEqual(await page.evaluate(() => markers), [0]);
      await page.evaluate(() => {
        audio.currentTime = 89.8;
      });
      await page.waitForFunction(() => window.finished);
      assert.deepEqual(await page.evaluate(() => markers), [0, 89, 90, 90.5]);
      assert.equal(await page.evaluate(() => audio.paused && !audio.src), true);
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

async function hear(page, name) {
  const before = await page.evaluate(() => clips.length);
  await tap(page, name);
  await page.waitForFunction((n) => clips.length > n, before);
  return page.evaluate(() => clips.at(-1).seconds);
}

test('Theory plays every key, including after a correct answer, and plays answers, chords and intervals', async () => {
  await withPage(
    async (page, url, errors) => {
      await page.route('**/samples/*.mp3', (route) => route.abort());
      await openOnPhone(page, url);
      await tap(page, 'Home');
      await tap(page, 'Learn');
      await tap(page, 'Theory');
      await hear(page, 'C4');
      await tap(page, 'Next question');
      await hear(page, 'E4');
      await hear(page, 'F4');
      await page.getByText('Correct · E4', { exact: true }).waitFor();
      await hear(page, 'Hear answer');
      // The fallback tone and the answer must both be E4, even with no samples.
      const pitches = await page.evaluate(() =>
        clips.map(({ data }) => {
          let crossings = 0;
          for (let i = 1; i < 4800; i++) if (data[i - 1] <= 0 && data[i] > 0) crossings++;
          return crossings * 5;
        }),
      );
      assert.deepEqual(
        pitches.map((f) => Math.round(69 + 12 * Math.log2(f / 440))),
        [60, 64, 65, 64],
      );
      await tap(page, 'Next question');
      await page.getByText('Question 3 of 7 · 2 correct first try').waitFor();
      const topic = page.getByLabel('Theory topic');
      await topic.selectOption('Chords');
      assert.ok((await hear(page, 'Hear answer')) > 1.6);
      await topic.selectOption('Intervals');
      await hear(page, 'Hear answer');
      await topic.selectOption('Ear training');
      assert.ok((await hear(page, 'Hear interval')) > 1);
      await hear(page, 'D4');
      await tap(page, 'Home');
      assert.equal(await page.evaluate(() => clips.every((c) => c.audio.paused)), true);
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('touch keyboard can hold a chord, release one key, and recover from a blocked tap', async () => {
  await withPage(
    async (page, url, errors) => {
      await openOnPhone(page, url);
      await tap(page, 'Learn');
      await tap(page, 'Theory');
      await hear(page, 'C4');
      await page.waitForFunction(() => clips[0].audio.paused);
      // Exercise independent voices without relying on a standalone keyboard screen.
      await page.evaluate(async () => {
        const { playKey, stopPlayback } = await import('/js/audio/playback.js');
        window.blockNext = true;
        const key = document.createElement('button');
        window.release = [60, 64, 67].map((n) => playKey(n, 95, { key }));
        // A blocked pointer-down is retried on the completed tap.
        setTimeout(() => key.click(), 20);
        window.stopVoices = stopPlayback;
      });
      await page.waitForFunction(() => clips.filter((c) => !c.audio.paused).length === 3);
      await page.evaluate(() => release[1]());
      await page.waitForFunction(() => clips.filter((c) => !c.audio.paused).length === 2);
      await page.evaluate(() => stopVoices());
      assert.equal(await page.evaluate(() => clips.every((c) => c.audio.paused)), true);
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('practice keyboard, Hear note, Echo and timed metronome play through the phone speaker route', async () => {
  await withPage(
    async (page, url, errors) => {
      await openOnPhone(page, url);
      await tap(page, 'Practice Ode to Joy');
      await page.locator('.study-panel').locator('.chapter button').nth(3).tap();
      await tap(page, 'Start with screen keys');
      await hear(page, 'C3');
      await hear(page, 'E4');
      await hear(page, 'Hear note');
      await page.getByRole('button', { name: 'Listen', exact: true }).waitFor();
      const mode = page.getByLabel('Practice mode');
      const before = await page.evaluate(() => clips.length);
      await mode.selectOption('Echo');
      await page.waitForFunction((n) => clips.length > n, before);
      await tap(page, 'Stop');
      await mode.selectOption('Follow along');
      assert.ok((await hear(page, 'Start run')) < 0.1);
      await page.waitForFunction(() => clips.filter((c) => c.seconds < 0.1).length >= 2);
      await tap(page, 'End run');
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('iPhone lessons and sound check use live audio and remember the alternative across screens', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(7000);
      await page.addInitScript(() => {
        window.probes = [];
        const connect = AudioNode.prototype.connect;
        AudioNode.prototype.connect = function (target, ...args) {
          if (this.context instanceof AudioContext && target === this.context.destination) {
            const probe = this.context.createAnalyser();
            connect.call(this, probe);
            probes.push(probe);
          }
          return connect.call(this, target, ...args);
        };
        window.signal = () =>
          probes.some((probe) => {
            const data = new Float32Array(probe.fftSize);
            probe.getFloatTimeDomainData(data);
            return data.some((n) => Math.abs(n) > 0.002);
          });
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          window.lastAudio = this;
          return play.call(this);
        };
      });
      await page.goto(url + '/?test#piano-year');
      await page.getByText(/Frère Jacques · 40 BPM/).waitFor();
      await tap(page, 'Start lesson');
      const lesson = page.locator('.first-studio');
      const hearDirect = async (name) => {
        await page.evaluate(() => {
          probes = [];
        });
        await lesson.getByRole('button', { name, exact: true }).tap();
        await page.waitForFunction(() => signal());
      };
      await hearDirect('C4');
      await tap(page, 'Try it');
      await hearDirect('Show me');
      await page.waitForFunction(() => !document.querySelector('.first-stage .year-row button').disabled);
      await hearDirect('C4');
      await hearDirect('Hear my take');
      await hearDirect('Sound check');
      await tap(page, 'Try media audio');
      await page.waitForFunction(() => lastAudio?.currentTime > 0.15 && !lastAudio.paused);
      await page.reload();
      await tap(page, 'Learn');
      await tap(page, 'Theory');
      await tap(page, 'C4');
      await page.waitForFunction(() => lastAudio?.currentTime > 0.08 && !lastAudio.paused);
      await tap(page, 'Sound check');
      await tap(page, 'Try direct audio');
      await page.waitForFunction(() => signal());
      await tap(page, 'Done');
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('a running but silent keyboard switches the whole session to media without saving a preference', async () => {
  await withPage(
    async (page, url, errors) => {
      page.setDefaultTimeout(8000);
      await page.addInitScript(() => {
        // Suppress the live piano, leaving the real clock and offline renderer intact.
        window.silent = true;
        const connect = AudioNode.prototype.connect;
        AudioNode.prototype.connect = function (target, ...args) {
          if (window.silent && this.context instanceof AudioContext &&
              (this instanceof OscillatorNode || this instanceof AudioBufferSourceNode)) return target;
          return connect.call(this, target, ...args);
        };
        const play = HTMLMediaElement.prototype.play;
        HTMLMediaElement.prototype.play = function () {
          window.audio = this;
          return play.call(this);
        };
      });
      await page.goto(url + '/?test');
      await tap(page, 'Learn');
      await tap(page, 'Theory');
      await tap(page, 'C4');
      await page.waitForFunction(() => window.audio?.currentTime > 0.1 && !audio.paused);
      await page.evaluate(() => {
        window.silent = false;
        window.audio = null;
      });
      await tap(page, 'Hear answer');
      await page.waitForFunction(() => window.audio?.currentTime > 0.1 && !audio.paused);
      await tap(page, 'Sound check');
      await page.getByText(/Media audio selected/).waitFor();
      assert.equal(await page.evaluate(() => localStorage.getItem('piano-audio-output')), null);
      assert.deepEqual(errors, []);
    },
    { mobile: true },
  );
});

test('an interrupted song continues on media from its position, with one marker per note', async () => {
  await withPage(async (page, url, errors) => {
    await page.goto(url + '/test/fixtures/page.html');
    const result = await page.evaluate(async () => {
      window.AudioContext = class extends AudioContext {
        constructor() {
          super();
          window.live = this;
        }
      };
      let seconds;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        this.addEventListener('playing', () => { seconds = this.duration; });
        return play.call(this);
      };
      const { playSteps, mediaSelected } = await import('/js/audio/playback.js');
      const markers = [];
      const notes = [0, 1, 2, 3].map((i) => ({ i, t: i / 4, notes: [{ midi: 60 + i }] }));
      await playSteps(notes, {
        bpm: 120,
        onStep({ i }) {
          markers.push(i);
          if (i === 1) live.suspend();
        },
      });
      return { markers, seconds, media: mediaSelected() };
    });
    assert.deepEqual(result.markers, [0, 1, 2, 3]);
    assert.ok(result.seconds > 1.25 && result.seconds < 1.75, result.seconds);
    assert.equal(result.media, true);
    assert.deepEqual(errors, []);
  });
});

test('a frozen clock recovers notes and clicks, but stopping cancels pending retries', async () => {
  await withPage(async (page, url, errors) => {
    await page.goto(url + '/test/fixtures/page.html');
    const result = await page.evaluate(async () => {
      window.AudioContext = class extends AudioContext {
        get currentTime() { return 0; }
        get state() { return 'running'; }
      };
      let plays = 0;
      const play = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        plays++;
        return play.call(this);
      };
      const { playSteps, tapPiano, stopPlayback, tick, selectMedia } = await import('/js/audio/playback.js');
      const wait = () => new Promise((resolve) => setTimeout(resolve, 250));
      const steps = [{ t: 0, notes: [{ midi: 60 }] }];
      const cancelled = playSteps(steps);
      tapPiano(60);
      stopPlayback();
      await cancelled;
      await wait();
      const stopped = plays;
      await playSteps(steps, { bpm: 180 });
      const song = plays;
      selectMedia(false);
      tick();
      await wait();
      const clicks = plays;
      selectMedia(false);
      tapPiano(60);
      await wait();
      return [stopped, song, clicks, plays];
    });
    assert.deepEqual(result, [0, 1, 2, 3]);
    assert.deepEqual(errors, []);
  });
});

test('silent direct playback replays the first note on media and keeps the score in order', async () => {
  await withPage(async (page, url, errors) => {
    await page.goto(url + '/test/fixtures/page.html');
    const result = await page.evaluate(async () => {
      // The renderer accepts the notes, but its live output contains only zeros.
      const start = OscillatorNode.prototype.start;
      OscillatorNode.prototype.start = function (...args) {
        if (this.context instanceof OfflineAudioContext) return start.apply(this, args);
      };
      const { playSteps, mediaSelected } = await import('/js/audio/playback.js');
      const markers = [];
      const steps = [0, 1, 2].map((i) => ({ i, t: i / 4, notes: [{ midi: 60 + i }] }));
      await playSteps(steps, { bpm: 180, onStep: ({ i }) => markers.push(i) });
      return { markers, media: mediaSelected() };
    });
    assert.deepEqual(result, { markers: [0, 1, 2], media: true });
    assert.deepEqual(errors, []);
  });
});

test('a delayed keyboard check still hears the original attack and retries only silence', async () => {
  await withPage(async (page, url, errors) => {
    await page.goto(url + '/test/fixtures/page.html');
    const result = await page.evaluate(async () => {
      const { tapPiano, primePlayback, mediaSelected, stopPlayback } = await import('/js/audio/playback.js');
      primePlayback();
      const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
      await delay(120);
      const connect = AudioNode.prototype.connect;
      const states = [];
      for (const mute of [false, true]) {
        if (mute) AudioNode.prototype.connect = function (target, ...args) {
          if (this instanceof OscillatorNode || this instanceof AudioBufferSourceNode) return target;
          return connect.call(this, target, ...args);
        };
        tapPiano(60);
        // Simulate a late UI timer without blocking the actual audio clock.
        const start = performance.now();
        while (performance.now() - start < 260) {}
        await delay(180);
        states.push(mediaSelected());
        stopPlayback();
      }
      AudioNode.prototype.connect = connect;
      return states;
    });
    assert.deepEqual(result, [false, true]);
    assert.deepEqual(errors, []);
  });
});
