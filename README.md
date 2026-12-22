# Piano practice

A practice app for the piano. It shows real sheet music, listens through the microphone and marks each note right or wrong as it is played.

The library has 147 songs and 24 technique exercises. There are 207 stored scores and 594 playable editions when generated variations are included. The 18 carols have three arranged levels and each other song has four. Combine difficulty and genre filters with a title or composer search. More filters lets you narrow this down by opening key signature, technique and written length in bars. Use the heart to save a favourite, or use Add a piece to import a MusicXML or MIDI file from your device. Favourites, imports, practice settings and clean bars stay in this browser.

## Piano year

Week one now includes [five guided beginner sessions](docs/piano-year.md#week-one-at-the-piano), each with five interactive skills, extra patterns based on mistakes and a song check.

[Start Piano year](https://olliewilson11.github.io/piano-app-learn/#piano-year) or choose **Courses → Start piano year**. The [52-week course](docs/piano-year.md) offers five sessions per week across four terms, starting from middle C. It combines 52 studies, ear patterns, sight-reading, tap-along rhythm practice, repertoire, recall and timed performances. The last three weeks present the library’s Intermediate editions of Paper Satellites, Für Elise · Theme and The Spa. Progress keeps year results separately from practice history and other courses, including a count of fully checked performances.

## Self-paced piano syllabus

Open **Courses → Start syllabus** for 48 guided lessons in 12 units. **All lessons** lets you choose a starting point. Each lesson has a warm-up, a concept check and three playable checkpoints. Learn the idea in one piece, transfer it to another, then return to the first score without prompts. The first two stages require 80% accuracy in Learn and the last requires 90%. Courses and Progress resume from this browser and suggest optional reviews after a week. The [syllabus guide](docs/syllabus.md) lists the sequence and musical goals.

Theory also suggests a specific song passage for each topic and reading skill. Some exercises transfer the pattern to a different key in the original score. The song course, syllabus and generated reading assessments track progress separately.

## Home

- **Courses** offers every song through Browse songs. Select an arrangement, press Preview for an opening excerpt or Teach me for short, score-derived lessons. The five featured courses have 27 separately written lessons across Ode to Joy, Twinkle Twinkle Little Star, Sakura Sakura, Silent Night and Für Elise. Each sets a hand, bar range and listening tempo. Play every step in Learn with at least 80% correct checked attempts to pass. Use MIDI or the practice keyboard when the microphone cannot verify a step. Next lesson opens the following section. Course checkpoints are separate from whole-piece progress.
- **Free play** opens the song library. Pick a song and arrangement, or choose **Keyboard** beside Favourites and My music for a sampled two-octave keyboard with octave shifts, MIDI input and common chord labels. Hold notes lets you build chords with one finger.
- **Theory** explains note names, interval spelling, triads, key signatures and listening with audible examples. Practise one octave up and down in all 12 keys with major, natural minor, harmonic minor and classical melodic minor scales or major and minor tonic arpeggios. The major forms link to the corresponding library scores. Progress shows first-try results by topic.
- **Theory → Sight-reading** generates fresh 4/4 passages for either hand or both. Scan the score, then use Start run in Performance to check pitch and timing. **Level guide** groups nine skills under the same four levels as the library, from Beginner through Easy and Intermediate to Advanced. Each skill has a concept question, a related scale and a reading target. Aim for 90% notes and 80% on beat in three different fully checked scores at or above the suggested tempo for the chosen hand setting. The targets use recent practice history and allow replays.
- **Practice** offers a daily clean-bar goal, warm-up, slower timing work, recent trouble spots and a new piece. Library and Progress remain in the header.

## Practising a song

Guided lessons open with instructions. Choose **Start** to dismiss them or **Start with mic** to begin room measurement. **Lesson** pauses checking while you read the instructions again. **Resume** keeps your place. On a phone in landscape, the lesson toolbar starts hidden. Tap **Controls** to show it or **Hide controls** to give the score more room.

1. Open a piece. Start with **Right** to learn the melody. Choose **Listen** to hear the selected hand at the tempo shown, or **Hear note** to hear only the next step. Stop playback to return to your place.
2. Choose **Allow microphone** and keep quiet during room measurement. For touch input without microphone access, open **Coach** and enable **Practice keyboard**. Tap each note of a chord in any order. When using the mic, the keyboard shows the targets and its touch input is disabled.
3. **Coach** can show the next notes or reveal them after a mistake. **Explain mistakes** suggests a direction when there is exactly one wrong note and one missing note. **Repeat tricky bars** starts a loop after two mistakes on the same step. Tap a bar to start a loop manually. Play three clean passes or choose **Stop loop** to move on.
4. If the piano uses a different concert pitch, set **Piano tuning** in **Coach**. It changes the microphone reference and the playback pitch together.

## Practice modes

Choose a mode in the blue strip below the music.

| Mode | How to play |
| --- | --- |
| Learn | Work note by note. Open Results after the last note. |
| Echo | Listen to a bar, then play it back. The microphone pauses during each demonstration. |
| Memory | Play with the notation hidden. Listen reveals the score during playback. |
| Smart | Start a three-pass loop on a difficult bar from a previous session for the selected hand. |
| Follow along | Choose a tempo and Start run. Play after the four-beat count-in. The marker moves continuously. Enable falling notes in Coach for a preview. |
| Performance | Play a timed run without note hints. Review the results, then select a bar to practise it. |

**Home** suggests what to play next and resumes an unfinished piece from its current bar or a course at the lesson level. **Practice** offers a warm-up and targets from past mistakes. **Progress** shows seven days of activity and filterable practice history, pitch misses, timing, scores and recurring trouble spots. The browser keeps up to 300 local summaries. Leaving a lesson saves attempted steps. Ending a timed run early discards it. No raw audio or MIDI data goes into the history.

## Inputs and scoring

- Connect a keyboard to the operating system by USB or Bluetooth and choose **Connect MIDI** in a Web MIDI browser. Note-on messages provide pitches and timestamps. Controller 64 shows sustain pedal state. A synthesizer on the instrument itself provides its sound.
- The microphone measures room noise at startup. Re-measure if the room changes. Coach can estimate tuning from a sustained A4 between 430 and 446 Hz and adjust strike sensitivity. The metronome is visual when the microphone is open to prevent the speakers triggering it. The microphone checks down to C2. In single-hand mode the other staff is pale grey. A pitch below C2 or masked by harmonics can stay grey in a verified chord. If no target can be verified, the marker waits and the bar cannot earn a clean pass. Fast attacks, pedal resonance and background noise can reduce reliability.
- Free-tempo lessons measure correct attempts. Timed runs compare played pitches with each expected attack and count extra pitches against accuracy. A chord has one onset. On-beat percentage counts strikes within a quarter beat of the written onset, capped at 150 ms. Steadiness uses the mean absolute relative error of consecutive inter-onset intervals and requires at least two intervals. Tempo is in quarter notes per minute. The first playable attack follows the count-in.
- The player does not grade finger choice, note release or dynamics. Finger numbers are guidance for Ode to Joy and the C major scale. Chord names cover common triads and seventh chords. The other Coach controls include score size, dark display, hand colours, note labels, fading hints and a tempo increase after clearing a loop.

## Practice editions

For the 12 contemporary originals, choose Pop and search for Neon Tide, Night Bus or After Hours. The full editions include syncopation, octave bass and layered hooks. To rebuild the original scores run `node tools/modern.mjs`, `python3 tools/score-facts.py`, then `npm run rights`.

Other than the three carol settings, each song keeps its original edition at its assigned level. The remaining levels are generated locally when selected. Beginner extracts a slower-moving top line. Easy adds one bass attack per measure. Intermediate alternates bass registers. Advanced adds octave chords and faster accompaniment. These practice sketches use written measures in order, quantise to sixteenths and may simplify repeats, spelling, voicing, harmony, phrasing and ties. Advanced octave shapes may not suit small hands. Difficulty labels and autogenerated arrangements need musical review. Preview plays the selected edition for roughly 16 seconds or until the score ends.

## Personal scores

GitHub Pages and local development allow direct imports without a paywall. The [private Cloudflare Pages build](docs/cloudflare.md) offers a simulated upgrade for new imports. Saved scores stay playable on Free. See [coach access](docs/premium.md) for the separate invite and consent process and [the coaching architecture](docs/coach-architecture.md) for the latency experiment.

Add a piece accepts MusicXML, MXL and Standard MIDI files (formats 0 and 1, PPQN, fixed meter with denominator 2, 4 or 8, up to 4 MB, 5,000 piano notes, 256 bars and 5,000 sixteenth-note positions). MIDI is a simplified transcription. The converter rounds to sixteenths, splits at middle C, merges chords, drops percussion and out-of-range pitches and shortens sustained and overlapping notes. It uses the player tempo. Keep the originals.

Printed PDFs require a separate optical music recognition step. Open a trusted PDF in Audiveris or run `python3 tools/pdf-import.py path/to/score.pdf` with Audiveris installed. Check its exported MusicXML against the PDF before importing. There is no upload service.

## Running it

For development serve the project locally with `python3 -m http.server 3000 --bind 127.0.0.1`. The microphone needs localhost or HTTPS. The marketing and privacy page is `welcome.html`. For a packaged preview use `npm run build`. Read [the beta plan](docs/beta.md) and review [the rights register](docs/rights.csv) before any distribution.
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
| `tools/repertoire.mjs` | Builds traditional airs and technique exercises. After rebuilding any collection, run `python3 tools/score-facts.py` for the filters. |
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

- The new folk arrangements use historical melodies from Aird and O’Neill. See `pieces/library/README.md` for sources.
- The carols are set from [A Collection of Christmas Carols](https://github.com/bbloomf/christmas-carols), edited by Benjamin Bloomfield, who gives it to the public domain. The sources used are in `tools/carols/sources/`.
- The three classics are files from [MuseTrainer's library](https://github.com/musetrainer/library). Each says in its own rights line that it is in the public domain.

## Third-party code

- [OpenSheetMusicDisplay](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay) 3.0.0, BSD-3-Clause, vendored in `vendor/`. Its licence is in `vendor/LICENSE-opensheetmusicdisplay.txt`.


## Audio and artwork

- The 16 local MP3 samples are from **Salamander Grand Piano** by Alexander Holm, [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/), from the [Tone.js MP3 distribution](https://tonejs.github.io/audio/salamander/). The player chooses the closest sampled pitch, adjusts its playback rate and releases it at the written duration. A synthesizer covers unavailable samples.
- Inter by the Inter Project Authors is bundled as a Latin variable font under the SIL Open Font License. See `vendor/LICENSE-inter.txt`.
- Cover illustrations and the banner were generated for this app.
