# Piano Practice UX review

## Navigation principles

The main bar answers “Where do I want to go?” Each destination owns a distinct part of the app. On phones the bar sits at the bottom in portrait. Inside a score or full-screen lesson the player has its own controls.

| Destination | Question it answers | What belongs here |
| --- | --- | --- |
| Home | What should I do next? | A named session, a specific piece to start or resume and a workout based on recent playing |
| Learn | How do I build skills? | Piano year, Theory and their exercises |
| Songs | What do I want to play? | All songs, In progress, Favourites, My music and the tools for finding a score |
| Progress | How am I doing? | Completion, accuracy, timing, practice history and review of difficult bars |

A new destination needs a distinct purpose that a player can return to from anywhere. A view that narrows the current collection stays inside its destination. An action that needs a song or arrangement belongs on that song. A Home shortcut must identify the actual activity and take the player straight into it. Sound and microphone checks are utilities in the header.

Switching destinations remembers the most recent view for the current visit. Selecting the active destination scrolls to the top. Back from a song restores the collection, search and filters. A related exercise shows its parent within Learn.

## Walkthrough

| Player goal | Friction observed | Change |
| --- | --- | --- |
| Start from scratch | Home led to a menu and a featured song. Courses presented two starting points. | Home names the next week, session and time estimate. The primary button opens that session. The earlier course bookmark opens Piano year. |
| Return to a lesson | Courses and Theory both highlighted Home. | Learn stays selected throughout Piano year, Theory and their exercises. The local switch identifies the section. Browser Back restores the last screen and a score returns to its originating session. |
| Apply a concept | Following a Theory recommendation opened a second course with its own sequence and totals. | Open the individual exercise, try the guided passage, transfer the skill to a different song, then try it without hints. Return to the originating topic or week. Previously saved checks still count. |
| Find and preview a song | The featured piece occupied 270 pixels on a phone before search or filters. | Songs starts with the collection, search and filters. Each arrangement offers Preview, Free play and Practice. |
| Learn a specific song | Two versions of the library made the same song title open different things. | A title always opens the score. Practice opens the lesson plan, including the five hand-written plans on their original arrangements. Existing generated plans retain their checks. Home contains the daily workout. |
| Play on a piano | A standalone keyboard competed with song and course choices. | Free play opens the full score. Screen keys are reserved for lessons and theory exercises. Without mic or MIDI, timed Free play runs advance the marker without recording a score. |
| Play on a phone | Global controls take space away from the score. The input selector was difficult to read in WebKit. | The main tabs sit at the bottom in portrait, outside the player and full-screen workshop. The workshop has a contrasting input selector. The keys have raised edges and an active press state. |
| Understand feedback | A correct note could disappear into the advancing score. | Verified notes receive a brief visual accent. Wrong and unchecked notes keep their existing feedback. Lesson keys also give visual feedback. The system reduced-motion preference suppresses particles. |
| Check improvement | Two course totals appeared above playing data. | Progress starts with practice metrics followed by Piano year completion, performance details and available theory results. |

## Verification and remaining questions

The review used Chromium and WebKit with simulated phone dimensions, including portrait and landscape, plus desktop Chromium. Browser tests cover screen keys, simulated MIDI and microphone input, score previews, wrong answers, session resume, saved exercises, navigation and offline startup. These are engineering checks. A first-time player has yet to evaluate how easily they understand these changes.

For the next usability session, ask a new player to start their first lesson, save and return to it, preview an easier arrangement and find a bar they missed. Observe which labels they look for and where they hesitate. Check the physical iPhone speaker, microphone, browser chrome and touch comfort at a piano. The pre-rendered 3D artwork adds no live rendering requirement.
