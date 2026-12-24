# On-device listening lab

[Try the experiment on GitHub Pages](https://olliewilson11.github.io/piano-app-learn/hearing-lab/). This page is an ungraded comparison. On the GitHub Pages test site, microphone practice uses the combined listener by default.

## Set up a piano

On the first visit to Home, choose **Set up my piano**. The same setup is available from **Settings → Piano & room**. Leave your device where you practise, lift the pedal and start the mic. After a quiet room check, play middle C, G and A one at a time. Hold each for a second and release when prompted. You can finish there or play the three illustrated chords to measure louder playing. Save the profile only when you're happy with it. Cancelling keeps any previous profile.

Setup estimates A4 from the three pitches (430–446 Hz). It uses room noise, playing levels and peaks to choose a fixed input adjustment within ±6 dB and to adapt strike sensitivity. Both listeners receive the same adjusted signal during practice and the live lab check. The usual short background check still runs on each new mic session. The fixed lab examples stay at standard tuning for comparison. A copied live reading includes the active tuning, input adjustment and sensitivity.

The profile lives in this browser and contains only numbers and an on/off switch. Setup discards the audio and leaves the model weights and automatic microphone preference unchanged. Recalibrate when you change piano, room or phone position. Turn the profile off or forget it in Settings to return to your previous tuning, unless you already changed it manually.

### Reproduce the calibration check

Run `node tools/benchmark-profile.mjs /path/to/model-files` with the verified model files and FFmpeg installed. The check feeds the same isolated samples through song scoring before and after setup. Each trial includes three four-key chords (C, F and G major with bass), then each possible single-key omission. A missing answer counts as a failure even on an omission. A late pass on an omission also counts as a failure.

| Sample A4 | Profile | Complete chords accepted | Omissions answered without a pass | Unanswered | Total correct |
| --- | --- | ---: | ---: | ---: | ---: |
| 432 Hz | Off, standard 440 Hz | 0/3 | 10/12 | 2 | 10/15 |
| 432 Hz | Measured 432 Hz, +4 dB | 3/3 | 12/12 | 0 | 15/15 |
| 440 Hz | Off, standard 440 Hz | 3/3 | 12/12 | 0 | 15/15 |
| 440 Hz | Measured 440 Hz, +5 dB | 3/3 | 12/12 | 0 | 15/15 |

These checks use the app's sample set for both calibration and evaluation, with digital silence for the room. They demonstrate correction of a tuning mismatch. Measuring recognition accuracy in real rooms still requires independent acoustic pianos and phone microphones.

## Testing songs

Open **Songs → Free play** and use the microphone. Allow about 86 MB for the first model download, preferably over Wi-Fi. Opening a score with the mic off does not start a download. Switch off **Coach → Combined listener** to use the usual listener alone. Earlier opt-outs are respected across songs, guided Piano year skills and score checks. Microphone permission is separate. MIDI and on-screen keys bypass the model. The model is disabled in preview and commercial builds.

The song player tracks acoustic strikes on the microphone clock. It reviews chords with the model, including suspected wrong notes. In untimed practice a disputed chord can use up to 500 ms of sound from the strike plus a 125 ms worker allowance. In melody practice a strong model attack can recover a missed note if the sound also has a local transient and fresh energy at the pitch or its harmonics. For chords this recovery still needs a cluster of pitches. If the two listeners disagree strongly about the octave, the player asks you to check the key without counting a mistake. Disagreement can prompt a retry without charging a new mistake. A single strong extra key can prevent advancement. The saved Coach tuning now applies to both listeners in practice. The number next to **Combined** counts extra steps verified during this song. Held keys and the unselected hand are allowed. The usual listener takes over during loading, on failure or if more than 550 ms of audio queues up. After a slowdown the model automatically restarts at the current beat, ignoring stale predictions. A third slowdown in 15 seconds or a stalled queue for 3 seconds leaves the usual listener in charge until the next song or manual retry. A model-assisted pass counts towards progress, so use this experimental setting for testing. Loading the model makes requests to GitHub and jsDelivr. Microphone audio stays on the device.

When the hands land slightly apart, practice looks back up to three model frames for a quiet leading key on the same step. If an extra key triggers again as the chord fades, the model can withhold credit until a clean retry. A displayed correction can differ from the raw acoustic reading because the player cross-checks the pitches with the model before naming them. Automatic following still uses the original reading.

For pitches such as G4 above C3 or D4 above G2, the bass string can produce nearly the same frequency as the upper key. During a phrase the listener now compares the order of the two attacks and checks whether other sounding strings could explain the apparent extra pitch. The [upper-note exercise](acoustic.md#can-the-listener-separate-a-fifth-from-a-bass-overtone) measures misses and false passes for that interval.

For C3 and C4 together, a single strike can sound like both keys. The listener checks the timing and strength of the two attacks and looks for frequencies the other strings cannot explain. When the higher or lower key has no sustained sound, several faint readings alone can be insufficient. A brief, unrelated pitch can also be ignored when all the expected keys are clear and the extra pitch has no other support. The [octave exercise](acoustic.md#what-if-the-missing-key-is-an-octave-away) checks how often it accepts a missing, held or extra key.

An isolated chord can also land between model frames. The [timing check](acoustic.md#does-the-chord-depend-on-when-it-starts) repeats the same C, F and G strikes at different offsets, with and without the upper key. It reproduced a missed G4 with the piano and listener tuned to the same reference.

If a key is still ringing, the listener checks for a fresh attack. It can recognise a quiet repeat when the key's own pitch grows and the other fingers have clear attacks. It can also flag a repeated extra key even if the first strike was louder. The [repeat exercise](acoustic.md#repeated-and-held-keys) checks these cases separately against the piano's key log.

A short pause can separate two chords even while the model remembers the earlier one. For an uncertain upper octave, the listener checks for quiet in both the microphone and the model before using the isolated octave check again. When the microphone identifies a separate attempt beyond the hand-spread window, the earlier chord cannot borrow its model attacks. Both listeners also ignore apparent strikes caused by [exact copies of microphone samples](acoustic.md#can-one-strike-move-the-score-forward-twice).

## Testing on a phone

1. Open the lab in Safari over Wi-Fi. Tap **Download & test**. It silently checks three known chords. Expand **Compare sample chords** to see the combined judgement and both sets of detected notes.
2. Tap **Start microphone** and allow access. The live test uses the same piano tuning as Coach. To check it, expand **Piano tuning**, tap **Measure A4** and hold the A above middle C for two seconds. The listener pauses chord checks. If the reading differs, you can apply it to this test and practice. Stop or switch chords to cancel.
3. Let the room measurement finish. Play the indicated bass and triad on an acoustic piano. Try hands together and slightly apart. Leave a second of silence between attempts. Choose F or G to change the expected notes. Each change restarts room measurement.
4. Use **Play** to try just three keys, leaving out any one note. For a missed G4 over C3 or D4 over G2, compare **All four notes** with the **top** omission. The lab keeps the first verdict for one second, so a second trigger on the fading chord cannot overwrite it. Play the keys shown after the room measurement finishes. The prompt changes, but the listener still checks the full chord. “All four notes verified” on a deliberate omission is a false pass. “Unclear” names a pitch the combined check could not verify.
5. Stop the microphone. **Copy test results** copies the A4 reference, sample rate, timings and the last reading for each chord and prompt. The prompts record what you intended to play. They cannot establish which keys you actually pressed. When reporting a problem, include the phone model, iOS version, which keys you played and whether you used the pedal. No recording is needed.

Microphone samples stay in memory on the device. Hiding the page stops the microphone. End the test to terminate the worker and clear its results. The worker verifies cached files on each load and falls back to the network when unavailable. If the device cannot keep the files, a later session may need another download.

## Architecture and licences

| Candidate | Why consider it | Trade-off |
| --- | --- | --- |
| [Online AMT](https://github.com/jdasam/online_amt) with [streaming ONNX export](https://github.com/fschuh/piano-transcription-engine/tree/9b61d159a320109a5bbe508ac4fd9b6e1679dfd6) | MIT. Piano-specific recurrent model that accepts 512 samples at 16 kHz, including note attacks and re-attacks. | Tested here. Initial download and memory use are substantial. |
| [Spotify Basic Pitch](https://github.com/spotify/basic-pitch-ts/blob/main/src/inference.ts) | Apache 2.0. Lightweight polyphonic model with browser support. | Stock analysis uses windows of about two seconds. It would need a separate low-latency experiment. |
| [Minimum-latency piano transcription](https://github.com/huispaty/rtt) | Apache 2.0 repository. Causal architecture designed for low latency. | Published inference uses Python and PyTorch. Browser conversion, checkpoint rights and parity need verification. |

The lab uses the MIT-licensed [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/) 1.27.0 in a dedicated worker. A single WebAssembly thread avoids the cross-origin isolation requirements of shared memory. The microphone needs HTTPS and explicit permission. The test requires a modern browser with WebAssembly SIMD, module workers, BigInt and AudioWorklet support. No app store, inference API or GPU is required.

When microphone practice begins or you start the lab test, GitHub supplies the 71,955,821-byte model and jsDelivr supplies the 13,552,777-byte runtime. These hosts see ordinary download requests. The lab verifies pinned SHA-256 hashes before use. See [licences](licences.txt) and [files](assets.js). The licences permit commercial use with conditions including retaining notices. Review training-data provenance, hosting terms and third-party notices before commercial distribution. For production, host versioned assets under our own control and budget for bandwidth.

### Timing and model checks

The lab and song practice run the same model in a worker. The original export computes a 2,048-point spectrum by multiplying samples by a large table of sine and cosine values. The worker uses a fast Fourier transform (FFT) for that step. It reads 1,536 samples from the model’s existing history and 512 new ones. On reset it uses zeros for the history. A periodic Hann window and unscaled magnitudes match the export. Floating-point rounding can differ.

The next speedup targets a multiplication with 7,296 inputs and 1,024 outputs. A small [WebAssembly routine](../tools/projection.wat) skips each input that is exactly zero. It keeps the original float32 weights and the order of the other additions. The two parts of the network on either side of this calculation still run in ONNX Runtime. During extended quiet the worker also follows the graph’s silence gate. It keeps the rolling samples and counter current and resumes the full calculation as soon as the signal reaches the graph’s threshold.

The worker verifies the source files and the SHA-256 digests of the rebuilt graphs and weight matrix before use. The frame clock and model download size stay the same. If the browser cannot initialise the split network, the worker tries the single FFT graph and then the original verified graph. **Copy test results** includes both the spectrum and projection methods.

The following checks use the three pinned local model files. The Python checks use ONNX 1.20.1. The projection check also needs `wat2wasm` from WABT 1.0.37 on the path. It reconstructs both graphs and recompiles the routine. Use `--write` only to regenerate the browser recipe after a deliberate change.

The Node checks use the development drills in the [acoustic checks](acoustic.md#did-the-upper-key-sound-again). They alternate run order and compare resets and resumption after a pause. The projection comparison requires identical notes, strikes and reported confidence scores. Run on an idle device. Frame processing time excludes microphone buffering and worker scheduling.

```sh
python3 tools/check-spectrum-model.py /path/to/model-files/online.onnx
python3 tools/check-projection.py /path/to/model-files/online.onnx
node test/integration/listener-speed.mjs /path/to/model-files ../octave-interruptions
node test/integration/listener-speed.mjs /path/to/model-files ../octave-interruptions --projection
```

### Does the answer depend on when the chord starts?

Run this check from the repository root with Node 24, FFmpeg and the three verified model files. It uses the app’s local piano samples. It does not open a microphone, play audio or connect to a server.

```sh
node tools/benchmark-alignment.mjs /path/to/model-files --details
```

The check shifts the C, F and G examples in 4 ms steps across the model’s 32 ms frame. It repeats each chord with each of its four keys omitted in turn. Every trial starts with a reset and a little over a second of quiet. These are 120 timings of 15 sample mixtures. They cannot estimate accuracy on new players.

For a complete chord, look for a verified lab pass and a first pass in practice with no unchecked notes. For each omission, check **anyAdvance**. A false advance can happen during the decay even after a correct refusal. **lateOnly** counts advances without a pass at the intended strike. **noDecision** means there was no matching player response. It does not count as a verified refusal. The detailed output lists the omitted MIDI key, offset in milliseconds and first responses from the lab and practice.

## Real pianos and phone recordings

[Current song results](acoustic.md#current-development-results) are 282/304 and 233/250 on two reused concert sets. The [held-key check](acoustic.md#was-the-key-struck-again) prevented one false advance on each set. The 98% reliability target remains open. A [private phone replay](acoustic.md#private-phone-replay) can use a physical key log to score fresh recordings offline.

[See the acoustic piano replay results and reproduction steps](acoustic.md). Song practice at `301f6dd` scored 233/238 on fresh recordings of isolated minor triads from one acoustic upright. The independent concert test at `d6c92cd` scored 276/304 across 152 performances. The latest changes have been tested on development and regression clips. The separate phone examples have limited or unverified ground truth.

On [previously unheard digital piano triads](acoustic.md#previously-unheard-digital-piano-triads) the version at `c1645f0` made 434/448 correct decisions. It missed seven complete chords and accepted seven with a missing key. This separate test measures isolated chords on one digital instrument.

In [two-step octave drills](acoustic.md#repeated-bass-and-octave-drills), the player verified 148 of 192 complete sequences. Of the 192 incomplete ones, it refused 163 and made no usable decision on 29. During practice, a clear upper note over a ringing bass can now appear beside the score while you retry. That readout carries no grade.

## What the numbers mean

Every 32 ms of input produces one model frame. The device test discards a warm-up pass and reports the mean and 95th percentile of inference time on the active portions of three examples. These figures exclude capture, resampling, UI and the time the model needs to hear a note. In sample replays the first attacks often appeared after 166 ms of audio. Sustained compute above 32 ms can create a backlog. The lab and the song player send at most four 1,024-sample blocks at a time for live checks. Both keep any waiting blocks in order on the device. When queued audio exceeds 550 ms, the lab drops the waiting blocks, lets the worker finish the ones already sent and measures the room again without closing the microphone. A third slowdown in 15 seconds or a queue that fails to clear in 3 seconds stops live testing. Desktop WebKit emulation cannot establish performance, battery use or sustained accuracy on a physical iPhone.

The lab check uses the detected strike time and waits for 500 ms of model input after it. This is a delay before **verification**, even on a fast phone. In ongoing music it compares new model attacks with the pitches already sounding and measures the growth of the fundamental and higher partials. For isolated chords and widely spaced hands, it groups attacks separately for each hand. A strong model onset can resolve overlap. Weaker onsets need corroboration from other keys in that hand or from the upper note’s harmonics. For a key outside the other notes’ harmonic series, a match from the practice listener also needs one clear model onset or support across two frames. A conflicting pitch can block verification. The model's relative onset weights are uncalibrated. The raw model line can include overtones.

### Earlier isolated-chord study

The initial offline evaluation uses the same 508 isolated sample mixtures as the existing benchmark. A single hand can lead by up to 290 ms and the volume balance varies by 12 dB either way. The mixtures include a bass cut and reflections. The three in-browser examples are a separate short check with no simulated room.

* In 243 correct two-hand mixtures, the raw model found all played pitches in 227. The detected set matched exactly in 118. Extra pitches make raw model output a poor sole judge of mistakes.
* The practice listener advanced in 226 cases and verified all notes in 105. The previous offline check used the known start time and only filled unchecked pitches on already accepted chords. In the table, a pass means every target pitch was verified and the check accepted the chord. A pass in a deliberately incorrect take counts as a false pass.

| Isolated two-hand mixtures | Previous correct passes | Combined correct passes | Previous false passes | Combined false passes |
| --- | ---: | ---: | ---: | ---: |
| Original C, F, G | 215/243 | 242/243 | 1/225 | 0/225 |
| Second sampled piano | 91/96 | 94/96 | 5/96 | 0/96 |
| Additional mixtures on the second piano | 93/96 | 93/96 | 4/96 | 0/96 |
| Held-out bright piano preset | 92/96 | 89/96 | 2/96 | 1/96 |

The first three sets informed the rules. The additional mixtures changed major/minor assignments, finger timing, balance, noise, reflections and omissions. An earlier version scored 93/96 there but accepted a missing B3 in G major and a missing A2 bass in A major. Both are now regression cases. A WebKit simulation also exposed a false C3 reading. The revised check requires independent support for such notes. The bright preset was held out until after that change. It uses a different program and velocity on the same soundfont, with new timing, gain and voicing combinations.

On the bright preset the stricter rule accepted three fewer correct chords and one fewer incorrect chord. The remaining false pass was a G minor chord with D4 omitted. The first three sets were rechecked by replaying cached model detections against the original samples and the updated listener. The held-out set ran end to end with the actual model.

The original miss was C5 played simultaneously with a bass 12 dB louder. The original set also has 40 single-key and triad controls. All 20 correct controls passed and none of the 20 substitutions did.

These are synthetic mixtures of recorded or rendered samples played one chord at a time. They do not establish recognition rates on a phone. Before using this for grading, test labelled acoustic performances with repeated chords, sustain, phone placements, background sound and continuous playing. Measure false passes, misses, false stops and time to feedback separately.

## Reproduce the comparison

Use Node 24 and FFmpeg from the repository root. Download the three entries in `hearing-lab/assets.js` into a local folder using the listed filenames. The benchmark verifies them before loading.

```sh
node tools/benchmark-chords.mjs --details > classic.log
node tools/benchmark-ml.mjs /path/to/model-files --details > model.log
node tools/compare-ml.mjs classic.log model.log
node tools/benchmark-review.mjs /path/to/model-files original --details
```

The raw benchmark processes up to the first frame ending at or after 600 ms from the initial attack, resetting the model between clips. The review benchmark processes the entire clip in 1024-sample blocks and reports both the old comparison and the combined result. Only the old comparison uses fixture timing.

To reproduce the additional sets, use Python 3, FluidSynth (tested with libfluidsynth 2.4.4) and a local TimGM6mb soundfont (Debian package 1.3-5). The rendering step writes raw notes to the specified directory. Keep them outside the repository.

```sh
OMP_NUM_THREADS=1 python3 tools/render-validation-piano.py /usr/share/sounds/sf2/TimGM6mb.sf2 /tmp/lab-piano
node tools/benchmark-review.mjs /path/to/model-files second /tmp/lab-piano
node tools/benchmark-review.mjs /path/to/model-files fresh /tmp/lab-piano
OMP_NUM_THREADS=1 python3 tools/render-validation-piano.py /usr/share/sounds/sf2/TimGM6mb.sf2 /tmp/lab-bright bright
node tools/benchmark-review.mjs /path/to/model-files holdout /tmp/lab-bright
```
