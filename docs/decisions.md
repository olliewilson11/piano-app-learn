# Calls made during the build

The plan left some things open and got a few things wrong. Each time, a call was made and written down.
This is the full list in the order the calls were made, with what each one costs if it turns out to be wrong.
"No cost" means nothing is lost either way.

## The twelve that could matter to you

| # | Call | Cost if wrong |
| --- | --- | --- |
| 3 | Nothing goes on the main branch and the site is not switched on until you say so | One question at the end |
| 7 | A note counts as played only when it gets clearly louder at the strike. A note that is merely still ringing does not count | A soft, very quick repeat of a note that is still ringing gets no response and has to be played again |
| 8 | A strike that starts within 0.2 s of one already judged is treated as a late note of the same chord | Notes played faster than five a second are not all judged |
| 12 | Clean bars belong to the hand being practised. Choosing another hand starts the count again | Switching hands forgets the last hand's clean bars |
| 17 | The app draws its own marker and scrolls the music in jumps, like a page turn | How the scrolling feels is untested on the phone |
| 23 | In Listen, the last note rings for one beat and fades before the microphone reopens | Listen takes up to 0.7 s longer |
| 25 | The built-in piece ends on a C over the left hand's C, so its last right-hand note is grey | One of its 30 right-hand notes cannot be checked |
| 26 | A tall screen (a tablet, or a phone held upright) shows the music over several lines. A phone on its side shows one long line | The several-line layout is untested on a real tablet |
| 29 | After Listen the microphone reopens without asking for quiet again | If the phone moved meanwhile, "Re-measure room" is one tap |
| 32 | With a connection the app always fetches its newest files. Without one it uses the copies it kept | Each start with a connection makes a round of small requests |
| 34 | A piece with repeat signs is practised straight through once. Grace notes and ornaments are not judged | A repeated section is played once unless its bars are tapped again |
| 35 | The listener assumes the piano is within 30 cents of concert pitch. Your recordings pass as they are | A piano further out of tune would show false reds until a tuning setting is added |

## Every call, in order

### Setting up

1. The repository is `olliewilson11/piano-app-learn`, where the plan said `piano-practice`. You supplied it. The site address becomes `https://olliewilson11.github.io/piano-app-learn/`. No cost.
2. The work was done on the branch `2026-12-18-practice-player-first-build` in a private workspace, with no second working copy. No cost.
3. Nothing goes on the main branch and the site is not switched on until you confirm, because publishing is public. Cost: one question at the end.
4. Test commands name their files by pattern, and browser tests run one file at a time. Node 22 refuses a bare folder name. No cost.

### The listener

5. One test of the Fourier layer uses a 470 Hz neighbour where the plan said 452 Hz. At 452 Hz the test could not have failed. No cost.
6. Two examples of hidden notes in the plan were wrong by the plan's own rule and were corrected. A wrong note is also reported once, without its overtones, so "Heard:" names the key that was pressed. No cost.
7. A note counts as played only when it gets clearly louder at the strike, and a step whose notes are only ringing on is never right. On your second recording five of twenty chords were detected as two strikes about 0.13 s apart. The second detection was being accepted as the next chord because its notes were still in the air, which produced two false reds. Cost: a soft, very quick repeat of a note that is still ringing gets no response and has to be played again.
8. A strike that starts inside the sound a verdict was based on gets no verdict of its own. That is 0.2 s after the strike, or 0.34 s when a second look was needed. Without this, the late note of a rolled chord also played the next step. Cost: notes played faster than five a second are not all judged.
9. The test on your recording also demands no red at all and one step per chord, which is stricter than the plan. No cost.

### Practice logic

10. The practice session can report the loop count and the chosen hand, and can be started with the clean bars from an earlier visit. The screen needs all three and the plan gave no way to read them. No cost.
11. On a wrong verdict, a note that was red from the last try and is played this time goes back to black. No cost.
12. Clean bars belong to the hand being practised, so choosing another hand starts the count again. A bar that is clean with one hand is not clean with both. Cost: switching hands forgets the last hand's clean bars.
13. Looping a bar jumps to its first note. A wrong note sets the loop count back to nought at once. A bar the chosen hand does not play cannot be looped. Choosing a hand after the end starts the piece again. No cost.

### Drawing the music

14. The test piece has 18 steps where the plan said 19. The nineteenth was a position holding only a rest. The test now checks every step and all 34 notes against a count made from the file itself. No cost.
15. A mark colours the note's own notehead. The stem follows only when every note on it has the same mark. The plan's rule would have turned a whole chord red when one note was missing. No cost.
16. A tied-on notehead takes the colour of the note it continues. No cost.
17. The app draws its own marker and scrolls the music in jumps, with the marker kept between a tenth and six tenths of the way across. The drawing library's own follow mode moves the whole page and recentres on every note. Cost: how the scrolling feels is untested on the phone.
18. The drawing library is loaded only when a piece is opened. The composer line is left off and the page margins are 10 px. The plan's settings left 80 px of blank space above the music. No cost.
19. A file with no notes is refused as unreadable. Choosing a hand clears the marks. The other hand's stems and beams are greyed with its notes, and its rests stay black. No cost.

