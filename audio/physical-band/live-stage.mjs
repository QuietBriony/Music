import { livePhrases, makeAir } from "./live-phrasing.mjs?v=2";

// Optional existing take layers for the Tabasco score. No full mix, bass
// recording or drum track is played here. The two time bases meet once at
// START. The original voice never runs through a resampler for tempo changes.
const SINGING = new Set(["hey", "i-got-a-feeling", "under-the-moon", "sister", "human-fly"]);
const SONGS = new Set([...SINGING, "tabasco", "electric-sheep"]);
const ratio = db => 10 ** (db / 20);
const RATE = 22050;
const MAX_SECONDS = 372;
const PRESETS = new URL("../../presets/", import.meta.url);

function rowsByBar(events, step) {
  const bars = new Map();
  for (const [ms, length, note, velocity, touch] of events) {
    const time = ms / step;
    const bar = Math.floor(time / 16);
    if (!bars.has(bar)) bars.set(bar, []);
    const row = [bar, time - 16*bar, length / step, note, velocity / 100];
    if (touch != null) row.push(touch);
    bars.get(bar).push(row);
  }
  return bars;
}

// The supplemental fingerings belong to individual score rows, not just
// the audio recording. See score_key() in scripts/derive-arcb-feel.py.
function scoreKey(data) {
  let key = 2166136261;
  for (const name of ["drum_line", "bass_line", "guitar_line", "vocal_melody"]) {
    const events = data[name]?.events ?? [];
    if (!Array.isArray(events) || events.length > 5500) return null;
    key = Math.imul(key ^ events.length, 16777619);
    for (const row of events) {
      if (!Array.isArray(row) || row.length !== 5 || !row.every(Number.isFinite)) return null;
      for (const field of row) key = Math.imul(key ^ Math.round(field*10000), 16777619);
    }
  }
  return key >>> 0;
}

