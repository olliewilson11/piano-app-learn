# Piano practice

A practice app for the piano. It shows real sheet music, listens through the microphone and marks each note right or wrong as it is played.

This is the first build: one piece at a time, wait mode only. The design and the build plan are in `docs/superpowers/`.

## Running it

It is a static site with no build step. Serve the repository root over HTTPS (the microphone needs it) and open `index.html`.

## Tests

```
npm install
npm test               # listener and practice logic, in Node
npm run test:browser   # drawing, storage, microphone and screens, in the installed Chrome
```

Tests that replay recordings of a real piano look for them in `test/local/`, which is not committed. They are skipped when the recordings are absent.

## Third-party code

- [OpenSheetMusicDisplay](https://github.com/opensheetmusicdisplay/opensheetmusicdisplay) 3.0.0, BSD-3-Clause, vendored in `vendor/`. Its licence is in `vendor/LICENSE-opensheetmusicdisplay.txt`.
