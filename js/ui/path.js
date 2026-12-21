import { el } from './dom.js';
import { editions } from '../score/arrange.js';
import { completions } from './courses.js';
import { readScore } from './song-study.js';
import { noteName } from './note-names.js';

const weeks = [
  [
    'Ode to Joy',
    'Keyboard geography',
    'Middle C is C4, just left of two black keys.',
    'Which key sits just left of two black keys?',
    'C',
    'E',
    'G',
    'Start with your thumb on C4. Let one finger rest on each white key.',
  ],
  [
    'Hot Cross Buns',
    'Stepwise motion',
    'Adjacent white keys are neighbours in the C major scale.',
    'Which white key follows D going up?',
    'E',
    'C',
    'F',
    'Say each note before you play. Notice which notes repeat.',
  ],
  [
    'Mary Had a Little Lamb',
    'Repeated notes',
    'Repeated pitches need a fresh attack.',
    'What makes a repeated piano note sound again?',
    'Release and replay',
    'Hold the key',
    'Press the pedal',
    'Release gently before playing the same pitch again.',
  ],
  [
    'London Bridge',
    'Steady pulse',
    'A beat is a regular unit of musical time.',
    'What should stay steady across a rest?',
    'Pulse',
    'Volume',
    'Finger number',
    'Tap the beat before starting, then keep counting.',
  ],
  [
    'Lightly Row',
    'Skips',
    'A third spans three letter names including the first.',
    'A third up from C is…',
    'E',
    'D',
    'F',
    'Look for a skipped white key and leave a finger over it.',
  ],
  [
    'Frère Jacques',
    'Phrases',
    'A phrase is a musical thought, often followed by a slight breath.',
    'Where is a natural place to breathe?',
    'Between phrases',
    'After every note',
    'During a held beat',
    'Shape each small group as if you were singing.',
  ],
  [
    'Three Blind Mice',
    'Direction',
    'Moving left lowers the pitch.',
    'Which way is lower?',
    'Left',
    'Right',
    'Towards the lid',
    'Track the direction before the next note.',
  ],
  [
    'Twinkle, Twinkle, Little Star',
    'Perfect fifths',
    'A perfect fifth is seven semitones.',
    'Which pitch is a fifth above C?',
    'G',
    'F',
    'A',
    'Keep your hand relaxed across the wider jumps.',
  ],
  [
    'Au clair de la lune',
    'Note values',
    'A half note lasts two quarter notes.',
    'How many quarter notes equal a half note?',
    '2',
    '3',
    '4',
    'Hold longer notes instead of rushing to the next key.',
  ],
  [
    'Old MacDonald',
    'Octaves',
    'Two neighbouring Cs are twelve semitones apart.',
    'How many semitones are in an octave?',
    '12',
    '8',
    '7',
    'Check the octave as well as the note letter.',
  ],
  [
    'Yankee Doodle',
    'Subdivision',
    'A pair of eighth notes fills one quarter note.',
    'How many eighth notes fill a quarter?',
    '2',
    '3',
    '4',
    'Count one-and, two-and to keep short notes even.',
  ],
  [
    'When the Saints Go Marching In',
    'Rests',
    'A rest has a precise duration.',
    'What should you count through a rest?',
    'The written beats',
    'Nothing',
    'One extra beat',
    'Clap first and count every silence.',
  ],
  [
    'Ode to Joy',
    'First recital',
    'A count-in establishes tempo before the first note.',
    'What does a count-in establish?',
    'Tempo',
    'Key signature',
    'Hand position',
    'Count in, then connect the phrases without restarting.',
  ],
  [
    'Autumn Waltz',
    'Triple time',
    'A waltz usually groups beats in threes.',
    'How many beats in a bar of 3/4?',
    '3',
    '2',
    '4',
    'Let the first beat carry slightly more weight.',
  ],
  [
    'Sakura Sakura',
    'Tonal colour',
    'A pentatonic scale uses five pitches per octave.',
    'How many different notes in a pentatonic scale?',
    '5',
    '6',
    '7',
    'Listen for the distinctive gaps between the pitches.',
  ],
  [
    'Brahms’ Lullaby',
    'Legato',
    'Legato joins successive notes smoothly.',
    'Which word means connected?',
    'Legato',
    'Staccato',
    'Forte',
    'Transfer weight gently as you move from key to key.',
  ],
  [
    'Long, Long Ago',
    'Dynamics',
    'Piano means soft and forte means loud.',
    'Which marking asks for a soft sound?',
    'p',
    'f',
    'ff',
    'Play one phrase softly, then slightly louder.',
  ],
  [
    'Canon in C · Theme',
    'Bass motion',
    'The bass is the lowest sounding line.',
    'Which line is the bass?',
    'Lowest',
    'Highest',
    'Fastest',
    'Follow the lowest note through the changes.',
  ],
  [
    'Largo · New World Symphony',
    'Tempo',
    'Largo asks for a broad, slow pace.',
    'What does largo suggest?',
    'Broad and slow',
    'Very fast',
    'Silent',
    'Give each note its full time.',
  ],
  [
    'Skip to My Lou',
    'Accents',
    'An accent puts extra emphasis on a note.',
    'An accent changes the note’s…',
    'Emphasis',
    'Octave',
    'Letter',
    'Gently emphasise the beginning of each group.',
  ],
  [
    'Drunken Sailor',
    'Minor colour',
    'A minor third spans three semitones.',
    'Which is a minor third above A?',
    'C',
    'C sharp',
    'D',
    'Compare the opening with a brighter major sound.',
  ],
  [
    'Can-Can · Theme',
    'Articulation',
    'Staccato notes are short and detached.',
    'Which marking asks for detached notes?',
    'Staccato',
    'Legato',
    'Crescendo',
    'Practise with a light bounce and a loose wrist.',
  ],
  [
    'Minuet in G',
    'Key signatures',
    'G major has one sharp, F sharp.',
    'Which pitch is sharpened in G major?',
    'F',
    'C',
    'G',
    'Locate F sharp before you start.',
  ],
  [
    'After the Rain',
    'Balance',
    'A melody can stand out over a quieter accompaniment.',
    'Which part should sing over the bass?',
    'Melody',
    'Pedal',
    'Metronome',
    'Keep your left hand lighter than the tune.',
  ],
  [
    'City Lights',
    'Coordination',
    'Vertical alignment shows sounds that start together.',
    'How do vertically aligned notes start?',
    'Together',
    'Low note first',
    'High note first',
    'Pause over each shared attack and prepare both hands.',
  ],
  [
    'Apricot Sky',
    'Two-hand recital',
    'A steady pulse helps two parts fit together.',
    'What should both hands share?',
    'Pulse',
    'Finger numbers',
    'Octave',
    'Play one relaxed pass before raising the tempo.',
  ],
  [
    'Neon Tide',
    'Triads',
    'A root-position triad stacks two thirds.',
    'Which pitches form C major?',
    'C E G',
    'C D G',
    'C F A',
    'Identify the bass note and hear the changing harmony.',
  ],
  [
    'Paper Satellites',
    'Syncopation',
    'Syncopation emphasises unexpected parts of the beat.',
    'Where can a syncopated accent fall?',
    'Off the beat',
    'Only beat one',
    'Only at the end',
    'Tap a steady beat and sing the offbeat notes over it.',
  ],
  [
    'Soft Focus',
    'Sevenths',
    'A seventh adds a fourth chord tone to a triad.',
    'Which note completes C major seven above C E G?',
    'B',
    'A',
    'D',
    'Listen for notes that colour the basic chord.',
  ],
  [
    'Blue Hour',
    'Minor triads',
    'A minor triad stacks a minor third and then a major third.',
    'Which pitches form A minor?',
    'A C E',
    'A C sharp E',
    'A D E',
    'Let the minor sound ring, keeping the bass soft.',
  ],
  [
    'Signal Fires',
    'Sixteenths',
    'Four sixteenth notes fit one quarter note.',
    'How many sixteenths fit a quarter?',
    '4',
    '2',
    '8',
    'Count one-e-and-a before joining hands.',
  ],
  [
    'Night Bus',
    'Ostinato',
    'An ostinato is a repeating musical pattern.',
    'Which term describes a repeated pattern?',
    'Ostinato',
    'Ritardando',
    'Fermata',
    'Learn the recurring pattern before connecting its variations.',
  ],
  [
    'Open Windows',
    'Inversions',
    'An inversion puts a chord tone other than the root in the bass.',
    'Which note is lowest in first inversion C major?',
    'E',
    'C',
    'G',
    'Notice how changing the bass changes the colour.',
  ],
  [
    'Last Train Home',
    'Sustain',
    'The damper pedal lets notes ring after release.',
    'What can blur a harmony change?',
    'Holding the pedal too long',
    'Counting slowly',
    'Playing one hand',
    'Learn the passage without pedal first.',
  ],
  [
    'Orbit Lines',
    'Voice leading',
    'Smooth voice leading uses common tones and small movements.',
    'Which pitch belongs to both C and G major triads?',
    'G',
    'C',
    'B',
    'Keep shared pitches in mind while moving to the next shape.',
  ],
  [
    'Side Street',
    'Backbeat',
    'A typical pop backbeat accents two and four in 4/4.',
    'Which beats form a common backbeat?',
    '2 and 4',
    '1 and 3',
    '1 and 2',
    'Clap the backbeat before playing.',
  ],
  [
    'After Hours',
    'Extensions',
    'A ninth sounds an octave plus a second above its root.',
    'Which letter is a ninth above C?',
    'D',
    'E',
    'B',
    'Listen for tension between melody and bass.',
  ],
  [
    'Flashback',
    'Tempo building',
    'BPM means beats per minute.',
    'At 120 BPM how many beats pass each second?',
    '2',
    '1',
    '4',
    'Choose a slow tempo. Increase it only after a clean pass.',
  ],
  [
    'Neon Tide',
    'Pop recital',
    'A motif is a short recognisable musical idea.',
    'What is a motif?',
    'A short musical idea',
    'A tempo unit',
    'A pedal mark',
    'Bring the recurring hook forward each time it returns.',
  ],
  [
    'Für Elise · Theme',
    'Semitones',
    'A semitone moves to the nearest piano key.',
    'One semitone below E is…',
    'D sharp',
    'D',
    'C sharp',
    'Keep fingers close to the keys through the opening alternation.',
  ],
  [
    'Minuet in G',
    'Dance phrasing',
    'A downbeat starts a measure.',
    'Which beat is the downbeat?',
    'First',
    'Second',
    'Last',
    'Shape groups around the first beat and release the last lightly.',
  ],
  [
    'Prelude in E minor, Op. 28 No. 4',
    'Chromatic movement',
    'Chromatic lines move in semitones.',
    'How many semitones in a whole tone?',
    '2',
    '3',
    '1',
    'Listen for small changes between successive harmonies.',
  ],
  [
    'The Entertainer',
    'Ragtime',
    'Ragtime often pairs a steady bass with a syncopated melody.',
    'Which part usually keeps the steady stride?',
    'Bass',
    'Syncopated melody',
    'Pedal',
    'Play the bass evenly before adding the offbeat melody.',
  ],
  [
    'Soft Focus',
    'Broken chords',
    'Arpeggios spread chord tones over time.',
    'How is an arpeggio played?',
    'In succession',
    'All at once',
    'Always loud',
    'Move the wrist towards the next position before the leap.',
  ],
  [
    'City Lights',
    'Common time',
    'Common time means four quarter beats in each bar.',
    'Which meter is common time?',
    '4/4',
    '3/4',
    '6/8',
    'Keep the bar moving under longer melody notes.',
  ],
  [
    'After Hours',
    'Dominant harmony',
    'In C major the dominant chord is built on G.',
    'Which degree is the dominant?',
    'Fifth',
    'Third',
    'Second',
    'Listen for tension before a phrase settles.',
  ],
  [
    'Night Bus',
    'Independent hands',
    'Contrary motion means two lines move in opposite directions.',
    'When one hand rises and the other falls, this is…',
    'Contrary motion',
    'Parallel motion',
    'Unison',
    'Track each hand’s direction as a separate line.',
  ],
  [
    'Paper Satellites',
    'Ties and attacks',
    'Tied pitches sound as one sustained note.',
    'How many attacks for a pair of tied notes?',
    '1',
    '2',
    '3',
    'Distinguish held pitches from repeated attacks.',
  ],
  [
    'Signal Fires',
    'Tempo control',
    'Accelerando asks for a gradual increase in speed.',
    'Which marking asks for a gradual slowing?',
    'Ritardando',
    'Accelerando',
    'Forte',
    'Keep the pulse steady even through difficult transitions.',
  ],
  [
    'Für Elise · Theme',
    'Form',
    'In ABA form the opening section returns after contrasting material.',
    'Which section returns in ABA form?',
    'A',
    'B',
    'C',
    'Notice when a familiar figure returns with a different ending.',
  ],
  [
    'The Entertainer',
    'Performance recovery',
    'A landmark is a place where you can restart confidently.',
    'What helps recover from a slip?',
    'Practised landmarks',
    'Always restarting at bar one',
    'Playing faster',
    'Choose a landing point in each phrase and practise restarting there.',
  ],
  [
    'Neon Tide',
    'Final performance',
    'A performance connects phrases into a continuous line.',
    'What helps carry the music across a section change?',
    'A shared pulse',
    'A fresh count-in every bar',
    'Extra pedal',
    'Connect the sections, then try Follow along to check your timing.',
  ],
];
const stages = [
  'Read the opening',
  'Answer the phrase',
  'Find the bass',
  'Join the hands',
  'Explore the next section',
  'Connect the ending',
  'Weekly play-through',
];
export function daySpec(day, pieces) {
  const week = Math.min(51, Math.floor((day - 1) / 7));
  const slot = day === 365 ? 7 : (day - 1) % 7;
  const [title, skill, concept, question, answer, x, y, tip] = weeks[week];
  const p = pieces.find((piece) => piece.title === title && piece.file);
  if (!p) return null;
  const v =
    p.level === 'Advanced' ? editions(p).find((v) => v.level === (week < 26 ? 'Easy' : 'Intermediate')) : p;
  return { p, v, slot, week, skill, concept, question, answer, x, y, tip };
}
export function challenge(spec, score, day) {
  const { slot, week, skill, tip, question, answer, x, y, concept } = spec;
  const bars = score.bars;
  const n = bars.length,
    half = Math.ceil(n / 2);
  const size = Math.min(week < 4 ? 1 : week < 13 ? 2 : 4, half);
  const ranges = [
    [0, size],
    [size, 2 * size],
    [0, half],
    [0, half],
    [half, half + size],
    [half, n],
    [0, week === 51 ? half : n],
    [0, n],
  ];
  let [a, b] = ranges[slot];
  b = Math.min(n, b);
  let hand = slot === 2 ? 'left' : slot <= 1 || slot === 4 ? 'right' : 'both';
  const mine = () =>
    bars
      .slice(a, b)
      .flatMap((bar) => bar.events)
      .map((e) => e.notes.filter((n) => hand === 'both' || n.staff === (hand === 'left' ? 1 : 0)))
      .filter((notes) => notes.length);
  if (!mine().length) hand = 'both';
  if (!mine().length) {
    a = 0;
    b = n;
  }
  const notes = mine(),
    first = notes[0][0].midi,
    second = notes[1]?.[0]?.midi ?? first;
  const { beats, unit } = bars[a];
  const direction = second > first ? 'Higher' : second === first ? 'Same pitch' : 'Lower';
  const semitones = Math.abs(second - first);
  const letter = noteName(first);
  const keys = [letter, noteName(first + 2), noteName(first - 2)];
  const cards = [
    [concept, question, answer, x, y],
    [
      'Read the opening of this section. The first two pitches are ' + letter + ' and ' + noteName(second) + '.',
      'Where does the second pitch go?',
      direction,
      ...['Higher', 'Lower', 'Same pitch'].filter((s) => s !== direction),
    ],
    [
      'Bass notes anchor the harmony. ' + letter + ' is your starting pitch.',
      'Which note starts your part?',
      ...keys,
    ],
    [
      'The written meter is ' +
        beats +
        '/' +
        unit +
        '. The upper number counts the indicated note values in a full bar.',
      'How many ' + (unit === 8 ? 'eighth' : unit === 2 ? 'half' : 'quarter') + ' notes fill a complete bar?',
      String(beats),
      String(beats + 1),
      String(beats + 2),
    ],
    [
      'Count every black and white key from ' +
        letter +
        ' to ' +
        noteName(second) +
        '. A repeated note moves zero steps.',
      'How many semitones apart are those pitches?',
      String(semitones),
      String(semitones + 1),
      String(semitones + 2),
    ],
    [
      'The next passage starts on ' + letter + '. An octave adds twelve semitones.',
      'Which note is one octave above your starting note?',
      noteName(first + 12),
      noteName(first + 7),
      noteName(first + 5),
    ],
    ['Recall this week’s topic · ' + skill, question, answer, x, y],
    [
      'Your final challenge is to play the whole intermediate arrangement.',
      'What should you do if a transition keeps going wrong?',
      'Isolate it, slow down, then reconnect',
      'Speed up',
      'Skip the transition',
    ],
  ];
  if (week < 4) {
    cards[4] = [
      'The white keys cycle through A B C D E F G.',
      'Which letter follows ' + letter[0] + '?',
      'ABCDEFG'[('ABCDEFG'.indexOf(letter[0]) + 1) % 7],
      letter[0],
      'ABCDEFG'[('ABCDEFG'.indexOf(letter[0]) + 2) % 7],
    ];
    cards[5] = [
      'The small number after a note identifies its octave. For example, middle C is C4.',
      'Which octave contains ' + letter + '?',
      letter.slice(-1),
      String(Number(letter.slice(-1)) + 1),
      String(Number(letter.slice(-1)) - 1),
    ];
  }
  if (week >= 26) {
    const distance = semitones % 12;
    const intervals = [
      'unison',
      'minor second',
      'major second',
      'minor third',
      'major third',
      'perfect fourth',
      'tritone',
      'perfect fifth',
      'minor sixth',
      'major sixth',
      'minor seventh',
      'major seventh',
    ];
    cards[1] = [
      'Compare ' +
        letter +
        ' and ' +
        noteName(second) +
        '. Ignore complete octaves and count the remaining semitones.',
      'Which interval matches ' + distance + ' semitones?',
      intervals[distance],
      intervals[(distance + 2) % 12],
      intervals[(distance + 7) % 12],
    ];
    cards[2] = [
      'Take ' + letter + ' as a root. A minor third is three semitones and a major third is four.',
      'Which pitch is a ' + (week % 2 ? 'minor' : 'major') + ' third above it?',
      noteName(first + (week % 2 ? 3 : 4)),
      noteName(first + (week % 2 ? 4 : 3)),
      noteName(first + 7),
    ];
    cards[5] = [
      'A perfect fifth spans seven semitones. Use the first pitch as a starting point.',
      'Which pitch is a fifth above ' + letter + '?',
      noteName(first + 7),
      noteName(first + 6),
      noteName(first + 8),
    ];
  }
  const lesson = {
    id: 'year#' + (day - 1),
    day,
    number: day,
    total: 365,
    hand,
    start: a + 1,
    end: b,
    title: slot === 7 ? 'Graduation' : stages[slot],
    tip: tip + ' Start on ' + letter + '.',
  };
  return { card: cards[slot], lesson };
}
const label = (tag, textContent) => el(tag, { textContent });
export function yearPath(pieces, open) {
  const done = completions();
  const days = Array.from({ length: 365 }, (_, i) => i + 1);
  const passed = (d) => !!done['year#' + (d - 1)];
  let last = 1;
  try {
    last = Math.min(365, Math.max(1, Number(localStorage.getItem('path-day')) || 1));
  } catch {}
  const current = days.find((d) => d >= last && !passed(d)) || days.find((d) => !passed(d)) || 365;
  const dates = new Set(days.filter(passed).map((d) => new Date(done['year#' + (d - 1)]).toDateString()));
  const today = new Date();
  if (!dates.has(today.toDateString())) today.setDate(today.getDate() - 1);
  let streak = 0;
  while (dates.has(today.toDateString())) {
    streak++;
    today.setDate(today.getDate() - 1);
  }
  const count = days.filter(passed).length;
  const body = el('div', { className: 'day-content' });
  const choose = el('select', { attrs: { 'aria-label': 'Week' } }, [
    ...weeks.map((w, i) => el('option', { value: i, textContent: 'Week ' + (i + 1) + ' · ' + w[1] })),
    el('option', { value: 52, textContent: 'Day 365 · Graduation' }),
  ]);
  const strip = el('div', { className: 'day-strip' });
  const panel = el('section', { className: 'path' }, [
    label('h2', '365 days at the piano'),
    label(
      'p',
      count
        ? count * 10 + ' XP · ' + streak + ' day streak · ' + dates.size + ' days practised'
        : 'One short lesson a day, from your first notes to intermediate songs.',
    ),
    el('div', { className: 'daily' }, [
      label('strong', count + ' / 365 complete'),
      el('progress', { max: 365, value: count, attrs: { 'aria-label': 'Year progress' } }),
      el('button', { className: 'text-link', textContent: 'Resume', onclick: () => draw(current) }),
    ]),
    choose,
    strip,
    body,
  ]);
  let serial = 0;
  async function draw(day) {
    const token = ++serial;
    const block = Math.floor((day - 1) / 7);
    choose.value = String(block);
    strip.replaceChildren(
      ...days
        .slice(block * 7, block * 7 + 7)
        .map((d) =>
          el('button', {
            textContent: (passed(d) ? '✓ ' : '') + d,
            attrs: { 'aria-pressed': String(d === day), 'aria-label': 'Day ' + d },
            onclick: () => draw(d),
          }),
        ),
    );
    const spec = daySpec(day, pieces);
    body.replaceChildren(
      label('p', spec ? 'Preparing music…' : 'This lesson needs the library. Reconnect and retry.'),
    );
    if (!spec) return;
    try {
      const { p, v, skill } = spec;
      const score = await readScore(p, v, true);
      if (token !== serial || !panel.isConnected) return;
      const { lesson, card } = challenge(spec, score, day);
      const [concept, question, answer, ...others] = card;
      const feedback = el('p', { attrs: { role: 'status' } });
      const play = el('button', {
        className: 'primary',
        textContent: 'Play the lesson',
        disabled: true,
        onclick: () => {
          try {
            localStorage.setItem('path-day', String(day));
          } catch {}
          open(p, v, false, null, lesson.hand, null, 52, lesson, score);
        },
      });
      const options = [...others];
      options.splice((day * 7 + Math.floor(day / 4)) % 3, 0, answer);
      const buttons = el(
        'div',
        { className: 'answers' },
        options.map((option) =>
          el('button', {
            className: 'bar-button',
            textContent: option,
            onclick: () => {
              if (answer === option) {
                feedback.textContent = 'Correct. Now try it in the song.';
                play.disabled = false;
                play.scrollIntoView({ block: 'nearest' });
                for (const b of buttons.children) b.disabled = true;
              } else feedback.textContent = 'Try again. ' + (spec.slot === 6 ? spec.concept : concept);
            },
          }),
        ),
      );
      body.replaceChildren(
        label('div', 'Day ' + day + ' · ' + lesson.title),
        label('h2', skill),
        label('p', concept),
        label('strong', question),
        buttons,
        feedback,
        el('div', { className: 'task' }, [
          el('img', { alt: '', src: 'art/' + p.cover + '.webp' }),
          el('div', {}, [
            label('strong', p.title),
            label('small', v.level + ' · Bars ' + lesson.start + '–' + lesson.end + ' · ' + lesson.hand),
          ]),
          play,
        ]),
        label('p', lesson.tip + ' Finish every step in Learn with at least 80% accuracy.'),
      );
    } catch {
      if (token === serial)
        body.replaceChildren(
          label('p', 'This score needs a connection on first use.'),
          el('button', { className: 'bar-button', textContent: 'Retry', onclick: () => draw(day) }),
        );
    }
  }
  choose.onchange = () => draw(Number(choose.value) * 7 + 1);
  draw(current);
  return panel;
}
