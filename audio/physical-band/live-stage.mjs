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
  return { song, drums, bass, touches, clicks, strokes, trims, pickup, beats: beats.length };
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
  ["kick", "human-fly/tom-01", 135, .085, .39],
  ["snare", "sister/snare-04", 98, .205, 1.25],
  ["snare-soft", "under-the-moon/snare-05", 165, .116, .80],
  ["hat", "under-the-moon/hat-01", 5200, .155, 1.66]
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
  function mix(key, weight, target) {
    const samples = bank.buffers.get(key).getChannelData(0).slice();
    let max = 0;
    for (let i = 0; i < samples.length; i++) {
      if (i < count) samples[i] += weight * target * mic[i]/peak;
      max = Math.max(max, Math.abs(samples[i]));
    }
    for (let i = 0; i < samples.length; i++) samples[i] *= target/max;
    const buffer = context.createBuffer(1, samples.length, 32000);
    buffer.copyToChannel(samples, 0);
    return [key, buffer];
  }
  const target = ({ kick: .78, snare: .86, "snare-soft": .52, hat: .36 })[name];
  const hits = [mix("drums:"+name, amount, target)];
  // The same stick hits the top cymbal when the pedal lifts.
  if (name === "hat") hits.push(mix("drums:ride", 1.67, .38));
  return hits;
}

// Measure the lead once after decode. The quietest passages (including
// separation noise) get no extra gain. Smooth the envelopes in both
// directions so a consonant can have space before it lands.
const HOP = RATE / 50;
function leadBalance(track, trim, pickup) {
  const x = track.getChannelData(0);
  const count = Math.ceil(x.length / HOP);
  const gain = new Float32Array(count), space = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const start = i * HOP, end = Math.min(x.length, start + HOP);
    let sum = 0;
    for (let k = start; k < end; k += 3) sum += x[k]*x[k];
    const level = Math.sqrt(3 * sum / (end-start)) * trim;
    const present = Math.max(0, Math.min(1, (level - .015) / .104));
    space[i] = 1 - .49 * present;
    gain[i] = (1 + .87 * Math.min(1, level / .032)) * Math.min(1, (.10 / Math.max(level, .001)) ** .68);
  }
  for (const curve of [space, gain]) {
    for (let i = count-2; i >= 0; i--) curve[i] += (curve[i+1] - curve[i]) * .66;
    for (let i = 1; i < count; i++) curve[i] += (curve[i-1] - curve[i]) * (curve[i] < curve[i-1] ? .48 : .86);
  }
  if (pickup) {
    for (let i = 0; i < count; i++) space[i] *= phraseLevel(pickup, i * HOP / RATE);
  }
  return { gain, space, depth: space.map(value => 1 - value) };
}

