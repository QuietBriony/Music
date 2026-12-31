import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { chapterAt, publishedRetakes } from "../audio/band-album.mjs";
import { tracks as aiTracks, createAIAlbumPlayer } from "../audio/ai-album.mjs";
import { readChapters } from "../audio/retake-chapters.mjs";
import { createPremixPlayer, PREMIX_GAIN, premixMediaUrl } from "../audio/premix-player.mjs";
import { createPremixMastering, premixMasterSettings, PREMIX_EQ } from "../audio/premix-mastering.mjs";

const sourcePath = "presets/tabasco-premix/hey.m4a";
for (const host of ["music-stack.pages.dev", "preview.music-stack.pages.dev"]) {
  assert.equal(premixMediaUrl(sourcePath, `https://${host}/band-room`), `https://quietbriony.github.io/Music/${sourcePath}`);
}
for (const host of ["127.0.0.1:8767", "quietbriony.github.io", "unrelated.pages.dev", "music-stack.pages.dev.example.org"]) {
  assert.equal(premixMediaUrl(sourcePath, `https://${host}/band-room`), sourcePath);
}

const catalog = JSON.parse(readFileSync("presets/bands.json", "utf8")).bands.tabasco.songs;
const proof = JSON.parse(readFileSync("presets/tabasco-premix/provenance.json", "utf8"));
assert.equal(proof.files.length, 7);
for (const song of catalog) {
  const f = proof.files.find((f) => f.song_id === song.id);
  const bytes = readFileSync(song.original_mix.url);
  assert.equal(f.path, song.original_mix.url);
  assert.equal(f.title, song.title); assert.equal(f.track, song.track);
  assert.equal(f.duration_s, song.original_mix.duration_s);
  assert.equal(bytes.length, f.bytes);
  assert.equal(createHash("sha256").update(bytes).digest("hex"), f.sha256);
  assert.ok(bytes.length < 25 * 1024 * 1024, "Each existing Pages asset must fit the file limit");
  assert.equal(song.original_mix.gain_db, -2.2);
}
assert.equal(proof.files.reduce((n, f) => n + f.bytes, 0), 46658249);

