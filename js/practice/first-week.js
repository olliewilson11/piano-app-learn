// A dash sustains the previous beat. A question mark is a note the learner chooses.
// Each teaching point has a first try and a transfer to a different pattern.
function workshop(title, lesson, question, answers, why, pairs) {
  const rounds = pairs.flatMap(([mode, cue, first, second]) =>
    [first, second].map((notes) => ({ mode, cue, notes })),
  );
  return { title, lesson, question, answers, why, rounds };
}
export const days = [
  {
    title: 'Find your first tune',
    aim: 'Find middle C without counting keys. Play a tune with three relaxed fingers.',
    blocks: [
      workshop(
        'Meet the keyboard',
        'Sit near the front of your seat, feet supported and forearms level. Let your shoulders drop. Stop if anything hurts. On a phone, tap the white keys below. On a piano, use the input menu or play along and answer on screen.',
        'Which landmark helps you find C?',
        ['Just left of two black keys', 'Between two black keys', 'Right of three black keys'],
        'Find a pair of black keys. C touches the left edge of that pair. The white key between them is D.',
        [
          [
            'guide',
            'Look near the middle for two black keys together. Touch the white key just to their left with your right thumb. Let it rise before you play again.',
            'C',
            'CC',
          ],
          [
            'guide',
            'The white key inside that pair is D. Rest your index finger there. Move right for a higher sound and left for a lower one.',
            'CD',
            'DC',
          ],
          [
            'guide',
            'Keep your wrist loose. Say each letter before playing. Listen for the sound going up and then down.',
            'CDC',
            'DCD',
          ],
          [
            'letters',
            'Start with your hand in your lap. Find the pair again, then play without the blue key. A repeated letter needs a fresh press.',
            'CCDC',
            'DDCD',
          ],
          [
            'memory',
            'Watch the keys light up. Say the letters when they disappear and copy the little tune.',
            'CDDC',
            'DCCD',
          ],
        ],
      ),
      workshop(
        'Give each finger a home',
        'The same letters repeat across the piano. The C near the centre is middle C, or C4. On a full piano the lowest C is C1 and this is the fourth C. D4 and E4 are its next two white neighbours.',
        'Which finger rests on E in this position?',
        ['Middle finger · 3', 'Thumb · 1', 'Index · 2'],
        'Thumb 1 on C, index 2 on D, middle finger 3 on E. Leave the other fingers loose.',
        [
          [
            'guide',
            'Put your middle finger on E, the white key just right of the pair of black keys. Keep your thumb near C.',
            'DE',
            'EDC',
          ],
          [
            'guide',
            'Play on relaxed fingertips with the side of your thumb. Let one key rise as the next goes down.',
            'CDE',
            'EDCD',
          ],
          [
            'fingers',
            'Pianists call the thumb 1, index 2 and middle finger 3. Read these finger numbers from left to right.',
            'CDEC',
            'EDCE',
          ],
          [
            'fingers',
            'Let the key return before you use the same finger twice. Check that your wrist stays level.',
            'CDDE',
            'EEDC',
          ],
          [
            'letters',
            'Lift your hand away. Find the same resting place without testing a key first.',
            'DECDE',
            'CEDDC',
          ],
        ],
      ),
      workshop(
        'Listen for direction',
        'A pitch is how high or low a sound is. Say “up”, “down” or “same” between sounds. Sing or hum the shape softly before answering. Use Show notes if listening is difficult.',
        'You hear E then D. Which way did the tune move?',
        ['Down', 'Up', 'Stayed still'],
        'D is one white key left of E. The pitch drops even when you play louder.',
        [
          [
            'echo',
            'The first note is given. Does the next sound climb or fall? Copy both sounds.',
            'DE',
            'DC',
          ],
          [
            'echo',
            'Listen for two sounds at the same height. Release and play again with the same finger.',
            'CDD',
            'EED',
          ],
          [
            'memory',
            'Trace the rise or fall with your free hand while watching. Copy after the last note.',
            'CDED',
            'EDCD',
          ],
          ['echo', 'Listen for a turn. Sing the first three, then add the ending.', 'DEDC', 'DCDE'],
          [
            'echo',
            'Listen twice if needed. Which end of the keyboard would you point towards for the last sound?',
            'CCDED',
            'EEDCD',
          ],
        ],
      ),
      workshop(
        'Step or skip?',
        'Moving to a neighbouring white key is a step here. Going from C straight to E skips D. You can hear a wider change. Keep your index finger above D without pressing it.',
        'How can you return from E to C without sounding D?',
        ['Use 3 then 1', 'Slide through D', 'Press all three'],
        'Keep finger 2 relaxed. Drop the thumb as the middle finger lifts.',
        [
          ['guide', 'Move between fingers 1 and 3. Keep the middle key silent.', 'CECE', 'ECEC'],
          ['fingers', 'First walk in steps, then take one skip back to where you began.', 'EDCE', 'CDEC'],
          [
            'letters',
            'Find the wide move before you play. Prepare that finger one note early.',
            'CEDEDC',
            'ECDECD',
          ],
          ['memory', 'Watch for the skip in the middle. Hum the ending before you answer.', 'DCEED', 'DECCD'],
          ['echo', 'Is the first move a step or a skip? Sing it back, then play.', 'CEDC', 'EDCE'],
        ],
      ),
      workshop(
        'Play a question and answer',
        'A phrase is a group of sounds that belongs together, like words in a sentence. The opening of Frère Jacques climbs two steps and skips home. Try a few other shapes to hear what makes that tune recognisable.',
        'Which shape starts Frère Jacques?',
        ['Up, up, skip down', 'Down, down, skip up', 'Three equal pitches'],
        'C D E C climbs from thumb to middle finger and lands back on the thumb.',
        [
          [
            'guide',
            'Follow the short shapes. Feel how arriving back at C can sound like a full stop.',
            'CDDC',
            'CEEDC',
          ],
          [
            'letters',
            'Try the opening of Hot Cross Buns. E D C falls in steps. A dash means keep that sound for one more count without striking it again.',
            'EDC-',
            'EDC-EDC-',
          ],
          [
            'memory',
            'First listen for a changed ending. Then listen for the real opening of Frère Jacques.',
            'CDED',
            'CDEC',
          ],
          [
            'compose',
            'Start as shown. Choose C, D or E for each question mark, then come home to C. Listen to your answer.',
            'C??C',
            'D??CE??C',
          ],
          [
            'letters',
            'Play the two little tunes in opposite orders. Leave your fingers close to the keys when changing songs.',
            'EDC-CDEC',
            'CDECEDC-',
          ],
        ],
      ),
    ],
  },
  {
    title: 'Keep the beat moving',
    aim: 'Count four even beats, leave space for a long sound and keep playing across a bar line.',
    blocks: [
      workshop(
        'Feel a steady pulse',
        'A pulse is a steady beat, like a slow walk. Tempo means its speed. At 40 beats per minute (BPM), each beat lasts one and a half seconds. Tap the large pad once for each sound. Your first tap sets the start.',
        'What should happen when the tune changes pitch?',
        ['Keep the pulse steady', 'Speed up going higher', 'Wait before every change'],
        'A change of note can happen on the very next beat. The beat keeps its speed.',
        [
          [
            'tap',
            'Listen and sway. Count one, two, three, four aloud, then tap with the same spacing.',
            'CCCC',
            'DDDDDDDD',
          ],
          [
            'guide',
            'Find C again. Pulse on a single key, releasing just enough to sound again.',
            'CCCC',
            'EEEE',
          ],
          [
            'timed',
            'Keep counting while you change fingers. The first key starts the timing check.',
            'CCDD',
            'EEDDCCDD',
          ],
          [
            'memory',
            'Listen for pairs of sounds. Let your hand stay over the same three keys.',
            'DDEECC',
            'CCDDEE',
          ],
          [
            'timed',
            'Test the same pulse with a step on each beat. Think of steady footsteps.',
            'CDEDCDED',
            'EDCDEDCD',
          ],
        ],
      ),
      workshop(
        'Make room for long sounds',
        'A filled oval with a stem is a crotchet. Here it lasts one beat. An open oval with a stem is a minim and lasts two. Keep counting on the second beat. On screen, let the dash go by without tapping. We check starts, so listen to the releases yourself.',
        'How many times do you strike C for a two-beat C?',
        ['Once', 'Twice', 'Four times'],
        'Strike on the first count and keep the finger down through the next one.',
        [
          ['tap', 'Tap on one and three. Keep counting quietly on two and four.', 'C-C-', 'C-C-C-C-'],
          [
            'tap',
            'Count four, tapping on the letters only. Hear how the long note moves.',
            'CCD-CCD-',
            'C-DDC-DD',
          ],
          [
            'guide',
            'Play the last note for two counts. Keep your wrist soft while the key is down.',
            'CDE-',
            'EDC-EDC-',
          ],
          ['timed', 'Wait two counts after the first sound, then play two short notes.', 'C-DE', 'E-DCC-DE'],
          [
            'timed',
            'Alternate a long beginning and a long ending. Count through each dash.',
            'D-ECDEC-',
            'EDC-E-DC',
          ],
        ],
      ),
      workshop(
        'Read groups of four',
        'The two fours at the start of this music mean 4/4 time. Count four crotchet beats in each group, called a bar. A vertical line divides bars. The next one starts straight away on “one”.',
        'What extra time does the bar line add?',
        ['None', 'One beat', 'Four beats'],
        'Think “three, four, one, two” in a continuous line. There is no fifth beat.',
        [
          [
            'tap',
            'Say ONE a little more clearly at the beginning of each group of four.',
            'CCCCCCCC',
            'CCC-C-CC',
          ],
          [
            'letters',
            'Look at the second group before you reach it. Does it start higher or lower?',
            'CDEDEDCD',
            'EDCDCDED',
          ],
          [
            'timed',
            'Stay in motion as four becomes one. Focus on the two notes either side of the divider.',
            'CDECEDEC',
            'EDCDECDC',
          ],
          [
            'memory',
            'Listen to the question in the first bar and answer in the second.',
            'CDECEDC-',
            'EDCECDE-',
          ],
          [
            'timed',
            'Try a new group after a held sound. Say four while the key is still down.',
            'CDE-DCDE',
            'EDC-DEDC',
          ],
        ],
      ),
      workshop(
        'Strike the same key twice',
        'At the join in Frère Jacques, one C ends the first bar and another C begins the next. The key must come back up between them. Use a small release, without pulling your whole hand away.',
        'Why might the second C make no sound on a piano?',
        ['The key stayed down', 'The thumb was too close', 'The bar line muted it'],
        'The key needs to return before it can sound again. Try less pressure after the first attack.',
        [
          ['guide', 'Repeat in the middle. Feel the key return under the same finger.', 'DCCD', 'CEED'],
          [
            'timed',
            'Practise just the join. Count three, four, one, two. Aim for two clear middle sounds.',
            'ECCD',
            'DCCE',
          ],
          [
            'fingers',
            'Try that release on different fingers. Notice which one tends to press too hard.',
            'CDEDDCEC',
            'EDCEEDCD',
          ],
          [
            'tap',
            'Copy the spacing. Imagine lifting the thumb between the fourth and fifth taps.',
            'CCC-CCCC',
            'CCCCCCCC',
          ],
          [
            'timed',
            'First change the start. Then play both bars of the real tune. Count the two Cs on four and one.',
            'DCECCDEC',
            'CDECCDEC',
          ],
        ],
      ),
      workshop(
        'Switch between tunes',
        'Frère Jacques and Hot Cross Buns use the same three keys. Their starting fingers and note lengths differ. Keep counting while you decide which finger comes next.',
        'Which tune begins high and finishes its first bar with a long low note?',
        ['Hot Cross Buns', 'Frère Jacques', 'Neither'],
        'Hot Cross Buns begins E D C and keeps C for beats three and four.',
        [
          [
            'echo',
            'Name the tune from its first few notes. Echo the pitch, then check the long sound.',
            'EDC-',
            'CDEC',
          ],
          ['timed', 'Connect two different openings. Make room for the long note.', 'EDC-CDEC', 'CDECEDC-'],
          [
            'compose',
            'Make a four-beat answer to the first bar. Choose the missing sounds, one per question mark.',
            'CDEC??DC',
            'EDC-?D?C',
          ],
          [
            'memory',
            'Copy a new ending. Keep counting even when you think you recognise the tune.',
            'CDECE-DC',
            'EDC-CDE-',
          ],
          [
            'timed',
            'Hold the same speed as you switch between the changed version and the library opening.',
            'CDECCEDC',
            'CDECCDEC',
          ],
        ],
      ),
    ],
  },
  {
    title: 'Turn dots into music',
    aim: 'Read four notes on a treble staff, copy a tune by ear and play the opening of Mary Had a Little Lamb.',
    blocks: [
      workshop(
        'Map C, D and E',
        'The five lines are a staff. The curly treble clef at the left gives the notes their names. Read from left to right. The higher the oval, the further right you play. Middle C sits on a little extra line below the staff.',
        'Which note sits on the bottom full line of the treble staff?',
        ['E', 'C', 'D'],
        'C has its own short line below, D sits in the gap above C and E sits on the bottom full line.',
        [
          [
            'map',
            'Trace C on its short line. Look at the centre of the oval, not the top of its stem.',
            'CC',
            'CCC-',
          ],
          [
            'map',
            'D floats just below the bottom full line. Compare it with C on its little line.',
            'CDDC',
            'DCCD',
          ],
          [
            'map',
            'E sits on the bottom full line. Point to the lines through E and C before you play.',
            'EDCE',
            'CDEC',
          ],
          [
            'read',
            'The letters are gone. Name the first dot and follow whether the next one goes up or down.',
            'CDED',
            'EDCD',
          ],
          [
            'read',
            'Find the starting line or gap without playing first. Say each letter quietly as you play.',
            'DCEDEC',
            'DECDCE',
          ],
        ],
      ),
      workshop(
        'Add a fourth finger',
        'F is the next white key to the right of E, just left of a group of three black keys. Rest your ring finger (4) there. On the staff F fills the first space between two full lines. Leave your little finger free.',
        'What comes one white step above the bottom line E?',
        ['F in the first space', 'D below the staff', 'Another E'],
        'Moving from a line into the space above goes up by one letter here. Reach F with finger 4.',
        [
          [
            'guide',
            'Let finger 4 fall onto F. If your other fingers move a little, that is fine. Avoid stretching.',
            'EFED',
            'FEDE',
          ],
          [
            'fingers',
            'Walk up from your thumb to your ring finger. Reverse without twisting your wrist.',
            'CDEF',
            'FEDC',
          ],
          [
            'map',
            'Find the first space. Sing the top note and let your eye follow the return.',
            'DEFE',
            'EFEDC-',
          ],
          [
            'read',
            'Look for the highest oval. Prepare finger 4 just before it arrives.',
            'CDEFFEDC',
            'DEFEDCDE',
          ],
          [
            'read',
            'Start in the space on one of these. Count the repeated note twice.',
            'FEDEDCC-',
            'DCDEFED-',
          ],
        ],
      ),
      workshop(
        'Match ears and eyes',
        'You can hear a shape before you can name all the notes. Listen for a repeat, one step or a skip. On the staff a step changes between line and space. A skip goes from line to line or space to space.',
        'What does a jump from the short C line to the E line leave out?',
        ['D', 'F', 'Nothing'],
        'The space for D is between these two lines. Keep finger 2 hovering.',
        [
          ['echo', 'Sing before you play. Describe the first move as up, down or same.', 'CDE', 'EED'],
          ['echo', 'Find the repeated sound. Copy it with the same finger twice.', 'DEEF', 'FEED'],
          ['map', 'Compare a line-to-line skip with a space-to-space skip.', 'CECD', 'DFDE'],
          [
            'read',
            'Find the skip before playing. Use the finger that already rests over the destination.',
            'ECDEFEDC',
            'DFEDCECD',
          ],
          [
            'echo',
            'Hum the first half, then the second. The two halves share a turning point.',
            'CDEFEDC',
            'FEDCDEF',
          ],
        ],
      ),
      workshop(
        'Read a new line',
        'Sight-reading means playing music you have not rehearsed. Look for the first note, the highest note and any repeats. In these examples the upper staff is for your right hand. A grey lower staff in the player can wait.',
        'What is a useful first step with a new score?',
        ['Find its first note and scan for turns', 'Play as fast as possible', 'Always start on C'],
        'Look at the first oval, prepare that finger, then trace the direction of travel.',
        [
          [
            'read',
            'Point to the first note and hover over it. Read ahead by one while you press it.',
            'DCDE',
            'EFED',
          ],
          [
            'read',
            'Two ovals at the same height mean two separate presses. Look for the pair.',
            'CCDEEDCD',
            'FEDDCDEE',
          ],
          [
            'read',
            'A hollow oval with a stem lasts two beats here. Count its second beat without a new attack.',
            'DEC-DEF-',
            'FED-EDC-',
          ],
          [
            'read',
            'Scan for the return after the highest note. Follow it without listening first.',
            'CDEFEDCD',
            'DEFEDCCD',
          ],
          [
            'read',
            'Read both bars through. If you stumble, recover on the next note instead of starting from the beginning.',
            'EDCDEFED',
            'DCDEFFED',
          ],
        ],
      ),
      workshop(
        'Mary starts on E',
        'The opening of Mary Had a Little Lamb falls E D C, climbs back D E and stays on E. The final E lasts two beats. Compare that shape with the climb at the start of Frère Jacques.',
        'How should you play the second bar of Mary?',
        ['E, E, then a two-beat E', 'One E for four beats', 'E, E, then C'],
        'Use finger 3 three times. Count “one, two, three–four” and release after four.',
        [
          [
            'map',
            'Start on E. Compare the turn back to D with the long C of Hot Cross Buns.',
            'EDCD',
            'EDC-',
          ],
          [
            'tap',
            'Tap one, two, three and wait through four. Add four even taps in front of that pattern.',
            'EEE-EEE-',
            'CCCCEEE-',
          ],
          [
            'timed',
            'Listen for the three separate Es. Try a different repeated key before returning to Mary.',
            'EDCDDDD-',
            'EDCDEEE-',
          ],
          [
            'read',
            'Compare the rising and falling openings on the staff. Play them as a conversation.',
            'CDECEDCD',
            'EDCDCDEC',
          ],
          [
            'memory',
            'First copy a different ending. Then play Mary from memory. Hear the long last sound in your head.',
            'EDCDEDC-',
            'EDCDEEE-',
          ],
        ],
      ),
    ],
  },
  {
    title: 'Remember, change and repair',
    aim: 'Play from memory, make your own answer and learn how to repair a tricky move.',
    blocks: [
      workshop(
        'Start without a label',
        'Take your hands off the keys. Picture the pairs of black keys and sing the three sounds of C D E. Now put your right hand back. On this keyboard the letter labels will fade. Show notes brings help back.',
        'What makes a good landmark when restarting?',
        ['The pair of black keys near the middle', 'The far end of the piano', 'The last key you touched'],
        'Find middle C first and use the neighbouring white keys to prepare D, E and F.',
        [
          ['memory', 'Watch the example and replace your hand before answering.', 'CDC', 'EDC'],
          [
            'read',
            'Find your first finger from the staff. Keep your eyes on the music while your hand settles.',
            'CDEC',
            'EDCD',
          ],
          ['echo', 'Name the starting sound, then listen for where the phrase turns.', 'DEDC', 'FEDC'],
          [
            'fingers',
            'Look at the numbers and feel where each finger rests. Play without looking down if comfortable.',
            'CEDCDE',
            'FEDCDE',
          ],
          ['read', 'Scan the two bars. Find one repeated sound before beginning.', 'CDEDDEDC', 'EDCDEEF-'],
        ],
      ),
      workshop(
        'Remember in small groups',
        'Memory works better when you hear groups. In Frère Jacques, think “walk up, skip home”. Play a group, then imagine the next one before your hand moves.',
        'How could you describe the first four sounds of Frère Jacques?',
        ['Two steps up and a skip home', 'Four repeats', 'Two steps down and a hold'],
        'C to D to E is the walk. E to C is the skip. Two small ideas can remind you of a whole bar.',
        [
          [
            'memory',
            'Say the shape rather than the letters. Can you hear the ending before you play it?',
            'CDEC',
            'EDCE',
          ],
          ['echo', 'Listen for the part that happens twice. Play in two groups.', 'CDECDE', 'EDCEDC'],
          [
            'memory',
            'Keep the start and change the last two sounds. Name the changed pair to yourself.',
            'CDECCDED',
            'CDECCDEE',
          ],
          [
            'read',
            'Read once, then look away from the screen for the second bar if you remember it.',
            'EDCDEDCD',
            'DEFEDEFE',
          ],
          [
            'memory',
            'Hold the first bar in your head as you hear the second. Try singing both together before playing.',
            'EDCDEEE-',
            'CDECCDEC',
          ],
        ],
      ),
      workshop(
        'Fix one move',
        'When a note goes wrong, stop at the smallest difficult move. Play just the note before it and the target. Add one sound either side, then put it back into the phrase. We will practise a skip and a repeated note.',
        'What should you try first when the return to C is late?',
        ['Isolate E to C slowly', 'Restart the whole song faster', 'Press E and C together'],
        'Reduce the problem to two notes. Add the notes around them when it feels easy.',
        [
          [
            'guide',
            'Leave D silent during the skip. Check that your thumb is ready on C before E sounds.',
            'EC',
            'DECD',
          ],
          [
            'timed',
            'Join the thumb release to the skip. Listen for two distinct Cs equally far apart.',
            'ECC',
            'ECCD',
          ],
          [
            'letters',
            'Build the phrase outwards. Play one note before the skip and continue after the repeated C.',
            'DECCDE',
            'CDECCDED',
          ],
          [
            'read',
            'Try the same repair on D. Read a skip down from F, then let D rise before the next press.',
            'FDDE',
            'EFDDCDEC',
          ],
          [
            'timed',
            'Put the problem back into a full line. Keep your movement small across the join.',
            'DEFDDEFD',
            'CDECCDEC',
          ],
        ],
      ),
      workshop(
        'Write an answer',
        'You can make a tune by changing only its ending. A question mark is a space for a note you choose on screen or with MIDI. Listen to your version afterwards. Ending on C often makes the answer feel settled here.',
        'How can you make a related answer?',
        ['Keep the rhythm and change the ending', 'Always use identical notes', 'Lose the beat between bars'],
        'Keeping one feature makes a change easier to hear. Try changing the last two pitches.',
        [
          ['compose', 'Choose a middle sound. Try a step in one and a skip in the other.', 'C?DC', 'E?DC'],
          ['compose', 'Leave the opening intact. Choose a high ending and then a low one.', 'CDE?', 'EDC?'],
          [
            'compose',
            'Play the question, then choose an answer. Use one note twice somewhere in the answer.',
            'CDEC???C',
            'EDCD???C',
          ],
          [
            'compose',
            'Keep two counts for the final C. Can you lead into it from D, then from E?',
            'CDE-??C-',
            'EDC-??C-',
          ],
          [
            'compose',
            'Choose a start to the second bar. Listen to your take. Decide whether the ending sounds settled to you.',
            'CDEC??DC',
            'EDCD??EC',
          ],
        ],
      ),
      workshop(
        'Prepare the rehearsal',
        'Rehearsing means practising how you will start, continue and finish. Before the first note hear four silent beats. Play all the way to the last one. Let your hand relax after the final release.',
        'Which two things should you prepare before starting?',
        ['First finger and steady beat', 'Fastest speed and loudest sound', 'Last finger only'],
        'Set your thumb on C for Frère Jacques. Count four at the pace you intend to keep.',
        [
          [
            'tap',
            'Tap the rhythm while you sing the opening of Mary, then Frère Jacques.',
            'CCCCDDD-',
            'CCCCCCCC',
          ],
          [
            'read',
            'Read the two starts in different orders. Find the first note before moving.',
            'EDCDCDEC',
            'CDECEDCD',
          ],
          [
            'memory',
            'Prepare the same shape from a different starting key. Remember the skip back.',
            'DEFDDEFD',
            'CDECCDEC',
          ],
          [
            'timed',
            'Check the rhythm of a different ending. Listen to your own spacing after you finish.',
            'CDECEDC-',
            'CDECDEDC',
          ],
          [
            'read',
            'Read from left to right without letter prompts. End each phrase cleanly with a relaxed hand.',
            'EDCDEEE-',
            'CDECCDEC',
          ],
        ],
      ),
    ],
  },
  {
    title: 'Give a small performance',
    aim: 'Enter after four beats, keep time through a slip and play two bars of Frère Jacques unaided.',
    blocks: [
      workshop(
        'Choose your starting finger',
        'Today you will play to a moving beat. First check your starting position away from the clock. Find the two black keys, set your thumb on middle C and let your index, middle and ring fingers settle on D, E and F.',
        'Which finger starts Mary and which starts Frère Jacques?',
        ['3 then 1', '1 then 3', '4 for both'],
        'Mary starts on E under finger 3. Frère Jacques starts on C under the thumb.',
        [
          [
            'read',
            'Take your hand away between examples. Place the first finger before sounding any key.',
            'EDCD',
            'CDEC',
          ],
          [
            'echo',
            'Sing the shape, then make a gentle first sound. Do you hear steps or a skip?',
            'ECDE',
            'DCED',
          ],
          [
            'fingers',
            'Try two starting positions inside the same four keys. Keep the unused fingers quiet.',
            'DEFD',
            'FEDC',
          ],
          [
            'memory',
            'Copy the changes of direction. Make the last sound as deliberate as the first.',
            'EDECDC',
            'CDCEDE',
          ],
          [
            'read',
            'Look for the long sound. Count all the beats of both bars before letting your hand rest.',
            'CDE-FED-',
            'EDCDEEE-',
          ],
        ],
      ),
      workshop(
        'Come in after four',
        'The four beats before a performance are a count-in. They set the speed. Follow four low sounds or watch the silent count with the microphone on. Play with the very next beat, when the display says Play. A new count-in starts each time you press Count me in.',
        'When does your first note begin?',
        ['On the next beat after four', 'Together with four', 'When you hear two'],
        'Think “one, two, three, four, PLAY”. Keep the space from four to your first note the same as the other spaces.',
        [
          [
            'entry',
            'Rest your finger on the first key before you start the count. Enter on the next beat.',
            'CCCC',
            'EEEE',
          ],
          [
            'entry',
            'Say the numbers aloud. Let the count continue in your head during the tune.',
            'CDEC',
            'EDCD',
          ],
          [
            'entry',
            'After the count, tap on one and three, then fill the spaces in the second bar.',
            'C-C-CDEC',
            'E-E-EDCD',
          ],
          [
            'entry',
            'Keep the first bar steady so you arrive on the next one in time.',
            'CDEDCDEC',
            'EDCDEDC-',
          ],
          [
            'entry',
            'Enter as though you were playing for a listener. Keep counting right through the join.',
            'EDCDEEE-',
            'CDECCDEC',
          ],
        ],
      ),
      workshop(
        'Stay in time',
        'Good timing means starting each sound near its beat. If the app says early, give the previous note more space. If it says late, prepare the next finger sooner. Our practice checks spacing. The final performance keeps going even if you miss.',
        'You rush from E back to C. What can you change?',
        ['Let E take its whole beat', 'Press C harder', 'Add an extra beat'],
        'Keep counting. Aim to land C exactly one beat after E without cutting E short.',
        [
          ['tap', 'Leave space for the long notes. Tap only the starts.', 'C-CCCCC-', 'CCC-C-CC'],
          [
            'timed',
            'Check the return from a high key to a low one. Keep the D silent as you skip over it.',
            'CECECECC',
            'ECCECDEC',
          ],
          [
            'timed',
            'Let repeated notes sound separately. Make the first note of each pair last its full beat.',
            'DDEECCDD',
            'EECCDDEE',
          ],
          [
            'entry',
            'Change direction after the count. Carry one pulse through both halves.',
            'DEFEDCDE',
            'EDCDEFED',
          ],
          [
            'timed',
            'Compare one long ending with four moving notes. Check the spacing of the last two strikes.',
            'CDECEDC-',
            'CDECEDCD',
          ],
        ],
      ),
      workshop(
        'Recover and carry on',
        'If you get lost during the final moving score, listen for the next “one” and join there. Start from different places now so your fingers know how to return. In these exercises the player waits while you find the right key.',
        'If you miss the last note of bar one during the moving score, what next?',
        ['Enter bar two on C in time', 'Restart without a count', 'Rush the missed note in'],
        'Let the missed sound go. Look for the start of the new bar and rejoin on the next beat.',
        [
          [
            'letters',
            'Begin in the middle of a phrase. Imagine the first two sounds before entering on the last two.',
            'ECCD',
            'CDCE',
          ],
          [
            'read',
            'Read the first half as a lead-in to the second. Place the second starting key comfortably.',
            'EDEDCDEC',
            'DCDEEDCD',
          ],
          [
            'memory',
            'Try picking the tune up after a different beginning. Listen for the familiar second half.',
            'EDC-CDEC',
            'DDEDCDEC',
          ],
          [
            'compose',
            'Invent a first bar that lands back on the original song. Let the next C arrive without a pause.',
            '????CDEC',
            'D??CCDEC',
          ],
          [
            'entry',
            'Try a fresh start. Count through the whole phrase and return to C on beat one of bar two.',
            'EDCDCDEC',
            'CDECCDEC',
          ],
        ],
      ),
      workshop(
        'Play a two-song set',
        'A set is a group of pieces played for a listener. Use Mary and Frère Jacques. The final two count-ins use the performance timing window. Start each note within 0.15 seconds of its beat. Choose one thing to improve before opening the moving score below.',
        'What will the final check measure?',
        ['Right notes and when they start', 'Posture and hand tension', 'Only the last sound'],
        'The player checks pitch and timing. You listen to the tone and releases and check that you are comfortable.',
        [
          [
            'read',
            'Warm up with a new line. See how far you can look ahead without guessing.',
            'EDDEFED-',
            'CDEFDEC-',
          ],
          ['memory', 'Sing each first bar, then play the whole phrase from memory.', 'EDCDEEE-', 'CDECCDEC'],
          [
            'timed',
            'Keep the same beat when you swap pieces. Listen back and find the biggest gap. Was it intended?',
            'CDECEDCD',
            'EDCDCDEC',
          ],
          [
            'entry',
            'Give Mary a clear start. In the second example try a different last bar, counting to the end.',
            'EDCDEEE-',
            'EDCDEDC-',
          ],
          [
            'entry',
            'Try a short introduction, then the real performance phrase. Take a breath between takes. Aim for two clear Cs at the join.',
            'C-C-CDEC',
            'CDECCDEC',
          ],
        ],
      ),
    ],
  },
];