### Storage, microphone and playback

20. A file is stored as its bytes. Pieces are listed oldest first. Removing a piece also removes its progress. Older iPhone browsers have failed to store files directly. No cost.
21. The app is told when the microphone stops by itself, and gives up cleanly if sound has not started after 3 s. The microphone check has a "Share it" button beside the download link, because a home-screen app on an iPhone may not download a file. No cost.
22. One microphone test leaves out the first four blocks, because the test browser's stand-in microphone starts with a moment of silence. Two small files were added that the plan did not list: one writes the 10 s clip and one names notes. No cost.
23. In Listen, the last note rings for one beat and is faded out before the microphone reopens. The plan let it go on sounding, and the design says the app never judges while it is playing sound. Cost: Listen takes up to 0.7 s longer.
24. The playback tests count the notes and listen at the speaker themselves, in place of a test-only switch inside the app. No cost.

### Screens

25. The built-in piece and its test moved forward a task, because the screen tests open it. Its last right-hand note sits an octave over the left hand's C and is taken on trust. A proper ending on C was preferred to one the microphone could check. Cost: one of its 30 right-hand notes cannot be checked.
26. A tall screen shows the music over several lines that scroll down. A short one keeps one long line. The plan drew one line everywhere, and the design says "one line at a time on a phone and more on a tablet". Cost: the piece is drawn twice when it opens on a tall screen, and the layout is untested on a real tablet.
27. The music is scaled to the screen: up to 1.5 times on one line with about two and a half bars always in view, and 0.9 to 1.4 times over several lines. The plan set no size. No cost.
28. The home link reads "Microphone check" where the plan said "Diagnostics". The player adds "Stop loop", a band over the looped bar, a second tap on the looped bar to let it go, "Not heard:" when a note is missing and nothing wrong was heard, a line that explains grey notes and a line at the end of the piece. No cost.
29. After Listen the microphone reopens without measuring the room again, because the room has not changed. Cost: if the phone moved meanwhile, "Re-measure room" is one tap.
30. The listener forgets any strike still waiting to be judged when it is told to stop, so a tap on Listen is not judged afterwards. Playback is made ready inside the tap, because an iPhone only starts sound from inside one. No cost.
31. The look is navy ink on white, teal for actions and the amber marker, in the phone's own Didot and Avenir Next typefaces. The name and look are still open with you. This is a working look. No cost.

### Home-screen install

32. With a connection the app always fetches its newest files. Without one, or when the network takes over 4 s, it uses the copies it kept. While the app is still changing, each new version has to reach the phone on the next load. Cost: each start with a connection makes a round of small requests.
33. The part that keeps the files is switched off in tests. A test checks its list of files against the folders. The icon is drawn from `docs/icon-source.svg`. No cost.

### From the final review

34. A piece with repeat signs is practised straight through once, and grace notes and ornaments are not judged. Cost: a repeated section is played once unless its bars are tapped again.
35. The listener assumes the piano is within 30 cents of concert pitch, and nothing in the app measures or sets the tuning. Your recordings pass as they are. Cost: a piano further out of tune would show false reds until a tuning setting is added.

## Changed after the first test on the piano

- At the end of the piece the app goes back to the first note by itself. The finished piece stays blue until the next time through begins, and the first right note then clears the sheet.
- While the finished piece waits at the top, a wrong verdict is ignored. Hands coming off the keys or a tap on the phone must not turn a finished piece red. Cost: a wrong first note straight after the end shows no red, and the app simply goes on waiting for the right one.

## Changed after the first real pieces

On 18 December 2026 the 69 piano pieces of MuseTrainer's public-domain library were put through the app, each from its first note to its last. All 69 opened and ran to the end. They showed faults that the test pieces never touched.

- Repeats are followed the way they are played: back at the repeat sign, past the first ending the second time. This was already so, by way of the drawing library, but a note played right the first time through stayed black, because the unplayed second time through painted over it. A notehead now shows whichever mark one of its times through has. 26 of the 69 pieces have a repeat.
- When a repeat sign sends the music back, the bars about to be played again are wiped. A first ending keeps its marks. Cost: the blue of the first time through is gone as soon as the second begins.
- A bar that comes round again counts as a visit of its own. Looping it, changing hand and Listen stay in the time through being played. A tap on a repeated bar loops the visit nearest to where the player is.
- Notes that a file holds without printing them are no longer asked for. Notation programs keep such notes for their own playback, for example a trill written out. 17 of the 69 pieces have some.
- One long line of music is drawn as small as it takes to show its whole height, down to 0.6 of natural size. Before, it stopped at 0.9 and the lowest notes fell below the edge of a phone held sideways: 50 of the 69 pieces were too tall for such a screen. Past 0.6 the box scrolls up and down and keeps the staves in view. Cost: small notes on a phone. A tablet, or the phone held upright, shows them larger.
- A written grace note is still not asked for, but it may sound with the note it leads to without being called wrong. Cost: a note an octave or a twelfth above a grace note is taken on trust.
- The count of clean bars is out of the bars the chosen hand plays, each counted once.
- A piece takes its name from its file, with underscores turned into spaces.

