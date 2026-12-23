# How well does the combined listener hear a real piano?

**It verified 20 of 37 complete four-key chords in recorded performances.** It also verified one of 18 chords whose top key was absent and three of 16 whose top key was already held. We should improve how the listener handles ringing notes before using these checks for strict grading.

This is an offline replay through the Listening lab at revision `2260600`. It uses the same Online AMT weights, resampler, 1,024-sample input blocks, strike detector and combined chord check as the lab. The model and detector reset at the start of each clip. The tests omit room calibration, browser mic processing, device load and the song player's separate timing and fallback rules. A failed verification can mean an unclear reading or no reading at all. It does not imply a player error.

## Acoustic performances with known keys

The [MAESTRO v3.0.0 corpus](https://magenta.tensorflow.org/datasets/maestro) pairs real Disklavier performances with MIDI captured at the piano. We searched all 1,276 performances by MIDI alone and found 71 relevant attacks across 47 recordings. The same four keys were requested whether the pianist played three or four. The MIDI was used to select and score clips. Neither detector received it.

| Target, bass first | Verified with four new attacks | Verified with top key up | Verified with top key already held |
| --- | ---: | ---: | ---: |
| C3 C4 E4 G4 | 7/11 | 0/6 | 1/8 |
| F2 F3 A3 C4 | 4/15 | 0/1 | 0/1 |
| G2 G3 B3 D4 | 9/11 | 1/11 | 2/7 |
| **Total** | **20/37** | **1/18** | **3/16** |

The last two columns count false passes for a requested **new** strike. The top key may still resonate even after release. Held means the previous MIDI key-down extended across this onset. These are naturally occurring three-note attacks, with no notes edited out.

- On complete chords the usual listener independently verified every pitch in 4/37 cases. It can still advance with unchecked notes. The model alone reported all four target pitches in 30/37 cases, with exactly those four in 27/37. A model detection alone does not establish that the key was freshly pressed.
- Of the 17 incomplete checks, four had no matching reading, twelve had unresolved pitches without an unexpected note and one flagged an unexpected note. Ten had an unresolved octave above the bass. The model reported the top note in all 37 complete cases. The phone behaviour where the model misses that pitch remains a distinct problem.
- The upper fifth is especially ambiguous. The third harmonic of C3 is about 392.4 Hz, very close to G4 at 392.0 Hz. G2 similarly produces a partial near D4. In the G major excerpt at 275.1016 seconds in MAESTRO CSV row 957 (zero-based), the top key was up. The combined check still credited D4 even though the model's attack list contained only G2 G3 B3.
- Starting the same clips with 260 ms of preceding music instead of 1,260 ms reduced complete passes to 12/37 and increased unmatched attacks from four to ten. The same four false passes remained. A detector can treat an earlier sound as the start of the target chord. This comparison changes the signal history and model frame alignment together.

These are small, selected groups that include MAESTRO training and test partitions. They may overlap model training material. Results describe these clips only.

### Selection and scoring

The first attack follows a gap of at least 300 ms. The group contains all attacks in the next 120 ms and matches either the four target keys or just the lower three. The next group must start at least 550 ms after the first attack. Gaps are rounded to the nearest millisecond. Audio stops at most 790 ms after the first attack, or 10 ms before the next group, whichever is earlier. We append 200 ms of silence for the decision to finish.

The first combined decision with a detected strike from 90 ms before to 140 ms after the marked onset counts. No matching decision counts as unverified. Model pitch coverage is the union of attacks 70–500 ms after the marked onset. This reference window helps diagnose omissions and cannot be used as a real-time score. The lab itself uses the detected strike.

## Actual phone recordings

We selected 18 passages by inspecting the spectra independently of the listener. These sources document phone capture but provide no key log. The targets are listening hypotheses. **Only the MIDI-backed recordings support an accuracy comparison.** Freesound previews are compressed, and the original recordings may contain pedal, extra keys, detuning or room noise.

| Source | Capture reported by uploader | Agreed with candidate pitches |
| --- | --- | ---: |
| [PIANO LOOP by xtrgamr](https://freesound.org/people/xtrgamr/sounds/256684/) | iPhone Voice Memos, piano model unspecified | 1/7 |
| [Old Piano – Somber Chords by DeVern](https://freesound.org/people/DeVern/sounds/427307/) | Old detuned acoustic piano recorded on a phone | 0/5 |
| [Newcombe Piano 3 by starvingpony](https://freesound.org/people/starvingpony/sounds/411801/) | Antique piano recorded on a smartphone | 3/6 |

For example, the iPhone loop has a repeating figure near G3 and B3. The model reported both pitches in all three trials. Twice an additional D♯3 blocked verification. A spectral peak can be an overtone. These passages are useful for investigating disagreements, with no basis to assign a mistake to the pianist.

We also tried 24 **mixes** from [Tesabob2001's individually named keys](https://freesound.org/people/Tesabob2001/packs/12995/). Only the four files used for F♯ specifically identify iPhone capture. The instrument type is unconfirmed. We combined keys with the bass simultaneous, 120 ms early or 120 ms late. The check verified 5/12 complete mixes and 0/12 with the top note removed. The C mix uses the exact lab chord. F and G use three notes because the pack starts at C3. Repeated mixes of a single take are correlated.

[Fraunhofer IDMT-PIANO-MM](https://www.idmt.fraunhofer.de/en/publications/datasets/piano-mm.html) includes three phone models and seven acoustic pianos. Its [archive](https://doi.org/10.5281/zenodo.7544248) returned HTTP 403 from the test environment. None of the numbers above uses it.

## Could tuning explain an unclear fifth?

We replayed the same three lab voicings using the bundled samples. We shifted all four keys, shifted just the top key, or removed the top key and shifted the other three. A cent is one hundredth of a semitone. Negative means flat. For context, shifting an instrument down 10 cents from A4 = 440 Hz gives roughly 437.5 Hz.

The two signals use the same source files. One uses the first channel, as the browser lab does. The other averages both channels. FFmpeg decodes both versions. Changing sample playback rate shifts pitch and slightly changes the decay. This experiment models neither a specific phone nor an acoustic piano's individual strings.

The table lists the chords the combined check verified. A dash means none. In the two omitted columns a verification would be a false pass. At zero cents the two complete variants are identical and share one run.

| Cents | First channel, all shifted | Top only | Omitted | Mono, all shifted | Top only | Omitted |
| ---: | --- | --- | --- | --- | --- | --- |
| -40 | — | — | — | — | — | — |
| -30 | — | G | — | — | F G | — |
| -20 | F G | F G | — | F G | F G | — |
| -10 | C F G | C F G | — | F G | C F G | — |
| 0 | C F G | same | — | C F G | same | — |
| 10 | C F G | C F G | — | C F G | C F G | — |
| 20 | C F G | F G | — | C F G | F G | — |
| 30 | — | F | — | — | F G | — |
| 40 | — | F | — | — | F | — |

At −10 cents with the mono mix, the raw model reported C3 G3 C4 E4 and the combined check left G4 unclear. F and G both passed. The first channel passed C at the same offset. Even at zero offset, the mono model reported G3 instead of G4 while the combined check recovered G4. That makes the raw note list alone an unreliable tuning indicator.

Across 156 replays, no single uniform offset gave the combination of G4 unclear, F verified and D4 unclear. None of the 54 tests with the top key removed earned a complete pass. These controlled checks reuse the same source notes and cannot establish how often acoustic pianos will pass.

The lab tests against the default pitch reference. The Coach tuning setting feeds the usual listener in songs and lessons. The live lab report has no measured tuning offset, per-key level or recording from which to establish why a particular note was missed.

## Reproduce the checks

Use Node 24, Python 3, FFmpeg and the three [pinned model files](assets.js) in one directory. Keep source audio and extracts outside the published repository. The scripts fetch material only when explicitly run. Use the concert recordings for non-commercial research under their licence. No recordings are distributed with the app.

```sh
python3 -m pip install numpy==2.3.5 symusic==0.6.0
python3 tools/prepare-acoustic.py phones ../phone-clips
node tools/benchmark-acoustic.mjs /path/to/model-files ../phone-clips --details
python3 tools/prepare-acoustic.py maestro ../concert-clips
node tools/benchmark-acoustic.mjs /path/to/model-files ../concert-clips --details
node tools/benchmark-acoustic.mjs /path/to/model-files ../concert-clips --cold
python3 tools/prepare-acoustic.py tuning ../pitch-clips
node tools/benchmark-acoustic.mjs /path/to/model-files ../pitch-clips --details
python3 tools/prepare-acoustic.py tuning-mono ../mono-clips
node tools/benchmark-acoustic.mjs /path/to/model-files ../mono-clips --details
```

The concert preparation verifies the official MIDI archive digest and fetches stereo PCM16 ranges from a [pinned WAV mirror](https://huggingface.co/datasets/ddPn08/maestro-v3.0.0/tree/67e586b1dcf5925c94a6729fcd5eb7f23d504fac). The phone preparation verifies the original preview digests, decodes to mono at 44.1 kHz, and extracts the marked passages or combines named notes. Each local manifest includes a digest per clip. The replay verifies both clip and model files.

**Credits and licences.** MAESTRO v3.0.0, Hawthorne et al., [Enabling Factorized Piano Music Modeling and Generation with the MAESTRO Dataset](https://arxiv.org/abs/1810.12247), [CC BY-NC-SA 4.0](https://creativecommons.org/licenses/by-nc-sa/4.0/). PIANO LOOP by xtrgamr, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/), excerpted and converted for analysis. DeVern, starvingpony and Tesabob2001 recordings above, [CC0](https://creativecommons.org/publicdomain/zero/1.0/).
