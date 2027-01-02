// Hazama FM の再生・停止・エナジー・中断を、画面も音も出さずに動かして確かめる。
// fm.js と audio/playback-guard.js を偽の時計で実行し、engine.js へ渡る値と順番を見る。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const SOURCES = ["audio/playback-guard.js", "fm.js"].map((file) => [file, readFileSync(file, "utf8")]);
const GENRES = ["any", "ambient", "techno", "lofi", "jazz", "funk", "piano"];
const modeFor = (energy) => (energy < 34 ? "ambient" : energy < 68 ? "lofi" : "techno");
const settle = async () => { for (let i = 0; i < 40; i += 1) await Promise.resolve(); };

class FakeElement extends EventTarget {
  constructor(id = "", dataset = {}) {
    super();
    Object.assign(this, { id, dataset, attributes: {}, children: [], style: {}, value: "", textContent: "", hidden: false });
    const classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      toggle: (name, on = !classes.has(name)) => (on ? classes.add(name) : classes.delete(name)),
      contains: (name) => classes.has(name)
    };
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; }
  append(...nodes) { this.children.push(...nodes); }
  appendChild(node) { this.children.push(node); return node; }
  replaceChildren(...nodes) { this.children = nodes; }
  closest() { return this; }
  querySelector() { return null; }
  querySelectorAll(selector) {
    const key = /data-([a-z]+)/.exec(selector)?.[1];
    return this.children.filter((child) => child.dataset[key]);
  }
}