export const pitches = { C: 60, D: 62, E: 64, F: 65 };
export const fingers = ['thumb', 'index finger', 'middle finger', 'ring finger'];
export const finger = (letter) => Object.keys(pitches).indexOf(letter) + 1;
export const beatMs = 1500;
export const targetMs = 4 * 60 * 1000;

export function moveHint(from, to) {
  const key = Object.keys(pitches).find((k) => pitches[k] === to);
  if (!key) return 'Let the key rise and try the note again.';
  const steps = [48, 50, 52, 53, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72];
  const distance = steps.indexOf(to) - steps.indexOf(from);
  const move =
    !steps.includes(from) || !distance
      ? 'Find'
      : 'Move ' +
        Math.abs(distance) +
        ' white ' +
        (Math.abs(distance) === 1 ? 'key' : 'keys') +
        (distance > 0 ? ' right to' : ' left to');
  return move + ' ' + key + ' with your ' + fingers[finger(key) - 1] + '.';
}

export function events(notes) {
  return [...notes].flatMap((letter, beat) =>
    letter === '-' ? [] : [{ letter, beat, length: notes[beat + 1] === '-' ? 2 : 1 }],
  );
}

export function timingError(expected, played, entry, tolerance = 350) {
  const origin = entry ?? played[0];
  const offsets = played.map((t, i) => t - origin - expected[i].beat * beatMs);
  const worst = offsets.reduce((a, b, i) => (Math.abs(b) > Math.abs(offsets[a]) ? i : a), 0);
  return Math.abs(offsets[worst]) > tolerance ? { index: worst, early: offsets[worst] < 0 } : null;
}

