/* =========================================================
   Music Stack — 共通の Service Worker（Hazama FM / Core Rig / Band Room / Lyric Lab / Listen）
   - 1つの版は、画面（HTML）と部品（JS・CSS・曲目）を一組で保存する。
     全部そろった時だけ新しい版へ替わり、欠けたら前の版を丸ごと残す。
   - 画面はまず通信し、2.5秒で届かなければ保存済みを出す。
     通信で届いたHTMLは保存しない（古い部品と混ざるため）。
   - 部品は保存済みを先に使う。外部の版つき部品（Tone.js・音のサンプル）は更新しても残す。
   - 音声の部分取得（Range）・GET以外・/api/ には触らない。
   検査：scripts/check-sw-update.mjs（v485からの更新）、check-cloudflare-pwa-contract.mjs
========================================================= */

// このファイルか、一覧のファイルを変えて公開する時は、必ず番号を上げる。
// 同じ番号のまま出すと、今動いている版の保存を直接書き換えてしまう。
const VERSION = "hazama-fm-v486";
const CACHE_PREFIX = "hazama-fm-";
const STATIC_CACHE = `${VERSION}-static`;    // この版の一組。取り込みの時だけ書く
const RUNTIME_CACHE = `${VERSION}-runtime`;  // 開いた時に増えた物（説明書、一覧にない画面）
const PARTS_CACHE = "hazama-fm-parts";       // 外部の版つき部品。版を替えても消さない
const PARTS_LIMIT = 260;                     // 曲目の全サンプル220件＋AI fillが収まる数
const PAGE_WAIT_MS = 2500;
const EXTRAS_WAIT_MS = 8000;
const SWITCH_WAIT_MS = 1500;
const TONE_URL = "https://unpkg.com/tone@14.8.49/build/Tone.js";

// 1行に1つ。自分のファイルの ?v= を上げたら、同じ行だけを合わせる。
const PRECACHE_URLS = [
  "fm.html",
  "index.html",
  "listen.html",
  "app-update.js?v=1",
  "config/music-stack-tools.json",
  "docs/MUSIC-STACK-SYSTEM-MANUAL.md",
  "docs/VISUAL-COMPOSER-PLAN.md",
  "lyric-lab.html",
  "lyric-lab.css?v=notebook-12",
  "lyric-flow.js?v=3",
  "lyric-flow-panel.js?v=6",
  "lyric-singing.js?v=4",
  "lyric-lab.js?v=notebook-12",
  "lyric-notebook-model.js?v=notebook-7",
  "lyric-draft-store.js?v=2",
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
  "audio/premix-preview.mjs?v=49",
  "audio/premix-player.mjs?v=9",
  "audio/band-album.mjs?v=11",
  "audio/ai-album.mjs?v=6",
  "audio/retake-chapters.mjs?v=1",
  "audio/premix-mastering.mjs?v=1",
  "presets/tabasco-premix/provenance.json",
  "presets/arcb-retakes/provenance.json?v=5",
  "audio/physical-band/session-panel.mjs?v=14",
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
  "manifest-listen.webmanifest",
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
  "icons/listen-96.png",
  "icons/listen-192.png",
  "icons/listen-512.png",
  "icons/listen-512-maskable.png",
  "icons/listen-apple-touch-icon.png",
  "assets/background.svg",
  "assets/layer_01.svg",
  "assets/layer_02.svg",
  "assets/layer_03.svg",
  "assets/layer_04.svg",
  "assets/layer_05.svg",
  "assets/layer_06.svg"
];

