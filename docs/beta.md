# Piano Practice beta

## Deployment decision

Start with one HTTPS progressive web app. The current score renderer, synthesized or sampled playback, lessons, storage, touch keyboard, microphone analysis and MIDI support all run locally. Use the [private Cloudflare Pages pilot](cloudflare.md) on the included subdomain. Check its current commercial terms, bandwidth, file limits and request logs before inviting anyone. Target a £0 monthly infrastructure bill for the pilot, with no accounts, advertising SDKs, API keys, paid recognition services or paid campaigns. A custom domain, licensing and professional review are separate decisions. Keep the same origin between releases to preserve browser data.

A web app is the quickest route to a shared lesson link and immediate corrections. Installation and offline caching already work for previously opened pieces, subject to browser storage eviction. Invite iPhone and iPad players to use the microphone or touch keys. Web MIDI support on those devices is a material limitation. Bluetooth audio can introduce delay. Test built-in speakers and wired headphones too. Local data does not sync across devices and may be separate between an installed app and a browser tab.

Revisit native after observing real users. If iPad MIDI, audio latency, interruptions or background handling prevent repeated practice, prototype a native Core MIDI and audio bridge around the existing UI. Compare that with mobile web on the same instruments before committing to app store fees, review, signing, payment rules and maintaining two platforms. A simple wrapper alone cannot solve missing hardware access.

## Build, review and rollback

1. Use Node 24 and run npm ci, npm test and npm run test:browser. The browser tests require Chromium. Real recordings live outside source control.
2. Run npm run rights after changing catalogue or assets. Review docs/rights.csv. Historical composition rights, modern editions, transcriptions, recordings, arrangements, teaching display, interactive playback, downloadable offline copies, advertising and territories need separate consideration. Check the generated art, app name, included fonts and dependencies too. Pending means unreviewed. It does not imply an infringement.
3. Record each clearance in docs/clearances.json keyed by the relative file path. Include sha256 from the inventory, reviewer, date, territories and evidence pointing to a retained grant or review record. Keep sensitive contracts outside the repo. Regenerate the register. Remove or replace anything unresolved before public release, including dependent catalogue references and course links. Do not add commercial pop or modern Christmas hits on the assumption that a free educational app qualifies. Ask rights holders specifically about notation, arrangements, playback, offline caching, promotional use and applicable territories.
4. npm run build creates dist/preview for private inspection. npm run build:public checks for outstanding reviews and produces dist/public only after the register passes. These commands package static files only. They refuse existing output folders to prevent stale files. Use a fresh checkout for release builds. The release check tests documentation, not legal validity.
5. Deploy only the reviewed public output to a dedicated HTTPS origin. Preserve the _headers rules or configure their equivalent on the host. Test microphone permission, MIDI, imports, offline reload, slow connections, storage eviction, subpaths, the privacy notice and keyboard accessibility. Verify that no recordings or imported scores leave the device. Set an absolute social image URL once a domain is selected. Confirm host log retention, contact and removal channels, market-specific privacy requirements and safeguarding before broad access or a children's pilot.
6. Retain the previous approved artifact. Roll back by restoring it on the same origin, then verify the service worker on a returning device. A previously cached song may persist offline. Test a cache purge and expiry policy before distributing revocable material.

## Recognition study

Recruit consenting adults using an acoustic piano, a digital piano through speakers, and MIDI. Include desktop Chromium, Android Chrome, iPhone Safari and an installed iPad session. Repeat the same short sequence on each setup in a quiet room and with ordinary household noise. Include single notes, a wrong adjacent key, silence, a repeated note, a chord inversion, a low bass and sustain pedal. Record expected and observed verdicts separately. Count correct notes rejected, incorrect notes accepted, missed attacks, unchecked notes and delay from strike to feedback. Use a timestamped MIDI reference or manual observation. Never count an unchecked pitch as a confirmed correct note. Do not request room recordings by default.

Before release, confirm the player can finish the first lesson without help on each supported device. Review the most common misdetections with a teacher, test reduced motion, screen reader navigation and large text, and have a musician review all guided sections, fingering, pacing and new arrangements. Open issues include accuracy across instruments, accuracy of converted scores, storage persistence and licensing.

## First campaign

Audience — adults restarting piano who have an instrument but struggle to practise between lessons.

Promise — “Play the first four notes of Ode to Joy. Miss one and the score waits. Come back tomorrow and practise the bar that gave you trouble.”

Landing page — welcome.html opens the first course. Demonstrate the same short phrase on a real piano and on the practice keyboard. Use cleared audio and footage only.

15-second video storyboard

- 0–4 seconds. Show the opening four notes and the learner playing the third note incorrectly. Caption “Where did I go wrong?”
- 4–9 seconds. Show the correction and the marker moving after the right key. Caption “Try that note again.”
- 9–13 seconds. Return to the difficult bar from Progress. Caption “Tomorrow, start here.”
- 13–15 seconds. Show the first course. Caption “Your first four notes. No sign-up.”

Teacher invitation draft

> I’m testing a piano practice tool for adults returning to lessons. It waits for each note, lets you isolate a difficult bar and keeps practice details on the device. Would you try the first Ode to Joy lesson and tell me where it gets confusing? A two-minute test and the type of piano you used would help.

Start with five observed sessions and one teacher review. Then try a small invitation-only cohort using the same course. Get permission before posting in communities or collecting feedback. No paid distribution until learners return voluntarily.

## What to measure

For each consenting tester note whether they reached the first note, completed the first lesson without assistance, returned on another day within a week and could replay a difficult bar. Track counts with denominators and reasons for drop-off. Record device class and input by choice. Ask “What felt wrong when you played?” and “What would make you practise again tomorrow?”

Progress exports selected session summaries locally. For product feedback ask only for the optional beta summary after the learner reviews it. It counts sessions, minutes, passes and breakdowns by mode, input and hand. This is a self-selected sample. It cannot measure unique visitors, people who never played, or population retention. Study these by consent in the pilot. Do not treat multiple exports from one tester as separate users. Avoid sending full progress files, imported titles or pitch histories.

Keep the local Premium trial available for private testing. Personal imports are reserved for Premium. Later test willingness to pay for optional sync, teacher assignments or additional curated courses. Keep a useful starter path, local practice and accessibility available. Model contribution per subscriber as receipts after tax, refunds and store fees less royalties, sync and support costs. Divide fixed costs by positive contribution to estimate break-even. Check publisher minimum guarantees before promising licensed tracks.
