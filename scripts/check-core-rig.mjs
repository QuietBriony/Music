// Core Rig を、画面も音も出さずに動かして確かめる。停止中のパッド、鳴り始めの音の種類、
// 準備中のSTOP、中断、部品が届かない時。画面の部品が core-rig.js の前提どおりに並んでいるかも見る。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { FakeElement, createClock, settle } from "./fixtures/fake-page.mjs";

const html = readFileSync("index.html", "utf8");
const SOURCES = ["audio/engine-start.js", "audio/playback-guard.js", "core-rig.js"].map((file) => [file, readFileSync(file, "utf8")]);
const FADERS = { energy: 40, wave: 40, mind: 50, creation: 50, void: 20, circle: 60, body: 50, resource: 60, observer: 50 };
const PADS = ["drift", "repeat", "punch", "void"];

async function openRig({ engineArrives = true, startWorks = true } = {}) {
  const { advance, wait, globals } = createClock();
  const elements = new Map();
  const byId = (id) => {
    if (!elements.has(id)) elements.set(id, Object.assign(new FakeElement(id), { options: [] }));
    return elements.get(id);
  };
  for (const [key, value] of Object.entries(FADERS)) byId("fader_" + key).value = String(value);
  byId("btn_start").textContent = "準備中";
  byId("btn_start").disabled = true;
  const pads = PADS.map((name) => Object.assign(new FakeElement("", { performancePad: name }), { contains(node) { return node === this; } }));
  const bands = ["ambient", "lofi", "techno"].map((mode) => new FakeElement("", { mode }));
  // 電話の最中は、音の仕組みが戻るまで resume の返事が来ない。
  const waiting = [];
  const resume = () => (context.state === "running" ? Promise.resolve() : new Promise((done) => waiting.push(done)));
  const context = Object.assign(new EventTarget(), { state: "running", resume });
  const log = { starts: [], hits: [], stops: 0, locks: 0, reloads: 0 };
  const audioSession = { type: "auto" };
  let under = null;                     // 指を離した所にある物
  const document = Object.assign(new EventTarget(), {
    readyState: "complete", visibilityState: "visible", body: new FakeElement(),
    getElementById: byId,
    querySelectorAll: (selector) => (selector.includes("performance-pad") ? pads : bands),
    elementFromPoint: () => under
  });
  const sandbox = Object.assign(new EventTarget(), {
    console: { log() {}, warn() {}, error() {} }, document, Event, EventTarget,
    MutationObserver: class { observe() {} },
    navigator: { audioSession, wakeLock: { request: async () => {
      log.locks += 1;
      return Object.assign(new EventTarget(), { release: async () => { log.locks -= 1; } });
    } } },
    location: { reload() { log.reloads += 1; } },
    ...globals,
    Tone: { start: resume, getContext: () => ({ rawContext: context }), Transport: { clear() {}, scheduleOnce: () => 1 } },
    async startPlayback() {
      await wait(200);
      if (!startWorks) return false;
      vm.runInContext("isPlaying = true", sandbox);
      log.starts.push(vm.runInContext("EngineParams.mode", sandbox));
      return true;
    },
    // engine.js は、止まっている間も約0.2秒ごとにこの値へ音量を寄せる。
    engineOutputGainTarget: () => 2.17,
    stopPlayback() { log.stops += 1; vm.runInContext("isPlaying = false", sandbox); },
    setPerformancePad(name, on) { log.hits.push([name, on, vm.runInContext("isPlaying", sandbox)]); }
  });
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  if (!engineArrives) assert.throws(() => vm.runInContext(`throw new Error("Tone is not defined"); const MODE_LAYERS = {};`, sandbox));
  else vm.runInContext(`
    let isPlaying = false;
    const UCM_CUR = ${JSON.stringify(FADERS)}, UCM_TARGET = { ...UCM_CUR };
    const EngineParams = { mode: "lofi" }, BarCounter = { pendingMode: null }, MODE_LAYERS = {};
    function resolveMode() { return UCM_CUR.energy < 34 ? "ambient" : UCM_CUR.energy < 68 ? "lofi" : "techno"; }
    function applyModeChangeHooks() {}
    function crossfadeOutOtherModes() {}
  `, sandbox);
  for (const [file, source] of SOURCES) vm.runInContext(source, sandbox, { filename: file });
  await settle();
  const pad = (name) => pads.find((item) => item.dataset.performancePad === name);
  return {
    advance, byId, context, log, audioSession, pad, bands,
    start: () => sandbox.startPlayback({ source: "start" }),
    stop: () => sandbox.stopPlayback({ source: "manual.stop" }),
    said: () => byId("core-state").textContent,
    volume: () => sandbox.engineOutputGainTarget(),
    change(state) {
      context.state = state;
      if (state === "running") waiting.splice(0).forEach((done) => done());
      context.dispatchEvent(new Event("statechange"));
    },
    playing: () => vm.runInContext("isPlaying", sandbox),
    setEnergy(value) { byId("fader_energy").value = String(value); },
    followEnergy(value) { vm.runInContext(`UCM_CUR.energy = ${value}`, sandbox); },
    // iPhoneの1タップ：pointerdown → touchend → click。
    tap(name, { slideOff = false } = {}) {
      const target = pad(name);
      target.dispatchEvent(new Event("pointerdown"));
      under = slideOff ? null : target;
      target.dispatchEvent(Object.assign(new Event("touchend"), { changedTouches: [{ clientX: 0, clientY: 0 }] }));
      if (!slideOff) target.dispatchEvent(Object.assign(new Event("click"), { detail: 1 }));
    },
    key(name) { pad(name).dispatchEvent(Object.assign(new Event("click"), { detail: 0 })); }
  };
}

