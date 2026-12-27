// Keeps the app working with no connection, once it has been opened with one.
// With a connection it always takes the newest files, so a new version shows up on the next load.

const VERSION = 'v1';
const CACHE = `piano-practice-${VERSION}`;
const WAIT_MS = 4000;          // how long to wait for the network before falling back to the kept copy

// Every file the app is made of. A test checks this list against the folders.
// The pieces of the library are not listed: each is kept the first time it is opened.
const FILES = [
  './',
  'index.html',
  'welcome.html',
  'vendor/LICENSE-inter.txt',
  'vendor/LICENSE-opensheetmusicdisplay.txt',
  'manifest.webmanifest',
  'css/app.css',
  'icons/icon-180.png',
  'icons/icon-512.png',
  'js/app.js',
  'js/practice/year-lessons.js',
  'js/practice/year-excerpts.js',
  'js/practice/workshops.js',
  'js/ui/workshop-music.js',
  'js/ui/year-studio.js',
  'js/audio/playback.js',
  'js/audio/media.js',
  'js/listen/check.js',
  'js/listen/harmonics.js',
  'js/listen/pianos.js',
  'js/listen/fft.js',
  'js/listen/mic-worklet.js',
  'js/listen/mic.js',
  'js/listen/spectrum.js',
  'js/listen/stream.js',
  'js/listen/combined.js',
  'js/listen/wav.js',
  'js/practice/session.js',
  'js/practice/first-week.js',
  'js/ui/first-week.js',
  'js/ui/first-input.js',
  'js/score/model.js',
  'js/score/view.js',
  'js/score/midi.js',
  'js/score/theory.js',
  'js/score/arrange.js',
  'js/ui/song-study.js',
  'js/ui/premium.js',
  'js/store/db.js',
  'js/ui/diagnostics.js',
  'js/ui/dom.js',
  'js/ui/icons.js',
  'js/ui/sound.js',
  'js/ui/notes.js',
  'js/ui/coach.js',
  'js/listen/tuning.js',
  'js/listen/profile.js',
  'js/listen/precision.js',
  'js/ui/piano-setup.js',
  'js/ui/precision-setup.js',
  'js/ui/hints.js',
  'js/ui/dashboard.js',
  'js/ui/courses.js',
  'js/ui/theory.js',
  'js/ui/syllabus.js',
  'js/ui/syllabus-data.js',
  'js/ui/year-view.js',
  'js/ui/year-rhythm.js',
  'js/ui/piano-year-data.js',
  'js/practice/piano-year.js',
  'js/practice/analytics.js',
  'js/ui/insights.js',
  'js/ui/results.js',
  'pieces/library/melodies.json',
  'pieces/library/repertoire.json',
  'pieces/library/facts.json',
  'pieces/library/pop.json',
  'pieces/library/modern.json',
  'js/practice/performance.js',
  'js/store/history.js',
  'art/0.webp',
  'art/1.webp',
  'art/2.webp',
  'art/3.webp',
  'art/4.webp',
  'art/5.webp',
  'art/6.webp',
  'art/7.webp',
  'art/hero.webp',
  'art/stage.webp',
  'art/keys.webp',
  'art/tune.webp',
  'art/tempo.webp',
  'art/favourite.webp',
  'art/inter.woff2',
  'samples/A2.mp3',
  'samples/A3.mp3',
  'samples/A4.mp3',
  'samples/A5.mp3',
  'samples/A6.mp3',
  'samples/C2.mp3',
  'samples/C3.mp3',
  'samples/C4.mp3',
  'samples/C5.mp3',
  'samples/C6.mp3',
  'samples/Ds3.mp3',
  'samples/Ds4.mp3',
  'samples/Ds5.mp3',
  'samples/Fs3.mp3',
  'samples/Fs4.mp3',
  'samples/Fs5.mp3',
  'js/ui/library.js',
  'js/ui/note-names.js',
  'js/ui/player.js',
  'pieces/library/christmas.json',
  'pieces/library/classics.json',
  'pieces/starter.musicxml',
  'vendor/opensheetmusicdisplay.min.js',
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(FILES)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((names) => Promise.all(names.filter((name) => name.startsWith('piano-practice-') && name !== CACHE).map((name) => caches.delete(name))))
      .then(() => self.clients.claim()),
  );
});

/** The newest copy from the network, kept for later. Fails when there is no connection or it is too slow. */
async function fresh(request) {
  const giveUp = new AbortController();
  const timer = setTimeout(() => giveUp.abort(), WAIT_MS);
  try {
    const response = await fetch(request, { cache: 'no-cache', signal: giveUp.signal });
    if (response.ok && !new URL(request.url).search) {
      const cache = await caches.open(CACHE);
      await cache.put(request, response.clone());
    }
    return response;
  } finally {
    clearTimeout(timer);
  }
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith(
    fresh(request).catch(async () => (await caches.match(request, { ignoreSearch: true })) ?? Response.error()),
  );
});
