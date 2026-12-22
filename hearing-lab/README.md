# On-device listening lab

[Try the experiment on GitHub Pages](https://olliewilson11.github.io/piano-app-learn/hearing-lab/). It lives at a separate URL. The lesson player, scoring, normal install and commercial build are unchanged.

## Testing on a phone

1. Open the lab in Safari over Wi-Fi. Tap **Download & test**. It silently checks three known chords. Expand **Compare sample chords** to see the notes each listener reported.
2. Tap **Start microphone** and allow access. Let the room measurement finish. Play the indicated bass and triad on an acoustic piano. Try hands together and slightly apart. Pause between attempts. Choose F or G to change the expected notes. Each change restarts room measurement.
3. Try omitting the middle note of a triad. Compare the two readouts. The model reports attacks across all 88 keys. The practice listener has the target notes and can leave ambiguous pitches unverified.
4. Stop the microphone. **Copy test results** copies timings and the latest note names for each chord tried. When reporting a problem, include the phone model, iOS version, which keys you played and whether you used the pedal. No recording is needed.

Microphone samples stay in memory on the device. Hiding the page stops the microphone. End the test to terminate the worker and clear its results. The browser may cache the model files.

## Architecture and licences

| Candidate | Why consider it | Trade-off |
| --- | --- | --- |
| [Online AMT](https://github.com/jdasam/online_amt) with [streaming ONNX export](https://github.com/fschuh/piano-transcription-engine/tree/9b61d159a320109a5bbe508ac4fd9b6e1679dfd6) | MIT. Piano-specific recurrent model that accepts 512 samples at 16 kHz, including note attacks and re-attacks. | Tested here. Initial download and memory use are substantial. |
| [Spotify Basic Pitch](https://github.com/spotify/basic-pitch-ts/blob/main/src/inference.ts) | Apache 2.0. Lightweight polyphonic model with browser support. | Stock analysis uses windows of about two seconds. It would need a separate low-latency experiment. |
| [Minimum-latency piano transcription](https://github.com/huispaty/rtt) | Apache 2.0 repository. Causal architecture designed for low latency. | Published inference uses Python and PyTorch. Browser conversion, checkpoint rights and parity need verification. |

The lab uses the MIT-licensed [ONNX Runtime Web](https://onnxruntime.ai/docs/tutorials/web/) 1.27.0 in a dedicated worker. A single WebAssembly thread avoids the cross-origin isolation requirements of shared memory. The microphone needs HTTPS and explicit permission. The test requires a modern browser with WebAssembly SIMD, module workers, BigInt and AudioWorklet support. No app store, inference API or GPU is required.

After a tap, GitHub supplies the 71,955,821-byte model and jsDelivr supplies the 13,552,777-byte runtime. These hosts see ordinary download requests. The lab verifies pinned SHA-256 hashes before use. See [licences](licences.txt) and [files](assets.js). The licences permit commercial use with conditions including retaining notices. Review training-data provenance, hosting terms and third-party notices before commercial distribution. For production, host versioned assets under our own control and budget for bandwidth.

## What the numbers mean

Every 32 ms of input produces one model frame. The device test discards a warm-up pass and reports the mean and 95th percentile of inference time on the active portions of three examples. These figures exclude capture, resampling, UI and the time the model needs to hear a note. In sample replays the first attacks often appeared after 166 ms of audio. Sustained compute above 32 ms can create a backlog. Live testing stops when queued audio exceeds 550 ms. Desktop WebKit emulation cannot establish performance, battery use or sustained accuracy on a physical iPhone.

The full offline evaluation uses the same 508 isolated sample mixtures as the existing benchmark. A single hand can lead by up to 290 ms and the volume balance varies by 12 dB either way. The mixtures include a bass cut and reflections. The three in-browser examples are a separate short check with no simulated room.

* In 243 correct two-hand mixtures, the raw model found all played pitches in 227. The detected set matched exactly in 118. Extra pitches make raw model output a poor sole judge of mistakes.
* The existing listener advanced in 226 cases and verified all notes in 105. An offline comparison let the model supply evidence for grey notes on already accepted chords, using attacks reported within 500 ms of the first key. That would bring the latter count to 215. It would also falsely credit one omitted middle note across 45 omissions.
* The comparison uses isolated snippets and known attack times. It does not measure continuous playing or make the marker move faster. Validate on labelled acoustic recordings with repeated chords and sustain before changing scoring.

## Reproduce the comparison

Use Node 24 and FFmpeg from the repository root. Download the three entries in `hearing-lab/assets.js` into a local folder using the listed filenames. The benchmark verifies them before loading.

```sh
node tools/benchmark-chords.mjs --details > classic.log
node tools/benchmark-ml.mjs /path/to/model-files --details > model.log
node tools/compare-ml.mjs classic.log model.log
```

The raw benchmark processes up to the first frame ending at or after 600 ms from the initial attack, resetting the model between clips. The comparison only adds evidence for pitches the current listener already left unchecked. The lab never changes lesson results.