// A clean install must resolve only the seven approved mixes without choosing a file.
const retakeManifest = "presets/arcb-retakes/provenance.json";
const { version: releaseVersion, files: releaseFiles } = JSON.parse(readFileSync(retakeManifest, "utf8"));
assert.equal(releaseVersion, 5);
const previousFetch = globalThis.fetch;
let reviewed;
try {
  let files = releaseFiles, version = releaseVersion;
  globalThis.fetch = async url => {
    assert.equal(url, retakeManifest + "?v=5");
    return { ok:true, json:async () => ({version, files}) };
  };
  reviewed = await publishedRetakes();
  assert.deepEqual(reviewed.map(t => t.title), ["いいねのうた（満ち潮）","Let It Turn Red","First Ferry","Bass Reply","Night Steps","Pocket Dub","生ベースに返す｜小石"]);
  assert.deepEqual(reviewed.map(t => t.track), ["01","02","03","04","05","06","07"]);
  assert.ok(reviewed.every(t => !catalog.some(song => song.id === t.id)));
  assert.deepEqual(reviewed.map(t => t.take), [null, "B", "B", null, null, null, null]);
  assert.deepEqual(reviewed.map(t => t.artist), ["88", "Virtual ARCB", "Virtual ARCB", "88", "88", "88", "88"]);
  assert.deepEqual(reviewed.map(t => t.group), ["いいねのうた","Virtual ARCB","Virtual ARCB","セッション","セッション","セッション","セッション"]);
  const koishi = reviewed.at(-1);
  assert.equal(koishi.id, "koishi");
  assert.equal(Math.round(koishi.duration), 136);
  const notes = readFileSync("band-room.html", "utf8").split('id="koishi-notes"')[1].split("</section>")[0];
  const seconds = Array.from(notes.matchAll(/data-second="(\d+)"/g), match => Number(match[1]));
  assert.deepEqual(seconds, [31, 63, 79, 110]);
  assert.ok(seconds.every(t => t > 0 && t < koishi.duration));
  for (const item of releaseFiles) {
    const bytes = readFileSync(item.path);
    assert.equal(bytes.length, item.bytes);
    assert.ok(bytes.length < 25 * 1024 * 1024);
    assert.equal(createHash("sha256").update(bytes).digest("hex"),item.sha256);
    assert.equal(bytes.toString("ascii",4,8),"ftyp");
  }
  version = 4;
  await assert.rejects(publishedRetakes(), /catalog/);
  version = releaseVersion;
  for (files of [releaseFiles.slice(0,3), releaseFiles.slice(0,6),
      releaseFiles.map((s,i) => i === 6 ? {...s, song_id:"bass-reply"} : s),
      releaseFiles.map((s,i) => i === 6 ? {...s, sha256:releaseFiles[3].sha256} : s),
      releaseFiles.map((s,i) => i === 3 ? {...s, take:"B"} : s),
      releaseFiles.map((s,i) => i === 4 ? {...s, group:"Virtual ARCB"} : s),
      releaseFiles.map((s,i) => i === 5 ? {...s, path:releaseFiles[4].path} : s), [...releaseFiles].reverse(),
      releaseFiles.map((s,i) => i === 0 ? {...s, take:"B"} : s),
      releaseFiles.map((s,i) => i === 0 ? {...s, sha256:"abb04f1b5bb9cc964b7c1d0f55a352e7f8e00dc00103a0eb53c6a9b5eb717631"} : s),
      releaseFiles.map((s,i) => i === 1 ? {...s, take:"A"} : s),
      releaseFiles.map((s,i) => i === 2 ? {...s, sha256:"0".repeat(64)} : s),
      [...releaseFiles,releaseFiles[0]], [{...releaseFiles[0],path:sourcePath},...releaseFiles.slice(1)]]) {
    await assert.rejects(publishedRetakes(), /catalog/);
  }
} finally { globalThis.fetch = previousFetch; }
// AI is a fixed album of the same seven songs. No audio work happens until
// play, changing songs cancels pending work, and a stale end cannot advance.
{
  assert.deepEqual(
    aiTracks.map(({ track, id, title }) => [track, id, title]),
    [...proof.files].sort((a, b) => a.track - b.track).map(s => [s.track, s.song_id, s.title]),
    "The retake album should match every title, number and song in the original album"
  );
  const engines = [], ended = [];
  const player = createAIAlbumPlayer({
    onChange() {}, onEnded: id => ended.push(id),
    getContext: () => ({ addEventListener() {} }),
    createEngine({ song, mix, notify }) {
      assert.equal(mix.view, "ai");
      let t = 0;
      const engine = {
        id: song.id, mix, now: () => t, notify,
        toggle() { notify({ state: "loading" }); },
        pause() { notify({ state: "paused" }); },
        seek(seconds) { t = seconds; },
        set(value) { engine.mix = value; },
        close() { engine.closed = true; }
      };
      engines.push(engine);
      return engine;
    }
  });
  assert.throws(() => player.select(reviewed[0]), /Unknown/);
  player.select(aiTracks[0]);
  player.seek(12);
  assert.equal(engines.length, 0);
  player.play();
  player.play();
  assert.equal(engines.length, 1);
  assert.equal(engines[0].now(), 12);
  player.pause();
  assert.equal(player.snapshot().phase, "paused");
  player.setVolume(0.57);
  player.select(aiTracks[1]);
  assert.ok(engines[0].closed);
  player.play();
  assert.equal(engines[1].mix.volume, 0.57);
  engines[0].notify({ state: "ended" });
  assert.equal(player.snapshot().phase, "loading");
  engines[1].notify({ state: "playing" });
  engines[1].notify({ state: "ended" });
  engines[1].notify({ state: "ended" });
  assert.deepEqual(ended,[aiTracks[1].id]);
}
const entry = readFileSync("audio/premix-entry.js", "utf8");
const preview = readFileSync("audio/premix-preview.mjs", "utf8");
const release = readFileSync("sw.js", "utf8").match(/const VERSION = "hazama-fm-(v\d+)"/)[1];
assert.ok(preview.includes(`release ${release} · ライブ原音`), "Original and practice should show the same release");

