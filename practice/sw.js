// Deliberately scoped to /practice/. Never changes the root Music PWA cache.
// Releases through v59 remove *every* other "music-practice-" cache.
// A waiting update needs to survive that cleanup before it can take control.
const CACHE = 'music-practice:v62';
const SHELL = ['./lyric-notes.mjs?v=62', './songs/learning-provenance.json', './sanshin-core.mjs?v=62', './sanshin-view.mjs?v=62', './sanshin-guide.mjs?v=62', './sanshin.css?v=62', './songs/sanshin-provenance.json', './songs/tinsagu.mid', './', './index.html', './style.css?v=62', './presets.css?v=62', './app.mjs?v=62', './instrument-voice.mjs?v=62', './music.mjs?v=62', './midi.mjs?v=62', './chords.mjs?v=62', './scores.mjs?v=62', './singalong.mjs?v=62', './singalong-courses.mjs?v=62', './jigsaw-cues.mjs?v=62', './hand-guide.mjs?v=62', './hand-guide-core.mjs?v=62', './hand-guide.css?v=62', './songs/hand-guide-provenance.json', './songs/jigsaw-study.json', './video-cues.mjs?v=62', './singalong-core.mjs?v=62', './youtube.mjs?v=62', './singalong.css?v=62', './songs/singalong-provenance.json', './progress.mjs?v=62', './polyphonic.mjs?v=62', './lyrics.mjs?v=62', './lyric-storage.mjs?v=62', './lyric-presets.mjs?v=62', './session.css?v=62', './songs/lyrics-provenance.json', './songs/tokiyo-study.json', './tuner.mjs?v=62', './learning.mjs?v=62', './songs/amazing-grace.mid', './songs/twinkle.mid', './songs/ode-to-joy.mid', './songs/provenance.json', './manifest.webmanifest', './icon.svg', '../icons/icon-192.png', '../icons/icon-512.png', '../icons/apple-touch-icon.png'];
SHELL.push('./song-support.mjs?v=62','./video-lyrics.mjs?v=62','./score-lyrics.mjs?v=62','./score-strip.mjs?v=62','./mic-input.mjs?v=62','./guitar-playlist.mjs?v=62','./guitar-playlist.css?v=62','./songs/guitar-playlist.json','./sanshin-playlist.mjs?v=62','./songs/sanshin-playlist.json','./tablet.css?v=62','./full-score.mjs?v=62', './full-score-support.mjs?v=62','./guide-clock.mjs?v=62','./full-score.css?v=62');
SHELL.push('./chord-guide.mjs?v=62','./chord-guide.css?v=62');
SHELL.push('./harmony-timeline.mjs?v=62','./estimated-courses.mjs?v=62','./auto-follow.css?v=62','./songs/auto-follow-provenance.json');
SHELL.push('./app-shell.mjs?v=62','./app-shell.css?v=62');
SHELL.push('./app-update.mjs?v=62','./first-song.mjs?v=62');
SHELL.push('./song-coach.mjs?v=62','./material-courses.mjs?v=62','./material-arrangements.mjs?v=62','./sanshin-materials.mjs?v=62','./materials.css?v=62','./songs/material-provenance.json');
const VERSION = '62';
SHELL.push('./mic-permission.mjs?v=62');
SHELL.push('./practice-output.mjs?v=62','./device-session.mjs?v=62','./play-view.css?v=62');
SHELL.push('./sanshin-session.mjs?v=62','./sanshin-study.css?v=62','./sanshin-follow.mjs?v=62','./songs/asatoya.mid','./songs/asatoya-provenance.json');
SHELL.push('./songs/tsukinu.mid','./songs/tsukinu-provenance.json');
SHELL.push('./minyo-lyrics.mjs?v=62','./minyo-verses.mjs?v=62','./songs/minyo-v42-research.json');
SHELL.push('./folk-lyrics.mjs?v=62','./songs/aha.mid','./songs/aha-provenance.json','./songs/folk-v43-provenance.json');
SHELL.push('./privacy.mjs?v=62','./policies.css?v=62','./video-policy.css?v=62','./terms.html','./privacy.html','./songs/youtube-status.json');
const URLS = new Set(SHELL.map(path => new URL(path, self.location.href).href));
const ASSET_PATHS = new Set([...URLS].map(url => new URL(url).pathname));
const INDEX = new URL('./index.html', self.location.href).href;
const ROOT = new URL('./', self.location.href);
const DOCUMENTS = new Map(['terms', 'privacy'].flatMap(name =>
  [name, `${name}.html`].map(path => [new URL(path, ROOT).pathname, new URL(`${name}.html`, ROOT).href])));
