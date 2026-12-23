# Practice Player First Build Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A web app, added to an iPhone or iPad home screen, that loads one piece from a notation file, shows it as sheet music, listens through the microphone and marks each note right or wrong in wait mode.

**Architecture:** A static site with no build step: plain ES modules served from the repository root. The listening logic is pure JavaScript that takes blocks of samples, so Node can test it with recorded audio. Everything that needs a browser (drawing the music, the microphone, storage) is a thin layer tested in headless Chrome.

**Tech Stack:** OpenSheetMusicDisplay 3.0.0 (BSD-3-Clause, vendored) for parsing and drawing MusicXML. Web Audio (AudioWorklet) for the microphone and playback. IndexedDB for storage. Node 22 `node --test` for unit tests. `playwright-core` driving the installed Chrome for browser tests. GitHub Pages for hosting.

**Spec:** `docs/superpowers/specs/2026-12-18-practice-player-first-build-design.md` (copy of the design doc "Piano practice app: design for the first build").

## In plain words

1. Set up the project and its tests.
2. Build the listener in three layers: the Fourier maths, the check of one step, the live stream.
3. Build the practice logic: which step is next, which hand, looping a bar.
4. Draw the music and colour the notes.
5. Add storage, the microphone, playback and the screens.
6. Add the starter piece and the home-screen install.
7. Publish it, then test it on the real piano.

The owner does two things: creates an empty GitHub repository at the start of task 12, and runs the four checks on the piano at the end.

## Global Constraints

- Real sheet music only. No tabs, no falling notes.
- Note colours: right `#1f6feb` (blue), wrong `#d1242f` (red), taken on trust `#8b949e` (grey), other hand `#c9d1d9`.
- The notes on screen are exactly the notes in the file: every note the app expects comes from OpenSheetMusicDisplay's parse of the file. No second parser.
- A note is never marked red when the microphone cannot check it: a note 12, 19, 24, 28 or 31 semitones above another note sounding in the same step, or any note below MIDI 48 (the C below middle C).
- A "right" verdict arrives within about 0.25 s of the strike. A "wrong" verdict within about 0.35 s.
- The app never judges while it is playing sound. The microphone is closed during playback.
- Wait mode only. No tempo, no timing marks.
- Everything is stored on the device. No account, no network calls after load.
- Target: Safari on iOS and iPadOS 16.4 or later, also as a home-screen app.
- All paths are relative, because the site is served from a sub-path.
- Third-party code: OpenSheetMusicDisplay 3.0.0 only, vendored in `vendor/`.
- Own name, look and content. The only built-in piece is an original arrangement of a public-domain melody.
- The optional WAV files referenced below have no verified attribution. Git ignores `test/local/`. The current suite also renders these sequences from the bundled piano samples.

## Review Focus

1. **Rolled or uneven chords:** notes of one step arriving up to 150 ms apart count as right, never red. Test in task 4.
2. **Notes still ringing from the previous step:** a held or pedalled note is not reported as a wrong note for the next step. Test in task 4.
3. **Files the build does not fully support** (compressed `.mxl`, grace notes, repeats, more than two staves, a broken file): load without crashing, or show a plain message and keep the library intact. Test in task 6.
4. **Microphone refused or lost:** a clear prompt with a retry button, never a dead screen. Test in task 8.
5. **Noise with no playing:** a cough, a key release or steady hum produces no verdict at all. Test in task 4.

---

## File Structure

| File | Responsibility |
| --- | --- |
| `index.html`, `css/app.css` | Shell with four screens: home, library, player, diagnostics |
| `js/app.js` | Screen switching and wiring |
| `js/listen/fft.js` | Windowed, zero-padded magnitude spectrum |
| `js/listen/spectrum.js` | Peak picking, noise profile, level at a frequency |
| `js/listen/check.js` | Hidden notes and the verdict for one step |
| `js/listen/stream.js` | Strike detection and verdict timing over a stream of blocks |
| `js/listen/mic.js`, `js/listen/mic-worklet.js` | Microphone capture into blocks |
| `js/practice/session.js` | Wait-mode state: next step, hand, looping, clean bars |
| `js/score/model.js` | Steps from OpenSheetMusicDisplay's cursor |
| `js/score/view.js` | Draw, colour, marker, scroll |
| `js/audio/playback.js` | Play steps back through the speaker |
| `js/store/db.js` | Pieces and progress in IndexedDB |
| `js/ui/home.js`, `library.js`, `player.js`, `diagnostics.js` | One file per screen |
| `pieces/starter.musicxml` | Built-in piece |
| `manifest.webmanifest`, `sw.js`, `icons/` | Home-screen install and offline use |
| `test/unit/`, `test/browser/`, `test/helpers/` | Tests |

