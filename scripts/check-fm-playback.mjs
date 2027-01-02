// Hazama FM の再生・停止・エナジー・中断を、画面も音も出さずに動かして確かめる。
// fm.js と共用の部品を偽の時計で実行し、engine.js へ渡る値と順番を見る。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { FakeElement, createClock, settle } from "./fixtures/fake-page.mjs";

const SOURCES = ["audio/engine-start.js", "audio/playback-guard.js", "fm.js"].map((file) => [file, readFileSync(file, "utf8")]);
const GENRES = ["any", "ambient", "techno", "lofi", "jazz", "funk", "piano"];
const modeFor = (energy) => (energy < 34 ? "ambient" : energy < 68 ? "lofi" : "techno");
// 1画面ぶんの環境。時計は advance() でだけ進む。requestAnimationFrame は動かない
// （画面を隠した時と同じ）ので、これに頼ると停止も開始も終わらない。
async function openFm({ startDelay = 0, engineArrives = true } = {}) {
  const { advance, stall, wait, globals } = createClock();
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
  const media = {};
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
      mediaSession: { setActionHandler: (action, handler) => { media[action] = handler; } },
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
    ...globals,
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
    // engine.js は、止まっている間も約0.2秒ごとにこの値へ音量を寄せる。
    engineOutputGainTarget: () => Number(byId("output_level").value) / 50,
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
  `, sandbox);
  for (const [file, source] of SOURCES) vm.runInContext(source, sandbox, { filename: file });
  await settle();

  const press = (selector, value) => {
    const target = value === undefined ? byId(selector) : byId(selector).children.find((child) => Object.values(child.dataset).includes(value));
    target.dispatchEvent(new Event("click"));
  };
  return {
    advance, stall, press, byId, context, log, audioSession, flavor, media,
    level: () => Number(byId("output_level").value),
    engineLevel: () => sandbox.engineOutputGainTarget(),
    playing: () => vm.runInContext("isPlaying", sandbox),
    // engine.js の知らせ。鳴っている間だけ届く。
    scene(active, next) {
      sandbox.SectionState = { started: true, name: "submerge" };
      sandbox.dispatchEvent(new CustomEvent("music-runtime-state", { detail: { radioBrain: { active, next } } }));
    },
    texts: () => ["fm-now", "fm-section", "fm-next"].map((id) => byId(id).textContent),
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
  assert.ok(Number.isNaN(fm.engineLevel()), "先に並んだ打音が聞こえる大きさへ戻さない");
  fm.hide(false);
  await fm.advance(2000);
  await play(fm);
  assert.equal(fm.engineLevel(), 88 / 50, "次の START で戻る");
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

// 4. STOP を続けて押しても、また鳴り出さない。鳴っている時も準備中も、画面を消しても同じ。
//    押し終わって START の表示に戻ってから押せば始まる。
for (const preparing of [false, true]) for (const gap of [100, 200, 500, 1000]) for (const hide of [false, true]) {
  const fm = await openFm({ startDelay: preparing ? 10000 : 0 });
  await play(fm, preparing ? 500 : 5000);
  const begun = fm.log.starts;
  for (let i = 0; i < 5; i += 1) {
    fm.press("fm_play");
    assert.equal(fm.byId("fm_play").textContent, "止めています");
    await fm.advance(gap);
  }
  if (hide) fm.hide(true);
  await fm.advance(12000);
  assert.equal(fm.playing(), false, "止めたつもりの音が、また鳴り出さない");
  assert.equal(fm.log.starts, begun);
  assert.equal(fm.log.locks, 0);
  assert.equal(fm.byId("fm_play").textContent, "START");
  if (hide) fm.hide(false);
  await play(fm, 12000);
  assert.equal(fm.playing(), true, "STARTの表示に戻ってから押せば始まる");
}

// 4b. 止まって START に替わった瞬間の1回も、画面が固まって表示が替わり損ねている間の1回も、
//     「止めています」を見て押した物。鳴り出さない。
{
  const fm = await openFm();
  await play(fm);
  fm.press("fm_play");
  while (fm.byId("fm_play").textContent !== "START") await fm.advance(20);
  fm.press("fm_play");
  await fm.advance(5000);
  assert.equal(fm.log.starts, 1);
  await play(fm);
  assert.equal(fm.playing(), true);
  fm.press("fm_play");
  await fm.advance(3000);
  fm.press("fm_play");
  fm.stall(1500);
  assert.equal(fm.byId("fm_play").textContent, "止めています");
  fm.press("fm_play");
  await fm.advance(5000);
  assert.equal(fm.log.starts, 2);
  assert.equal(fm.byId("fm_play").textContent, "START");
}

// 5. 止めている途中に押した30分セットは1つだけ覚え、止まった後に一度だけ始まる。
//    丸いボタンを押せば取り消せる。
for (const cancel of [false, true]) {
  const fm = await openFm();
  fm.press("fm-dj-set", "night-30");
  await fm.advance(5000);
  fm.press("fm_play");
  await fm.advance(300);
  fm.press("fm-dj-set", "focus-30");
  fm.press("fm-dj-set", "night-30");      // いま止めているのと同じセットでも選び直せる
  if (cancel) fm.press("fm_play");
  await fm.advance(8000);
  assert.equal(fm.playing(), !cancel);
  assert.equal(fm.log.starts, cancel ? 1 : 2, "二重に始めない");
  const pressed = fm.byId("fm-dj-set").children.filter((button) => button.attributes["aria-pressed"] === "true");
  assert.deepEqual(pressed.map((button) => button.dataset.djset), cancel ? [] : ["night-30"]);
}

// 6. ジャンルを続けて押しても、音量は元の大きさへ戻る。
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

// 7. START の時点で、選んだジャンルのモードになっている。エナジーは帯をまたがない。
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

// 8. 再生中のエナジーは、戻り先の値と、拍・低音・ジャンル層の大きさへ同時に効く。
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

// 9. 30分セットは、止まっている時に押せばそのまま鳴る。もう一度押すと解除だけする。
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

// 10. 音が切れたら「再生中」をやめ、勝手には鳴らさず、次に押せば必ず戻る。
//     iPhoneの消音スイッチの扱い（audioSession）には、鳴らしている間も触らない。
{
  const fm = await openFm();
  await play(fm);
  assert.equal(fm.audioSession.type, "auto", "消音の時は鳴らさない決まり");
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

// 11. 隠れている間に切れていて、知らせが来なかった時も、戻った画面が無音の「再生中」にならない。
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

// 12. ロック画面の早送り・早戻しは、いつもの音量を動かす。止まっている間に押しても、
//     次の START が聞こえない大きさにならない。
{
  const fm = await openFm();
  await play(fm);
  await play(fm);
  assert.equal(fm.playing(), false);
  fm.media.seekforward();
  await play(fm, 1500);
  fm.media.seekforward();
  await fm.advance(5000);
  assert.equal(fm.level(), 98);
  fm.media.seekbackward();
  assert.equal(fm.level(), 93);
}

// 13. 番組と場面は鳴っている間だけ見せる。止めたら、開いた時の文へ戻す。
{
  const fm = await openFm();
  const idle = "考える時、つくる時の音";
  await play(fm);
  fm.scene("fieldStudy", "glassCoding");
  assert.deepEqual(fm.texts(), ["霞の作業部屋", "静かに沈んでいる", "次は「硝子の粒」"]);
  fm.scene("glassCoding", "voidRoom");      // 切り替わりの途中（0.2秒後に書く）で止める
  fm.hide(true);
  fm.press("fm_play");
  await fm.advance(1000);
  assert.deepEqual(fm.texts(), [idle, "", ""]);
}

// 14. 音の部品が届かない時は、押しても何も起きない START を見せない。
{
  const fm = await openFm({ engineArrives: false });
  assert.equal(fm.byId("fm_play").dataset.state, "unavailable");
  assert.equal(fm.byId("fm_play").disabled, false, "開き直すために押せる");
  assert.equal(fm.byId("fm-notice").hidden, false);
  const ready = await openFm();
  assert.equal(ready.byId("fm_play").dataset.state, "idle", "そろったら押せる");
}

// 15. テンポの坂で、次の拍の時刻を外さない（外すと拍が抜け、画面に英語のエラーが出る）。
// ほぼ平らな坂と、ちょうど坂の始まりの拍（端数の差でわずかに手前になる）が危ない。
// 元の式は Tone 14.8.49 の TickParam.getTimeOfTick の写し。
{
  const nearlyFlat = (drift) => {
    const before = { time: 5, ticks: 1000, value: 300 };
    const after = { time: 6.6, ticks: 1000 + 1.6 * (300 + drift / 2), value: 300 + drift, type: "linearRampToValueAtTime" };
    return {
      _events: { get: () => before, getAfter: () => after },
      _fromType: (value) => value,
      getValueAtTime: (time) => (time === before.time ? before.value : after.value),
      getTimeOfTick(tick) {
        const slope = (after.value - before.value) / (after.time - before.time);
        const root = Math.sqrt(before.value ** 2 - 2 * slope * (before.ticks - tick));
        const first = (-before.value + root) / slope;
        return (first > 0 ? first : (-before.value - root) / slope) + before.time;
      }
    };
  };
  for (const drift of [3e-13, -3e-13, 60, -60]) {
    const param = nearlyFlat(drift);
    const original = param.getTimeOfTick(1003);
    const originalAtEdge = param.getTimeOfTick(1000 - 1e-7);
    const sandbox = { Tone: { Transport: { bpm: { _param: param } } } };
    sandbox.window = sandbox;
    vm.runInNewContext(SOURCES[0][1], sandbox);
    sandbox.MusicEngineStart.steadyTempo();
    const slope = drift / 1.6;
    const time = param.getTimeOfTick(1003) - 5;
    assert.ok(Math.abs(300 * time + 0.5 * slope * time * time - 3) < 1e-9, `傾き ${drift} で3拍目の時刻が合う`);
    assert.ok(Math.abs(param.getTimeOfTick(1000 - 1e-7) - 5) < 1e-6, `傾き ${drift} で坂の始まりの拍が合う`);
    if (Math.abs(drift) > 1) assert.ok(Math.abs(originalAtEdge - 5) > 1, "元の式は坂の始まりで大きく外れる");
    if (Math.abs(drift) > 1) assert.ok(Math.abs(original - 5 - time) < 1e-9, "ふつうの坂では元の答えと同じ");
    else assert.ok(Math.abs(original) > 1e9, "元の式は大きく外れる");
  }
}

console.log("Hazama FM playback checks passed: hidden stop, start order, energy bands, DJ sets, interruptions, scene text, missing audio and steady tempo");
