# Piano practice

A practice app for the piano. It shows real sheet music, listens through the microphone and marks each note right or wrong as it is played.

This is the first build: one piece at a time, wait mode only. The design and the build plan are in `docs/superpowers/`.

## Running it

It is a static site with no build step. Serve the repository root over HTTPS (the microphone needs it) and open `index.html`.
On a phone, add it to the home screen. After one visit with a connection it also opens without one.

Home has a small "Microphone check" link. It shows what the phone hears and records ten seconds to send to the builder.

## Where things are

| Folder | What is in it |
| --- | --- |
| `js/listen/` | The listener: Fourier maths, the check of one step, strike detection over the live stream, the microphone |
| `js/practice/` | Wait-mode practice: which step is next, which hand, looping a bar |
| `js/score/` | Steps from the notation file, and drawing and colouring the music |
| `js/audio/`, `js/store/`, `js/ui/` | Playback, storage on the device, the screens |
| `pieces/` | The built-in piece: the "Ode to Joy" melody in an arrangement written for this app |
| `docs/` | The design, the build plan, the calls made during the build and the acceptance checks |

## Tests

```
npm install
npm test               # listener and practice logic, in Node
npm run test:browser   # drawing, storage, microphone and screens, in the installed Chrome
```

Tests that replay recordings of a real piano look for them in `test/local/`, which is not committed. They are skipped when the recordings are absent.

## Third-party code

- [OpenSheetMusicDisplay](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay) 3.0.0, BSD-3-Clause, vendored in `vendor/`. Its licence is in `vendor/LICENSE-opensheetmusicdisplay.txt`.