const HTML = new Set([ROOT.href, INDEX, ...DOCUMENTS.values()]);
const cacheVersion = key => Number(/^music-practice[-:]v(\d+)$/.exec(key)?.[1]);
async function checkedDocument(response) {
  if (!response?.ok || !(await response.clone().text()).includes(`<meta name="practice-version" content="${VERSION}">`)) {
    throw Error('Incomplete practice release');
  }
  // Pages canonicalizes HTML. A navigation cannot reuse a followed redirect.
  return response.redirected ? new Response(response.body, { status: response.status, statusText: response.statusText, headers: response.headers }) : response;
}
async function missingFiles(cache) {
  const stored = new Set((await cache.keys()).map(request => request.url));
  return [...URLS].filter(url => !stored.has(url));
}

// A controlling worker can outlive browser-evicted cache entries. Fetch only
// this immutable shell, and never mix a newer deployment into a partial one.
async function restoreMissing() {
  const cache = await caches.open(CACHE), missing = await missingFiles(cache);
  if (!missing.length) return true;
  const load = url => fetch(new Request(url, { cache: 'reload' }));
  const index = await checkedDocument(await load(INDEX));
  const files = await Promise.all(missing.map(async url => {
    if (url === INDEX) return [url, index];
    const response = await load(url);
    if (!response.ok) throw Error('Unavailable practice file');
    return [url, HTML.has(url) ? await checkedDocument(response) : response];
  }));
  await Promise.all(files.map(([url, response]) => cache.put(url, response)));
  return !(await missingFiles(cache)).length;
}
let restoring = null;
async function snapshotReady(repair) {
  try {
    if (!repair) return !(await missingFiles(await caches.open(CACHE))).length;
    if (!restoring) restoring = restoreMissing().finally(() => { restoring = null; });
    return await restoring;
  } catch { return false; }
}
self.addEventListener('install', event => event.waitUntil((async () => {
  const cache = await caches.open(CACHE);
  try {
    await cache.addAll(SHELL.map(path => new Request(new URL(path, self.location.href), { cache: 'reload' })));
    for (const key of HTML) {
      const response = await cache.match(key), checked = await checkedDocument(response);
      if (checked !== response) await cache.put(key, checked);
    }
    if ((await missingFiles(cache)).length) throw Error('Incomplete practice release');
  } catch (error) { await caches.delete(CACHE); throw error; }
})()));
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));
self.addEventListener('message', event => {
  if (event.data?.type === 'PRACTICE_VERSION') {
    const reply = event.ports[0];
    if (event.data.version !== VERSION) reply?.postMessage({ version: VERSION });
    else event.waitUntil(snapshotReady(event.data.repair === true).then(ready => reply?.postMessage({ version: VERSION, ready })));
  }
  if (event.data?.type === 'PRACTICE_ACTIVATE') event.waitUntil(self.skipWaiting());
  if (event.data?.type === 'PRACTICE_CLEAN' && event.data.version === VERSION) event.waitUntil((async () => {
    const clients = (await self.clients.matchAll({ type: 'window', includeUncontrolled: true })).filter(client => client.url.startsWith(ROOT.href));
    // Another tab may still be running the previous release. Keep its cached modules.
    if (clients.length !== 1 || clients[0].id !== event.source?.id || !await snapshotReady(false)) return;
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => cacheVersion(key) < Number(VERSION)).map(key => caches.delete(key)));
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
      for (const key of (await caches.keys()).filter(key => cacheVersion(key) === Number(url.searchParams.get('v')))) {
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