export function readPerformance(sheet, data, song) {
  if (!SONGS.has(song) || data?.song_id !== "tabasco-" + song ||
      sheet?.version !== 1 || sheet.song !== song ||
      !Number.isSafeInteger(sheet.score_key) || sheet.score_key !== scoreKey(data) ||
      SINGING.has(song) !== !!data.vocal_melody?.events?.length ||
      sheet.premix !== data.premix_reference?.sha256 || !/^[a-f0-9]{64}$/.test(sheet.premix) ||
      sheet.length_ms !== Math.round(1000 * data.performance_duration_s) ||
      !(sheet.length_ms > 0 && sheet.length_ms <= MAX_SECONDS * 1000) ||
      sheet.bpm !== data.drum_line?.bpm_fit || !(sheet.bpm > 50 && sheet.bpm < 250) ||
      !Number.isInteger(sheet.downbeat) || sheet.downbeat < 0 || sheet.downbeat > 3) return null;
  const step = 15000 / sheet.bpm;
  const inSong = ms => Number.isSafeInteger(ms) && ms >= 0 && ms < sheet.length_ms;
  function validRows(list, width, max, check) {
    return Array.isArray(list) && list.length <= max && list.every((row, i) =>
      Array.isArray(row) && row.length === width && row.every(Number.isSafeInteger) &&
      inSong(row[0]) && (!i || row[0] >= list[i-1][0]) && check(row));
  }
  if (!validRows(sheet.drums, 4, 5500, ([, k, v, touch]) =>
        k >= 0 && k <= 3 && v > 0 && v <= 100 && touch >= 0 && touch <= 3 && (!touch || k === 1 || k === 2)) ||
      !sheet.drums.length || !validRows(sheet.bass, 4, 1000, ([ms, dur, n, v]) =>
        dur > 0 && ms+dur <= sheet.length_ms && n >= 24 && n <= 60 && v > 0 && v <= 100)) return null;
  const drums = rowsByBar(sheet.drums.map(([ms, k, v, touch]) => [ms, step, k, v, touch]), step);
  const bass = rowsByBar(sheet.bass, step);
  if ([...drums.values()].some(rows => rows.length > 24)) return null;
  const { beats_ms: beats, downbeat, strings, trim_db: trims } = sheet;
  if (!Array.isArray(beats) || beats.length < 2 || beats.length > 1800 ||
      !beats.every((ms, i) => inSong(ms) && (!i || (ms - beats[i-1] > 220 && ms - beats[i-1] < 790))) ||
      !Array.isArray(strings) || strings.length !== data.guitar_line?.events?.length ||
      !strings.every(ns => Array.isArray(ns) && ns.length <= 3 && ns.every((n, i) =>
        Number.isSafeInteger(n) && n >= 40 && n <= 77 && (!i || n > ns[i-1]))) ||
      !Number.isFinite(trims?.other) || SINGING.has(song) !== Number.isFinite(trims?.vocals) ||
      Object.values(trims).some(db => !Number.isFinite(db) || Math.abs(db) > 8)) return null;
  if (!Array.isArray(sheet.bass_touch) || sheet.bass_touch.length !== data.bass_line?.events?.length ||
      !sheet.bass_touch.every(row => Array.isArray(row) && row.length === 2 &&
        row.every(Number.isInteger) && row[0] >= 66 && row[0] <= 117 && row[1] >= 80 && row[1] <= 1400)) return null;
  if (!Array.isArray(sheet.guitar_touch) || sheet.guitar_touch.length !== strings.length ||
      !sheet.guitar_touch.every((row, i) => {
        if (!Array.isArray(row) || row.length !== 3) return false;
        const [pressure, release, bend] = row;
        return Number.isInteger(pressure) && pressure >= 60 && pressure <= 112 &&
          Number.isInteger(release) && (!release || (release >= 86 && release <= 1500)) &&
          Array.isArray(bend) && (!bend.length || (strings[i].length === 1 && strings[i][0] >= 54 &&
            bend.length >= 3 && bend.length <= 12 && bend.every((n, j) =>
              Number.isInteger(n) && Math.abs(n) <= 87 && (!j || Math.abs(n - bend[j-1]) <= 41))));
      })) return null;
  const touches = new Map(data.bass_line.events.map((row, i) => [row, sheet.bass_touch[i]]));
  const clicks = new Map();
  beats.forEach((ms, i) => {
    const bar = Math.floor(ms / (16*step));
    if (!clicks.has(bar)) clicks.set(bar, []);
    clicks.get(bar).push([ms / step - 16*bar, (i-downbeat)%4 === 0]);
  });
  // Phase is for articulation only. The fractional time of each score row
  // has already been measured against the recording, including its push/pull.
  const strokes = new Map();
  let i = 0;
  data.guitar_line.events.forEach((row, j) => {
    const ms = (16*row[0]+row[1])*step;
    while (i+2 < beats.length && ms >= beats[i+1]) i++;
    const quarter = i - downbeat + (ms-beats[i])/(beats[i+1]-beats[i]);
    const [pressure, releaseMs, bend] = sheet.guitar_touch[j];
    strokes.set(row, { notes: strings[j], pressure: pressure/100, releaseMs, bend, sixteenth: Math.max(0, Math.round(4*(quarter+16))) });
  });
  // Under the Moon has a vocal pickup two beats before the refrain.
  // Give it a short break and land on the actual kick (ahead of the grid).
  const entry = song === "under-the-moon" && sheet.drums.find(([ms, k]) =>
    k === 0 && Math.abs(ms - beats[452]) <= 50 && Math.abs(ms - 174900) <= 65);
  const pickup = entry && { breakAt: beats[444]/1000, from: beats[450]/1000 - .105, down: entry[0]/1000 };
  // Keep the drummer's actual two-foot timing. When consecutive hits
  // are almost equally loud, let the second rebound instead of doubling
  // the first. Use score time so seeking into a pair keeps its accent.
  const rebounds = new Map();
  let last = -Infinity, strength = 0;
  for (const [ms, drum, v] of sheet.drums) {
    if (drum !== 0) continue;
    const gap = ms-last;
    if (gap >= 80 && gap <= 208 && strength >= 55 && v >= .70*strength)
      rebounds.set(ms, 1 - .53 * Math.min(1, strength/v));
    last = ms; strength = v;
  }
  return { song, drums, bass, touches, clicks, strokes, trims, pickup, rebounds,
    beats: beats.length, phrases: livePhrases(sheet, pickup) };
}

async function request(path, signal) {
  const response = await fetch(new URL(path, PRESETS), { signal });
  if (!response.ok || response.status === 206) throw Error("Requested take unavailable");
  return response;
}