// Exercise the same activation handlers used by the native links and share sheet.
async function checkPassageLink(input, expectedSeek, expectedCue = null, expectedLoop = null) {
  const location = new URL(input, "https://test/Music/band-room");
  const handlers = {}, links = ["original", "stems", "synth"].map(mode => ({
    dataset: { mode }, setAttribute() {}, removeAttribute() {}
  }));
  const nav = { addEventListener(type, fn) { handlers[type] = fn; } };
  const pin = { setAttribute(k,v) { this[k]=v; }, addEventListener(_,fn) { this.click=fn; } };
  const control = () => ({ hidden:true, disabled:true, addEventListener(_, fn) { this.click=fn; } });
  const saveRehearsal = control(), recallRehearsal = control(), savedStatus = { hidden:true }, shelf = {};
  const feedback = {removeAttribute(name){delete this[name];}, addEventListener(name,fn){ this[name]=fn; }};
  const back = { hidden:true, addEventListener(_,fn) { this.click=fn; } };
  const practiceBack = { ...back };
  const rehearsal = { hidden:true }, loopLink = {}, reference = { ...back }, backing = { ...back }, times = {};
  let drumLoop = null, practiceLoop = null;
  let rehearsed;
  let restored, restoredLoop, shared, jumped, position = 59.32;
  const storage = new Map();
  const button = { addEventListener(type, fn) { handlers.share = fn; } };
  const document = { documentElement:{ dataset:{ brSurface:"practice" } },
    getElementById: id => ({"br-listening-mode":nav, "br-listen-note":feedback, "br-lyric-shelf":shelf, "br-cue-pin":pin, "br-cue-return":back, "br-stem-cue":practiceBack,
      "br-loop-practice":loopLink, "br-drum-rehearsal":rehearsal, "br-drum-reference":reference, "br-drum-backing":backing, "br-rehearsal-times":times,
      "br-save-rehearsal":saveRehearsal, "br-recall-rehearsal":recallRehearsal, "br-saved-rehearsal-status":savedStatus})[id], querySelectorAll: () => links,
    querySelector: selector => selector === "[data-share-link]" ? button : {} };
  vm.runInNewContext(preview.replace(/^import [^\n]+\n/, ""), {
    document, location, URL, URLSearchParams, clearTimeout() {}, setTimeout() {},
    history:{replaceState(_state,_title,url) { location.href=url.href; }},
    navigator:{ share: async ({url}) => { shared = new URL(url); } },
    localStorage:{ getItem:key => storage.get(key) ?? null, setItem:(key,value) => storage.set(key,value), removeItem:key => storage.delete(key) },
    window:{ addEventListener(type, fn) { handlers[type] = fn; } }
  });
  const select = (band, song, mode) => handlers["band-room:selection"]({detail:{band, song, mode}});
  select("other", "hey", "stems");
  assert.equal(feedback.hidden,true);
  assert.equal(feedback.href,undefined);
  select("tabasco", "unlisted", "original");
  assert.equal(feedback.hidden,true);
  select("tabasco", "hey", "stems");
  assert.equal(feedback.hidden,true,"A provisional song during startup cannot create a note");
  assert.equal(shelf.href,"https://test/Music/lyric-lab.html#band-room=tabasco&song=hey&mode=stems");
  let mix, mastering, profile, practice;
  handlers["band-room:transport-ready"]({detail:{ read:() => ({ position, duration:240, drumLoop, mix, mastering, profile, practice }),
    drumLeadInSecond:t => Math.max(0,t-4), rehearseDrums:(t,b) => { rehearsed=[t,b]; },
    readPracticeLoop:() => practiceLoop,
    restorePracticeLoop:loop => { restoredLoop = loop; practiceLoop = loop; return true; },
    seek:t => { restored=t; }, jump:t => { jumped=t; } }});
  assert.equal(restored, expectedSeek);
  assert.equal(feedback.hidden,false);
  if (expectedLoop) {
    assert.deepEqual(JSON.parse(JSON.stringify(restoredLoop)), expectedLoop);
    assert.match(savedStatus.textContent, new RegExp(`${expectedLoop.first}.*${expectedLoop.last}.*${expectedLoop.speed}%`));
  } else assert.equal(restoredLoop, undefined);
  assert.equal(saveRehearsal.disabled, practiceLoop === null);
  if (!expectedLoop) {
    practiceLoop = { first:"verse", last:"chorus", speed:80 };
    handlers["band-room:loop-change"]();
    assert.equal(saveRehearsal.disabled, false);
    saveRehearsal.click();
    assert.equal(recallRehearsal.disabled, false);
    practiceLoop = null;
    handlers["band-room:loop-change"]();
    recallRehearsal.click();
    assert.deepEqual(JSON.parse(JSON.stringify(restoredLoop)), { first:"verse", last:"chorus", speed:80 });
    assert.match(savedStatus.textContent, /呼び出し.*verse.*chorus.*80%/);
  }
  assert.equal(back.hidden, expectedCue === null);
  assert.equal(practiceBack.hidden, back.hidden);
  assert.equal(rehearsal.hidden, expectedCue === null || expectedCue >= 240);
  if (!rehearsal.hidden) {
    reference.click(); assert.deepEqual(rehearsed,[expectedCue,false]);
    backing.click(); assert.deepEqual(rehearsed,[expectedCue,true]);
    assert.equal(backing.textContent,expectedCue === 0 ? "曲頭から叩く" : "助走つきで叩く");
  }
  if (expectedCue !== null) {
    assert.equal(practiceBack.textContent, back.textContent);
    practiceBack.click(); assert.equal(jumped, expectedCue);
    back.click();
    assert.equal(jumped, expectedCue);
  }
  select("tabasco", "electric-sheep", "stems");
  assert.equal(new URL(feedback.href).searchParams.has("t"),false,"Changing song drops the pinned position");
  assert.equal(recallRehearsal.disabled, true, "Saved rehearsal is scoped to its recording");
  assert.equal(rehearsal.hidden,true);
  drumLoop = {start:24, label:"chorus"};
  handlers["band-room:loop-change"]();
  assert.equal(rehearsal.hidden,false);
  assert.equal(loopLink.hidden,false);
  assert.match(times.textContent,/chorus.*0:24.*0:20/);
  assert.equal(back.hidden,true, "Choosing a loop must not create a pinned comparison time");
  drumLoop = null;
  handlers["band-room:loop-change"]();
  assert.equal(rehearsal.hidden,true);
  assert.equal(loopLink.hidden,true);
  assert.equal(back.hidden, true);
  practiceLoop = { first:"intro", last:"outro", speed:120 };
  handlers["band-room:loop-change"]();
  const stamp = (link, type) => {
    link.href = new URL(link.href, location).href;
    handlers[type]({target:{closest: () => link}});
    return new URL(link.href).searchParams;
  };
  assert.equal(stamp(links[0], "click").get("t"), "59.3");
  position=0; pin.click(); position=19.7;
  assert.equal(new URL(feedback.href).searchParams.get("t"),"0");
  assert.equal(new URL(links[0].href).searchParams.get("cue"), "1", "Native link menus can read a pinned URL before any click");
  assert.equal(stamp(links[0], "click").get("t"), "0");
  assert.equal(stamp(links[2], "contextmenu").get("cue"), "1");
  pin.click();
  assert.equal(new URL(feedback.href).searchParams.has("t"),false,"Only a pinned cue may cross into the listening notebook");
  assert.equal(new URL(links[0].href).searchParams.has("cue"), false);
  assert.equal(location.searchParams.has("cue"), false);
  position=59.32; pin.click(); position=62.5;
  assert.equal(feedback.href,"https://test/Music/lyric-lab.html?listen=live&tool=band-room&band=tabasco&song=electric-sheep&mode=stems&t=59.3&cue=1#listen-notes");
  assert.equal(stamp(links[0], "auxclick").get("t"), "59.3");
  back.click(); assert.equal(jumped,59.3);
  await handlers.share();
  assert.equal(shared.searchParams.get("song"), "electric-sheep");
  assert.equal(shared.searchParams.get("mode"), "stems");
  assert.equal(shared.searchParams.get("t"), "59.3");
  assert.equal(shared.searchParams.get("loopFirst"), "intro");
  assert.equal(shared.searchParams.get("loopLast"), "outro");
  assert.equal(shared.searchParams.get("loopSpeed"), "120");
  assert.equal(shared.searchParams.get("cue"), "1");
  practiceLoop = null;
  await handlers.share();
  assert.equal(shared.searchParams.get("t"), "62.5");
  assert.equal(shared.searchParams.has("cue"), false, "A plain timestamp still shares the current playback position");
  select("tabasco", "human-fly", "stems");
  mix="dub"; handlers["band-room:listening-change"]();
  assert.equal(new URL(feedback.href).searchParams.get("mix"),"dub");
  mix=null; mastering="blend"; feedback.contextmenu();
  assert.equal(new URL(feedback.href).searchParams.get("mix"),"blend");
  mix="minus-drums"; feedback.auxclick();
  assert.equal(new URL(feedback.href).searchParams.get("mix"),"minus-drums");
  mix=null;
  for (const [part,expected] of [["bass","minus-bass"],["other","minus-guitar"]]) {
    practice=part;
    handlers["band-room:listening-change"]();
    assert.equal(new URL(feedback.href).searchParams.get("mix"),expected);
  }
  select("tabasco", "hey", "synth");
  handlers["band-room:performance"]({detail:{arrangement:"band",resynth:true,private:"secret"}});
  assert.equal(feedback.href,"https://test/Music/lyric-lab.html?listen=live&tool=band-room&band=tabasco&song=hey&mode=synth&guitar=score&vocal=resynth#listen-notes");
  select("tabasco","hey","original");
  assert.doesNotMatch(feedback.href,/mix=|guitar=|vocal=|arrangement=|secret/);
  for (profile of ["live","original"]) {
    feedback.click();
    assert.equal(new URL(feedback.href).searchParams.get("master"),profile);
  }
  select("hazama", "still-moving", "stems");
  assert.equal(back.hidden, true);
  assert.equal(saveRehearsal.hidden, false);
  assert.equal(location.searchParams.has("t"), false);
  assert.equal(stamp(links[0], "contextmenu").has("t"), false, "Another recording starts at its own beginning");
}
for (const [params, expected, cue] of [
  ["band=tabasco&song=hey&mode=stems&t=50.4&cue=1", 50.4, 50.4],
  ["band=tabasco&song=hey&mode=stems&t=0&cue=1", undefined, 0],
  ["band=tabasco&song=missing&mode=stems&t=50.4&cue=1", undefined],
  ["band=tabasco&song=hey&mode=stems&t=900&cue=1", 900],
  ["band=tabasco&song=hey&mode=stems&t=50.4", 50.4],
  ["band=tabasco&song=missing&mode=stems&t=50", undefined],
  ["band=tabasco&song=hey&mode=synth&t=50", undefined],
  ["band=tabasco&song=hey&mode=stems&t=-1", undefined],
  ["band=tabasco&song=hey&mode=stems&t=Infinity", undefined],
  ["band=tabasco&song=hey&mode=stems", undefined]
]) await checkPassageLink("?" + params, expected, cue);
await checkPassageLink(
  "?band=tabasco&song=hey&mode=stems&t=12&loopFirst=verse&loopLast=chorus&loopSpeed=75",
  12, null, { first:"verse", last:"chorus", speed:75 }
);
await checkPassageLink(
  "?band=tabasco&song=missing&mode=stems&loopFirst=verse&loopLast=chorus&loopSpeed=75",
  undefined
);
await checkPassageLink(
  "?band=tabasco&song=hey&mode=stems&loopFirst=verse&loopLast=chorus&loopSpeed=fast",
  undefined
);
for (const [url, expected] of [
  ["https://test/band-room.html", "original"],
  ["https://test/band-room.html?band=tabasco&song=hey", "original"],
  ["https://test/band-room.html?band=tabasco&mode=original", "original"],
  ["https://test/band-room.html?mode=ideas", "original"],
  ["https://test/band-room.html?mode=ideas&source=device", "original"],
  ["https://test/band-room.html?mode=remake", "original"],
  ["https://test/band-room.html?mode=remake&safe=1", "practice"],
  ["https://test/band-room.html?mode=ideas&band=hazama", "practice"],
  ["https://test/band-room.html?mode=ideas&song=koishi", "original"],
  ["https://test/band-room.html?mode=retakes", "original"],
  ["https://test/band-room.html?mode=retakes&source=device", "original"],
  ["https://test/band-room.html?mode=stems", "practice"],
  ["https://test/band-room.html?mode=synth", "practice"],
  ["https://test/band-room.html?mix=karaoke", "practice"],
  ["https://test/band-room.html?band=hazama", "practice"],
  ["https://test/band-room.html?bandId=hazama&mode=original", "practice"],
  ["https://test/band-room.html?safe=1", "practice"],
  ["https://test/band-room.html#br-guitar-audition", "practice"]
]) {
  const document = { documentElement: { dataset: {} } };
  vm.runInNewContext(entry, { document, location: new URL(url), URLSearchParams });
  assert.equal(document.documentElement.dataset.brSurface, expected, url);
  const mode = new URL(url).searchParams.get("mode");
  const album = expected === "original" && mode === "remake" ? "ai" :
    expected === "original" && ["ideas", "retakes"].includes(mode) ? "ideas" : undefined;
  assert.equal(document.documentElement.dataset.brAlbum, album, url);
}