// 1. 停止中のパッドは、1回だけ始めて、始まってから一打鳴らし、自分で離す。
{
  const rig = await openRig();
  rig.tap("punch");
  await rig.advance(300);
  assert.equal(rig.audioSession.type, "auto", "iPhoneが消音の時は鳴らさない決まりなので、扱いを替えない");
  assert.equal(rig.log.starts.length, 1, "touchend と click が両方来ても二重に始めない");
  assert.deepEqual(rig.log.hits, [["punch", true, true]], "音が出るようになってから一打");
  await rig.advance(1000);
  assert.deepEqual(rig.log.hits.at(-1), ["punch", false, true], "押しっぱなしにならない");
  // 鳴っている間の指は engine.js が長さどおりに扱う。ここで重ねて打たない。
  rig.tap("drift");
  await rig.advance(1000);
  assert.equal(rig.log.hits.length, 2);
  rig.key("void");
  await rig.advance(1000);
  assert.deepEqual(rig.log.hits.slice(2), [["void", true, true], ["void", false, true]], "キーボードでも一打鳴る");
}

// 2. 指を外へ滑らせて離したら始めない。始められなかった時は打たず、画面の点灯も残さない。
{
  const rig = await openRig();
  rig.tap("repeat", { slideOff: true });
  await rig.advance(1000);
  assert.equal(rig.log.starts.length, 0);
  const blocked = await openRig({ startWorks: false });
  blocked.tap("repeat");
  await blocked.advance(1000);
  assert.deepEqual(blocked.log.hits, []);
  assert.equal(blocked.log.locks, 0);
  assert.match(blocked.said(), /もう一度押して/);
}

// 3. 止まっている間に動かした ENERGY は、鳴り始めの音の種類に効く。鳴っている間は
//    engine.js が曲の区切りで替えるので、それまで行き先を見せる。
{
  const rig = await openRig();
  rig.setEnergy(80);
  rig.start();
  await rig.advance(500);
  assert.deepEqual(rig.log.starts, ["techno"]);
  rig.followEnergy(20);
  await rig.advance(600);
  const marked = (name) => rig.bands.filter((band) => band.classList.contains(name)).map((band) => band.dataset.mode);
  assert.deepEqual([marked("on"), marked("next")], [["techno"], ["ambient"]]);
}

