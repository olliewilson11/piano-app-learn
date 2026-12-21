# The library

## Traditional repertoire and technique

The repertoire shelf includes 37 melodies from Francis O’Neill’s *Music of Ireland* (1903) and 49 from James Aird’s *A Selection of Scotch, English, Irish and Foreign Airs* (six volumes, late eighteenth and early nineteenth centuries). These are new practice settings of historical tunes. The melody data was prepared using the [music21 corpus](https://github.com/cuthbertLab/music21/tree/master/music21/corpus) from music21 10.5.2. See the ABC transcriptions in `oneills1850` (various contributors) and `airdsAirs` (Jack Campin).

Each entry in `tools/airs.json` identifies the collection, source file stem, tune number, key and meter. The notes are diatonic positions from C4 and lengths in sixteenths. The settings use the written melody once through, omit ornaments and repeat instructions, and add a simple left hand based on the melody in each measure. These are study versions. The bass and difficulty labels are generated.

The same shelf includes one scale and one arpeggio exercise in each of the twelve major keys. Run `node tools/repertoire.mjs` to reproduce the scores and shelf, then `python3 tools/score-facts.py` to rebuild the opening key signatures, written measure counts and technique tags used by the filters. The technique tag uses the number of staves, voices and printed chords.

## Melodies

The 22 short piano studies in `melodies/` are new teaching arrangements. They use traditional or public-domain melodies and one original study, Autumn Waltz. The catalogue identifies each tune and composer or tradition. The theme studies, including Für Elise, are simplified excerpts. Canon in C transposes Pachelbel’s familiar progression to C major.

Run `node tools/melodies.mjs` to regenerate the MusicXML files and catalogue. The source contains the melody and bass for each arrangement and checks the length of every bar. Choose Right in the player to hear or practise only the tune.

## Christmas

Eighteen carols, each in three steps written by `tools/carols/build.mjs`:

1. `-1-tune`: the tune alone, on one staff
2. `-2-bass`: the tune over the bass
3. `-3-full`: all four voice parts on two staves, as a hymn is played on the piano

The notes come from *A Collection of Christmas Carols*, edited by Benjamin Bloomfield
(https://github.com/bbloomf/christmas-carols). Its licence reads: "Please feel free to re-use anything in this repository.
It is made up of things that I found in the public domain, and I intend for them to remain in the public domain."
The LilyPond sources used are kept in `tools/carols/sources/`. Each says who wrote or arranged the music, where that is known.
Sixteen name the book the setting is taken from. Six of the seven books give their year, from 1892 to 1924.
The seventh, *Christmas Carols, New and Old*, is the collection arranged by Stainer, who died in 1901.
Two sources name no book: Away in a Manger, by Kirkpatrick, who died in 1921, where a note left in the source points to ChristmasCarolMusic.org,
and In the Bleak Midwinter, Holst's setting of 1906, which the collection takes from CantateDomino.org.
Of the composers and arrangers the sources name, the last to die was Gustav Holst, in 1934.
The files here hold the notes only, with no words.

Where the files differ from the sources:

- **Key.** Silent Night is moved from B flat to C. O Come, All Ye Faithful and Good King Wenceslas are moved from A to G.
- **Silent Night.** The 1910 hymnal turns "all is calm, all is bright" with a passing note. The files have the plain form sung today.
- **We Three Kings.** The four bars of introduction are left out.
- **In the Bleak Midwinter.** The small notes that only some verses need are left out.
- **Away in a Manger** is the tune by Kirkpatrick, the one sung in Britain. The source file has Murray's tune first, the one sung in America.
- A repeat that only stands for the verses is not written out. Ding Dong Merrily on High has its first line twice, as written, and its refrain twice, as its repeat sign asks.

## Classics

Three piano pieces as their composers wrote them. The files are copies, under shorter names, of files in
MuseTrainer's library (https://github.com/musetrainer/library), which describes itself as a library of public-domain MusicXML files.
Only files that say so themselves are here: each of the three has "Public Domain" in its own rights line.

| File here | File in the MuseTrainer library | Rights line in the file |
| --- | --- | --- |
| minuet-in-g.mxl | Bach_Minuet_in_G_Major_BWV_Anh._114.mxl | Public Domain (PianoXML typeset) |
| chopin-prelude-e-minor.mxl | Prlude_No._4_in_E_Minor_Op._28_-_Frdric_Chopin.mxl | Public Domain |
| joplin-the-entertainer.mxl | The_Entertainer_-_Scott_Joplin_-_1902.mxl | Public Domain |

Twenty-two more pieces of that library were tried in the app and work, among them Für Elise, the Moonlight Sonata and Clair de Lune.
They are not here. Their music is out of copyright, but the files have no rights line,
and nothing found so far shows that the people who wrote them out gave them away.
They can be added when that is shown, or set afresh from a source with a stated licence.

## Pop

Three new practice miniatures and two arrangements of older Christmas songs are in `tools/pop.mjs`. The latter also appear in the Christmas filter. Run `node tools/pop.mjs`, `python3 tools/score-facts.py` and `npm run rights` after editing them. Check the source, arrangement and territorial rights before distribution. None of the new pieces use a commercial recording.

## Contemporary originals

The 12 non-seasonal tracks in modern/ are original 16-bar studies written for the app. The lead patterns, rhythms, bass progressions and tempos are in tools/modern.mjs. They contain no commercial audio. Generated practice variants are made on demand from the stored originals. Review the originals and variants for musical quality, similarity and rights before release.