// Downmix to one low-memory channel per layer, one decode at a time.
// The largest pair is ~62 MiB. Only the current song can remain referenced.
async function decode(context, response, duration, signal) {
  const bytes = await response.arrayBuffer();
  if (bytes.byteLength > 7_000_000 || signal.aborted) throw Error("Bad track");
  const reader = new OfflineAudioContext(1, 128, RATE);
  const decoded = await reader.decodeAudioData(bytes);
  if (signal.aborted || decoded.duration > MAX_SECONDS ||
      Math.abs(decoded.duration - duration) > .12 || decoded.numberOfChannels > 2) throw Error("Unexpected take");
  const buffer = context.createBuffer(1, decoded.length, RATE);
  const data = decoded.getChannelData(0);
  if (decoded.numberOfChannels === 2) {
    const right = decoded.getChannelData(1);
    for (let i = 0; i < data.length; i++) data[i] = (data[i]+right[i])*.5;
  }
  buffer.copyToChannel(data, 0);
  return buffer;
}

// These four short hits already ship with the band. Retain only the
// beater/wire/cymbal transient, and let the new acoustic model ring out.
// A simultaneous snare under a hat is removed with two high-pass stages.
const ARTICULATIONS = [
  ["kick", "human-fly/tom-01", 155, .066, .33],
  ["snare", "sister/snare-04", 98, .205, 1.25],
  ["snare-soft", "under-the-moon/snare-05", 165, .116, .80],
  ["hat", "under-the-moon/hat-01", 4100, .083, 1.88]
];
async function addContact(context, bank, signal, [name, path, hz, decay, amount]) {
  const reader = new OfflineAudioContext(1, 128, 32000);
  const response = await request("sample-kits/tabasco/"+path+".wav", signal);
  const buf = await reader.decodeAudioData(await response.arrayBuffer());
  if (buf.duration > .35 || signal.aborted) throw Error("Invalid attack");
  const mic = buf.getChannelData(0);
  const start = Math.max(0, mic.findIndex(v => Math.abs(v) > .09) - 24);
  let a = 0, b = 0, peak = 0;
  const lp = 1 - Math.exp(-2*Math.PI*hz/32000);
  const count = mic.length-start;
  for (let i = 0; i < count; i++) {
    const x = mic[i+start];
    a += lp*(x-a); b += lp*(x-a-b);
    mic[i] = (x-a-b)*Math.min(1,i/24,(count-i-1)/560)*Math.exp(-i/(32000*decay));
    peak = Math.max(peak, Math.abs(mic[i]));
  }
  if (peak < .002) throw Error("Missing attack");
  // Loose snare wires and the paired plates respond a few ms after
  // the contact. Render both sides once, within the same hit and choke.
  function scatter(samples, side, amount) {
    const out = samples.slice(), skin = name === "snare";
    let state = side < 0 ? 297823 : 147917, prev = 0, filtered = 0;
    const offset = name === "snare" ? .012 + .004*side : .018 - .005*side;
    for (let i = Math.floor(offset*32000); i < Math.min(out.length, 9600); i++) {
      const t = i / 32000 - offset;
      state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
      const noise = state / 2147483648;
      filtered += .70 * (noise - prev - filtered);
      prev = noise;
      const touch = Math.min(1, Math.max(0, t/.007)) * Math.exp(-t*(skin ? 21 : 42)) * Math.min(1,(out.length-1-i)/256);
      const attack = skin ? 1 + 1.38*Math.exp(-(((t-.025)/.013)**2)) : 1;
      out[i] += amount * filtered * touch * attack * (.78 + .22*Math.cos(t*217));
      if (skin) {
        // A pair of early, short shell reflections, with a different
        // path to each ear. Read the dry attack, never a feedback loop.
        const j = i - (side < 0 ? 457 : 635);
        if (j >= 0) out[i] += .19 * samples[j] * Math.min(1, (9600-i)/750);
      }
    }
    return out;
  }
  function mix(key, weight, target) {
    const samples = bank.buffers.get(key).getChannelData(0).slice();
    let max = 0;
    for (let i = 0; i < samples.length; i++) {
      if (i < count) samples[i] += weight * target * mic[i]/peak;
      if (name === "hat") samples[i] *= Math.exp(-i/(32000*(key === "drums:hat" ? .057 : .118)));
      if (name === "kick") {
        // Let the tension settle into the low head and clear the next hit.
        const t = i/32000;
        samples[i] *= Math.exp(-3.82*t);
        samples[i] += .56 * Math.sin(2*Math.PI*(51*t + 2.27*(1-Math.exp(-t*51))))
          * Math.exp(-t*11) * Math.min(1, t/.015);
      }
      max = Math.max(max, Math.abs(samples[i]));
    }
    for (let i = 0; i < samples.length; i++) samples[i] *= target/max;
    const rattle = name === "snare" ? .413 : name === "hat" ? .071 : 0;
    const buffer = context.createBuffer(rattle ? 2 : 1, samples.length, 32000);
    if (rattle) {
      buffer.copyToChannel(scatter(samples, -1, rattle), 0);
      buffer.copyToChannel(scatter(samples, 1, rattle), 1);
    } else buffer.copyToChannel(samples, 0);
    return [key, buffer];
  }
  const target = ({ kick: .95, snare: .93, "snare-soft": .48, hat: .43 })[name];
  const hits = [mix("drums:"+name, amount, target)];
  // The same stick hits the top cymbal when the pedal lifts.
  if (name === "hat") hits.push(mix("drums:ride", 1.92, .49));
  return hits;
}

