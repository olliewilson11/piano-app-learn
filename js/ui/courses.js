import { checkpoints } from './syllabus-data.js';
import { el } from './dom.js';

const courses = [
  [
    'starter',
    'First steps at the piano',
    [
      [
        1,
        1,
        'right',
        'Find your five notes',
        'Find middle C just left of a pair of black keys near the centre. Rest your right thumb there, one finger per white key. Play E E F G with fingers 3 3 4 5.',
      ],
      [
        2,
        4,
        'right',
        'Walk back down',
        'Come down from G one white key at a time. Keep your thumb on C and let the last D ring for two beats.',
      ],
      [
        1,
        4,
        'left',
        'Build the bass',
        'Start with your left little finger on C below middle C. Count “one two, three four” and change from C to E on three.',
      ],
      [
        1,
        4,
        'both',
        'Line up the hands',
        'Play both hands together on beat one. Keep the left key held while the right hand repeats E. Change the bass under F.',
      ],
      [
        5,
        8,
        'right',
        'Hear the new ending',
        'The opening returns. Listen for the difference in the last bar and settle on C with your thumb.',
      ],
      [
        1,
        8,
        'both',
        'Play both phrases',
        'Take a breath after bar four. Keep counting in fours and aim for a quieter final C.',
      ],
    ],
  ],
  [
    'twinkle-twinkle-little-star',
    'Play a melody with wide skips',
    [
      [
        1,
        2,
        'right',
        'Reach for the star',
        'Play middle C twice with your thumb, then G twice with finger four. Keep finger five free for A.',
      ],
      [
        3,
        4,
        'right',
        'Land gently',
        'Move down in pairs from F to D, then hold C. Release your wrist at the end of the phrase.',
      ],
      [
        5,
        8,
        'right',
        'Remember the middle',
        'Play G G F F, then E E D. Repeat that answer with the same fingering.',
      ],
      [
        1,
        12,
        'left',
        'Map the changes',
        'Listen for the bass changes. Look at the next low note while the current one rings.',
      ],
      [
        1,
        12,
        'both',
        'Bring back the theme',
        'Keep the bass softer than the tune. After the two answers, return to your opening C.',
      ],
    ],
  ],
  [
    'sakura-sakura',
    'Shape a Japanese folk tune',
    [
      [
        1,
        2,
        'right',
        'Make an echo',
        'Repeat A A B twice. Let the second group sound softer while keeping the same pulse.',
      ],
      [
        3,
        6,
        'right',
        'Turn around C',
        'Climb through A B C and turn back to B. Look ahead to the leap down to F.',
      ],
      [
        7,
        10,
        'right',
        'Repeat the arc',
        'Notice how the phrase returns. Keep your wrist loose through the leap from E to C.',
      ],
      [
        11,
        14,
        'right',
        'Finish the melody',
        'Return to A A B. Listen once and sing the ending before playing it.',
      ],
      [
        1,
        14,
        'both',
        'Balance the sound',
        'Let each bass note ring while the melody moves. Leave a little space between phrases.',
      ],
    ],
  ],
  [
    'silent-night-2-bass',
    'A flowing Christmas duet',
    [
      [
        1,
        2,
        'right',
        'Rock in two',
        'Count ONE two three FOUR five six. Let G lean gently into the short A, then settle on E.',
      ],
      [
        3,
        4,
        'right',
        'Find the high D',
        'Move your hand before the repeated high D. Answer with the lower pair of Cs.',
      ],
      [5, 8, 'right', 'Shape the refrain', 'Sing the A to C rise. Take a breath at the rest before repeating.'],
      [
        9,
        12,
        'right',
        'Float back home',
        'Lighten your wrist on the high F. Slow the final descent and release together at the rest.',
      ],
      [
        1,
        12,
        'left',
        'Anchor the pulse',
        'Count in groups of three as you hold each bass note. Prepare the next position before moving.',
      ],
      [
        1,
        12,
        'both',
        'Sing over the bass',
        'Keep the melody a little louder. Feel two big pulses per bar all the way to the final C.',
      ],
    ],
  ],
  [
    'fur-elise-theme',
    'Beethoven’s opening theme',
    [
      [
        1,
        2,
        'right',
        'A semitone apart',
        'Alternate E and the black key D sharp just below it. Use fingers 5 and 4, then look down to B.',
      ],
      [
        3,
        5,
        'right',
        'Open the hand',
        'Land on A. Move to C with the thumb and let your wrist lead each rising group.',
      ],
      [
        6,
        9,
        'right',
        'Change the ending',
        'Repeat the opening figure, then notice the descent through C and B to A.',
      ],
      [
        10,
        16,
        'right',
        'Connect the return',
        'Listen through the return once. Keep the short notes even and release tension at the end.',
      ],
      [
        1,
        16,
        'both',
        'Play the theme',
        'Keep the lower notes light. Let the alternating E and D sharp carry the pulse.',
      ],
    ],
  ],
];
const key = 'song-lessons-v1';
export function completions() {
  try {
    return JSON.parse(localStorage.getItem(key)) || {};
  } catch {
    return {};
  }
}
export function finishLesson(lesson) {
  try {
    localStorage.setItem(key, JSON.stringify({ ...completions(), [lesson.id]: Date.now() }));
    return true;
  } catch {
    return false;
  }
}
function makeLessons(id, steps) {
  const lessons = steps.map(([start, end, hand, title, tip], i) => ({
    start,
    end,
    hand,
    title,
    tip,
    id: id + '#' + i,
    number: i + 1,
    total: steps.length,
  }));
  lessons.forEach((l, i) => (l.next = lessons[i + 1]));

  return lessons;
}
export function findLesson(entry) {
  if (entry.lesson?.startsWith('syllabus#')) return checkpoints.find((l) => l.id === entry.lesson);
  const course = courses.find(([slug]) => entry.id === slug || entry.id.endsWith('/' + slug + '.musicxml'));
  return course && makeLessons(entry.id, course[2]).find((l) => l.id === entry.lesson);
}
export function courseList(index, open) {
  const done = completions();
  return el(
    'div',
    { className: 'courses' },
    courses.flatMap(([slug, subtitle, steps]) => {
      const match = [...index].find(([id]) => id === slug || id.endsWith('/' + slug + '.musicxml'));
      if (!match) return [];
      const [id, { p, v }] = match;
      const lessons = makeLessons(id, steps);
      const next = lessons.find((l) => !done[l.id]);
      const count = lessons.filter((l) => done[l.id]).length;
      const label = (textContent, tag = 'small') => el(tag, { textContent });
      const panel = el(
        'details',
        {
          className: 'course',
          open:
            (count > 0 && !!next) ||
            (slug === 'starter' &&
              Object.keys(done).every((id) => id.startsWith('year#') || id.startsWith('syllabus#'))),
        },
        [
          el('summary', {}, [
            el('img', { src: 'art/' + p.cover + '.webp', alt: '' }),
            el('div', {}, [label(p.title, 'strong'), label(subtitle)]),
            label(count + ' / ' + steps.length, 'b'),
          ]),
          ...lessons.map((l) =>
            el('div', { className: 'chapter' }, [
              el('div', {}, [
                label(l.number + '. ' + l.title, 'strong'),
                label(
                  'Bar' +
                    (l.start === l.end ? ' ' + l.start : 's ' + l.start + '–' + l.end) +
                    ' · ' +
                    l.hand +
                    ' · ' +
                    l.tip,
                ),
              ]),
              el('button', {
                className: l === next ? 'primary' : 'bar-button',
                textContent: done[l.id] ? 'Replay' : l === next ? 'Start lesson' : 'Try',
                onclick: () => open(p, v, false, null, l.hand, null, 52, l),
              }),
            ]),
          ),
        ],
      );
      return [panel];
    }),
  );
}