Shared types, used by every task:

```js
// Step: one moment where notes are struck
// { index: number, bar: number, t: number,               // t = whole notes from the start
//   notes: Array<{ midi: number, staff: 0|1, key: string }>,   // struck here. staff 0 = right hand
//   sounding: number[] }                                  // MIDI still held from earlier steps
// Verdict: { verdict: 'right'|'wrong', missing: number[], wrong: number[], unchecked: number[] }
```

---

### Task 1: Scaffold and test harness

**Files:**
- Create: `package.json`, `README.md`, `index.html` (stub), `vendor/opensheetmusicdisplay.min.js`, `vendor/LICENSE-opensheetmusicdisplay.txt`
- Create: `test/helpers/wav.js`, `test/helpers/browser.js`
- Test: `test/unit/harness.test.js`, `test/browser/harness.test.js`

**Interfaces:**
- Produces: `readWav(path) -> { sampleRate: number, samples: Float32Array }` (PCM16, mono mixdown)
- Produces: `localRecording(name) -> string | null` (path in `test/local/`, or null so tests can `skip`)
- Produces: `withPage(fn, { fakeMicWav? }) -> Promise<void>` starts a static server on the repo root, launches Chrome via `playwright-core` (`channel: 'chrome'`, `--no-sandbox`, plus `--use-fake-ui-for-media-stream --use-fake-device-for-media-stream --use-file-for-fake-audio-capture=<wav>` when `fakeMicWav` is set) and calls `fn(page, baseUrl)`

- [ ] **Step 1:** `package.json` with `"type": "module"`, scripts `"test": "node --test test/unit"`, `"test:browser": "node --test test/browser"`, devDependencies `playwright-core`, `opensheetmusicdisplay@3.0.0`. Copy `node_modules/opensheetmusicdisplay/build/opensheetmusicdisplay.min.js` and its `LICENSE` into `vendor/`.
- [ ] **Step 2:** Write the failing tests: `readWav` on a WAV the test writes itself (1 s of 440 Hz at 44100 Hz) returns `sampleRate === 44100` and `samples.length === 44100`. `withPage` loads `index.html` and `await page.title()` is `'Piano practice'`.
- [ ] **Step 3:** Run `npm test && npm run test:browser`. Expected: FAIL (helpers missing).
- [ ] **Step 4:** Implement the helpers and the stub page.
- [ ] **Step 5:** Run both. Expected: PASS.
- [ ] **Step 6:** Commit `scaffold project and test harness`.

### Task 2: Spectrum and peaks

**Files:**
- Create: `js/listen/fft.js`, `js/listen/spectrum.js`
- Test: `test/unit/spectrum.test.js`

**Interfaces:**
- Produces: `fftMag(samples: Float32Array, nfft: number) -> Float32Array` Blackman window, zero-padded to `nfft` (power of two), length `nfft/2 + 1`, scaled so a steady tone of amplitude A peaks at A
- Produces: `spectrum(samples, sampleRate, pad = 8) -> { mag: Float32Array, binHz: number }`
- Produces: `pickPeaks(spec, noise = null, { relFloorDb = -40, fmin = 70, fmax = 5000 } = {}) -> { peaks: Array<{ f: number, a: number }>, top: number }` local maxima above `max(top * 10^(relFloorDb/20), noise * 10^(12/20))`, parabolic interpolation on log magnitude, then drop any peak more than 24 dB below a stronger peak within 1.6 semitones
- Produces: `levelAt(spec, f, cents = 25) -> number`, `noiseProfile(frames: Float32Array[], sampleRate, pad = 8) -> Float32Array` (per-bin maximum)