// 4. 音が切れたら「再生中」をやめ、勝手には鳴らさず、次に押せば戻る。
{
  const rig = await openRig();
  rig.start();
  await rig.advance(1000);
  assert.equal(rig.log.locks, 1);
  rig.change("interrupted");
  await rig.advance(3000);
  assert.equal(rig.playing(), false);
  assert.equal(rig.log.locks, 0);
  assert.match(rig.said(), /途切れ/);
  rig.change("running");
  await rig.advance(5000);
  assert.equal(rig.playing(), false, "電話が終わっても勝手に鳴らさない");
  rig.start();
  await rig.advance(1000);
  assert.equal(rig.playing(), true);
  assert.equal(rig.said(), "再生中");
}

// 5. 準備中の STOP は効く。あとから鳴り出さない。続けて押し直したら、一度だけ始まる。
{
  const rig = await openRig();
  rig.start();
  await rig.advance(60);
  rig.stop();
  assert.match(rig.said(), /^停止中/, "止めた事がすぐ見える");
  await rig.advance(3000);
  assert.equal(rig.playing(), false, "止めたつもりの音が、後から鳴り出さない");
  assert.ok(Number.isNaN(rig.volume()), "先に並んだ打音も聞こえないよう、音量を下げたままにする");
  assert.equal(rig.log.locks, 0);
  rig.tap("punch");
  rig.stop();
  await rig.advance(3000);
  assert.deepEqual(rig.log.hits, [], "止めたパッドの一打も鳴らさない");
  const before = rig.log.starts.length;
  rig.start();
  rig.stop();
  rig.start();
  await rig.advance(3000);
  assert.equal(rig.playing(), true, "止めてすぐ押し直したら始まる");
  assert.equal(rig.volume(), 2.17, "STARTで音量が戻る");
  assert.equal(rig.log.starts.length, before + 1);
  assert.equal(rig.log.locks, 1);
}

// 6. 電話の最中に押した START は、8秒で諦めて知らせる。途中で STOP も押せる。
//    どちらも、電話が終わっても勝手に鳴らず、次に押せば戻る。
for (const stopEarly of [false, true]) {
  const rig = await openRig();
  rig.start();
  await rig.advance(1000);
  rig.change("interrupted");
  await rig.advance(3000);
  rig.start();
  await rig.advance(1000);
  assert.equal(rig.said(), "準備中");
  if (stopEarly) {
    rig.stop();
    assert.match(rig.said(), /^停止中/);
  } else {
    await rig.advance(8000);
    assert.match(rig.said(), /もう一度押して/, "準備中のまま待たせない");
  }
  rig.change("running");
  await rig.advance(5000);
  assert.equal(rig.playing(), false, "押さないのに鳴り出さない");
  assert.equal(rig.log.starts.length, 1);
  rig.tap("drift");
  await rig.advance(1000);
  assert.equal(rig.playing(), true, "次に押したら戻る");
}

// 7. 音の部品が届かない時は、押せば開き直せる。
{
  const rig = await openRig({ engineArrives: false });
  const start = rig.byId("btn_start");
  assert.deepEqual([start.textContent, start.disabled], ["開き直す", false]);
  start.dispatchEvent(new Event("click"));
  assert.equal(rig.log.reloads, 1);
}

// 8. つまみは全部、読み上げで名前と両端の意味が分かる。演奏する所はリンクより前。
for (const [tag, id] of html.matchAll(/<input type="range" id="([\w-]+)"[^>]*>/g)) {
  assert.match(tag, /aria-label="[^"]*[ぁ-んァ-ヶ一-龠][^"]*"/, `${id} に日本語の読み上げ名が要る`);
}
const order = ["fader_energy", "performance-pads", "fader_wave", "auto_toggle", "btn_packet_json", "hazama-fm-link"].map((id) => html.indexOf(`id="${id}"`));
assert.ok(order.every((at, index) => at > 0 && (index === 0 || at > order[index - 1])), "ENERGY、パッド、つまみ、AUTO、SYNC、リンクの順に並ぶ");
assert.ok(html.indexOf('href="listen.html"') < order[0], "帰り道は先頭");

console.log("Core Rig check passed: pads from stop, starting sound, stop while preparing, interruptions, missing audio and control names");
