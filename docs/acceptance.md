# Acceptance: the first build on the real piano

The design sets four checks. They are run on the piano, with the phone or tablet on the music stand.

## Result

18 December 2026: the owner ran the app on the piano the evening it was published and reported that the test was good.
The result was not broken down check by check. One change was asked for and made the same evening:
at the end of the piece the app now goes back to the first note by itself, where before the only way back was to tap the first bar, which loops it.

## Before the checks

1. Open `https://olliewilson11.github.io/piano-app-learn/` in Safari on the iPhone or iPad. The address works once GitHub Pages is switched on for the repository.
2. Share, then Add to Home Screen. Open the app from the home screen.
3. Home, Microphone check. The level should move when a note is played and "Notes heard" should name it.

## The four checks

| # | Check | How | Result |
| --- | --- | --- | --- |
| 1 | The built-in piece can be played hands separately with no more than one false red in 50 notes the microphone can check | Play music, Ode to Joy, Allow microphone. Choose Right and play it through, then Left. Count any note that turns red although it was played right | Not reported one by one |
| 2 | Verdicts arrive within about a quarter of a second | Watch whether the blue lands with the note or lags behind it | Not reported one by one |
| 3 | Listening still works straight after the app plays a bar back | Press Listen, wait for the bar to finish, then play the next note | Not reported one by one |
| 4 | A notation file from the player's own device loads and shows correctly | Pieces, Add a piece, pick a .musicxml or .mxl file, open it and compare it with the printed music | Not reported one by one |

## A recording, if a problem shows up

The first test was good, so no recording is needed now. If notes start to be missed or marked wrong,
a ten-second clip from Microphone check shows why. Press Record 10 seconds and play, in this order:

1. a C major chord (C, E and G above middle C), held for two seconds
2. the scale of C major, one octave up from middle C
3. the same key four times at a walking pace, lifting the finger between strikes
4. the same key four times quickly, barely lifting the finger

Then share `mic-test.wav` in the chat. Parts 3 and 4 show how a repeated note sounds on this piano:
the listener only counts a note as played again when it gets clearly louder, and no recording so far has a repeated note in it.

## What the tests on the computer already show

| Test | Result |
| --- | --- |
| The recording of twenty chords replayed through the listener, at five block sizes | 20 of 20 right each time, no false red |
| The same recording played to the whole app in Chrome as its microphone | All 64 notes blue or grey, none red, 11 of 11 bars clean |
| The held chords of both recordings with one note moved by a semitone or a tone | 170 of 172 not accepted |
| A "right" verdict | About 0.2 s after the strike. 0.35 s when the notes of a chord land unevenly |
| The 69 piano pieces of MuseTrainer's public-domain library, each added as a file and played right from first note to last on a phone-sized screen (59,901 steps) | All 69 open and reach the end. Every step is free of marks when the marker arrives and marked once played, repeats included. No notehead is cut off, except in two virtuoso pieces too tall for a phone even at the smallest size, where the box scrolls |
| The 57 files of the library: each read on a phone-sized screen, and each of the 54 carol files also added as a file and played right from first note to last | All 57 are read and have notes to play. All 54 carol files open and reach the end, with every step marked once played |
| Listen from the first bar, on a phone-sized screen held sideways (Silent Night, Full) and upright (God Rest You Merry, Gentlemen, Full) | Each plays to its last note, in 30 s and 62 s. The marker follows the sound and the music scrolls with it, along the line or a line at a time. When the sound ends the marker is back on the first note |

All of this is Chrome on a computer hearing recordings, or fed verdicts by a test. Safari on the iPhone hearing the piano live is what the four checks are for.