const deferred = () => { let resolve, reject; const promise = new Promise((a, b) => { resolve = a; reject = b; }); return { promise, resolve, reject }; };
const events = {};
const requests = [];
const media = { paused: true, currentTime: 0, readyState: 0, duration: NaN, ended: false,
  addEventListener(name, cb) { events[name] = cb; },
  pause() { this.paused = true; },
  play() { this.paused = false; const d = deferred(); requests.push(d); return d.promise; },
  removeAttribute() { this.src = ""; }, load() { this.readyState = 0; this.duration = NaN; }
};
let sources = 0, contextCalls = 0;
const param = () => ({ value: 0, cancelScheduledValues() {}, setValueAtTime(v) { this.value = v; }, linearRampToValueAtTime(v) { this.value = v; } });
const gains = [], filters = [];
const context = { currentTime: 0, state: "running", destination: {}, addEventListener() {}, resume: () => Promise.resolve(),
  createMediaElementSource() { ++sources; return { connect() {} }; },
  createGain() { const node = { gain: param(), connect() {} }; gains.push(node); return node; },
  createBiquadFilter() { const node = { frequency: param(), Q: param(), gain: param(), connect() {} }; filters.push(node); return node; } };
const p = createPremixPlayer({ media, getContext: () => { ++contextCalls; return context; } });
assert.equal(media.crossOrigin, "anonymous");
p.select(catalog[0]);
p.setProfile("original");
assert.equal(contextCalls, 0); assert.equal(media.src, "");
p.seek(12); assert.equal(p.snapshot().position, 12);
const first = p.play();
const [output, dry, wet] = gains;
assert.equal(dry.gain.value, PREMIX_GAIN); assert.equal(wet.gain.value, 0);
assert.equal(filters.length, 3);
assert.equal(media.src, catalog[0].original_mix.url);
media.readyState = 1; media.duration = 44.7; events.loadedmetadata();
assert.equal(media.currentTime, 12, "Seek before metadata survives first play");
p.stop(); requests[0].resolve(); await first;
assert.equal(p.snapshot().phase, "idle"); assert.ok(media.paused); assert.equal(output.gain.value, 0); assert.equal(media.currentTime, 0);

