# How well does the combined listener hear a real piano?

## Current development results

**We have yet to demonstrate 98% reliability on unheard performances.** The table shows a replay of all three development sets after the [timing changes](#when-the-bass-sounds-like-a-missing-top-note), before the later bass checks. The results match the first decisions at `67eb514`. Reusing the saved model predictions from before the FFT change isolates the chord checks. It cannot test the speed or accuracy of live inference.

| Song practice | Correct decisions | Missed correct chords | Passed omissions | Passed extras | Passed held keys | Passed substitutions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Concert validation | 233/250 | 14/125 | 2/43 | 1/31 | 0/18 | 0/33 |
| Concert regression | 282/304 | 16/152 | 1/43 | 5/55 | 0/19 | 0/35 |
| Isolated upright triads | 238/238 | 0/119 | 0/62 | 0/31 | — | 0/26 |

The validation misses include nine wrong verdicts and five ungraded retries. The regression misses include ten wrong verdicts and six retries. All trials produced a response. The lab passed one additional extra key on validation. The stricter [paired scoring rules](#private-phone-replay) found no unchecked positive passes or additional false passes during decay in these sets. The counts use the physical key labels, including one held key marked as an omission in the older concert regression manifest.

In the original [C, F and G study](#original-three-chord-study), a fresh run of the model on the same recordings verified 11/11 C, 15/15 F and 11/11 G chords. Both the lab and song practice withheld credit in 18/18 cases with the top key absent and 16/16 with it held. The song player also accepted all 12 complete phone-sample mixes and rejected all 12 without the top note.

Even the upright replay has only 119 correct targets and 119 controls from one instrument. With zero errors, the one-sided 95% lower bound for each rate is 97.5% under the independence assumption. The recordings share pitches and microphones. The last [independent paired concert test](#last-independent-paired-test-at-d6c92cd) remains separate.

### When the top of a chord disappears

A quiet G4 above C3 and C4 can blend into the overtones of those two strings. The combined listener now checks two spectra from the same strike. When every other key has a clear attack, it checks whether the seventh and eighth or ninth partials fit the same string in both windows. Higher partials of a stiff piano string tend to run progressively sharp. A lone, unusually sharp seventh above a weak fundamental can also indicate that a bass overtone fooled the model. The second window ends 264 ms after the acoustic strike, inside the existing 288 ms minimum chord review window. This adds computation only on candidate chords and requires no extra model inference.

The [upper-key balance exercise](#what-if-the-top-note-is-quieter) replays 13 four-note voicings at four start offsets. We kept the model predictions fixed and compared the first song decision with release `637ced5`. The omission check also counts any late credit.

| Condition | Previous correct decisions | Updated correct decisions |
| --- | ---: | ---: |
| Complete, usual volume | 51/52 | 51/52 |
| Complete, top note 9 dB softer | 35/52 | 48/52 |
| Top note absent, credit withheld | 45/52 | 51/52 |

Five complete chords still needed another try and one omission received credit. These are development samples. The test reuses the same keys at several offsets and does not measure accuracy across acoustic pianos or phones.

In Note by note, an ungraded partial chord can now be followed by a distinct, exactly matched next step. The previous chord stays grey. It earns no credit, adds no error and breaks a clean streak. A guided lesson must verify the chord before completion. This is separate from recognition and contributes no passes to the table.

### How much time does the listener need?

The worker now skips multiplications by zero in one large layer of the piano model. A [local comparison](README.md#timing-and-model-checks) with the previous FFT worker on 18 interrupted exercises checked every active key, new attack and reported confidence. All 786 frames agreed. The quiet interval, first new strike and decay in a separate wake-up check also agreed. This checks computational consistency. Both workers can still mishear the same chord.

| Node on the test machine | Mean per 32 ms frame | 95th percentile |
| --- | ---: | ---: |
| FFT | 23.96 ms | 38.66 ms |
| FFT with zero inputs skipped | 18.86 ms | 30.65 ms |

These times exclude microphone buffering, browser scheduling and communication with the worker. Timing varies with system load. We also alternated the two calculations in desktop WebKit and Chromium on three saved virtual microphone clips. Each browser matched on all 396 frames. On the longest clip the mean fell from 22.6 to 16.6 ms in WebKit and from 30.9 to 24.6 ms in Chromium. On the shortest clip the 95th percentile rose in both browsers.

In the [song checks](#live-song-behaviour) on desktop WebKit, the G3-only and G4-only runs both waited for the other key and accepted a complete retry. The third run fell behind. It correctly displayed an extra A♯3 but replaced the pitches with “Heard Unclear” during recovery. Repeating the third run separately passed, including both complete octaves. Its worker still had to catch up. The Chromium suite passed 14/16 on the initial run. The restart and steady-tone capture checks both passed separately. These virtual microphones do not reproduce an iPhone in a piano room.

### When the bass sounds like a missing top note

In a desktop WebKit run of the hosted lab, the player got credit for F2, F3, A3 and C4 with C4 deliberately absent. The model reported C4. The usual listener heard F2 and A3. The third harmonics of the two F strings are close to C4 and C5, so even a confident estimate of C4 can be misleading.

Both the lab and practice now check the attack and the sound 96 ms later. When both lower strings are strong, the listener looks for a dip at the upper key’s seventh partial between two audible bass partials. A separate upper attack, a clear upper harmonic pattern or a microphone that loses the whole band prevents this veto. A disputed key prompts an ungraded retry. The check also runs when the player recovers an attack after the first decision.

The converse matters too. With a quiet middle note, the player can verify an octave if the whole chord arrives together, stays active for three more model frames and the octave has two clear partials in both windows. A faint estimate of a fifth can pass with a strong bass, a separate right-hand anchor and sustained evidence high in the spectrum.

We reused 36 virtual microphone clips from the lab and shifted each by 0 to 28 ms in 4 ms steps after a second of quiet. We ran the pinned model on every timing and replayed the predictions through both versions. The lab and song player agreed on the first decisions. The last column also counts later advances on a fading chord.

| Chord | Complete chords missed | Omitted top notes passed on first decision | Omitted top notes passed at any point |
| --- | ---: | ---: | ---: |
| C major at `bc2cea6` | 1/24 | 0/24 | 0/24 |
| F major at `bc2cea6` | 0/96 | 11/96 | 13/96 |
| G major at `bc2cea6` | 0/24 | 2/24 | 2/24 |
| All three after the change | 0/144 | 0/144 | 0/144 |

These timings reproduce the problem with the app’s existing samples. They helped develop the fix. They provide no estimate for an acoustic piano recorded on an iPhone.

The [repeatable alignment check](README.md#does-the-answer-depend-on-when-the-chord-starts) uses FFmpeg to decode the same piano samples, without a browser microphone. It tests all four omissions. At `bc2cea6` the player missed two complete chords, one C and one G, and accepted two F chords without C4. With the changes it verified 24/24 complete chords, stopped on all 96 omissions and made no late advances. The lab agreed. All trials produced a decision. These mixtures were also used during development.

The changes preserved the earlier first responses and whole-clip advances on 468 interrupted chords and 135 other development clips. The three live WebKit [song checks](#live-song-behaviour) still failed. All three stopped at the extra A♯3. In the first, G3 alone advanced the next G3–G4 step. In the second, G4 alone stopped correctly and a complete octave then failed to advance. In the third, the model was still catching up when the test checked its status. These runs used desktop WebKit with simulated microphone input. The 16 separate Chromium browser checks passed.

### Can the right hand alone get credit for the bass?

At `414576a` the hosted lab in WebKit verified C3 even though the virtual microphone supplied only C4, E4 and G4. The usual listener included C3 in the reading. The model reported the three played notes, D♯2 and G3. In Chromium the model fell behind during the omission checks and stopped listening. Both browsers verified the three complete chords.

The upper keys can account for the bass string’s second, third and fifth harmonics. If the model heard neither a bass onset nor continuing bass activity, the listener now checks two windows 64 and 128 ms after the upper octave’s first attack. It disputes the bass only when the upper attacks explain the strong shared frequencies, the frequencies are present in both windows, and the fundamental and seventh partial are absent in both. The player gets a chance to retry without a penalty.

We captured 36 more WebKit examples with virtual microphone input. Half omitted the bass. The change corrected one false pass at the original timing. The table covers eight shifts of each recording after a second of quiet. The lab and player agreed on first passes.

| Song practice | `414576a` | With bass check |
| --- | ---: | ---: |
| Missed complete chords on first response | 8/144 | 8/144 |
| Missing bass passed on first response | 19/144 | 0/144 |
| Missing bass passed at any time | 20/144 | 1/144 |

All 19 corrected passes were C chords without C3. The remaining false pass was an F chord without F2. The player rejected the initial strike and advanced during the decay. The eight missed complete chords were seven missed G4s in C and one missed G3 in G. The G chord passed on a later reading. These are development timings of the app’s own samples. They are correlated and do not measure performance on an acoustic piano in a room.

#### A late pass during the decay

At `12c9ad4` the model heard F3, A3 and C4 again during the same chord. Its estimate for F2 rose briefly without a bass attack. The new check asks whether the upper notes could account for the bass’s second, third and fifth harmonics. When they can, a weak bass estimate on a recovered attack needs an independent frequency peak that lasts across two windows. A clear strike still counts.

Replaying the same 288 trials changed only the late F2 decision. **No missing bass advanced in 144 trials.** The player still missed 8/144 complete chords on the first response and 7/144 over the whole clip. The check preserved all 351 related development comparisons using saved model predictions. This measures a specific fix on the same development recordings.

### Can one strike move the score forward twice?

We checked every advance through the end of each of the 468 [interrupted octave drills](#did-the-upper-key-sound-again). Each drill contains one intended chord. A copied 1,024-sample packet can look like a fresh attack after the listener has already delivered its verdict. The microphone now checks for at least 128 consecutive, varying samples that match the earlier input exactly at a whole worklet-block delay. This check runs on candidate attacks, including attempts by the model to recover a missed strike. It leaves the sample clock unchanged.

| Interrupted chord | First pass, both versions | Any pass at `f60d8e6` | Any pass with copy check |
| --- | ---: | ---: | ---: |
| Correct, normal or repeated | 145/156 | 145/156 | 145/156 |
| Correct, soft or softly repeated | 100/156 | 111/156 | 100/156 |
| Key omitted | 13/78 | 16/78 | 13/78 |
| Key held without another strike | 33/78 | 42/78 | 33/78 |

The copy check removed 12 late false passes and 11 late passes on correct soft chords. The latter now remain misses. First decisions were unchanged. This leaves 67 missed correct chords and 46 false passes, so recognising quiet repeats is still a substantial problem. These are deliberately damaged samples. We do not know how often the fault occurs on phones.

We also checked the boundary between two attempts. A phone-sample G major drill starts with G3 alone, followed by B3 and D4. The microphone separated the attacks by 330 ms. The model combined them and gave credit before the intended chord, even when G3 was held. The model now honours the microphone's boundary. It can still verify hands 288 ms apart. In the G major replay a new G3 passed with B3 and D4, and holding G3 did not advance the song.

### Handling a short pause in the song

The lab and player now send up to four microphone blocks to the worker at a time, about 93 ms of audio at 44.1 kHz. Further blocks wait in order in memory on the device. If the listener falls more than 550 ms behind, or the player changes trials, it can drop the unsent blocks. A simulated stall at 44.1 kHz left four blocks to drain instead of 24. The 125 ms allowance for a verdict and the 500 ms chord window are unchanged.

A virtual WebKit recording revealed a separate miss even when the model was on time. The previous keys had been released for 288 ms. The model saw two weak indications of G4 over G3, but the earlier chord kept the listener in its phrase check. After a clear gap in both the microphone and the model, the player can now use the isolated octave test. The check requires support from two model frames and the balance of harmonics during both attack and sustain. The recorded miss became a pass. Replays of G3 alone and G4 alone still stopped at the octave.

Across all 603 development clips listed below, the first verdict at the intended attack stayed the same in practice and the lab. We reused the saved FFT model predictions. Counting the whole clip, the phone-sample mixes now accepted 8/14 regular and 5/14 soft repeats and withheld all 14 held controls. The concert C, F and G checks accepted 37/37 and withheld 18/18 omissions and 16/16 held controls. The upright subset accepted 22/22 and withheld 22/22 omissions.

Two additional octave checks kept their earlier outcomes. On 240 replays using saved model predictions from virtual WebKit microphone captures, the isolated score test accepted 134/136 full octaves and refused 104/104 single keys. In 384 two-step sample drills the player completed 148/192 correct sequences and refused 163/192 incomplete sequences. There were no false advances on those controls. The other 29 controls had no response to a held key (23) or stopped before the test chord (6). These use earlier model predictions to compare decisions, so they do not measure live performance.

#### Live song behaviour

We alternated `f60d8e6` with a development version containing the shorter worker queue and the octave check. On the desktop WebKit virtual microphone the earlier revision completed none of three runs. The development version completed the G3-only scenario, mistook a fading A♯3 for A♯5 in another run and missed a repeated octave in the third. These were separate runs under varying machine load.

All four runs with the full changes failed at least one end-to-end assertion. Every run correctly stopped on an unwanted A♯3. In one run the pitch readout then changed to “Unclear”. In another, three slowdowns put the usual listener in charge during the correction. The last two runs advanced on the first complete octave and missed the repeat. One deliberately delayed the model replies. The short queue limits abandoned work, but the listener can still fall behind. These tests use a real upright chord and app samples through a virtual microphone. A physical iPhone and a new set of independently labelled performances are still needed.

In Chromium, 15/16 browser checks passed. The usual listener missed the restart feedback deadline after a silent step. The same suite passed 16/16 before the attempt-boundary change, which applies only to chords. The test exercises a melody. The restart check failed a second time in isolation. With pitch and score tracing enabled it passed once on the previous version and four times on the updated one. The intermittent failure remains unresolved.

### Does faster processing change the detected notes?

We replayed 603 local development clips through the [FFT input](README.md#timing-and-model-checks) and compared them with the original graph’s saved model readings. All 31,879 frames had identical active notes and attacks. Reported onset scores differed on 193 frames. The largest difference was 0.0001. The lab’s verification, first song verdict, heard pitches and whether the song ever advanced agreed across all 625 decisions. The upright recordings each contributed two decisions.

| Development input | Complete chords accepted | Incomplete chords accepted in error |
| --- | ---: | ---: |
| Interrupted samples, including soft repeats | 245/312 | 13/78 omitted, 33/78 held |
| Concert C, F and G excerpts | 37/37 | 0/18 omitted, 0/16 held |
| Individual phone sample mixes | 8/14 regular repeats, 5/14 quiet repeats | 0/14 held |
| Selected upright triads | 22/22 | 0/22 omitted |

These are first song verdicts. The comparison checks that reducing computation preserved the observed behaviour. The clips have already been used for development, and the phone samples were mixed from individual keys. This gives no new estimate of accuracy on unfamiliar instruments.

### How much faster is the listener?

We alternated the original and FFT versions on 18 of the development drills, using the same ONNX WebAssembly runtime under Node. Each run compared 786 frames per version. The input supplies 32 ms of audio per frame. Times below measure processing, excluding sound capture and scheduling delays.

| Run | Original mean | FFT mean | Original 95th percentile | FFT 95th percentile |
| --- | ---: | ---: | ---: | ---: |
| 1 | 34.94 ms | 24.22 ms | 58.43 ms | 44.69 ms |
| 2 | 27.57 ms | 17.45 ms | 47.09 ms | 31.24 ms |

Both runs agreed on active notes and attacks. In the first run a separate quiet-input test detected a rounding difference of 0.0001 in an onset score before the model closed its silence gate. The second run measured those differences separately. All closed-gate outputs matched exactly, as did the active notes and attacks on resuming play. Processing the 34 frames after the gate closed took 0.55 ms per frame on average, down from 18.32 ms. These are measurements on a shared development machine. The slower run still exceeded 32 ms at the 95th percentile.

### Does the player keep up in WebKit?

We compared the song player at `b3eece0` with the FFT version in desktop WebKit at iPhone size, using a virtual microphone. We ran each pair separately, reversing the order for the middle pair. Each run starts with an extra key and a two-hand retry. It then tests a single key or a complete octave, followed by another complete octave. The timings below are the mean and 95th percentile in ms per 32 ms frame for the first worker session. A failed run can end sooner or restart the worker.

| Octave test | Previous | FFT |
| --- | --- | --- |
| G3 only, then both keys | Recovering before the retry (41.0 / 68) | Passed (19.4 / 35) |
| G4 only, then both keys | Passed (27.4 / 69) | Passed (23.2 / 51) |
| G3 and G4 twice | Missed the repeat (32.1 / 64) | Missed the repeat (24.7 / 68) |

In a separate set of three FFT runs, the G3-only scenario timed out on the initial two-hand retry before reaching the octave. The other two runs passed. Across both sets, four of six FFT runs completed. The earlier [pre-FFT runs](#what-happened-in-the-song-player) also showed variation. All 16 Chromium browser checks passed on the update. Physical iPhone performance remains unmeasured.

### Did the upper key sound again?

A C3 can make C4 appear to be present, even if the player only struck C3. If C4 was already ringing, a loud new bass can also make it sound as though C4 was struck again. Two checks now help the lab and song practice deal with this.

* For a new chord, compare the bass string’s fourth and eighth harmonics with nearby harmonics across several moments. A second burst of bass can obscure the original attack. A faint upper harmonic that survives in a later window can save a genuine quiet strike.
* When a higher key has been ringing for several model frames and there is no convincing new attack on it, follow the phase and loudness of its fourth harmonic. If both continue along the same decay through the bass attack, leave the upper key unverified. The learner can retry without a mistake. This uses three short windows from the existing microphone buffer. It adds no recording or upload.

We tested 36 WebKit virtual microphone captures using the app’s piano samples. Half omitted the lower right-hand key. We also deleted, silenced or repeated 128, 512 or 1,024 samples at eight offsets from 85 to 240 ms. These are repeated development inputs. Each cell counts **misses of correct chords** or **false passes of incomplete chords** on the first song verdict.

| Input | Misses at `b3e522e` | Misses now | False passes at `b3e522e` | False passes now |
| --- | ---: | ---: | ---: | ---: |
| Original captures | 1/18 | 0/18 | 1/18 | 0/18 |
| Interrupted C major, checking C4 | 9/96 | 5/96 | 23/96 | 0/96 |
| Interrupted F major, checking F3 | 0/24 | 0/24 | 11/24 | 0/24 |
| Interrupted G major, checking G3 | 1/24 | 1/24 | 14/24 | 3/24 |

The lab missed one additional interrupted C chord. All 288 interrupted trials returned a decision. These faults reproduce possible failure modes. They cannot identify the cause of a particular phone reading.

We also varied the bass from C2 to C3, using both the mono mix and the left channel of the sample set. Three interruptions per pitch gave 78 trials per row. In the two repeat rows and the held control the upper key first sounded 400 ms before the chord. The repeat controls add a new strike of that same key. All figures below count **song advances**. Higher is better for the first four rows. Lower is better for the last two.

| Required upper octave | First verdict at `b3e522e` | First verdict at `b3eece0` | Any advance at `b3e522e` | Any advance at `b3eece0` |
| --- | ---: | ---: | ---: | ---: |
| Normal strike | 74 | 74 | 74 | 74 |
| 9 dB softer | 52 | 52 | 54 | 54 |
| Normal repeat | 71 | 71 | 71 | 71 |
| 9 dB softer repeat | 48 | 48 | 57 | 57 |
| Key omitted entirely | 28 | 13 | 31 | 16 |
| Key still ringing, no repeat | 50 | 33 | 56 | 42 |

All other first song responses were ungraded retries. The lab passed 12 omissions and otherwise matched the counts. The extra false advances in the last two rows all followed a repeated block of audio. See the [copy check](#can-one-strike-move-the-score-forward-twice) for the newer results. Separate counts matter because a later trigger can move the song forward after a retry. The model predictions were reused for the comparisons. Rerunning the pinned model from scratch on 36 of the 468 trials reproduced all lab decisions, first song verdicts and whole-clip advance flags.

To reproduce the 468 trials locally, run the following from the repository with the [model files](README.md). Keep the output outside the site. In the summary, `advanced` counts first matched verdicts and `anyAdvance` counts clips that received credit at any point. Only use the latter on isolated trials. In a performance an earlier or later strike may belong to another step.

```sh
python3 tools/prepare-acoustic.py octave-interruptions ../octave-interruptions
node tools/benchmark-acoustic.mjs /path/to/model-files ../octave-interruptions --details
```

### What happened in the song player?

We tested the untimed song player in WebKit at iPhone size using a virtual microphone. Three runs during batch testing and another three with batch testing stopped all failed at least one check. In one of the latter runs, the player displayed an extra A♯5 after the correct feedback. In another it missed G4 above G3. Chromium passed 15 of 16 checks under load. All four Chromium hearing tests, including the failed restart, passed when repeated separately.

Instrumenting three further WebKit runs exposed two issues.

* The acoustic check correctly heard G3, A♯3 and D4. At the feedback deadline the model had processed only 141 ms after the strike. It replaced the whole chord with G3. Practice now retains the acoustic feedback if the model has yet to process the complete 165 ms group after its first attack. A delayed worker test checks that later frames cannot issue a second grade.
* G3 by itself advanced a G3–G4 step. The model marked G4 active for several frames even though the acoustic check heard only G3. When the bass has a loud second harmonic, the listener now checks the fourth and eighth against nearby harmonics twice. Replaying those frames and samples withheld credit on the captured G3, withheld credit on G4 alone and still verified the complete octave.

In 240 earlier WebKit octave replays the previous and revised checks both missed two of 136 complete octaves and rejected 104 of 104 single keys. The [384 two-step drills](#repeated-bass-and-octave-drills) also retained their previous verdicts. The replays reuse input and model predictions and cannot measure how quickly a phone will process a new strike.

**All three final WebKit song runs failed to finish the full sequence.** All displayed the correct G3, A♯3 and D4 feedback initially. One was still recovering when the test checked the model status. The other two missed a complete octave. Processing averaged 41.6, 38.5 and 40.0 ms per 32 ms frame in the first session of each run. All entered recovery. This is desktop WebKit using a virtual microphone. The timing does not measure a physical iPhone.

### Can a gap in the sound create a key?

The hosted lab once approved F2, F3 and C4 as a full F major chord. We could not establish the cause from the displayed notes alone. We reproduced the failure locally by interrupting audio captured from a virtual microphone in WebKit. The fifth harmonic of F2 is close to the second harmonic of A3. A short interruption can create a peak near A3 itself, and the model can briefly report the same missing key.

When the bass and a disputed note are 16 semitones apart, the combined listener now checks for sound the other keys cannot explain. It checks both the attack and the sound 96 ms later. Strong or sustained model readings bypass this check. If evidence is missing, practice shows the other verified keys and asks for an ungraded retry. This check uses the existing in-memory audio buffer.

We took 20 earlier virtual microphone captures of isolated chords played with the app’s piano samples. We silenced, deleted or repeated 128, 512 or 1,024 samples at 44.1 kHz. We screened 7,380 variants, varying the interruption from 60 to 460 ms after the attack. The **510 development replays** below deliberately favour omissions where the acoustic check alone reported a phantom note. They share the same few inputs and cannot estimate real-world error rates.

| Input | Trials | Advances at `67eb514` | Advances now |
| --- | ---: | ---: | ---: |
| Full F major | 180 | 179 | 179 |
| F major without A3 | 216 | 27 | 0 |
| C major without E4 | 114 | 0 | 0 |

All 27 false passes became ungraded retries showing F2, F3 and C4. The one missed complete chord still needed a retry for F3. We ran the local model on each interrupted input and replayed the predictions in the lab and the untimed song player. We also reran the pinned browser model on the 27 previous false passes and 16 complete examples, including the miss. The decisions agreed. These are simulated faults. They do not establish whether a particular iPhone dropped audio or whether the piano was in tune.

### Can the acoustic listener recover the leading hand?

In a separate Chromium test with the model unavailable, F4 arrived about 240 ms before E3. In one capture the first analysis window split F4 into peaks near 340 and 358 Hz and reported F5. A window starting 40 ms earlier showed a clear F4 at 349 Hz. Both keys appeared in later windows, but the listener had already treated the attempt as a wrong single note.

In untimed practice, when only the octave above a target is heard, an earlier window can now keep the chord open for the other hand. The earlier window cannot add notes to the verdict. Replaying the failed input now verifies E3 and F4. The other five captures still passed their four steps. The failed run stopped at the third step, so there was no fourth step to replay.

We reproduced the split by dropping half a cycle of F4 at nine offsets during the initial strike. The earlier version accepted six of nine complete chords, each with an extra F5 in the readout. The revised version accepted all nine with the correct pitches. It gave no credit on 45 controls with a missing or substituted key.

Chromium still missed E3 and F4 in the live two-hand test with the model unavailable. The other 15 browser checks passed. We repeated the two-hand test six times with tracing. Five completed all four steps. One heard extra pitches on the opening C3 and E4 and did not reach the E3 and F4 step.

### What if one finger plays more softly?

The listener can now recognise an upper octave that registers one model frame after the other right-hand notes. It needs a clear attack on that key, continued activity across four frames and no competing notes. For a fifth above the octave, the listener can recognise a fading note when it finds all three expected frequency components in both windows and the model also supports the attack.

Each row varies one key of a four-note chord across 13 bass pitches from C2 to C3 at four timing offsets. The first two rows use mono and left-channel versions. The last uses mono only. The counts show correctly accepted complete chords and **incorrectly accepted omissions**, before and after the changes. The lab and song player agreed. The rows reuse some identical full chords.

| Key varied | Normal level | 9 dB softer | False passes when omitted |
| --- | ---: | ---: | ---: |
| Lower right, e.g. F3 | 96 → 100 of 104 | 72 → 81 of 104 | 6 → 6 of 104 |
| Middle right, e.g. A3 | 96 → 100 of 104 | 97 → 99 of 104 | 0 → 0 of 104 |
| Upper right, e.g. C4 | 47 → 51 of 52 | 35 → 35 of 52 | 7 → 7 of 52 |

The remaining errors include omitted upper notes earning credit and quiet notes causing retries. The inputs use isolated sample keys. For the middle key, run the following alongside the [lower right-hand test](#what-if-the-missing-key-is-an-octave-away) and [upper-note test](#can-the-listener-separate-a-fifth-from-a-bass-overtone).

```sh
python3 tools/prepare-acoustic.py middle-balance ../middle-balance
node tools/benchmark-acoustic.mjs /path/to/model-files ../middle-balance --details
```

### Was the key struck again?

An old note can grow louder when a new chord excites the strings. For weak, disputed attacks the listener checks whether the note was active for at least eight prior model frames without a fresh strike. It looks for a new pitch component that lasts beyond the initial noise and cannot be explained by the other keys. If a lower key could account for the whole sound of an upper key, it looks for a component that continues at a similar level and pitch across four windows. This uses the local audio buffer without waiting for additional sound.

We screened 2,277 previously used training excerpts, then replayed 42 selected excerpts from 40 performances with the pinned model predictions. The song player accepted all 42 correct targets on both versions. It accepted 2/13 held keys, down from 13/13, and 4/30 omissions, down from 29/30. The other previously unanswered omission received a response withholding credit. Selection favoured changes between versions. These numbers explain the fix and cannot estimate accuracy on new performances.

We also checked the labels against the original physical key records. An omission counts as a held key if the score requests a new strike on a key already down. This corrected one regression label and four training labels without changing the audio, target pitches or overall score. Substitutions still require one extra and one absent pitch. Older results below retain their original categories.

### When one hand leads the other

The mic can trigger on the louder hand after the other hand has already started. The listener can now look back one additional 32 ms frame for a sustained lead. It needs evidence of a fresh attack for every required key, with no extra or repeated attack in that group. When all strings were already ringing, the acoustic check must also hear the chord. The player keeps the original timing and cannot borrow from a previous step.

During a phrase, a faint onset estimate without sustained model activity or acoustic confirmation now needs a stable pitch component in two windows 115 ms apart. To flag a softer extra key, the listener checks for continuing activity and two growing components that other struck strings cannot explain. It reuses the existing audio and model frames.

We screened 2,277 previously used training excerpts for cases where an early version of these changes affected the result. We then replayed both the previous and revised listener through song practice on 189 selected excerpts from 168 performances, including the correct target for each. This selection favours changed decisions and overlaps other development tests. It cannot estimate general accuracy.

| Earlier targeted song replay | `c259ed8` | `23cb5e6` |
| --- | ---: | ---: |
| Correct chord accepted | 184/189 | 187/189 |
| Missing key accepted | 135/137 | 26/137 |
| Extra key accepted | 38/64 | 1/64 |
| No response, all targets | 9/390 | 3/390 |

No correct advance was lost. Of the 146 false advances prevented, 145 received a response withholding credit. One omission went unanswered. A missing response counts as a failure on either type of trial.

The broader 640-performance training replay gave **1,201/1,280** correct practice decisions, unchanged from `23cb5e6`. It missed 50 complete chords and passed 7/212 omissions, 9/169 extras, 2/100 held keys and 0/159 substitutions. Four of the misses and 11 additional control failures were non-responses. This replay and the following [repeat diagnostic](#repeated-and-held-keys) used the existing offline model predictions. They overlap and should be read separately.

| Song practice on repeated notes | Trials | Advanced | Wrong verdict | Ungraded retry | No response |
| --- | ---: | ---: | ---: | ---: | ---: |
| Correct chord with a repeat | 238 | 209 | 15 | 10 | 4 |
| Extra repeated key | 455 | 67 | 223 | 132 | 33 |
| Held key instead of a fresh attack | 665 | 15 | 530 | 112 | 8 |

Compared with `23cb5e6`, three held keys changed from false advances to ungraded retries. No other song outcome changed in the repeat diagnostic.

The [phone repeat exercise](#can-the-listener-hear-a-repeat-in-a-phone-sample-mix) still passed only 8/14 full repeats and 5/14 quiet repeats, with 0/14 false advances on omitted repeats. Single-key mixes do not measure how well a phone captures a pianist. On [18 original phone excerpts](#original-phone-recordings), song practice agreed with just two proposed targets. There is no independent record of the keys pressed, so the other 16 disagreements cannot be classified as errors.

### Octaves in song practice

We replayed 120 variations of the same 23 virtual microphone recordings described [below](#when-only-the-bass-registers). On a complete octave the strongest upper estimate can land in either of two consecutive model frames. The revised check still requires both frames, a sustained lower key and two windows of supporting harmonics. On a single bass note the model sometimes reported the upper note as well. When a recent attack of the same bass is available for comparison, the listener checks whether both apparent upper components have grown much weaker relative to the bass. An uncertain reading earns a retry.

| Practice engine | At `67eb514` | Revised |
| --- | ---: | ---: |
| All steps correct | 111/120 | 118/120 |
| Missed complete octave | 7/136 | 2/136 |
| Advanced on one key | 2/104 | 0/104 |

The gains came from just four recordings. A broader rule rejected two correctly played octave drills, so we dropped it. The revised version preserved the outcomes on 384 two-step drills and on 117 earlier octave cases. **The 120 replays use familiar inputs and on-time worker delivery.** Live WebKit checks also encounter stalls, missed octaves and false advances. They are separate from these timing variations.

Of three live WebKit runs before the leading-hand change, two completed the song test. Both stopped on the single note and advanced on the complete octave. In the third, the player correctly rejected the extra key and accepted its correction, then heard only G3 on the first G3 and G4 octave. The worker was active. These runs used a virtual microphone and a mobile viewport.

In the next three WebKit runs on the revised version, the model repeatedly fell behind. One test stopped at the worker status check after correctly identifying the extra key. One missed the corrected chord and one missed the final octave. None completed the full test.

We repeated the three scenarios with model timing measurements on each version. **One of three runs finished on each version.** The revised listener missed one complete octave and the other failure occurred at the status check. The previous listener missed one correction and also failed a status check. In the revised run that missed the octave, processing took 33 ms on average for each 32 ms of input, with the 95th percentile at 53 ms. The worker still showed as active. The test now prints processing times by session on failure. These are host timings and do not establish the cause of a miss on an iPhone.

In a further WebKit run the new timing report showed 90.6 and 79.9 ms per 32 ms frame across two worker sessions. The song correctly stopped on the extra key during recovery but named A♯4 and F5 instead of A♯3. This is a feedback error even though the score stayed in place.

### When only the bass registers

In one simulated WebKit song run, G3 alone correctly left the marker in place. The following G3 and G4 also failed to advance. At the deadline the worker was 16 blocks behind. Even after it caught up, the estimate for G4 peaked one frame after G3 and the model never reported G4 as active.

At `67eb514`, for an isolated, ungraded octave where the mic heard just the lower key, the listener could use an upper estimate spanning two model frames. It required a strong bass attack, a distinct later peak, evidence for both strings and two strong upper harmonics in two windows 96 ms apart. In a phrase, a simultaneous upper reading can instead be caused by the bass alone. If the lower string still dominates in both windows, the player withholds credit for that disputed octave.

To isolate the model timing, we used 23 previous virtual microphone runs of the same song. We shifted the start of the model clock by 0, 8, 16 and 24 ms on 22 runs and by every whole millisecond from 0 through 31 on the missed example. We supplied the same ambiguous mic reading of G3 to both versions for each attempt. On this deliberately difficult check, accepted complete octaves rose from 125 to 129 of 136 and false passes fell from six to two of 104 single keys. These outcomes share both the audio and the instrument. The separate 384 [octave drills](#repeated-bass-and-octave-drills) and 117 previously tested two-key octave cases showed no changes.

We then replayed the **same 120 variations** through the practice engine with its own microphone decisions, score changes and simulated on-time worker delivery. Both versions stopped on the initial extra key and advanced on its correction in all 120 replays. A successful sequence must also stay on the right score position through both following attempts.

| Song sequence | Before the octave change | After |
| --- | ---: | ---: |
| All steps correct | 103/120 | 111/120 |
| Missed complete octave | 11/136 | 7/136 |
| Advanced on one key | 6/104 | 2/104 |

All eight changes came from timing variations of the same missed example. The other 22 runs produced no gains or losses. We used local model predictions and saved virtual microphone input for this development check. It cannot measure accuracy across players or phones.

In six further live runs with WebKit and a virtual microphone, four completed the [song retry](#reproducing-the-song-retry). One displayed only G3 at the first three-note check. Another correctly stopped on G4 alone but heard only G3 on the following full octave. The worker still showed as active. These intermittent misses remain open. The integration test now prints recent changes to the score cue, heard notes, feedback and listener status on failure.

### What happens when the worker falls behind?

The worker can finish recovering between the strike and the acoustic verdict. Previously the reset lost the attack for that step. Practice now retains the interrupted target and the old clock boundary for one event. The same isolated-chord recheck can run if the strike preceded the reset, the target is unchanged and no other decision is pending. Switching inputs or resetting the listener clears this opportunity. There is no extra recording or second attempt at grading a rejected note.

We forced this ordering on four previously captured virtual microphone attempts with a complete octave. Previously all four received retries. The revised listener requested four rechecks and recovered two chords. Although the model heard both keys in all four, two replies took 548 and 555 ms. Both missed the 500 ms deadline and the player kept the ungraded retry.

We also forced the reset just before the acoustic response on the second strike in the 384 octave drills. The machine was running other browser tests during part of this stress test. Of 159 rechecks, 98 took over 500 ms. Six complete chords gained credit and no incorrect chord gained credit through a recheck. Across the entire test, 97/192 complete chords advanced. The ordinary acoustic listener passed 6/64 bass-only attempts and 0/64 upper-only attempts. No held key advanced, but 24/64 held-key attempts gave no response, which counts as a failure.

#### Earlier test during a backlog

Three of six WebKit song tests timed out on the final correct octave while other benchmarks were running. All six passed when run separately. In one of four additional traced runs, the worker was catching up when the player needed it to resolve G3 and G4. The acoustic check alone reported an overlap and heard G3. We cannot establish what caused the three earlier timeouts.

An isolated, ungraded overlap in untimed practice can now get one more check while the worker recovers. The app takes at most 720 ms from the existing local microphone buffer. It requires a quiet lead-in, clean attacks and extra evidence for an octave. It gives up after 500 ms, or sooner if another attempt arrives. Old replies cannot score the next step. No recording is uploaded or saved by the app.

Replaying the four captured virtual microphone attempts with a forced backlog recovered all four G3 and G4 chords. A separate development exercise used the second strike from each of the 384 [octave drills](#repeated-bass-and-octave-drills). We withheld worker acknowledgements from 230 ms before the strike, then ran the pinned model on any requested recheck. We counted the first response only. This is a stress test of one step, separate from the two-step exercise.

* Of 192 complete octaves, 101 triggered a recheck. It recovered five simultaneous and two quiet octaves. In total 98 advanced and 94 received retries.
* Of 192 controls, 58 bass-only attempts triggered a recheck. An earlier candidate passed ten. The revised recheck passed none. Across **all** controls there were still six false advances from the ordinary acoustic check, all bass-only. Another 24 got no response. Both outcomes count as failures.

The live integration test delays acknowledgements on the last chord and requires exactly one recheck and a score advance. All three variants passed in mobile-sized WebKit. Reuse the model and upright directories from [the song retry test](#reproducing-the-song-retry).

```sh
for first in lower upper complete
do
  node test/integration/song-retry.mjs /path/to/model-files ../piano-upright "$first" --stall
done
```

All three normal song runs advanced on the expected steps. One failed its final history check because it counted the initial A♯3 twice. All four subsequent traced runs of that variant counted it once. The original failure had no input trace, so the cause remains open. These tests use a virtual microphone.

## Previously unheard digital piano triads

The frozen listener at `c1645f0` scored **434/448 (96.9%)** in both song practice and the lab. It missed seven correct chords and passed seven chords with one key missing. We counted a wrong verdict or an ungraded retry as a successful refusal on an incorrect target. A missing response would count as a failure on either type of target. Later song and microphone changes have no independent score on this set.

| What the recording contains | Trials | Correct decisions in practice | Correct decisions in the lab | False passes in each | No response in each |
| --- | ---: | ---: | ---: | ---: | ---: |
| All required keys | 224 | 217 | 217 | — | 0 |
| One key missing | 117 | 110 | 110 | 7 | 0 |
| One extra key | 59 | 59 | 59 | 0 | 0 |
| One key substituted | 48 | 48 | 48 | 0 | 0 |

In practice the seven missed chords all received wrong verdicts. For the 117 omissions, 83 received wrong verdicts and 27 prompted retries. No trials advanced with unchecked keys.

We fixed the code, selection rules and controls before running inference. The source is David Roberts’ [Piano Triads Wavset, version 13](https://www.kaggle.com/datasets/davidbroberts/piano-triads-wavset/versions/13) (CC0). These are isolated chords recorded from a digital piano. All share an instrument. This exercise cannot test held notes, room acoustics or a physical phone, and is excluded from the reliability gate. The recordings were new to this evaluation. We cannot independently verify the upstream model's training history.

Of 432 recordings, 360 have rows in the supplied CSV. Eight rows disagree with the notes implied by the filenames. A further 128 contain at least one key outside MIDI 36–88. The remaining 224 unique clips include 91 major, 90 minor and 43 diminished triads. The author's C in octave 5 is MIDI 60. Each clip supplies one correct target and one control chosen by the concert procedure using its WAV filename and an empty held-key list.

The script verifies the archive digest, preserves the 44.1 kHz rate and recorded levels, duplicates mono to stereo PCM16 and adds 250 ms of silence. It marks the first sample above 0.001 in absolute value for scoring only. We used the standard first-response window and A4 = 440 Hz. To reproduce with NumPy, SciPy and the pinned model files, run the following outside any published audio directory.

```sh
python3 tools/prepare-acoustic.py digital-triads ../piano-digital
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-digital --details
```

## Independent test on an acoustic upright

The Pages listener at `301f6dd` made **233 correct decisions out of 238 (97.9%)** on previously unused recordings. We fixed the controls and the listener before running inference. The lab and song player gave the same totals.

| What the pianist actually played | Trials | Correct decisions | Wrong advances | No decision |
| --- | ---: | ---: | ---: | ---: |
| All three required keys | 119 | 119 | 0 | 0 |
| One key missing from a four-note target | 62 | 57 | 5 | 0 |
| One extra key against a two-note target | 31 | 31 | 0 | 0 |
| One key substituted | 26 | 26 | 0 | 0 |

The player correctly withheld credit in 114 of 119 negative trials (95.8%). Of these, 95 gave a wrong verdict and 19 requested an ungraded retry. All 119 correct chords advanced without any unchecked keys.

One Yamaha Disklavier MX100A played 17 minor triads at seven velocities. A microphone a few centimetres from the strings recorded the sound. These are isolated MIDI-controlled attacks. They cannot measure performance across players, phone microphones, rooms, major chords, held notes or rapid passages. Even treating each clip as independent, the one-sided 95% lower bounds are only 97.5% for verification and 91.4% for rejection. Shared instruments and repeated voicings further limit what we can infer. The test is excluded from the reliability gate.

The source is Riccardo Simionato’s [Piano Recordings Single Notes, version 5](https://www.kaggle.com/datasets/riccardosimionato/pianorecordingssinglenotes/versions/5), [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). The preparation script takes the recorded `y` array from both partitions, as identified by the [author’s loader](https://github.com/RiccardoVib/STN_Neural/blob/47b9237799836b83b77448451bdb35f57b4ab8e6/Code/Chords/DatasetsClass.py). It excludes the mix of individual notes, `y_sum`. It verifies the source digest and reads the stored numeric arrays and note names without executing pickle instructions. All 119 pitch triples agree with the accompanying fundamental-frequency labels. The studio acquisition rate was 48 kHz. The distributed arrays match 24 kHz, checked against the labelled fundamentals and their first two overtones before testing.

We preserve recorded levels, duplicate the mono signal to stereo PCM16, add 250 ms of silence before each clip and use 440 Hz throughout. Each file has a unique digest. Each has a matching target and a single altered target generated from its index using the concert protocol. The first decision in the same scoring window counts. There is no use of the known attack time or the control type in the detector. The audio and processed files stay outside the website.

To reproduce with Python 3.11 or later, NumPy and the pinned model files, run the following. The download is about 343 MB.

```sh
python3 tools/prepare-acoustic.py disklavier ../piano-upright
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-upright --details
```

### Reproducing the song retry

A separate integration test uses the same upright dataset after evaluation. The first step of the two-hand arrangement of Auld Lang Syne expects G3 and D4. The virtual microphone supplies a recorded G minor triad containing an additional A♯3. The score must stay in place as that chord fades. The readout must include all three pitches. A graded extra must appear once in the practice report. An ungraded retry must leave the report clear. The test then uses two of the app’s piano samples to supply the expected keys 160 ms apart.

The next step asks for G3 and G4. G3 on its own must leave the score in place. Playing both keys must advance it. The next two steps have the same note names, so the test checks the position of the marker on the sheet music. Back must stop the microphone.

The extended test caught a false advance. G3 triggered a series of weak estimates for G4 while only G3 was active in the model. A cutoff based on the relative strengths of those estimates still failed on other runs. With a two-key octave, the listener now checks for activity on the upper key when the bass is the only sounding string the model identifies. A clear simultaneous attack on both keys with continuing upper activity can also verify an octave split between the hands. During another run the entire rejected chord triggered again as it faded. The player now withholds model-assisted credit if that happens, even if the extra key's second attack is quieter.

Four of five runs then passed, with one timeout on the complete octave. The listener could discard a sustained key when its attack estimate dropped away. We corrected that case, although the failed run had no trace to establish its cause. Five of the next six runs passed. One still advanced on the bass alone. In a separate trace of a false advance the model reported attacks on both keys while the acoustic listener heard only G3. On a disputed simultaneous attack with a weaker model reading for the upper key, the player now looks for that key in two subsequent frames within 96 ms. It uses the existing decision window.

With this check, five of six runs passed. One still advanced on G3 alone. In a separate trace, the model put the two genuine attacks one frame apart and reported continued activity on G4 for 11 frames, but practice did not advance. The isolated octave check now allows one frame of separation. On the first implementation, four of six song runs passed and two timed out on the correct octave. In the concert replay it also incorrectly accepted C2 and C3 when the pianist added C4. A strong, sustained third attack now prevents this recovery. That restored the refusal on this recording.

**At `7238230` the multi-step test was intermittent.** Three of six serial runs completed. All six stopped for the extra key. One timed out waiting for the staggered retry. Of the remaining five, one advanced on G3 alone. Of the four that held on G3, one timed out on the complete octave. The harness stops at the first failed assertion. Audio delivery and scheduling vary between runs. These are repeated tests of one exercise, and comparisons between runs cannot establish whether a change caused a difference.

### Replaying the microphone input

In a further eight runs at `7238230` we saved the virtual input locally. All eight replays reproduced the original sequence of practice decisions, including one missed full octave. The first two attacks were together, but the model gave a slightly higher score to another bass attack 224 ms later. The listener now checks whether the upper key sustained from the first pair of attacks. This gave the intended sequence in all eight replays.

Using only the left channel let G3 alone through in six of eight replays. Using only the right channel missed three complete octaves. Comparing the overtones of two bass strikes reduced the left-channel false advances from six to one. All three right-channel misses remained. These deliberately altered inputs explain why picking one channel is risky.

A second test added G4 alone and two consecutive complete octaves. Eleven of twelve trials passed with just the timing change. In the other trial a quiet A♯3 slipped through in the initial chord. Its model score was only 0.67, but it sustained with three distinct harmonics. We now check that evidence on isolated chords and guard against a second, weak model trigger while the same rejected notes are fading. On that input the score now stays in place through the decay.

We compared 280 targeted checks on 200 previously used clips with the earlier release, reusing the same model frames. The selection included the 117 two-key octave cases and candidates for the quieter extra-note check. The lab and song verdicts were unchanged, including their existing mistakes. There were 231 checks on concert recordings, 42 on the upright and seven on sample mixes.

After the changes, **all nine serial WebKit runs passed**. We ran each first attempt three times. Each run stopped on the extra note and took the corrected G3 and D4. The six single-key attempts stayed in place. All three complete first attempts and all nine final octaves advanced. We checked the note display, score marker, extra-note count and microphone shutdown. Scheduling can still vary, and nine passes do not establish reliability.

With Playwright WebKit installed, supply the verified model assets and the directory prepared above. The last argument selects the first attempt at the octave. Every run ends with a complete octave.

```sh
node test/integration/song-retry.mjs /path/to/model-files ../piano-upright lower
node test/integration/song-retry.mjs /path/to/model-files ../piano-upright upper
node test/integration/song-retry.mjs /path/to/model-files ../piano-upright complete
```

This checks the app in mobile-sized WebKit with a local model cache. It does not measure iPhone hardware or add any new independent trials.

### Interruptions in the virtual microphone

During testing the simulated microphone occasionally delivered identical, nonconstant runs of 128 samples in succession. A discontinuity like that can look like a new strike. One early run moved to the next bar incorrectly. In five further runs the score stayed put, but twice the displayed notes were wrong. We did not capture the input of the original failures and cannot attribute all of them to this effect.

In a separate stress check we copied two to seven 128-sample chunks at different positions in the same recorded upright chord, resampled to 44.1 kHz. Across 24 variations, nine produced a second practice response during the decay, including two new wrong verdicts. The updated microphone path produced one correct extra-key verdict in each variation and no second response. Neither version falsely advanced in this controlled check. We also replayed six WebKit captures of that virtual input through the filter. Each yielded one correct extra-key verdict. These tests reuse one chord.

The filter removes up to two immediate repeats of an exactly matching, varying 128-sample block. It preserves distinct attacks and subsequent blocks of a continuously periodic input. Calibration and timed performances bypass the filter. Both listeners receive the same samples. None of the 917 training, validation or regression excerpts contained such a repeat at the input block boundaries.

One of six full WebKit trials with the filter still replaced the readout with G3 during the decay. For an untimed chord rejected for an extra key, we now also compare the microphone energy before and after a suspected second strike. If the same pitches are all still sounding and there is no new model attack outside that chord or increase in energy, a partial reading can leave the first correction intact. The check can suppress an unsupported overtone of the extra note. It never turns a rejection into a pass. A genuine quiet replay of the same mistake under pedal can still be difficult to distinguish from a fading chord.

After the decay change, five of six WebKit trials under heavy CPU contention and two of six run separately still had incorrect note displays. In a further instrumented trial, we captured a missing A♯3. The virtual microphone inserted 128 zeros 406 ms into the chord, shifting the subsequent audio by exactly 128 samples. Replaying the input without that insertion identified the extra note correctly. Untimed listening now skips a single all-zero block between two non-silent blocks. At 44.1 kHz this is 2.9 ms. It preserves a pause of two or more blocks in full. We have no evidence that the physical iPhone microphone behaves the same way.

With both filters, offline replay of the six instrumented inputs returned one correct extra-key verdict each. None of the 917 concert clips contained an isolated silent block. Six consecutive WebKit song trials all withheld credit for the extra note and advanced on the staggered retry. In one, the readout then showed “Unclear”. The player now ignores an empty, ungraded response whose strike predates the current step. The safeguard leaves all pitches and scored verdicts intact.

All six subsequent serial runs of the WebKit song test passed, including the readout, practice log and microphone shutdown. We did not repeat the CPU stress run on this final version. Repeating one chord through a virtual input checks the software path. It provides no estimate of real phone accuracy.

### Why can F3 disappear on a phone?

In mobile-sized WebKit we sent the same simulated mono signal to the live microphone path. Two of the F attempts lost much of the F3 fundamental. Their first 20,000 samples from the attack, excluding the first 128, exactly matched a clean attempt averaged with a copy delayed by 128 samples. At 44.1 kHz the delay is about 2.9 ms. That mix cancels frequencies around 172 Hz, close to F3. In a separate check of WebKit's two input channels we observed the left and right channels taking turns lagging by one block. This demonstrates a possible browser failure. It cannot tell us what happened on any particular phone.

The audio worklet now uses the leading channel when a full, varying 128-sample block is an exact copy of the other channel's previous block. Otherwise it keeps the normal downmix. A missed G4 had a different cause in the simulated input. We found two all-zero blocks about 50 ms into the attack. Untimed practice now checks whether the waveform continues smoothly across such a gap. It preserves discontinuous two-block pauses and all longer pauses. Timed practice keeps the original sample count.

To reproduce the input checks, prepare the 432 Hz set in the [timing exercise](#does-the-chord-depend-on-when-it-starts), then run the following command.

```sh
node test/integration/mic-transport.mjs ../piano-432
```

The test independently injects a delayed left channel, a delayed right channel, one silent block and two silent blocks into each of 96 inputs. The worklet and untimed filter preserved the original samples in all 384 cases. These are checks of the microphone pipeline. They contribute no additional independent recordings to the accuracy estimate.

Before these two input changes, two overlapping WebKit runs verified 21 of 24 full chords at A4 = 432 Hz. Both versions of the chord scorer missed the same two F attempts and one C attempt on identical microphone inputs. Replaying that C input with the two-block repair recovered G4. A subsequent single WebKit session verified 24 of 24 full chords. The sessions differed in load and timing, so the change in live scores is descriptive. All used the lab samples in a virtual microphone, with no physical iPhone or room.

### When does removing silence make things worse?

During the octave checks a later WebKit session verified 23 of 24 full chords. Both the previous and revised scorer missed F3 on the same captured input. About 70 ms into that F chord the simulated input contained one silent 128-sample block followed by the average of two consecutive blocks from a clean take. Skipping that silent block shortened the attack. Replaying the raw input with no repairs verified F3. Replaying with the previous repairs lost F3.

Untimed practice now checks waveform continuity across both one-block and two-block gaps. It leaves a discontinuous gap in place. This recovered F3 on the affected input. Of 72 virtual microphone captures, 12 had different filtered samples under the two rules. We ran the model again on those 12. The other 11 full chords passed with either rule. The six previously captured song retries still identified the extra key correctly.

A fresh mobile-sized WebKit session at A4 = 432 Hz verified 24 of 24 full chords, eight each for C, F and G. The simulated microphone timing varies between runs. Only the replay of the same captured input isolates the effect of the change. Neither check estimates physical phone accuracy.

### When the two channels drift further apart

Another session at 432 Hz verified 23 of 24 full chords. About 20 ms into the missed C, WebKit delivered 15 silent blocks (43.5 ms) followed by 238 blocks that matched a clean input averaged with a copy delayed by 15 blocks, sample for sample. Replaying this input lost C4 and G4 on both versions of the listener. In a controlled comparison the silence alone lost neither key, while the delayed mix alone lost G4.

The worklet keeps two packets of channel history plus a block to check the match. It tests offsets of up to 16 blocks. Beyond one block it requires two consecutive, varying blocks that match exactly in one direction. Otherwise it keeps the normal downmix. This adds no buffering time and leaves the long silence intact. We reconstructed the two channels from the clean take, verifying the match to the observed mix. With either channel leading, the worklet switched on the second matching block and the listener verified all four keys. This is a controlled simulation. Only the mixed output was available from the failed attempt.

The microphone transport test also introduces this longer delay with each channel leading across all 96 inputs. All 192 checks kept the gap, averaged the channels until the second match and selected the leading channel afterwards. The original 384 checks also passed.

## Earlier development results

**The 98% goal is still open.** The WebAssembly concert replay scored 280/304 (92.1%) on the same performances previously used for independent evaluation. These recordings now serve as regression tests. The reserved concert recordings remain unused. We still lack independently logged key presses on an acoustic piano recorded by a phone.

| Song practice | Last independent test version (`d6c92cd`) | Prior release (`a2f10cb`) | Earlier replay |
| --- | ---: | ---: | ---: |
| Regression decisions on 152 recorded performances | 276/304 | 276/304 | 280/304 |
| Validation decisions on 125 other performances | 228/250 | 230/250 | 231/250 |
| Complete C, F and G chords verified | 36/37 | 37/37 | 37/37 |
| C, F and G omissions or held notes accepted | 0/34 | 0/34 | 0/34 |
| Melody notes accepted before a chord | 99/133 | 121/133 | 121/133 |
| Correct note followed by correct chord | 93/124 | 109/124 | 110/124 |

The regression run missed **17 correct chords** and made **seven false passes**. The player accepted five of 55 extra keys, two of 44 missing keys, none of 18 held keys and none of 35 substitutions. The lab produced the same totals. The one-sided 95% lower bounds for accepting correct chords and rejecting controls were 83.7% and 91.5%. These describe the replay only, since we have already seen this material.

The validation run missed **15 correct chords** and made **four false passes**. The player accepted three of 43 with a missing key, one of 31 with an extra key, none of 18 held keys and none of 33 substitutions. The lab made 230/250 correct decisions. Both paths returned decisions on every trial in both runs. Both verified all 12 complete phone-sample mixes and withheld credit on all 12 omissions. The 71 C, F and G examples come from 47 performances and informed development.

On the larger training split, song practice made 1,202/1,280 correct decisions (93.9%) with cached model predictions, up from 1,201 at `a041ead`. It missed 49 of 640 correct chords, including three with no response. It gave credit to 7 of 216 omissions, 10 of 169 extra keys, 2 of 96 held keys and none of 159 substitutions. Ten more negative trials had no response. The smaller replays with zero held-key passes therefore do not show that held notes are solved.

For 33 of the 49 missed chords the lab also reported one or more unverified keys. In 24 of those 33 cases an unverified key had the lowest MIDI velocity in the chord, including ties. Across the 640 performances, the player missed 13 of 56 chords whose lowest velocity was 20 or below, and 36 of 584 above that threshold. This is an exploratory comparison on the training recordings.

### What the player sees

The benchmark reports a wrong verdict separately from an ungraded retry. Both withhold credit, so either one is a miss on correct playing. Only a wrong verdict can count against a learner. On an incorrect chord, either prevents a false pass. A missing decision always fails. The table shows the first response to each attack, before automatic following or subsequent attempts.

| Replay | Played | Advanced | Wrong verdict | Ungraded retry | No response |
| --- | --- | ---: | ---: | ---: | ---: |
| Regression | Correct | 135 | 11 | 6 | 0 |
| Regression | Incorrect | 7 | 109 | 36 | 0 |
| Validation | Correct | 110 | 10 | 5 | 0 |
| Validation | Incorrect | 4 | 96 | 25 | 0 |

Compared with `360f027`, one extra-key trial in the regression replay changed from a false advance to an ungraded retry. All other first verdicts in both replays stayed the same. None of these advances included unchecked pitches. The CLI also reports any such advances as `uncheckedPass`, a subset of `advanced`.

A held lower key now needs independent acoustic evidence when a higher key could explain its apparent new attack. A short acoustic extra can clear if the model heard the exact chord, found no evidence of that pitch and the sound after the attack does not support it. The checks can still miss a quiet inner voice or a soft repeated note. In melody practice, two strong simultaneous attacks can trigger an ungraded retry even if they are an octave apart. A separate development replay recognised 488/527 correct melody notes as before. It passed 18/175 two-key attacks against single-note targets, down from 22. Four had no decision. These are stationary-target diagnostics and can overlap the development material below.

### Are the corrections useful?

The player cross-checks the note names against model attacks for wrong chord verdicts. When both listeners agree on an extra key, the feedback can keep a quiet requested pitch that the acoustic listener heard and two model frames support. This avoids labelling the same pitch as missing. The chord stays rejected. The original acoustic event is still available to follow a restart. For a chord that was rejected, a second detection of its fading notes should neither clear the hint nor give credit for a subset. A new attack can be accepted immediately.

We compare what the acoustic listener would have named with the revised hint on the same graded mistakes. This table includes only negative controls with at least two target notes and a wrong verdict. It excludes correct playing, false passes, ungraded retries and single-note targets. A misleading hint names at least one key incorrectly. A partial hint is correct but incomplete. The last column separately checks every pitch in the heard-note display.

| Set | Feedback | Trials | Exact correction | Partial | Misleading | No named error | Exact pitches heard |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Regression | Original | 104 | 57 | 5 | 42 | 0 | 39 |
| Regression | Revised | 104 | 90 | 3 | 11 | 0 | 90 |
| Validation | Original | 84 | 47 | 6 | 31 | 0 | 32 |
| Validation | Revised | 84 | 72 | 4 | 8 | 0 | 72 |

The timing change lets a quiet finger arrive up to three model frames before the main attack. On a targeted replay of 14 development clips selected for timing differences, correct chord approvals rose from four to nine. The same one extra-key control still passed incorrectly. The two larger concert replays above show no overall gain in approval accuracy from this change.

### Repeated and held keys

An acoustic piano can still be sounding when the next chord arrives. When several frequencies grow louder, the listener checks whether the other keys already explain that growth. A weak repeat can earn credit if its own pitch rises, the attack starts with or before the louder fingers, the model supports it across two frames and every other target has a clear attack. This uses the existing audio and adds no wait for another frame.

A repeated extra key can also be quieter than the earlier strike. A strong, distinct new attack with continuing activity can flag that extra even without a large change in volume. For neighbouring semitones and harmonically related keys, the listener still checks the acoustic evidence. An earlier candidate caused an unnecessary retry on a correct E3 chord when the model reported F3 as well. That example is now a regression check.

Of the same 640 training performances, 477 have at least one repeated or held key. We use the MIDI key log alone to choose the following trials.

* For each chord containing a key pressed in the previous 960 ms, check the complete chord once.
* For each repeated key, remove it from the score. The player has now pressed an extra key.
* For each different key already down when the chord starts, add it to the score. A required new attack is missing even if the old note is still audible.

This table records the earlier comparison at `b8abadc`. See [current results](#current-development-results) for the latest repeat replay.

| Song practice | Trials | Advances at `af164af` | Advances at `b8abadc` | Wrong verdicts | Ungraded retries | No response |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Correct chord with a repeat | 238 | 210 | 210 | 15 | 10 | 3 |
| Extra repeated key | 455 | 88 | 76 | 220 | 130 | 29 |
| Held key instead of a new strike | 665 | 24 | 18 | 530 | 109 | 8 |

Only the first row should advance. No response counts as a failure on every row. In the extra-key exercise one previous false pass became a missing response and one previously silent trial received a correct rejection. The groups share recordings and include multiple controls per chord. They cannot be pooled into an independent accuracy estimate or used with `--require-98`.

Before the octave changes, we checked the detector with fresh WebAssembly inference on 55 of these development recordings. We included all 19 recordings where a song verdict or lab pass changed in either the paired or repeat exercise. We then selected 12 more from each trial type by file digest without replacement. The practice verdict and lab pass status matched the cached predictions on all 184 repeat trials and 110 paired trials. This checks reproducibility on previously heard audio.

Regenerate the training manifest to include the repeated-key labels, then run the exercise separately.

```sh
python3 tools/prepare-acoustic.py paired-train ../piano-development
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-development --repeats --details
```

### What if the missing key is an octave away?

All five false passes in the independent upright test involved an octave. C3 alone produces sound at the frequency of C4. Even the other overtones of C4 can also come from C3. At the start of a phrase, the listener now checks the timing of the model's estimates and looks for additional frequencies when the two attacks coincide. A quiet bass can still qualify when the microphone loses its fundamental but picks up strong odd harmonics.

During a phrase, a single weak estimate without sustain cannot establish both octaves. For a series of faint estimates the listener checks their combined strength, a clear rise in the fundamental or third harmonic, or a rise in several harmonics together. An earlier version relied too heavily on model confidence and lost two correct chords, including F3 in an F major chord. The acoustic checks recovered both.

A strong extra octave with its own attack, continued activity and rising harmonics can prevent a false advance. When three octaves sound together the middle key has no unique harmonic. The listener checks for a strong attack with sustained sound or two model readings after the top key's peak. These checks use the existing listening window.

The exercise keeps the recording unchanged. We check the correct target once, then consider every key one octave above or below a played note within MIDI 36–88. Each candidate appears once per recording. If played, we remove it from the target to test an extra key. Otherwise we add it to the target to test a missing strike. A key already down according to the key log counts as held. A candidate between two played octaves is classed as middle.

| Acoustic upright | Trials | Advances at `a041ead` | Advances now | Ungraded retries now | No response now |
| --- | ---: | ---: | ---: | ---: | ---: |
| Correct chord | 119 | 119 | 119 | 0 | 0 |
| Required lower key omitted | 357 | 16 | 5 | 24 | 0 |
| Required upper key omitted | 357 | 87 | 29 | 328 | 0 |

The lab and song player gave the same pass counts. On the original paired exercise the player now gets 238/238 on these same recordings. The five false passes became ungraded retries. We used these recordings to improve the listener, so the independent result remains **233/238**.

| Concert training clips | Trials | Advances at `a041ead` | Advances now | Ungraded retries now | No response now |
| --- | ---: | ---: | ---: | ---: | ---: |
| Correct chord | 640 | 591 | 591 | 24 | 3 |
| Required lower key omitted | 1,336 | 36 | 26 | 146 | 19 |
| Required middle key omitted | 70 | 54 | 53 | 16 | 0 |
| Required upper key omitted | 1,469 | 182 | 146 | 958 | 19 |
| Lower key held | 52 | 5 | 5 | 3 | 1 |
| Upper key held | 52 | 6 | 6 | 29 | 0 |
| Extra lower key | 362 | 28 | 28 | 93 | 10 |
| Extra middle key | 44 | 15 | 15 | 25 | 0 |
| Extra upper key | 362 | 95 | 91 | 207 | 10 |

Only the first row in each table should advance. Missing responses always count as failures. A held note can still fool the player, and the listener frequently credits a missing middle octave. An early version also rejected a correctly played three-octave chord. The two later model readings recovered that chord in development. These altered targets share the same recordings and cannot count as independent trials for `--require-98`.

At `b8abadc` the player stopped 25 false advances across 23 recordings compared with `a041ead`. We checked the cached predictions against the pinned WebAssembly model on 39 recordings, including all 23 that changed. Song verdicts and lab pass status agreed on 272 octave trials, 78 paired trials, 67 repeat trials and 42 fifth trials.

At `c1645f0` compared with `b8abadc`, 25 more false advances stopped. Twelve became ungraded retries and twelve became wrong verdicts. One became a missing response, which still counts as a failure. All 640 correct-chord outcomes stayed the same. Results on the standard paired, repeated-key and fifth exercises were unchanged.

We ran the pinned WebAssembly model again on the 25 recordings where a verdict changed and 12 other recordings. All 269 octave trials matched the cached replay for the song verdict and lab pass status.

After the two-key octave changes, we replayed all 117 distinct two-key octave targets on 104 concert recordings across training, validation and regression using cached model outputs. One extra upper key in training went from a false advance to an ungraded retry. All other song verdicts and lab pass decisions were unchanged. The table includes this further correction.

Regenerate the upright and training manifests with held-key labels before running the exercise.

```sh
python3 tools/prepare-acoustic.py disklavier ../piano-upright
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-upright --octaves --details
python3 tools/prepare-acoustic.py paired-train ../piano-development
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-development --octaves --details
```

### Can the listener separate a fifth from a bass overtone?

The third harmonic of C3 lies very close to G4. The same applies to F2 and C4, or G2 and D4. A bass strike alone can sound like both keys. Conversely, a real upper note can be dismissed as resonance. During a phrase, the listener checks which key attacked first and whether another string already explains the sound. If the upper key was ringing, a fresh rise at its frequency can distinguish an early attack from continuing sustain. A faint peak that coincides with the bass still needs stronger acoustic support. No second model or additional listening window is required.

We used the 640 training clips with one MIDI-labelled chord per performance. For each clip we examined the pitch 19 semitones above the lowest struck key. In 25 clips it exceeded the test range ending at MIDI 88. When the pianist struck that upper note we checked both the correct score and a score that left the key out. Otherwise we requested the upper note along with all the played keys, separating previously held keys from omissions. A held key here means the preceding MIDI note had not ended at the start of the chord. A released string can still resonate under pedal.

| Trial | Trials | Advances at `360f027` | Advances now | Wrong verdicts now | Ungraded retries now | No response now |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Correct chord including upper note | 73 | 62 | 63 | 2 | 7 | 1 |
| Upper note played as an extra | 73 | 26 | 11 | 9 | 51 | 2 |
| Required upper note omitted | 518 | 6 | 5 | 129 | 376 | 8 |
| Upper note held from earlier | 24 | 0 | 0 | 8 | 16 | 0 |

Only the first row should advance. A missing response always counts as a failure. Of 73 correct chords, ten still failed to advance. Of 73 extra-note trials, 60 were rejected, 11 advanced and two received no response. Both versions used the same cached Online AMT predictions and the actual practice and lab decision code. These are development results. The groups are uneven, some recordings contribute twice and the examples informed the changes. The exercise cannot be used with `--require-98`.

We repeated inference with the pinned WebAssembly model on 111 of those recordings. This included all 73 with a fresh strike, all 24 held keys and the 14 omissions that either version credited or left without a response. The song verdict and lab pass status agreed with the cached replay on all 184 decisions. This checks reproducibility on the same audio.

We checked the two key velocities and their start times in the original performance MIDI for those 73 chords. The listener let an unwanted upper key through in **7 of 21** cases where its velocity was lower than the bass velocity, compared with **4 of 52** when it was equal or higher. Correct chords failed to advance in 4 of 21 and 6 of 52 respectively. When the strikes were within 32 ms of one another, 8 of 60 correct chords failed. With a wider gap, 2 of 13 failed. Velocity measures how the key was struck. It cannot tell us the volume the microphone captured. These small groups suggest testing soft upper notes against a strong bass next.

Regenerate the paired training manifest to include held-key labels, then run the exercise with the pinned WebAssembly model.

```sh
python3 tools/prepare-acoustic.py paired-train ../piano-development
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-development --fifths --details
```

### Does the chord depend on when it starts?

We reproduced a missed G4 over C3 by moving the same recorded-key mix 16 ms later. At A4 = 432 Hz the model reported C3, G3, C4 and E4. The player had been asked for C3, C4, E4 and G4. On F major, two timings made the player advance even though the top C4 was absent. The listener and samples used the same tuning throughout each run.

For an isolated strike, the listener now checks the sound after the initial key noise even when the model splits its confidence across frames. It looks for a strong fundamental and two more harmonics, with a separate key confirming the hand's arrival. It can also question an apparent upper note if its seventh harmonic is unusually weak between two clear bass harmonics. A microphone that loses the whole frequency band provides no such evidence. These checks use the existing audio window and run in both the lab and song practice.

We shifted the start by 0 to 30 ms in 2 ms steps, covering one 32 ms model frame. Each row compares 48 full strikes and 48 deliberate top-key omissions. Results use the pinned WebAssembly model and the first matched decision. The lab and player agreed on all of these decisions.

| Input | Missed full chords at `335453c` | Missed now | Omission passes at `335453c` | Omission passes now |
| --- | ---: | ---: | ---: | ---: |
| First channel, 440 Hz | 1 | 0 | 2 | 0 |
| First channel, 432 Hz | 1 | 0 | 2 | 0 |
| Mono mix, 440 Hz | 1 | 0 | 9 | 0 |

These are repeated timings of **three familiar chords** using the lab samples. This is a regression check for frame alignment. It cannot establish accuracy on independent performances or on a phone microphone. No recording from a player was used to reproduce the symptom.

```sh
python3 tools/prepare-acoustic.py alignment ../piano-alignment
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-alignment --details
python3 tools/prepare-acoustic.py alignment-432 ../piano-432
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-432 --a4=432 --details
python3 tools/prepare-acoustic.py alignment-mono ../piano-mono
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-mono --details
```

### What if the top note is quieter?

We extended the same interval check to 13 bass pitches from C2 through C3. Each target includes the bass, its octave, a major third above the octave and the fifth. We used the app's mono piano samples at four start offsets (0, 8, 16 and 24 ms). Only the upper key changes level. A second run at each offset drops it by 9 dB and a third omits it. The first matched lab and practice results agreed, with no missing decisions.

| Upper key | Expected | Advances at `335453c` | Advances now |
| --- | --- | ---: | ---: |
| Normal | Advance | 47/52 | 47/52 |
| Quieter | Advance | 35/52 | 35/52 |
| Absent | Withhold credit | 9/52 | 7/52 |

The listener still missed 17 quieter keys and five full-volume chords, and passed seven omissions. Reusing the same samples across timings and pitches makes this a development exercise. It is excluded from the independent test.

```sh
python3 tools/prepare-acoustic.py balance ../piano-balance
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-balance --details
```

### Can a bass overtone stand in for the lower right-hand key?

In a C major chord with C3 in the bass, C4 is the lowest key in the right hand. Some microphone tests gave credit for C4 when only C3, E4 and G4 were present. The same problem occurred in F and G. The bass produces overtones at the upper key’s frequencies.

We sent the app’s recorded piano samples through the deployed lab at `ba534eb` using a virtual microphone in mobile-sized WebKit. We matched A4 at 432 Hz. Of 24 complete C, F and G attempts, 23 passed. One missed G4. Of 12 omissions the listener withheld credit ten times, passed a missing G3 once and gave no reading for C without E4. The copied report only included the 14 of 15 prompts with a reading. We counted the missing response as a failed check.

We then isolated the lower right-hand key. In another 24 virtual microphone attempts, we alternated full chords with omissions at four offsets spanning a 32 ms model frame. We captured those inputs locally. Before the change, all 12 complete chords passed, as did nine of 12 omissions. Replaying the same inputs after the change verified all 12 complete chords and withheld credit on all 12 omissions in both the lab and the song player.

For a disputed simultaneous octave in a larger chord, the listener now checks the second and fourth harmonics of the upper key. If they are weak at the attack and the fourth disappears during sustain, the listener can request a retry. The check requires neighbouring frequencies to be audible on each side. A faint but sustained fourth harmonic protects a quiet key from this check.

We also varied the bass from C2 to C3, using four timing offsets, a mono mix and the left channel. The numbers below count **advances** in the lab and in untimed practice. Only the first two rows should advance.

| Lower right-hand key | Trials | At `ba534eb` | With harmonic check |
| --- | ---: | ---: | ---: |
| Normal level | 104 | 96 | 96 |
| 9 dB softer | 104 | 72 | 72 |
| Omitted | 104 | 37 | 6 |

The remaining errors include 40 rejected complete chords and six omissions that passed. All 312 trials use familiar samples and helped develop this check. They do not provide an independent accuracy estimate.

```sh
python3 tools/prepare-acoustic.py octave-balance ../octave-balance
node tools/benchmark-acoustic.mjs /path/to/model-files ../octave-balance --details
```

#### Regression results on earlier recordings

We also replayed the earlier paired recordings using cached model frames. The following are practice decisions. Every trial gave a response. A retry on a correct chord counts as a miss. A retry on an incorrect target counts as withholding credit.

| Recordings | Correct decisions | Missed correct chords | Passed omissions | Passed extras | Passed held keys | Passed substitutions |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Upright | 238/238 | 0/119 | 0/62 | 0/31 | — | 0/26 |
| Concert validation | 231/250 | 15/125 | 3/43 | 1/31 | 0/18 | 0/33 |
| Concert regression | 280/304 | 17/152 | 2/44 | 5/55 | 0/18 | 0/35 |

The lab had one more false pass on an extra key in validation. The recordings were used previously, including the earlier independent test. These results do not replace the original scores on unheard recordings. Both concert sets remain below 98%.

### Melody and next-chord exercise

133 of the 640 training clips contain an earlier separated MIDI note between 320 and 960 ms into the excerpt. It must have at least 180 ms since the previous attack and 240 ms until the next. The last eligible note is selected before running recognition. In 124 of those clips the next attack is the labelled chord. The practice listener starts with the melody key and changes target only when it awards credit. The exercise checks untimed microphone advancement with a simulated worker. It excludes app navigation, lesson scoring and automatic following after mistakes.

For each control the test changes the melody target by a semitone or an octave using the audio file digest. At the marked note, the player at `d6c92cd` passed four wrong octaves and the current one passed none. In the current run, 12 of 133 controls advanced before the scoring window, and seven had no decision there. A preceding note can genuinely match the control, so early advances are reported separately. Neither group counts as a successful rejection. The current player gave no decision for three correct targets. We reused the model outputs for the release comparison and spot-checked the replay against the pinned WebAssembly runtime.

To reproduce, regenerate the development manifest with the current `paired-train` command below and run the following in the repository. The input is the same audio used in the paired test. The `--melody` exercise cannot be used with the reliability gate.

```sh
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-development --melody --details
```

## Last independent paired test at `d6c92cd`

**Song practice made 276 correct decisions out of 304 (90.8%).** The previous version made 222 (73.0%). This falls short of the 98% goal. These are decisions about matching a written chord in a concert recording. Microphone quality, iPhone performance, full-song tracking and the accuracy of individual pitch names need separate checks.

| Listener | Correct chords verified | Wrong scores rejected | False passes | Missing decisions | Total correct |
| --- | ---: | ---: | ---: | ---: | ---: |
| Practice at `7bfb6bf` | 111/152 | 111/152 | 33 | 18 | 222/304 |
| Practice at `d6c92cd` | 133/152 | 143/152 | 9 | 0 | 276/304 |
| Lab at `7bfb6bf` | 104/152 | 129/152 | 15 | 18 | 233/304 |
| Lab at `d6c92cd` | 133/152 | 144/152 | 8 | 0 | 277/304 |

The updated player accepted six of 55 performances with an extra key, two of 44 with a missing key, one of 18 with a held key in place of a new strike and none of 35 substitutions. The player still missed 19 complete chords. The lab and player have different decision deadlines.

That player also got 228/250 on the validation recordings. On the earlier C, F and G study, both paths verified 36/37 complete chords and accepted none of the 34 controls, compared with 20/37 and four false passes in the original lab. Those three chords informed development.

Both paths verified all 12 complete phone-sample mixes and withheld credit on all 12 omissions. The mixes share individual key recordings. Of 18 unlabelled phone excerpts, the updated lab agreed with three candidate scores, down from four. The audio has no key log, so the direction of that change is inconclusive. We still lack labelled smartphone performances.

### What changed

The worker now reports sustained keys separately from attacks. During a phrase the listener uses earlier activity and the change in pitch strength around the attack to help distinguish a new key from a ringing string. For isolated attacks, a short burst of model extras needs support in the sound after the initial key noise. A fresh group of model attacks can recover a missed acoustic transient, but a single fading pitch cannot. The song player rechecks disputed chords and can request a retry without assigning a new error. It accounts for the tuning from Coach in both the model input and the audio clock.

### Protocol

- We excluded every recording used in the earlier C, F and G study. Development used recordings from the MAESTRO training partition, including additional passages from the same performances. Validation used 125 other recordings. We froze the detector before scoring the remaining 152 eligible recordings from the official test partition. The selection seeds and label generator are in [prepare-acoustic.py](../tools/prepare-acoustic.py). The test partition is now a regression set. The commands below run the checked-out code. Use commit `d6c92cd` for the exact historical result. Further tuning needs new recordings for an independent estimate.
- Each recording supplied one MIDI-labelled chord with two to five new notes, spanning at most 120 ms in MIDI pitches 36–88. The preceding gap was at least 300 ms and the next attack at least 550 ms after the start. These gaps favour separated chords. Rapid passages and notes below C2 are outside this test.
- We replayed the identical audio twice. One score matched the MIDI. The other asked for a missing, different or previously held note, or left out a played key. We picked that change by a hash of the recording and position before listening. The first matched verdict counted, including an uncertain verdict that withheld credit. A missing verdict counted as a failure on either trial. This measures acceptance and rejection, so a rejection can still give incomplete pitch feedback.
- The model ran on the original downmixed piano audio using the pinned WebAssembly runtime and 1,024-sample blocks. We reused its frame outputs for both score targets and releases. The replay runs the actual lab and practice decision logic with simulated worker delivery, without network delay or a worker backlog. One score stays selected through each excerpt. We use the reference time only for clipping and scoring. The hit window runs from 90 ms before to 140 ms after the MIDI onset.
- The two decisions from the same recording are correlated. The optional gate computes exact one-sided 95% lower confidence bounds separately for verification and rejection. For practice these were 82.2% and 89.9%. The gate requires both bounds above 98% in both modes. This assumes independent recordings within a class. Performances can share equipment, players and rooms.

### Reproduction

Use the dependencies and model files listed at the end of this page. All audio stays outside the published repository. The final command exits unsuccessfully when the reliability gate is missed.

```sh
python3 tools/prepare-acoustic.py paired-train ../piano-development
python3 tools/prepare-acoustic.py paired-validation ../piano-validation
python3 tools/prepare-acoustic.py paired-test ../piano-test
node tools/benchmark-acoustic.mjs /path/to/model-files ../piano-test --require-98
```

### Slower verifier experiment

We also tried [Kong et al.’s high-resolution model](https://doi.org/10.5281/zenodo.4034264) using the [Piano Duet live ONNX conversion](https://huggingface.co/ericfithian/piano-duet-live-transcription-onnx/tree/a9391f1876dffd1215b9f78de0429a7fa3a02e24) (CC BY 4.0). For offline analysis we kept only the dependencies of the onset output. Neither the model nor the recordings are bundled here.

For each distinct group of Online AMT attacks we analysed 400 ms before and after its estimated onset. The two-model exploratory comparison weighted the high-resolution attack scores twice as heavily as Online AMT. It got 290/304 decisions correct, missing 11 complete chords and accepting three wrong scores. This is a model experiment using the same recordings, with no live song scheduling. Even the smaller onset graph took over two seconds per 800 ms window in a loaded, single-thread WebAssembly test here. That measurement does not predict iPhone performance. The live player keeps the original model and download size.

## Original three-chord study

**The earlier listener verified 20 of 37 complete four-key chords in recorded performances.** It also verified one of 18 chords whose top key was absent and three of 16 whose top key was already held. We should improve how the listener handles ringing notes before using these checks for strict grading.

This is an offline replay through the Listening lab at revision `2260600`. It uses the same Online AMT weights, resampler, 1,024-sample input blocks, strike detector and combined chord check as the lab. The model and detector reset at the start of each clip. The tests omit room calibration, browser mic processing, device load and the song player's separate timing and fallback rules. A failed verification can mean an unclear reading or no reading at all. It does not imply a player error.

### Acoustic performances with known keys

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

## Precision piano profiles

Precision setup stores two normalised harmonic measurements per isolated key. It uses three right-hand chords and nine two-handed takes to estimate the relative strength of each key in the chord. The two louder-hand prompts require a change of at least 2 dB in the estimated bass-to-treble ratio compared with that piano's even take. The room measurement, tuning and sample levels are local to the selected profile.

The matcher fits a non-negative weight for each key, then leaves one key out at a time. If the remaining strings explain the observed harmonics, the omitted key is unconfirmed. Both time windows must support each key. During practice the combined listener uses the match only to resolve uncertain readings with corroborating model evidence. A missed octave onset needs a newly sustained upper pitch, the lower key in the acoustic reading and strong attacks on the rest of the chord. The matcher cannot overrule an explicit dispute or extra note.

The six recognition prompts are different combinations of the measured keys. They are never used as calibration samples. Their score records the profile matcher’s response to the first usable take, including any playing slips, without the neural model. Rechecking measures unclear keys individually before repeating the test.

Run `node --test test/unit/precision.test.js` for the controlled checks. Using the app's isolated samples at three start offsets, the matcher verified 36 complete combinations and flagged the omitted key on 108 trials. With a simulated missing octave onset and sustained model evidence, 18 complete combinations that previously stayed unresolved advanced. The personalised rule did not promote any of the omission trials. These results exercise the decision rule on familiar samples. They do not measure performance on new instruments or in new rooms.

## Bass calibration and score recovery

An isolated bass note can have a second or fourth harmonic louder than its fundamental. In a disagreement about an extra octave, the combined listener checks two 140 ms windows of the same attack. It can recognise the lower string from its odd harmonics and the gaps between them, or compare the first ten harmonics with the selected piano profile. A change concentrated in the even harmonics is evidence of an added octave. This check applies only to an already verified single bass target. It cannot excuse a missing note in a written octave.

The calibration regression uses the app’s isolated piano samples. It holds the disputed model reading fixed and changes the waveform. All 11 bass keys resolved as single notes at a different playback level, both aligned and shifted by 10 ms. Adding a real upper sample at equal, half and quarter amplitude prevented the override in all 33 checks. This isolates one decision rule. It does not measure accuracy on new pianos.

We also replayed the 384 two-step drills below against the previous listener and the updated listener. For supported bass keys, we used the first isolated attack as a reference for this comparison. All outcomes were unchanged. The complete octave advanced in 148 of 192 trials and no incomplete octave advanced. In a separate stress test with a *single* bass key requested on both strikes, extra keys were sometimes accepted by both versions. The second step advanced on 25 of 64 simultaneous octaves, 37 of 64 quieter octaves and 57 of 64 staggered octaves. A late upper note can arrive after the single-key decision.

In untimed microphone practice, a sequence of three to five strikes can locate a unique passage across a bar line. Model evidence can help locate the passage but cannot confirm the final step alone. Tests cover ambiguous repeats, a missing hand, a stale score position, changes of hand, a long pause, a backward restart, skipped-note review and removal of provisional mistakes from Results.

## Repeated bass and octave drills

The player first expects a single bass key. After it advances, the player expects the same bass and its octave together. The lower string already produces sound at the upper pitch. We use odd harmonics to match the earlier bass level and check how the even harmonics change. Recovering a quiet upper note requires evidence at both the attack and the sustain, along with model support. A similar bass attack can also cast doubt on an apparent second key.

We used the app’s piano samples at 16 bass pitches from C3 to D♯4. Each trial has two frame offsets and two channel choices, a mono mix and the left channel. The second strike comes 680 ms after the first. The player receives only the current target and audio. A decision must fall within 90 ms before to 140 ms after the intended strike. A late false advance still counts against the listener.

| What happens on the second strike | Correct at `7238230` | Correct after changes | Missed full octave | False advance | Blocked on first key | No decision on second |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Both together | 49 | 51 | 11 | 0 | 2 | 0 |
| Upper 9 dB softer | 31 | 38 | 24 | 0 | 2 | 0 |
| Upper 90 ms later | 59 | 59 | 3 | 0 | 2 | 0 |
| Bass alone | 62 | 62 | 0 | 0 | 2 | 0 |
| Upper alone | 62 | 62 | 0 | 0 | 2 | 0 |
| Upper struck while bass held | 39 | 39 | 0 | 0 | 2 | 23 |

Each row contains 64 trials. For the first three rows a correct result requires both steps to advance with all keys verified. For the others it requires an explicit refusal or retry at the second step. In 20 of the 23 inconclusive held-bass trials the player can now display the new upper note and suggest playing both again. These remain ungraded and earn no test credit. All 12 blocked starts involved C♯3 with a suspected extra octave.

Complete sequences improved from 139 to 148 of 192. The other 192 sequences produced 163 refusals, six blocked starts and 23 inconclusive responses. The sample recordings repeat across trials and we used these results during development. This exercise cannot be used for the independent 98% gate.

```sh
python3 tools/prepare-acoustic.py octave-drills ../octave-drills
node tools/benchmark-acoustic.mjs /path/to/model-files ../octave-drills --details
```

## Private phone replay

Use this offline check for acoustic piano sessions with independent records of physical key presses. The tools require Python 3, Node and the pinned model files. Nothing is sent to the app. Keep recordings, key logs, prepared excerpts and reports private and outside the repository.

The current paired gate requires a **fully verified first pass** for a correct performance. A later pass cannot rescue a miss. For a control the gate requires a matched response and no pass from 90 ms before the labelled strike through the end of the excerpt. Each excerpt stops before the next physical press. A retry followed by false credit counts as a false pass. An absent first response followed by false credit counts as one failed trial. Both events remain visible in the diagnostics. The separate `anyAdvance` field includes earlier music too.

1. Use one consented performance per session. Record the piano from the phone in its usual position. Collect the actual key-down and key-up times independently, for example from piano key sensors. A written score, an intended fingering or a transcription inferred from the recording cannot establish which keys moved. Capture pedal separately if needed. The held-key label follows the key release.
2. Align the key log to the WAV clock using independent sync marks at the start and end. Check drift before testing. Save a 44.1 or 48 kHz mono or stereo PCM16 file and matching UTF-8 CSV under the same stable, anonymous session ID, for example `take01.wav` and `take01.csv`. Use the header `down_ms,up_ms,key`, followed by one row per press with integer milliseconds from WAV start and MIDI key number. Use a separate directory for each cohort.
3. Freeze the listener revision, tuning, participant and session list, device groups and scoring criteria before opening the holdout. Keep people, instruments and sessions used for development separate. Never split a take into multiple independent trials. Avoid choosing clips by ear or based on detector output.

```sh
python3 test/integration/phone-pairs.py
python3 tools/prepare-acoustic.py phone-pairs ../dev-pairs --recordings ../phone-dev
python3 tools/prepare-acoustic.py phone-pairs ../test-pairs --recordings ../phone-test --holdout --exclude ../dev-pairs
node tools/benchmark-acoustic.mjs ../ml ../test-pairs --require-98
```

Use a new output directory each time. Repeat `--exclude` for other prior phone sets. Preparation checks for duplicate session IDs, key logs, source audio and excerpts. It chooses one chord and one altered score deterministically from each key log using the concert [protocol](#protocol). Allow at least 1.3 seconds before the chord and one second after it. The preparer stops on an invalid session. Report exclusions and reasons before scoring. Digests cannot establish independence, correct alignment, device provenance or whether edited recordings have been used before.

Score complete chords and controls separately. Report held keys, omissions, substitutions, extras, retries and missing responses. The [reliability gate](#protocol) needs at least 149 independent pairs even with zero errors. Replaying a phone recording tests the signal it captured. Live Safari scheduling and microphone processing need a separate device check.

We checked the import path using four existing simultaneous [phone sample mixes](#original-phone-recordings) with a longer silent lead-in, two mono and two stereo. Song practice accepted three of four complete targets, missed an F-sharp chord and accepted an extra G4 over C3. It rejected the other three controls. Varying the attack between 1,260 and 1,284 ms in 8 ms steps reproduced both problems at all four offsets. These mixes exercise the file format and timing. They supply no new performance evidence.

## Original phone recordings

We selected 18 passages by inspecting the spectra independently of the listener. These sources document phone capture but provide no key log. The targets are listening hypotheses. **Only the MIDI-backed recordings support an accuracy comparison.** Freesound previews are compressed, and the original recordings may contain pedal, extra keys, detuning or room noise.

| Source | Capture reported by uploader | Agreed with candidate pitches |
| --- | --- | ---: |
| [PIANO LOOP by xtrgamr](https://freesound.org/people/xtrgamr/sounds/256684/) | iPhone Voice Memos, piano model unspecified | 1/7 |
| [Old Piano – Somber Chords by DeVern](https://freesound.org/people/DeVern/sounds/427307/) | Old detuned acoustic piano recorded on a phone | 0/5 |
| [Newcombe Piano 3 by starvingpony](https://freesound.org/people/starvingpony/sounds/411801/) | Antique piano recorded on a smartphone | 3/6 |

For example, the iPhone loop has a repeating figure near G3 and B3. The model reported both pitches in all three trials. Twice an additional D♯3 blocked verification. A spectral peak can be an overtone. These passages are useful for investigating disagreements, with no basis to assign a mistake to the pianist.

We also tried 24 **mixes** from [Tesabob2001's individually named keys](https://freesound.org/people/Tesabob2001/packs/12995/). Only the four files used for F♯ specifically identify iPhone capture. The instrument type is unconfirmed. We combined keys with the bass simultaneous, 120 ms early or 120 ms late. The original check verified 5/12 complete mixes. The current check verifies 12/12. Both accepted 0/12 with the top note removed. The C mix uses the exact lab chord. F and G use three notes because the pack starts at C3. Repeated mixes of a single take are correlated.

[Fraunhofer IDMT-PIANO-MM](https://www.idmt.fraunhofer.de/en/publications/datasets/piano-mm.html) includes three phone models and seven acoustic pianos. Its [archive](https://doi.org/10.5281/zenodo.7544248) returned HTTP 403 from the test environment. None of the numbers above uses it.

### Can the listener hear a repeat in a phone sample mix?

We reused the individual key recordings from the same pack. Each of 14 key positions across the four chords gets a separate test. We start that key 340 ms before the chord, then either repeat it at the original level, repeat it at 30% amplitude or leave the second strike out. The first sample is allowed to decay naturally. The exact key-down duration is unknown. These are constructed overlaps using compressed clips, and the instrument type is unconfirmed. Only the F♯ clips explicitly identify iPhone capture.

| Chord | Full repeats accepted | Quiet repeats accepted | Omitted repeats accepted in error |
| --- | ---: | ---: | ---: |
| F♯ | 3/4 | 1/4 | 0/4 |
| C | 1/4 | 1/4 | 0/4 |
| G | 3/3 | 2/3 | 0/3 |
| F | 1/3 | 1/3 | 0/3 |
| Total | 8/14 | 5/14 | 0/14 |

The lab and practice agreed on every pass and returned decisions on all 42 trials. The F and G mixes contain only the three upper notes. At `b8abadc`, the player accepted 7/14 full repeats, 3/14 quiet repeats and 0/14 omissions. The revised listener recovered two C4 repeats and one quiet F3 repeat. Nine quiet repeats still failed. These examples informed development and cannot estimate accuracy for an acoustic piano on a phone.

In some C trials the model briefly identified an extra A3. An early attempt to ignore short notes also gave credit for a missing C4. A separate development check found six real extra strikes lasting 21–56 ms that a similar rule would have missed. The current check requires an attack and at least four active model frames for **every** requested key before a short extra can clear. The acoustic listener must not have reported the extra. An independent harmonic that persists after the attack, a strong model onset or continued activity keeps the extra in consideration. The check excludes pitches already ringing and pitches harmonically related to a target.

To reproduce using the pinned model and FFmpeg, run the following in the repository.

```sh
python3 tools/prepare-acoustic.py phone-repeats ../phone-repeats
node tools/benchmark-acoustic.mjs /path/to/model-files ../phone-repeats --details
```

## Original tuning experiment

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

### Matching the tuning in the lab and in songs

The current lab uses the saved Coach reference for live microphone input. The fixed device examples still use 440 Hz. In both the player and the lab the model receives pitch-corrected audio. Its timestamps are converted back to the microphone clock. The acoustic peaks use the same correction. The copyable report includes the reference and capture rate. It contains no audio.

We replayed both channels described above at seven uniform offsets from −40 to +20 cents in 10-cent increments. Each offset has three chords in each mix, plus six replays without the top key. We compared 440 Hz with the nearest whole-Hz A4 for that offset (430, 432, 435, 437, 440, 443 and 445 Hz). The two configurations share the zero-offset run. The lab and player each verified 28/42 complete mixes at 440 Hz and 42/42 with matching tuning. Neither accepted an omission. At −40 cents the default setting produced no decision on all six complete chords and all six omissions, so those omissions cannot count as successful rejections. The matching setting gave a decision on every trial.

This test supplies the reference in advance. It measures the effect of correct calibration, not the accuracy of automatic A4 measurement. The same few source recordings are reused. An individual string can still be sharp or flat relative to the piano's A4. To reproduce, run each tuning command below once per reference with `--a4=432` or the corresponding value and compare the matching `whole` and `omitted` rows. Use one fixed A4 value for an entire benchmark. Never choose a reference by trying to improve results on a holdout.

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