// Measure the lead once after decode. The quietest passages (including
// separation noise) get no extra gain. Smooth the envelopes in both
// directions so a consonant can have space before it lands.
const HOP = RATE / 50;
function leadBalance(track, trim) {
  const x = track.getChannelData(0);
  const count = Math.ceil(x.length / HOP);
  const gain = new Float32Array(count), space = new Float32Array(count), tail = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const start = i * HOP, end = Math.min(x.length, start + HOP);
    let sum = 0;
    for (let k = start; k < end; k += 3) sum += x[k]*x[k];
    const level = Math.sqrt(3 * sum / (end-start)) * trim;
    const present = Math.max(0, Math.min(1, (level - .015) / .104));
    space[i] = 1 - .59 * present;
    gain[i] = (1 + .87 * Math.min(1, level / .032)) * Math.min(1, (.10 / Math.max(level, .001)) ** .68);
  }
  // Only send the end of a line to the long reflection. Look ahead
  // through short breaths, leaving the next consonant clear.
  for (let i = 0; i < count; i++) {
    const after = Math.min(space[i+12] ?? 1, space[i+17] ?? 1, space[i+22] ?? 1);
    tail[i] = Math.min(1, Math.max(0, (after-space[i]) * 2.2));
  }
  for (const curve of [space, gain, tail]) {
    for (let i = count-2; i >= 0; i--) curve[i] += (curve[i+1] - curve[i]) * .66;
    for (let i = 1; i < count; i++) curve[i] += (curve[i-1] - curve[i]) * (curve[i] < curve[i-1] ? .48 : .86);
  }
  return { gain, space, depth: space.map(value => 1 - value), tail };
}

function phraseLevel({ from, down }, time) {
  if (time <= from - .55 || time >= down) return 1;
  return .11 + .89 * Math.max(0, (from-time)/.55, (time-down+.028)/.028);
}

// The break is part of the band's phrasing, independent of whether
// someone is singing. The separately controlled vocal space can reopen.
function guitarBreak(pickup, track) {
  return Float32Array.from({ length: Math.ceil(track.length / HOP) }, (_, i) => {
    const t = i * HOP / RATE;
    const answer = Math.min(1, Math.max(0, (t - pickup.breakAt + .21) / .35));
    const recover = Math.min(1, Math.max(0, (pickup.down-t) / .044));
    return phraseLevel(pickup, t) * (1 - .66 * answer * recover);
  });
}

function envelope(context, curve, at, offset) {
  const node = context.createGain();
  const index = Math.min(curve.length-1, Math.round(offset * RATE / HOP));
  node.gain.value = curve[index];
  if (index + 1 < curve.length) {
    node.gain.setValueCurveAtTime(curve.subarray(index), at, (curve.length-index-1) * HOP / RATE);
  }
  return node;
}

