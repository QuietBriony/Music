import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import vm from "node:vm";
import { createHash } from "node:crypto";

const source = readFileSync("band-room.js", "utf8");
// A running transport seek can synchronously dispatch the previous repeat.
// Native playback must preserve its mapped bar until its explicit restart.
{
  const fn = source.slice(source.indexOf('  function setTimelineStateForSecond('), source.indexOf('  function restartCurrentAudioAt('));
  for (const mode of ['synth', 'stems']) for (const native of [true, false]) for (const sync of [true, false]) {
    const state = {}; let writes = 0;
    const context = { state, currentMode: mode, physicalArcbEnabled: () => native,
      clampPlaybackSecond: n => n, timelineStateForSecond: () => ({barCount:19,sectionIdx:1,sectionBarStart:16}),
      transportSecondForContent: n => n, updateSectionDisplay() {}, updateChordDisplay() {},
      currentSection: () => null, updateKaraokeHighlight() {},
      Tone: { Transport: { set seconds(value) { writes++; state.barCount++; } } } };
    vm.runInNewContext(fn, context);
    assert.equal(context.setTimelineStateForSecond(39.9, {syncTransport:sync}), 39.9);
    const shouldWrite = sync && !(mode === 'synth' && native);
    assert.equal(writes, Number(shouldWrite), 'Native seeks use the later explicit transport restart; legacy sync is preserved');
    assert.equal(state.barCount, 19+Number(shouldWrite), 'Old callbacks must not advance the selected native bar');
    assert.equal(state.pendingSeekOffsetSec, 39.9);
  }
}
// STOP, a new range, or a song/mode change can win between a bar boundary and the queued seek.
{
  const code = source.slice(source.indexOf("  let loopReturnFrame = 0;"), source.indexOf("  function refreshLoopVisuals()"));
  for (const action of ["keep", "stop", "clear", "song", "mode", "replace"]) {
    let callback, queued = 0;
    const seeks = [];
    const state = { started:true, songData:{}, loopA:1, loopB:2 };
    const ctx = { state, currentMode:"stems", requestAnimationFrame(fn){ callback=fn; return ++queued; },
      cancelAnimationFrame(){}, cancelDrumTurns(){}, sectionStartSecond:idx => idx * 8, seekToPlaybackSecond:sec => seeks.push(sec) };
    vm.runInNewContext(code, ctx);
    ctx.queueLoopReturn(); ctx.queueLoopReturn();
    assert.equal(queued, 1);
    if (action === "stop") state.started = false;
    if (action === "clear") ctx.clearLoopRange();
    if (action === "song") state.songData = {};
    if (action === "mode") ctx.currentMode = "synth";
    if (action === "replace") state.loopB = 3;
    callback();
    assert.deepEqual(seeks, action === "keep" ? [8] : [], action);
  }
}
// Recorded section boundaries use source time, including a lead-in or a practice speed change.
{
  let now = 20;
  const events = [];
  const fixture = {
    state:{loopA:1, loopB:2}, currentMode:"stems", stemPlaybackAnchor:{at:4,offset:7,rate:0.5},
    drumTurnsSession:null, cancelDrumTurns() {},
    Tone:{now:() => now}, sectionStartSecond:i => i * 8,
    seekToPlaybackSecond:(offset, options) => events.push([offset, options.stemBoundary]),
    clearLoopRange:() => events.push("clear"), refreshLoopVisuals() {}
  };
  vm.runInNewContext(source.slice(source.indexOf("  function followRecordedLoop("), source.indexOf("  function startTransportProgress(")), fixture);
  assert.equal(fixture.followRecordedLoop(60), true);
  assert.deepEqual(events, [], "The lead-in must run through the selected section");
  now = 37.98;
  fixture.followRecordedLoop(60);
  assert.deepEqual(events.splice(0), [[8,38]], "Finish the partial lead-in and the section on the recorded half-speed clock");
  now = 25;
  fixture.followRecordedLoop(17.5);
  assert.deepEqual(events.splice(0), [[8,25]], "The last audible section can end before the score does");
  assert.equal(fixture.followRecordedLoop(7), false);
  assert.deepEqual(events, ["clear"], "Do not cycle a section entirely beyond the audio");
}
// Hands-free drum turns use the same recorded boundary, never replace the
// selected range, and restore the pre-session manual mix on every exit path.
{
  const practice = source.slice(source.indexOf("  let stemPracticeReady = false;"), source.indexOf("  function shareableStemMix()"));
  assert.match(practice, /mix: Object\.fromEntries\(STEM_NAMES/,
    "Starting a turn session snapshots the manual stem choices before its temporary mix");
  assert.match(practice, /seekToPlaybackSecond\(loop\.start\)/,
    "The explicit button starts at the inclusive loop head");
  assert.match(practice, /!await startPlayback[\s\S]*cancelDrumTurns\(\)/,
    "A failed audio start restores the previous mix");
  assert.match(source, /if \(drumTurnsSession\) setDrumTurnsTurn\(drumTurnsSession\.turn === "recording" \? "player" : "recording"\);\s*seekToPlaybackSecond\(start, \{ stemBoundary:/,
    "Each recorded wrap changes turns before returning on the shared audio boundary");
  assert.match(source, /function clearLoopRange\(\) \{\s*cancelDrumTurns\(\)/,
    "Replacing or clearing the range cancels hands-free practice");
  assert.match(source, /function stopPlayback\(options = \{\}\) \{\s*cancelDrumTurns\(\)/,
    "STOP cancels hands-free practice");
  assert.match(source, /async function switchPlaybackMode\(newMode\) \{\s*cancelDrumTurns\(\)/,
    "Mode changes cancel hands-free practice");
  assert.match(source, /async function switchToSong\(songId, options = \{\}\) \{\s*cancelDrumTurns\(\)/,
    "Song changes cancel hands-free practice");
  assert.match(source, /\$\("br-drum-turns"\)\?\.addEventListener\("click", toggleDrumTurns\)/,
    "The parent-provided control is bound without creating replacement markup");
}
// Legacy mixer preferences and comparison slots contained the song position.
{
  const mixCode = source.slice(source.indexOf("  function isMixerSlider("), source.indexOf("  function applyMasterPreset("));
  const events = [], seek = { id:"br-song-seek", value:"190", dispatchEvent:e=>events.push(e.type) };
  const volume = { id:"br-space-reverb", value:"31", dispatchEvent:e=>events.push(e.type) };
  const document = {
    querySelectorAll:q=>q.includes("range") ? [seek,volume] : [],
    getElementById:id=>id===seek.id ? seek : volume
  };
  const ctx = { document, currentMode:"stems", originalMastering:"blend", state:{}, Event };
  vm.runInNewContext(mixCode, ctx);
  assert.deepEqual(Object.keys(ctx.captureSnapshot().sliders), [volume.id]);
  ctx.restoreSnapshot({ sliders:{ [seek.id]:"10", [volume.id]:"42" } });
  assert.equal(seek.value, "190");
  assert.equal(volume.value, "42");
  assert.deepEqual(events, ["input"]);
  const prefsCode = source.slice(source.indexOf("  function savePrefs()"), source.indexOf("    if (prefs.toggles)",source.indexOf("  function applyPrefs(")));
  assert.match(prefsCode, /isMixerSlider\(el\.id\)/);
  assert.match(prefsCode, /if \(!isMixerSlider\(id\)\) return;/);
}
const html = readFileSync("band-room.html", "utf8");
{
  const fn=source.slice(source.indexOf('  function restartSynthTransportSchedule('),source.indexOf('  function checkSynthSchedulerHealth('));
  for (const native of [true,false]) {
    let stopAt, scheduled=false;
    const context={state:{started:true,scheduledIds:[]},isBandAiPlaybackMode:()=>true,
      physicalArcbEnabled:()=>native,audioClockSeconds:()=>10,clampPlaybackSecond:n=>n,
      releaseSustainedSynths(){},setTimelineStateForSecond(){},resetPlaybackClock(){},resetPlaybackHealthState(){},
      Tone:{Transport:{stop:at=>{stopAt=at;},cancel(){},clear(){},start(){} }},
      transportSecondForContent:n=>n,startNativeTransportClock(){},
      scheduleBar(){if(native)assert.equal(stopAt,10,'Stop the old native clock before registering its replacement');scheduled=true;return()=>{};}};
    vm.runInNewContext(fn,context);
    assert.equal(context.restartSynthTransportSchedule('timeline-seek',39.9),true);
    assert.equal(scheduled,true);assert.equal(stopAt,native?10:undefined,'Legacy transport keeps its existing default stop time');
  }
}
const css = readFileSync("band-room.css", "utf8");
const sw = readFileSync("sw.js", "utf8");
const changelog = readFileSync("docs/BAND-ROOM-CHANGELOG.md", "utf8");
const bandRoomManifest = JSON.parse(readFileSync("manifest-band-room.webmanifest", "utf8"));
const bandsRegistry = JSON.parse(readFileSync("presets/bands.json", "utf8"));
const aiRecreationRenderer = readFileSync("scripts/render-bandroom-ai-recreation.py", "utf8");
const aiRecreationDoc = readFileSync("docs/AI-RECREATION-EXPORT.md", "utf8");
const humanFly = bandsRegistry.bands?.tabasco?.songs?.find((s) => s.id === "human-fly");

const inertElement = () => ({
  addEventListener() {},
  appendChild() {},
  classList: { add() {}, remove() {}, toggle() {} },
  dataset: {},
  querySelector() { return null; },
  querySelectorAll() { return []; },
  remove() {},
  setAttribute() {},
  style: {},
  value: "",
  textContent: ""
});

const documentMock = {
  addEventListener() {},
  body: inertElement(),
  createElement() { return inertElement(); },
  documentElement: inertElement(),
  getElementById() { return null; },
  querySelector() { return null; },
  querySelectorAll() { return []; }
};

const windowMock = {
  addEventListener() {},
  dispatchEvent() {},
  document: documentMock,
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
  navigator: {},
  Tone: {}
};

const sandbox = {
  clearInterval() {},
  clearTimeout() {},
  console,
  document: documentMock,
  Event: class Event { constructor(type) { this.type = type; } },
  localStorage: windowMock.localStorage,
  navigator: windowMock.navigator,
  requestAnimationFrame() { return 0; },
  cancelAnimationFrame() {},
  setInterval() { return 0; },
  setTimeout() { return 0; },
  URLSearchParams,
  window: windowMock
};
sandbox.globalThis = sandbox;

vm.runInNewContext(source, sandbox, { filename: "band-room.js" });

// A held pad catches the attack once. An independent keyboard activation still works.
{
  const start = source.indexOf("  function bindStemEchoPad(");
  const end = source.indexOf("  async function performStemEcho(", start);
  assert.ok(start >= 0 && end > start);
  const hits = [];
  const scope = { performStemEcho: part => hits.push(part) };
  vm.runInNewContext(source.slice(start, end), scope);
  const listeners = new Map();
  const pad = { dataset: { stemEcho: "drums" }, disabled: false,
    addEventListener(type, handler) { listeners.set(type, handler); } };
  scope.bindStemEchoPad(pad);
  listeners.get("pointerdown")({button: 2});
  assert.equal(hits.length, 0);
  listeners.get("pointerdown")({button: 0});
  assert.deepEqual(hits, ["drums"], "Play before physical release");
  listeners.get("click")({detail: 0});
  listeners.get("click")({detail: 1});
  assert.equal(hits.length, 2, "A keyboard click must not re-arm the pending pointer click");
  listeners.get("click")({detail: 1});
  assert.equal(hits.length, 3, "Click-only input still works");
  listeners.get("pointerdown")({button: 0});
  listeners.get("pointercancel")({});
  listeners.get("click")({detail: 1});
  assert.equal(hits.length, 5, "A cancelled gesture cannot swallow the next activation");
  pad.disabled = true;
  listeners.get("pointerdown")({button: 0});
  listeners.get("click")({detail: 0});
  assert.equal(hits.length, 5);
}

// A reply follows the source clock, even at a different tempo. Only an explicit
// save replaces the last take for that song; failed writes leave the draft usable.
{
  const storage = new Map(), buttons = new Map();
  const scope = {
    state: {currentSongId:"hey", songData:{}}, stemEchoDialogue:null,
    safeLocalStorageGet: key => storage.get(key) ?? null,
    safeLocalStorageSet: (key, value) => { storage.set(key, value); return true; },
    stemEchoAvailable: () => true,
    $: id => {
      if (!buttons.has(id)) buttons.set(id, {setAttribute() {}});
      return buttons.get(id);
    }
  };
  vm.runInNewContext(source.slice(source.indexOf("  const stemEchoCues ="), source.indexOf("  function stemEchoAvailable()")), scope);
  assert.equal(vm.runInNewContext('stemEchoCues["electric-sheep"].closing[0]', scope), "other",
    "The Electric Sheep dialogue should end on the guitar");
  const round = {clock:{offset:50, at:10, rate:.8}, cue:{turn:56.5, closing:["drums",74.78]}, hits:[]};
  scope.stemEchoDialogue = round;
  const at = second => 10 + (second - 50) / .8;
  scope.captureEchoReply("other", at(55));
  scope.captureEchoReply("other", at(56.5));
  scope.captureEchoReply("drums", at(58));
  scope.captureEchoReply("vocals", at(75));
  assert.deepEqual(round.hits.map(hit => Array.from(hit)), [["other",0],["drums",1500]]);
  scope.saveEchoReply();
  assert.equal(JSON.stringify(scope.readEchoPhrase("hey")), JSON.stringify(round.hits));
  assert.equal(scope.readEchoPhrase("electric-sheep"), null);
  round.replayEffects = {};
  scope.captureEchoReply("drums", at(59));
  assert.equal(round.hits.length, 2);
  round.replayEffects = null;
  for (let i = 0; i < 65; i++) scope.captureEchoReply("vocals", at(60+i/100));
  assert.equal(round.hits.length, 64);
  round.mode = "saved";
  scope.syncEchoReplyButtons();
  assert.equal(buttons.get("br-echo-save").disabled, true);
  scope.saveEchoReply();
  assert.equal(scope.readEchoPhrase("hey").length, 2, "Listening to the old reply cannot replace it");
  round.mode = "draft";
  scope.syncEchoReplyButtons();
  assert.equal(buttons.get("br-echo-save").disabled, false);
  scope.safeLocalStorageSet = () => false;
  scope.saveEchoReply();
  assert.equal(buttons.get("br-echo-save").hidden, false);
  assert.equal(scope.readEchoPhrase("hey").length, 2);
  assert.equal(round.mode, "draft");
  scope.safeLocalStorageSet = (key, value) => { storage.set(key, value); return true; };
  scope.saveEchoReply();
  assert.equal(round.mode, "saved", "An audition in progress continues as the newly saved reply");
  assert.equal(buttons.get("br-echo-preview").hidden, true);
  assert.equal(scope.readEchoPhrase("hey").length, 64);
  for (const invalid of [[["bass",0]], [[["other"],0]], [["drums",-1]], [["other",18280]], [["other",100],["drums",99]]]) {
    storage.set("music-band-room-echo-reply-v1:hey", JSON.stringify({version:1, song:"hey", hits:invalid}));
    assert.equal(scope.readEchoPhrase("hey"), null);
  }
}

// Noise-floor cleanup is evidence-bound and only removes short detections at
// the old velocity floor. Never retime/repitch the surviving performance.
{
  const report=JSON.parse(readFileSync('docs/arcb-bass-noise-floor-20261019.json','utf8'));
  const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
  assert.equal(report.removed,116);
  assert.equal(report.songs.length,7);
  for(const item of report.songs){
    const line=JSON.parse(readFileSync(`presets/drum-frames-tabasco-${item.song}.json`,'utf8')).bass_line;
    assert.equal(hash(readFileSync(`presets/tabasco-stems/${item.song}/bass.mp3`)),item.source_sha256);
    assert.equal(hash(JSON.stringify(line.events)),item.output_events_sha256);
    assert.equal(line.events.length,item.input_count-item.rejected.length);
    for(const rejected of item.rejected){
      assert.ok(rejected.row[4]<=.16 && rejected.row[2]*15/line.bpm_fit<=.25);
      assert.ok(rejected.rms_dbfs< -65 && rejected.peak_dbfs< -45);
      assert.ok(rejected.context_s[0]<rejected.time_s && rejected.context_s[1]>rejected.time_s+.29);
    }
    if(item.rejected.length)assert.equal(line.noise_floor_refinement.removed,item.rejected.length);
  }
}

// Ordinary album links cannot expose unrelated trial bands or restore a
// previously selected hidden band. Direct trial links and dev preview survive.
{
  const scope={URLSearchParams,window:{location:{search:''}},state:{bandsRegistry:{bands:{tabasco:{},hazama:{ui_hidden:true},draft:{ui_hidden:true}}}}};
  vm.runInNewContext(source.slice(source.indexOf('  function hiddenBandsUnlocked('),source.indexOf('  function renderBandSelector()')),scope);
  for(const [search,expected] of [['',['tabasco']],['?band=tabasco',['tabasco']],['?band=unknown',['tabasco']],['?band=hazama',['tabasco','hazama']],['?bandId=hazama',['tabasco','hazama']],['?dev=1',['tabasco','hazama','draft']]]){
    scope.window.location.search=search;
    assert.deepEqual(Array.from(scope.visibleBandIds()),expected,search||'normal entry');
    assert.equal(scope.hiddenBandsUnlocked('hazama'),expected.includes('hazama'));
  }
  assert.match(source,/hiddenBandsUnlocked\(prefs\.bandId\)/,'Saved hidden-band restore uses the same explicit scope');
}

// Test the real start/elapsed functions against an audio clock with look-ahead.
// A UI clock started at the current time leads all notes by 130 ms here.
{
  let audioNow = 10;
  const starts = [], takes = [], state = {}, rate = { value: .8 };
  const ctx = { state, Number, Math, Date,
    performance: { now: () => 100 },
    physicalArcb: { startTake: (...args) => takes.push(args) },
    wantsTake: () => true, wantsRecordedGuitar: () => true, rebuiltSinger: false, englishForSong: () => null,
    synthPartEnabled: () => true, isArcbInstrumental: () => false,
    reconstructStyleFor: () => 'off', playbackRateMultiplier: () => rate.value,
    transportSecondForContent: value => value / rate.value,
    Tone: { context: { rawContext: { get currentTime() { return audioNow; } } },
      now: () => audioNow + .1, Transport: { start: (...args) => starts.push(args) } } };
  vm.runInNewContext(source.slice(source.indexOf('  function audioClockSeconds()'), source.indexOf('  function formatPlaybackTime(')), ctx);
  for (const speed of [.8, 1, 1.2]) {
    rate.value = speed;
    const bootstraps = [];
    ctx.startNativeTransportClock(16, time => bootstraps.push(time));
    assert.ok(Math.abs(starts.at(-1)[0] - (audioNow + .13)) < 1e-9);
    assert.equal(starts.at(-1)[1], 16 / speed);
    assert.deepEqual(takes.at(-1).slice(0,2), [starts.at(-1)[0],16], 'Take uses source seconds and the transport start');
    assert.equal(takes.at(-1)[2].live, speed === 1, 'Never change the pitch of the singer');
    assert.deepEqual(bootstraps, [starts.at(-1)[0]], 'First bar uses the exact Transport audio start');
    assert.equal(ctx.playbackContentElapsedSec(), 16, 'Clock waits at the selected position until audio starts');
    audioNow += .63;
    assert.ok(Math.abs(ctx.playbackContentElapsedSec() - (16 + .5 * speed)) < 1e-9);
  }
  assert.equal(takes.at(-1)[2].originalGuitar, true);
  assert.equal(takes.at(-1)[2].resynth, false);
  rate.value = 1;
  ctx.wantsRecordedGuitar = () => false;
  ctx.rebuiltSinger = true;
  ctx.startNativeTransportClock(172);
  assert.equal(takes.at(-1)[2].originalGuitar, false);
  assert.equal(takes.at(-1)[2].resynth, true);
  assert.equal(takes.at(-1)[1], 172);
  const english = { song: 'test', start: 3, end: 4 };
  ctx.rebuiltSinger = false;
  ctx.englishForSong = () => english;
  let prepared = 0;
  ctx.physicalArcb.prepareEnglish = clip => {
    assert.equal(clip, english);
    prepared++;
    audioNow += .31; // deliberately longer than the complete look-ahead
  };
  ctx.startNativeTransportClock(3);
  assert.equal(prepared, 1);
  assert.ok(Math.abs(starts.at(-1)[0] - (audioNow + .13)) < 1e-9, 'Allocate the lead before scheduling');
  assert.equal(takes.at(-1)[0], starts.at(-1)[0], 'The lead and the instruments share a future start');
  assert.equal(takes.at(-1)[2].english, english, 'Selected English phrase follows the take clock');
  english.whole = true;
  ctx.startNativeTransportClock(0);
  assert.equal(prepared, 2);
  assert.ok(Math.abs(starts.at(-1)[0] - (audioNow + .25)) < 1e-9);
  assert.equal(takes.at(-1)[0], starts.at(-1)[0]);
  ctx.resetPlaybackClock(4);
  assert.equal(ctx.playbackContentElapsedSec(), 4, 'Original/legacy clock still starts immediately');
  assert.match(source, /startNativeTransportClock\(stemOffsetSec, resumeBar\)/);
  assert.match(source, /startNativeTransportClock\(targetSec, resumeBar\)/);
}

// A finished render is different from a cancelled one. Exercise the real
// selection code, including a second tap, an in-flight STOP and a failure.
{
  const button = {};
  let resolve, pending, calls = 0;
  const changes = [];
  const band = {
    usingVocal: true, snapshot: () => ({ singerReady: false }),
    renderSinger(signal, progress) {
      calls++; pending = signal; progress(.5);
      return new Promise(done => { resolve = done; });
    },
    selectSinger: rebuilt => changes.push(rebuilt)
  };
  const scope = vm.createContext({
    AbortController, state: { started: true }, currentMode: "synth",
    isArcbInstrumental: () => false, wantsTake: () => true,
    physicalArcb: band, $: () => button, syncPhysicalInstrumentUi() {}
  });
  vm.runInContext(source.slice(source.indexOf("  let rebuiltSinger ="), source.indexOf("  // An instrumental has no singer switch.")), scope);
  const first = scope.selectSinger(true);
  assert.match(button.textContent, /50%/);
  await scope.selectSinger(true);
  assert.equal(calls, 1);
  resolve(true);
  await first;
  assert.deepEqual(changes, [true]);
  assert.equal(pending.aborted, false);
  assert.equal(button.textContent, "再合成の歌");
  await scope.selectSinger(false);
  const second = scope.selectSinger(true);
  scope.endSingerComparison();
  assert.ok(pending.aborted);
  resolve(true);
  await second;
  assert.deepEqual(changes, [true, false]);
  band.renderSinger = async () => { throw Error("Worker unavailable"); };
  await scope.selectSinger(true);
  assert.match(vm.runInContext("singerWarning", scope), /録音の歌/);
  assert.deepEqual(changes, [true, false, false]);

  vm.runInContext(source.slice(source.indexOf("  function performanceCeiling("), source.indexOf("  function performanceEq(")), scope);
  for (const x of [-3, -1, -.87, -.5, 0, .32, .56, .8, 1, 2]) {
    const y = scope.performanceCeiling(x);
    if (Math.abs(x) <= .555) assert.equal(y, x);
    assert.ok(Math.abs(y) <= .734 && Math.abs(y+scope.performanceCeiling(-x)) < 1e-8);
  }
}

// Execute the real scheduler registration with a deliberately missed offset
// tick. The first partial bar must still run, and the repeat must advance to
// the following score bar rather than replaying the selected one a bar late.
{
  const block = source.slice(source.indexOf('    if (currentMode === "synth" && physicalArcbEnabled()) {', source.indexOf('  function scheduleBar()')), source.indexOf('  // ---- Playback lifecycle'));
  const registerSource = 'function register() {\n' + block;
  for (const rate of [.8, 1, 1.2]) for (const content of [0, 16, 232]) {
    const bpm = 117.45 * rate, offset = content / rate, barSeconds = 240 / bpm;
    const firstBar = Math.floor(offset / barSeconds), scheduled = [], rendered = [];
    let bar = firstBar;
    const ctx = { currentMode: 'synth', state: { pendingSeekOffsetSec: content, scheduledIds: [] },
      physicalArcbEnabled: () => true, transportSecondForContent: s => s / rate,
      physicalScheduleWindow: windowMock.BandRoomTestHooks.physicalScheduleWindow,
      runBar: time => rendered.push({ bar: bar++, time }),
      Tone: { Transport: { bpm: { value: bpm }, scheduleRepeat: (fn, interval, at) => { scheduled.push({ fn, at }); return 1; } } } };
    vm.runInNewContext(registerSource, ctx);
    const resume = ctx.register(), audioStart = 10;
    resume(audioStart);
    assert.equal(rendered.length, 1, 'First bar does not depend on a Transport tick at the seek offset');
    const next = scheduled[0];
    next.fn(audioStart + next.at - offset);
    assert.deepEqual(rendered.map(r => r.bar), [firstBar, firstBar + 1]);
    for (const row of rendered) {
      const contentAtBar = content + (row.time - audioStart) * rate;
      assert.ok(Math.abs(contentAtBar - row.bar * 240 / 117.45) < 1e-9, 'Score bar and audible content clock align');
    }
  }
}

const chordRoot = windowMock.BandRoomTestHooks?.chordRoot;
assert.equal(typeof chordRoot, "function", "BandRoomTestHooks.chordRoot should be exposed");
assert.equal(chordRoot("C"), "C2");
assert.equal(chordRoot("G"), "G2");
assert.equal(chordRoot("Bbmaj7"), "A#2");
assert.equal(chordRoot("F#m7"), "F#2");
assert.equal(chordRoot("not-a-chord"), "G2");

const normalizedDrumFloorSection = windowMock.BandRoomTestHooks?.normalizedDrumFloorSection;
assert.equal(typeof normalizedDrumFloorSection, "function", "normalizedDrumFloorSection should be exposed");
assert.equal(normalizedDrumFloorSection("chant-a"), "chorus");
assert.equal(normalizedDrumFloorSection("bridge"), "bridge");
assert.equal(normalizedDrumFloorSection("outro"), "end");
assert.equal(normalizedDrumFloorSection("verse-1"), "verse");

const migratePrefsForCurrentMix = windowMock.BandRoomTestHooks?.migratePrefsForCurrentMix;
assert.equal(typeof migratePrefsForCurrentMix, "function", "migratePrefsForCurrentMix should be exposed");
assert.equal(windowMock.BandRoomTestHooks?.BANDROOM_APP_VERSION, "br-315-touch", "Band Room should expose the current app version");
assert.equal(windowMock.BandRoomTestHooks?.BANDROOM_RELEASE_VERSION, "v485", "Band Room should expose the current user-facing release version");
assert.equal(windowMock.BandRoomTestHooks?.BANDROOM_STORAGE_SCHEMA_VERSION, 2, "Band Room should expose the current storage schema version");
const performanceBpm = windowMock.BandRoomTestHooks.transcribedPerformanceBpm;
const originalCeiling = windowMock.BandRoomTestHooks.originalOutputCeiling;
const setOriginalGate = windowMock.BandRoomTestHooks.setOriginalMasteringGate;
// v426: migrate the old default, retain an explicitly chosen legacy profile,
// and never reinterpret the user's legacy faders as the new calibrated mix.
const restoredStemProfile = windowMock.BandRoomTestHooks.restoredStemProfile;
assert.equal(restoredStemProfile(null), "blend");
assert.equal(restoredStemProfile({ originalMastering: "live" }), "blend");
assert.equal(restoredStemProfile({ originalMastering: "dense" }), "dense");
for (const profile of ["blend", "live", "dense"]) {
  assert.equal(restoredStemProfile({ stemMixVersion: 1, originalMastering: profile }), profile);
}
assert.match(source, /Tone\.connect\(player, coherentStemMix\.inputs\[stem\]\)/, "New mix receives the player before old song trims");
assert.match(source, /Tone\.connect\(externalStemPlayers\[stem\], ensureCoherentStemMix\(\)\.inputs\[stem\]\)/);
assert.match(source, /Tone\.connect\(externalVocalBus, coherentStemMix\.inputs\.vocals\)/);
assert.match(source, /ensureCoherentStemMix\(\)\.setSong\(songId\)/);
assert.match(source.slice(source.indexOf('  function startStemPlayback('),source.indexOf('  function synthPartEnabled(')), /setRoomActive\(true\)[\s\S]*setRoomActive\(false\)/, 'Only a new stem start should reopen the cleared room return');
assert.match(html, /audio\/stem-live-mix\.js\?v=10/);
assert.match(sw, /audio\/stem-live-mix\.js\?v=10/);
const stemMixSandbox = { console };
vm.runInNewContext(readFileSync("audio/stem-live-mix.js", "utf8"), stemMixSandbox);
const validMixLevel = stemMixSandbox.RecordedStemMix.validLevel;
assert.equal(validMixLevel(0), 0, "A zero fader must mute dry and room");
assert.equal(validMixLevel(0.47), 0.47);
assert.equal(validMixLevel(-4), 0);
assert.equal(validMixLevel(40), 1);
assert.equal(validMixLevel(NaN), 0.8);
assert.equal(validMixLevel(Infinity), 0.8);
// Live and dense must follow the same fader, including a true zero. Reusing
// only the processed bus would leave the new unfiltered path at its old level.
{
  const param = () => ({ value: 0, rampTo(value) { this.value = value; } });
  const stems = ["vocals", "drums", "bass", "other"];
  const ctx = { Number, Math,
    clamp: (value, low, high) => Math.max(low, Math.min(high, value)),
    stemBus: Object.fromEntries(stems.map(stem => [stem, { gain: param() }])),
    originalLiveStemBuses: Object.fromEntries(stems.map(stem => [stem, { gain: param() }])) };
  vm.runInNewContext(source.slice(source.indexOf("  function originalLiveStemLevel("), source.indexOf("  function syncOriginalMasteringControls(")), ctx);
  for (const stem of stems) {
    for (const level of [0.73, 0, 1, 0.21]) {
      ctx.setOriginalStemLevel(stem, level);
      assert.equal(ctx.stemBus[stem].gain.value, level);
      assert.equal(ctx.originalLiveStemBuses[stem].gain.value, level * (stem === "vocals" ? .78 : 1));
    }
  }
  assert.match(source, /originalLiveInput\.connect\(liveHp\)/, "Live master must receive the coherent pre-EQ sum");
  assert.doesNotMatch(source, /\binput\.connect\(liveHp\)/, "Processed stem master must not leak EQ/FX into live mode");
  assert.match(source, /stemEQs\[stem\]\.input\.connect\(bus\)/, "All four stems must use their pre-EQ tap");
  assert.match(source, /externalVocalBus\.connect\(originalLiveStemBuses\.vocals\)/, "Imported/live voice must remain audible in the live profile");
  const controls = new Map(["br-vfx-chorus", "br-vfx-reverb"].map(id => [id, { value: "19", disabled: false }]));
  ctx.$ = id => controls.get(id);
  ctx.document = { querySelectorAll: () => [] };
  ctx.currentMode = "stems";
  ctx.syncAcidLiveUi = () => {};
  vm.runInNewContext(source.slice(source.indexOf("  function syncOriginalMasteringControls("), source.indexOf("  // v220 / v271 / v301:")), ctx);
  for (const profile of ["live", "dense", "blend", "live"]) {
    ctx.originalMastering = profile;
    ctx.syncOriginalMasteringControls();
    for (const control of controls.values()) {
      assert.equal(control.disabled, profile !== "dense");
      assert.equal(control.value, "19", "Profile switching must retain the saved dense FX amount");
    }
  }
}
const gateCalls = [];
const gate = { gain: {
  cancelScheduledValues: time => gateCalls.push(["cancel", time]),
  setValueAtTime: (value, time) => gateCalls.push(["set", value, time]),
  rampTo: (value, time) => gateCalls.push(["ramp", value, time])
} };
windowMock.Tone.context = { state: "suspended", currentTime: 0 };
setOriginalGate(null, 1);
setOriginalGate(gate, 1);
assert.deepEqual(gateCalls, [["cancel", 0], ["set", 1, 0]],
  "Pre-START profile selection must replace queued automation with an initial gain");
gateCalls.length = 0;
windowMock.Tone.context.state = "running";
setOriginalGate(gate, 0);
assert.deepEqual(gateCalls, [["ramp", 0, 0.04]], "Playing profile changes retain the short crossfade");
delete windowMock.Tone.context;
const stemAvailable = windowMock.BandRoomTestHooks.stemUrlAvailable;
sandbox.fetch = async () => { throw new Error("offline"); };
sandbox.caches = { match: async () => ({ status: 200 }) };
assert.equal(await stemAvailable("presets/tabasco-stems/human-fly/bass.mp3"), true,
  "A failed HEAD must not reject a complete cached original");
sandbox.caches.match = async () => undefined;
assert.equal(await stemAvailable("missing.mp3"), false);
sandbox.caches.match = async () => ({ status: 206 });
assert.equal(await stemAvailable("partial.mp3"), false);
sandbox.caches.match = async () => { throw new Error("cache denied"); };
assert.equal(await stemAvailable("denied.mp3"), false);
sandbox.fetch = async () => ({ ok: false });
sandbox.caches.match = async () => { throw new Error("HTTP failure must not use stale cache"); };
assert.equal(await stemAvailable("removed.mp3"), false);
delete sandbox.fetch; delete sandbox.caches;
for (const sample of [-0.7, -0.1, 0, 0.1, 0.7]) assert.equal(originalCeiling(sample), sample);
let last = 0;
for (let sample = 0; sample <= 4; sample += 0.002) {
  const output = originalCeiling(sample);
  assert.ok(output >= last && output < 0.901, "Original transients must be monotonic and bounded at high volume");
  assert.equal(originalCeiling(-sample), -output, "The output ceiling must not add DC asymmetry");
  last = output;
}
const performanceStructure = windowMock.BandRoomTestHooks.transcribedPerformanceStructure;
const scheduleWindow = windowMock.BandRoomTestHooks.physicalScheduleWindow;
const fallbackAllowed = windowMock.BandRoomTestHooks.transcribedFallbackAllowed;
const stroke = windowMock.BandRoomTestHooks.transcribedGuitarStroke;
const strum = step => [Math.floor(step / 16), step % 16, .92, 48, .6];
for (const step of [0, 2, 14, 16, 18]) {
  const result = stroke(strum(step), strum(step - 2), strum(step + 2));
  assert.equal(result.upstroke, Math.round(step / 2) % 2 === 1, "Eighth-note strokes alternate across barlines and partial-bar seek");
  assert.equal(result.technique, "open", "Normal eighth notes retain their string body");
}
assert.equal(stroke(strum(13), strum(12), strum(14)).upstroke, true, "Sixteenth-note offbeats sweep upward");
assert.equal(stroke(strum(13), strum(12), strum(14)).technique, "palm", "Rock's quick weak strokes can use the physical palm bank");
assert.equal(stroke(strum(12), strum(11), strum(13)).technique, "open", "Quarter-note accent is allowed to ring");
assert.equal(stroke(strum(13), strum(12), strum(20)).technique, "open", "A sparse chord is never muted merely for a short detected duration");
assert.equal(stroke(strum(13), strum(12), strum(14), "open").technique, "open");
assert.equal(stroke(strum(13), strum(12), strum(14), "cut").technique, "cut");
assert.ok(stroke(strum(13), strum(12), strum(14), "cut").gateSteps < 1, "Cutting leaves a gap ahead of the following stroke");
assert.equal(stroke(strum(13), strum(12), undefined, "palm").technique, "palm");
const voicings = windowMock.BandRoomTestHooks.validatedGuitarVoicings;
const attackVoicings = windowMock.BandRoomTestHooks.validatedGuitarAttackVoicings;
const singleNotes = windowMock.BandRoomTestHooks.validatedGuitarSingleNotes;
const singleReport = JSON.parse(readFileSync('docs/arcb-guitar-single-notes-20261023.json', 'utf8'));
assert.equal(singleReport.count, 26);
let singleCount = 0;
for (const source of singleReport.songs) {
  const data = JSON.parse(readFileSync(`presets/drum-frames-tabasco-${source.song}.json`, 'utf8'));
  const accepted = source.decisions.filter(d => d.adopted), notes = singleNotes(data);
  assert.equal(notes.size, accepted.length);
  for (const [part, hash] of Object.entries(source.source_sha256)) {
    const path = part === 'premix' ? `presets/tabasco-premix/${source.song}.m4a` : `presets/tabasco-stems/${source.song}/${part}.mp3`;
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), hash, `${source.song}: single-note source must match`);
  }
  for (const entry of accepted) {
    assert.deepEqual([...notes.get(data.guitar_line.events[entry.index])], entry.notes);
    assert.deepEqual(data.guitar_line.events[entry.index], entry.row);
    assert.ok(entry.accepted && entry.cqt_similarity >= .75 && entry.cqt_margin >= .20);
    assert.ok(entry.other_new > .65 && entry.other_new-entry.other_old > .20 && entry.premix_new-entry.premix_old > .15);
    assert.ok(entry.level_dbfs.vocals < -45 && entry.level_dbfs.other > -40 && entry.other_over_bass_harmonics_db > 6);
    assert.ok(entry.harmonic_power_fraction > .80 && entry.linear_margin > .10);
    assert.equal(entry.linear_best, entry.notes[0]); assert.equal(entry.premix_best, entry.notes[0]);
    assert.ok(entry.cqt_votes.every(v => v.length === 1 && v[0] === entry.notes[0]));
    singleCount++;
  }
  if (!accepted.length) continue;
  for (const alter of [d => d.guitar_line.events[accepted[0].index][3]++, d => d.guitar_line.bpm_fit++,
    d => d.guitar_line.events.pop(), d => d.premix_reference.sha256='0'.repeat(64),
    d => d.guitar_line.harmonic_voicings.stem_sha256='0'.repeat(64),
    d => d.guitar_line.single_note_voicings.source_sha256.bass='invalid',
    d => d.guitar_line.single_note_voicings.method='unknown',
    d => d.guitar_line.single_note_voicings.entries[0][2]=77,
    d => d.guitar_line.single_note_voicings.entries[0][2]=40.5,
    d => d.guitar_line.single_note_voicings.entries[0][2]=39,
    d => d.guitar_line.single_note_voicings.entries[0][0]=-1,
    d => d.guitar_line.single_note_voicings.entries.push(d.guitar_line.single_note_voicings.entries[0])]) {
    const bad=JSON.parse(JSON.stringify(data)); alter(bad);
    assert.equal(singleNotes(bad).size, 0, 'Stale or malformed single-note annotations must fail closed');
  }
}
assert.equal(singleCount, 26);
assert.equal(singleNotes(null).size, 0);
windowMock.Tone.Frequency = note => ({ toNote: () => note });
assert.deepEqual([...windowMock.BandRoomTestHooks.guitarVoicingFromMidi(40, "F", true, 3, true)], [40,47,52],
  "Native rock notes ignore the inactive piano preference and preserve their scored root");
assert.deepEqual([...windowMock.BandRoomTestHooks.guitarVoicingFromMidi(40, "F", false, 3, true)], [40,47,52]);
delete windowMock.Tone.Frequency;
for (const song of bandsRegistry.bands.tabasco.songs) {
  const data = JSON.parse(readFileSync(`presets/drum-frames-tabasco-${song.id}.json`, "utf8"));
  const line = data.guitar_line;
  const metadata = line.harmonic_voicings;
  const canonical = line.events.map(row => row.map(value => Math.round(value * 1000)));
  assert.equal(metadata.events_sha256, createHash("sha256").update(JSON.stringify(canonical)).digest("hex"), `${song.id}: harmony must match existing attacks`);
  assert.equal(metadata.stem_sha256, createHash("sha256").update(readFileSync(`presets/tabasco-stems/${song.id}/other.mp3`)).digest("hex"), `${song.id}: harmony must match its source`);
  assert.equal(voicings(line).size, metadata.bars.length, `${song.id}: every published voicing must validate`);
  assert.ok(metadata.bars.length > 0 && metadata.bars.length < new Set(line.events.map(row => row[0])).size, `${song.id}: uncertain bars retain their old notes`);
  const attacks = line.attack_voicings;
  assert.equal(attacks.events_sha256, metadata.events_sha256, `${song.id}: attack and bar inference use the exact same score`);
  assert.equal(attacks.stem_sha256, metadata.stem_sha256, `${song.id}: attack inference uses the same original recording`);
  assert.equal(attackVoicings(line).size, attacks.attacks.length, `${song.id}: every published attack must pass its exact-row binding`);
  assert.ok(attacks.attacks.length < line.events.length, `${song.id}: ambiguous attacks keep their earlier notes`);
  const performance = line.performance_refinement;
  assert.equal(performance?.method, 'guitar-performance-v1');
  assert.equal(performance.source_sha256, metadata.stem_sha256, `${song.id}: guitar timing and voicings use the same original`);
  assert.match(performance.input_line_sha256, /^[a-f0-9]{64}$/);
  assert.ok(Number.isInteger(performance.moved) && performance.moved >= 0 && performance.moved <= line.events.length);
  assert.ok(Number.isInteger(performance.voicings_added) && performance.voicings_added >= 0 && performance.voicings_added <= attacks.attacks.length);
  for (let i = 0; i < line.events.length; i++) {
    const row = line.events[i];
    assert.ok(row.length === 5 && row.every(Number.isFinite) && row[2] > 0 && row[1] >= 0 && row[1] < 16);
    if (i) assert.ok(row[0]*16+row[1] >= line.events[i-1][0]*16+line.events[i-1][1], 'Guitar attack order must be retained');
  }
}
const line = { bpm_fit:117.45, events:[strum(0),strum(16)], harmonic_voicings:{format:"bar-voicings-v1",bpm_fit:117.45,events_count:2,bars:[[0,[43,50,55],.6,.1,1]]}};
const attackLine = { bpm_fit:117.45, events:[strum(0),strum(2)], attack_voicings:{format:"attack-voicings-v1",bpm_fit:117.45,events_count:2,attacks:[[1,strum(2),[40,47,52],.65,.12,1]]}};
assert.deepEqual([...attackVoicings(attackLine).get(attackLine.events[1])],[40,47,52],"Two attacks inside one bar can carry different measured chords");
assert.equal(attackVoicings(attackLine).has(attackLine.events[0]),false);
for (const alter of [d=>d.events_count++,d=>d.bpm_fit++,d=>d.format="unknown",d=>d.attacks[0][0]=8,
  d=>d.attacks[0][1][1]+=1,d=>d.attacks[0][2]=[39,46,51],d=>d.attacks[0][2]=[40,47,47],
  d=>d.attacks[0][3]=.4,d=>d.attacks[0][4]=.01,d=>d.attacks[0][5]=.66667,d=>d.attacks.push(d.attacks[0])]) {
  const bad=JSON.parse(JSON.stringify(attackLine));alter(bad.attack_voicings);
  assert.equal(attackVoicings(bad).size,0,"Attack harmony rejects stale notes, invalid indexes and weak evidence");
}
assert.deepEqual([...voicings(line).get(0)], [43,50,55], "Measured guitar register and harmony can differ from the bass-derived root");
assert.equal(voicings(line).has(1),false,"Uncertain bars retain their existing voicing");
for (const alter of [d=>d.events_count++,d=>d.bpm_fit=120,d=>d.format="unknown",d=>d.bars[0][1]=[43,50,55,62],d=>d.bars[0][1]=[43,43],d=>d.bars[0][1]=[39,50],d=>d.bars[0][2]=.3,d=>d.bars[0][3]=.01,d=>d.bars[0][4]=.3,d=>d.bars[0][0]=999,d=>d.bars.push(d.bars[0])]) {
  const bad=JSON.parse(JSON.stringify(line));alter(bad.harmonic_voicings);assert.equal(voicings(bad).size,0,"Stale, malformed, unbounded or low-confidence harmony fails closed");
}
for (const part of ["bass_line", "guitar_line", "drum_line", "vocal_melody"]) {
  for (const events of [[], [[3, 0, 1, 48, .6]]]) {
    assert.equal(fallbackAllowed({[part]: {events}}, part, true), false,
      "An empty native score bar must not trigger generated attacks");
    assert.equal(fallbackAllowed({[part]: {events}}, part, false), true,
      "Legacy and other bands keep their existing fallback");
  }
  for (const data of [null, {}, {[part]: {events: null}}]) {
    assert.equal(fallbackAllowed(data, part, true), part !== "vocal_melody",
      "A missing native guide is silent; a wholly missing instrumental part retains accompaniment");
    assert.equal(fallbackAllowed(data, part, false), true);
  }
}
for (const song of bandsRegistry.bands.tabasco.songs) {
  const data = JSON.parse(readFileSync(`presets/drum-frames-tabasco-${song.id}.json`, "utf8"));
  const fit = data.bass_line.bpm_fit;
  assert.ok(Math.abs(performanceBpm(data, true) - fit) < 1e-6, `${song.id}: all transcribed parts must use their encoded clock`);
  assert.equal(performanceBpm(data, false), data.bpm, "Original/legacy timing keeps the catalog tempo");
  assert.equal(performanceStructure(data, false), data.structure,"Original structure is never rewritten");
  const adjusted=performanceStructure(data,true);
  assert.deepEqual(JSON.parse(JSON.stringify(adjusted.slice(0,-1))),data.structure.slice(0,-1),"Only the ending may extend/shrink with the encoded clock");
  const seconds=adjusted.reduce((sum,section)=>sum+section.bars,0)*240/fit;
  assert.ok(seconds>=data.performance_duration_s && seconds-data.performance_duration_s<240/fit,"Native ending must cover the decoded source and at most one additional bar");
  const row = data.guitar_line.events.at(-1);
  const step = row[0] * 16 + row[1];
  assert.ok(Math.abs(step * 15 / performanceBpm(data, true) - step * 15 / fit) < 1e-6, "Late events must not accumulate catalog/fit drift");
}
const fittedLine = bpm_fit => ({bpm_fit, events:[[0,0,1,48,.6]]});
const bassLimit = windowMock.BandRoomTestHooks.transcribedBassLimit;
const validateBassReleases = windowMock.BandRoomTestHooks.validatedBassReleases;
const releaseReport = JSON.parse(readFileSync('docs/arcb-bass-releases-20261019.json', 'utf8'));
assert.equal(releaseReport.count, 8);
let boundedReleases = 0;
for (const source of releaseReport.songs) {
  const data = JSON.parse(readFileSync(`presets/drum-frames-tabasco-${source.song}.json`, 'utf8'));
  const releases = validateBassReleases(data), line = data.bass_line;
  assert.equal(releases.size, source.accepted.length);
  for (const part of ['source', 'premix']) {
    const path = part === 'source' ? `presets/tabasco-stems/${source.song}/bass.mp3` : `presets/tabasco-premix/${source.song}.m4a`;
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), source[part + '_sha256']);
  }
  for (const item of source.accepted) {
    boundedReleases++;
    const row = line.events[item.index], step = 15 / line.bpm_fit;
    assert.deepEqual(row, item.row);
    assert.ok(item.premix_harmonic_drop_db >= 12 && item.stem_quiet_dbfs < -55);
    assert.equal(releases.get(row), item.release_end_s);
    for (const speed of [.8, 1, 1.2]) {
      const length = bassLimit(row, data, step / speed, releases);
      assert.ok(Math.abs(length - (item.release_end_s - item.at_s) / speed) < 1e-8);
      assert.ok(length > row[2] * step / speed, 'The scored hold remains intact at every speed');
    }
    for (let column = 0; column < 5; column++) {
      const stale = structuredClone(data); stale.bass_line.events[item.index][column] += .01;
      assert.equal(validateBassReleases(stale).size, 0, 'Any edited note value invalidates the bound release');
    }
  }
  if (!source.accepted.length) continue;
  for (const damage of [d => d.bass_line.release_limits.events_count++, d => d.bass_line.release_limits.bpm_fit++,
    d => d.bass_line.release_limits.premix_sha256 = 'a'.repeat(64), d => d.bass_line.release_limits.source_sha256 = 'bad',
    d => d.bass_line.release_limits.entries[0][2] = 0, d => d.bass_line.release_limits.entries[0][2] += 10,
    d => d.bass_line.release_limits.entries.push(d.bass_line.release_limits.entries[0])]) {
    const stale = structuredClone(data); damage(stale);
    assert.equal(validateBassReleases(stale).size, 0, 'Stale, duplicate or destructive release metadata fails closed');
  }
}
assert.equal(boundedReleases, 8);
const boundData={performance_duration_s:20,bass_line:{bpm_fit:120},premix_reference:{active_end_s:10,stem_offset_s:.025,sha256:'a'.repeat(64)}};
assert.equal(bassLimit([4,0,40,31,.8],{...boundData,performance_duration_s:undefined},.125),Infinity,'Missing source duration must not truncate a song');
for(const rate of [.8,1,1.2]){
  assert.ok(Math.abs(bassLimit([4,0,40,31,.8],boundData,.125/rate)-2.025/rate)<1e-8,'Bass end follows content time at every practice speed');
  assert.equal(bassLimit([6,0,1,31,.8],boundData,.125/rate),0,'Residual notes after recorded end must be silent');
}
for(const reference of [undefined,{}, {...boundData.premix_reference,active_end_s:NaN},{...boundData.premix_reference,active_end_s:21},{...boundData.premix_reference,sha256:'unverified'}]){
  assert.equal(bassLimit([4,0,40,31,.8],{...boundData,premix_reference:reference},.125),Infinity,'Absent or malformed provenance must not truncate an existing song');
}
const premixFiles=JSON.parse(readFileSync('presets/tabasco-premix/provenance.json','utf8')).files;
for(const source of premixFiles){
  const d=JSON.parse(readFileSync(`presets/drum-frames-tabasco-${source.song_id}.json`,'utf8'));
  assert.equal(d.premix_reference.sha256,source.sha256,'Ending is tied to the published original, not a separated part');
  assert.ok(d.premix_reference.active_end_s>source.duration_s-6&&d.premix_reference.active_end_s<=source.duration_s);
}
assert.equal(performanceBpm({bpm:117,bass_line:fittedLine(117.45)}, true),117,"One estimate is insufficient to retime a song");
assert.equal(performanceBpm({bpm:117,bass_line:fittedLine(117.45),guitar_line:fittedLine(120)},true),117,"Disagreeing line clocks fail closed");
assert.equal(performanceBpm({bpm:117,bass_line:fittedLine(240),guitar_line:fittedLine(240)},true),117,"Octave-tempo errors must not retime a song");
assert.equal(performanceBpm({bpm:117,bass_line:fittedLine(NaN),guitar_line:fittedLine(117)},true),117);
for (const rate of [.5,.8,1,1.2]) {
  const offset=17.7/rate, window=scheduleWindow(offset,117.45*rate), bar=240/(117.45*rate);
  assert.ok(window.phase>=0 && window.phase<bar);
  assert.ok(Math.abs(window.nextBoundary+window.phase-offset-bar)<1e-7,"Partial-bar resume must meet the following bar at every practice speed");
}
const playbackModesForBand = windowMock.BandRoomTestHooks?.playbackModesForBand;
const bandSupportsPlaybackMode = windowMock.BandRoomTestHooks?.bandSupportsPlaybackMode;
const preferredPlaybackModeForBand = windowMock.BandRoomTestHooks?.preferredPlaybackModeForBand;
const resolveBandPlaybackMode = windowMock.BandRoomTestHooks?.resolveBandPlaybackMode;
const resolveBandPlaybackModeTransition = windowMock.BandRoomTestHooks?.resolveBandPlaybackModeTransition;
const directKaraokeRequested = windowMock.BandRoomTestHooks?.directKaraokeRequested;
const karaokeStemToggleState = windowMock.BandRoomTestHooks?.karaokeStemToggleState;
const stemKaraokeActiveFromState = windowMock.BandRoomTestHooks?.stemKaraokeActiveFromState;
const setStemToggleChecked = windowMock.BandRoomTestHooks?.setStemToggleChecked;
const togglePreferenceIsSessionOnly = windowMock.BandRoomTestHooks?.togglePreferenceIsSessionOnly;
const playbackStartContractMatches = windowMock.BandRoomTestHooks?.playbackStartContractMatches;
const tonePlaybackContextReady = windowMock.BandRoomTestHooks?.tonePlaybackContextReady;
const playbackSelectionTransitionInFlight = windowMock.BandRoomTestHooks?.playbackSelectionTransitionInFlight;
const songSwitchBusyReason = windowMock.BandRoomTestHooks?.songSwitchBusyReason;
const guardBackgroundBridgePlay = windowMock.BandRoomTestHooks?.guardBackgroundBridgePlay;
const backgroundBridgeStaleAttemptShouldPause = windowMock.BandRoomTestHooks?.backgroundBridgeStaleAttemptShouldPause;
const backgroundBridgeSingleFlightDecision = windowMock.BandRoomTestHooks?.backgroundBridgeSingleFlightDecision;
const keyboardShortcutTargetIsInteractive = windowMock.BandRoomTestHooks?.keyboardShortcutTargetIsInteractive;
const denseAiSongRequiresSafety = windowMock.BandRoomTestHooks?.denseAiSongRequiresSafety;
const shouldApplySynthDrumVoiceOverrides = windowMock.BandRoomTestHooks?.shouldApplySynthDrumVoiceOverrides;
const synthDrumSourceForPrep = windowMock.BandRoomTestHooks?.synthDrumSourceForPrep;
assert.equal(typeof playbackModesForBand, "function", "Band playback capabilities should be exposed for contract tests");
assert.equal(typeof bandSupportsPlaybackMode, "function", "Band playback capability checks should be exposed");
assert.equal(typeof preferredPlaybackModeForBand, "function", "Band default playback selection should be exposed");
assert.equal(typeof shouldApplySynthDrumVoiceOverrides, "function", "Staged AI drum override policy should be exposed");
assert.equal(windowMock.BandRoomTestHooks?.HAZAMA_SAFETY_DRUM_SOURCE, "tabasco/human-fly", "HAZAMA safety should use a complete checked-in local one-shot kit");
assert.equal(typeof synthDrumSourceForPrep, "function", "Staged AI drum source policy should be exposed");
assert.equal(shouldApplySynthDrumVoiceOverrides("start"), false, "AI START should not wait on saved drum voice samples");
assert.equal(shouldApplySynthDrumVoiceOverrides("mode-switch"), false, "AI mode switch should not wait on saved drum voice samples");
assert.equal(shouldApplySynthDrumVoiceOverrides("toggle"), true, "Explicit live rebuilds may apply saved drum voice samples");
assert.equal(typeof resolveBandPlaybackMode, "function", "Band mode transitions should be exposed for round-trip tests");
assert.equal(typeof resolveBandPlaybackModeTransition, "function", "Cross-band mode transitions should be exposed for review-band return tests");
assert.equal(typeof directKaraokeRequested, "function", "KARAOKE deep-link parsing should be exposed for behavior tests");
assert.equal(typeof karaokeStemToggleState, "function", "KARAOKE stem-state transitions should be exposed for behavior tests");
assert.equal(typeof stemKaraokeActiveFromState, "function", "KARAOKE active-state detection should be exposed for behavior tests");
assert.equal(typeof setStemToggleChecked, "function", "Stem checkbox changes should share one event-emitting setter");
assert.equal(typeof togglePreferenceIsSessionOnly, "function", "Session-only toggle policy should be exposed for preference tests");
assert.equal(typeof playbackStartContractMatches, "function", "START selection snapshots should be exposed for race tests");
assert.equal(typeof tonePlaybackContextReady, "function", "AudioContext readiness should be exposed for fail-closed tests");
assert.equal(typeof playbackSelectionTransitionInFlight, "function", "Selection-transition readiness should be exposed for START race tests");
assert.equal(typeof songSwitchBusyReason, "function", "Song-switch ownership should be exposed for cross-transition tests");
assert.equal(typeof guardBackgroundBridgePlay, "function", "Bridge attempt generation guard should be exposed for late-resolution tests");
assert.equal(typeof backgroundBridgeStaleAttemptShouldPause, "function", "Bridge audio ownership should be exposed for stale-owner tests");
assert.equal(typeof backgroundBridgeSingleFlightDecision, "function", "Bridge single-flight policy should be exposed for overlap tests");
assert.equal(typeof keyboardShortcutTargetIsInteractive, "function", "Global shortcut target guard should be exposed");
assert.equal(typeof denseAiSongRequiresSafety, "function", "Dense AI song safety policy should be exposed");
const hazamaBand = bandsRegistry.bands?.hazama;
assert.equal(hazamaBand?.ui_hidden, true, "HAZAMA must stay outside the normal selector while BL-041 is AMBER");
assert.deepEqual(Array.from(playbackModesForBand(hazamaBand)), ["stems", "synth"], "HAZAMA should declare stems + synth playback (v397 原音レーン)");
assert.equal(preferredPlaybackModeForBand(hazamaBand, "stems"), "stems", "HAZAMA deep links should default to the recorded original stems");
assert.equal(bandSupportsPlaybackMode(hazamaBand, "stems"), true, "HAZAMA should enable the recorded original stems (v397)");
assert.equal(bandSupportsPlaybackMode(hazamaBand, "synth"), true, "HAZAMA should keep AI recreation available");
assert.equal(denseAiSongRequiresSafety("hazama", { arp: {}, bassline: {} }), true, "HAZAMA's dual 16-step song should use the safe AI layer tier");
assert.equal(denseAiSongRequiresSafety("hazama", { arp: {} }), false, "HAZAMA safety should require both authored high-density lines");
assert.equal(denseAiSongRequiresSafety("tabasco", { arp: {}, bassline: {} }), false, "The HAZAMA safety tier must not change other bands");
const hazama01 = hazamaBand?.songs?.find((song) => song.id === "still-moving");
const hazama02 = hazamaBand?.songs?.find((song) => song.id === "still-moving-hard");
assert.equal(hazama01?.stems_total_mib, 32.96, "HAZAMA 01 should disclose its four-stem load size");
assert.equal(hazama02?.stems_total_mib, 32.96, "HAZAMA 02 should disclose its four-stem load size");
assert.equal(hazama02?.ai_recreation_source_song, "still-moving", "HAZAMA 02 should declare that its provisional AI frames come from 01");
assert.match(hazama02?.playback_notes?.synth || "", /02固有AIではありません[\s\S]*01 Still Moving[\s\S]*比較基準は02の 📻 原音/, "HAZAMA 02 synth status should state that it is not track-specific, name the shared source, and point to the original reference");
assert.match(hazama01?.playback_notes?.synth || "", /authored基準配置[\s\S]*20–21発\/小節[\s\S]*bass ghost\/drop[\s\S]*減らす/, "HAZAMA 01 status should distinguish the authored 20-21 baseline from runtime-only subtractive bass variation");
assert.match(hazama02?.playback_notes?.synth || "", /authored framesデータを共有[\s\S]*微細な揺らぎは曲IDごと/, "HAZAMA 02 status should distinguish shared frame data from song-seeded performance variation");
const hazamaFrame01 = JSON.parse(readFileSync("presets/drum-frames-hazama-still-moving.json", "utf8"));
const hazamaFrame02 = JSON.parse(readFileSync("presets/drum-frames-hazama-still-moving-hard.json", "utf8"));
const HAZAMA_MUSICAL_KEYS = [
  "bpm", "key", "structure", "total_bars", "estimated_duration_s",
  "frames", "chord_progression", "arp", "bassline"
];
const hazamaMusicalPayload = (frame) => Object.fromEntries(
  HAZAMA_MUSICAL_KEYS.map((key) => [key, frame[key]])
);
assert.equal(hazamaFrame02.version, hazamaFrame01.version, "HAZAMA 01/02 provisional frames should keep the same schema version");
assert.equal(hazamaFrame02.format, hazamaFrame01.format, "HAZAMA 01/02 provisional frames should keep the same format");
assert.deepEqual(
  hazamaMusicalPayload(hazamaFrame02),
  hazamaMusicalPayload(hazamaFrame01),
  "v401: HAZAMA 02 provisional AI must remain a musical-payload copy of 01; only track/provenance metadata may differ"
);
const isHazamaPatternHit = (value) => value !== "-" && value != null;
const resolveHazamaLane = (frame, laneName, section) => {
  const lane = frame[laneName];
  if (!lane || (Array.isArray(lane.sections) && lane.sections.length && !lane.sections.includes(section))) return null;
  const variation = laneName === "arp" ? lane.variations?.[section] : null;
  return {
    pattern: Array.isArray(variation?.pattern) && variation.pattern.length ? variation.pattern : lane.pattern,
    gate: variation?.gate ?? lane.gate
  };
};
const HAZAMA_ARP_GATES = new Set([0.82, 0.84, 0.86]);
for (const field of ["rotate", "dropProb", "addProb"]) {
  const values = hazamaFrame01.arp?.variation?.[field] || [];
  assert.ok(values.every((value) => value === 0), `v401: arp ${field} must stay zero so authored rests and phrase tails are not shifted, removed, or refilled`);
}
assert.ok(hazamaFrame01.bassline.variation.ghostProb >= 0 && hazamaFrame01.bassline.variation.ghostProb <= 0.08, "v401: bass ghost-drop probability should stay subtle and subtractive");
assert.ok(hazamaFrame01.bassline.variation.dropLastStepProb >= 0 && hazamaFrame01.bassline.variation.dropLastStepProb <= 0.20, "v401: bass phrase-tail drop should stay bounded");
for (const { section } of hazamaFrame01.structure) {
  let combinedHits = 0;
  let activeLanes = 0;
  for (const laneName of ["arp", "bassline"]) {
    const lane = resolveHazamaLane(hazamaFrame01, laneName, section);
    if (!lane) continue;
    activeLanes++;
    assert.equal(lane.pattern.length, 16, `v401: ${section} ${laneName} must remain a 16-step authored pattern`);
    const hitSteps = lane.pattern.map((value, index) => isHazamaPatternHit(value) ? index : -1).filter((index) => index >= 0);
    assert.ok(hitSteps.some((index) => index % 2 === 0) && hitSteps.some((index) => index % 2 === 1), `v401: ${section} ${laneName} must retain authored hits on both even and odd steps`);
    assert.equal(lane.pattern[15], "-", `v401: ${section} ${laneName} must keep an authored phrase-tail rest`);
    assert.equal(typeof lane.gate, "number", `v401: ${section} ${laneName} gate must be numeric`);
    assert.ok(Number.isFinite(lane.gate) && lane.gate >= 0.75 && lane.gate <= 0.90, `v401: ${section} ${laneName} gate must stay in 0.75..0.90`);
    if (laneName === "arp") {
      assert.ok(hitSteps.length >= 11 && hitSteps.length <= 12, `v401: ${section} arp should carry 11-12 deliberate hits (got ${hitSteps.length})`);
      assert.ok(HAZAMA_ARP_GATES.has(lane.gate), `v401: ${section} arp gate must stay at the published 0.82/0.84/0.86 values (got ${lane.gate})`);
    }
    if (laneName === "bassline") {
      assert.equal(hitSteps.length, 9, `v401: ${section} bass should carry the authored 9-hit pocket`);
      assert.equal(lane.gate, 0.86, `v401: ${section} bass gate must stay at the published 0.86 value`);
    }
    combinedHits += hitSteps.length;
  }
  if (activeLanes === 0) {
    assert.ok(["intro", "break"].includes(section), `v401: only intro/break may omit both HAZAMA melodic lanes (got ${section})`);
  } else {
    assert.ok(combinedHits >= 20 && combinedHits <= 21, `v401: ${section} authored arp+bass pocket should be 20-21 hits, safely below the 24-hit cap (got ${combinedHits})`);
  }
}
for (const [bandId, band] of Object.entries(bandsRegistry.bands || {})) {
  if (!Array.isArray(band.playback_modes) || !band.playback_modes.includes("synth")) continue;
  const pattern = band.drum_frames_pattern || "presets/drum-frames-tabasco-{songid}.json";
  for (const song of band.songs || []) {
    const framePath = pattern.replace("{songid}", song.id);
    assert.ok(sw.includes(`"${framePath}"`), `${bandId}/${song.id} AI frame should be precached for fresh/offline Band Room parity`);
  }
}
assert.equal(directKaraokeRequested("?band=hazama&mode=stems&mix=karaoke"), true, "mix=karaoke should activate the explicit session-only KARAOKE route");
assert.equal(directKaraokeRequested("?band=hazama&mode=stems"), false, "A normal original route must not silently activate KARAOKE");
assert.deepEqual(
  { ...karaokeStemToggleState(true, { vocals: true, drums: false, bass: false, other: false }) },
  { vocals: false, drums: true, bass: true, other: true },
  "Activating KARAOKE should produce the canonical vocal-off backing mix"
);
assert.deepEqual(
  { ...karaokeStemToggleState(false, { vocals: false, drums: false, bass: true, other: false }) },
  { vocals: true, drums: false, bass: true, other: false },
  "Leaving KARAOKE should restore only vocals and preserve the user's non-vocal stem mutes"
);
assert.equal(stemKaraokeActiveFromState("stems", { vocals: false, drums: true, bass: true, other: true }), true, "Canonical original vocal-off state should be identified as KARAOKE");
assert.equal(stemKaraokeActiveFromState("stems", { vocals: false, drums: true, bass: false, other: true }), false, "A custom backing mix should not be mislabeled as canonical KARAOKE");
assert.equal(stemKaraokeActiveFromState("synth", { vocals: false, drums: true, bass: true, other: true }), false, "AI mode must never be labeled as original-stem KARAOKE");
assert.equal(togglePreferenceIsSessionOnly("br-toggle-stem-vocals"), true, "Original vocal mute should remain session-only");
assert.equal(togglePreferenceIsSessionOnly("br-toggle-stem-bass"), false, "Non-vocal stem preferences should remain persistable");
const provisionalAiContext = windowMock.BandRoomTestHooks?.provisionalAiContext;
assert.equal(provisionalAiContext(hazama02, hazamaBand), "01 authored frames共有・02固有AIなし", "02 START context should name its shared authored data and missing track-specific AI without promising bit-identical runtime variation");
const synthDefaultToggleState = windowMock.BandRoomTestHooks?.synthDefaultToggleState;
assert.deepEqual(
  { ...synthDefaultToggleState(hazamaBand) },
  { drums: true, bass: true, guitar: false, voice: true, chords: true, arp: true, click: false },
  "HAZAMA defaults should restore its guitar-off/arp-on palette rather than a generic all-on mix"
);
assert.deepEqual(
  { ...synthDefaultToggleState(bandsRegistry.bands.tabasco) },
  { drums: true, bass: true, guitar: true, voice: true, chords: true, arp: false, click: false },
  "A palette-less band should restore the generic guitar-on/arp-off synth defaults"
);
const originalGetElementById = documentMock.getElementById;
const stemToggleEvents = [];
const fakeVocalToggle = {
  checked: true,
  dispatchEvent(event) { stemToggleEvents.push(event.type); }
};
documentMock.getElementById = (id) => id === "br-toggle-stem-vocals" ? fakeVocalToggle : null;
assert.equal(setStemToggleChecked("vocals", false), true, "Shared stem setter should report a real state change");
assert.equal(fakeVocalToggle.checked, false, "Shared stem setter should update the checkbox state");
assert.deepEqual(stemToggleEvents, ["change"], "Shared stem setter should emit change so player mute, mode status, and START context refresh together");
assert.equal(setStemToggleChecked("vocals", false), false, "Shared stem setter should not emit duplicate no-op changes");
documentMock.getElementById = originalGetElementById;
const extractLyricsForSong = windowMock.BandRoomTestHooks?.extractLyricsForSong;
assert.equal(typeof extractLyricsForSong, "function", "Lyrics heading matching should be exposed for regression tests");
const hazamaLyricsFixture = "## 01 Still Moving\n\n[verse]\n01 words\n\n## 03 Other Song\n\nother words";
assert.match(extractLyricsForSong(hazamaLyricsFixture, "Still Moving") || "", /01 words/, "Exact HAZAMA 01 heading should load its lyrics");
assert.equal(extractLyricsForSong(hazamaLyricsFixture, "Still Moving (Hard)"), null, "HAZAMA 02 must not inherit 01 lyrics through a shared title prefix");
assert.match(extractLyricsForSong("## 01 TABASCO - wake-up chant\n\n[verse]\nlegacy words", "TABASCO") || "", /legacy words/, "A complete title may keep the existing descriptive heading suffix");
assert.deepEqual(Array.from(playbackModesForBand(bandsRegistry.bands?.tabasco)), ["stems", "synth"], "Bands without an explicit capability list should keep both legacy modes");
assert.equal(preferredPlaybackModeForBand(bandsRegistry.bands?.tabasco, "stems"), "stems", "Tabasco should preserve the original-stems entry");
const hazamaEntry = resolveBandPlaybackMode(hazamaBand, "hazama", "stems", null);
assert.deepEqual(
  { mode: hazamaEntry.mode, forcedByBandId: hazamaEntry.forcedByBandId },
  { mode: "stems", forcedByBandId: null },
  "Tabasco stems -> HAZAMA should keep the stems mode without forcing (both bands support it since v397)"
);
const tabascoReturn = resolveBandPlaybackMode(bandsRegistry.bands?.tabasco, "tabasco", hazamaEntry.mode, hazamaEntry.forcedByBandId);
assert.deepEqual(
  { mode: tabascoReturn.mode, forcedByBandId: tabascoReturn.forcedByBandId },
  { mode: "stems", forcedByBandId: null },
  "HAZAMA -> Tabasco should return to Tabasco's original-stems entry rather than leak the forced synth mode"
);
const hazamaAiToTabasco = resolveBandPlaybackModeTransition(bandsRegistry, "hazama", "tabasco", "synth", null);
assert.deepEqual(
  { mode: hazamaAiToTabasco.mode, forcedByBandId: hazamaAiToTabasco.forcedByBandId },
  { mode: "stems", forcedByBandId: null },
  "Explicit HAZAMA AI -> Tabasco must return to Tabasco original even though both bands support synth"
);
const intentionalTabascoSynth = resolveBandPlaybackMode(bandsRegistry.bands?.tabasco, "tabasco", "synth", null);
assert.equal(intentionalTabascoSynth.mode, "synth", "A user-selected supported Tabasco synth mode should remain intentional");
const tabascoSynthSameBand = resolveBandPlaybackModeTransition(bandsRegistry, "tabasco", "tabasco", "synth", null);
assert.equal(tabascoSynthSameBand.mode, "synth", "A user-selected Tabasco AI mode should remain intentional when no review-band exit occurs");
const startContract = {
  stopSeq: 3,
  songSwitchSeq: 4,
  modeSwitchSeq: 5,
  bandId: "tabasco",
  songId: "hey",
  mode: "stems"
};
assert.equal(playbackStartContractMatches(startContract, { ...startContract }), true, "Unchanged START selection snapshot should remain valid");
for (const [field, value] of [["stopSeq", 4], ["songSwitchSeq", 6], ["modeSwitchSeq", 7], ["bandId", "hazama"], ["songId", "yoru"], ["mode", "synth"]]) {
  assert.equal(
    playbackStartContractMatches(startContract, { ...startContract, [field]: value }),
    false,
    `START should abort when ${field} changes during async preparation`
  );
}
windowMock.Tone.context = { state: "suspended" };
assert.equal(tonePlaybackContextReady(), false, "A suspended AudioContext must fail closed before playback UI enters playing");
windowMock.Tone.context.state = "running";
assert.equal(tonePlaybackContextReady(), true, "A running AudioContext should pass the START readiness gate");
delete windowMock.Tone.context;
assert.equal(tonePlaybackContextReady(), false, "A missing AudioContext must fail closed");
assert.equal(playbackSelectionTransitionInFlight(["playback-start"]), false, "START's own selector lock should not invalidate its snapshot");
assert.equal(playbackSelectionTransitionInFlight(["song-switch"]), true, "A song load in flight must block START");
assert.equal(playbackSelectionTransitionInFlight(["mode-switch"]), true, "A mode preparation in flight must block START");
assert.equal(playbackSelectionTransitionInFlight(["band-switch:9"]), true, "A band load in flight must block START");
const staleSongBusyReason = songSwitchBusyReason(8);
const newerBandBusyReason = "band-switch:9";
assert.notEqual(staleSongBusyReason, songSwitchBusyReason(10), "Concurrent song switches must have independent busy ownership");
const crossedSelectionReasons = new Set([staleSongBusyReason, newerBandBusyReason]);
crossedSelectionReasons.delete(staleSongBusyReason);
assert.equal(playbackSelectionTransitionInFlight(crossedSelectionReasons), true, "Releasing a stale song load must preserve the newer band lock");
crossedSelectionReasons.delete(newerBandBusyReason);
assert.equal(playbackSelectionTransitionInFlight(crossedSelectionReasons), false, "Song-to-band cancellation must leave no orphaned selector lock");
let resolveLateBridge;
let lateBridgeCurrent = true;
let lateBridgePauseCount = 0;
const lateBridgePlay = new Promise((resolve) => { resolveLateBridge = resolve; });
const guardedLateBridge = guardBackgroundBridgePlay(
  lateBridgePlay,
  { pause() { lateBridgePauseCount++; } },
  () => lateBridgeCurrent
);
lateBridgeCurrent = false;
resolveLateBridge();
await assert.rejects(guardedLateBridge, /stale background audio bridge attempt/, "A timed-out bridge must reject a later play resolution");
assert.equal(lateBridgePauseCount, 1, "A timed-out bridge must pause if its original play promise resolves late");
assert.equal(backgroundBridgeStaleAttemptShouldPause(1, 1, "failed"), true, "A stale attempt may clean up audio when no newer owner exists");
assert.equal(backgroundBridgeStaleAttemptShouldPause(1, 3, "pending"), false, "A stale attempt must not pause audio claimed by a newer pending attempt");
assert.equal(backgroundBridgeStaleAttemptShouldPause(1, 3, "active"), false, "A stale attempt must not pause audio claimed by a newer active attempt");
assert.equal(backgroundBridgeStaleAttemptShouldPause(1, 3, "failed"), true, "A stale attempt may clean up audio after the newer owner fails");
let resolveOldBridge;
let sharedBridgePauseCount = 0;
let oldBridgeCurrent = true;
let sharedController = { seq: 1, state: "pending" };
const oldBridgePlay = new Promise((resolve) => { resolveOldBridge = resolve; });
const guardedOldBridge = guardBackgroundBridgePlay(
  oldBridgePlay,
  { pause() { sharedBridgePauseCount++; } },
  () => oldBridgeCurrent,
  () => backgroundBridgeStaleAttemptShouldPause(1, sharedController.seq, sharedController.state)
);
oldBridgeCurrent = false;
sharedController = { seq: 3, state: "active" };
resolveOldBridge();
await assert.rejects(guardedOldBridge, /stale background audio bridge attempt/, "An old bridge should still reject after a newer owner takes over");
assert.equal(sharedBridgePauseCount, 0, "An old late play resolution must not pause the shared audio owned by a newer bridge");
assert.equal(backgroundBridgeSingleFlightDecision(false, 0, 0), "start", "No active bridge attempt should start immediately");
assert.equal(backgroundBridgeSingleFlightDecision(true, 7, 7), "share", "Duplicate lifecycle events should share the current bridge attempt");
assert.equal(backgroundBridgeSingleFlightDecision(true, 7, 8), "queue", "A rearm after stop should wait for the stale attempt before starting a new owner");
assert.equal(keyboardShortcutTargetIsInteractive({ tagName: "BUTTON" }), true, "Space on a focused button must keep native activation");
assert.equal(keyboardShortcutTargetIsInteractive({ tagName: "A" }), true, "Links must not be hijacked by global transport shortcuts");
assert.equal(keyboardShortcutTargetIsInteractive({ tagName: "DIV", isContentEditable: true }), true, "Contenteditable surfaces must keep text-entry keyboard behavior");
assert.equal(keyboardShortcutTargetIsInteractive({ tagName: "DIV", closest: () => ({}) }), true, "Nested elements inside interactive controls must be guarded");
assert.equal(keyboardShortcutTargetIsInteractive({ tagName: "DIV", closest: () => null }), false, "Non-interactive page background should retain global shortcuts");
let guardedShortcutSelector = "";
keyboardShortcutTargetIsInteractive({
  tagName: "SPAN",
  closest(selector) {
    guardedShortcutSelector = selector;
    return null;
  }
});
assert.match(guardedShortcutSelector, /button/, "Shortcut guard should inspect nested button content");
assert.match(guardedShortcutSelector, /(?:^|,\s*)a(?:,|$)/, "Shortcut guard should inspect nested links");
assert.match(guardedShortcutSelector, /summary/, "Shortcut guard should inspect disclosure summaries");
const migratedMixPrefs = migratePrefsForCurrentMix({
  sliders: {
    "br-vol-stem-drums": "92",
    "br-vol-stem-vocals": "68",
    "br-vol-stem-bass": "92",
    "br-vol-stem-other": "92",
    "br-vol-drums": "62",
    "br-vol-bass": "72",
    "br-vol-guitar": "62",
    "br-space-reverb": "22",
    "br-space-width": "62",
    "br-vfx-chorus": "22",
    "br-vfx-delay": "12",
    "br-vfx-reverb": "20"
  }
});
assert.equal(migratedMixPrefs.sliders["br-vol-stem-drums"], "92", "Old default stem drums should migrate to the v317 pressure level");
assert.equal(migratedMixPrefs.sliders["br-vol-stem-vocals"], "55", "Old default stem vocals should migrate to the v319 pressure level");
assert.equal(migratedMixPrefs.sliders["br-vol-stem-bass"], "91", "Old default stem bass should migrate to the v319 pressure level");
assert.equal(migratedMixPrefs.sliders["br-vol-stem-other"], "91", "Old default stem other should migrate to the v318 guitar pressure level");
assert.equal(migratedMixPrefs.sliders["br-vol-drums"], "52", "Old default AI drums should migrate to the v317 pressure level");
assert.equal(migratedMixPrefs.sliders["br-vol-bass"], "84", "Old default AI bass should migrate to the v319 pressure level");
assert.equal(migratedMixPrefs.sliders["br-vol-guitar"], "88", "Old default AI guitar should migrate to the v318 spark-pressure level");
assert.equal(migratedMixPrefs.sliders["br-space-reverb"], "14", "Old default master reverb should migrate to the v363 timing-safe room");
assert.equal(migratedMixPrefs.sliders["br-space-width"], "72", "Old default master width should migrate to the v313 wider image");
assert.equal(migratedMixPrefs.sliders["br-vfx-chorus"], "8", "Old default vocal chorus should migrate to the v363 tighter pocket");
assert.equal(migratedMixPrefs.sliders["br-vfx-delay"], "0", "Old default vocal echo should stay off for timing clarity");
assert.equal(migratedMixPrefs.sliders["br-vfx-reverb"], "7", "Old default vocal reverb should migrate to the v363 timing-safe room");
assert.equal(migratedMixPrefs.mixPrefsVersion, "v363-stem-vocal-pocket", "Migrated prefs should record current mix version");

// v289 mix rebalance migration: untouched part defaults move, custom stays.
const v289Mix = migratePrefsForCurrentMix({
  sliders: {
    "br-vol-drums": "58",   // v167 current default → v317 final 52
    "br-vol-guitar": "56",  // v167 current default -> v318 final 88
    "br-vol-chords": "40",  // v255 current default → 52
    "br-vol-bass": "33"     // custom — must NOT migrate
  }
});
assert.equal(v289Mix.sliders["br-vol-drums"], "52", "v317 should bring migrated AI drums back to the pressure level");
assert.equal(v289Mix.sliders["br-vol-guitar"], "88", "v318 should bring guitar forward 56->88 through the chained migrations");
assert.equal(v289Mix.sliders["br-vol-chords"], "62", "v301 should restore chord presence 40→62 through the chained migrations");
assert.equal(v289Mix.sliders["br-vol-bass"], "33", "v289 should preserve a custom bass level");

const verticalRoomPreset = source.match(/"vertical-room":\s*\{([^}]*)\}/)?.[1] || "";
assert.ok(verticalRoomPreset, "Band Room should include a vertical-room A/B mastering preset");
assert.match(verticalRoomPreset, /reverb:\s*30/, "vertical-room should push room depth without going ambient");
assert.match(verticalRoomPreset, /width:\s*60/, "vertical-room should keep the center stronger than the wide presets");
assert.match(verticalRoomPreset, /warmth:\s*12/, "vertical-room should add floor/body pressure");
assert.match(verticalRoomPreset, /loudness:\s*-1/, "vertical-room should not raise startup loudness");
assert.doesNotMatch(verticalRoomPreset, /synth_profile|chord_instrument|bass_instrument|guitar_instrument|voice_instrument|kit_source|guitar_on/, "vertical-room should be mastering-only and not alter AI instruments");
assert.match(html, /data-preset="vertical-room">live room<\/button>/, "Band Room should expose the live-room preset button");
assert.match(html, /band-room\.css\?v=br-125/, "Band Room HTML should reference the current CSS cache marker");
assert.match(html, /band-room\.js\?v=br-315/, "Band Room HTML should reference the current JS cache marker");
const swVersion = sw.match(/const VERSION = "(hazama-fm-v\d+)";/)?.[1];
const latestChangelogVersion = changelog.match(/hazama-fm-v\d+/)?.[0];
assert.match(swVersion || "", /^hazama-fm-v\d+$/, "Service worker should carry a well-formed cache version");
assert.equal(swVersion, latestChangelogVersion, "Service worker cache version should match the latest changelog entry");
assert.match(sw, /band-room\.css\?v=br-125/, "Service worker should precache the current Band Room CSS marker");
assert.match(sw, /band-room\.js\?v=br-315/, "Service worker should precache the current Band Room JS marker");
// v344: AI synth timbre uplift (bass sub / voice 3rd-formant+body / chord fat+filter-LFO / polish-bus body)
assert.match(source, /sub\.triggerAttackRelease\(f, dur, time/, "AI bass should layer a clean sub-oscillator for body (v344)");
assert.match(source, /const formant3 = new Tone\.Filter/, "AI vocal should add a 3rd formant for presence (v344)");
// v361 (voice-formant3 per profile): the makeVoiceBox full path reads `v.formant3 ?? 2600`,
// so a profile that omits formant3 silently collapses to an identical 2600 Hz presence band —
// erasing the per-profile vocal character that F1/F2 already differentiate. Lock that all 5
// vocal profiles define their own formant3, within the vocal presence range.
{
  const vocalBlocks = source.match(/vocal:\s*\{[^}]*\}/g) || [];
  assert.equal(vocalBlocks.length, 5, `KIT_PROFILES should define exactly 5 vocal blocks (found ${vocalBlocks.length})`);
  for (const vb of vocalBlocks) {
    const m = vb.match(/formant3:\s*(\d+)/);
    assert.ok(m, `every KIT_PROFILES vocal block must define its own formant3 (not silently fall back to 2600) — block starts: ${vb.slice(0, 48)}…`);
    const f3 = Number(m[1]);
    assert.ok(f3 >= 2000 && f3 <= 3500, `formant3 should sit in the vocal presence band 2000–3500 Hz (found ${f3})`);
  }
}
assert.match(source, /const lpLfo = light \? null : new Tone\.LFO/, "AI chord pad should get a slow filter sweep on the full path (v344)");
assert.match(source, /low: -0\.5, mid: 0\.8, high: 1\.5/, "AI polish bus should lift body without a brightness/level war (v344)");
assert.match(source, /const satLp  = new Tone\.Filter/, "AI polish bus parallel saturation should be low-passed to warmth, not fizz (v344)");
// v343: reconstruction stability — trigger budgets + voice-pressure relief
assert.match(source, /function checkPolyVoicePressure\(/, "Health watchdog should relieve PolySynth voice pressure (v343)");
assert.match(source, /checkPolyVoicePressure\("watchdog"\)/, "Voice-pressure check should run on the playback health watchdog (v343)");
assert.match(source, /for \(let st = 0; st < 16; st \+= 2\)/, "Sakanaction arp should stay at 8ths — inside the maxPolyphony budget (v343)");
// v342: AI vocal — default ON + sung expression
for (const asset of ["audio/physical-band/stage-sound.mjs?v=2", "audio/physical-band/live-stage.mjs?v=5",
  "audio/physical-band/live-phrasing.mjs?v=2",
  "audio/physical-band/voice-model.mjs?v=1",
  "audio/physical-band/voice-worker.mjs?v=1",
  "audio/physical-band/english-worker.mjs?v=2", "audio/physical-band/english-singer.mjs?v=2",
  "audio/physical-band/english-panel.mjs?v=2",
    "audio/physical-band/bank.mjs?v=7", "audio/physical-band/bank-worker.mjs?v=7", "audio/physical-band/instruments.mjs?v=13"]) {
  assert.ok(sw.includes('"' + asset + '"'), asset + " should be available offline");
}
assert.match(html, /id="br-arcb-arrangement"[^>]*><option value="live" selected>/);
assert.match(html, /<option value="band">楽器を再演/);
for (const [id, pressed] of [["recorded", true], ["revoice", false], ["solo", false]]) {
  assert.ok(html.includes('id="br-arcb-'+id+'" aria-pressed="'+pressed+'"'));
}
assert.doesNotMatch(html, /歌の音程が未採譜|掛け声の音程/);
assert.match(html, /id="br-toggle-voice" checked/, "AI vocal should default ON now that it sings the real melody (v342)");
assert.match(source, /"br-toggle-voice": \{ old: false, current: true \}/, "The v254 voice-OFF default should migrate back ON (v342)");
assert.match(source, /function playTranscribedVocalBar\(/, "Vocal should sing with expression (legato portamento, v342)");
assert.match(source, /voiceSynth\.portamento = legato \? 0\.055 : 0/, "Singable steps should glide; leaps and entries re-attack (v342)");
// v339: AI 再構築 (style reconstruction)
assert.match(html, /id="br-reconstruct-style"/, "Band Room should expose the AI 再構築 style selector");
assert.match(source, /const reconstructParts = \{ drums: "off", bass: "off", guitar: "off", chords: "off" \}/, "AI 再構築 matrix should default all parts to 忠実 (v340)");
assert.match(html, /id="br-reconstruct-drums"/, "Matrix should expose a per-part drums style select (v340)");
assert.match(html, /id="br-reconstruct-chords"/, "Matrix should expose a per-part chords style select (v340)");
assert.match(source, /function reconstructDrumBar\(/, "AI 再構築 should generate the style drum groove");
assert.match(source, /function reconstructBassBar\(/, "AI 再構築 should re-rhythm the real bass pitches");
assert.match(source, /function reconstructChordBar\(/, "AI 再構築 should swap the pad for style comping");
assert.match(source, /drumStyle !== "off"\) return reconstructDrumBar\(time, subTime, drumStyle\)/, "The drums part's style should take over the transcribed kit (v340 matrix)");
// v324/v325: transcribed-line playback (pilot human-fly → all songs)
assert.match(source, /function playTranscribedBar\(/, "AI agents should support transcribed-line playback (v324)");
assert.match(source, /playTranscribedBar\(synthBass, "bass_line"/, "Bass agent should play the transcribed line when present");
assert.match(source, /if \(playTranscribedVocalBar\(ctx, time\)\) return;/, "Voice agent should sing the transcribed melody with expression (v342)");
assert.match(source, /function playTranscribedGuitarBar\(ctx, time\)/, "Guitar agent should support transcribed strum playback");
assert.match(source, /playTranscribedGuitarBar\(ctx, time\)/, "Guitar agent should prefer transcribed guitar rows before generated comping");
assert.match(source, /hasTranscribedLine\("guitar_line"\)/, "Scheduler should run guitar when transcribed guitar rows exist");
assert.match(source, /frequency:\s*8600/, "Sampler guitar should keep the brighter v330 lowpass");
assert.match(source, /maxCutoff:\s*9800/, "Velocity sampler should open the guitar pick cutoff lane");
assert.match(source, /frequency: g\.lpFreq, type: "lowpass", Q: 0\.7, rolloff: -24/, "Synth guitar fallback should use the v345 profile-driven steep cab lowpass");
const TRANSCRIBED_SONGS = ["tabasco", "hey", "i-got-a-feeling", "under-the-moon", "electric-sheep", "human-fly", "sister"];
let bassLineSongs = 0;
let guitarLineSongs = 0;
let guitarEvents = [];
for (const songId of TRANSCRIBED_SONGS) {
  const songData = JSON.parse(readFileSync(`presets/drum-frames-tabasco-${songId}.json`, "utf8"));
  assert.ok(sw.includes('"presets/arcb-groove/' + songId + '.json"'));
  assert.equal(!!songData.vocal_melody, !['tabasco', 'electric-sheep'].includes(songId));
  for (const key of ["bass_line", "vocal_melody", "guitar_line", "drum_line"]) {
    const line = songData[key];
    if (!line) continue;  // thin transcriptions are skipped by the quality gate
    assert.ok(Array.isArray(line.events) && line.events.length >= 30, `${songId} ${key} should carry real coverage when embedded`);
    assert.ok(line.events.every((ev) => Array.isArray(ev) && ev.length === 5 && ev[1] >= 0 && ev[1] < 16), `${songId} ${key} events should be [bar,step16,durSteps,midi,vel] rows`);
    for (let i = 1; i < line.events.length; i++) {
      const a = line.events[i - 1], b = line.events[i];
      assert.ok(b[0] > a[0] || (b[0] === a[0] && b[1] >= a[1]), `${songId} ${key} events must be time-ordered for per-bar indexing`);
    }
  }
  if (songData.bass_line) {
    bassLineSongs++;
    assert.ok(songData.chord_progression_legacy, `${songId} replaced chords from bass — must keep the legacy progression for rollback`);
  }
  if (songData.guitar_line) {
    guitarLineSongs++;
    guitarEvents = guitarEvents.concat(songData.guitar_line.events);
  }
}
assert.ok(bassLineSongs >= 5, `most songs should carry a transcribed bass line (got ${bassLineSongs}/7)`);
assert.equal(guitarLineSongs, 7, `all Tabasco songs should carry a transcribed guitar line (got ${guitarLineSongs}/7)`);
assert.ok(guitarEvents.some((ev) => !Number.isInteger(ev[1]) || !Number.isInteger(ev[2])), "guitar_line should preserve fractional timing/duration feel");
assert.ok(new Set(guitarEvents.map((ev) => ev[4])).size >= 8, "guitar_line should preserve varied velocity instead of fixed MIDI hits");
const humanFlyData = JSON.parse(readFileSync("presets/drum-frames-tabasco-human-fly.json", "utf8"));
assert.ok(humanFlyData.bass_line.events.length >= 100 && humanFlyData.vocal_melody.events.length >= 100 && humanFlyData.guitar_line.events.length >= 100, "human-fly pilot quality pin (>=100 notes/strums each)");
const selectPriorityDrumRows = windowMock.BandRoomTestHooks?.selectPriorityDrumRows;
const selectVelocitySlotRows = windowMock.BandRoomTestHooks?.selectVelocitySlotRows;
assert.equal(typeof selectPriorityDrumRows, "function", "Light drum selection should be testable from the actual Band Room code");
assert.equal(typeof selectVelocitySlotRows, "function", "Previous velocity-slot selection should remain available for parity checks");
for (const songId of TRANSCRIBED_SONGS) {
  const songData = JSON.parse(readFileSync(`presets/drum-frames-tabasco-${songId}.json`, "utf8"));
  if (!songData.drum_line?.events?.length) continue;
  const byBar = new Map();
  for (const row of songData.drum_line.events) {
    if (!byBar.has(row[0])) byBar.set(row[0], []);
    byBar.get(row[0]).push(row);
  }
  for (const [bar, rows] of byBar) {
    const selected = selectPriorityDrumRows(rows, 8);
    const previous = rows.length <= 8 ? rows : selectVelocitySlotRows(rows, 8);
    assert.ok(selected.length <= 8, `${songId} bar ${bar}: iPhone drum budget stays at eight`);
    const core = rows.filter((row) => [0, 1, 3].includes(row[3]));
    const keptCore = selected.filter((row) => [0, 1, 3].includes(row[3]));
    assert.equal(keptCore.length, Math.min(core.length, 8), `${songId} bar ${bar}: no hat may evict kick, snare or crash`);
    for (const drumClass of [0, 1, 3]) {
      assert.ok(selected.filter((row) => row[3] === drumClass).length >=
        previous.filter((row) => row[3] === drumClass).length,
        `${songId} bar ${bar}: class ${drumClass} must not regress from the previous light selection`);
    }
  }
}
assert.match(source, /checked && !hasTranscribedLine\("drum_line"\)/,
  "A transcribed song must not receive a synthetic section-entry crash on top of its performance");
assert.match(html, /class="br-details br-sound-mix"/, "Sound controls should be consolidated into one sound mix details panel");
assert.match(html, /id="br-sound-mix"/, "Band Room should expose the consolidated sound mix section");
assert.doesNotMatch(html, /<summary>[^<]*vocal FX/i, "Vocal FX should not be a separate details panel");
assert.doesNotMatch(html, /<summary>[^<]*volume mixer/i, "Volume mixer should not be a separate details panel");
assert.match(source, /bandIds\.length === 1[\s\S]*br-album-plaque/, "Single-band registry should render a non-button album plaque");
assert.doesNotMatch(html, /@magenta\/music@1\.23\.1\/es6\/core\.js/, "Band Room should lazy-load Magenta only when AI fill is used");
assert.doesNotMatch(html, /@magenta\/music@1\.23\.1\/es6\/music_rnn\.js/, "Band Room should lazy-load Magenta RNN only when AI fill is used");
assert.doesNotMatch(html, /@tonejs\/midi@2\.0\.28\/build\/Midi\.min\.js/, "Band Room should lazy-load @tonejs/midi only when MIDI import is used");
const sourceSection = (startMarker, endMarker, maxLength = 12000) => {
  const start = source.indexOf(startMarker);
  assert.ok(start >= 0, `Expected source marker: ${startMarker}`);
  const end = source.indexOf(endMarker, start + startMarker.length);
  assert.ok(end > start, `Expected source boundary after ${startMarker}: ${endMarker}`);
  return source.slice(start, Math.min(end, start + maxLength));
};
const startPlaybackSource = sourceSection("async function startPlayback(opts = {})", "async function startPlaybackBoot(opts = {})");
const startPlaybackBootSource = sourceSection("async function startPlaybackBoot(opts = {})", "function tonePlaybackContextReady()");
{
  const status = { textContent: "stems loaded (4/4)" };
  let report = { roomRateFallback: false, dub: null };
  const context = { coherentStemMix: { diagnostics: () => report },
    $: id => id === "br-stems-status" ? status : null,
    setStemsStatus: value => { status.textContent = value; },
    STEM_NAMES: ["vocals", "drums", "bass", "other"],
    stemPlayers: { vocals: {}, drums: {}, bass: {}, other: {} } };
  vm.runInNewContext(sourceSection("function syncRecordedMixFallbackStatus()", "function syncRecordedDub()"), context);
  context.syncRecordedMixFallbackStatus();
  assert.equal(status.textContent, "stems loaded (4/4)");
  report = { roomRateFallback: false, dub: { springRateFallback: true } };
  context.syncRecordedMixFallbackStatus();
  assert.match(status.textContent, /互換再生中/);
  report = { roomRateFallback: false, dub: null };
  context.syncRecordedMixFallbackStatus();
  assert.equal(status.textContent, "stems loaded (4/4)");
  status.textContent = "loading stems";
  context.syncRecordedMixFallbackStatus();
  assert.equal(status.textContent, "loading stems", "Recovery must not overwrite unrelated progress");
}
// A failed iPhone start must expose a useful, bounded reason without requiring
// the user to clear their saved audio settings. Exercise the real catch path.
{
  let status = "", busy = false;
  const state = { started: false, starting: false };
  const context = { state, console: { warn() {} },
    playbackSelectionTransitionInFlight: () => false,
    createPlaybackStartContract: () => ({}), window: { dispatchEvent() {} }, CustomEvent: class {},
    setButtonState() {}, setStartStatus(text) { status = text; },
    setPlaybackStartSelectionBusy(value) { busy = value; },
    yieldToUi: async () => {}, playbackStartStillAllowed: () => true,
    startPlaybackBoot: async ({ startTrace }) => {
      startTrace.step = "パート別の再生";
      throw new TypeError("audio node failed https://example.invalid/private-token");
    },
    stopPlayback() {}, releaseSustainedSynths() {} };
  vm.runInNewContext(startPlaybackSource, context);
  assert.equal(await context.startPlayback(), false);
  assert.match(status, /パート別の再生: audio node failed \[URL\]/);
  assert.doesNotMatch(status, /private-token|RESET AUDIO/);
  assert.equal(state.started, false); assert.equal(state.starting, false); assert.equal(busy, false);
}
const playbackContractSource = sourceSection("function applyBandPlaybackModeContract(previousBandId = null)", "// v213: per-band / per-song kit profile");
const selectBandSource = sourceSection("async function selectBand(bandId)", "// v99: render the per-voice override grid");
const loadSongSource = sourceSection("async function loadSong(songId, options = {})", "function syncTrackButtons()");
const switchToSongSource = sourceSection("async function switchToSong(songId, options = {})", "async function selectAdjacentSong(delta)");
const triggerBassSeqAgentSource = sourceSection("function triggerBassSeqAgent(ctx, time)", "// ---- Scheduler");
const switchPlaybackModeSource = sourceSection("async function switchPlaybackMode(newMode)", "function removeBandRoomAudioState(reason = \"reset\")");
const bindUiSource = sourceSection("function bindUI()", "// ---- Band registry loader", 100000);
const bridgeSingleFlightSource = sourceSection("function startBackgroundAudioBridge(options = {})", "async function startBackgroundAudioBridgeAttempt(options = {})");
const bridgeStartSource = sourceSection("async function startBackgroundAudioBridgeAttempt(options = {})", "function stopBackgroundAudioBridge()");
const domBootStart = source.indexOf("async function bootBandRoom() {");
assert.ok(domBootStart >= 0, "Band Room DOM boot function should exist");
assert.ok(source.includes('window.addEventListener("DOMContentLoaded", bootBandRoom, {once:true})'), "The practice player must wait for the DOM if it loads early");
assert.ok(source.includes('document.readyState === "complete") bootBandRoom()'), "The ordered practice loader can finish after DOMContentLoaded");
const domBootSource = source.slice(domBootStart, domBootStart + 10000);
assert.match(source, /async function preparePlaybackAssetsForCurrentMode\(/, "START should delegate to mode-specific asset preparation");
assert.match(source, /async function prepareSynthPlaybackAssets\(/, "AI playback assets should have a dedicated lazy prep path");
assert.match(source, /async function prepareStemPlaybackAssets\(/, "Original stems should have a dedicated prep path");
assert.match(startPlaybackBootSource, /const playbackReady = await preparePlaybackAssetsForCurrentMode\("start"\)/, "START should retain the mode-specific preparation result");
assert.match(startPlaybackBootSource, /if \(!playbackReady\) \{[\s\S]{0,900}abortPlaybackStart\("assets-unavailable"\)[\s\S]{0,900}return false;/, "Failed asset preparation must not advance the UI into a silent playing state");
assert.match(startPlaybackBootSource, /await Tone\.start\(\)[\s\S]{0,500}catch \(e\) \{[\s\S]{0,500}abortPlaybackStart\("tone-start-failed"\)[\s\S]{0,500}return false;/, "Tone.start rejection must fail closed instead of reporting silent playback");
assert.match(startPlaybackBootSource, /tonePlaybackContextReady\(\)[\s\S]{0,500}abortPlaybackStart\("tone-context-suspended"\)/, "A non-running AudioContext must fail closed");
assert.equal((startPlaybackBootSource.match(/tonePlaybackContextReady\(\)/g) || []).length, 2, "AudioContext should be checked after Tone.start and again after async asset/bridge preparation");
assert.match(startPlaybackBootSource, /playbackStartStillAllowed\(opts\.startContract\)/, "START should revalidate its band/song/mode snapshot after async preparation");
assert.match(startPlaybackBootSource, /state\.started = true;[\s\S]{0,1200}return true;/, "START should return success only after the playing state is committed");
assert.ok(
  startPlaybackBootSource.indexOf('await preparePlaybackAssetsForCurrentMode("start")') < startPlaybackBootSource.indexOf("resetPlaybackClock(stemOffsetSec)"),
  "The playback clock should start only after async stem/AI preparation completes"
);
assert.match(startPlaybackSource, /setPlaybackStartSelectionBusy\(true\)/, "START should lock band, track, and mode selectors while preparing");
assert.match(startPlaybackSource, /playbackSelectionTransitionInFlight\(\)[\s\S]{0,500}return false;/, "START should refuse stale song data while a song or mode transition is already active");
assert.match(startPlaybackSource, /finally \{[\s\S]{0,300}setPlaybackStartSelectionBusy\(false\)/, "START should always release its selector busy state");
assert.match(domBootSource, /applyBandPlaybackModeContract\(\);[\s\S]{0,1200}await loadSong\(state\.currentSongId\)/, "Boot should apply each band's playback contract before preparing its first song");
assert.match(domBootSource, /requestedSongId = p\.get\("song"\)[\s\S]{0,600}requestedSong \|\| firstSongForBand/, "Direct audition links should preserve a requested HAZAMA 01/02 song");
assert.match(domBootSource, /directMode = p\.get\("mode"\)[\s\S]{0,500}bandSupportsPlaybackMode\(currentBand\(\), directMode\)/, "Direct audition links should accept only a supported stems/synth mode");
assert.match(playbackContractSource, /radio\.disabled = !supported/, "HAZAMA deep-link boot should disable unsupported stems controls");
assert.match(source, /if \(!bandSupportsPlaybackMode\(currentBand\(\), newMode\)\)/, "Mode switching should reject playback modes a band does not provide");
assert.match(loadSongSource, /state\.barCount = 0;[\s\S]{0,1600}renderSectionNav\(\);[\s\S]{0,300}updateSectionDisplay\(\);[\s\S]{0,200}updateChordDisplay\(\);/, "A stopped song or band change should refresh the visible section/chord at its reset 0:00 position");
assert.match(selectBandSource, /state\.currentBandId = previous\.bandId;[\s\S]{0,900}state\.songData = previous\.songData;/, "Failed band loads should restore the previous playable selection atomically");
assert.match(selectBandSource, /updateMediaSession\("paused"\)/, "Failed band loads should leave OS playback state paused");
assert.match(selectBandSource, /const busyReason = `band-switch:\$\{switchSeq\}`[\s\S]{0,500}setTrackSelectorBusy\(true, "loading band\.\.\.", busyReason\)/, "Band loads should own an independent busy reason that blocks START");
assert.match(selectBandSource, /setBandAndModeSelectionBusy\(false, busyReason\)[\s\S]{0,300}const restarted = await startPlayback/, "Completed band loads should hand selector ownership to START before resuming");
assert.match(selectBandSource, /const restarted = await startPlayback\(\)[\s\S]{0,500}if \(!restarted\)[\s\S]{0,500}updateMediaSession\("paused"\)/, "A band that loads but cannot resume should leave MediaSession paused");
assert.match(switchToSongSource, /const busyReason = songSwitchBusyReason\(switchSeq\)[\s\S]{0,300}setTrackSelectorBusy\(true, "loading track\.\.\.", busyReason\)/, "Each song load should own a sequence-specific selector reason");
assert.match(switchToSongSource, /setTrackSelectorBusy\(false, "", busyReason\)[\s\S]{0,500}const restarted = await startPlayback/, "Completed song loads should hand selector ownership to START before resuming");
assert.match(switchToSongSource, /finally \{\s*setTrackSelectorBusy\(false, "", busyReason\);\s*\}/, "A cancelled stale song load should always release only its own selector reason");
assert.match(switchPlaybackModeSource, /playbackModeSwitchInFlight = true[\s\S]{0,500}setTrackSelectorBusy\(true, busyText, "mode-switch"\)/, "Mode preparation should own an independent busy reason and reject rapid competing switches");
assert.doesNotMatch(bindUiSource, /startPlayback\(\)\.then\(\(\) => start(?:Recording|StemsPack)\(\)\)/, "Recording must not start after a failed playback promise");
assert.match(bindUiSource, /await runAfterPlaybackStarts\(startRecording\)/, "Master recording should require confirmed playback success");
assert.match(bindUiSource, /await runAfterPlaybackStarts\(startStemsPack\)/, "Stem recording should require confirmed playback success");
assert.match(bridgeStartSource, /await waitForBackgroundBridgePlay\(guardedResult\)/, "An optional media bridge must not leave START pending forever");
assert.match(bridgeStartSource, /guardBackgroundBridgePlay\([\s\S]{0,500}attemptSeq === backgroundBridgeAttemptSeq/, "Bridge play should be guarded by an attempt generation");
assert.match(bridgeStartSource, /backgroundBridgeStaleAttemptShouldPause\(\s*attemptSeq,\s*backgroundBridgeControllerSeq,\s*backgroundBridgeControllerState\s*\)/, "A stale bridge should respect the newer shared-audio owner");
assert.match(bridgeStartSource, /backgroundBridgeAttemptSeq\+\+[\s\S]{0,300}audio\.pause\(\)/, "Bridge timeout/error should invalidate the attempt and pause the hidden audio element");
assert.match(bridgeSingleFlightSource, /decision === "share"[\s\S]{0,300}return backgroundBridgeStartPromise/, "Overlapping bridge lifecycle events should share one current attempt");
assert.match(bridgeSingleFlightSource, /decision === "queue"[\s\S]{0,500}pending\.then/, "A stopped stale bridge should settle before a replacement attempt starts");
assert.match(html, /id="br-mode-status"[^>]*role="status"[^>]*aria-live="polite"/, "Band-specific playback limitations should be announced next to the mode controls");
assert.doesNotMatch(html, /HAZAMA は AI 再現専用/, "The quick guide must not retain the pre-v397 HAZAMA synth-only claim");
assert.match(html, /HAZAMA 02[\s\S]{0,260}02固有ではなく[\s\S]{0,160}01 の frames[\s\S]{0,160}比較基準は02の 📻 原音/, "The quick guide should clearly disclose HAZAMA 02's non-specific provisional AI recreation");
assert.match(html, /data-toggle-all="stems-karaoke">歌う（声を消す）<\/button>/, "Original stems should expose the vocal karaoke action in the primary layer controls");
for (const part of ["vocals", "bass", "drums", "other"]) {
  const values = windowMock.BandRoomTestHooks.practiceStemToggleState(part);
  assert.equal(values[part], false);
  assert.equal(Object.values(values).filter(Boolean).length, 3, "Exactly the selected part should be removed");
}
assert.deepEqual({ ...windowMock.BandRoomTestHooks.practiceStemToggleState("drums-only") },
  { vocals: false, drums: true, bass: false, other: false }, "Solo the recorded drums without losing the playhead");
{
  let started = false, busy = false, mode = "stems";
  const calls = [];
  const fixture = {
    state: { songData: { bpm: 120 }, get started() { return started; } }, stemPracticeReady: true,
    get currentMode() { return mode; }, playbackSelectionTransitionInFlight: () => busy,
    playbackDurationSec: () => 212, transcribedPerformanceBpm: data => data.bpm,
    clearLoopRange() {}, refreshLoopVisuals() {}, cancelDrumTurns() {}, cancelLoopReturn: () => calls.push("cancel pending return"),
    playbackStructure: () => [{section:"intro"}, {section:"chorus"}], sectionStartSecond: i => i * 24,
    applyStemPracticePart: p => calls.push(p),
    seekToPlaybackSecond: t => calls.push(t), startPlayback: () => calls.push("start")
  };
  vm.runInNewContext(sourceSection("function drumRehearsalLoop(", "function shareableStemMix("), fixture);
  fixture.rehearseDrums(190,true); assert.deepEqual(calls.splice(0), ["drums",186,"start"]);
  started=true;
  fixture.rehearseDrums(1,true); assert.deepEqual(calls.splice(0), ["drums",0]);
  fixture.rehearseDrums(190,false); assert.deepEqual(calls.splice(0), ["drums-only",190]);
  for (const invalid of [null, NaN, -1, 212]) fixture.rehearseDrums(invalid,true);
  busy=true; fixture.rehearseDrums(190,true); busy=false; mode="synth"; fixture.rehearseDrums(190,true);
  assert.deepEqual(calls, []);
  mode="stems";
  fixture.state.loopA=1; fixture.state.loopB=1;
  fixture.rehearseDrums(190,false); fixture.rehearseDrums(null,true);
  assert.deepEqual(calls, ["cancel pending return","drums-only",24,"cancel pending return","drums",20]);
}
assert.equal(windowMock.BandRoomTestHooks.practiceStemToggleState("invalid"), null);
assert.ok(Object.values(windowMock.BandRoomTestHooks.practiceStemToggleState("all")).every(Boolean));
assert.ok(Object.values(windowMock.BandRoomTestHooks.practiceStemToggleState("off")).every((x) => !x));
// Follow a notebook link after an earlier rehearsal muted the bass.
// Changing a volume later must not save temporary stems or mastering.
for (const [mix,profile,part] of [
  ["blend","blend","all"], ["dub","dub","all"], ["dense","dense","all"], ["live","live","all"],
  ["minus-bass","blend","bass"], ["minus-guitar","blend","other"], ["minus-drums","blend","drums"],
  ["drums-only","blend","drums-only"], ["karaoke","blend","vocals"], ["__proto__",null,null]
]) {
  const stems = ["vocals","bass","drums","other"];
  const boxes = Object.fromEntries(stems.map(stem => ["br-toggle-stem-"+stem,{id:"br-toggle-stem-"+stem,checked:stem !== "bass"}]));
  let saved, chosen;
  const fixture = {
    state:{currentBandId:"tabasco"}, currentMode:"stems", originalMastering:"live", linkedStemPrefs:null, drumTurnsSession:null,
    currentBand:()=>({}), humanFlyDubSupported:()=>true, STEM_NAMES:stems, $:id=>boxes[id],
    document:{querySelectorAll:selector=>selector.includes("checkbox")?Object.values(boxes):[]},
    setOriginalMastering:value=>{fixture.originalMastering=value;}, togglePreferenceIsSessionOnly:()=>false,
    applyStemPracticePart:value=>{
      chosen=value;
      const settings=windowMock.BandRoomTestHooks.practiceStemToggleState(value);
      for (const stem of stems) boxes["br-toggle-stem-"+stem].checked=settings[stem];
    },
    setStemKaraokeActive:()=>fixture.applyStemPracticePart("vocals"),
    BANDROOM_STORAGE_SCHEMA_VERSION:1, MIX_PREFS_VERSION:1, PREFS_KEY:"prefs", BANDROOM_STORAGE_SCHEMA_KEY:"schema",
    safeLocalStorageSet:(k,v)=>{if(k==="prefs")saved=JSON.parse(v);}
  };
  vm.runInNewContext(sourceSection("function applyLinkedStemMix(","function syncStemPracticeControls(")+
    sourceSection("function savePrefs()","function applyPrefs("),fixture);
  fixture.applyLinkedStemMix(mix);
  assert.equal(chosen??null,part);
  assert.equal(fixture.originalMastering,profile??"live");
  fixture.savePrefs();
  assert.equal(saved.originalMastering,"live");
  assert.equal(saved.toggles["br-toggle-stem-bass"],false);
  assert.equal(saved.toggles["br-toggle-stem-drums"],true);
  fixture.linkedStemPrefs=null;
  fixture.savePrefs();
  assert.equal(saved.originalMastering,profile??"live");
  assert.equal(saved.toggles["br-toggle-stem-bass"],boxes["br-toggle-stem-bass"].checked);
}
for (const action of ["synth-on", "synth-off"]) {
  assert.match(bindUiSource, new RegExp(`action === "${action}"[\\s\\S]{0,300}\\[[^\\]]*"arp"[^\\]]*\\]`), `${action} should include the HAZAMA arp lane so layer-isolation listening is truthful`);
}
assert.match(bindUiSource, /else \{[\s\S]{0,180}synthDefaultToggleState\(\)/, "defaults should restore the current band's palette-aware synth layer state");
assert.match(bindUiSource, /let synthBulkToggleDepth = 0;[\s\S]{0,500}synthBulkToggleDepth > 0/, "Per-layer async preparation should be suppressed while a bulk layer state is being applied");
assert.match(bindUiSource, /\["synth-on", "synth-off", "synth-default"\]\.includes\(action\)[\s\S]{0,1200}finally \{[\s\S]{0,100}synthBulkToggleDepth--;[\s\S]{0,300}await prepareSynthPlaybackAssets\("toggle"\)/, "A synth bulk action should apply every checkbox first, release its guard, then prepare assets once");
assert.match(triggerBassSeqAgentSource, /deg == null \|\| deg === "-"\) continue;/, "v401: authored bass rests must stay silent at runtime");
assert.match(triggerBassSeqAgentSource, /isPhraseEndBar[\s\S]{0,180}continue;[\s\S]{0,220}s % 4 !== 0[\s\S]{0,140}continue;/, "v401: bass variation may only subtract phrase-tail or ghost hits");
assert.doesNotMatch(triggerBassSeqAgentSource, /addProb|probabilistic add|fill with a chord tone/, "v401: bass runtime must not refill authored rests or exceed the authored baseline");
assert.match(source, /mix"\) === "karaoke"/, "Band Room should support a session-only KARAOKE deep link");
assert.match(source, /SESSION_ONLY_TOGGLE_IDS = new Set\(\["br-toggle-stem-vocals"\]\)/, "KARAOKE vocal-off must not become a global saved preference");
assert.match(selectBandSource, /if \(previous\.bandId !== bandId\) setStemKaraokeActive\(false\)/, "A band change should restore the original vocal instead of leaking KARAOKE into Tabasco");
assert.match(selectBandSource, /applyBandPlaybackModeContract\(previous\.bandId\)/, "Band changes should pass the previous band into the hidden-review return contract");
assert.match(source, /function setStemKaraokeActive\([\s\S]{0,900}setButtonState\(\$\("br-play"\)\?\.dataset\.state \|\| "idle"\)/, "KARAOKE changes should refresh START's visible and accessible context together");
assert.match(bindUiSource, /acceptVocalFile[\s\S]{0,700}setStemToggleChecked\("vocals", false\)/, "External vocal replacement should use the event-emitting stem setter so mix context refreshes");
assert.match(bindUiSource, /loadExternalStem\(stem, file\)[\s\S]{0,500}setStemToggleChecked\(stem, false\)/, "External backing replacements should use the event-emitting stem setter so KARAOKE status cannot go stale");
assert.match(source, /暫定（\$\{provisionalContext\}）/, "START context should identify the shared provisional AI source, not only say 'provisional'");
assert.match(css, /#br-mode-status\[data-provisional="true"\][\s\S]{0,500}font-size:\s*12px/, "The provisional 02 AI boundary should be visually prominent rather than 10px secondary copy");
assert.match(css, /\.br-toggle-all\[data-toggle-all="stems-karaoke"\][\s\S]{0,300}min-height:\s*44px/, "The primary KARAOKE action should provide a mobile-sized 44px tap target");
assert.match(html, /id="br-start-status"[^>]*role="alert"[^>]*aria-live="assertive"[^>]*aria-atomic="true"/, "START failures should use an atomic actionable alert");
assert.match(html, /id="br-mode"[^>]*aria-describedby="br-mode-status"/, "The playback-mode group should reference its capability explanation");
assert.match(html, /id="br-play"[^>]*aria-describedby="br-start-context br-start-status"/, "START should reference its visible context and live recovery message");
assert.match(html, /id="br-stems-status"[^>]*role="status"[^>]*aria-live="polite"[^>]*aria-atomic="true"[^>]*aria-busy="false"/, "Stem loading progress should be exposed as an atomic polite status");
assert.match(html, /id="br-feedback-note"[^>]*aria-describedby="br-feedback-privacy"/, "The local listening pad should explain its privacy boundary");
assert.match(bindUiSource, /safeLocalStorageSet\(BANDROOM_FEEDBACK_NOTE_KEY, feedbackNote\.value\)/, "Listening notes should persist locally without a submit path");
assert.match(bindUiSource, /navigator\.clipboard\.writeText\(payload\)/, "Listening notes should be copyable with track/mode context");
assert.doesNotMatch(html, /<form\b[^>]*action=/i, "The local listening pad must not imply external submission");
assert.match(source, /e\.key !== "Escape" && keyboardShortcutTargetIsInteractive\(e\.target\)/, "Global shortcuts should preserve native keyboard behavior on interactive targets");
assert.match(source, /function openHelpOverlay\([\s\S]*close\.focus/, "Opening help should move focus into the modal dialog");
assert.match(source, /function closeHelpOverlay\([\s\S]*helpReturnFocus[\s\S]*target\.focus/, "Closing help should restore focus to the opener");
assert.match(source, /previousTarget !== document\.body[\s\S]{0,300}previousTarget\.isConnected !== false/, "Help close should fall back to its toggle when body or a detached opener cannot receive focus");
assert.match(source, /function trapHelpOverlayFocus\(/, "The modal help dialog should keep Tab focus inside while open");
assert.match(css, /#br-main input\[type="range"\]:focus-visible,[\s\S]*outline:\s*2px solid var\(--accent-glass\)/, "Custom Band Room ranges should retain a visible keyboard focus indicator");
assert.doesNotMatch(css, /#br-mode label\.br-radio input\[type="radio"\]\s*\{[^}]*display:\s*none/, "Playback-mode radios must remain keyboard reachable");
assert.match(css, /#br-mode label\.br-radio:focus-within\s*\{[^}]*outline:\s*2px solid var\(--accent-glass\)/, "Playback-mode pills should show a keyboard focus indicator");
assert.match(source, /el\.hidden = false;[\s\S]{0,300}el\.textContent = text;/, "START alerts should be made observable before their message mutates");
assert.match(source, /function stemMasteringGainForSong\(songId, stem\)/, "Original stems should support per-song album mastering trims");
assert.match(source, /new Tone\.Gain\(stemMasteringGainForSong\(songId, stem\)\)\.connect\(target\)/, "Stem players should route through the per-song mastering gain before EQ");
assert.match(source, /stemPlayerGains/, "Per-song stem mastering gain nodes should be retained for disposal");
assert.match(source, /samplerAudioBufferCache/, "AI sampler preload should cache decoded buffers");
assert.match(source, /samplerDecodeConcurrency\(/, "AI sampler preload should use bounded decode concurrency");
assert.match(source, /Object\.keys\(preloaded\)\.length === 0\) return null;/, "Failed AI sampler fetches should fall back without blocking START");
assert.match(source, /function shouldStageSynthPlaybackFirst\(reason\)/, "AI START should support quick synth-first staging");
assert.match(source, /queueSynthSamplerUpgrade\(reason\)/, "AI START should queue a background sample upgrade after quick synth prep");
assert.match(source, /function aiLightRuntimeEnabled\(\)/, "AI playback should expose a light runtime gate");
assert.match(source, /function aiLayerLightRuntimeEnabled\(\)/, "Dense AI songs should have a separate layer-only safety gate");
assert.match(source, /function aiLayerLightRuntimeEnabled\(\) \{[\s\S]{0,260}forced != null\) return forced;[\s\S]{0,300}return true;/, "The dense-song safety tier should retain an explicit aiLight diagnostic override");
assert.match(source, /function makeInstrumentPolishBus\(dest\) \{[\s\S]{0,6000}const lightRuntime = aiLayerLightRuntimeEnabled\(\)/, "Dense AI safety should bypass the heavy saturation/exciter instrument bus");
assert.match(source, /function aiSamplerUpgradeEnabled\(\)/, "AI sampler upgrade should be opt-in rather than automatic");
assert.match(source, /if \(!shouldAutoUpgradeSynthSamples\(reason\)\)/, "AI sample upgrade queue should skip by default for light playback");
assert.match(source, /function shouldRebuildSynthControlNow\(\)/, "AI instrument controls should not rebuild samplers while stopped");
assert.match(source, /applies on AI start/, "Stopped AI instrument changes should be deferred until START");
assert.match(source, /function makeLightDrumKit\(/, "AI light runtime should avoid Tone.Offline drum rendering during START");
assert.match(source, /aiLayerLightRuntimeEnabled\(\)\) return makeLightDrumKit/, "AI layer safety should use the lightweight generated drum kit");
assert.match(source, /function rowsForLightTranscribedPlayback\(/, "AI light runtime should thin transcribed lines without rewriting the source data");
assert.match(source, /lineKey === "guitar_line"\) return 4/, "AI light runtime should cap transcribed guitar strums per bar (v364: 6->4 — phone-clean burst trim)");
assert.match(source, /const lightGuitar = \{[\s\S]*triggerAttackRelease\(notes, dur, time, vel\)/, "AI light runtime should use a single-voice guitar wrapper");
assert.match(source, /new Tone\.FeedbackDelay\(\{ delayTime: "16n", feedback: 0\.08, wet: 0\.10 \}\)/, "AI light sampler voice should avoid heavy reverb");
assert.match(source, /needsQuickSynthLayer\(.*quickFirst/, "AI START should rebuild stale sampler layers back to quick synth when light");
assert.match(source, /ensureMasterFft\(\)/, "Spectrum FFT should be lazy-created instead of always connected");
assert.match(source, /ensureMasterRecorderDestination\(\)/, "Recording MediaStream tap should be lazy-created");
assert.match(source, /ensureBackgroundPlaybackDestination\(\)/, "Background bridge MediaStream tap should be lazy-created");
assert.match(source, /ensureStemRecorderDestinations\(\)/, "Stem recorder taps should be lazy-created");
assert.match(source, /transportProgressTimer = setTimeout\(tick, interval\)/, "AI timeline UI should use low-cadence timers instead of RAF-only updates");
assert.match(source, /masterMeterTimer = setTimeout\(tick, interval\)/, "AI meter UI should use low-cadence timers instead of RAF-only updates");
assert.match(source, /makeSynthBass\(bassBus, \{ forceSynth: quickFirst, light: quickFirst && aiLayerLightRuntimeEnabled\(\) \}\)/, "AI bass should use the layer safety tier during quick-first prep");
assert.match(source, /makeGuitar\(guitarBus, \{ forceSynth: quickFirst, light: quickFirst && aiLayerLightRuntimeEnabled\(\) \}\)/, "AI guitar should use the layer safety tier during quick-first prep");
assert.match(source, /makeChordSynth\(chordBus, \{ forceSynth: quickFirst, light: quickFirst && aiLayerLightRuntimeEnabled\(\) \}\)/, "AI chords should use the layer safety tier during quick-first prep");
assert.match(source, /synthSamplerUpgradeStillCurrent\(snapshot\)/, "AI sample upgrade should guard against stale song or instrument selections");
assert.match(source, /buildKitForSource\(state\.kitSource, \{ disposeExisting: false \}\)/, "AI drum sample upgrade should not dispose the quick synth kit before the replacement is ready");
assert.match(source, /isSamplerLayer\(nextLayer\)/, "AI sample upgrade should replace only successfully loaded sampler layers");
assert.doesNotMatch(
  source,
  /if \(!drumKit\) drumKit = await buildKitForSource\(state\.kitSource\);[\s\S]*await loadStemsForSong\(state\.currentSongId\);/,
  "Original START should not build the broad AI sampler graph and then load stems"
);

const firstSongIdForBand = windowMock.BandRoomTestHooks?.firstSongIdForBand;
const adjacentSongIdInBand = windowMock.BandRoomTestHooks?.adjacentSongIdInBand;
assert.equal(typeof firstSongIdForBand, "function", "firstSongIdForBand should be exposed");
assert.equal(typeof adjacentSongIdInBand, "function", "adjacentSongIdInBand should be exposed");

const tabascoBand = {
  songs: [
    { id: "tabasco" },
    { id: "hey" },
    { id: "i-got-a-feeling" }
  ]
};
assert.equal(firstSongIdForBand(tabascoBand), "tabasco");
assert.equal(firstSongIdForBand({ songs: [] }), null);
assert.equal(adjacentSongIdInBand(tabascoBand, "tabasco", 1), "hey");
assert.equal(adjacentSongIdInBand(tabascoBand, "hey", -1), "tabasco");
assert.equal(adjacentSongIdInBand(tabascoBand, "i-got-a-feeling", 1), null);
assert.equal(adjacentSongIdInBand(tabascoBand, "missing", 1), null);

assert.match(source, /currentSongId:\s*"tabasco"/, "Band Room should reload to track 01");
assert.match(
  source,
  /new Tone\.Player\(\{\s*url:\s*candidate\.url,\s*autostart:\s*false,\s*fadeIn:\s*0\.15,\s*fadeOut:\s*0\.30,\s*loop:\s*false/,
  "Stem players should not loop the same song"
);
assert.match(source, /queueMicrotask/, "Auto-advance should not depend on requestAnimationFrame");
assert.match(source, /function fullSongDurationGuardSec\(\)/, "Band Room should guard album advance with full song duration");
assert.match(source, /function autoAdvanceDelayMsForFullSong\(\)/, "Band Room should delay auto-advance until the full stem/catalog duration has played");
assert.match(source, /songCatalogDurationSec\(\)/, "Band Room should read catalog song durations for album playback");
assert.match(source, /function audioClockSeconds\(\)/, "Band Room should use the AudioContext clock for playback elapsed");
assert.match(source, /playbackStartedAtAudioSec/, "Band Room should not auto-advance from wall-clock time while iOS audio is suspended");
assert.match(source, /if \(shouldDelayAutoAdvanceForFullSong\(\)\)/, "Band Room should re-check the full-song guard immediately before switching tracks");
assert.match(source, /state\.loadedStemDurationSec\s*=\s*loadedStemDurationSec\(\)/, "Band Room should measure loaded stem duration");
assert.match(html, /id="br-song-timeline"/, "Band Room should render an ordinary song timeline");
assert.match(html, /id="br-song-seek"/, "Band Room should expose a seek bar");
assert.match(source, /function playbackDurationSec\(\)/, "Band Room should compute one duration for visible timeline and album guard");
assert.match(source, /function seekToPlaybackSecond\(/, "Band Room should seek to arbitrary song positions");
assert.match(source, /function startTransportProgress\(/, "Band Room should keep elapsed time moving while playback runs");
assert.match(source, /pendingSeekOffsetSec/, "Band Room should keep a stopped seek position for the next START");
assert.match(source, /function makePartAgentContext\(/, "Band Room should build source-derived AI part agent context");
assert.match(source, /function bassAgentPlan\(/, "Band Room should give bass its own source-derived agent");
assert.match(source, /function guitarAgentPlan\(/, "Band Room should give guitar its own source-derived agent");
assert.match(source, /function voiceAgentPlan\(/, "Band Room should give vocal guide its own source-derived agent");
assert.match(source, /function chordAgentPlan\(/, "Band Room should give chords their own source-derived agent");
assert.match(source, /sourceAccentSteps\(ctx, \["kick", "snare", "crash", "ghost"\]/, "Guitar agent should react to original drum-frame accents");
assert.match(html, /id="br-stems-variant-select"/, "Band Room should expose a stem variant selector for production AI recreation packs");
assert.match(source, /function stemVariantEntriesForSong\(/, "Band Room should resolve optional per-song stem variants");
assert.match(source, /function stemLoadCandidates\(/, "Band Room should build original fallback candidates for missing variant stems");
assert.match(source, /fallback_to_original !== false/, "Stem variants should fall back to original stems unless explicitly disabled");
assert.match(source, /loadedStemsVariant === variant\.key/, "Stem player cache should be keyed by both song and stem variant");
assert.equal(humanFly?.kit_profile, "cramps-punk", "v213: Tabasco / Human Fly should recommend the cramps-punk kit profile");
assert.equal(humanFly?.stem_mastering?.drums_db, 2.4, "v320: Human Fly drums should receive album stem mastering pressure");
assert.equal(humanFly?.stem_mastering?.bass_db, 2.0, "v320: Human Fly bass should receive album stem mastering pressure");
assert.equal(humanFly?.stem_mastering?.other_db, 1.6, "v320: Human Fly band/other should receive album stem mastering pressure");
assert.equal(humanFly?.stem_mastering?.vocals_db, 0.6, "v321: Human Fly vocal should receive a small thickness lift without jumping forward");
assert.equal(bandsRegistry.bands?.tabasco?.stems_variants?.ai_recreation?.stems_dir, "presets/ai-recreation-stems/tabasco", "Human Fly AI recreation stems should use the local generated-stems mount");
assert.equal(bandsRegistry.bands?.tabasco?.stems_variants?.ai_recreation?.production_visible, false, "Local AI recreation stems should not be advertised as a production stem source");
assert.equal(bandsRegistry.bands?.tabasco?.stems_variants?.ai_recreation?.stems?.drums, "drums.mp3", "AI recreation variant should point at renderer output stem names");
assert.deepEqual(
  bandsRegistry.bands?.tabasco?.stems_variants?.ai_recreation?.songs,
  ["human-fly"],
  "AI recreation stem variant should stay scoped to the Human Fly pilot"
);
assert.equal(bandsRegistry.bands?.tabasco?.stems_variants?.ai_recreation?.fallback_to_original, true, "AI recreation stem variant should fallback to original missing stems");
assert.match(aiRecreationRenderer, /route": "source-derived-ai-recreation"/, "Offline AI recreation export should identify the same source-derived route");
assert.match(aiRecreationRenderer, /parser\.add_argument\("band_id"/, "Offline AI recreation export should accept positional band id");
assert.match(aiRecreationRenderer, /def snapped_offset\(/, "Offline AI recreation export should preserve kick-snapped timing logic");
assert.match(aiRecreationRenderer, /push_s=-0\.010/, "Offline AI recreation export should preserve the Human Fly/cramps-punk bass push used for lock-in");
assert.match(aiRecreationRenderer, /"bass_notes": 0, "guitar_strums": 0, "chord_stabs": 0/, "Offline AI recreation export should report independent part event counts");
assert.match(aiRecreationRenderer, /target_karaoke_rms:\s*float\s*=\s*0\.093/, "Offline AI recreation export should keep the current Human Fly pilot loudness target");
assert.match(aiRecreationRenderer, /"mix\.wav": output_metric/, "Offline AI recreation export should produce a compare-capture-ready mix.wav");
assert.match(aiRecreationRenderer, /def instrument_polish\(/, "Offline AI recreation export should bake the v284 synth-only instrument polish into generated stems");
assert.match(aiRecreationDoc, /render-bandroom-ai-recreation\.py/, "AI recreation export docs should document the offline renderer command");
assert.match(aiRecreationDoc, /mix\.wav.*compare-capture\.py/, "AI recreation export docs should document direct compare-capture use");
assert.match(aiRecreationDoc, /生成 mp3\/wav は私的な試聴\/検証用で、repo には追加しません。/, "AI recreation export docs should keep generated audio out of the repo");
// v231: AI bass + guitar default to the internal synth. They used to
// default to the "bass-electric" / "guitar-electric" catalog samplers, but
// those stream from jsDelivr's mirror of nbrosowsky/tonejs-instruments —
// a repo that exceeds jsDelivr's 50 MB limit, so jsDelivr 403s a flaky
// half of the files. A Tone.Sampler never reaches loaded=true if ANY file
// fails, so the AI band's guitar + bass were permanently silent. null =
// internal synth, which always works offline.
assert.match(source, /bassInstrument:\s*"bass-electric"/, "v267: AI bass defaults to the CDN-streamed electric bass Sampler. Root cause of v231 'unservable' was a catalog note-name bug; v267 corrected the catalog to 17 actual github files and made bass-electric the default. Completes the 生音 5/5.");
assert.match(source, /guitarInstrument:\s*"guitar-acoustic"/, "v265: AI guitar defaults to the CDN-streamed acoustic Sampler (2026 re-audit: 11/11 notes servable). bass stays synth (bass-electric still 403s the bass core range).");
assert.match(source, /new Tone\.Limiter\(\{\s*threshold:\s*-1\.0\s*\}\)/, "Band Room master limiter should keep v168 headroom");
// v228: the guitar / chord PolySynth maxPolyphony must stay LOW. Each
// PolySynth voice is a continuously-running oscillator; v227 raised the
// caps to 64/32 and that let the synth-heavy AI mode spawn ~96 oscillators,
// pegging mobile CPUs and freezing the device. The cap is CPU protection —
// it must NOT be raised again. The real fix for dropped notes is cutting
// the agents' note density (step 2), not raising the cap. Ceiling 16.
{
  const guitarPolyExpr = (source.match(/guitar\.maxPolyphony\s*=\s*([^;\n]+)/) || [])[1] || "";
  const chordPolyExpr = (source.match(/chord\.maxPolyphony\s*=\s*([^;\n]+)/) || [])[1] || "";
  const guitarPolyNums = [...guitarPolyExpr.matchAll(/\d+/g)].map((m) => Number(m[0]));
  const chordPolyNums = [...chordPolyExpr.matchAll(/\d+/g)].map((m) => Number(m[0]));
  const guitarPoly = guitarPolyNums.length ? Math.max(...guitarPolyNums) : NaN;
  const chordPoly = chordPolyNums.length ? Math.max(...chordPolyNums) : NaN;
  assert.ok(guitarPoly > 0 && guitarPoly <= 16, `v228: guitar maxPolyphony must stay low (<=16) for CPU safety — raising it froze devices (found ${guitarPoly})`);
  assert.ok(chordPoly > 0 && chordPoly <= 16, `v228: chord maxPolyphony must stay low (<=16) for CPU safety (found ${chordPoly})`);
}
// v229: synth-lifecycle leak guard. makeDrumKit historically returned a
// plain { kick, snare, ... } object with NO dispose method, so
// buildKitForSource's `if (drumKit && drumKit.dispose)` guard silently
// short-circuited and leaked the WHOLE synth kit (~9 continuously-running
// noise/oscillator generators) on every kit-profile change. Because
// applyRecommendedKitProfile fires that rebuild on every song switch, a
// few switches in AI 再現 mode piled up orphaned oscillators and froze the
// device. The synth kit MUST return through withChainDispose so its full
// node chain is torn down — this is the song-switch freeze fix.
{
  assert.match(source, /function withChainDispose\(/, "v229: withChainDispose helper must exist to tear down full synth FX chains");
  assert.match(source, /return withChainDispose\(\s*markLayerKind\(\{ kick, snare, hat, ghost, fill, crash \}, "synth"\)/,
    "v229/v237: makeDrumKit must return via withChainDispose so synth kits dispose cleanly (song-switch freeze fix)");
}
// v237: buffer-based drum kit. The synth drum kit was re-synthesised LIVE on
// every hit — machine-gunning Tone synths ~30×/bar piled up Web Audio cost
// until the browser choked (preview oracle: full density freezes ~16s, ~2
// hits/bar survives — PolySynth / bass / voice were ruled out). makeDrumKit
// now renders each voice to a buffer once (Tone.Offline) and plays hits as
// cheap one-shot buffer sources — the same engine as 原音 stem playback,
// which never chokes.
{
  assert.match(source, /async function makeDrumKit\(/,
    "v237: makeDrumKit must be async (it offline-renders each drum voice to a buffer)");
  assert.match(source, /function playDrumHit\(/,
    "v237: playDrumHit helper must exist (one-shot buffer playback per drum hit)");
  assert.match(source, /Tone\.WaveShaper\(/,
    "v346: synth kick warmth must use a DC-free tanh waveshaper (Chebyshev would DC-offset the 55Hz sub and clip)");
  assert.match(source, /p\.kick\.sub \?\?/,
    "v346: kick sub layer must read the profile defensively (?? default) so an unmigrated profile can't NaN the buffer");
  assert.match(source, /Tone\.Offline\(/,
    "v237: makeDrumKit must render drum voices via Tone.Offline");
}

// v359 (health-review G-4): dispose-coverage invariant. Every synth-band factory must
// return its layer via withChainDispose(markLayerKind(...)) so the layer's always-on
// nodes (reverbs/LFOs/filters) are torn down on AI→原音 mode switch (the v354 fix). A
// factory that forgets this silently re-introduces the v352 "FX linger into 原音" leak.
{
  const SYNTH_FACTORIES = ["makeDrumKit", "makeLightDrumKit", "makeSynthBass", "makeGuitar", "makeVoiceBox", "makeChordSynth"];
  for (const fn of SYNTH_FACTORIES) {
    const start = source.indexOf(`function ${fn}(`);
    assert.ok(start !== -1, `synth factory ${fn} should exist`);
    // body = from this factory to the next factory definition (cheap scoping)
    let bodyEnd = source.length;
    for (const other of SYNTH_FACTORIES) {
      const next = source.indexOf(`function ${other}(`, start + 1);
      if (next > start && next < bodyEnd) bodyEnd = next;
    }
    const body = source.slice(start, bodyEnd);
    assert.match(body, /withChainDispose\(\s*markLayerKind\(/,
      `${fn} must return its layer via withChainDispose(markLayerKind(...)) so it disposes on mode switch (v354 teardown invariant)`);
  }
}
// v231: AI 再現 is now an all-synth band (guitar + bass switched to the
// internal synth). Guitar and chord are PolySynths with maxPolyphony 10;
// the bar scheduler fires a whole bar of notes at once and PolySynth
// reserves a voice per note on the call, so the agents' per-bar note
// density must stay within the cap or notes flood + drop. Guitar scales
// notes-per-strum to the strum count; chord drops 7th voicings to a shell.
{
  assert.match(source, /notesPerStrum\s*=\s*clamp\(Math\.floor\(9\s*\/\s*Math\.max\(1,\s*plan\.length\)\)/,
    "v231: triggerGuitarAgent must scale notes-per-strum to strum count so the guitar PolySynth stays within maxPolyphony");
  assert.match(source, /if \(baseNotes\.length >= 4\) baseNotes = \[baseNotes\[0\], baseNotes\[1\], baseNotes\[3\]\]/,
    "v231: chordAgentPlan must drop 7th voicings to a 3-note shell so the chord PolySynth stays within maxPolyphony");
  assert.doesNotMatch(source, /if \(state\.guitarInstrument === "guitar-electric"\) state\.guitarInstrument = null/,
    "v265: the v231 force-to-null for guitar-electric was removed (2026 re-audit found the CDN samples mostly servable). Users who pick guitar-electric from the dropdown should retain it across reloads.");
  assert.doesNotMatch(source, /if \(state\.bassInstrument === "bass-electric"\) state\.bassInstrument = null/,
    "v267: the v231 force-to-null for bass-electric was removed. The catalog was corrected (v97 used wrong note names; upstream actually ships A#/C#/E/G in 4-5 octaves); all 17 sample files now servable. bass-electric is the AI 再現 default.");
}
// v232: frequency-lane design (foundation step A). The 5 AI synth parts
// were piling into the mid range — voice/melody played the same chord
// tones in the same octave (4) as the chord pad, so it doubled the pad
// instead of reading as a 5th part. Each pitched part now gets its own
// octave lane (bass 2 / guitar 3 / chord 4 / voice 5) and the guitar +
// chord get high-pass filters so their lower lanes don't bleed down into
// the bass.
{
  assert.match(source, /const notes = chordToNotes\(ctx\.chord, 5\)/,
    "v232: voiceAgentPlan must voice the melody at octave 5 — above the octave-4 chord pad — so it reads as a separate part");
  assert.match(source, /hpG = new Tone\.Filter\(\{ frequency: 130, type: "highpass"/,
    "v232: the synth guitar must high-pass at 130 Hz so its low-mid stays out of the bass lane");
  assert.match(source, /hpC = new Tone\.Filter\(\{ frequency: 190, type: "highpass"/,
    "v232: the chord pad must high-pass at 190 Hz so it sits in its mid lane and doesn't muddy the low end");
}
// v234: v233's JIT note scheduling reverted. v233 added jitTrigger() to
// defer guitar/chord PolySynth triggers via Tone.Transport.scheduleOnce.
// It could not be verified (the preview freezes the renderer on band-room
// audio) and on-device it made playback worse, so it was reverted — the
// guitar/chord agents trigger their PolySynths directly again (v232
// behaviour). The underlying voice-pool concern is being re-investigated
// from the user's on-device observations rather than another blind ship.
{
  assert.doesNotMatch(source, /function jitTrigger\(/,
    "v234: the v233 jitTrigger helper must be removed (JIT scheduling reverted)");
  assert.match(source, /guitarSynth\.triggerAttackRelease\(voicing,/,
    "v234: triggerGuitarAgent must trigger the guitar PolySynth directly");
  assert.match(source, /chordSynth\.triggerAttackRelease\((?:step\.notes|notes),/,
    "v234/v330: triggerChordAgent must trigger the chord synth directly");
}
// v235: screen Wake Lock. iOS suspends/throttles Web Audio when the screen
// sleeps; the MediaStream background-bridge alone can't keep 原音 playback
// stable (pitch wobble / single-note loop). band-room now holds a screen
// wake lock for the playback session (mirrors hazamaFM's "KEEP"), so the
// screen stays awake and focus listening stays in the stable foreground.
{
  assert.match(source, /async function requestScreenWakeLock\(/,
    "v235: requestScreenWakeLock helper must exist (screen stays awake during playback)");
  assert.match(source, /navigator\.wakeLock\.request\("screen"\)/,
    "v235: must use the Wake Lock API to request a screen lock");
  assert.match(source, /releaseScreenWakeLock\(\);/,
    "v235: stopPlayback must release the screen Wake Lock");
}
// v236: iOS background-transition duck. Locking the screen briefly throttles
// the AudioContext at the visibility transition (a "bo-bo-bo" buffer-repeat
// before the bridge re-settles). band-room ducks the master gain across the
// transition window with a one-shot audio-clock envelope that always ends
// back at the captured volume — masks the seam with no stuck-silent risk.
{
  assert.match(source, /function duckThroughBackgroundTransition\(/,
    "v236: duckThroughBackgroundTransition helper must exist (masks the iOS lock-transition glitch)");
  assert.match(source, /duckThroughBackgroundTransition\(\);/,
    "v236: handlePlaybackGoingBackground must duck through the background transition");
}
assert.match(source, /let masterVolBase = 1\.2/, "Band Room master volume base should match the v202 louder default output");
assert.match(source, /const mobileAiDiet = isMobileOrStandaloneRuntime\(\);/, "AI polish bus should use a lighter phone path");
assert.match(source, /oversample: mobileAiDiet \? "none" : "2x"/, "Mobile AI polish should avoid the standing oversampled exciter cost");
assert.match(source, /function uiTelemetryIntervalMs\(/, "Band Room should throttle playback telemetry instead of updating UI every animation frame");
assert.match(source, /uiTelemetryIntervalMs\("timeline"\)/, "Band Room timeline updates should use the telemetry throttle");
assert.match(source, /uiTelemetryIntervalMs\("meter"\)/, "Band Room meter updates should use the telemetry throttle");
assert.match(source, /isMobileOrStandaloneRuntime\(\) && isBandAiPlaybackMode\(\)/, "Mobile Band AI should skip expensive spectrum rendering");
assert.match(source, /function checkSynthSchedulerHealth\(/, "Band Room should detect AI scheduler stalls during foreground playback");
assert.match(source, /restartSynthTransportSchedule\(reason\)/, "Band Room should restart the AI scheduler if bar callbacks stop advancing");
assert.match(source, /guitarBus = new Tone\.Gain\(aiLayerLightRuntimeEnabled\(\) \? 0\.88 : 0\.74\)/, "AI guitar bus should compensate the v336 double-track level (dense safety uses the light lane)");
assert.match(source, /const guitarHaas = new Tone\.Delay\(0\.013\)/, "Full runtime should double-track the guitar via a Haas-delayed right take (v336)");
assert.match(source, /padDuck = hasTranscribedLine\("guitar_line"\) \? 0\.62 : 1/, "Chord pad should duck on transcribed-guitar songs (v336)");
assert.match(source, /function playTranscribedDrumBar\(/, "Drums should support transcribed-performance playback (v338)");
assert.match(source, /!playTranscribedDrumBar\(time, subTime, firstStep\)/, "Pattern/fill drum machinery should stay silent when the real performance plays (v338)");
assert.match(source, /lineKey === "drum_line"\) return 8/, "AI light runtime should cap transcribed drum hits per bar (v364: 10->8 — phone-clean burst trim)");
assert.match(source, /crashAllowedThisBar/, "Band Room should gate crash density per bar (v290 thinning)");
assert.match(source, /crashKeptKey/, "Band Room should keep only the most-downbeat crash per bar (v290)");
assert.match(source, /drumBus = new Tone\.Gain\(0\.52\)/, "AI drum bus should add v317 pressure without changing bass/guitar/chord");
assert.match(source, /bassBus = new Tone\.Gain\(0\.84\)/, "AI bass bus should add v319 pressure");
assert.match(source, /clickBus = new Tone\.Gain\(0\.35\)/, "Click bus default should match the slider while the click toggle stays off");
assert.match(source, /mid:\s*0\.85/, "Stem master should push band mids forward (v313 → v322 wall)");
assert.match(source, /high:\s*0\.3/, "Stem master should keep high-band bite alive (v322)");
assert.match(source, /distortion: 0\.16, oversample: lightRuntime \? "none" : "2x"/, "Stem master parallel grit should carry the v322 wall density (device-gated v354)");
assert.match(source, /const makeup = new Tone\.Gain\(1\.34\)/, "Stem master makeup should restore v322 loudness (しょぼい fix)");
assert.match(source, /stemBus\.drums\s*=\s*new Tone\.Gain\(0\.92\)/, "Drums stem should stand forward with v317 pressure");
assert.match(source, /stemBus\.bass\s*=\s*new Tone\.Gain\(0\.91\)/, "Bass stem should stand forward with v319 pressure");
assert.match(source, /stemBus\.other\s*=\s*new Tone\.Gain\(0\.96\)/, "Other/guitar stem should stand forward in the v322 Nirvana wall");
assert.match(source, /const shelf = new Tone\.EQ3\(\{ low: -0\.35, mid: 0\.2, high: 0\.85, lowFrequency: 220, highFrequency: 4600 \}\)/, "Other/guitar stem EQ should open upper presence for v318");
assert.match(source, /frequency: 8600, type: "lowpass"/, "Sampled guitar should keep the brighter v330 pick attack");
assert.match(source, /volume: -2\.0/, "Sampled guitar should receive the v330 pressure lift");
assert.match(source, /maxCutoff: 9800/, "Velocity-sensitive guitar should open the bright cutoff in v330");
assert.match(source, /type: "peaking", Q: g\.cabQ, gain: 4\.5/, "Synth fallback guitar should voice a profile-driven peaking cab (v345)");
assert.match(source, /new Tone\.Chebyshev\(\{ order: 3, wet: 0\.18 \}\)/, "Guitar full path should add amp-warmth Chebyshev (v345)");
assert.match(source, /const g = currentProfile\(\)\.guitar \|\|/, "Guitar tone should be profile-driven with a backward-compat fallback (v345)");
assert.match(source, /volume: -10\.2/, "Synth fallback guitar should receive the v330 pressure lift");
assert.match(source, /masterWidener = new Tone\.StereoWidener\(0\.72\)/, "Shared master should widen the v313 default image");
assert.match(source, /masterReverb = lightRuntime[\s\S]*delayTime: 0\.024[\s\S]*new Tone\.Reverb\(\{ decay: 2\.7, preDelay: 0\.0, wet: 1 \}\)/, "Shared master room should be short and timing-safe in v363");
assert.doesNotMatch(source, /masterReverb = lightRuntime[\s\S]{0,160}delayTime: "16n\."/, "Original master room should not use tempo-locked 16n delay on light runtime");
assert.match(source, /masterWetGain = new Tone\.Gain\(lightRuntime \? 0\.10 : 0\.18\)/, "Shared master should reduce timing smear in v363");
assert.match(source, /vocalReverb = lightRuntime[\s\S]*delayTime: 0\.018[\s\S]*new Tone\.Reverb\(\{ decay: 1\.9, preDelay: 0\.0, wet: 1 \}\)/, "Vocal room should be short and timing-safe in v363");
assert.doesNotMatch(source, /vocalReverb = lightRuntime[\s\S]{0,160}delayTime: "16n"/, "Original vocal room should not use tempo-locked 16n delay on light runtime");
assert.match(source, /vocalDryGain = new Tone\.Gain\(0\.78\)/, "Vocal dry center should keep consonants locked in v363");
assert.match(source, /vocalReverbWet = new Tone\.Gain\(0\.07\)/, "Vocal should keep space without a late-copy smear in v363");
assert.match(source, /stemBus\.vocals = new Tone\.Gain\(0\.55\)/, "Vocal stem should gain a small v319 pressure lift while staying dissolved");
assert.match(source, /function makeStemMasterBus\(dest\)/, "原音 should have its own master/glue bus (v303)");
assert.match(source, /function makeInstrumentPolishBus\(/, "Band Room should sum the non-vocal band into a polish bus");
assert.match(source, /instrumentBus = makeInstrumentPolishBus\(masterGain\)/, "Non-vocal instruments should feed the polish bus");
assert.match(source, /drumPan\s*=\s*new Tone\.Panner\([^)]*\)\.connect\(instrumentBus\)/, "Drums should route through the instrument polish bus");
assert.match(source, /voicePan\s*=\s*new Tone\.Panner\([^)]*\)\.connect\(masterGain\)/, "Vocal lead should bypass the instrument polish bus");
assert.match(html, /rel="manifest" href="manifest-band-room\.webmanifest\?v=br-icon-1"/, "Band Room should expose its own versioned PWA manifest");
assert.match(html, /id="install-hint"/, "Band Room should expose the PWA install hint banner for BG-playback stability");
assert.match(html, /id="br-reset-audio"/, "Band Room should expose a visible Reset Audio control");
assert.match(html, /id="br-boot-status"/, "Band Room should render boot/version diagnostics");
assert.match(html, /<script src="app-update\.js\?v=\d+" defer><\/script>/, "Band Room should use the shared PWA registration and update bar");
assert.match(readFileSync("app-update.js", "utf8"), /addEventListener\("controllerchange", reload\)/, "Band Room SW reload should wait for controllerchange before reloading");
assert.match(source, /function scheduleMobileSuspendRelease\(/, "Band Room should run panic releases while mobile screen lock is happening");
assert.match(source, /window\.addEventListener\("blur"/, "Band Room should treat mobile blur as a background transition");
assert.match(source, /document\.addEventListener\("freeze"/, "Band Room should handle page lifecycle freeze");
assert.match(source, /releaseAll\(time = Tone\.now\(\)\)/, "Velocity-sensitive samplers should expose releaseAll for suspend panic");
assert.match(html, /id="br-vfx-chorus"[^>]*value="8"/, "Vocal chorus slider should match the v363 tighter-pocket default");
assert.doesNotMatch(html, /id="br-vfx-delay"/, "Vocal echo should stay internally off instead of remaining as a front-line UI slider");
assert.match(source, /vocalDelayWet = new Tone\.Gain\(0\.0\)/, "Vocal echo send should remain internally off for timing clarity");
assert.match(html, /id="br-vfx-reverb"[^>]*value="7"/, "Vocal reverb slider should match the v363 timing-safe room default");
assert.match(html, /id="br-vol-stem-vocals"[^>]*value="55"/, "Vocal stem slider should match the v319 pressure default");
assert.match(html, /id="br-vol-stem-bass"[^>]*value="91"/, "Bass stem slider should match the v319 pressure default");
assert.match(html, /id="br-vol-bass"[^>]*value="84"/, "AI bass slider should match the v319 pressure default");
assert.match(html, /id="br-vol-external-vocal"[^>]*value="78"/, "External vocal slider should match the v168 bus default");
assert.match(source, /const dryVal = 1 - wetVal;/, "Master reverb dry path should not jump on first slider touch");
assert.match(source, /1 - w \* 0\.85/, "Tape dry path should not jump on first warmth slider touch");
assert.match(source, /chordBus = new Tone\.Gain\(0\.62\)/, "AI chord bus should add harmonic bed for the v301 Human Fly body pass");
assert.match(source, /const MIX_PREFS_VERSION = "v363-stem-vocal-pocket"/, "Band Room should version saved mix defaults");
assert.match(source, /V301_HUMAN_FLY_BODY_MIGRATION/, "Saved AI defaults should migrate to the v301 Human Fly body balance");
assert.match(source, /V312_SPACIOUS_VOCAL_AIR_MIGRATION/, "Saved stem/master defaults should migrate to the v312 spacious vocal-air balance");
assert.match(source, /V313_BAND_FORWARD_VOCAL_WIDE_MIGRATION/, "Saved stem/master defaults should migrate to the v313 band-forward vocal-wide balance");
assert.match(source, /V317_DRUM_PRESSURE_MIGRATION/, "Saved defaults should migrate to the v317 drum pressure balance");
assert.match(source, /V318_GUITAR_SPARK_PRESSURE_MIGRATION/, "Saved defaults should migrate to the v318 guitar sparkle-pressure balance");
assert.match(source, /V319_BASS_VOCAL_PRESSURE_MIGRATION/, "Saved defaults should migrate to the v319 bass/vocal pressure balance");
assert.match(source, /V363_STEM_VOCAL_POCKET_MIGRATION/, "Saved defaults should migrate to the v363 original vocal pocket");
assert.match(source, /raw\.production_visible === false && !localPreviewVariantsAllowed\(\)/, "Local-only AI recreation variants should stay hidden on production");
assert.match(source, /storageSchemaVersion:\s*BANDROOM_STORAGE_SCHEMA_VERSION/, "Saved prefs should carry the Band Room storage schema version");
assert.match(source, /function sanitizePrefsForBoot\(/, "Band Room should sanitize persisted local audio prefs before applying them");
assert.match(source, /function applyBandRoomStorageBootPolicy\(/, "Band Room should apply safe-boot storage policy before UI restore");
assert.match(source, /BANDROOM_BOOT_MODE === "standalone" && !schemaIsCurrent/, "Standalone PWA boot should reset stale audio prefs schemas");
assert.match(source, /"br-vol-stem-drums": \{ old: "92", current: "86" \}/, "Saved old stem defaults should migrate to the v167/v168 mix");
assert.match(source, /"br-space-reverb": \{ old: "22", current: "16" \}/, "Saved old master defaults should migrate to the v167/v168 mix");
assert.match(source, /prefs = migratePrefsForCurrentMix\(prefs\);/, "Prefs restore should apply the current mix migration before dispatching sliders");
assert.match(
  source,
  /function ensureStemRecorderDestinations\(\)[\s\S]*STEM_NAMES\.forEach\(\(stem\) => \{[\s\S]*stemRecorderDests\[stem\] = dest;[\s\S]*return stemRecorderDests;/,
  "Stems-pack recorder taps should be lazy-wired after all stem buses exist"
);
assert.match(
  source,
  /stopPlayback\(\{\s*keepBackgroundBridge:\s*true,\s*updateMedia:\s*false\s*\}\)/,
  "Auto-advance should keep the background media bridge alive"
);
assert.match(source, /function recoverPlaybackAfterSuspend\(/, "Band Room should recover playback after mobile suspend");
assert.match(source, /function resyncStemPlaybackToClock\(/, "Band Room should resync stems after background resume");
assert.match(source, /function scheduleBackgroundBridgeRearm\(/, "Band Room should rearm hidden audio bridge if it is lost");
assert.match(source, /function checkBackgroundBridgeHealth\(/, "Band Room should detect stale hidden audio bridge state");
assert.match(source, /audio\.paused \|\| audio\.ended \|\| !audio\.srcObject \|\| audio\.readyState === 0/, "Band Room bridge health should catch paused/ended/stale hidden audio");
assert.match(source, /async function startPlaybackBoot\(/, "Band Room start boot should be wrapped so failed starts do not leave START stuck");
assert.match(source, /Tone\.Transport\.cancel\(0\)/, "Band Room should cancel stale Transport schedules on start/stop");
assert.match(source, /function stopPhraseLoops\(/, "Band Room Stop/Reset should stop phrase loops as part of panic handling");
assert.match(source, /function resetBandRoomAudioState\(/, "Band Room should expose a local Reset Audio recovery path");
assert.match(source, /url\.searchParams\.set\("safe", "1"\)/, "Reset Audio should relaunch with safe boot query");
assert.match(source, /function backgroundAudioEnabled\(/, "Band Room should expose the background-audio gate");
assert.match(source, /BANDROOM_ALLOW_BACKGROUND_AUDIO_KEY\) !== "0"/, "Background audio should default ON (opt-out via ?bg=0 / persisted '0'), not opt-in");
assert.match(source, /shouldPreferBackgroundAudioBridge\(\) \{[\s\S]*?\/Android\|Mobile\/i\.test/, "Hidden media bridge should cover iOS, Android, and standalone PWA — not Apple only");
assert.match(source, /function stopPlaybackForPageLifecycle\(/, "Band Room should have a lifecycle stop path for page close/background");
assert.match(source, /window\.addEventListener\("beforeunload"[\s\S]*stopPlaybackForPageLifecycle\("beforeunload"\)/, "Band Room should stop playback on browser close/unload");
assert.match(source, /if \(shouldStopPlaybackForBackground\(reason\)\)[\s\S]*stopPlaybackForPageLifecycle\(reason\)/, "Band Room should stop instead of rearming background audio by default");
assert.match(source, /window\.addEventListener\("pageshow"/, "Band Room should recover playback on pageshow");
assert.match(source, /setHandler\("nexttrack"[\s\S]*selectAdjacentSong\(1\)/, "Media nexttrack should follow album flow");
assert.match(source, /setHandler\("previoustrack"[\s\S]*selectAdjacentSong\(-1\)/, "Media previoustrack should follow album flow");
assert.match(source, /let songSwitchSeq = 0/, "Song switches should have a generation guard");
assert.match(source, /loadSong\(songId, \{ switchSeq \}\)/, "Song switching should pass the generation guard into loadSong");
assert.match(source, /clearLoopRange\(\);\s*refreshLoopVisuals\(\);/, "Song switches should clear stale A/B loops");
assert.match(source, /const DRUM_FLOOR_URL = "https:\/\/quietbriony\.github\.io\/drum-floor\/"/, "Band Room should link to Drum Floor");
assert.match(source, /const MUSIC_STACK_PACKET_STORAGE_KEY = "qb:music-stack:latest-packet:v1"/, "Band Room should publish to the shared Music Stack packet key");
assert.match(source, /source_repo:\s*"Music"[\s\S]*mode:\s*"band_room"/, "Band Room drum-floor handoff should stay compatible with Music packet receivers");
assert.match(source, /destination:\s*"drum_floor"[\s\S]*manual_start_required:\s*true[\s\S]*metadata_only:\s*true/, "Drum Floor handoff should be metadata-only and human-gated");
assert.doesNotMatch(source, /stem_urls\s*:/, "Drum Floor handoff should not send stem/audio URLs");
assert.match(source, /function linkedGenreFromUrl\(\)/, "Band Room should read FM pattern query links");
assert.match(source, /pattern"\) \|\| params\.get\("genrePattern"\) \|\| params\.get\("brPattern"\)/, "Band Room should accept explicit FM pattern query params");
assert.match(source, /br-fm-suggestion-inject[\s\S]*loadGenrePattern\(genre\)/, "FM suggestion CTA should inject only on user action");
assert.match(source, /function linkedSongFromUrl\(\)/, "Band Room should read Drum Floor return song links");
assert.match(source, /params\.get\("from"\) !== "drum-floor"/, "Band Room song return should only apply from Drum Floor");
assert.match(source, /params\.get\("song"\) \|\| params\.get\("songId"\)/, "Band Room should accept Drum Floor song query params");
assert.match(source, /sourceSong\.band_id\) url\.searchParams\.set\("band"/, "Band Room should include band id in Drum Floor links");
assert.match(source, /const linkedSong = linkedSongFromUrl\(\)/, "Band Room boot should apply Drum Floor return song links");
assert.match(source, /lyrics_doc:\s*"docs\/tabasco-lyrics-final\.md"/, "Band Room fallback should use the final singable lyric sheet");

const bandRoomIconPaths = [
  "icons/band-room-96.png",
  "icons/band-room-192.png",
  "icons/band-room-512.png",
  "icons/band-room-512-maskable.png"
];
const bandRoomManifestIcons = bandRoomManifest.icons.map((icon) => icon.src);
for (const iconPath of bandRoomIconPaths) {
  assert.ok(bandRoomManifestIcons.includes(iconPath), `Band Room manifest should use ${iconPath}`);
  assert.ok(sw.includes(`"${iconPath}"`), `Service worker should precache ${iconPath}`);
}
assert.ok(sw.includes('"icons/band-room-apple-touch-icon.png"'), "Service worker should precache the Band Room iOS touch icon");
assert.equal(
  bandRoomManifest.shortcuts?.[0]?.icons?.[0]?.src,
  "icons/band-room-192.png",
  "Band Room shortcut should use the Band Room icon"
);
assert.doesNotMatch(
  JSON.stringify(bandRoomManifest.icons),
  /icons\/icon-/,
  "Band Room manifest should not reuse the generic Music icon set"
);
assert.match(
  html,
  /rel="apple-touch-icon" href="icons\/band-room-apple-touch-icon\.png"/,
  "Band Room should expose its own iOS touch icon"
);

const tabascoLyricsDoc = bandsRegistry.bands?.tabasco?.lyrics_doc;
assert.equal(tabascoLyricsDoc, "docs/tabasco-lyrics-final.md", "Band Room should display one final Tabasco lyric sheet");
const finalLyrics = readFileSync(tabascoLyricsDoc, "utf8");
const escapeLyricTitle = (text) => text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
["TABASCO", "Hey", "I got a feeling", "Under the Moon", "Electric Sheep", "Human Fly", "Sister"].forEach((title) => {
  assert.match(finalLyrics, new RegExp(`^##\\s+\\d+\\s+${escapeLyricTitle(title)}`, "m"), `Final lyrics should include ${title}`);
});
assert.doesNotMatch(finalLyrics, /v2\.1|v3|draft|cut-up|候補|template/i, "Final lyrics should not surface draft/candidate language");

// v306 / BL-042: karaoke timed-lyrics and the emergency Tabasco registry mirror.
const TIMED_LYRIC_SONG_IDS = Object.freeze([
  "hey",
  "i-got-a-feeling",
  "under-the-moon",
  "human-fly",
  "sister"
]);

function tabascoFallbackProjection(registry) {
  const tabasco = registry?.bands?.tabasco;
  return {
    stems_dir: tabasco?.stems_dir,
    drum_frames_pattern: tabasco?.drum_frames_pattern,
    lyrics_doc: tabasco?.lyrics_doc,
    songs: Array.from(tabasco?.songs || [], (song) => ({
      id: song?.id,
      track: song?.track,
      title: song?.title
    }))
  };
}

function assertTabascoFallbackParity(fallbackRegistry, canonicalRegistry) {
  assert.deepEqual(
    Object.keys(fallbackRegistry?.bands || {}),
    ["tabasco"],
    "Band Room emergency fallback must expose exactly the Tabasco band"
  );
  assert.deepEqual(
    tabascoFallbackProjection(fallbackRegistry),
    tabascoFallbackProjection(canonicalRegistry),
    "Band Room emergency fallback paths and ordered song identity must match presets/bands.json"
  );
}

function assertTimedLyricsContract(data, canonicalRegistry) {
  const songs = data?.songs;
  assert.ok(songs && typeof songs === "object" && !Array.isArray(songs), "Timed lyrics songs must be an object");
  assert.deepEqual(
    Object.keys(songs).sort(),
    [...TIMED_LYRIC_SONG_IDS].sort(),
    "Timed lyrics song ID set must match the five ASR-backed vocal songs"
  );
  const catalogById = new Map(
    Array.from(canonicalRegistry?.bands?.tabasco?.songs || [], (song) => [song.id, song])
  );
  for (const songId of TIMED_LYRIC_SONG_IDS) {
    const catalog = catalogById.get(songId);
    assert.ok(catalog, `Timed lyrics song ${songId} must exist in the Tabasco registry`);
    const duration = Number(catalog.duration_s);
    assert.ok(Number.isFinite(duration) && duration > 0, `Timed lyrics song ${songId} needs a finite positive catalog duration`);
    const lines = songs[songId];
    assert.ok(Array.isArray(lines) && lines.length >= 5, `Timed lyrics for ${songId} should carry several lines`);
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      assert.ok(
        typeof line?.t === "number" && Number.isFinite(line.t),
        `Timed lyrics for ${songId} line ${index} must have a finite numeric timestamp`
      );
      assert.ok(line.t >= 0, `Timed lyrics for ${songId} line ${index} must have a non-negative timestamp`);
      assert.ok(
        line.t <= duration,
        `Timed lyrics for ${songId} line ${index} must stay within catalog duration ${duration}s`
      );
      assert.ok(
        typeof line?.x === "string" && line.x.trim(),
        `Timed lyrics for ${songId} line ${index} must have non-empty text`
      );
      if (index > 0) {
        assert.ok(
          line.t > lines[index - 1].t,
          `Timed lyrics for ${songId} must have strictly increasing timestamps`
        );
      }
    }
  }
}

function cloneJson(value) {
  return JSON.parse(JSON.stringify(value));
}

function expectFallbackContractFailure(label, fallbackRegistry, mutate, pattern) {
  const fixture = cloneJson(fallbackRegistry);
  mutate(fixture);
  assert.throws(
    () => assertTabascoFallbackParity(fixture, bandsRegistry),
    pattern,
    `Fallback validator must reject ${label}`
  );
}

function expectTimedLyricsContractFailure(label, timedLyrics, mutate, pattern) {
  const fixture = structuredClone(timedLyrics);
  mutate(fixture);
  assert.throws(
    () => assertTimedLyricsContract(fixture, bandsRegistry),
    pattern,
    `Timed lyrics validator must reject ${label}`
  );
}

assert.ok(existsSync("docs/tabasco-lyrics-timed.json"), "Karaoke timed-lyrics data file should exist");
const timedLyrics = JSON.parse(readFileSync("docs/tabasco-lyrics-timed.json", "utf8"));
const authorityHookAnchor = "\n  function hiddenBandsUnlocked(bandId) {";
assert.equal(
  source.split(authorityHookAnchor).length - 1,
  1,
  "Band Room authority test hook anchor must remain unique"
);
const authoritySource = source.replace(
  authorityHookAnchor,
  "\n  window.__BandRoomAuthorityContract = Object.freeze({ " +
    "loadBandsRegistry, ensureTimedLyricsLoaded, timedLinesForSong " +
    "});" + authorityHookAnchor
);
const authorityFetchPaths = [];
const authorityFetch = async (url) => {
  const path = String(url || "").replace(/[?#].*$/, "");
  authorityFetchPaths.push(path);
  if (path === "presets/bands.json") {
    return { ok: false, status: 503, async json() { return null; } };
  }
  if (path === "docs/tabasco-lyrics-timed.json") {
    return { ok: true, status: 200, async json() { return structuredClone(timedLyrics); } };
  }
  throw new Error(`Unexpected Band Room authority fetch: ${path}`);
};
const authorityDocument = {
  addEventListener() {},
  body: inertElement(),
  createElement() { return inertElement(); },
  documentElement: inertElement(),
  getElementById() { return null; },
  querySelector() { return null; },
  querySelectorAll() { return []; }
};
const authorityWindow = {
  addEventListener() {},
  dispatchEvent() {},
  document: authorityDocument,
  localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
  navigator: {},
  Tone: {}
};
const authoritySandbox = {
  clearInterval() {},
  clearTimeout() {},
  console: { log() {}, warn() {}, error() {} },
  document: authorityDocument,
  fetch: authorityFetch,
  localStorage: authorityWindow.localStorage,
  navigator: authorityWindow.navigator,
  requestAnimationFrame() { return 0; },
  cancelAnimationFrame() {},
  setInterval() { return 0; },
  setTimeout() { return 0; },
  window: authorityWindow
};
authoritySandbox.globalThis = authoritySandbox;
vm.runInNewContext(authoritySource, authoritySandbox, {
  filename: "band-room.authority-contract.js",
  timeout: 1000,
  contextCodeGeneration: { strings: false, wasm: false }
});
const authorityHooks = authorityWindow.__BandRoomAuthorityContract;
assert.ok(authorityHooks, "Band Room authority hooks should be injected in memory");
const fallbackRegistry = await authorityHooks.loadBandsRegistry();
assertTabascoFallbackParity(fallbackRegistry, bandsRegistry);
const loadedTimedLyrics = await authorityHooks.ensureTimedLyricsLoaded();
assertTimedLyricsContract(loadedTimedLyrics, bandsRegistry);
assert.deepEqual(
  authorityFetchPaths,
  ["presets/bands.json", "docs/tabasco-lyrics-timed.json"],
  "Band Room authority exercise must fetch only the registry and timed lyrics paths"
);
for (const songId of TIMED_LYRIC_SONG_IDS) {
  assert.deepEqual(
    cloneJson(authorityHooks.timedLinesForSong(songId)),
    timedLyrics.songs[songId],
    `Band Room timed lookup should expose ${songId}`
  );
}
for (const songId of ["tabasco", "electric-sheep"]) {
  assert.equal(authorityHooks.timedLinesForSong(songId), null, `Band Room timed lookup should leave ${songId} on fallback lyrics`);
}

expectFallbackContractFailure("a differently-cased band key", fallbackRegistry, (fixture) => {
  fixture.bands.Tabasco = fixture.bands.tabasco;
  delete fixture.bands.tabasco;
}, /exactly the Tabasco band/);
expectFallbackContractFailure("a song ID drift", fallbackRegistry, (fixture) => {
  fixture.bands.tabasco.songs[0].id = "tabasco-drift";
}, /ordered song identity/);
expectFallbackContractFailure("song reordering", fallbackRegistry, (fixture) => {
  [fixture.bands.tabasco.songs[0], fixture.bands.tabasco.songs[1]] =
    [fixture.bands.tabasco.songs[1], fixture.bands.tabasco.songs[0]];
}, /ordered song identity/);
expectFallbackContractFailure("track formatting drift", fallbackRegistry, (fixture) => {
  fixture.bands.tabasco.songs[0].track = "1";
}, /ordered song identity/);
expectFallbackContractFailure("title case drift", fallbackRegistry, (fixture) => {
  fixture.bands.tabasco.songs[0].title = "Tabasco";
}, /ordered song identity/);
for (const field of ["stems_dir", "drum_frames_pattern", "lyrics_doc"]) {
  expectFallbackContractFailure(`${field} path drift`, fallbackRegistry, (fixture) => {
    fixture.bands.tabasco[field] += ".drift";
  }, /paths and ordered song identity/);
}

expectTimedLyricsContractFailure("a missing song ID", timedLyrics, (fixture) => {
  delete fixture.songs.hey;
}, /song ID set/);
expectTimedLyricsContractFailure("an excluded extra song ID", timedLyrics, (fixture) => {
  fixture.songs["electric-sheep"] = structuredClone(fixture.songs.hey);
}, /song ID set/);
for (const badTimestamp of ["63.88", Number.NaN, Number.POSITIVE_INFINITY]) {
  expectTimedLyricsContractFailure(`timestamp ${String(badTimestamp)}`, timedLyrics, (fixture) => {
    fixture.songs.hey[0].t = badTimestamp;
  }, /finite numeric timestamp/);
}
expectTimedLyricsContractFailure("a negative timestamp", timedLyrics, (fixture) => {
  fixture.songs.hey[0].t = -0.01;
}, /non-negative timestamp/);
expectTimedLyricsContractFailure("a descending timestamp", timedLyrics, (fixture) => {
  fixture.songs.hey[1].t = fixture.songs.hey[0].t - 0.01;
}, /strictly increasing timestamps/);
expectTimedLyricsContractFailure("a duplicate timestamp", timedLyrics, (fixture) => {
  fixture.songs.hey[1].t = fixture.songs.hey[0].t;
}, /strictly increasing timestamps/);
expectTimedLyricsContractFailure("a timestamp beyond catalog duration", timedLyrics, (fixture) => {
  fixture.songs.hey.at(-1).t = bandsRegistry.bands.tabasco.songs.find((song) => song.id === "hey").duration_s + 0.01;
}, /within catalog duration/);
expectTimedLyricsContractFailure("blank lyric text", timedLyrics, (fixture) => {
  fixture.songs.hey[0].x = "   ";
}, /non-empty text/);
assert.match(source, /function updateKaraokeHighlight\(/, "Band Room should follow the sung line in stems mode (karaoke)");
assert.match(source, /function renderLyricsView\(/, "Band Room should choose karaoke vs section-block lyric rendering");
assert.match(source, /tabasco-lyrics-timed\.json/, "Band Room should load the karaoke timing data");

const savePrefsBody = source.match(/function savePrefs\(\) \{[\s\S]*?\n  \}/)?.[0] || "";
assert.doesNotMatch(savePrefsBody, /songId\s*:/, "Saved prefs should not restore the last song");
assert.doesNotMatch(savePrefsBody, /\bmode\s*:/, "Saved prefs must not persist playback mode — the normal entrance always opens the original baseline");

const bandRoomScriptMarker = html.match(/band-room\.js\?v=(br-\d+)/);
assert.ok(bandRoomScriptMarker, "Band Room HTML should load a cache-busted script marker");
assert.match(
  sw,
  new RegExp(`band-room\\.js\\?v=${bandRoomScriptMarker[1]}`),
  "Service worker should precache the same Band Room script marker"
);
assert.match(source, /label: "synth: AI drums \(legacy\)"/, "v260: synth kit label updated to (legacy) since v259 made tone-acoustic the default; the synth-as-default labelling was confusing UX");
assert.match(source, /label: "sample: 曲自身の drums \(現在の曲\)"/, "Kit selector should identify the auto-self sample kit");
assert.match(source, /label: "sample: Tabasco \/ TABASCO \(136\)"/, "Kit selector should identify catalog sample kits");
assert.match(source, /kitSource:\s*"online\/tone-acoustic"/, "v259: AI 再現 default drum kit should be the acoustic CDN kit (生音 default; synth is selectable from the dropdown)");
assert.match(source, /if \(prefs\.kitSource === "auto-self"\)\s*\{\s*prefs\.kitSource = "online\/tone-acoustic";/, "applyPrefs should retire saved 'auto-self' directly to the v259 acoustic default (v208 migration target updated)");
assert.match(source, /PHRASE_VEL_MULT\s*=\s*\[0\.95,\s*1\.00,\s*1\.04,\s*0\.98\]/, "Synth drums should breathe across the 4-bar phrase (v209)");
assert.match(source, /Math\.floor\(barInSection \/ 4\) % 4/, "4-bar fills should rotate through variants instead of repeating (v209)");
assert.match(source, /function chordInversion\(notes, inv\)/, "Chord agent should have an inversion helper (v210)");
assert.match(source, /INVERSION_BY_PHRASE\s*=\s*\[0,\s*1,\s*2,\s*0\]/, "Chord voicings should rotate inversions across the 4-bar phrase (v210)");
assert.match(source, /PHRASE_CONTOURS_DEFAULT\s*=\s*\[/, "Voice agent should rotate melody contour across the 4-bar phrase (v211)");
assert.match(source, /PHRASE_CONTOURS_RECAP\s*=\s*\[/, "Voice agent recap path should also rotate contour (v211)");
assert.match(source, /GUITAR_INVERSION_BY_PHRASE\s*=\s*\[1,\s*0,\s*2,\s*0\]/, "Guitar agent should rotate power chord voicings (v212)");
assert.match(source, /\[\.\.\.new Set\(chordInversion\(baseNotes,/, "Guitar agent should dedup duplicated power-chord notes after inversion (v212)");
assert.match(source, /function applyRecommendedKitProfile\(\)/, "v213: should expose a helper that maps band/song to a kit profile recommendation");
assert.match(source, /applyRecommendedKitProfile\(\);/, "v213: loadSong should call the kit profile auto-mapping after song data is set");
assert.match(source, /if \(state\.kitProfileExplicitlyChosen\) return;/, "v215: auto-mapping must gate on the explicit-pick flag, not on kitProfile === 'default' (otherwise only the first song auto-applies)");
assert.match(source, /state\.__kitProfileAutoApplying\s*=\s*true;/, "v215: applyRecommendedKitProfile must set the auto-applying guard before dispatching change");
assert.match(source, /if \(!state\.__kitProfileAutoApplying\)\s*\{\s*state\.kitProfileExplicitlyChosen\s*=\s*\(profileSel\.value !== "default"\);/, "v215: profileSel change handler must mark explicit pick only when not auto-applying, and reset on 'default'");
assert.match(source, /PHRASE_VEL_MULT_BASS\s*=\s*\[0\.96,\s*1\.00,\s*1\.06,\s*0\.98\]/, "v216: bass agent should breathe across the 4-bar phrase");
assert.match(source, /const liftBar2Downbeat\s*=\s*phrasePos === 2/, "v216: bass downbeat should lift an octave on bar 2 (phrase peak before fill)");
assert.match(source, /const isSectionEnd\s*=\s*\(barInSection === barsInSection - 1\)/, "v217: drum scheduler must detect the section's last bar for forced transition fill");
assert.match(source, /const isForcedSectionEndFill\s*=\s*isSectionEnd && !isFillBar/, "v217: forced section-end fill must not double-fire with the 4-bar rotating fill");
assert.match(source, /isForcedSectionEndFill \? 3 : Math\.floor\(barInSection \/ 4\) % 4/, "v217: forced section-end fill must use V3 (sparse) for a transitional feel");
assert.match(source, /let lastChordTopNote = null;/, "v218: should declare lastChordTopNote module-level state for jazz voice leading");
assert.match(source, /if \(isJazzy && lastChordTopNote != null\)/, "v218: chordAgentPlan must use voice leading instead of phrase rotation in jazzy mode");
assert.match(source, /lastChordTopNote = noteNameToSemi\(notes\[notes\.length - 1\]\)/, "v218: chordAgentPlan must update lastChordTopNote for next bar's voice leading");
assert.match(source, /v218: reset jazzy voice-leading history at song boundary[\s\S]{0,200}lastChordTopNote = null;/, "v218: loadSong must reset lastChordTopNote on song change");
assert.match(source, /\(ctx\.role === "intro" \|\| ctx\.role === "outro"\)\s*\?\s*"1n"/, "v219: intro/outro chord downbeat should ring full bar (1n) for atmospheric pad swell");
assert.match(source, /let instrumentBus = null;/, "v220: instrumentBus must be hoisted to module scope for section dynamics");
assert.match(source, /function sectionGainForRole\(role\)/, "v220: section dynamics need a role → gain mapping helper");
assert.match(source, /function rampInstrumentBusForSection\(sec, time\)/, "v220: section dynamics need a ramp helper that gates on synth mode");
assert.match(source, /rampInstrumentBusForSection\(nowSec, time\);/, "v220: scheduleBar must ramp instrumentBus on section change");
assert.match(source, /intro:\s*0\.68[\s\S]{0,200}recap:\s*1\.02/, "v301: role gain map should keep section contrast while lifting the deepest Human Fly AI dips for glue.");
assert.match(source, /if \(isJazzy && ctx\.role !== "break"\)/, "v221: bass agent must branch to walking mode in jazzy roles (excluding break)");
assert.match(source, /sub:\s*0,\s*note:\s*semiToNote\(root\)[\s\S]{0,800}sub:\s*12,\s*note:\s*semiToNote\((?:seventh|beat4Semi)\)/, "v221: jazzy walking bass should walk root → 5th → 3rd → 7th (v222 may replace 7th with beat4Semi for lookahead)");
assert.match(source, /function nextChordLookahead\(\)/, "v222: need a next-chord lookahead helper for walking-bass chromatic approach");
assert.match(source, /nextChord:\s*nextChordLookahead\(\)/, "v222: makePartAgentContext should expose ctx.nextChord to agents");
assert.match(source, /const beat4Semi\s*=\s*\(nextRootSemi != null && nextRootSemi !== root\)\s*\?\s*nextRootSemi - 1\s*:\s*seventh/, "v222: walking bass beat 4 must use chromatic approach (nextRoot - 1) when next chord differs");
assert.match(source, /function isJazzyMode\(\)/, "v226: jazz-mode detection must be a single shared helper (no hand-copied booleans)");
assert.match(source, /const isJazzySwing = isJazzyMode\(\)/, "v223/v226: voice agent must detect jazzy mode via the shared helper");
assert.match(source, /const swingMs\s*=\s*isJazzySwing && isOffBeat8th \? 12 : 0/, "v226: voice off-beat swing must be 12ms (lo-fi laid-back), not a 35ms bebop triplet");
// v226: the jazz-mode boolean must be defined exactly once (in isJazzyMode);
// every agent calls the helper. Count the raw expression — should be 1.
{
  const rawJazzExpr = /state\.kitProfile === "lofi-nujabes"/g;
  const rawCount = (source.match(rawJazzExpr) || []).length;
  assert.equal(rawCount, 1, `v226: the jazz-mode check must live only in isJazzyMode() — found ${rawCount} raw copies (expected 1)`);
}
assert.match(source, /baseNotes = full\.length >= 4 \? \[full\[0\], full\[1\], full\[3\]\] : full/, "v224: jazz guitar must use shell voicings (root + 3rd + 7th, drop the 5th)");
assert.match(source, /const jazzGrid\s*=\s*ctx\.role === "recap" \? \[0, 6, 10\] : \[0, 6\]/, "v225: jazz guitar comp must be sparse / syncopated (Charleston [0,6], recap adds sub 10)");
assert.equal(bandsRegistry.bands?.tabasco?.kit_profile_default, "cramps-punk", "v260: Tabasco's default kit profile aligned to cramps-punk (matches the band's actual cramps-style punk character; was 'default' which was the generic non-rock fallback)");
assert.equal(bandsRegistry.reference_libraries?.unripe?.kit_profile_default, "cramps-punk", "v213: UNRIPE (hardcore postpunk) should recommend cramps-punk");
const tabascoHey = bandsRegistry.bands?.tabasco?.songs?.find((s) => s.id === "hey");
const tabascoElectricSheep = bandsRegistry.bands?.tabasco?.songs?.find((s) => s.id === "electric-sheep");
const tabascoUnderTheMoon = bandsRegistry.bands?.tabasco?.songs?.find((s) => s.id === "under-the-moon");
const tabascoSister = bandsRegistry.bands?.tabasco?.songs?.find((s) => s.id === "sister");
assert.equal(tabascoHey?.kit_profile, "sakanaction", "v214: Tabasco / Hey should recommend the sakanaction kit profile");
assert.equal(tabascoElectricSheep?.kit_profile, "lcd-motorik", "v214: Tabasco / Electric Sheep should recommend the lcd-motorik kit profile");
assert.equal(tabascoUnderTheMoon?.kit_profile, "lcd-motorik", "v214: Tabasco / Under the Moon should recommend the lcd-motorik kit profile");
assert.equal(tabascoHey?.stem_mastering?.bass_db, 2.8, "v320: Hey should receive album bass-pressure mastering");
assert.equal(tabascoUnderTheMoon?.stem_mastering?.bass_db, 3.2, "v320: Under the Moon should receive the strongest album bass-pressure mastering");
assert.equal(tabascoSister?.stem_mastering?.other_db, 1.8, "v320: Sister should receive album band/other pressure mastering");
assert.equal(tabascoHey?.stem_mastering?.vocals_db, 1.2, "v321: Hey vocal should receive album thickness mastering");
assert.equal(tabascoElectricSheep?.stem_mastering?.vocals_db, 1.4, "v321: Electric Sheep vocal should receive a small thickness lift while keeping its level feel");
assert.equal(tabascoSister?.stem_mastering?.vocals_db, 0.7, "v321: Sister vocal should receive a restrained thickness lift");

const durationShortfalls = [];
Object.values(bandsRegistry.bands || {}).forEach((band) => {
  const pattern = band.drum_frames_pattern || "";
  (band.songs || []).forEach((song) => {
    const framePath = pattern.replace("{songid}", song.id);
    if (!framePath || !existsSync(framePath)) return;
    const frame = JSON.parse(readFileSync(framePath, "utf8"));
    const bpm = Number(frame.bpm || song.bpm || 117);
    const structureBars = (frame.structure || []).reduce((sum, section) => sum + (Number(section.bars) || 0), 0);
    const structureDuration = structureBars > 0 && bpm > 0 ? structureBars * (60 / bpm * 4) : 0;
    const catalogDuration = Number(song.duration_s) || 0;
    if (catalogDuration > structureDuration + 8) {
      durationShortfalls.push({
        song: song.id,
        catalogDuration,
        structureDuration: Math.round(structureDuration)
      });
    }
  });
});
// v300/v302 extended every song's structure to cover its full audio, so this
// guard inverted: it used to assert that short songs still existed (and that
// HEY was one of them); now it asserts the opposite — no song's arrangement
// should fall more than 8s short of its catalog duration. Catches any
// regression back to a half-length arrangement / silent-tail render.
assert.equal(durationShortfalls.length, 0,
  `Every song's structure should now cover its full audio (v300/v302 arrangement pass); still short: ${JSON.stringify(durationShortfalls)}`);

const linkedPanelBoot = source.match(/  function prepareLinkedPanel\(\) \{[\s\S]*?\n  \}/)?.[0];
assert.ok(linkedPanelBoot, "Explicit song links should reveal their panel after boot");
assert.ok(linkedPanelBoot.includes('"#br-drum-rehearsal"'), "The saved section link reveals its practice controls after the song loads");
assert.doesNotMatch(source.replace(linkedPanelBoot, ""), /scrollIntoView/, "Only an explicit panel link may scroll the page. Lyrics auto-follow must scroll the lyrics panel only.");

// v360 (health-review — close the audio-cost-gate blind spot): check-audio-cost-gates.mjs
// scans a ±6-line window for ANY device token, so it cannot tell an *ungated* master
// reverb / tape-sat from a *gated* neighbour. Collapsing the line-558 ternary
// `masterReverb = lightRuntime ? FeedbackDelay : Reverb` to an unconditional
// `new Tone.Reverb` slips straight past it (the adjacent masterTapeSat / masterWetGain
// lines still carry `lightRuntime` inside the window). The master is built ONCE and
// shared, so that ungating is the exact v353 phone-原音-dropout class — and the master
// reverb is the single costliest always-on node in the session. Lock its device tier
// here, where we inspect the assignment statement itself rather than a line window.
{
  const HEAVY_REVERB = /new Tone\.(?:Reverb|Convolver|Freeverb|JCReverb)\b/;
  // Collect every `masterReverb = …;` assignment (the hoisted `let masterReverb = null;`
  // at L151 is harmless — it has no heavy node) and lock only the ones that build a reverb.
  const heavyMrv = (source.match(/masterReverb\s*=[\s\S]*?;/g) || []).filter((s) => HEAVY_REVERB.test(s));
  assert.ok(heavyMrv.length >= 1,
    "master reverb (Tone.Reverb) assignment must exist on the shared master bus — if it was refactored away entirely, update this gate");
  for (const stmt of heavyMrv) {
    assert.match(stmt, /lightRuntime|aiLightRuntimeEnabled\(\)/,
      "master reverb convolution MUST be device-gated (lightRuntime / aiLightRuntimeEnabled), never always-on: the master is built once and shared, so an ungated Tone.Reverb runs heavy convolution all session in 原音 too (v353 phone-dropout class, AUDIO-COST-INVARIANTS #1/#2)");
    assert.match(stmt, /Tone\.FeedbackDelay|\bnull\b/,
      "the light-runtime master reverb branch must stay cheap (FeedbackDelay or null) — never a second convolution node on phones");
  }
  // Same blind spot covers the master tape-sat oversample. Gate the FIELD, not the whole
  // statement: the Distortion's `distortion:` field is itself gated, so a statement-level
  // `lightRuntime` check would wave through an oversample-only ungating.
  const mtsOversampleExprs = (source.match(/masterTapeSat\s*=[\s\S]*?;/g) || [])
    .map((s) => s.match(/oversample:\s*([^,\n}]+)/))
    .filter(Boolean)
    .map((m) => m[1]);
  assert.ok(mtsOversampleExprs.length >= 1,
    "masterTapeSat must define an oversample tier on the shared master bus");
  for (const expr of mtsOversampleExprs) {
    if (/"(?:2x|4x)"/.test(expr)) {
      assert.match(expr, /lightRuntime|aiLightRuntimeEnabled\(\)/,
        "master tape-sat oversample 2x/4x MUST be device-gated (none on light) — same shared-master always-on cost class as the reverb (AUDIO-COST-INVARIANTS #2)");
    }
  }
}

// v364 (G-6 phone-clean band): on the AI 再現 LIGHT (phone) path the CHORD PolySynth —
// the only PolySynth on light and the dominant continuous-oscillator load — MUST be
// dropped, while drums/bass/guitar/voice stay, or the phone audio thread underruns and
// playback STOPS (the v364 fix). Desktop/full keeps all 5 parts. Lock the composition by
// re-running band-room.js under a simulated iPhone vs desktop navigator.
{
  const runWithNavigator = (nav) => {
    const win = {
      addEventListener() {}, dispatchEvent() {}, document: documentMock,
      localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
      navigator: nav, Tone: {}, location: { search: "" },
      matchMedia: () => ({ matches: false, addEventListener() {}, addListener() {} })
    };
    const sb = {
      clearInterval() {}, clearTimeout() {}, console, document: documentMock,
      localStorage: win.localStorage, navigator: nav, location: win.location,
      matchMedia: win.matchMedia, URLSearchParams,
      requestAnimationFrame() { return 0; }, cancelAnimationFrame() {},
      setInterval() { return 0; }, setTimeout() { return 0; }, window: win
    };
    sb.globalThis = sb;
    vm.runInNewContext(source, sb, { filename: "band-room.js" });
    return win.BandRoomTestHooks;
  };
  const iphone = runWithNavigator({
    userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
    hardwareConcurrency: 6, deviceMemory: 4
  });
  assert.equal(typeof iphone?.synthPartActiveOnLight, "function", "v364: synthPartActiveOnLight must be exposed on BandRoomTestHooks");
  assert.equal(iphone.aiLightRuntimeEnabled(), true, "v364: an iPhone UA must route to the LIGHT runtime");
  assert.equal(iphone.synthPartActiveOnLight("chord"), false, "v364: the CHORD part MUST be dropped on the phone LIGHT band — it is the only PolySynth on light and the dominant overload that stops playback");
  for (const part of ["drums", "bass", "guitar", "voice"]) {
    assert.equal(iphone.synthPartActiveOnLight(part), true, `v364: the ${part} part must stay on the phone LIGHT band`);
  }
  const desktop = runWithNavigator({
    userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Safari/537.36",
    hardwareConcurrency: 16, deviceMemory: 16
  });
  assert.equal(desktop.aiLightRuntimeEnabled(), false, "v364: a desktop (16 cores / 16 GB / non-mobile UA) must NOT be light");
  assert.equal(desktop.aiLayerLightRuntimeEnabled(), true, "Ordinary desktop AI playback must use the bounded band");
  assert.equal(desktop.synthPartActiveOnLight("chord"), false, "The stable desktop band must avoid the sustained chord voice pool");
}

// v387→v388 (G-7 HAZAMA phone budget): the v366-368 HAZAMA engine (16th arp +
// driving bassline + production glue) must respect the v364 phone-overload
// budget — but pay it in OSC-PER-TRIGGER, never by grid-parity thinning:
// (a) v388 lesson (the on-device 「ピーポー音」 regression): the authored
//     patterns interleave root on even steps and ALL melodic movement on odd
//     steps (arp [0,2,3,2,…] thinned to [0,3,0,3,…] = a two-tone siren; the
//     bassline octave-POPs at steps 3/7/11/15 vanished). Neither trigger loop
//     may grid-skip steps on light — the full authored pattern plays.
// (b) instead BOTH light MonoSynths are single-saw (count light?1) so the
//     per-bar osc-start burst stays halved with the melody intact,
// (c) the 13-node dub/duck glue builds LAZILY (ensureHazamaGlue) — never
//     unconditionally in ensureMaster, where every 原音-only phone would pay
//     its standing cost without ever playing HAZAMA.
{
  for (const fn of ["triggerArpAgent", "triggerBassSeqAgent"]) {
    const start = source.indexOf(`function ${fn}(`);
    assert.ok(start !== -1, `v387: ${fn} should exist (HAZAMA engine)`);
    const body = source.slice(start, start + 4000);
    assert.doesNotMatch(body, /light && s % 2/,
      `v388: ${fn} must NOT grid-parity-thin its 16-step loop on light — the authored patterns carry all melodic movement on odd steps, so a parity skip collapses them to a two-tone siren (the ピーポー regression). Pay the phone budget in osc-per-trigger (count light?1), not in steps`);
  }
  for (const [fn, span] of [["makeArpSynth", 2200], ["makeBassSeqSynth", 1600]]) {
    const start = source.indexOf(`function ${fn}(`);
    assert.ok(start !== -1, `v387: ${fn} should exist`);
    assert.match(source.slice(start, start + span), /count: light \? 1 :/,
      `v388: ${fn} must be a SINGLE saw on light — full 16-step pattern × 1 osc keeps the same osc-start burst as the reverted 8-step × 2 thinning, with the melody intact (mono phone speaker + the part's filters barely resolve the unison anyway)`);
  }
  assert.match(source, /function ensureHazamaGlue\(/,
    "v387: the HAZAMA dub/duck glue must build lazily via ensureHazamaGlue()");
  {
    const emStart = source.indexOf("function ensureMaster(");
    const emEnd = source.indexOf("function ensureMasterFft(");  // the function that directly follows ensureMaster
    assert.ok(emStart !== -1 && emEnd > emStart, "ensureMaster should exist (followed by ensureMasterFft)");
    assert.doesNotMatch(source.slice(emStart, emEnd), /new Tone\.Delay\(0\.3516/,
      "v387: ensureMaster must NOT build the HAZAMA dub network unconditionally — 13 standing nodes on every 原音-only phone session (move it to ensureHazamaGlue)");
  }
  assert.match(source, /\{ ensureHazamaGlue\(\); arpSynth = makeArpSynth\(arpBus\); \}/,
    "v387: the arp build site must ensure the lazy glue before building");
  assert.match(source, /\{ ensureHazamaGlue\(\); bassSeqSynth = makeBassSeqSynth\(bassSeqBus\); \}/,
    "v387: the bassline build site must ensure the lazy glue before building");
}

// A saved rehearsal validates against the loaded score before touching sound or tempo.
{
  const state = { started: true, starting: false, loopA: 0, loopB: 0 };
  const actions = [];
  const tempo = { min: "50", max: "120", value: "100", dispatchEvent: e => actions.push(e.type) };
  const fixture = {
    state, currentMode: "stems", $: () => tempo, Event,
    playbackSelectionTransitionInFlight: () => false,
    playbackStructure: () => [{section:"intro"}, {section:"verse"}, {section:"chorus"}],
    sectionStartSecond: idx => idx * 8, playbackDurationSec: () => 30,
    stopPlayback() { actions.push("stop"); state.started = false; },
    clearLoopRange() { actions.push("clear"); state.loopA = state.loopB = null; },
    seekToPlaybackSecond: seconds => actions.push(seconds), refreshLoopVisuals() {}
  };
  vm.runInNewContext(sourceSection("function readPracticeLoop(", "function jumpToSection("), fixture);
  const saved = { first:"verse", last:"chorus", speed:80 };
  for (const bad of [{...saved, first:"missing"}, {...saved, last:"intro"}, {...saved, speed:121}, {...saved, speed:"80"}]) {
    assert.equal(fixture.restorePracticeLoop(bad), false);
  }
  assert.deepEqual(actions, []);
  assert.equal(fixture.restorePracticeLoop(saved), true);
  assert.deepEqual(actions, ["stop", "clear", "input", 8]);
  assert.deepEqual({ ...fixture.readPracticeLoop() }, saved);
  assert.equal(state.started, false);
}
console.log("Band Room logic check passed (Tabasco fallback 7 songs; timed lyrics 5 songs)");
