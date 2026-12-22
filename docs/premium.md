# Personal song studio pilot

On GitHub Pages, Library → Add a piece opens the file picker. In the [Cloudflare pilot](cloudflare.md) it opens a simulated upgrade. Test access lasts for this tab and can be reset in My music. A learner can use MIDI and MusicXML files, create practice variations and learn short sections without sending the music to a service. Existing saved scores remain readable. Audio recordings, streaming links, automatic PDF transcription and automatic rights detection are outside this importer.

## Optional coach

The static preview needs no API key. A separately configured Cloudflare Pages Function at /api/coach can offer AI-assisted planning for an invited pilot. Deploy from a reviewed build at the site root with the functions directory supplied to Pages. Use its secret manager for a strong PREMIUM_INVITE and OPENAI_API_KEY. COACH_MODEL is optional. No secrets belong in client bundles, Git or analytics. The default model is gpt-4.1-mini. Confirm current support and cost before enabling it.

The invite check contacts only the function. After approval a per-import checkbox appears under My music. It starts off and resets on use. With consent, the client submits five numbers for each of up to 256 measures. The schema includes attack count, maximum chord size, maximum melodic leap, bass attack count and measure duration in sixteenths. The provider receives this numeric series without file contents, titles, note identities, recorded sound or practice history. Treat summaries as potentially identifying. Confirm terms, retention policies, privacy notices and lawful permissions before any real pilot.

The local score opens while coaching runs in the background. The coach suggests a two-to-four-bar section length, practice cues, melody spacing and accompaniment patterns. If practice starts first, late results add cues while retaining existing boundaries and notes. See [response times and deployment options](coach-architecture.md). The browser applies the choices to actual notes, generates MusicXML and creates the lesson sequence. A failed request falls back to local rules. The optional API has only been tested with simulated provider responses.

## Commercial work remaining

Only the private build enables simulated checkout. The current client gate is suitable for a demonstration only. Static client code is user-controlled. A shared invite is deliberately limited to a private pilot. No subscriptions, billing or production account service are connected. Before enabling any live endpoint set request throttling, revocation, quotas, usage alerts and a spending ceiling. For public release verify signed-in subscription entitlements server-side on each chargeable operation, implement cancellation and restore access, and decide how to support existing offline scores. Review distribution and cloud processing rights separately.