// 無くても画面と音は動く物。ここに当てはまらない物は、1つでも欠けたら版を替えない。
const OPTIONAL = [/^docs\/(?!.*lyrics)/, /^(?:icons|assets|references)\//, /^manifest/, /(?:\.md|LICENSE)$/];
const isOptional = (file) => OPTIONAL.some((pattern) => pattern.test(file));

const listed = new Set(PRECACHE_URLS);
const appDocuments = new Set(PRECACHE_URLS.filter((file) => !file.includes("/") && file.endsWith(".html")));
const scopeUrl = (file) => new URL(file, self.registration.scope).href;
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// HTMLが指す版つきの部品が、全部この版の一覧にあるか。1つでも違えば別の版のHTML。
function sameRelease(html) {
  const refs = [...html.matchAll(/\b(?:src|href)="([^"]+\?v=[^"]+)"/g)].map((match) => match[1]);
  return refs.filter((ref) => !/^(?:[a-z]+:|\/\/)/i.test(ref)).every((ref) => listed.has(ref));
}

// ---- 取り込み ------------------------------------------------

async function download(file) {
  const load = () => fetch(new Request(scopeUrl(file), { cache: "no-cache" }));
  let response = await load().catch(() => null);
  if (!response || response.status >= 500 || response.status === 429) {
    await sleep(1000);
    response = await load();
  }
  if (!response.ok) throw new Error(`${file}: ${response.status}`);
  // Pagesは .html を拡張子なしへ転送する。たどった返事のままでは画面に返せない。
  if (!response.redirected) return response;
  const headers = new Headers(response.headers);
  headers.delete("content-encoding");
  headers.delete("content-length");
  return new Response(await response.blob(), { headers });
}

// WebKit（iPhone）は、取り込みに失敗した保存を同じ名前のまま使うと、後から書いた物が
// 黙って消える。空になった保存は作り直し、最後に必ず中身を数える。
async function openFresh(name) {
  const cache = await caches.open(name);
  if ((await cache.keys()).length) return cache;
  await caches.delete(name);
  return caches.open(name);
}

async function takeSnapshot() {
  const cache = await openFresh(STATIC_CACHE);
  const saved = new Set((await cache.keys()).map((request) => request.url));
  const required = PRECACHE_URLS.filter((file) => !isOptional(file) && !appDocuments.has(file));
  const pages = new Map();
  const results = await Promise.allSettled([
    ...[...appDocuments].map(async (file) => {
      const response = await download(file);
      if (!sameRelease(await response.clone().text())) throw new Error(`${file}: 別の版のHTML`);
      pages.set(file, response);
    }),
    ...required.map(async (file) => {
      // 前回の途中まで届いた分は使う。版番号のない物は中身が変わりうるので取り直す。
      if (file.includes("?v=") && saved.has(scopeUrl(file))) return;
      await cache.put(scopeUrl(file), await download(file));
    })
  ]);
  const missing = results.filter((result) => result.status === "rejected");
  // ここで止まると、動いている版と保存はそのまま残る。次に開いた時に続きから取る。
  if (missing.length) throw new Error(`更新を見送り: ${missing.map((result) => result.reason?.message).join(" / ")}`);
  // HTMLは最後に置く。HTMLがある保存は、部品も全部そろっている。
  for (const [file, page] of pages) await cache.put(scopeUrl(file), page);
  const kept = new Set((await cache.keys()).map((request) => request.url));
  const lost = [...required, ...pages.keys()].filter((file) => !kept.has(scopeUrl(file)));
  if (lost.length) {
    await caches.delete(STATIC_CACHE);
    throw new Error(`保存できていない: ${lost.length}件`);
  }
  return cache;
}

// Tone.jsは先に受け取っておき、この版に替わってから保存する（取れなくても更新は成功）。
// 本文の最後まで届いた物だけを渡す。途中の物を渡すと、切り替えが受信の終わりを待つ。
let tone = null, switched = false;
async function takeTone() {
  if ((await (await caches.open(PARTS_CACHE)).match(TONE_URL))?.ok) return;
  const response = await fetchPart(TONE_URL);
  if (!response?.ok) return;
  await response.clone().arrayBuffer();
  if (switched) await (await caches.open(PARTS_CACHE)).put(TONE_URL, response);
  else tone = response;
}

async function takeExtras(cache) {
  await Promise.allSettled([
    takeTone(),
    ...PRECACHE_URLS.filter(isOptional).map(async (file) => cache.put(scopeUrl(file), await download(file)))
  ]);
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await takeSnapshot();
    await Promise.race([takeExtras(cache), sleep(EXTRAS_WAIT_MS)]);
    await self.skipWaiting();
  })());
});