// Faster learners can spend the rest of a block applying its notes to new material.
// Combine two short ideas from this block, change how they are presented and
// favour the note that has needed the most help.
export function extraRound(block, index, trouble = {}) {
  const ideas = block.rounds.map((r) => r.notes.replaceAll('?', 'D'));
  const focus = Object.keys(trouble)
    .filter((k) => ideas.some((n) => n.includes(k)))
    .sort((a, b) => trouble[b] - trouble[a])[0];
  const pool = focus ? ideas.filter((n) => n.includes(focus)) : ideas;
  // Keep phrases short enough to sing back. End on a complete note.
  const fragment = pool[index % pool.length];
  const cut = focus && !fragment.slice(0, 4).includes(focus) ? 4 : 0;
  const start = fragment.slice(cut, cut + 4);
  const end = ideas[(index * 3 + Math.floor(index / ideas.length) + 3) % ideas.length].slice(0, 4);
  const notes = start + end;
  const has = (...modes) => block.rounds.some((r) => modes.includes(r.mode));
  const modes = [
    ['echo', 'Hum this new pattern before you play it. Listen for the first change in direction.'],
    ['memory', 'Watch once. Picture where your hand will move before you begin.'],
    ['letters', 'Look ahead to the last note. Say the letters aloud as you play.'],
  ];
  if (has('map', 'read'))
    modes.unshift(['read', 'Try a fresh line from the staff. Find its highest sound before you start.']);
  if (has('tap', 'timed', 'entry'))
    modes.unshift(['timed', 'Count evenly through this new combination. Listen back for any rushed notes.']);
  if (has('fingers'))
    modes.push(['fingers', 'Use the finger numbers to try a new order. Keep the other fingers relaxed.']);
  const [mode, cue] = modes[index % modes.length];
  return { mode, notes, cue: (focus ? 'Look out for ' + focus + '. ' : '') + cue };
}

// Ask for a prediction before the learner has heard an example. The letters
// stay visible so this tests understanding rather than short-term memory.
export function prediction(notes) {
  const sounds = events(notes);
  const a = sounds[0].letter,
    b = sounds[1].letter;
  const direction = pitches[b] - pitches[a];
  const answer = direction > 0 ? 'Up' : direction < 0 ? 'Down' : 'Same';
  const why =
    direction === 0
      ? 'Release ' + a + ' before playing it again.'
      : b + ' sits to the ' + (direction > 0 ? 'right' : 'left') + ' of ' + a + '.';
  return { answer, why };
}