- [ ] **Step 1:** Write the failing tests on synthetic sound at 48000 Hz:
  - 6672 samples (139 ms) of 440 Hz, amplitude 0.5: one peak, `|f - 440| < 1`, `|20*log10(a/0.5)| < 0.5`.
  - 262 Hz plus 330 Hz, equal amplitude, 139 ms: two peaks within 2 Hz of each.
  - 440 Hz at 1.0 plus 452 Hz at 0.02: the weak peak is dropped (skirt rule).
  - With a noise profile equal to the tone's own spectrum: no peaks.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement. Radix-2 FFT on `Float32Array`. No dependencies.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `add spectrum and peak picking`.

### Task 3: Check one step

**Files:**
- Create: `js/listen/check.js`
- Test: `test/unit/check.test.js`, `test/unit/check.recordings.test.js`

**Interfaces:**
- Consumes: `spectrum`, `pickPeaks`, `levelAt` (task 2)
- Produces: `hiddenNotes(expected: number[], sounding: number[] = []) -> Set<number>` members of `expected` that sit 12, 19, 24, 28 or 31 semitones above another member of `expected` or `sounding`, plus any member below 48
- Produces: `checkStep({ now, pre = null, later = null, noise = null }, expected: number[], { tuneCents = 0, sounding = [] } = {}) -> Verdict | null` where `now`, `pre`, `later` are `spectrum()` results

Rules for `checkStep`, in this order:
1. `null` when the loudest peak in `now` is less than 20 dB above the loudest value of `noise`, or (when `pre` is given) no peak in `now` is 6 dB above `levelAt(pre, f)`.
2. `unchecked = hiddenNotes(expected, sounding)`.
3. `missing` = expected notes outside `unchecked` with no peak within 30 cents at or above -30 dB relative to `top`.
4. `wrong` = rounded MIDI of each peak at or above -15 dB relative to `top` that is not within `-30 .. 30 + 0.5*h*h` cents of harmonic `h` (1 to 12) of any expected or sounding note, that rose 6 dB over `pre` (when given) and did not fall more than 6 dB in `later` (when given).
5. `verdict` is `'right'` when both lists are empty, else `'wrong'`.

- [ ] **Step 1:** Write the failing unit tests:
  - `hiddenNotes([48, 60, 64, 67])` is `{60, 67}`. `hiddenNotes([60, 64, 67, 72])` is `{72}`. `hiddenNotes([45, 64])` is `{45}`. `hiddenNotes([64], [45])` is `{}` and `hiddenNotes([57], [45])` is `{57}`.
  - Synthetic C4+E4+G4 (each with 4 harmonics): expected `[60, 64, 67]` gives `'right'`. Expected `[60, 63, 67]` gives `'wrong'` with `missing` `[63]` and `wrong` `[64]`.
  - Silence gives `null`.
- [ ] **Step 2:** Write the failing recording tests (each `skip`s when `localRecording()` is null). Slice: 139 ms starting 60 ms after the strike, `pre` = 139 ms ending 20 ms before it, `later` = same length 120 ms after `now`, `noise` from 0.25 s to 1.5 s.
  - `rec1.wav` strikes at 1.70, 5.32, 9.39, 14.27, 17.62 s with `[60,64,67]`, `[67,71,74]`, `[71,74,78]`, `[53,59,62,65]`, `[55,59,64]`: all five `'right'`.
  - `rec3.wav` strikes at 5.27, 9.51, 16.38, 20.44, 30.19, 34.13, 55.05, 59.80 s with `[60,64,67]`, `[60,64,67,72]`, `[55,59,64]`, `[55,59,64,67]`, `[53,59,62]`, `[53,59,62,65]`, `[48,60,64,67]`, `[48,64,67]`: all eight `'right'`.
  - For every chord above, every variant with one note moved by -2, -1, +1 or +2 semitones (skipping moves onto another chord note or onto a hidden position): at least 95% are not `'right'`.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run `npm test`. Expected: PASS.
- [ ] **Step 6:** Commit `add step check with hidden-note rule`.

### Task 4: Live stream listener

**Files:**
- Create: `js/listen/stream.js`
- Test: `test/unit/stream.test.js`, `test/unit/stream.recordings.test.js`