const releaseNumber = (name) => Number(/^hazama-fm-v(\d+)-/.exec(name)?.[1] || 0);
async function olderSnapshots() {
  const names = (await caches.keys()).filter((name) => /^hazama-fm-v\d+-static$/.test(name) && name !== STATIC_CACHE);
  return names.sort((a, b) => releaseNumber(b) - releaseNumber(a));
}

async function tidyUp() {
  const parts = await openFresh(PARTS_CACHE);
  switched = true;
  if (tone) await parts.put(TONE_URL, tone);
  const old = (await caches.keys()).filter((name) =>
    name.startsWith(CACHE_PREFIX) && ![STATIC_CACHE, RUNTIME_CACHE, PARTS_CACHE].includes(name));
  // v485までは外部の部品も版ごとの保存に入っていた。確かめられる物だけ引き継ぐ。
  // Tone.jsだけは確かめられない形でも引き継ぎ、次に使う時に取り直す（part）。
  for (const name of old.filter((name) => name.endsWith("-runtime"))) {
    const cache = await caches.open(name);
    for (const request of await cache.keys()) {
      if (!isPart(new URL(request.url)) || await parts.match(request.url)) continue;
      const response = await cache.match(request);
      if (response?.ok || request.url === TONE_URL) await parts.put(request.url, response);
    }
  }
  await trimParts(parts);
  // 開いたままの画面が後から読む部品のために、そろっている1つ前の版だけ残す。
  let previous = null;
  for (const name of await olderSnapshots()) {
    if (await (await caches.open(name)).match(scopeUrl("listen.html"))) { previous = name; break; }
  }
  await Promise.all(old.filter((name) => name !== previous).map((name) => caches.delete(name)));
}

// 切り替えの間は、開いている画面も開こうとする画面も、通信を全部ここで待つ。
// 片付けが長引いたら（外部の音が多い端末など）、画面を先に通して続きは裏で行う。
self.addEventListener("activate", (event) => {
  const tidied = tidyUp().catch((error) => console.warn("[Music Stack SW] activate:", error));
  event.waitUntil(Promise.race([tidied, sleep(SWITCH_WAIT_MS)]).then(() => self.clients.claim()));
});

self.addEventListener("message", (event) => {
  if (event.data?.type === "SKIP_WAITING") self.skipWaiting();
  // 開いている画面が、この版より古いかを答える（app-update.js の案内用）。
  // 画面の方が新しい事もある（通信で先に届いた時）。それは案内しない。
  if (event.data?.type === "RELEASE_CHECK") {
    const number = (file) => Number(/(\d+)\D*$/.exec(file.split("?v=")[1] || "")?.[1] || 0);
    const mine = new Map();
    for (const file of PRECACHE_URLS.map(scopeUrl)) mine.set(file.split("?")[0], [...(mine.get(file.split("?")[0]) || []), file]);
    const current = [...event.data.files].every((file) => {
      const same = mine.get(file.split("?")[0]);
      return !same || same.includes(file) || number(file) > Math.max(...same.map(number));
    });
    event.ports[0].postMessage({ version: VERSION, current });
  }
});

// ---- 画面（HTML） ---------------------------------------------

function isHtmlRequest(request) {
  return request.mode === "navigate" ||
         (request.method === "GET" && request.headers.get("accept")?.includes("text/html"));
}

// The static app document is shared by all song, mode and preset URLs.
// Pages serves extensionless URLs; the GitHub mirror uses the /Music/ scope.
function appDocumentKey(url) {
  const scope = new URL(self.registration.scope);
  if (url.origin !== scope.origin || !url.pathname.startsWith(scope.pathname)) return null;
  const path = url.pathname.slice(scope.pathname.length);
  const file = !path ? "index.html" : path.endsWith(".html") ? path : path + ".html";
  return appDocuments.has(file) ? new URL(file, scope).href : null;
}

