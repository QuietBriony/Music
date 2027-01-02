/* =========================================================
   Hazama FM — Service Worker
   - Precaches the FM-mode shell (fm.html + scripts + icons).
   - Network-first for the HTML so deploys propagate quickly.
   - Cache-first for static assets (CSS/JS/SVG/PNG).
   - Stale-while-revalidate for presets JSON.
   - Bypasses Range requests (audio streams) and non-GET.
========================================================= */

const VERSION = "hazama-fm-v485";
const CACHE_PREFIX = "hazama-fm-";
const STATIC_CACHE = `${VERSION}-static`;
const RUNTIME_CACHE = `${VERSION}-runtime`;

// Files we need available offline. Keep tight — engine.js is large but
// the whole point is offline focus listening.
const PRECACHE_URLS = [
  "fm.html",
  "index.html",
  "listen.html",
  "config/music-stack-tools.json",
  "docs/MUSIC-STACK-SYSTEM-MANUAL.md",
  "docs/VISUAL-COMPOSER-PLAN.md",
  "lyric-lab.html",
  "lyric-lab.css",
  "lyric-lab.js",
  "lyric-lab.css?v=notebook-9",
  "lyric-flow.js?v=2",
  "lyric-flow-panel.js?v=3",
  "lyric-singing.js?v=1",
  "lyric-lab.js?v=notebook-9",
  "lyric-notebook-model.js?v=notebook-4",
  "band-room.html",
  "band-room.css?v=br-125",
  "band-room.js?v=br-315",
  "audio/acid-live-state.mjs?v=4",
  "audio/acid-live.mjs?v=4",
  "audio/acid-live-panel.mjs?v=5",
  "audio/acid-live-drums.mjs?v=1",
  "audio/acid-live-scenes.mjs?v=3",
  "audio/human-fly-versions.mjs?v=2",
  "audio/acid-live-fx.mjs?v=2",
  "experiments/workbench/v1/third_party/acidbros/js/audio/tr909/UnifiedSynth.js?v=br-442",
  "experiments/workbench/v1/third_party/acidbros/js/audio/TB303.js?v=br-441",
  "experiments/workbench/v1/third_party/acidbros/js/audio/TB303FilterProcessor.js?v=br-441",
  "experiments/workbench/v1/third_party/acidbros/LICENSE",
  "audio/dub-arrangement.js?v=4",
  "audio/dub-mix.js?v=8",
  "audio/stem-live-mix.js?v=10",
  "audio/premix-entry.js?v=5",
  "audio/karaoke.mjs?v=2",
  "audio/karaoke-inbox.mjs?v=1",
  "audio/karaoke-requests.mjs?v=1",
  "audio/karaoke-sheet.mjs?v=1",
  "audio/karaoke-cues.mjs?v=1",
  "audio/premix-preview.mjs?v=48",
  "audio/premix-player.mjs?v=9",
  "audio/band-album.mjs?v=11",
  "audio/ai-album.mjs?v=6",
  "audio/retake-chapters.mjs?v=1",
  "audio/premix-mastering.mjs?v=1",
  "presets/tabasco-premix/provenance.json",
  "presets/arcb-retakes/provenance.json?v=5",
  "audio/physical-band/session-panel.mjs?v=13",
  "audio/physical-band/session-media.mjs?v=5",
  "audio/physical-band/session-source.mjs?v=6",
  "audio/physical-band/session-synthesis.mjs?v=2",
  "audio/physical-band/session-score.mjs?v=4",
  "audio/physical-band/session-touch.mjs?v=1",
  "audio/physical-band/session-tone.mjs?v=3",
  "audio/physical-band/session-feel.mjs?v=2",
  "audio/physical-band/session-kit.mjs?v=2",
  "audio/physical-band/session-strings.mjs?v=2",
  "audio/physical-band/session-worker.mjs?v=4",
  "audio/physical-band/session-mixer.mjs?v=5",
  "audio/physical-band/session-player.mjs?v=7",
  "audio/physical-band/preview.mjs?v=5",
  "audio/physical-band/guitar-audition.mjs?v=2",
  "audio/physical-band/electric-string.mjs?v=1",
  "audio/physical-band/rhythm-synthesis.mjs?v=2",
  "audio/physical-band/rhythm-audition.mjs?v=2",
  "audio/physical-band/rhythm-worker.mjs?v=2",
  "audio/physical-band/rhythm-preview.mjs?v=2",
  "audio/physical-band/guitar-audition-worker.mjs?v=2",
  "audio/physical-band/guitar-audition-preview.mjs?v=2",
  "audio/physical-band/render-worker.mjs?v=4",
  "audio/physical-band/score.mjs?v=4",
  "audio/physical-band/dsp.mjs?v=4",
  "audio/physical-band/amp.mjs?v=1",
  "audio/physical-band/bank.mjs?v=7",
  "audio/physical-band/bank-worker.mjs?v=7",
  "audio/physical-band/instruments.mjs?v=13",
  "audio/physical-band/stage-sound.mjs?v=2",
  "audio/physical-band/live-stage.mjs?v=5",
  "audio/physical-band/live-phrasing.mjs?v=2",
  "audio/physical-band/voice-model.mjs?v=1",
  "audio/physical-band/voice-worker.mjs?v=1",
  "audio/physical-band/english-singer.mjs?v=2",
  "audio/physical-band/english-worker.mjs?v=2",
  "audio/physical-band/english-panel.mjs?v=2",
  "presets/arcb-groove/electric-sheep.json",
  "presets/arcb-groove/hey.json",
  "presets/arcb-groove/human-fly.json",
  "presets/arcb-groove/i-got-a-feeling.json",
  "presets/arcb-groove/sister.json",
  "presets/arcb-groove/tabasco.json",
  "presets/arcb-groove/under-the-moon.json",
  "audio/physical-band/room.mjs?v=1",
  "docs/PHYSICAL-BAND-REHEARSAL.md",
  "presets/drum-frames-tabasco-human-fly.json",
  "presets/drum-frames-tabasco-tabasco.json",
  "presets/drum-frames-tabasco-hey.json",
  "presets/drum-frames-tabasco-i-got-a-feeling.json",
  "presets/drum-frames-tabasco-under-the-moon.json",
  "presets/drum-frames-tabasco-electric-sheep.json",
  "presets/drum-frames-tabasco-sister.json",
  "presets/bands.json",
  "presets/drum-frames-hazama-still-moving.json",
  "presets/drum-frames-hazama-still-moving-hard.json",
  "docs/hazama-lyrics.md",
  "presets/online-samples-catalog.json",
  "docs/tabasco-lyrics-draft.md",
  "docs/tabasco-lyrics-burroughs.md",
  "docs/tabasco-lyrics-final.md",
  "docs/tabasco-lyrics-timed.json",
  "docs/BAND-ROOM-MANUAL.md",
  "docs/BAND-ROOM-CHANGELOG.md",
  "docs/BAND-ROOM-USAGE.md",
  "docs/AI-RECREATION-EXPORT.md",
  "docs/SAMPLE-CATALOG-GUIDE.md",
  "docs/DAW-INTEGRATION.md",
  "docs/FREE-SAMPLES-AND-SYNTHESIS.md",
  "docs/REPO-MANAGEMENT.md",
  "docs/CROSS-APP-INTEGRITY.md",
  "docs/PRODUCTION-PATH.md",
  "docs/tabasco-lyrics-v4-syllabic.md",
  "docs/SUNO-WORKFLOW.md",
  "docs/RECORDING-WORKFLOW.md",
  "docs/RHYTHM-RESEARCH.md",
  "docs/runtime-browser-listening-checklist.md",
  "docs/listening-feedback-backlog.md",
  "docs/USER-NOTES-MEMO.md",
  "docs/CODEX-HANDOFF.md",
  "fm.css?v=fm-56",
  "fm.js?v=fm-73",
  "style.css?v=fm-29",
  "audio/music-stack-routing.js?v=fm-121",
  "audio/music-focus-modulation.js?v=fm-121",
  "audio/music-recorder.js?v=fm-121",
  "audio/music-packet.js?v=fm-121",
  "audio/music-hazama-feedback.js?v=fm-121",
  "engine.js?v=fm-121",
  "docs/music-stack-human-review-queue.html",
  "audio/namima-audio-adapter.js?v=fm-66",
  "audio/audio-safety.js?v=fm-62",
  "audio/audio-safety.js?v=br-68",
  "audio/human-groove-governor.js",
  "audio/genre-flavor.js?v=fm-82",
  "audio/engine-start.js?v=fm-1",
  "audio/playback-guard.js?v=fm-1",
  "audio/sync-handoff.js?v=fm-1",
  "core-rig.js?v=fm-1",
  "audio/ai-fills.js?v=fm-71",
  "presets/loader.js?v=fm-18",
  "presets/SCHEMA.md",
  "presets/chill-piano-recipe.json",
  "presets/drum-frames-funk.json",
  "presets/drum-frames-techno.json",
  "presets/drum-frames-jazz.json",
  "presets/drum-frames-lofi.json",
  "presets/namima-shape-ambient.json",
  "presets/drum-patterns-genres/boom-bap.json",
  "presets/drum-patterns-genres/four-on-floor.json",
  "presets/drum-patterns-genres/jazz-brush.json",
  "presets/drum-patterns-genres/dnb.json",
  "presets/drum-patterns-genres/afro-cuban.json",
  "presets/drum-patterns-genres/reggaeton.json",
  "presets/drum-patterns-genres/breakbeat.json",
  "presets/drum-patterns-genres/trap.json",
  "presets/drum-patterns-genres/soul-funk.json",
  "presets/drum-patterns-genres/README.md",
  "references/hazama-fm-pill-refs.json",
  "references/apple-music-refs.json",
  "references/style-archetype-from-test.json",
  "manifest.webmanifest",
  "manifest-mixer.webmanifest",
  "manifest-band-room.webmanifest",
  "manifest-band-room.webmanifest?v=br-icon-1",
  "icons/icon-96.png",
  "icons/icon-192.png",
  "icons/icon-512.png",
  "icons/icon-512-maskable.png",
  "icons/apple-touch-icon.png",
  "icons/band-room-96.png",
  "icons/band-room-192.png",
  "icons/band-room-512.png",
  "icons/band-room-512-maskable.png",
  "icons/band-room-apple-touch-icon.png",
  "icons/mixer-96.png",
  "icons/mixer-192.png",
  "icons/mixer-512.png",
  "icons/mixer-512-maskable.png",
  "icons/mixer-apple-touch-icon.png",
  "assets/background.svg",
  "assets/layer_01.svg",
  "assets/layer_02.svg",
  "assets/layer_03.svg",
  "assets/layer_04.svg",
  "assets/layer_05.svg",
  "assets/layer_06.svg"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => {
      // Use individual adds so one missing file doesn't fail the whole install.
      return Promise.all(
        PRECACHE_URLS.map((url) =>
          cache.add(url).catch((err) => {
            console.warn("[Hazama FM SW] precache miss:", url, err);
          })
        )
      );
    }).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) =>
            key.startsWith(CACHE_PREFIX) && key !== STATIC_CACHE && key !== RUNTIME_CACHE
          )
          .map((key) => caches.delete(key))
      )
    ).then(() => self.clients.claim())
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") {
    self.skipWaiting();
  }
});