**Interfaces:**
- Consumes: `spectrum`, `noiseProfile` (task 2), `checkStep` (task 3)
- Produces:

```js
export class StepListener {
  constructor({ sampleRate, tuneCents = 0 })
  calibrate(seconds = 1.0)            // the next `seconds` of pushed audio become the noise profile
  expect(step)                        // { notes: number[], sounding: number[] } or null to idle
  push(block: Float32Array)           // returns Array<{ type: 'strike', t } | ({ type: 'verdict', t } & Verdict)>
}
```

Timing, all relative to the strike time `s`:
- Strike detection: spectral flux of log magnitude between 80 and 6000 Hz on 2048-sample frames every 10 ms. A strike is a local maximum above `1.5 * median(last 0.4 s) + 0.08 * max(last 10 s)`, at least 120 ms after the previous one.
- First look: slice A = 139 ms from `s + 60 ms`, `pre` = 139 ms ending at `s - 20 ms`. `checkStep({ now: A, pre, noise }, ...)`. A `'right'` result is emitted at once. A `null` result ends the strike with no verdict.
- Second look, only when the first is `'wrong'`: slice B = 139 ms from `s + 200 ms`. `wrong` comes from `checkStep({ now: A, pre, later: B, noise }, ...)`. `missing` is the notes missing from both A and from `checkStep({ now: B, pre, noise }, ...)`. The verdict built from those two lists is final.
- One verdict at most per strike. No verdict while `expect(null)`.

- [ ] **Step 1:** Write the failing synthetic tests at 48000 Hz, pushing 1024-sample blocks:
  - 3 s of silence: no events.
  - Calibrate on 1 s of low noise, then a C4+E4+G4 burst at 2.0 s with `expect({ notes: [60,64,67], sounding: [] })`: one strike with `|t - 2.0| < 0.03`, one `'right'` verdict with `t < 2.26`.
  - Rolled chord (C4 at 2.00 s, E4 at 2.07 s, G4 at 2.15 s): exactly one verdict, `'right'`. (Review Focus 1)
  - C4 held from 2.0 s, then E4 struck at 2.6 s with `expect({ notes: [64], sounding: [60] })`: `'right'`, and with `sounding: []` the held C4 is still not in `wrong`. (Review Focus 2)
  - A 30 ms click of white noise at 2.0 s: no verdict. A steady 100 Hz hum throughout: no verdict. (Review Focus 5)
- [ ] **Step 2:** Write the failing recording tests (skip when missing). The test plays the session's part: it calls `expect` with the first chord and moves to the next chord on each `'right'`.
  - `rec1.wav` with the five chords of task 3: exactly five verdicts, all `'right'`.
  - `rec3.wav` with the eight held chords, then `[60,64,67]` and `[53,57,60]` alternating six times each: twenty `'right'` verdicts, in order, and the sequence finishes.
  - `rec3.wav` from 72 s expecting `[53,57,60]` first (the wrong chord): the first verdict is `'wrong'`.
- [ ] **Step 3:** Run `npm test`. Expected: FAIL.
- [ ] **Step 4:** Implement with a ring buffer of 2 s.
- [ ] **Step 5:** Run `npm test`. Expected: PASS.
- [ ] **Step 6:** Commit `add live step listener`.

### Task 5: Practice session

**Files:**
- Create: `js/practice/session.js`
- Test: `test/unit/session.test.js`

**Interfaces:**
- Consumes: `Step`, `Verdict` shapes
- Produces:

```js
export class Session {
  constructor(steps, { hand = 'both', cleanTarget = 3 } = {})
  get current()            // { index, notes: number[], sounding: number[] } for the listener, or null when finished
  setHand(hand)            // 'right' | 'left' | 'both'. Restarts at the first step of the current bar
  setLoop(bar)             // bar number or null
  onVerdict(verdict)       // -> { marks: Array<{ key, state: 'right'|'wrong'|'unchecked' }>, moved: boolean,
                           //      clearBar: number|null, loopCleared: boolean, finished: boolean }
  get cleanBars()          // number[] of bars passed with no 'wrong' verdict
}
```

