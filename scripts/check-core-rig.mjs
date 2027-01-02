// Core Rig を、画面も音も出さずに動かして確かめる。停止中のパッド、鳴り始めの音の種類、
// 中断、部品が届かない時。画面の部品が core-rig.js の前提どおりに並んでいるかも見る。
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
  const context = Object.assign(new EventTarget(), { state: "running" });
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
    Tone: { getContext: () => ({ rawContext: context }), Transport: { clear() {}, scheduleOnce: () => 1 } },
    async startPlayback() {
      await wait(200);
      if (!startWorks) return false;
      vm.runInContext("isPlaying = true", sandbox);
      log.starts.push(vm.runInContext("EngineParams.mode", sandbox));
      return true;
    },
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
    const MicFollowState = { enabled: false, pending: false };
    function resolveMode() { return UCM_CUR.energy < 34 ? "ambient" : UCM_CUR.energy < 68 ? "lofi" : "techno"; }
    function applyModeChangeHooks() {}
    function crossfadeOutOtherModes() {}
    function updateMicFollowButton() {}
  `, sandbox);
  for (const [file, source] of SOURCES) vm.runInContext(source, sandbox, { filename: file });
  await settle();
  const pad = (name) => pads.find((item) => item.dataset.performancePad === name);
  return {
    advance, byId, context, log, audioSession, pad, bands,
    start: () => sandbox.startPlayback({ source: "start" }),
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
  assert.equal(rig.audioSession.type, "playback", "押した操作の中で、消音スイッチの扱いを替える");
  await rig.advance(300);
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
  assert.equal(blocked.audioSession.type, "auto");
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
  const change = (state) => { rig.context.state = state; rig.context.dispatchEvent(new Event("statechange")); };
  change("interrupted");
  await rig.advance(3000);
  assert.equal(rig.playing(), false);
  assert.equal(rig.log.locks, 0);
  assert.match(rig.byId("core-state").textContent, /途切れ/);
  change("running");
  await rig.advance(5000);
  assert.equal(rig.playing(), false, "電話が終わっても勝手に鳴らさない");
  rig.start();
  await rig.advance(1000);
  assert.equal(rig.playing(), true);
  assert.equal(rig.byId("core-state").textContent, "再生中");
}

// 5. 音の部品が届かない時は、押せば開き直せる。
{
  const rig = await openRig({ engineArrives: false });
  const start = rig.byId("btn_start");
  assert.deepEqual([start.textContent, start.disabled], ["開き直す", false]);
  start.dispatchEvent(new Event("click"));
  assert.equal(rig.log.reloads, 1);
}

// 6. つまみは全部、読み上げで名前と両端の意味が分かる。演奏する所はリンクより前。
for (const [tag, id] of html.matchAll(/<input type="range" id="([\w-]+)"[^>]*>/g)) {
  assert.match(tag, /aria-label="[^"]*[ぁ-んァ-ヶ一-龠][^"]*"/, `${id} に日本語の読み上げ名が要る`);
}
const order = ["fader_energy", "performance-pads", "fader_wave", "auto_toggle", "btn_packet_json", "hazama-fm-link"].map((id) => html.indexOf(`id="${id}"`));
assert.ok(order.every((at, index) => at > 0 && (index === 0 || at > order[index - 1])), "ENERGY、パッド、つまみ、AUTO、SYNC、リンクの順に並ぶ");
assert.ok(html.indexOf('href="listen.html"') < order[0], "帰り道は先頭");

console.log("Core Rig check passed: pads from stop, starting sound, interruptions, missing audio and control names");
