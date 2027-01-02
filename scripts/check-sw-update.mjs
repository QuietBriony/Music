// 共通PWA（sw.js）の更新を、小さな模擬ブラウザの中で動かして確かめる。
// 守る事：画面（HTML）と部品（JS・CSS・曲目）は、いつも同じ版の組で保存し、組で返す。
//   1. 今の端末に入っている v485 から、途中の切断・503・圏外をはさんでも開ける
//   2. 弱い電波では約2.5秒で保存済みの画面を出す
//   3. Tone.js などの外部の部品は、更新しても残り、上限を超えて増えない
//   4. 切り替えの間はどの画面も待たされるので、通信の終わりを待たずに切り替える
// scripts/fixtures/sw-v485.js は 2027-01-02 に公開中だった sw.js の写し（変更しない）。
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import vm from "node:vm";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(resolve(ROOT, path), "utf8");
const SITE = "https://music-stack.pages.dev/";
const TONE = "https://unpkg.com/tone@14.8.49/build/Tone.js";
const SAMPLE = "https://cdn.jsdelivr.net/gh/tidalcycles/dirt-samples@c74fc80f8db8038f6a33648ffef5ac00a07ad402/808bd/";

const currentSource = read("sw.js");
const precacheOf = (source) => [...source.match(/const PRECACHE_URLS = \[([\s\S]*?)\];/)[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
const versionOf = (source) => source.match(/const VERSION = "([^"]+)"/)[1];
const bare = (file) => file.split("?")[0];
const refsIn = (html) => [...html.matchAll(/\b(?:src|href)="([^"]+\?v=[^"]+)"/g)].map((m) => m[1]).filter((ref) => !/^(?:[a-z]+:|\/\/)/i.test(ref));

// 次の版：VERSIONと、いくつかの部品の ?v= が上がる（HTMLの指す先も変わる）。
const BUMPED = /(band-room\.js|premix-preview\.mjs|fm\.js|lyric-lab\.js)\?v=([\w-]+)/g;
const nextSource = currentSource
  .replace(/hazama-fm-v(\d+)"/, (_, n) => `hazama-fm-v${Number(n) + 1}"`)
  .replace(BUMPED, (_, file, mark) => `${file}?v=${mark.replace(/\d+$/, (n) => Number(n) + 1)}`);
const releases = [read("scripts/fixtures/sw-v485.js"), currentSource, nextSource].map((source) => {
  const files = precacheOf(source);
  const pages = files.filter((file) => !file.includes("/") && file.endsWith(".html"));
  const byPath = new Map();
  for (const file of files) if (file.includes("?v=")) byPath.set(bare(file), [...(byPath.get(bare(file)) || []), file]);
  // HTMLは、今のrepoの画面が指す部品を、その版の番号に直した物で代用する。
  const html = new Map(pages.map((page) => {
    const refs = refsIn(read(page)).flatMap((ref) => {
      const known = byPath.get(bare(ref)) || [];
      return known.length > 1 ? known.filter((file) => file === ref) : known;
    });
    const plain = page === "fm.html" ? ["audio/human-groove-governor.js"] : page === "band-room.html" ? ["presets/bands.json?cb=1"] : [];
    return [page, `<html data-release="${versionOf(source)}">${[...refs, ...plain].map((ref) => `<script src="${ref}"></script>`).join("")}</html>`];
  }));
  // 公開先は ?v= を見ない。古い番号で頼んでも、置いてある今の中身を返す。
  const body = (path, query) => {
    const known = byPath.get(path);
    return !known ? `${versionOf(source)}|${path}` : `${known.includes(path + query) ? path + query : known[0]}|`;
  };
  return { source, version: versionOf(source), files, pages, html, body };
});
// 届いた部品が、その画面の版の物か。版つきの部品は番号と中身が同じで、版なしの部品はその版の物。
const belongs = (src, content, release) => content === (src.includes("?v=") ? src : release.version);
const [v485, current, next] = releases;
assert.equal(v485.version, "hazama-fm-v485");

// ---- 模擬ブラウザ --------------------------------------------

// 時計は自分で進める。通信も待ち時間も同じ時計に乗せ、実時間に左右されないようにする。
class Clock {
  now = 0; #timers = []; #id = 0;
  setTimeout = (fn, ms = 0) => { this.#timers.push({ id: ++this.#id, at: this.now + ms, fn }); return this.#id; };
  clearTimeout = (id) => { this.#timers = this.#timers.filter((timer) => timer.id !== id); };
  async settle(promise) {
    let done = false;
    const watched = Promise.resolve(promise).finally(() => { done = true; });
    watched.catch(() => {});
    for (let idle = 0; !done;) {
      await new Promise((r) => setImmediate(r));
      if (done) break;
      if (++idle < 12) continue;
      idle = 0;
      this.#timers.sort((a, b) => a.at - b.at || a.id - b.id);
      const timer = this.#timers.shift();
      assert.ok(timer, "模擬ブラウザが止まった（待っている通信も時計もない）");
      this.now = timer.at;
      timer.fn();
    }
    return watched;
  }
}

// 公開先は拡張子なしのURLでも同じ画面を返す。
const pageOf = (url) => { const path = bare(url).slice(SITE.length); return !path ? "index.html" : current.pages.includes(path + ".html") ? path + ".html" : path; };
const urlOf = (request) => new URL(typeof request === "string" ? request : request.url, SITE).href;
// <script src> で読んだ外部の部品は、中身も成否も見えない（opaque）。v485はこの形のまま保存していた。
const veil = (response) => Object.defineProperties(response, { type: { value: "opaque" }, ok: { value: false }, status: { value: 0 }, clone: { value: () => veil(Response.prototype.clone.call(response)) } });
class FakeCache {
  entries = new Map(); slow = 0;
  constructor(fetcher, clock) { this.fetcher = fetcher; this.clock = clock; }
  async put(request, response) {
    const body = await response.arrayBuffer();
    if (this.slow) await new Promise((r) => this.clock.setTimeout(r, this.slow));
    this.touched = true;
    if (this.broken) return;
    this.entries.delete(urlOf(request));
    this.entries.set(urlOf(request), { body, response });
  }
  async add(request) { const response = await this.fetcher(new Request(urlOf(request))); if (!response.ok) throw new TypeError("add failed"); await this.put(request, response); }
  async match(request, { ignoreSearch = false } = {}) {
    const wanted = urlOf(request);
    const key = this.entries.has(wanted) ? wanted : ignoreSearch ? [...this.entries.keys()].find((url) => bare(url) === bare(wanted)) : null;
    if (!key) return undefined;
    const { body, response } = this.entries.get(key);
    return response.type === "opaque" ? veil(new Response(body)) : new Response(body, { status: response.status, headers: response.headers });
  }
  async keys() { return [...this.entries.keys()].map((url) => new Request(url)); }
  async delete(request) { return this.entries.delete(urlOf(request)); }
}

class Browser {
  clock = new Clock(); stores = new Map(); active = null; clients = 0; log = []; switchMs = 0;
  online = true; site = null; rule = () => ({});   // rule(url) → { fail, status, delay, stall }
  constructor(release, { webkit = false } = {}) { this.site = release; this.webkit = webkit; }

  network = async (request) => {
    const url = urlOf(request), rule = this.rule(url, this.log.length) || {};
    this.log.push(url);
    await new Promise((r) => this.clock.setTimeout(r, rule.delay ?? 20));
    if (!this.online || rule.fail) throw new TypeError("network");
    if (rule.status) return new Response("unavailable", { status: rule.status, headers: { "Content-Type": "text/html" } });
    // stall：返事の頭だけ先に届き、残りの本文は stall ミリ秒後に届く。
    const { stall } = rule, clock = this.clock, bytes = (text) => new TextEncoder().encode(text);
    const send = (text, type = "text/plain") => new Response(!stall ? text : new ReadableStream({ start(c) {
      c.enqueue(bytes(text.slice(0, 4))); clock.setTimeout(() => { c.enqueue(bytes(text.slice(4))); c.close(); }, stall);
    } }), { headers: { "Content-Type": type } });
    if (!url.startsWith(SITE)) return request.noCors ? veil(send(`part ${url}`)) : send(`part ${url}`);
    const path = bare(url).slice(SITE.length), page = pageOf(url);
    if (this.site.html.has(page)) return send(this.site.html.get(page), "text/html");
    if (path.startsWith("practice/")) return send("<html>practice</html>", "text/html");
    return send(this.site.body(path, new URL(url).search));
  };
  // 何もせずに時間だけ進める。
  pass = (ms) => this.clock.settle(new Promise((r) => this.clock.setTimeout(r, ms)));

  caches = {
    open: async (name) => { if (!this.stores.has(name)) this.stores.set(name, new FakeCache(this.network, this.clock)); return this.stores.get(name); },
    keys: async () => [...this.stores.keys()],
    delete: async (name) => this.stores.delete(name),
    match: async (request, options) => {
      for (const store of this.stores.values()) { const hit = await store.match(request, options); if (hit) return hit; }
      return undefined;
    }
  };

  worker(source) {
    const listeners = {}, state = { source, skipped: false };
    const self = { location: { origin: new URL(SITE).origin }, registration: { scope: SITE }, clients: { claim: async () => {} },
      skipWaiting: async () => { state.skipped = true; }, addEventListener: (type, fn) => { listeners[type] = fn; } };
    vm.runInNewContext(source, { self, caches: this.caches, fetch: (request, init) => this.network(request, init), URL, Request, Response, Headers,
      setTimeout: this.clock.setTimeout, clearTimeout: this.clock.clearTimeout, console: { warn() {} } }, { filename: "sw.js" });
    return Object.assign(state, { listeners });
  }

  async dispatch(worker, type, extra = {}) {
    const work = []; let answer;
    worker.listeners[type]({ ...extra, waitUntil: (p) => work.push(p), respondWith: (p) => { answer = Promise.resolve(p); } });
    if (answer) answer.catch(() => {});
    const drain = async () => { for (let i = 0; i < work.length; i++) await work[i]; };
    return { answer, drain };
  }

  // ブラウザの更新の決まり：中身が違えば取り込み、取り込みが失敗したら今の物を使い続ける。
  async update() {
    if (!this.online || this.active?.source === this.site.source) return false;
    const worker = this.worker(this.site.source);
    for (const store of this.stores.values()) store.touched = false;
    try { await this.clock.settle((await this.dispatch(worker, "install")).drain()); } catch {
      // WebKitの実測：取り込みに失敗した保存は空になり、消して作り直すまで何も残らない。
      if (this.webkit) for (const store of this.stores.values()) if (store.touched) { store.entries.clear(); store.broken = true; }
      return false;
    }
    assert.ok(worker.skipped);
    const start = this.clock.now;
    await this.clock.settle((await this.dispatch(worker, "activate")).drain());
    this.switchMs = this.clock.now - start;
    this.active = worker;
    return true;
  }

  async get(url, { html = false, script = false, clientId, resultingClientId } = {}) {
    const request = Object.assign(new Request(new URL(url, SITE), { headers: html ? { Accept: "text/html" } : {} }), { noCors: script });
    if (!this.active) return this.clock.settle(this.network(request));
    const { answer, drain } = await this.dispatch(this.active, "fetch", { request, clientId, resultingClientId });
    const response = await this.clock.settle(answer ?? this.network(request));
    await this.clock.settle(drain());
    return response;
  }

  // 画面を開き、HTMLの版と、HTMLが読む部品の版を返す。
  async open(page) {
    const clientId = `page-${++this.clients}`, start = this.clock.now;
    const response = await this.get(page, { html: true, resultingClientId: clientId });
    const ms = this.clock.now - start, text = await response.text();
    const html = text.match(/data-release="([^"]+)"/)?.[1] ?? null, parts = new Map();
    for (const [, src] of text.matchAll(/<script src="([^"]+)"/g)) {
      const part = await this.get(src, { clientId }).catch(() => null);
      parts.set(src, part?.ok ? (await part.text()).split("|")[0] : "読めない");
    }
    return { clientId, status: response.status, text, html, parts, ms };
  }
  async expectSet(page, release, why, { plain = true } = {}) {
    const opened = await this.open(page);
    assert.equal(opened.html, release.version, `${why}：${page} のHTML`);
    for (const [src, content] of opened.parts) {
      if (plain || src.includes("?v=")) assert.ok(belongs(src, content, release), `${why}：${page} の ${src} が ${content}`);
    }
    return opened;
  }
}
const allPages = async (browser, release, why) => { for (const page of release.pages) await browser.expectSet(page, release, why); };
async function device(release, options) { const browser = new Browser(release, options); assert.equal(await browser.update(), true); return browser; }

// ---- 1. v485 からの更新 -----------------------------------------
{
  const phone = await device(v485);
  await phone.get(TONE); await phone.get(SAMPLE + "BD0000.WAV");
  (await phone.caches.open("chill-pwa-v9"));
  (await phone.caches.open("music-practice:v61"));
  (await phone.caches.open("hazama-fm-v470-static"));
  phone.site = current;
  // 公開の直後に開く：通信で届いた新しい画面と、その部品。
  await phone.expectSet("band-room.html?song=hey", current, "v485のまま新しい画面を開いた時", { plain: false });
  assert.equal(await phone.update(), true, "全部届いたら新しい版へ替わる");
  phone.online = false;
  await allPages(phone, current, "更新の直後に圏外");
  assert.equal((await phone.get(TONE)).ok, true, "Tone.jsは更新の後も圏外で使える");
  assert.equal((await phone.get(SAMPLE + "BD0000.WAV")).ok, true, "一度鳴らした外部の音は、v485の保存から引き継ぐ");
  assert.deepEqual([...phone.stores.keys()].filter((name) => /^(?:chill|music-practice)/.test(name)), ["chill-pwa-v9", "music-practice:v61"], "ほかのアプリの保存には触らない");
  assert.ok(!phone.stores.has("hazama-fm-v470-static"), "古い版は片付ける");
}

const SIX = ["band-room.js", "band-room.css", "audio/band-album.mjs", "audio/premix-player.mjs", "presets/bands.json", "fm.js"];
const interruptions = {
  "6件が503": (url) => SIX.includes(bare(url.slice(SITE.length))) ? { status: 503 } : {},
  "途中で切断": (_, count) => count > 70 ? { fail: true } : {},
  "HTMLだけ届かない": (url) => bare(url).endsWith(".html") ? { fail: true } : {}
};
for (const webkit of [false, true]) for (const [kind, rule] of Object.entries(interruptions)) {
  const name = webkit ? `${kind}（iPhone）` : kind;
  const phone = await device(v485, { webkit });
  phone.site = current; phone.log = []; phone.rule = rule;
  assert.equal(await phone.update(), false, `${name}：欠けたら替わらない`);
  phone.online = false;
  await allPages(phone, v485, `${name}の後に圏外`);
  phone.online = true; phone.rule = () => ({}); phone.log = [];
  assert.equal(await phone.update(), true, `${name}：電波が戻ったら更新できる`);
  assert.ok(phone.stores.get("hazama-fm-parts").entries.has(TONE), `${name}：Tone.jsも保存できている`);
  if (name === "6件が503") {
    const again = phone.log.filter((url) => url.includes("?v=") && !/(?:icons|manifest)/.test(url));
    assert.deepEqual(again.map((url) => bare(url.slice(SITE.length))).sort(), SIX.filter((file) => file !== "presets/bands.json").sort(), "届いていた版つきの部品は取り直さない");
  }
  phone.online = false;
  await allPages(phone, current, `${name}から直った後の圏外`);
}
{
  // 絵・説明書・外部の部品が届かないだけなら、更新は止めない。
  const phone = await device(v485);
  phone.site = current;
  phone.rule = (url) => /icons\/|assets\/|unpkg|BAND-ROOM-MANUAL/.test(url) ? { fail: true } : {};
  assert.equal(await phone.update(), true, "無くても動く物では更新を止めない");
  phone.online = false;
  await allPages(phone, current, "絵とTone.jsが届かなかった更新の後");
}

// 切り替えの間は、どの画面の通信もPWAの手前で止まる。通信の終わりを待ってはいけない。
for (const [name, slow] of Object.entries({ "Tone.jsの本文": /unpkg/, "絵と説明書の本文": /icons\/|assets\/|docs\// })) {
  const phone = await device(v485);
  const tone = await phone.get(TONE, { script: true });
  assert.equal(tone.type, "opaque");
  phone.site = current; phone.rule = (url) => slow.test(url) && !url.includes("lyrics") ? { stall: 45000 } : {};
  const start = phone.clock.now;
  assert.equal(await phone.update(), true, `${name}が途中で止まっても更新できる`);
  assert.ok(phone.switchMs < 100, `${name}が途中で止まっても、切り替えは待たない（${phone.switchMs}ms）`);
  assert.ok(phone.clock.now - start < 10000, `${name}が途中で止まっても、更新は10秒以内に終わる`);
  phone.rule = (url) => slow.test(url) ? { stall: 45000 } : { delay: 9000 };
  for (const page of current.pages) assert.ok((await phone.expectSet(page, current, `${name}が止まった更新の直後`)).ms <= 2700, `${name}：${page} は約2.5秒で出る`);
  phone.online = false;
  assert.match(await (await phone.get(TONE, { script: true })).text(), /tone/, `${name}が止まった後も、v485で使っていたTone.jsが圏外で使える`);
}
{
  // v485から引き継いだTone.jsは、正しい物か確かめられない。次に使う時に取り直す。
  const phone = await device(v485), parts = () => phone.stores.get("hazama-fm-parts").entries;
  await phone.get(TONE, { script: true });
  phone.site = current; phone.rule = (url) => url === TONE ? { fail: true } : {};
  await phone.update();
  assert.equal(parts().get(TONE).response.type, "opaque");
  phone.rule = () => ({});
  await phone.get(TONE, { script: true });
  assert.equal(parts().get(TONE).response.ok, true, "使いながら、確かめられる物へ入れ替える");
}
{
  // 上限の8秒を過ぎてから届いたTone.jsも、切り替えの後で保存する。
  const phone = await device(v485), parts = () => phone.stores.get("hazama-fm-parts").entries;
  phone.site = current; phone.rule = (url) => url === TONE ? { stall: 12000 } : {};
  await phone.update();
  assert.ok(!parts().has(TONE));
  await phone.pass(6000);
  assert.ok(parts().has(TONE), "遅れて届いたTone.jsも残す");
}
{
  // 引き継ぐ音が多くて片付けが長引く端末でも、画面を先に通し、続きは裏で終える。
  const phone = await device(v485);
  for (let i = 0; i < 40; i++) await phone.get(`${SAMPLE}${i}.wav`);
  const parts = await phone.caches.open("hazama-fm-parts");
  await parts.put("https://cdn.jsdelivr.net/npm/@tonejs/x", new Response("x")); // 空だと作り直される
  parts.slow = 200;
  phone.site = current;
  await phone.update();
  assert.ok(phone.switchMs <= 1600, `片付けが長引いても、切り替えは約1.5秒まで（${phone.switchMs}ms）`);
  assert.ok(phone.stores.has("hazama-fm-v485-runtime"), "引き継ぎが終わるまで、元の音は消さない");
  await phone.pass(12000);
  assert.ok(!phone.stores.has("hazama-fm-v485-runtime"));
  phone.online = false;
  assert.equal((await phone.get(SAMPLE + "39.wav")).ok, true, "続きの音も引き継ぐ");
}

// ---- 2. これからの更新（この版 → 次の版） ------------------------------
{
  const phone = await device(current);
  phone.site = next; phone.rule = (url) => url.includes("premix-preview") ? { status: 503 } : {};
  // 取り込みが失敗している間に、通信で新しいHTMLを開く。
  const opened = await phone.open("band-room.html");
  assert.equal(opened.html, next.version);
  assert.equal(await phone.update(), false);
  phone.online = false;
  await allPages(phone, current, "新しいHTMLを見た後の圏外でも、前の版の組が残る");

  phone.online = true; phone.rule = () => ({});
  await allPages(phone, next, "通信で開いた新しい画面には、版番号のない部品も新しい物");
  const later = current.files.find((file) => file.startsWith("audio/premix-preview.mjs"));
  assert.equal(await phone.update(), true);
  assert.ok(belongs(later, (await (await phone.get(later)).text()).split("|")[0], current), "開いたままの前の画面が後から読む部品も、前の版で返る");
  phone.online = false;
  await allPages(phone, next, "次の版の直後に圏外");
}

// ---- 3. 弱い電波 --------------------------------------------------
{
  const phone = await device(current);
  for (const [name, rule] of Object.entries({ "返事が8秒遅れる": { delay: 8000 }, "本文が途中で止まる": { stall: 8000 } })) {
    phone.site = next; phone.rule = (url) => current.pages.includes(pageOf(url)) ? rule : {};
    for (const page of ["listen.html", "band-room?song=hey", "fm", ""]) {
      const opened = await phone.expectSet(page, current, name);
      assert.ok(opened.ms >= 2400 && opened.ms <= 2700, `${name}：${page} は約2.5秒で保存済みを出す（${opened.ms}ms）`);
    }
  }
  phone.rule = () => ({ delay: 1500 });
  assert.equal((await phone.open("listen.html")).html, next.version, "2.5秒より早く届けば新しい画面を出す");
  phone.rule = () => ({ status: 503 });
  await phone.expectSet("listen.html", current, "配信側が503の時");
  const first = await phone.open("practice/index.html");
  assert.equal(first.status, 503, "保存のない画面の503は、そのまま返す");
  phone.rule = () => ({ delay: 9000 });
  const waited = await phone.open("practice/index.html");
  assert.match(waited.text, /practice/); assert.ok(waited.ms >= 9000, "保存が無い画面は通信を待つ");
  phone.online = false; phone.rule = () => ({});
  assert.match((await phone.open("practice/index.html")).text, /practice/, "一覧にない画面も、一度開けば圏外で開ける");
  const dead = await phone.open("experiments/none.html?a=1&b=2");
  assert.equal(dead.status, 503);
  assert.deepEqual([...dead.text.matchAll(/<a href="([^"]+)">([^<]+)/g)].map((m) => [m[1].replaceAll("&amp;", "&"), m[2]]),
    [[SITE + "listen.html", "← 音を選ぶ"], [SITE + "experiments/none.html?a=1&b=2", "もう一度試す"]], "圏外の行き止まりに、帰り道とやり直しがある");
}

{
  // 保存の仕組みそのものが使えない端末でも、電波があれば開ける。
  const phone = await device(current);
  phone.caches.open = async () => { throw new DOMException("quota", "QuotaExceededError"); };
  await allPages(phone, current, "保存が使えない端末");
  assert.equal((await phone.get(TONE)).ok, true);
}

// ---- 4. 外部の部品 ------------------------------------------------
{
  const phone = await device(current);
  const parts = () => [...phone.stores.get("hazama-fm-parts").entries.keys()];
  assert.ok(parts().includes(TONE), "Tone.jsは準備の時に保存する");
  phone.rule = (url) => url.includes("broken") ? { status: 503 } : {};
  await phone.get(SAMPLE + "broken.wav");
  assert.ok(!parts().some((url) => url.includes("broken")), "失敗した返事は残さない（版を替えても消えない保存のため）");
  for (let i = 0; i < 300; i++) await phone.get(`${SAMPLE}${i}.wav`);
  const limit = Number(currentSource.match(/const PARTS_LIMIT = (\d+)/)[1]);
  assert.ok(parts().length <= limit && parts().includes(TONE) && parts().includes(SAMPLE + "299.wav"), `上限${limit}件を超えたら古い音から消し、Tone.jsは残す（${parts().length}件）`);
  const catalog = JSON.parse(read("presets/online-samples-catalog.json"));
  const all = [...catalog.kits, ...catalog.instruments].reduce((sum, entry) => sum + Object.values(entry).filter((v) => v && typeof v === "object").reduce((n, v) => n + Object.keys(v).length, 0), 0);
  assert.ok(limit > all + 20, `上限${limit}件に、アプリが使う外部の音（約${all}件）が収まる`);
  phone.site = next; await phone.update(); phone.online = false;
  assert.equal((await phone.get(SAMPLE + "299.wav")).ok, true, "次の更新でも残る");
}

// ---- 5. 開いた画面への案内 -----------------------------------------
{
  const ask = async (worker, release, page) => new Promise((done) => worker.listeners.message({
    data: { type: "RELEASE_CHECK", files: refsIn(release.html.get(page)).map((ref) => SITE + ref).concat("https://unpkg.com/x.js?v=1", SITE + "unlisted.js?v=9") },
    ports: [{ postMessage: done }] }));
  const phone = await device(next);
  assert.deepEqual({ ...await ask(phone.active, next, "band-room.html") }, { version: next.version, current: true }, "もう新しい画面");
  assert.equal((await ask(phone.active, current, "band-room.html")).current, false, "前の版の画面");
  assert.equal((await ask(phone.active, current, "index.html")).current, true, "部品の変わらない画面には案内しない");
  assert.equal((await ask((await device(current)).active, next, "band-room.html")).current, true, "画面の方がPWAより新しい時も案内しない");
}

// ---- 6. 一覧そのもの ------------------------------------------------
// 必須の1件が404だと、更新は永久に止まる。大文字小文字まで同じ実物があるかを見る（公開先は区別する）。
const exact = (path) => path.split("/").reduce((dir, name) => dir && readdirSync(dir).includes(name) ? resolve(dir, name) : null, ROOT);
assert.equal(new Set(current.files).size, current.files.length, "一覧に同じ行が2つある");
for (const file of current.files) assert.ok(exact(bare(file)), `一覧にあるのに実物がない: ${file}`);
for (const page of current.pages) for (const ref of refsIn(read(page))) assert.ok(current.files.includes(ref), `${page} が読む ${ref} が一覧にない（更新が止まる）`);
// 版つきの部品が読む版つきの部品も、一覧にないと圏外で欠ける。
for (const file of current.files.filter((file) => /\.(?:js|mjs)\?v=/.test(file))) {
  for (const [, ref] of read(bare(file)).matchAll(/["'](\.{1,2}\/[\w./-]+\?v=[\w-]+)["']/g)) {
    const target = new URL(ref, SITE + bare(file)).href.slice(SITE.length);
    if (existsSync(resolve(ROOT, bare(target)))) assert.ok(current.files.includes(target), `${file} が読む ${target} が一覧にない`);
  }
}

console.log(`PWA更新の検査: v485 → ${current.version} → 次の版。切断・503・遅い返事・圏外・外部の部品（${current.files.length}件の一覧）すべて同じ版の組`);