function isHtmlRequest(request) {
  return request.mode === "navigate" ||
         (request.method === "GET" && request.headers.get("accept")?.includes("text/html"));
}

// The static app document is shared by all song, mode and preset URLs.
// Pages serves extensionless URLs; the GitHub mirror uses the /Music/ scope.
const appDocuments = new Set(PRECACHE_URLS.filter(file => !file.includes("/") && file.endsWith(".html")));
function appDocumentKey(url) {
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return null;
  const path = url.pathname.slice(scope.pathname.length);
  const file = !path ? "index.html" : path.endsWith(".html") ? path : path + ".html";
  return appDocuments.has(file) ? new URL(file, scope).href : null;
}

async function navigate(event, url) {
  const { request } = event;
  const key = appDocumentKey(url);
  let response;
  try {
    response = await fetch(request);
  } catch {
    const cache = await caches.open(STATIC_CACHE);
    const cached = await cache.match(key || request);
    if (!cached) return new Response("このページはオフラインでは開けません。", {
      status:503, headers:{"Content-Type":"text/plain; charset=utf-8"}
    });
    // A precached .html may have followed a Pages redirect during install.
    // A navigation with redirect:manual needs a response without that redirect history.
    return cached.redirected ? new Response(cached.body, cached) : cached;
  }
  if (response.ok && response.headers.get("content-type")?.includes("text/html") &&
      !response.headers.get("cache-control")?.includes("no-store") &&
      (!response.redirected || (key && appDocumentKey(new URL(response.url)) === key))) {
    const copy = response.clone();
    event.waitUntil(caches.open(STATIC_CACHE).then(cache => cache.put(key || request, copy)).catch(() => {}));
  }
  return response;
}