const old = p.play(); p.select(catalog[1]); const newer = p.play();
requests[1].reject(new Error("old abort")); await old;
assert.equal(p.snapshot().phase, "loading"); assert.ok(!media.paused, "An old abort must not pause the new song");
requests[2].resolve(); await newer;
assert.equal(p.snapshot().phase, "playing"); assert.equal(sources, 1);
assert.equal(output.gain.value, 1);
p.setProfile("live");
assert.equal(dry.gain.value, 0);
assert.equal(wet.gain.value, 10 ** (premixMasterSettings(catalog[1].id).liveDb / 20));
assert.equal(media.currentTime, 0, "A/B must not restart or seek the stream");
p.setVolume(0); assert.equal(output.gain.value, 0);
p.setProfile("original"); assert.equal(output.gain.value, 0, "A/B must respect mute");
p.setVolume(3); assert.equal(output.gain.value, 1);
p.setVolume(NaN); assert.equal(output.gain.value, 1);
p.seek(-1); assert.equal(p.snapshot().position, 0);
p.pause(); assert.equal(output.gain.value, 0);
p.setProfile("live"); assert.equal(output.gain.value, 0, "A/B must not restart after pause");
const failed = p.play(); requests[3].reject(new Error("network failure")); await failed;
assert.equal(p.snapshot().phase, "error"); assert.equal(output.gain.value, 0); assert.ok(media.paused);
media.error = {}; events.error(); assert.equal(p.snapshot().phase, "error");
assert.equal(sources, 1, "No alternate/stem/synth source on error");
assert.throws(() => p.select({ id: "bad", original_mix: { url: "https://example.com/music" } }));
const blocked = createPremixPlayer({ media, getContext: () => ({ createMediaElementSource() { throw new Error("Unavailable graph"); } }) });
const count = requests.length;
blocked.select(catalog[0]); await blocked.play(); await blocked.play();
assert.equal(requests.length, count, "A failed output graph must never fall back to unattenuated native audio");
assert.equal(media.src, "");
for (const s of catalog) {
  const setting = premixMasterSettings(s.id);
  assert.ok(setting.liveDb <= -1.5 && setting.originalDb <= -2.2);
}
const measurements = JSON.parse(readFileSync("docs/premix-mastering-measurement-20261019.json", "utf8"));
assert.equal(measurements.rows.length, 7);
for (const row of measurements.rows) {
  const input = proof.files.find((f) => f.song_id === row.song);
  assert.equal(row.source_sha256, input.sha256, "Calibration must refer to the immutable source");
  assert.deepEqual(premixMasterSettings(row.song), { liveDb: row.live_gain_db, originalDb: row.original_gain_db });
  assert.ok(Math.abs(row.original.lufs - row.live_48000.lufs) <= 0.11, "A/B levels must stay matched");
  assert.ok(row.live_48000.true_peak_dbtp <= -1.4, "Measured full-song output needs headroom");
}
assert.deepEqual(premixMasterSettings("__proto__"), { liveDb: -3, originalDb: -3 });
// Suspended contexts set both gates immediately, with no pending start ramp.
context.state = "suspended";
const master = createPremixMastering(context, { connect() {} }, output, { songId: "electric-sheep", profile: "live" });
master.configure("electric-sheep", "original");
assert.equal(gains.at(-1).gain.value, 0);
assert.equal(gains.at(-2).gain.value, 10 ** (-2.9 / 20));
assert.equal(PREMIX_EQ.length, 3);
console.log("PASS: seven immutable original assets; routing, streaming lifecycle, seek, mute, cancellation and failure isolation");

