# Piano Practice UX review

## Main finding

A first-time player had to choose between two overlapping programmes before seeing the first lesson. The 48-lesson sequence came first. Its exercises also supply explanations and song passages to the longer programme. Piano year now owns the progression from first keys to intermediate repertoire. A song can still have its own guided practice.

## Walkthrough

| Player goal | Friction observed | Change |
| --- | --- | --- |
| Start from scratch | Home led to a menu and a featured song. Courses presented two starting points. | Home names the next week, session and time estimate. The primary button opens that session. The earlier course bookmark opens Piano year. |
| Return to a lesson | Courses and Theory both highlighted Home. | Each has an active navigation tab. The week map and session selector remain available. Browser Back restores the last screen and a score returns to its originating session. |
| Apply a concept | Following a Theory recommendation opened a second course with its own sequence and totals. | Open the individual exercise, try the guided passage, transfer the skill to a different song, then try it without hints. Return to the originating topic or week. Previously saved checks still count. |
| Find and preview a song | The featured piece occupied 270 pixels on a phone before search or filters. | It occupies 170 pixels on a typical phone and disappears when searching or filtering. Free play opens the library. Back from a piece restores the search and filters. |
| Learn a specific song | Practice used to open a daily workout. | Practice opens guided song lessons. Tapping a title in its song picker opens the lesson plan. Daily workout keeps the warm-ups and bar goals. |
| Play on a piano | A standalone keyboard competed with song and course choices. | Free play opens the full score. Screen keys are reserved for lessons and theory exercises. Without mic or MIDI, timed Free play runs advance the marker without recording a score. |
| Play on a phone | Global controls take space away from the score. The input selector was difficult to read in WebKit. | The main tabs sit at the bottom in portrait, outside the player and full-screen workshop. The workshop has a contrasting input selector. The keys have raised edges and an active press state. |
| Understand feedback | A correct note could disappear into the advancing score. | Verified notes receive a brief visual accent. Wrong and unchecked notes keep their existing feedback. Lesson keys also give visual feedback. The system reduced-motion preference suppresses particles. |
| Check improvement | Two course totals appeared above playing data. | Progress starts with practice metrics followed by Piano year completion, performance details and available theory results. |

## Verification and remaining questions

The review used Chromium and WebKit with simulated phone dimensions, including portrait and landscape, plus desktop Chromium. Browser tests cover screen keys, simulated MIDI and microphone input, score previews, wrong answers, session resume, saved exercises, navigation and offline startup. These are engineering checks. A first-time player has yet to evaluate how easily they understand these changes.

For the next usability session, ask a new player to start their first lesson, save and return to it, preview an easier arrangement and find a bar they missed. Observe which labels they look for and where they hesitate. Check the physical iPhone speaker, microphone, browser chrome and touch comfort at a piano. The pre-rendered 3D artwork adds no live rendering requirement.
