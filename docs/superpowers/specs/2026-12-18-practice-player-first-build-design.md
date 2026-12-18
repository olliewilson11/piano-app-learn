# Piano practice app: design for the first build

Copy of the approved design doc, 18 December 2026. The live version is the Claude doc of the same name.

## What this is and why

A piano practice app that shows real sheet music, listens through the microphone and marks each note right or wrong as it is played. It is for a player coming back to the piano after a long break who wants to find their level, get onto new songs soon and dip into theory where it helps playing and sight-reading.

It is built as three projects, in this order:

1. **Practice player.** Load a piece, see the music, play it and get feedback. This document covers its first build.
2. **PDF import.** Turn a PDF of sheet music into notes the app can use, with checks and playback before it is trusted.
3. **Theory.** A structured syllabus to dip into, starting with a level check.

The first build is deliberately small. Its main job is to prove that live listening works in a phone browser, on the real piano, before anything else is built on top.

## What the first build does

The first build lets the player load one piece and practise it with live feedback. There is no timing or tempo yet: each step waits until the right notes are played.

1. **Open it from the home screen.** The app runs from its own web address and is added to the home screen of an iPhone or iPad. Home offers Play music and Theory, with Theory marked as coming later.
2. **Add a piece.** Pick a notation file (MusicXML) from the device. One short public-domain piece is built in, so the first try needs no file.
3. **See the music.** Real sheet music, one line at a time on a phone and more on a tablet. A marker shows the next note or chord.
4. **Allow the microphone.** A few seconds of quiet let the app measure the room before playing starts.
5. **Play.** Right notes turn blue and the marker moves on. A wrong note turns the expected note red, shows which note was heard and keeps the marker where it is.
6. **Choose a hand.** Right, left or both. The other hand's notes are greyed out.
7. **Loop a bar.** Tap a bar to repeat it. It clears after three clean repeats in a row.
8. **Listen.** Any bar or line can be played back through the speaker. The app does not judge while it is playing sound.

Progress is saved on the device.

Two rules sit under this. A step counts as right when every note the microphone can check is heard and no loud wrong note is. Notes it cannot check are shown in grey, taken on trust and never marked red.

## What it leaves out for now

- **The full practice method.** Sections, tempo steps, rotating between sections and bringing them back on later days.
- **Timing.** No metronome and no early or late marks yet.
- **PDF import and theory.** Projects two and three.
- **Accounts and syncing.** Everything stays on one device.
- **An App Store app.** Planned if the web app proves itself. A Mac and Xcode are available, and it needs a paid Apple developer account. The web app is built so it can be wrapped as a store app later.

## What would make it a failure

- **Teaching wrong notes.** The notes on screen must be exactly the notes in the file.
- **Marking right notes wrong.** A false red is worse than a missed mistake, so the listener gives the benefit of the doubt where it cannot be sure.
- **Lag.** A verdict has to arrive within about a quarter of a second of the key going down.
- **Anything other than real sheet music.** No tabs and no falling-notes display.
- **Copying an existing app.** It has its own name, look and lessons, and it ships with no copyrighted songs.

## What the tests showed

| Test | Result |
| --- | --- |
| Chords it was told to expect, on a recording it had not seen | 19 or 20 of 20 accepted, including 12 quick changes at about 90 a minute |
| The same chords with one note changed | 252 to 256 of 256 rejected |
| Speed of a verdict | About a quarter of a second when it knows what to expect |
| A note sitting on an overtone of a lower note, such as an octave or a right-hand C over a left-hand C | Could not be confirmed or ruled out in any of four test pairs |
| Reading printed music from a picture | 96 of 96 notes and every rhythm right on 12 clean bars, read two bars at a time |

Hidden notes are taken on trust. Loudness cannot settle them, because the balance between a note and its overtone moved by about 6 dB when the phone moved. Notes below the C below middle C are untested. The live case is also untested: all of this used recordings.

## Ways of building it

A web app added to the home screen, built as a thin slice first and then grown in layers. An App Store app from the start was set aside for later. A page inside Claude was ruled out because it cannot use the microphone.

## Decisions

Owner: real sheet music only, blue for right and red for wrong, the app holds the player until it is right. Home offers Play music and Theory. Notation files first, PDFs supported too, playback as the fallback when a bar is uncertain. The app sets the practice method. Phone or tablet on the music stand. Practice player, then PDF import, then theory. Thin slice first. Web app now, App Store app later if it works. iPhone or iPad. GitHub Pages hosting.

Builder: practice method for later layers (stop and fix, start slow, both hands early with one hand as the fallback, short sections in rotation, little and often). An open-source library draws the music and the listener from the tests runs live in the browser. Everything stored on the device with no account. Three clean repeats clear a looped bar. One built-in public-domain starter piece.

Open: the app's name and look. Public or private code repository.

## How we will know it worked

Four checks on the real piano, with the phone on the music stand:

1. The built-in piece can be played hands separately with no more than one false red in 50 notes the microphone can check.
2. Verdicts arrive within about a quarter of a second.
3. Listening still works straight after the app plays a bar back.
4. A notation file from the player's own device loads and shows correctly.

If the first or third check fails, the fix is tried in the web app first. If the phone's browser cannot be made to listen cleanly, the App Store route moves forward.