// Natural end follows a browser pause event; a manual pause, a late event or
// a network error must never start the next song. Keep one output graph.
{
  context.state = "running";
  const on = {}, finished = [];
  const element = {
    paused:true, ended:false, readyState:0, duration:NaN, currentTime:0,
    addEventListener(type,cb) { on[type] = cb; },
    play() { this.paused = this.ended = false; return Promise.resolve(); },
    pause() { this.paused = true; },
    removeAttribute() { this.src = ""; },
    load() { this.readyState = 0; this.ended = false; }
  };
  const transport = createPremixPlayer({ media:element, getContext:() => context,
    onEnded:id => finished.push(id) });
  const start = sources;
  for (const song of catalog) {
    transport.select(song);
    assert.equal(element.src, "");
    await transport.play();
    element.paused = element.ended = true;
    on.pause();
    on.ended();
    on.ended();
    assert.equal(transport.snapshot().phase, "ended");
  }
  assert.equal(sources - start, 1);
  assert.deepEqual(finished, catalog.map(song => song.id));
  transport.select(catalog[1]);
  await transport.play();
  transport.pause();
  element.ended = true;
  on.ended();
  assert.equal(finished.length, 7);
  assert.throws(() => transport.selectRetake(catalog[0]));
  assert.throws(() => transport.select(reviewed[0]));
  assert.throws(() => transport.selectRetake({...reviewed[0],original_mix:reviewed[1].original_mix}));
  assert.throws(() => transport.selectRetake({...reviewed[0],original_mix:{url:"https://example.com/x.m4a"}}));
  for (const song of reviewed) {
    transport.selectRetake(song);
    assert.equal(element.src,"");
    assert.equal(transport.snapshot().profile,"original");
    if (song.track === "01") {
      transport.seek(105);
      assert.equal(transport.snapshot().position,105);
    }
    if (song.id === "koishi") {
      transport.seek(79);
      assert.equal(transport.snapshot().position, 79);
      assert.equal(element.src, "", "Selecting the bass track or seeking cannot start a stream");
    }
    await transport.play();
    const revision = releaseFiles.find(f => f.song_id === song.id).sha256.slice(0,12);
    const path = song.original_mix.url + "?v=" + revision;
    assert.equal(element.src, path);
    assert.equal(premixMediaUrl(path, "https://music-stack.pages.dev/band-room"),
      "https://quietbriony.github.io/Music/" + path);
    element.paused = element.ended = true;
    on.ended();
  }
  assert.deepEqual(finished.slice(7),reviewed.map(t => t.id));
  assert.equal(sources - start,1);
  assert.throws(() => transport.selectLocal("https://example.com/test.mp3",20));
  transport.selectLocal(new Blob(["local"]),20);
  await transport.play();
  assert.match(element.src,/^blob:/);
  transport.select(catalog[0]);
  assert.equal(element.src,"");
}