function offlinePage(url) {
  const link = (href, label) => `<a href="${href.replace(/&/g, "&amp;").replace(/"/g, "&quot;")}">${label}</a>`;
  return new Response(`<!DOCTYPE html><html lang="ja"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><title>電波がありません — Music Stack</title><style>
:root{color-scheme:dark}body{margin:0;min-height:100vh;min-height:100dvh;display:grid;place-content:center;gap:10px;padding:24px;box-sizing:border-box;background:#061119;color:#ecf7fa;font:16px/1.8 system-ui,-apple-system,sans-serif}
h1{margin:0;font-size:1.35rem;line-height:1.5}p{margin:0 0 14px;color:#b2c5ce}a{display:flex;align-items:center;min-height:52px;color:inherit;text-decoration:none;border-top:1px solid rgba(214,238,246,.22)}a:last-child{border-bottom:1px solid rgba(214,238,246,.22)}a:focus-visible{outline:2px solid #71d9d0;outline-offset:3px}
</style></head><body><h1>電波がなくて、この画面を開けません</h1><p>一度、通信できる所で開いておくと、次から圏外でも開けます。</p>${link(scopeUrl("listen.html"), "← 音を選ぶ")}${link(url.href, "もう一度試す")}</body></html>`,
    { status: 503, headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store" } });
}

// 通信で新しいHTMLが届いた画面。部品も新しい組で渡すために覚えておく。
const newerPages = new Set();

async function navigate(event, url) {
  const { request } = event;
  const key = appDocumentKey(url);
  const network = fetch(request).then(async (response) => {
    // 本文の途中で止まる返事を「届いた」と数えない。
    if (!key || !response.ok) return { response };
    return { response, html: await response.clone().text() };
  });
  network.catch(() => {});
  const saved = key
    ? await caches.open(STATIC_CACHE).then((cache) => cache.match(key)).catch(() => undefined)
    : await savedCopy(request, url);
  if (!saved) {
    try {
      const { response } = await network;
      if (!key) keepPage(event, request, response);
      return response;
    } catch { return offlinePage(url); }
  }
  const arrived = await Promise.race([network, sleep(PAGE_WAIT_MS)]).catch(() => null);
  if (!arrived || arrived.response.status >= 500) return saved;
  if (arrived.html && !sameRelease(arrived.html)) newerPages.add(event.resultingClientId || "");
  if (!key) keepPage(event, request, arrived.response);
  return arrived.response;
}

// 一覧にない画面（実験・一音ずつの初回など）だけ、開いた時の物を残す。
function keepPage(event, request, response) {
  if (!response.ok || response.redirected ||
      !response.headers.get("content-type")?.includes("text/html") ||
      response.headers.get("cache-control")?.includes("no-store")) return;
  const copy = response.clone();
  event.waitUntil(caches.open(RUNTIME_CACHE).then((cache) => cache.put(request, copy)).catch(() => {}));
}

// ---- 部品（同じサイト） ------------------------------------------

// 曲目と説明書は ?cb=時刻 のような飾りを付けて呼ばれる。版番号(v)以外は無視する。
function ignoresQuery(url) {
  return /\/(?:presets|docs)\//.test(url.pathname) && /\.(?:json|md|html)$/.test(url.pathname);
}

// 保存の仕組みが使えない端末（容量切れなど）では「保存なし」として通信へ進む。
const savedCopy = (request, url) => findSaved(request, url).catch(() => undefined);

async function findSaved(request, url) {
  const versioned = url.searchParams.has("v");
  const options = { ignoreSearch: !versioned && ignoresQuery(url) };
  for (const name of [STATIC_CACHE, RUNTIME_CACHE]) {
    const saved = await (await caches.open(name)).match(request, options);
    if (saved) return saved;
  }
  if (!versioned) return undefined;
  for (const name of await olderSnapshots()) {
    const saved = await (await caches.open(name)).match(request);
    if (saved) return saved;
  }
  return undefined;
}

async function asset(event, url) {
  const { request } = event;
  if (!url.searchParams.has("v") && event.clientId && newerPages.has(event.clientId)) {
    const fresh = await fetch(request).catch(() => null);
    if (fresh?.ok) return fresh;
  }
  const saved = await savedCopy(request, url);
  if (saved) return saved;
  try {
    const response = await fetch(request);
    if (response.ok) {
      const copy = response.clone();
      const key = !url.searchParams.has("v") && ignoresQuery(url) ? url.origin + url.pathname : request;
      event.waitUntil(caches.open(RUNTIME_CACHE).then((cache) => cache.put(key, copy)).catch(() => {}));
    }
    return response;
  } catch (error) {
    // 圏外で版番号だけ違う曲目は、手元の版で続ける。
    const near = ignoresQuery(url) && await (await caches.open(STATIC_CACHE)).match(request, { ignoreSearch: true });
    if (near) return near;
    throw error;
  }
}

function isApiRequest(url) {
  return url.origin === self.location.origin && /\/api(?:\/|$)/.test(url.pathname);
}

// ---- 部品（外部・版つき） -----------------------------------------
// どれも版やコミットで固定されたURL。一度取れば中身は変わらない。

function isToneCdn(url) {
  return (url.hostname === "unpkg.com" && url.pathname.includes("/tone")) ||
         (url.hostname === "cdn.jsdelivr.net" && url.pathname.startsWith("/npm/@tonejs/"));
}

// fm-71: Magenta DrumsRNN。core.js + music_rnn.js（約2MB）と重み（約3MB）。
// 「AI fill」を押した時だけ読む。
function isMagentaCdn(url) {
  if (url.hostname === "cdn.jsdelivr.net" && url.pathname.includes("@magenta/music")) return true;
  if (url.hostname === "storage.googleapis.com" && url.pathname.includes("magentadata")) return true;
  return false;
}

// v230 / v394: AI再現の実楽器とドラム。Tonejs/audio、dirt-samples、tonejs-instruments。
// 一度鳴らせば、圏外でも同じ音で鳴る。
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

const isPart = (url) => isToneCdn(url) || isMagentaCdn(url) || isSampleCdn(url);

let trimming = Promise.resolve();
async function trimParts(cache) {
  const urls = (await cache.keys()).map((request) => request.url);
  const retired = urls.filter((url) => new URL(url).hostname === "unpkg.com" && url !== TONE_URL);
  const rest = urls.filter((url) => url !== TONE_URL && !retired.includes(url));
  const extra = rest.slice(0, Math.max(0, rest.length + 1 - PARTS_LIMIT));
  await Promise.all([...retired, ...extra].map((url) => cache.delete(url)));
}

// 中身の分からない返事（opaque）にせず、成功かどうかを確かめられる形で取る。
const fetchPart = (url) => fetch(url, { mode: "cors", credentials: "omit" }).catch(() => null);

async function part(request, keep) {
  const cache = await caches.open(PARTS_CACHE).catch(() => null);
  const saved = await cache?.match(request.url, { ignoreVary: true }).catch(() => undefined);
  if (saved?.ok) return saved;
  const arriving = fetchPart(request.url).then((response) => {
    // 版を替えても残る保存なので、成功した返事だけを入れる。
    if (response?.ok && cache) {
      const stored = cache.put(request.url, response.clone());
      trimming = Promise.allSettled([trimming, stored]).then(() => trimParts(cache)).catch(() => {});
      keep(trimming);
    }
    return response;
  });
  if (!saved) return (await arriving) || fetch(request);
  keep(arriving);
  return saved;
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

  if (url.origin === self.location.origin) {
    event.respondWith(isHtmlRequest(request) ? navigate(event, url) : asset(event, url));
  } else if (isPart(url)) {
    event.respondWith(part(request, (work) => event.waitUntil(work)));
  }
});