function isPresetRequest(url) {
  return url.pathname.includes("/presets/") && url.pathname.endsWith(".json");
}

function isDocRequest(url) {
  return url.origin === self.location.origin &&
         url.pathname.includes("/docs/") &&
         /\.(?:md|json|html)$/.test(url.pathname);
}

function isApiRequest(url) {
  return url.origin === self.location.origin && /\/api(?:\/|$)/.test(url.pathname);
}

function matchCachedRequest(request, options = {}) {
  return caches.match(request).then((cached) => {
    if (cached || !options.ignoreSearch) return cached;
    return caches.match(request, { ignoreSearch: true });
  });
}

function isToneCdn(url) {
  return url.hostname === "unpkg.com" && url.pathname.includes("/tone");
}

// fm-71: Magenta DrumsRNN runtime cache.
//   - cdn.jsdelivr.net hosts @magenta/music core.js + music_rnn.js (~2 MB)
//   - storage.googleapis.com/magentadata/.../drum_kit_rnn hosts the
//     checkpoint shards (weights_manifest.json + group1-shard*.bin, ~3 MB)
// Both are large, immutable per pinned version, and fetched only when
// the user clicks 🎲 AI fill — so cache-first with opaque cache is
// the right shape: first-click pays the cost, subsequent clicks are
// instant + offline-capable.
function isMagentaCdn(url) {
  if (url.hostname === "cdn.jsdelivr.net" && url.pathname.includes("@magenta/music")) return true;
  if (url.hostname === "storage.googleapis.com" && url.pathname.includes("magentadata")) return true;
  return false;
}

