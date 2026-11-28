// Deliberately scoped to /practice/. Never changes the root Music PWA cache.
const CACHE = 'music-practice-v48';
const SHELL = ['./lyric-notes.mjs?v=48', './songs/learning-provenance.json', './sanshin-core.mjs?v=48', './sanshin-view.mjs?v=48', './sanshin-guide.mjs?v=48', './sanshin.css?v=48', './songs/sanshin-provenance.json', './songs/tinsagu.mid', './', './index.html', './style.css?v=48', './presets.css?v=48', './app.mjs?v=48', './instrument-voice.mjs?v=48', './music.mjs?v=48', './midi.mjs?v=48', './chords.mjs?v=48', './scores.mjs?v=48', './singalong.mjs?v=48', './singalong-courses.mjs?v=48', './jigsaw-cues.mjs?v=48', './hand-guide.mjs?v=48', './hand-guide-core.mjs?v=48', './hand-guide.css?v=48', './songs/hand-guide-provenance.json', './songs/jigsaw-study.json', './video-cues.mjs?v=48', './singalong-core.mjs?v=48', './youtube.mjs?v=48', './singalong.css?v=48', './songs/singalong-provenance.json', './progress.mjs?v=48', './polyphonic.mjs?v=48', './lyrics.mjs?v=48', './lyric-storage.mjs?v=48', './lyric-presets.mjs?v=48', './session.css?v=48', './songs/lyrics-provenance.json', './songs/tokiyo-study.json', './tuner.mjs?v=48', './learning.mjs?v=48', './songs/amazing-grace.mid', './songs/twinkle.mid', './songs/ode-to-joy.mid', './songs/provenance.json', './manifest.webmanifest', './icon.svg', '../icons/icon-192.png', '../icons/icon-512.png', '../icons/apple-touch-icon.png'];
SHELL.push('./song-support.mjs?v=48','./video-lyrics.mjs?v=48','./score-lyrics.mjs?v=48','./score-strip.mjs?v=48','./mic-input.mjs?v=48','./guitar-playlist.mjs?v=48','./guitar-playlist.css?v=48','./songs/guitar-playlist.json','./sanshin-playlist.mjs?v=48','./songs/sanshin-playlist.json','./tablet.css?v=48','./full-score.mjs?v=48', './full-score-support.mjs?v=48','./full-score.css?v=48');
SHELL.push('./chord-guide.mjs?v=48','./chord-guide.css?v=48');
SHELL.push('./harmony-timeline.mjs?v=48','./estimated-courses.mjs?v=48','./auto-follow.css?v=48','./songs/auto-follow-provenance.json');
SHELL.push('./app-shell.mjs?v=48','./app-shell.css?v=48');
SHELL.push('./app-update.mjs?v=48','./first-song.mjs?v=48');
SHELL.push('./song-coach.mjs?v=48','./material-courses.mjs?v=48','./material-arrangements.mjs?v=48','./sanshin-materials.mjs?v=48','./materials.css?v=48','./songs/material-provenance.json');
const VERSION = '48';
SHELL.push('./mic-permission.mjs?v=48');
SHELL.push('./sanshin-session.mjs?v=48','./sanshin-study.css?v=48','./sanshin-follow.mjs?v=48','./songs/asatoya.mid','./songs/asatoya-provenance.json');
SHELL.push('./songs/tsukinu.mid','./songs/tsukinu-provenance.json');
SHELL.push('./minyo-lyrics.mjs?v=48','./minyo-verses.mjs?v=48','./songs/minyo-v42-research.json');
SHELL.push('./folk-lyrics.mjs?v=48','./songs/aha.mid','./songs/aha-provenance.json','./songs/folk-v43-provenance.json');
SHELL.push('./privacy.mjs?v=48','./policies.css?v=48','./video-policy.css?v=48','./terms.html','./privacy.html','./songs/youtube-status.json');
const URLS = new Set(SHELL.map(path => new URL(path, self.location.href).href));
const ASSET_PATHS = new Set([...URLS].map(url => new URL(url).pathname));
const INDEX = new URL('./index.html', self.location.href).href;
const ROOT = new URL('./', self.location.href);
const DOCUMENTS = new Map(['terms', 'privacy'].flatMap(name =>
  [name, `${name}.html`].map(path => [new URL(path, ROOT).pathname, new URL(`${name}.html`, ROOT).href])));
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  try {
    await cache.addAll(SHELL.map(path => new Request(new URL(path, self.location.href), { cache: 'reload' })));
    for (const path of ['./', './index.html', './terms.html', './privacy.html']) {
      const key = new URL(path, self.location.href).href, response = await cache.match(key);
      if (!(await response.clone().text()).includes(`<meta name="practice-version" content="${VERSION}">`)) throw Error('Incomplete practice release');
      // Pages canonicalizes index.html and the policy documents. Navigation
      // cannot reuse a followed redirect, even when its HTML body is identical.
      if (response.redirected) await cache.put(key, new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers }));
    }
  } catch (error) { await caches.delete(CACHE); throw error; }
})()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
  if (event.data?.type === 'PRACTICE_VERSION') event.ports[0]?.postMessage({ version: VERSION });
  if (event.data?.type === 'PRACTICE_ACTIVATE') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'PRACTICE_CLEAN' && event.data.version === VERSION) event.waitUntil((async () => {
    const clients = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(client => client.url.startsWith(ROOT.href));
    // Another tab may still be running the previous release. Keep its cached modules.
    if (clients.length !== 1 || clients[0].id !== event.source?.id) return;
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith('music-practice-') && key !== CACHE).map(key => caches.delete(key)));
  })());
});
self.addEventListener('fetch', event => {
  const url = new URL(event.request.url); url.hash = '';
  if (event.request.method !== 'GET') return;
  const navigation = event.request.mode === 'navigate' && url.origin === ROOT.origin && [ROOT.pathname, new URL(INDEX).pathname].includes(url.pathname);
  const documentKey = event.request.mode === 'navigate' && url.origin === ROOT.origin ? DOCUMENTS.get(url.pathname) : null;
  const known = URLS.has(url.href);
  const previous = !documentKey && url.origin === ROOT.origin && ASSET_PATHS.has(url.pathname) && /^\d+$/.test(url.searchParams.get('v') || '') && Number(url.searchParams.get('v')) < Number(VERSION);
  if (!navigation && !documentKey && !known && !previous) return;
  event.respondWith((async () => {
    if (previous) {
      for (const key of (await caches.keys()).filter(key => key.startsWith('music-practice-'))) {
        const response = await (await caches.open(key)).match(url.href); if (response) return response;
      }
      return fetch(event.request);
    }
    const cache = await caches.open(CACHE), key = navigation ? INDEX : documentKey || url.href;
    const cached = await cache.match(key);
    // A release is an immutable HTML / module / stylesheet snapshot until activation.
    if (cached) return (navigation || documentKey) && cached.redirected ? new Response(cached.body, { status: cached.status, statusText: cached.statusText, headers: cached.headers }) : cached;
    return fetch(event.request);
  })());
});
