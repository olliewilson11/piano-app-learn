# Piano practice

A practice app for the piano. It shows real sheet music, listens through the microphone and marks each note right or wrong as it is played.

The library has 44 pieces and 80 playable scores, counting the three versions of each of the 18 carols. Combine difficulty and genre filters with a title or composer search. Use the heart to save a favourite, or add a MusicXML file from your device. Favourites, imports, practice settings and clean bars stay in this browser.

## Practising a song

1. Open a piece. Start with **Right** to learn the melody. Choose **Listen** to hear the selected hand at the tempo shown, or **Hear note** to hear only the next step. Stop playback to return to your place.
2. Choose **Allow microphone** and keep quiet during room measurement. For touch input without microphone access, open **Coach** and enable **Practice keyboard**. Tap each note of a chord in any order. When using the mic, the keyboard shows the targets and its touch input is disabled.
3. **Coach** can show the next notes or reveal them after a mistake. **Explain mistakes** suggests a direction when there is exactly one wrong note and one missing note. **Repeat tricky bars** starts a loop after two mistakes on the same step. Tap a bar to start a loop manually. Play three clean passes or choose **Stop loop** to move on.
4. If the piano uses a different concert pitch, set **Piano tuning** in **Coach**. It changes the microphone reference and the playback pitch together.

Practice waits for pitches. It does not assess timing or fingering. Low notes below C3 and notes masked by overtones may be marked grey and accepted without verification. On a noisy day use **Re-measure room** while the mic is active.

## Running it

It is a static site with no build step. Serve the repository root over HTTPS (the microphone needs it) and open `index.html`.
On a phone, add it to the home screen. After one visit with a connection it also opens without one.

**Microphone check** shows what the phone hears. Recording a ten-second diagnostic clip is optional. The app shell, cover art, samples and starter score are cached on installation. Other scores become available offline once opened.

## Where things are

| Folder | What is in it |
| --- | --- |
| `js/listen/` | The listener: Fourier maths, the check of one step, strike detection over the live stream, the microphone |
| `js/practice/` | Wait-mode practice: which step is next, which hand, looping a bar |
| `js/score/` | Steps from the notation file, and drawing and colouring the music |
| `js/audio/`, `js/store/`, `js/ui/` | Playback, storage on the device, the screens |
| `pieces/` | The built-in piece: the "Ode to Joy" melody in an arrangement written for this app |
| `pieces/library/` | The library: Christmas carols in three steps each, classics and short teaching arrangements. `pieces/library/README.md` says where every file comes from |
| `tools/melodies.mjs` | Rebuilds the 22 short scores and their catalogue with `node tools/melodies.mjs` |
| `tools/carols/` | Builds the carols from their sources: `node tools/carols/build.mjs` |
| `docs/` | The design, the build plan, the calls made during the build and the acceptance checks |

## Tests

```
npm install
npm test               # listener and practice logic, in Node
npm run test:browser   # drawing, storage, microphone and screens, in the installed Chrome
```

Tests that replay recordings of a real piano look for them in `test/local/`, which is not committed. They are skipped when the recordings are absent.

## Third-party music

- The carols are set from [A Collection of Christmas Carols](https://github.com/bbloomf/christmas-carols), edited by Benjamin Bloomfield, who gives it to the public domain. The sources used are in `tools/carols/sources/`.
- The three classics are files from [MuseTrainer's library](https://github.com/musetrainer/library). Each says in its own rights line that it is in the public domain.

## Third-party code

- [OpenSheetMusicDisplay](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay) 3.0.0, BSD-3-Clause, vendored in `vendor/`. Its licence is in `vendor/LICENSE-opensheetmusicdisplay.txt`.


## Audio and artwork

- The 16 local MP3 samples are from **Salamander Grand Piano** by Alexander Holm, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), from the [Tone.js MP3 distribution](https://tonejs.github.io/audio/salamander/). The player chooses the closest sampled pitch, adjusts its playback rate and releases it at the written duration. A synthesizer covers unavailable samples.
- Inter by the Inter Project Authors is bundled as a Latin variable font under the SIL Open Font License. See `vendor/LICENSE-inter.txt`.
- Cover illustrations and the banner were generated for this app.