Rules: `'right'` hand uses staff 0, `'left'` staff 1. Steps with no notes in the chosen hand are skipped, and the other hand's struck notes join `sounding`. On `'right'` every expected note is marked `'right'` or `'unchecked'` and the session moves on. On `'wrong'` the missing notes are marked `'wrong'` and the session stays. With a loop set, finishing the bar with no `'wrong'` adds one clean pass. Three in a row clear the loop. Otherwise the session returns to the bar's first step and sets `clearBar`.

- [ ] **Step 1:** Write the failing tests on a hand-made list of six steps over two bars: skip logic for each hand, marks on right and wrong, loop needing three clean passes, a wrong verdict resetting the count, `finished` after the last step, `cleanBars`.
- [ ] **Step 2:** Run `npm test`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm test`. Expected: PASS.
- [ ] **Step 5:** Commit `add wait-mode session`.

### Task 6: Score model and view

**Files:**
- Create: `js/score/model.js`, `js/score/view.js`
- Create: `test/fixtures/tie-and-rest.musicxml`, `test/fixtures/broken.musicxml` (`test/fixtures/two-hands.musicxml` exists)
- Test: `test/browser/score.test.js`

**Interfaces:**
- Produces: `buildSteps(osmd) -> { steps: Step[], handles: Map<string, GraphicalNote> }` Walks `osmd.cursor` from `reset()` until `Iterator.EndReached`. For each `CurrentVoiceEntries[].Notes[]`: skip when `isRest()`, `IsGraceNote`, or `NoteTie && NoteTie.StartNote !== note`. `midi = halfTone + 12`, `staff = Math.min(ParentStaff.idInMusicSheet, 1)`, `bar = Iterator.CurrentMeasureIndex`, `t = Iterator.CurrentSourceTimestamp.RealValue`, `key = index + ':' + position in step`. `sounding` = MIDI of earlier notes whose `t + Length.RealValue` is after this step's `t`. Positions with no struck notes produce no step. The handle is the entry of `osmd.cursor.GNotesUnderCursor()` whose `sourceNote` is the note.
- Produces:

```js
export class ScoreView {
  constructor(container)
  async load(source)        // string or Blob -> Step[]. Throws Error('unreadable') on a file OSMD rejects
  mark(key, state)          // 'right' | 'wrong' | 'unchecked' | 'none'
  clearBar(bar)
  showStep(index)           // moves the marker and keeps it in view
  setHand(hand)             // greys the other staff
  barAt(clientX, clientY)   // bar number under a tap, or null
}
```

OSMD options: `{ autoResize: false, backend: 'svg', drawTitle: false, drawPartNames: false, renderSingleHorizontalStaffline: true, followCursor: true }`. Colouring sets `fill` and `stroke` on every `path` inside `handle.getSVGGElement()`.

- [ ] **Step 1:** Write the failing browser tests:
  - `two-hands.musicxml`: 19 steps. Step 0 has MIDI `[65, 71, 74]` on staff 0 and `[49, 60]` on staff 1. Step 1 has `[71]` and `[54]`.
  - `tie-and-rest.musicxml` (C4 half note tied to a C4 quarter, then a rest, then a grace note D4 before E4): steps are `[60]` then `[64]`. The tied note and the grace note are not steps. (Review Focus 3)
  - After `mark(key, 'right')` every `path` in that note's group has `fill` `#1f6feb`. After `mark(key, 'none')` the original fill is back.
  - `showStep(5)` moves the cursor element's left edge to the right of its position at `showStep(0)`.
  - `broken.musicxml` rejects with `'unreadable'`, and a later `load` of a good file still works. (Review Focus 3)
  - A two-hands file wrapped as `.mxl` loads from a `Blob` with the same 19 steps. (Review Focus 3)
- [ ] **Step 2:** Run `npm run test:browser`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `npm run test:browser`. Expected: PASS.
- [ ] **Step 5:** Commit `add score model and view`.

### Task 7: Storage

**Files:**
- Create: `js/store/db.js`
- Test: `test/browser/db.test.js`