function phraseLevel({ from, down }, time) {
  if (time <= from - .23 || time >= down) return 1;
  return .14 + .86 * Math.max(0, (from-time)/.23, (time-down+.025)/.025);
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
export async function preparePerformance(context, bank, { song, data, live, signal }) {
  if (signal.aborted) throw Error("Cancelled");
  if (!SONGS.has(song) || data?.song_id !== "tabasco-" + song) return null;
  if (last?.context === context && last?.data === data && last?.song === song &&
      last.feel && (!live || (last.tracks.other && (!SINGING.has(song) || last.tracks.vocals)))) return last;
  const reuse = last?.context === context && last?.data === data && last.song === song ? last : null;
  last = undefined;
  const loading = new AbortController();
  const cancel = () => loading.abort();
  signal.addEventListener("abort", cancel, { once: true });
  const timeout = setTimeout(cancel, 12000);
  const tracks = {}, contacts = new Map();
  const result = { context, data, song, tracks, contacts, feel: null };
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
      const names = SINGING.has(song) ? ["other", "vocals"] : ["other"];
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
      if (tracks.vocals) result.balance = leadBalance(tracks.vocals, ratio(sheet.trims.vocals), sheet.pickup);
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

// The same start instant and source offset drive the entire band. Part
// switches affect the post-EQ fader, never the decoded playhead.
export function createStage(context, targets, connect, performance, wet = .35) {
  const channels = new Map();
  let active = false, origin = 0;
  function stop() {
    for (const { source, nodes } of channels.values()) {
      try { source.stop(); } catch {}
      for (const node of nodes) node.disconnect();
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
  function start(at, offset, { live, guitar, voice, originalGuitar }) {
    stop();
    active = !!(live && performance?.feel);
    origin = at - offset;
    if (!active) return;
    const { tracks, feel, song } = performance;
    function startChannel(name, part, enabled) {
      const track = tracks[name];
      if (!track || offset < 0 || offset >= track.duration) return;
      const isVoice = name === "vocals";
      const source = context.createBufferSource();
      source.buffer = track;
      const cut = context.createBiquadFilter(), clarity = context.createBiquadFilter();
      cut.type = "highpass"; cut.frequency.value = isVoice ? 88 : 105; cut.Q.value = .7;
      clarity.type = "peaking"; clarity.frequency.value = isVoice ? 2700 : 2100;
      clarity.Q.value = .72; clarity.gain.value = isVoice ? 2.2 : 1.4;
      const air = context.createBiquadFilter();
      air.type = "highshelf"; air.frequency.value = 3400; air.gain.value = isVoice ? 3.5 : 4.5;
      const curve = isVoice ? performance.balance?.gain : performance.balance?.space;
      const ride = curve ? envelope(context, curve, at, offset) : context.createGain();
      const fader = context.createGain(), level = ratio(feel.trims[name]) * (isVoice ? 2.13 : .52);
      source.connect(cut); cut.connect(clarity); clarity.connect(air); air.connect(ride); ride.connect(fader);
      connect(fader, targets[part]);
      fader.gain.setValueAtTime(0, at);
      const nodes = [source, cut, clarity, air, ride, fader];
      // Bring back the space under the lead as soon as the singer is muted.
      let restore;
      if (!isVoice && performance.balance) {
        restore = context.createGain();
        restore.gain.value = voice ? 0 : 1;
        const missing = envelope(context, performance.balance.depth, at, offset);
        air.connect(missing); missing.connect(restore); restore.connect(fader);
        nodes.push(missing, restore);
      }
      // Two short, filtered, unequal reflections. Keep the lead in the centre.
      // Both sides feed the original part fader, never a separate output.
      const reflections = [], width = isVoice ? .34 : .29;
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
      channels.set(part, { at, fader, level, source, nodes, restore, reflections, width });
      setPart(part, enabled);
      source.start(at, offset);
    }
    if (originalGuitar) startChannel("other", "guitar", guitar);
    if (SINGING.has(song)) startChannel("vocals", "voice", voice);
  }
  return {
    start, stop, setPart, setWet,
    get voice() { return channels.has("voice"); },
    get guitar() { return channels.has("guitar"); },
    hit(key) { return active && performance?.contacts.get(key); },
    expression(time, part) {
      const pickup = performance?.feel?.pickup;
      if (!pickup || !channels.get("voice")?.enabled) return 1;
      const pos = time - origin;
      // Let the rhythm section recede during the short drum fill before
      // the singer's pickup. Keep the guitar answering the previous line.
      if ((part === "drums" || part === "bass") && pos > pickup.breakAt - .12 && pos < pickup.from)
        return .21 + .79 * Math.max(0, (pickup.breakAt - pos)/.12);
      return phraseLevel(pickup, pos);
    },
    status() {
      const tracks = performance?.tracks || {};
      return { beats: performance?.feel?.beats || 0, readyGuitar: !!tracks.other,
        readyVoice: !!tracks.vocals, takeGuitar: channels.has("guitar"), takeVoice: channels.has("voice"),
        liveKit: active ? performance.contacts.size : 0,
        takeBytes: Object.values(tracks).reduce((sum, buf) => sum + buf.length * 4, 0) };
    }
  };
}