// v230 / v394: online sample CDNs for AI 再現's real instruments + drum kits.
//   - Tonejs/audio is content-pinned on jsDelivr for the catalog; the frozen
//     engine.js legacy path still uses tonejs.github.io/audio
//   - cdn.jsdelivr.net/gh/tidalcycles/dirt-samples hosts the dirt drum kits
//   - cdn.jsdelivr.net/gh/nbrosowsky/tonejs-instruments hosts the guitar /
//     bass / strings / flute samplers — including AI 再現's DEFAULT guitar
//     (guitar-electric) and bass (bass-electric)
// These are pulled from online-samples-catalog.json on demand. Before v230
// the SW never cached them, so the AI band's real guitar + bass were dead
// offline — even though the app's whole point is offline focus listening.
// Cache-first with opaque cache (same shape as Tone/Magenta above): the
// first online play pays the download, every later play — including
// offline — is instant.
function isSampleCdn(url) {
  if (url.hostname === "tonejs.github.io" &&
      (url.pathname === "/audio" || url.pathname.startsWith("/audio/"))) return true;
  const path = url.pathname.toLowerCase();
  if (url.hostname === "cdn.jsdelivr.net" &&
      (path.includes("/gh/tonejs/audio@") ||
       path.includes("/gh/tidalcycles/dirt-samples@") ||
       path.includes("/gh/nbrosowsky/tonejs-instruments@"))) return true;
  return false;
}

self.addEventListener("fetch", (event) => {
  const request = event.request;

  // Bypass non-GET and Range requests (e.g. partial audio streams).
  if (request.method !== "GET") return;
  if (request.headers.get("range")) return;

  const url = new URL(request.url);

  // Original premixes are streamed on demand. Never clone whole recordings
  // into the PWA cache (including browsers that omit Range on the first GET).
  if ((url.pathname.includes("/presets/tabasco-premix/") || url.pathname.includes("/presets/arcb-retakes/")) && url.pathname.endsWith(".m4a")) return;

  // Authenticated Cloudflare Pages Functions own their cache semantics. In
  // particular, Lyric Lab responses contain private shelf data and declare
  // Cache-Control: no-store; never let the PWA cache intercept or persist them.
  if (isApiRequest(url)) return;

  // HTML navigation: network-first so new deploys are picked up.
  if (isHtmlRequest(request) && url.origin === self.location.origin) {
    event.respondWith(navigate(event, url));
    return;
  }

  // Tone.js CDN: cache-first, opaque cache acceptable.
  if (isToneCdn(url)) {
    event.respondWith(
      caches.match(request).then((cached) =>
        cached ||
        fetch(request).then((response) => {
          const copy = response.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          return response;
        })
      )
    );
    return;
  }

  // fm-71: Magenta CDN + checkpoint shards — cache-first, opaque OK.
  if (isMagentaCdn(url)) {
    event.respondWith(
      caches.match(request).then((cached) =>
        cached ||
        fetch(request).then((response) => {
          const copy = response.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          return response;
        })
      )
    );
    return;
  }

  // v230: online sample CDNs (AI 再現 real instruments + drum kits) —
  // cache-first so the AI band survives offline after one online play.
  if (isSampleCdn(url)) {
    event.respondWith(
      caches.match(request).then((cached) =>
        cached ||
        fetch(request).then((response) => {
          const copy = response.clone();
          caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
          return response;
        })
      )
    );
    return;
  }

  // Presets: stale-while-revalidate.
  if (isPresetRequest(url)) {
    event.respondWith(
      matchCachedRequest(request, { ignoreSearch: true }).then((cached) => {
        const fresh = fetch(request)
          .then((response) => {
            const copy = response.clone();
            caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy));
            return response;
          })
          .catch(() => cached);
        return cached || fresh;
      })
    );
    return;
  }

  // Same-origin static assets: cache-first with background fill.
  if (url.origin === self.location.origin) {
    event.respondWith(
      matchCachedRequest(request, { ignoreSearch: isDocRequest(url) }).then((cached) => {
        if (cached) return cached;
        return fetch(request).then((response) => {
          if (response.ok) {
            const copy = response.clone();
            caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
          }
          return response;
        });
      })
    );
  }
});