**Interfaces:**
- Produces: `savePiece({ id, title, source: string | Blob }) -> Promise<void>`, `listPieces() -> Promise<Array<{ id, title }>>`, `getPiece(id) -> Promise<{ id, title, source }>`, `deletePiece(id)`, `saveProgress(id, { cleanBars: number[], hand })`, `getProgress(id) -> Promise<{ cleanBars, hand } | null>`. Database `piano-practice`, version 1, stores `pieces` and `progress`.

- [ ] **Step 1:** Write the failing browser tests: save two pieces and list them, read one back with identical text, progress round trip, `getProgress` of an unknown id is `null`, data survives a page reload.
- [ ] **Step 2:** Run `npm run test:browser`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `add piece and progress storage`.

### Task 8: Microphone and diagnostics

**Files:**
- Create: `js/listen/mic.js`, `js/listen/mic-worklet.js`, `js/ui/diagnostics.js`
- Test: `test/browser/mic.test.js`

**Interfaces:**
- Produces: `openMic() -> Promise<{ sampleRate: number, settings: object, onBlock(cb: (Float32Array) => void), close(): Promise<void> }>` Requests `{ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false } }`. Sets `navigator.audioSession.type = 'play-and-record'` when that API exists, and `'playback'` on `close()`. The worklet posts mono blocks of 1024 samples. Rejects with `Error('mic-denied')` or `Error('mic-unavailable')`.
- Produces: `mountDiagnostics(el)` showing sample rate, the track's settings, input level, the notes currently heard, and a button that records 10 s of raw input and offers it as `mic-test.wav` through a download link.

- [ ] **Step 1:** Write the failing browser tests with `fakeMicWav` (a WAV the test writes: 440 Hz):
  - `openMic()` resolves, `sampleRate` is 44100 or 48000, and 20 blocks of length 1024 arrive within 2 s with RMS above 0.01.
  - After `close()` no further blocks arrive and every track's `readyState` is `'ended'`.
  - With `getUserMedia` stubbed to reject `NotAllowedError`, `openMic()` rejects with `'mic-denied'`, and the diagnostics screen shows the text `Microphone access is off` with a `Try again` button. (Review Focus 4)
  - The recorded clip is a valid WAV of 10 s within 5%.
- [ ] **Step 2:** Run `npm run test:browser`. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `add microphone capture and diagnostics`.

### Task 9: Playback

**Files:**
- Create: `js/audio/playback.js`
- Test: `test/browser/playback.test.js`

**Interfaces:**
- Consumes: `Step`
- Produces: `playSteps(steps, { hand = 'both', bpm = 72 } = {}) -> Promise<void>` Each note is four harmonics with a 1.2 s exponential decay. Timing from `step.t` (whole notes) at `bpm` quarter notes a minute. Resolves 0.3 s after the last note starts. `stopPlayback()` ends it early.

- [ ] **Step 1:** Write the failing browser tests: two steps one quarter apart at 120 bpm resolve between 0.7 s and 1.2 s. `hand: 'right'` schedules only staff 0 notes (count oscillator starts through a test hook `playback._started`). `stopPlayback()` resolves the promise within 100 ms.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `add playback`.

### Task 10: Screens and wiring

**Files:**
- Modify: `index.html`
- Create: `css/app.css`, `js/app.js`, `js/ui/home.js`, `js/ui/library.js`, `js/ui/player.js`
- Test: `test/browser/app.test.js`, `test/browser/app.recordings.test.js`
- Create: `test/fixtures/chord-script.musicxml` (the eight held chords of `rec3.wav` as whole notes, then C and F chords alternating six times each as quarter notes)

**Interfaces:**
- Consumes: `ScoreView`, `Session`, `StepListener`, `openMic`, `playSteps`, storage functions
- Produces: `window.__test = { verdict(v) }` only when the URL has `?test=1`, to feed verdicts without a microphone