Not changed, and known:

- A file with two piano parts, or a part with more than two staves, puts everything below the first staff in the left hand.
- The app has not heard a real piano play a repeat, a grace note or one of these pieces. These changes were checked with verdicts fed in by the tests.

## The library

Asked for on 19 December 2026: a library inside the app, Christmas themed to begin with, and easy versions of a piece to build up from.

- The Pieces screen now ends with two shelves: Christmas, then Classics. A tap opens a piece. Nothing has to be added first.
- Every carol comes in three steps: the tune alone, the tune with the bass, then all four voice parts as a hymn is played on the piano. Each step holds every note of the step before it. This is the "easy version first" idea in its simplest form, done by hand for the carols. Doing the same for any piece the player adds is not built yet.
- The carols are set from *A Collection of Christmas Carols*, edited by Benjamin Bloomfield, who gives it to the public domain. `tools/carols/` reads the four voice parts from its LilyPond sources and writes the three steps. `pieces/library/README.md` lists every change made to a source.
- Silent Night is given in the plain form sung today. The 1910 hymnal it is taken from turns "all is calm, all is bright" with a passing note.
- The Classics shelf holds only pieces as their composers wrote them. The easy arrangements in MuseTrainer's library are left out, because who arranged them is not recorded and an arrangement can be in copyright when the music is not.
- The Classics shelf has three pieces, the three files of MuseTrainer's library that say in their own rights line that they are in the public domain. Twenty-two more were built in and tested, then taken out before anything was published, Für Elise, the Moonlight Sonata and Clair de Lune among them. Their music is out of copyright, but their files have no rights line, the one MuseScore page looked up for them showed no licence, and MuseTrainer's word alone was not thought enough for a public site. Cost: the Classics shelf is short. Those pieces can still be added by the player from a file.
- Jingle Bells and We Wish You a Merry Christmas are not on the shelf. The carol book has Jingle Bells in its first printed form of 1857, which is not the tune sung today, and gives no source for its setting of We Wish You a Merry Christmas.
- A library piece is fetched when it is first opened and kept by the browser from then on. The lists of what the shelves hold are kept from the first visit. Cost: a piece never opened needs a connection the first time, and the screen says so. Keeping all 57 files from the first visit would have made that first visit download about a megabyte and a half more.
- Progress in a library piece is kept under the piece's file name, one record for each step of a carol.
- Coming back from a library piece, the list is where it was left.

## Changed after the library was tried on the piano

Asked on 19 December 2026: why Listen plays one bar and not the whole thing, and why the songs are short.

- Listen now plays from the bar the marker is in to the end of the piece. At the first bar that is the whole piece. With a bar looped it plays that bar alone, as before. A second tap stops it.
- The marker follows the sound, so the music scrolls with it, and goes back to the player's note when the sound ends.
- Every step now has a time in the order of playing as well as its place in the written music, so a repeated passage is heard again in its turn.
- Notes are handed to the speaker a second ahead and no further, because a piece can have thousands of notes. A note that comes due more than a tenth of a second late is left out, so a phone that stalled does not sound a pile of notes at once.
- The pace is still 72 quarter notes a minute for every piece. Cost: a quick carol is heard slower than it is sung.
- The carols are not cut. Each is one verse, which is all the music a carol has, and the app starts again at the end as a singer does for the next verse. One was short: Ding Dong Merrily on High has a repeat sign round its refrain, which was read as a repeat for the verses and left out. The refrain is now written out twice.

## Found in the final review and fixed

The review was done by the builder, with no second reviewer.

- A long piece was squeezed to fit the drawing library's width limit when shown on one line. It now keeps its natural spacing.
- A notation file saved as UTF-16 was refused. It now loads.
- An iPhone may grey out `.musicxml` and `.mxl` files in the file chooser. "Choose from all files" opens the chooser with no filter.
- "Allow microphone" did nothing while the music was still loading. It now waits until the music is on the screen.

## Left for later

- Listen cannot play one line alone. The design also says "or line".
- Listen plays every piece at one pace. A file's own tempo mark is not read.
- A tap on the phone is filtered only as a short knock. A music stand that rattles for longer could be judged as a note.
- A still-ringing note struck again quickly may get no response, because it has to get clearly louder. No recording so far has a repeated note in it.
- Bars that were clean before a reload are counted and not drawn any differently.
- The other hand's rests stay black when its notes are greyed.
- Adding the same file twice lists it twice.
- Keeping the screen awake is asked for and not guaranteed in a home-screen app on older iPhone software.
