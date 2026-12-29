// Bounds, timing, routing and DSP invariants. Browser playback is checked
// separately: a passing score test alone does not tell us how the band sounds.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { catalog, locateMix } from "../audio/physical-band/session-source.mjs";
import { versions, parts, openStream, openPack } from "../audio/physical-band/session-media.mjs";
import { levels, freshMix } from "../audio/physical-band/session-mixer.mjs";
import { createPlayer, stereoWave } from "../audio/physical-band/session-player.mjs";
import { timing, arrange, styles, duration, perform } from "../audio/physical-band/session-score.mjs";
import { rebuild, renderParts } from "../audio/physical-band/session-synthesis.mjs";
import { openResponses } from "../audio/physical-band/session-feel.mjs";
import { learn } from "../audio/physical-band/session-tone.mjs";
const bytes = (f) => readFileSync(new URL("../" + f, import.meta.url));
const read = (f) => bytes(f).toString("utf8");
const surface = read("audio/premix-entry.js");
for (const [search, expected] of [
  ["", "original"],
  ["?mode=original", "original"],
  ["?band=tabasco&mode=stage", "stage"],
  ["?band=hazama&mode=stage", "practice"],
  ["?mode=stage&safe", "practice"],
  ["?mode=stage&mix", "practice"],
  ["?mode=practice", "practice"],
]) {
  const dataset = {};
  runInNewContext(surface, {
    location: { search, hash: "" },
    document: { documentElement: { dataset } },
    URLSearchParams,
  });
  assert.equal(dataset.brSurface, expected, search);
}
const html = read("band-room.html");
const block = html.match(
  /<template id="br-practice-runtime">([\s\S]*?)<\/template>\s*<script>([\s\S]*?)<\/script>/,
);
assert(block);
assert(!/<script[^>]+src="https?:/.test(html.replace(block[0], "")));
const paths = Array.from(block[1].matchAll(/<script src="([^"]+)"/g), (m) => m[1]);
assert.equal(paths.length, 3);
for (const brSurface of ["practice", "stage", "original"]) {
  const added = [],
    ready = [];
  const list = paths.map((src) => ({ getAttribute: () => src }));
  const document = {
    documentElement: { dataset: { brSurface } },
    getElementById: () => ({ content: { querySelectorAll: () => list } }),
    createElement: () => ({}),
    head: {
      append: (s) => {
        assert.equal(s.async, false);
        added.push(s.src);
      },
    },
    addEventListener: (event, fn) => {
      assert.equal(event, "DOMContentLoaded");
      ready.push(fn);
    },
  };
  runInNewContext(block[2], { document });
  ready.forEach((fn) => fn());
  assert.deepEqual(added, brSurface === "practice" ? paths : []);
}
const sw = read("sw.js");
for (const name of [
  "source",
  "player",
  "media",
  "mixer",
  "panel",
  "score",
  "touch",
  "synthesis",
  "worker",
  "tone",
  "kit",
  "strings",
  "feel",
]) {
  const path = "audio/physical-band/session-" + name + ".mjs";
  assert.match(sw, new RegExp(path.replace(".", "\\.") + "\\?v=\\d+"));
  for (const m of read(path).matchAll(/["']\.\/(session-\w+\.mjs\?v=\d+)["']/g))
    assert(sw.includes("audio/physical-band/" + m[1]), m[1]);
}
assert.deepEqual(versions, ["original", "master", "hybrid", "ai"]);
assert.equal(catalog.length, 7);
const mics = { drums: "drums", bass: "bass", guitar: "other", voice: "vocals" };
const voices = [];
const energies = (x) => {
  let s = 0,
    p = 0;
  for (const v of x) {
    s += v * v;
    p = Math.max(Math.abs(v), p);
  }
  return { rms: Math.sqrt(s / x.length), peak: p };
};
let reference;
const releases = new Set();
for (const song of catalog) {
  const groove = JSON.parse(read("presets/arcb-groove/" + song.id + ".json"));
  assert.equal(song.seconds, groove.length_ms / 1000);
  assert(song.trims.length === song.parts.length && song.cue >= 0 && song.cue < song.seconds);
  assert(groove.beats_ms.every((p, i, b) => !i || p > b[i - 1]));
  assert(groove.drums.every((p, i, b) => !i || p[0] >= b[i - 1][0]));
  const feel = timing(groove);
  assert.equal(feel.length, 12);
  for (const [bias, spread] of feel) assert(Math.abs(bias) <= 16 && spread <= 11 && spread >= 0);
  const chart = JSON.parse(read("presets/drum-frames-tabasco-" + song.id + ".json"));
  const pair = timing(groove, chart);
  assert.equal(feel.players.bass.count, 0);
  for (const hand of [pair.players.bass, pair.players.guitar, pair.players.answer]) {
    assert(hand.count > 4 && hand.width >= 5 && hand.width <= 25);
    assert(hand.bias >= -14 && hand.bias <= 16);
  }
  releases.add(pair.players.bass.length.toFixed(2));
  assert.equal(
    timing({
      ...groove,
      bass_touch: [
        [90, 1400],
        [82, 0],
      ],
    }).players.bass.length,
    1,
  );
  if (song.id === "under-the-moon") reference = pair;
  if (song.parts.includes("voice")) voices.push(song.id);
  for (const k of song.parts) {
    const data = bytes("presets/tabasco-stems/" + song.id + "/" + mics[k] + ".mp3");
    const stream = openStream(new Uint8Array(data.buffer, data.byteOffset, data.byteLength), 44100);
    assert(Math.abs(stream.length / 44100 - song.seconds) < 0.09, song.id + " " + k);
  }
  const mix = freshMix(song);
  assert.equal(mix.view, "hybrid");
  mix.parts.drums.source = "take";
  mix.parts.bass.muted = true;
  mix.parts.drums.db = -6;
  const pick = (view) => levels(song, { ...mix, view });
  assert(pick("original").original > 0 && pick("original").master === 0);
  assert(pick("master").master > 0 && pick("master").accents === 0);
  assert(pick("hybrid").master > 0 && pick("hybrid").accents === 1);
  const packed = levels({ ...song, audio: new Map() }, mix);
  assert.equal(packed.hybrid, 1);
  assert.equal(packed.master + packed.accents, 0);
  assert.equal(pick("ai")["ai-bass"], 1);
  assert.equal(pick("ai")["take-drums"], 0);
  assert.equal(pick("mix")["ai-bass"], 0);
  assert.equal(pick("mix")["take-drums"], 10 ** (-6 / 20));
  mix.solo = "bass";
  assert.equal(pick("mix")["take-drums"], 0);
  assert.equal(pick("mix")["ai-bass"], 1);
  mix.solo = "rhythm";
  const duo = pick("mix");
  assert.equal(duo["take-drums"], 10 ** (-6 / 20));
  assert.equal(duo["ai-bass"], 1);
  assert.equal(Object.values(duo).filter(Boolean).length, 2);
  assert.equal(pick("ai")["ai-guitar"], 1);
  mix.solo = "";
  assert.equal(pick("mix")["ai-bass"], 0);
}
assert(releases.size >= 4);

// Verify B as a relationship between players. Repeating a render must not
// redraw the drummer, move a lone stroke, or split up a guitar voicing.
function playedRows() {
  return Array.from({ length: 48 }, (_, i) => {
    const base = 1 + i * 0.1;
    const stroke = (ms, offsets = [0]) => ({
      force: i % 4 ? 0.63 : 0.92,
      ms,
      notes: offsets.map((d) => ({ at: base + 0.001 * (ms + d) })),
    });
    if (!i) return { base, cell: 0, guitar: stroke(7) };
    const swing = ((i * 17) % 13) - 6;
    return {
      base,
      cell: i % 16,
      kick: stroke(0),
      bass: stroke(4 + swing),
      guitar: stroke(12 - swing, [0, 3.4, 7.2]),
    };
  });
}
for (const style of Object.keys(styles)) {
  const raw = playedRows(),
    test = playedRows(),
    again = playedRows();
  openResponses(test, style, 0.1);
  openResponses(again, style, 0.1);
  assert.deepEqual(test, again);
  assert.deepEqual(test[0], raw[0]);
  let early = 0,
    late = 0;
  for (let i = 1; i < test.length; i++) {
    assert.deepEqual(test[i].kick, raw[i].kick);
    const low = test[i].bass.notes[0].at;
    const delta = low - test[i].kick.notes[0].at;
    if (delta < -0.002) early++;
    if (delta > 0.007) late++;
    const chord = test[i].guitar.notes;
    assert(Math.abs(chord[2].at - chord[0].at - 0.0072) < 1e-8);
    assert(chord[0].at - test[i - 1].guitar.notes.at(-1).at >= 0.035 - 1e-8);
    assert(Math.abs(delta) < 0.04);
  }
  assert(early && late, style);
}
assert.deepEqual(voices, ["hey", "i-got-a-feeling", "under-the-moon", "human-fly", "sister"]);
const wave = Float32Array.from(
  { length: 44100 },
  (_, i) => 0.17 * Math.sin(0.1 * i) + 0.04 * Math.cos(0.00043 * i * i),
);
const blank = new Float32Array(wave.length);
const mixBuffer = new Float32Array(3 * wave.length);
mixBuffer.set(wave, 44100 - 820);
assert.equal(
  locateMix({ sampleRate: 44100, getChannelData: () => mixBuffer }, { bass: wave }, 1),
  -820 / 44100,
);
for (const k of parts) assert.equal(energies(rebuild(blank.slice(), k)).peak, 0);
const regenerated = renderParts(
  { drums: wave.slice(), bass: wave.slice(), guitar: wave.slice() },
  [-3, -3, -3],
);
assert(!("ai-voice" in regenerated));
for (const k of parts) {
  const a = regenerated["ai-" + k][0],
    b = regenerated["take-" + k][0];
  assert.equal(a.length, b.length);
  assert.notDeepEqual(a, b);
  const { rms, peak } = energies(a);
  assert(rms > 0.01 && rms < 0.26 && peak <= 1, k);
}
for (const k of ["drums", "guitar"]) {
  const [left, right] = regenerated["ai-" + k];
  assert.notDeepEqual(left, right);
  const silent = renderParts(
    Object.fromEntries(parts.map((p) => [p, (p === k ? blank : wave).slice()])),
    [-3, -3, -3],
  );
  for (const lane of silent["ai-" + k]) assert.equal(energies(lane).peak, 0);
}
const timbres = learn({ bass: wave });
assert.deepEqual(Object.keys(timbres.bass), ["attack", "body"]);
for (const x of Object.values(timbres.bass))
  assert(Array.isArray(x) && x.length < 32 && x.every(Number.isFinite));
const config = { style: "funk", bpm: 160, root: 33, variation: 7 };
for (const invalid of [{ style: "__proto__" }, { root: 36 }, { variation: 100 }, { bpm: 71 }, { bpm: NaN }])
  assert.throws(() => arrange({ ...config, ...invalid }, reference));
for (const style of Object.keys(styles)) {
  for (const bpm of [72, 160]) {
    const plan = { ...config, style, bpm };
    const events = arrange(plan, reference);
    assert.deepEqual(events, arrange(plan, reference));
    assert.notDeepEqual(events, arrange({ ...plan, variation: 1 }, reference));
    assert.deepEqual(new Set(events.map((e) => e.part)), new Set(parts));
    assert(
      events.every(
        (e, i) =>
          e.at >= 0 &&
          e.at < duration(bpm) &&
          (!i || events[i - 1].at <= e.at) &&
          e.vel > 0 &&
          e.vel <= 1 &&
          e.hold > 0,
      ),
    );
  }
}
const result = perform(config, reference, null, timbres);
assert.deepEqual(
  Object.keys(result.channels),
  parts.map((k) => "ai-" + k),
);
for (const [role, lanes] of Object.entries(result.channels)) {
  assert.equal(lanes.length, role === "ai-bass" ? 1 : 2);
  for (const lane of lanes) {
    assert.equal(lane.length, Math.round(result.rate * duration(config.bpm)));
    const { rms, peak } = energies(lane);
    assert(rms > 0.01 && peak < 1);
  }
}
// Both sides of a sketch use the exact score, without a second random
// draw or accidental transfer of a shared ArrayBuffer to the audio worker.
const pairedConfig = { ...config, paired: true };
assert.deepEqual(arrange(pairedConfig, reference), arrange(config, reference));
const pairedResult = perform(pairedConfig, reference, null, timbres);
const transferred = new Set();
for (const part of parts) {
  const base = pairedResult.channels["base-" + part];
  const polished = pairedResult.channels["ai-" + part];
  assert.deepEqual(base, result.channels["ai-" + part]);
  assert.equal(base.length, polished.length);
  for (const [i, lane] of polished.entries()) {
    assert.equal(lane.length, base[i].length);
    const { peak, rms } = energies(lane);
    assert(peak < 1 && rms > 0.01);
    const delta = energies(lane.map((v, j) => v - base[i][j])).rms;
    assert(delta > 0.001 && delta < rms * 0.7);
    for (const b of [lane.buffer, base[i].buffer]) {
      assert(!transferred.has(b));
      transferred.add(b);
    }
  }
}
assert.equal(transferred.size, 10);
const riff = await stereoWave({
  sampleRate: 44100,
  length: wave.length,
  getChannelData: (i) => (i ? blank : wave),
}).arrayBuffer();
assert.equal(Buffer.from(riff).toString("ascii", 0, 4), "RIFF");
assert.equal(new DataView(riff).getUint32(40, true), 4 * wave.length);
// Generate frame headers only. The file parser must reject truncation,
// unexpected roles, untrusted titles, bad digests and out-of-bounds lengths.
const frame = Buffer.alloc(384);
frame.set([255, 251, 148, 0]); // 128 kbps, 48 kHz
const body = Buffer.concat(Array(43).fill(frame));
const sha256 = createHash("sha256").update(body).digest("hex");
const audio = parts.map((k) => ({ key: "ai-" + k, kbps: 128, bytes: body.byteLength, sha256 }));
function file(overrides = {}, suffix = "", edition) {
  const data = {
    version: 1,
    edition,
    tracks: [{ id: "new-1", title: "Trio", frames: 48000, cue: 0, bpm: 120, audio, ...overrides }],
  };
  const header = Buffer.from(JSON.stringify(data));
  const length = Buffer.alloc(4);
  length.writeUInt32LE(header.length);
  return new Blob(["BRMIX01\n", length, header, ...data.tracks[0].audio.map(() => body), suffix]);
}
const track = (await openPack(file(), catalog)).get("new-1");
assert.equal(track.privateSong, true);
assert.equal(track.edition, "01");
assert.equal((await openPack(file({}, "", 2), catalog)).get("new-1").edition, "02");
assert.equal((await openPack(file({}, "", 3), catalog)).get("new-1").edition, "03");
assert.equal(track.audio.size, 3);
assert.equal(freshMix(track).view, "ai");
assert.equal(track.paired, false);
const pairedAudio = [...audio, ...audio.map((a) => ({ ...a, key: a.key.replace("ai-", "base-") }))];
const pair = { compare: "B", audio: pairedAudio };
const pairedTrack = (await openPack(file(pair, "", 4), catalog)).get("new-1");
assert.equal(pairedTrack.edition, "04");
assert.equal(pairedTrack.paired, true);
assert.equal(pairedTrack.audio.size, 6);
for (const song of [pairedTrack, { parts, paired: true, score: pairedConfig }]) {
  const board = freshMix(song);
  assert.equal(levels(song, board)["ai-bass"], 1);
  board.view = "mix";
  for (let mask = 0; mask < 8; mask++) {
    parts.forEach((k, i) => (board.parts[k].source = mask & (1 << i) ? "take" : "ai"));
    const gains = levels(song, board);
    assert.equal(Object.values(gains).filter(Boolean).length, 3);
    for (const [i, k] of parts.entries()) {
      assert.equal(gains["base-" + k], mask & (1 << i) ? 1 : 0);
      assert.equal(gains["ai-" + k] + gains["base-" + k], 1);
      assert(!("take-" + k in gains));
    }
  }
  board.parts.bass.db = -3;
  board.parts.drums.source = "ai";
  board.solo = "rhythm";
  const solo = levels(song, board);
  assert.equal(solo["ai-drums"], 1);
  assert.equal(solo["base-bass"], 10 ** (-3 / 20));
  assert.equal(solo["base-guitar"], 0);
  board.solo = "";
  board.parts.bass.muted = true;
  assert.equal(levels(song, board)["base-bass"], 0);
}
for (const bad of [
  file(pair, "", 3),
  file({}, "", 4),
  file({ compare: "B" }, "", 4),
  file({ ...pair, compare: "take" }, "", 4),
  file({ ...pair, audio: [...pairedAudio.slice(0, 5), pairedAudio[0]] }, "", 4),
  file({ ...pair, audio: [...pairedAudio.slice(0, 5), { ...audio[0], key: "base-voice" }] }, "", 4),
  file({ ...pair, id: "under-the-moon" }, "", 4),
  file({ frames: 0 }),
  file({ title: "<b>" }),
  file({ id: "../x" }),
  file({}, "junk"),
  file({ audio: [audio[0], audio[0], audio[1]] }),
  file({ audio: audio.map((x) => ({ ...x, sha256: "f".repeat(64) })) }),
  file({ id: "electric-sheep" }),
  file().slice(0, -1),
  new Blob([frame]),
])
  await assert.rejects(openPack(bad, catalog));
assert.throws(() => openStream(new Uint8Array(frame), 44100));
// Closing during an asynchronous read cannot restart a song or arm audio.
let count = 0,
  started = false,
  signal;
const player = createPlayer({
  song: catalog[0],
  mix: freshMix(catalog[0]),
  context: {
    resume: async () => {
      count++;
    },
  },
  notify: (event) => {
    if (event.state === "playing") started = true;
  },
  reader: (_song, token) =>
    new Promise((_resolve, reject) => {
      signal = token;
      token.addEventListener("abort", () => reject(new Error("cancel")));
    }),
});
player.seek(42);
player.repeat();
assert.equal(count, 0);
assert.equal(player.now(), catalog[0].seconds - 12);
const pending = player.toggle();
await Promise.resolve();
player.close();
await pending;
assert.equal(signal.aborted, true);
assert.equal(started, false);
assert.equal(count, 1);
assert.equal(player.canExport, false);
await assert.rejects(player.backing());
console.log(
  "Band Room: 7 song clocks, 4 mix paths, isolated local file, part synthesis, trio and manual start OK",
);