// The optional tracks must never prevent score playback. Cancel both
// downloads on a superseding START, a song change or a lifecycle stop.
let last;
export function forgetPerformance() {
  last = undefined;
}
export async function preparePerformance(context, bank, { song, data, live, withGuitar = true, signal }) {
  if (signal.aborted) throw Error("Cancelled");
  if (!SONGS.has(song) || data?.song_id !== "tabasco-" + song) return null;
  const reuse = last?.context === context && last?.data === data && last.song === song ? last : null;
  // A score-only instrumental can have no long tracks, just like a live
  // instrumental with the guitar recreated. Only the latter has the kit.
  if (reuse?.feel && (!live || (reuse.live && (!withGuitar || reuse.tracks.other) &&
      (!SINGING.has(song) || reuse.tracks.vocals)))) return reuse;
  last = undefined;
  const loading = new AbortController();
  const cancel = () => loading.abort();
  signal.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(cancel, 12000);
  const tracks = {}, contacts = new Map();
  const result = { context, data, song, live, tracks, contacts, feel: null,
    singer: reuse?.singer, voiceAnalysis: reuse?.voiceAnalysis };
  try {
    const sheet = reuse?.feel || readPerformance(
      await (await request("arcb-groove/" + song + ".json", loading.signal)).json(), data, song);
    if (!sheet || signal.aborted) return result;
    result.feel = sheet;
    if (live) {
      const hits = ARTICULATIONS.map(async entry => {
        try {
          const hits = await addContact(context, await bank, loading.signal, entry);
          for (const [key, buffer] of hits) contacts.set(key, buffer);
        } catch { /* keep the modeled kit */ }
      });
      const names = withGuitar ? ["other"] : [];
      if (SINGING.has(song)) names.push("vocals");
      const pending = names.map(part => reuse?.tracks[part] ? null :
        request("tabasco-stems/" + song + "/" + part + ".mp3", loading.signal).catch(() => null));
      for (const [i, name] of names.entries()) {
        if (reuse?.tracks[name]) { tracks[name] = reuse.tracks[name]; continue; }
        const response = await pending[i];
        if (response && !loading.signal.aborted) {
          try { tracks[name] = await decode(context, response, data.performance_duration_s, loading.signal); }
          catch { /* guide remains available if one part is missing */ }
        }
      }
      await Promise.all(hits);
      if (tracks.vocals) result.balance = leadBalance(tracks.vocals, ratio(sheet.trims.vocals));
      if (sheet.pickup && tracks.other) result.breakCurve = guitarBreak(sheet.pickup, tracks.other);
      if (!signal.aborted) {
        const crash = (await bank).buffers.get("drums:crash");
        result.air = makeAir(context, crash, sheet.pickup);
        // A quieter return off the pedal has a softer beater and less
        // resonance. Reuse the real contact, with no new note or clock.
        const kick = contacts.get("drums:kick");
        if (kick) {
          const input = kick.getChannelData(0);
          const heel = context.createBuffer(1, Math.min(input.length, 9600), 32000);
          const output = heel.getChannelData(0);
          let soft = 0;
          for (let i = 0; i < output.length; i++) {
            soft += .31 * (input[i]-soft);
            output[i] = soft * Math.exp(-i/3600) * Math.min(1, (output.length-i-1)/480);
          }
          result.heel = heel;
        }
      }
    }
    if (!signal.aborted) last = result;
  } catch { /* score-only playback when the optional sheet is unavailable */ }
  finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", cancel);
    if (signal.aborted) throw Error("Cancelled");
  }
  return result;
}

// Only the selected, already decoded lead can enter this worker. It has
// no recording, network, text or training interface. A single block in flight
// avoids a second full-size input copy alongside the resynthesized buffer.
export async function prepareSinger(performance, signal, progress) {
  if (signal.aborted) throw new Error("Voice cancelled");
  const lead = performance?.tracks.vocals;
  if (!lead || !SINGING.has(performance.song) || lead.sampleRate !== RATE) return false;
  if (performance.singer) return true;
  const output = performance.context.createBuffer(1, lead.length, RATE);
  const worker = new Worker(new URL("./voice-worker.mjs?v=1", import.meta.url), { type: "module" });
  let deadline, cursor = 0, cancel;
  try {
    performance.voiceAnalysis = await new Promise((resolve, reject) => {
      cancel = () => reject(new Error("Voice cancelled"));
      const fail = () => reject(new Error("Voice reconstruction unavailable"));
      signal.addEventListener("abort", cancel, { once: true });
      worker.onerror = worker.onmessageerror = fail;
      deadline = setTimeout(fail, 30000);
      worker.onmessage = ({ data }) => {
        if (signal.aborted) return cancel();
        try {
          if (data.error) return fail();
          if (data.samples) {
            if (data.offset !== cursor || !(data.samples instanceof Float32Array) ||
                !data.samples.length || data.samples.length > 131072 || cursor + data.samples.length > lead.length) return fail();
            output.copyToChannel(data.samples, 0, cursor);
            cursor += data.samples.length;
            progress?.(cursor/lead.length);
          }
          if (data.done) {
            if (cursor !== lead.length || !data.peaks) return fail();
            const { frames, peaks, continuations } = data;
            resolve({ frames, peaks, continuations });
            return;
          }
          if (!Number.isInteger(data.read) || data.read < 1 || data.read > 132096 ||
              data.read > lead.length-cursor) return fail();
          const samples = new Float32Array(data.read);
          lead.copyFromChannel(samples, 0, cursor);
          worker.postMessage(samples, [samples.buffer]);
        } catch { fail(); }
      };
      worker.postMessage({ length: lead.length });
    });
    if (signal.aborted) throw new Error("Voice cancelled");
    performance.singer = output;
    return true;
  } finally {
    clearTimeout(deadline);
    signal.removeEventListener("abort", cancel);
    worker.terminate();
  }
}