// 1画面ぶんの環境。時計は advance() でだけ進む。requestAnimationFrame は動かない
// （画面を隠した時と同じ）ので、これに頼ると停止も開始も終わらない。
async function openFm({ startDelay = 0, engineArrives = true } = {}) {
  let now = 1000;
  let timerId = 0;
  const timers = new Map();
  const schedule = (callback, ms = 0, every = 0) => {
    timers.set(++timerId, { callback, at: now + Math.max(0, ms), every });
    return timerId;
  };
  const wait = (ms) => new Promise((resolve) => schedule(resolve, ms));
  async function advance(ms) {
    const until = now + ms;
    for (;;) {
      await settle();
      const due = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [id, timer] = due;
      now = Math.max(now, timer.at);
      if (timer.every) timer.at = now + timer.every; else timers.delete(id);
      timer.callback();
    }
    now = until;
    await settle();
  }

  const elements = new Map();
  const byId = (id) => {
    if (!elements.has(id)) elements.set(id, new FakeElement(id));
    return elements.get(id);
  };
  const group = (id, key, values, pressed) => {
    byId(id).children = values.map((value) => {
      const button = new FakeElement("", { [key]: value });
      button.setAttribute("aria-pressed", value === pressed ? "true" : "false");
      // 本物では親へ届く。closest() は押されたボタンを返す。
      button.addEventListener("click", () => {
        const event = new Event("click");
        Object.defineProperty(event, "target", { value: button });
        byId(id).dispatchEvent(event);
      });
      return button;
    });
  };
  group("fm-energy", "energy", ["low", "mid", "high"], "mid");
  group("fm-genre", "genre", GENRES, "any");
  group("fm-dj-set", "djset", ["focus-30", "drive-30", "night-30"], "");
  byId("output_level").value = "88";
  byId("auto_toggle").checked = true;

  const context = new EventTarget();
  Object.assign(context, { state: "running", resume: async () => { context.state = "running"; } });
  const log = { starts: 0, stops: 0, baseline: undefined, modeAtStart: null, energyAtStart: null, flavor: [], trims: [], locks: 0 };
  const audioSession = { type: "auto" };
  const document = new EventTarget();
  Object.assign(document, {
    readyState: "complete", visibilityState: "visible", title: "Hazama FM",
    body: new FakeElement("", { page: "fm" }),
    getElementById: byId,
    createElement: () => new FakeElement(),
    querySelector(selector) {
      const match = /^#([\w-]+) button\[(aria-pressed|data-(\w+))="([^"]+)"\]/.exec(selector);
      if (!match) return null;
      return byId(match[1]).children.find((child) => (
        match[2] === "aria-pressed" ? child.attributes["aria-pressed"] === match[4] : child.dataset[match[3]] === match[4]
      )) || null;
    }
  });
  const flavor = {
    state: { genre: "any", started: false },
    setGenre(name) { this.state.genre = name; log.flavor.push(name); },
    start() { this.state.started = true; },
    stop() { this.state.started = false; },
    setEnergyTrim(value) { log.trims.push(value); }
  };
  const sandbox = new EventTarget();
  Object.assign(sandbox, {
    console: { log() {}, warn() {}, error() {} },
    document, Event, CustomEvent, EventTarget, URL, URLSearchParams,
    navigator: {
      audioSession,
      wakeLock: { request: async () => {
        log.locks += 1;
        const lock = new EventTarget();
        lock.release = async () => { log.locks -= 1; };
        return lock;
      } }
    },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    location: { search: "", href: "https://example.test/fm.html" },
    fetch: async () => { throw new Error("offline"); },
    performance: { now: () => now },
    Date: class extends Date { static now() { return now; } },
    setTimeout: (callback, ms) => schedule(callback, ms),
    setInterval: (callback, ms) => schedule(callback, ms, ms),
    clearTimeout: (id) => timers.delete(id),
    clearInterval: (id) => timers.delete(id),
    requestAnimationFrame: () => 1,
    cancelAnimationFrame() {},
    GenreFlavor: flavor,
    setMusicGenreSectionBaseline: (faders) => { log.baseline = faders; },
    Tone: {
      start: async () => {},
      getContext: () => ({ rawContext: context }),
      getDestination: () => ({ volume: { value: 0 } }),
      Transport: { bpm: { value: 80, rampTo(value) { this.value = value; } }, clear() {}, scheduleOnce: () => 1 }
    },
    async startPlayback() {
      log.starts += 1;
      log.modeAtStart = vm.runInContext("EngineParams.mode", sandbox);
      log.energyAtStart = vm.runInContext("UCM_CUR.energy", sandbox);
      if (startDelay) await wait(startDelay);
      vm.runInContext("isPlaying = true", sandbox);
      return true;
    },
    stopPlayback() {
      log.stops += 1;
      vm.runInContext("isPlaying = false", sandbox);
    }
  });
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  // Tone.js が届かないと、engine.js は途中で止まり、後ろの変数は触れなくなる。
  if (!engineArrives) assert.throws(() => vm.runInContext(`throw new Error("Tone is not defined"); const MODE_LAYERS = {};`, sandbox));
  else vm.runInContext(`
    let isPlaying = false;
    const UCM_CUR = { energy: 40 }, UCM_TARGET = { energy: 40 };
    const EngineParams = { mode: "lofi" }, BarCounter = { pendingMode: "lofi" };
    const MODE_LAYERS = {};
    const HAZAMA_FM_ENGINE_MIX_DEFAULT = { drumBus: 0.8, bassBus: 0.66, padBus: 0.84 };
    const HAZAMA_FM_ENGINE_MIXES = { any: {}, jazz: { padBus: 0.22 } };
    function resolveMode() { return UCM_CUR.energy < 34 ? "ambient" : UCM_CUR.energy < 68 ? "lofi" : "techno"; }
    function applyModeChangeHooks() {}
    function crossfadeOutOtherModes() {}
    const MicFollowState = { enabled: false, pending: false };
    function updateMicFollowButton() {}
    function setMicState(state) { Object.assign(MicFollowState, state); updateMicFollowButton(); }
  `, sandbox);
  for (const [file, source] of SOURCES) vm.runInContext(source, sandbox, { filename: file });
  await settle();

  const press = (selector, value) => {
    const target = value === undefined ? byId(selector) : byId(selector).children.find((child) => Object.values(child.dataset).includes(value));
    target.dispatchEvent(new Event("click"));
  };
  return {
    advance, press, byId, context, log, audioSession, flavor,
    level: () => Number(byId("output_level").value),
    playing: () => vm.runInContext("isPlaying", sandbox),
    mic: (state) => sandbox.setMicState(state),
    engineMix: (genre) => vm.runInContext(`({ ...HAZAMA_FM_ENGINE_MIXES.${genre} })`, sandbox),
    hide(hidden) {
      document.visibilityState = hidden ? "hidden" : "visible";
      document.dispatchEvent(new Event("visibilitychange"));
    }
  };
}

const play = async (fm, ms = 5000) => { fm.press("fm_play"); await fm.advance(ms); };

