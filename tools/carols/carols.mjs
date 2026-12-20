// The carols of the Christmas shelf and where each one comes from in the book.
// file: the start of the source file's name. index: which tune, when a file holds two.
// move: an interval to bring the carol into an easier key, as note names and semitones.
// cues: false leaves out the small notes that only some verses need. from: ticks of introduction to leave out.
// edits: changes to the source before it is read, each [text as it stands, text to read instead].
export const CAROLS = [
  {
    id: 'silent-night', title: 'Silent Night', by: 'Franz Gruber', file: '035-', move: { steps: 1, semitones: 2 },
    // The 1910 hymnal turns "all is calm, all is bright" with a passing note. This is the plain form sung today.
    edits: [
      ["c'8.[ b16] c8 a4. |", "c'4 c8 a4. |"], ['bes8.[ a16] bes8 f4. |', 'bes4 bes8 f4. |'],
      ['ees8.[ d16] ees8 c4. |', 'ees4 ees8 c4. |'], ['d8.[ c16] d8 d4. |', 'd4 d8 d4. |'],
    ],
  },
  { id: 'away-in-a-manger', title: 'Away in a Manger', by: 'William Kirkpatrick', file: '028-', index: 1 },      // the file's first tune is Murray's, sung in America
  { id: 'good-king-wenceslas', title: 'Good King Wenceslas', by: 'Traditional, set by John Stainer', file: '042-', move: { steps: -1, semitones: -2 } },
  { id: 'joy-to-the-world', title: 'Joy to the World', by: 'Lowell Mason', file: '014-' },
  { id: 'once-in-royal-davids-city', title: 'Once in Royal David’s City', by: 'Henry Gauntlett', file: '046-' },
  { id: 'the-first-nowell', title: 'The First Nowell', by: 'Traditional, set by John Stainer', file: '016-' },
  { id: 'o-come-all-ye-faithful', title: 'O Come, All Ye Faithful', by: 'John Francis Wade', file: '013-', move: { steps: -1, semitones: -2 } },
  { id: 'hark-the-herald-angels-sing', title: 'Hark! The Herald Angels Sing', by: 'Felix Mendelssohn', file: '018-' },
  { id: 'while-shepherds-watched', title: 'While Shepherds Watched', by: 'Winchester Old', file: '055-', index: 1 },
  { id: 'deck-the-halls', title: 'Deck the Halls', by: 'Welsh traditional', file: '112-' },
  { id: 'god-rest-you-merry-gentlemen', title: 'God Rest You Merry, Gentlemen', by: 'Traditional, set by John Stainer', file: '052-' },
  { id: 'i-saw-three-ships', title: 'I Saw Three Ships', by: 'Traditional, set by John Stainer', file: '065-' },
  { id: 'ding-dong-merrily-on-high', title: 'Ding Dong Merrily on High', by: 'French traditional, set by Charles Wood', file: '032-', unfold: true },   // its repeat sign is the refrain sung twice
  { id: 'we-three-kings', title: 'We Three Kings', by: 'John Henry Hopkins', file: '106-', from: 288 },      // without its four bars of introduction
  { id: 'in-the-bleak-midwinter', title: 'In the Bleak Midwinter', by: 'Gustav Holst', file: '182-', cues: false },
  { id: 'what-child-is-this', title: 'What Child Is This', by: 'Greensleeves, set by John Stainer', file: '041-' },
  { id: 'angels-we-have-heard-on-high', title: 'Angels We Have Heard on High', by: 'French traditional', file: '022-' },
  { id: 'auld-lang-syne', title: 'Auld Lang Syne', by: 'Scottish traditional', file: '206-' },
];

export const LEVELS = [['tune', 'Tune'], ['bass', 'With bass'], ['full', 'Full']];