// The same start instant and source offset drive the entire band. Part
// switches affect the post-EQ fader, never the decoded playhead.
export function createStage(context, targets, connect, performance, wet = .35) {
  const channels = new Map();
  let active = false, origin = 0;
  // Keep the exact same playhead and downstream fader when switching the
  // singer. The outgoing source is retired after a 24 ms crossfade.
  const retiring = new Set();
  // A seek, STOP/START or A/B switch should not reallocate a whole song.
  const wordBuffers = new WeakMap();
  // The normal ride follows the entire recorded song. A replacement phrase
  // moves its consonants, so give just its softer syllables their own trim.
  // Work ahead of the audio thread, leaving the source samples intact.
  function setDiction(buffer, samples) {
    const blocks = Math.ceil(samples.length / HOP);
    const curve = new Float32Array(blocks);
    for (let i = 0; i < blocks; i++) {
      let energy = 0;
      const from = i * HOP, to = Math.min(samples.length, from + HOP);
      for (let j = from; j < to; j++) energy += samples[j] * samples[j];
      const rms = Math.sqrt(energy / (to - from));
      curve[i] = 1 + Math.min(.52, Math.max(0, (.105 - rms) * 7.5)) * Math.min(1, rms / .029);
    }
    for (let i = blocks - 2; i >= 0; i--) curve[i] += (curve[i + 1] - curve[i]) * .57;
    for (let i = 1; i < blocks; i++) curve[i] += (curve[i - 1] - curve[i]) * .58;
    const data = buffer.getChannelData(0);
    for (let i = 0; i < blocks; i++) {
      const next = curve[i + 1] ?? curve[i];
      const from = i * HOP, to = Math.min(samples.length, from + HOP);
      for (let j = from; j < to; j++) {
        data[j] = samples[j] * (curve[i] + (next - curve[i]) * (j - from) / HOP);
      }
    }
  }
  // Only the new phrase needs a buffer. Keep the recording silent for its
  // entire span, including the rests, then reopen it on the same clock.
  function singOver(source, blend, words, at, offset) {
    if (!words || words.song !== performance.song || !SINGING.has(words.song) ||
        words.rate !== RATE || !(words.samples instanceof Float32Array) ||
        !(words.samples.length > 0 && words.samples.length <= (words.whole ? 420 : 45) * RATE) ||
        !(words.start >= 0 && words.end > words.start) ||
        (words.whole
          ? words.start !== 0 || Math.abs(words.end - source.buffer.duration) > .25
          : words.end > source.buffer.duration || offset >= words.end) ||
        Math.abs((words.end - words.start) * RATE - words.samples.length) > 1) {
      source.connect(blend);
      return null;
    }
    const { start, end, samples } = words;
    const gate = context.createGain(), phrase = context.createBufferSource();
    if (!wordBuffers.has(words)) {
      const buffer = context.createBuffer(1, samples.length, RATE);
      setDiction(buffer, samples);
      wordBuffers.set(words, buffer);
    }
    phrase.buffer = wordBuffers.get(words);
    const diction = context.createBiquadFilter();
    diction.type = "peaking"; diction.frequency.value = 2320;
    diction.Q.value = .78; diction.gain.value = 2.15;
    const from = at + Math.max(0, start - offset), to = at + end - offset;
    gate.gain.setValueAtTime(offset < start ? 1 : 0, at);
    if (offset < start) {
      gate.gain.setValueAtTime(1, Math.max(at, from - .018));
      gate.gain.linearRampToValueAtTime(0, from);
    }
    gate.gain.setValueAtTime(0, to);
    if (!words.whole) gate.gain.linearRampToValueAtTime(1, to + .018);
    source.connect(gate); gate.connect(blend);
    phrase.connect(diction); diction.connect(blend);
    phrase.start(from, Math.max(0, offset - start));
    return { gate, phrase, diction };
  }
  function detach(layer) {
    if (layer.extra) {
      try { layer.extra.phrase.stop(); } catch {}
      layer.extra.phrase.disconnect(); layer.extra.gate.disconnect(); layer.extra.diction.disconnect();
      layer.extra = null;
    }
    layer.source.onended = null;
    layer.source.disconnect(); layer.blend.disconnect();
    retiring.delete(layer);
  }
  function selectSinger(rebuilt, words = null) {
    const voice = channels.get("voice");
    if (rebuilt) words = null;
    if (!voice || (voice.rebuilt === rebuilt && voice.words === words)) return;
    const buffer = rebuilt ? performance.singer : performance.tracks.vocals;
    const at = Math.max(context.currentTime + .012, voice.at);
    const offset = at - origin;
    if (!buffer || offset < 0 || offset >= buffer.duration) return;
    const source = context.createBufferSource(), blend = context.createGain();
    source.buffer = buffer;
    const extra = singOver(source, blend, words, at, offset);
    blend.connect(voice.cut);
    blend.gain.setValueAtTime(0, at);
    blend.gain.linearRampToValueAtTime(1, at + .024);
    source.start(at, offset);
    const old = { source: voice.source, blend: voice.blend, extra: voice.extra };
    const level = voice.fadeIn == null ? 1 : Math.min(1, Math.max(0, (at-voice.fadeIn)/.024));
    old.blend.gain.cancelScheduledValues(at);
    old.blend.gain.linearRampToValueAtTime(level, at);
    old.blend.gain.linearRampToValueAtTime(0, at+.024);
    retiring.add(old);
    old.source.onended = () => detach(old);
    old.source.stop(at+.025);
    Object.assign(voice, { source, blend, rebuilt, words, extra, fadeIn: at });
  }
  function stop() {
    for (const layer of retiring) {
      try { layer.source.stop(); } catch {}
      detach(layer);
    }
    for (const layer of channels.values()) {
      try { layer.source.stop(); } catch {}
      detach(layer);
      for (const node of layer.nodes) node.disconnect();
    }
    channels.clear();
    active = false;
  }
  function setWet(value) {
    wet = value;
    for (const channel of channels.values()) {
      for (const reflection of channel.reflections) {
        reflection.gain.setTargetAtTime(wet * channel.width, context.currentTime, .022);
      }
    }
  }
  function setPart(part, enabled) {
    const channel = channels.get(part);
    if (part === "voice") {
      const comp = channels.get("guitar");
      comp?.restore?.gain.setTargetAtTime(enabled ? 0 : 1, Math.max(context.currentTime, comp.at), .025);
    }
    if (!channel) return;
    const at = Math.max(context.currentTime, channel.at);
    channel.enabled = enabled;
    const gain = channel.fader.gain;
    gain.cancelScheduledValues(at);
    gain.setTargetAtTime(enabled ? channel.level : 0, at, .004);
  }
  function start(at, offset, { live, guitar, voice, originalGuitar, resynth = false, english = null }) {
    stop();
    active = !!(live && performance?.feel);
    origin = at - offset;
    if (!active) return;
    const { tracks, feel, song } = performance;
    function startChannel(name, part, enabled) {
      const rebuilt = name === "vocals" && resynth && !!performance.singer;
      const track = rebuilt ? performance.singer : tracks[name];
      if (!track || offset < 0 || offset >= track.duration) return;
      const isVoice = name === "vocals";
      const source = context.createBufferSource();
      source.buffer = track;
      const cut = context.createBiquadFilter(), clarity = context.createBiquadFilter();
      cut.type = "highpass"; cut.frequency.value = isVoice ? 104 : 131; cut.Q.value = .7;
      const box = context.createBiquadFilter();
      box.type = "peaking"; box.frequency.value = isVoice ? 316 : 487;
      box.Q.value = .84; box.gain.value = isVoice ? -1.4 : -.45;
      clarity.type = "peaking"; clarity.frequency.value = isVoice ? 2700 : 2100;
      clarity.Q.value = .72; clarity.gain.value = isVoice ? 1.2 : -1.45;
      const air = context.createBiquadFilter();
      air.type = "highshelf"; air.frequency.value = 3400; air.gain.value = isVoice ? 2.6 : 1.75;
      const curve = isVoice ? performance.balance?.gain : performance.balance?.space;
      const ride = curve ? envelope(context, curve, at, offset) : context.createGain();
      const fader = context.createGain(), level = ratio(feel.trims[name]) * (isVoice ? 1.94 : .313);
      const blend = context.createGain();
      const words = isVoice && !rebuilt ? english : null;
      const extra = singOver(source, blend, words, at, offset);
      blend.connect(cut);
      const phrase = !isVoice && performance.breakCurve ? envelope(context, performance.breakCurve, at, offset) : fader;
      if (phrase !== fader) phrase.connect(fader);
      cut.connect(box); box.connect(clarity); clarity.connect(air); air.connect(ride); ride.connect(phrase);
      connect(fader, targets[part]);
      fader.gain.setValueAtTime(0, at);
      const nodes = [cut, box, clarity, air, ride, fader];
      if (phrase !== fader) nodes.push(phrase);
      // Bring back the space under the lead as soon as the singer is muted.
      let restore;
      if (!isVoice && performance.balance) {
        restore = context.createGain();
        restore.gain.value = voice ? 0 : 1;
        const missing = envelope(context, performance.balance.depth, at, offset);
        air.connect(missing); missing.connect(restore); restore.connect(phrase);
        nodes.push(missing, restore);
      }
      // One band-limited repeat on the end of a phrase, before both the
      // part mute and its reflections. A new seek starts with no old tail.
      const reflections = [], width = isVoice ? .43 : .36;
      if (isVoice && performance.balance?.tail) {
        const send = envelope(context, performance.balance.tail, at, offset);
        const lo = context.createBiquadFilter(), hi = context.createBiquadFilter();
        lo.type = "highpass"; lo.frequency.value = 315;
        hi.type = "lowpass"; hi.frequency.value = 4320;
        const flight = context.createDelay(.6), returnGain = context.createGain();
        flight.delayTime.value = Math.min(.53, 60 / performance.data.drum_line.bpm_fit);
        returnGain.gain.value = wet * width;
        ride.connect(send); send.connect(lo); lo.connect(hi); hi.connect(flight);
        flight.connect(returnGain); returnGain.connect(fader);
        nodes.push(send, lo, hi, flight, returnGain);
        reflections.push(returnGain);
      }
      // Two short, filtered, unequal reflections. Keep the lead in the centre.
      // Both sides feed the original part fader, never a separate output.
      const filter = context.createBiquadFilter();
      filter.type = "highpass"; filter.frequency.value = 330;
      fader.connect(filter); nodes.push(filter);
      for (const side of [-1, 1]) {
        const delay = context.createDelay(.05), pan = context.createStereoPanner();
        const level = context.createGain();
        delay.delayTime.value = isVoice ? .029 + .009 * side : .021 - .007 * side;
        level.gain.value = wet * width;
        pan.pan.value = .82 * side;
        filter.connect(delay); delay.connect(pan); pan.connect(level); connect(level, targets[part]);
        nodes.push(delay, pan, level); reflections.push(level);
      }
      channels.set(part, { at, fader, level, source, blend, cut, rebuilt, words, extra, nodes, restore, reflections, width });
      setPart(part, enabled);
      source.start(at, offset);
    }
    if (originalGuitar) startChannel("other", "guitar", guitar);
    if (SINGING.has(song)) startChannel("vocals", "voice", voice);
  }
  return {
    start, stop, setPart, setWet, selectSinger,
    get voice() { return channels.has("voice"); },
    get guitar() { return channels.has("guitar"); },
    get live() { return active; },
    hit(key, technique) {
      if (!active) return;
      if (key === "drums:kick" && technique === "heel" && performance.heel) return performance.heel;
      return performance.contacts.get(key) || performance.air?.get(key);
    },
    kickWeight(time) {
      return active ? performance.feel.rebounds?.get(Math.round((time-origin)*1000)) ?? 1 : 1;
    },
    expression(time, part) {
      const pickup = performance?.feel?.pickup;
      if (!pickup || !active) return 1;
      const pos = time - origin;
      if (part === "lift") return 1;
      // Let the rhythm section recede during the short drum fill before
      // the singer's pickup. Keep the guitar answering the previous line.
      if ((part === "drums" || part === "bass") && pos > pickup.breakAt - .12 && pos < pickup.from)
        return .074 + .926 * Math.max(0, (pickup.breakAt - pos)/.12);
      return phraseLevel(pickup, pos);
    },
    status() {
      const tracks = performance?.tracks || {};
      return { beats: performance?.feel?.beats || 0, readyGuitar: !!tracks.other,
        english: !!channels.get("voice")?.extra,
        singerReady: !!performance?.singer, resynth: !!channels.get("voice")?.rebuilt,
        voiceFrames: performance?.voiceAnalysis?.frames || 0, singerBytes: (performance?.singer?.length || 0) * 4,
        readyVoice: !!tracks.vocals, takeGuitar: channels.has("guitar"), takeVoice: channels.has("voice"),
        liveKit: active ? performance.contacts.size : 0,
        takeBytes: Object.values(tracks).reduce((sum, buf) => sum + buf.length * 4, 0) };
    }
  };
}