Behaviour:
- Home: buttons `Play music` and `Theory`. `Theory` is disabled and labelled `Coming later`. A small `Diagnostics` link opens the diagnostics screen.
- Player also has `Re-measure room`, which reruns `calibrate(1.0)` for when the phone has moved.
- Library: the starter piece, then saved pieces. `Add a piece` opens a file input accepting `.musicxml,.xml,.mxl`. A file that cannot be read shows `This file could not be read as sheet music` and adds nothing.
- Player: on first open, `Allow microphone`, then `Stay quiet for a moment` while `calibrate(1.0)` runs. Hand selector `Right`, `Left`, `Both`. `Listen` closes the microphone, plays the current bar, then reopens it. Tapping a bar sets the loop and shows `Loop: 0 of 3`. Each verdict goes to `Session.onVerdict`, its marks to `ScoreView.mark`, and the next `current` to `StepListener.expect`. A wrong verdict shows `Heard:` and the note names of `wrong`. Progress is saved after every bar. The screen is kept awake with `navigator.wakeLock` when available.

- [ ] **Step 1:** Write the failing browser tests with `?test=1`: home shows both buttons and `Theory` is disabled. Opening the starter shows the marker at step 0. A `'right'` verdict colours the first step blue and moves the marker. A `'wrong'` verdict with `missing` colours those notes red, shows `Heard:` and leaves the marker. Choosing `Left` greys staff 0. Tapping bar 2 then three clean passes shows `Loop: 3 of 3` and clears it. Adding `broken.musicxml` shows the message and the library still lists one piece. Reloading restores clean bars.
- [ ] **Step 2:** Write the failing recording test (skip when missing): with `fakeMicWav` = `rec3.wav` and `chord-script.musicxml` loaded, the marker reaches the last step within 95 s and no note is red.
- [ ] **Step 3:** Run `npm run test:browser`. Expected: FAIL.
- [ ] **Step 4:** Implement.
- [ ] **Step 5:** Run. Expected: PASS.
- [ ] **Step 6:** Commit `add screens and wire the player`.

### Task 11: Starter piece and home-screen install

**Files:**
- Create: `pieces/starter.musicxml`, `manifest.webmanifest`, `sw.js`, `icons/icon-180.png`, `icons/icon-512.png`
- Modify: `index.html` (manifest link, `apple-mobile-web-app-capable`, `apple-touch-icon`, service worker registration)
- Test: `test/browser/install.test.js`

Starter piece: the "Ode to Joy" melody (Beethoven, public domain), 8 bars in C major, 4/4, in an original two-hand arrangement. Right hand between C4 and G4. Left hand one half note at a time between C3 and G3, never below C3.

- [ ] **Step 1:** Write the failing browser tests: the starter loads with 8 bars, every right-hand MIDI between 60 and 67, every left-hand MIDI between 48 and 55. The manifest has `name` `Piano practice`, `display` `standalone` and `start_url` `./`. After one online load, a reload with the network offline still shows the home screen.
- [ ] **Step 2:** Run. Expected: FAIL.
- [ ] **Step 3:** Implement. The service worker caches the shell, `vendor/`, `js/`, `css/` and `pieces/` under a cache named with a version constant `v1`.
- [ ] **Step 4:** Run. Expected: PASS.
- [ ] **Step 5:** Commit `add starter piece and home-screen install`.

### Task 12: Publish and test on the piano

**Files:**
- Create: `docs/acceptance.md` (the four checks and their results)

- [ ] **Step 1 (owner):** Create an empty GitHub repository under `olliewilson11`. (Done: it is `piano-app-learn`.) Public, unless the account has a paid plan that allows Pages on private repositories.
- [ ] **Step 2:** Attach the repository to the session with push access, add it as `origin`, push `main`.
- [ ] **Step 3 (owner):** In the repository's Settings, Pages: deploy from branch `main`, folder `/`.
- [ ] **Step 4:** Confirm `https://olliewilson11.github.io/piano-app-learn/` serves the home screen, by opening it in the cloud browser or asking the owner.
- [ ] **Step 5 (owner):** Open the address in Safari on the iPhone or iPad, Share, Add to Home Screen. Open it from the home screen.
- [ ] **Step 6 (owner):** Run the four checks from the spec on the piano. On Diagnostics, record the 10 s clip while playing a C major chord and a C major scale, and send `mic-test.wav` back in chat.
- [ ] **Step 7:** Analyse the clip with the tools in `test/` and record the results in `docs/acceptance.md`. Any failed check becomes a new task before the next layer starts.
- [ ] **Step 8:** Commit `record acceptance results`.