// 1. 画面を隠していても、音量は上がりきり、停止は1秒以内に終わる。
{
  const fm = await openFm();
  await play(fm, 500);
  fm.hide(true);
  await fm.advance(5000);
  assert.equal(fm.level(), 88, "画面を隠しても音量は目標まで上がる");
  assert.equal(fm.flavor.state.started, true, "ジャンルの音は engine と一緒に始まる");
  fm.press("fm_play");
  await fm.advance(1000);
  assert.equal(fm.playing(), false, "隠れている時の停止は1秒以内に終わる");
  assert.equal(fm.log.locks, 0, "止めたら画面の点灯を必ず放す");
}

// 2. STOP の直後に画面を消しても、そこで止まる。
{
  const fm = await openFm();
  await play(fm);
  fm.press("fm_play");
  await fm.advance(300);
  assert.equal(fm.playing(), true, "見えている時はゆっくり下げる");
  fm.hide(true);
  await fm.advance(50);
  assert.equal(fm.playing(), false, "下げている途中で隠れたら、すぐ止める");
}

// 3. 準備中でも止められ、あとから鳴り出さない。二度押しでは止まらない。
{
  const fm = await openFm({ startDelay: 2000 });
  fm.press("fm_play");
  await fm.advance(200);
  fm.press("fm_play");
  await fm.advance(300);
  assert.equal(fm.byId("fm_play").dataset.state, "starting", "0.4秒以内の二度押しは無視する");
  fm.press("fm_play");
  await fm.advance(6000);
  assert.equal(fm.playing(), false, "準備中に止めたら、後から鳴り出さない");
  assert.equal(fm.byId("fm_play").dataset.state, "idle");
}

// 4. 止めている途中の START は1回だけ覚え、止まった後に一度だけ始まる。
{
  const fm = await openFm();
  await play(fm);
  fm.press("fm_play");
  await fm.advance(300);
  fm.press("fm_play");
  fm.press("fm_play");
  await fm.advance(8000);
  assert.equal(fm.playing(), true);
  assert.equal(fm.log.starts, 2, "二重に始めない");
}

// 5. ジャンルを続けて押しても、音量は元の大きさへ戻る。
{
  const fm = await openFm();
  await play(fm);
  for (const genre of ["jazz", "funk", "piano", "techno", "lofi"]) {
    fm.press("fm-genre", genre);
    await fm.advance(500);
  }
  await fm.advance(5000);
  assert.equal(fm.level(), 88, "連打しても音量が下がったままにならない");
}

// 6. START の時点で、選んだジャンルのモードになっている。エナジーは帯をまたがない。
for (const genre of GENRES) {
  const energies = [];
  for (const energy of ["low", "mid", "high"]) {
    const fm = await openFm();
    fm.press("fm-genre", genre);
    fm.press("fm-energy", energy);
    await play(fm, 1000);
    assert.equal(fm.log.modeAtStart, modeFor(fm.log.energyAtStart), `${genre}/${energy}: 鳴る前にモードが決まっている`);
    if (genre === "any" && energy === "mid") {
      assert.equal(fm.log.baseline, null, "ANY の mid は自動の展開に任せる");
      assert.equal(fm.log.modeAtStart, "ambient", "ANY も静かな場面から始まる");
      continue;
    }
    assert.equal(fm.log.baseline.energy, fm.log.energyAtStart, `${genre}/${energy}: engine の戻り先にもエナジーが入る`);
    assert.equal(fm.byId("auto_toggle").checked, false);
    if (genre !== "any") energies.push(fm.log.energyAtStart);
  }
  if (genre === "any") continue;
  assert.equal(new Set(energies.map(modeFor)).size, 1, `${genre}: エナジーで別のモードへ変わらない`);
  assert.ok(energies[0] <= energies[1] && energies[1] < energies[2], `${genre}: low から high へ上がる`);
}