// Synthetic metadata only: no songs, file names, identifiers or network calls.
{
  const uint = value => { const b = Buffer.alloc(4); b.writeUInt32BE(value); return b; };
  const frame = (name, data) => Buffer.concat([Buffer.from(name),uint(data.length),Buffer.alloc(2),data]);
  const chap = (title, a, b) => frame("CHAP",Buffer.concat([
    Buffer.from("c"+a+"\0"),uint(a),uint(b),Buffer.alloc(8,255),
    frame("TIT2",Buffer.concat([Buffer.from([3]),Buffer.from(title)])),
    frame("TALB",Buffer.from([3,a === 0 ? 65 : 66]))
  ]));
  function album(a,b) {
    const body = Buffer.concat([chap("二",a,b),chap("一",0,12000)]);
    assert.ok(body.length < 128);
    return new Blob([Buffer.from([73,68,51,4,0,0]),uint(body.length),body,new Uint8Array(12)]);
  }
  const songs = await readChapters(album(12000,25000));
  assert.deepEqual(songs.map(s => s.title),["一","二"]);
  assert.deepEqual(songs.map(s => s.group),["A","B"]);
  assert.deepEqual([0,11.99,12,25].map(t => chapterAt(songs,t)),[0,0,1,1]);
  await assert.rejects(readChapters(album(11000,24000)));
  await assert.rejects(readChapters(album(12000,11999)));
  await assert.rejects(readChapters(new Blob(["no chapter tag"])));
}
console.log("PASS: seven approved mixes, separate AI and original albums, boundaries, cancellation, local-only playback and chapter validation");
