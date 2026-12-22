# Fast coaching for Piano Practice

## Decision for the pilot

Keep one web app and a small server API. Keep GitHub Pages as the open test site. Use the existing private Pages build as a candidate for the customer experience. Decide where the API runs after a latency and cost comparison. No separate repository, model hosting, GPU, vector database or queue is needed to run the syllabus.

The fastest feedback has no network request. The device already has the score, the pitch detector, a timing engine and this learner’s mistakes. It can identify a missed third, slow a passage, or direct a learner to a prepared lesson without waiting for a model. An LLM is useful for choosing a new explanation or tailoring a sequence after repeated difficulty.

| Learner action | Work on the device | Optional server work |
| --- | --- | --- |
| Strike a key | Identify the pitch, compare with the score and update the player | None |
| Finish a theory drill | Select a verified passage and show the prompt | None |
| Import an authorised score | Parse once, save it and enable local lessons | After consent, send bounded bar summaries and request coaching |
| Ask for a different explanation | Show the relevant note or interval and play an example | Future short response streamed through the authenticated API |
| Request a longer course | Start from the local plan and practise the opening | Future background generation of the next few sections |

## Working implementation

The private pilot uses the existing same-origin POST /api/coach route. The client saves the local score before requesting the optional plan and can open Teach me independently of the response. The request contains five integers per bar for up to 256 bars. The model receives no score file, microphone audio, title or student identity. Numeric summaries can still be identifying. Keep consent per import and avoid request-body logging.

A validated plan arriving before first use may guide the arrangement and section sizes. If a learner has already opened the score, IndexedDB preserves the local arrangement and section boundaries. Late tips are available the next time the course opens. Deletion wins over a late response. A network failure leaves the local course available. Closing the page may interrupt an outstanding request. No automatic resubmission occurs.

The current server waits for a complete structured reply. Its timeout is 45 seconds and the client timeout is 50 seconds. These are failure limits. The pilot has no provider benchmark yet. Two local User Timing measurements expose the time to list the saved import and the time to settle the coach call. Inspect them in developer tools after an opted-in import.

```js
performance.getEntriesByType('measure')
  .filter(e => e.name.startsWith('piano.'))
  .map(e => [e.name, Math.round(e.duration)])
```

The names are piano.import.local-ready, piano.coach.ready and piano.coach.fallback. Each duration starts at its own operation. Measurements stay on the device and carry no song names or musical data.

## Next experiment before paying for hosting

1. Benchmark the existing Pages Function against one small regional API located close to the selected model service. Use the same model, payload, schema, output budget and client location. Log the server’s elapsed time to provider headers and first useful content separately. A nearby edge endpoint can still have a long trip to the model.
2. Use synthetic short, medium and long summaries. Start with a small capped sample. Test first requests and repeated requests on Wi-Fi and mobile data, including iPhone Safari. Compare median and 95th percentile times once there are enough samples, plus fallback rate, quality and cost per completed lesson. Include a slow response, failure, duplicate request, cancellation and deletion. Do not enable real traffic until a budget and provider have been selected.
3. For interactive hints, send one short, bounded request about the current passage. Stream complete sentences or independently validated events through a fetch response with buffering disabled. Render as text. Keep the model away from playback commands and score mutation. Stop an obsolete request on navigation. For a structured course, validate each complete section before showing it. Partial JSON cannot be treated as a lesson.
4. Suggested product targets for the trial are a playable short import within 2 seconds at the 95th percentile on the reference phone, and a first useful personalised hint within 2 seconds at the 95th percentile. These targets are unmeasured. Test the smallest model that passes teacher-reviewed examples. Keep the cheaper deployment if both meet the targets.
5. Add a queue only for work that must survive closing the browser. Use authenticated job IDs, idempotency, expiry and a private progress endpoint. Reuse successful results per account and score revision. Keep the active course stable until the learner explicitly accepts a changed arrangement.

## Public release boundary

The checkout rehearsal and shared invitation only support private testing. Before charging, add signed-in accounts, server-verified subscriptions, signed billing webhooks, per-account limits, provider budget caps, cancellation and deletion. Check permissions before each model call, including cache hits. Keep API keys server-side. Use aggregate timings and error categories, exclude content and credentials, and publish a clear retention policy. Review the rights register before distributing the library commercially.