// 7. 再生中のエナジーは、戻り先の値と、拍・低音・ジャンル層の大きさへ同時に効く。
{
  const fm = await openFm();
  fm.press("fm-genre", "jazz");
  await play(fm);
  const levels = {};
  for (const energy of ["low", "mid", "high", "mid"]) {
    fm.press("fm-energy", energy);
    await fm.advance(200);
    levels[energy] = { baseline: fm.log.baseline.energy, trim: fm.log.trims.at(-1), ...fm.engineMix("jazz") };
  }
  for (const key of ["drumBus", "bassBus", "padBus", "trim"]) {
    assert.ok(levels.low[key] < levels.mid[key] && levels.mid[key] < levels.high[key], `${key} が low < mid < high になる`);
  }
  assert.equal(levels.mid.drumBus, 0.8, "mid は元のバランスへ戻る");
  assert.ok(levels.low.baseline < levels.high.baseline);
}

// 8. 30分セットは、止まっている時に押せばそのまま鳴る。もう一度押すと解除だけする。
{
  const fm = await openFm();
  fm.press("fm-dj-set", "night-30");
  await fm.advance(3000);
  assert.equal(fm.playing(), true, "セットを押したら鳴る");
  assert.equal(fm.byId("fm-genre").children.find((button) => button.dataset.genre === "jazz").attributes["aria-pressed"], "true");
  fm.press("fm-dj-set", "night-30");
  await fm.advance(3000);
  assert.equal(fm.playing(), true, "セットの解除で音は止めない");
  assert.ok(fm.byId("fm-dj-set").children.every((button) => button.attributes["aria-pressed"] === "false"));
}

// 9. 音が切れたら「再生中」をやめ、勝手には鳴らさず、次に押せば必ず戻る。
{
  const fm = await openFm();
  await play(fm);
  assert.equal(fm.audioSession.type, "playback");
  const change = (state) => { fm.context.state = state; fm.context.dispatchEvent(new Event("statechange")); };
  change("interrupted");
  await fm.advance(300);
  change("running");
  await fm.advance(3000);
  assert.equal(fm.playing(), true, "一瞬の途切れでは止めない");
  change("interrupted");
  await fm.advance(3000);
  assert.equal(fm.playing(), false, "中断したら再生中をやめる");
  assert.equal(fm.byId("fm_play").dataset.state, "idle");
  assert.equal(fm.byId("fm-notice").hidden, false, "止まった事を1行で伝える");
  assert.equal(fm.audioSession.type, "auto", "消音スイッチの扱いを元へ戻す");
  assert.equal(fm.log.locks, 0);
  change("running");
  fm.hide(true);
  fm.hide(false);
  await fm.advance(5000);
  assert.equal(fm.playing(), false, "電話が終わっても勝手に鳴らさない");
  await play(fm);
  assert.equal(fm.playing(), true, "次に押したら戻る");
  assert.equal(fm.level(), 88);
}

// 10. 隠れている間に切れていて、知らせが来なかった時も、戻った画面が無音の「再生中」にならない。
{
  const fm = await openFm();
  await play(fm);
  fm.hide(true);
  fm.context.state = "suspended";
  fm.hide(false);
  await fm.advance(1500);
  assert.equal(fm.playing(), false);
  assert.equal(fm.byId("fm_play").dataset.state, "idle");
}

// 11. マイクの間だけ録音できる扱いにし、切ったら再生の扱いへ、止めたら元へ戻す。
{
  const fm = await openFm();
  await play(fm);
  fm.mic({ pending: true });
  assert.equal(fm.audioSession.type, "play-and-record", "許可を求める前に切り替える");
  fm.mic({ pending: false, enabled: true });
  assert.equal(fm.audioSession.type, "play-and-record");
  fm.mic({ enabled: false });
  assert.equal(fm.audioSession.type, "playback");
  await play(fm);
  assert.equal(fm.audioSession.type, "auto");
  fm.mic({ pending: true });
  fm.mic({ pending: false });
  assert.equal(fm.audioSession.type, "auto", "止まっている時の許可の取り消しでも元へ戻る");
}

// 12. 音の部品が届かない時は、押しても何も起きない START を見せない。
{
  const fm = await openFm({ engineArrives: false });
  assert.equal(fm.byId("fm_play").dataset.state, "unavailable");
  assert.equal(fm.byId("fm_play").disabled, false, "開き直すために押せる");
  assert.equal(fm.byId("fm-notice").hidden, false);
  const ready = await openFm();
  assert.equal(ready.byId("fm_play").dataset.state, "idle", "そろったら押せる");
}

console.log("Hazama FM playback checks passed: hidden stop, start order, energy bands, DJ sets, interruptions, microphone and missing audio");
