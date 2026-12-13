// All recording-derived units, timing, example text and the pronunciation
// dictionary arrive together in a user-picked file. No fetch or persistence.
// The same renderer works in a module worker and in offline audio tests.
const RATE = 22050;
const index = t => Math.round(t * RATE);
const gain = db => 10 ** (db / 20);
const clamp = (x, a, b) => Math.max(a, Math.min(x, b));
const owns = (obj, key) => obj != null && Object.prototype.hasOwnProperty.call(obj, key);
const bounded = (x, a, b) => Number.isFinite(x) && x >= a && x <= b;
const list = (a, min, max) => Array.isArray(a) && a.length >= min && a.length <= max;
const keyOf = s => typeof s === "string" && /^[a-z][a-z0-9_]{0,31}$/i.test(s);
const validWord = s => typeof s === "string" && /^[a-z]+(?:'[a-z]+)?$/.test(s) && s.length <= 48;
const validText = s => typeof s === "string" && s.length <= 160 && /^[a-zA-Z.,!?'’‘ -]+$/.test(s);
export const MAX_VOICE_BYTES = 16 * 1024 * 1024;
const INVALID = "歌い替え用のファイルを確認してください。";

function check(ok) {
  if (!ok) throw new Error(INVALID);
}
function sample(a, t) {
  const i = Math.floor(t), f = t - i;
  if (i < 0) return a[0];
  if (i + 1 >= a.length) return a[a.length - 1];
  return a[i] * (1 - f) + a[i + 1] * f;
}
function nearest(a, pos) {
  let l = 0, r = a.length - 1;
  while (l < r) {
    const n = (l + r) >> 1;
    if (a[n] < pos) l = n + 1;
    else r = n;
  }
  return l > 0 && (pos - a[l - 1]) < (a[l] - pos) ? l - 1 : l;
}

// Reject non-audio fields in place of PCM, implausible periods and unbounded
// scores before creating any output. Unit positions are fractional samples.
function decode(u) {
  check(typeof u?.pcm === "string" && u.pcm.length <= 260000 &&
    bounded(u.r, .0001, 1) && Number.isInteger(u.pad) && bounded(u.pad, 0, 2048));
  const raw = atob(u.pcm);
  check(raw.length % 2 === 0 && raw.length >= 4 * u.pad + 80);
  const x = new Float32Array(raw.length / 2);
  for (let i = 0; i < x.length; i++) {
    x[i] = ((raw.charCodeAt(i * 2) | raw.charCodeAt(i * 2 + 1) << 8) << 16 >> 16) / 32768;
  }
  if (!u.m) {
    check(!u.pad);
    return { x, r: u.r };
  }
  const { r, m, e, f, pad } = u;
  check(bounded(f, 70, 700) && list(m, 3, 4000) && m.every((p, j) =>
    bounded(p, 0, x.length) && (j === 0 || bounded(p - m[j - 1], 28, 340))) &&
    list(e, Math.floor(x.length / 220), Math.ceil(x.length / 220) + 2) &&
    e.every(v => bounded(v, 0, 1)));
  return { x, r, m, e, f, pad, belt: u.belt };
}

function validateRegion(region) {
  const { song, start, end, lines, examples } = region;
  check(typeof song === "string" && /^[a-z0-9-]{1,48}$/.test(song) &&
    bounded(start, 0, 3600) && bounded(end - start, .5, 45) &&
    list(lines, 2, 2) && list(examples, 1, 6) &&
    examples.every(row => list(row, 2, 2) && row.every(validText)));
  let cursor = start;
  for (const line of lines) {
    check(list(line, 1, 16));
    for (const note of line) {
      const duration = note.end - note.start;
      const frames = Math.floor(duration * 100);
      check(bounded(note.drive ?? 0, 0, 1) && bounded(note.start, cursor, end) && bounded(note.end, note.start + .12, end) &&
        bounded(duration, .12, 12) && list(note.pitch, frames, frames + 4) &&
        note.pitch.every(v => bounded(v, 75, 680)) &&
        list(note.level, frames, frames + 4) && note.level.every(v => bounded(v, -70, -6)));
      cursor = note.end;
    }
  }
  return { song, start, end, examples, counts: lines.map(line => line.length) };
}

export function readSinger(text) {
  check(typeof text === "string" && text.length <= MAX_VOICE_BYTES);
  const bank = JSON.parse(text);
  check(bank?.format === "band-room-english/1" && bank.rate === RATE &&
    list(bank.regions, 1, 64) && typeof bank.dictionary === "object" && bank.dictionary &&
    bank.units && bank.words && bank.vowels && bank.consonants);
  const units = Object.entries(bank.units);
  check(list(units, 1, 450));
  for (const [name, u] of units) {
    check(keyOf(name));
    bank.units[name] = decode(u);
  }
  const known = key => keyOf(key) && owns(bank.units, key);
  for (const { belt } of Object.values(bank.units)) {
    if (belt != null) check(known(belt) && bank.units[belt].m);
  }
  for (const [name, paths] of Object.entries(bank.vowels)) {
    check(keyOf(name) && list(paths, 1, 2) && paths.every(path =>
      list(path, 1, 16) && path.every(t => known(t) && bank.units[t].m)));
  }
  for (const [name, parts] of Object.entries(bank.consonants)) {
    check(keyOf(name) && list(parts, 3, 3) && known(parts[0]) &&
      bounded(parts[1], 10, 320) && bounded(parts[2], -20, 8));
  }
  for (const [name, spec] of Object.entries(bank.words)) {
    check(validWord(name) && bounded(spec.duration, .1, 12) && list(spec.parts, 1, 12));
    for (const part of spec.parts) {
      check(list(part, 6, 6));
      const [unit, a, b, db, left, right] = part;
      check(known(unit) && bounded(a, 0, spec.duration) && bounded(b, a + .003, spec.duration + .001) &&
        bounded(db, -24, 9) && bounded(left, .001, 2) && bounded(right, .001, 2));
    }
  }
  bank.info = bank.regions.map(validateRegion);
  // A complete song is explicitly identified by its duration. Never guess
  // from a few selected phrases or overwrite a missing part of a recording.
  for (const [song, duration] of Object.entries(bank.full || {})) {
    const regions = bank.info.filter(row => row.song === song).sort((a, b) => a.start - b.start);
    check(bounded(duration, 1, 420) && regions.length > 1);
    let last = 0;
    for (const row of regions) {
      check(row.start >= last && row.end <= duration);
      row.whole = true;
      last = row.end;
    }
  }
  for (const r of bank.regions) {
    if (r.air == null) continue;
    check(list(r.air, 0, 6));
    for (const [name, at, db] of r.air) {
      check(known(name) && !bank.units[name].m &&
        bounded(at, r.start, r.end - bank.units[name].x.length / RATE + .0001) &&
        bounded(db, -65, -26));
    }
  }
  return bank;
}

// Keep a legal onset together (e.g. the second syllable of a two-syllable
// word can start with /str/). Carry the other consonants on the prior vowel.
const CLUSTER = /^(?:[BGKPF]L|[BDFGKPT]R|[SK]W|S[KLMNPT]|[BFGHKLMPSTV]Y|S(?:[PK]L|[KPT]R|KW)|THR|SHR)$/;
function syllables(bank, word) {
  if (owns(bank.words, word)) return [bank.words[word]];
  if (!owns(bank.dictionary, word)) throw new Error("「" + word + "」の発音が見つかりません。別のつづりを試してください。");
  const pronunciation = bank.dictionary[word];
  check(typeof pronunciation === "string" && pronunciation.length <= 190);
  const result = [];
  let consonants = [];
  const tokens = pronunciation.split(" ");
  const names = tokens.map(t => t.replace(/[012]$/, ""));
  for (const [phoneIndex, name] of names.entries()) {
    if (owns(bank.consonants, name)) {
      consonants.push(bank.consonants[name]);
      continue;
    }
    check(owns(bank.vowels, name));
    if (result.length && consonants.length > 1) {
      let keep = 1;
      for (let n = 2; n <= Math.min(3, consonants.length); n++) {
        if (CLUSTER.test(names.slice(phoneIndex - n, phoneIndex).join(""))) keep = n;
      }
      result.at(-1).release = consonants.splice(0, consonants.length - keep);
    }
    result.push({ attack: consonants, release: [], vowel: bank.vowels[name], weak: tokens[phoneIndex].endsWith("0") });
    consonants = [];
  }
  check(result.length && result.length <= 16);
  result.at(-1).release = consonants;
  check(result.every(s => s.attack.length + s.release.length <= 9));
  return result;
}

function parseLine(bank, text, count) {
  if (!validText(text)) throw new Error("半角の英字で2行とも入力してください。");
  const words = text.toLowerCase().replace(/[’‘]/g, "'").split(/[^a-z']+/).filter(Boolean);
  if (!words.length || !words.every(validWord)) throw new Error("単語をスペースで区切ってください。");
  const parts = words.flatMap(word => syllables(bank, word));
  if (parts.length > 2 * count) throw new Error("1行を" + (2 * count) + "音節以内にしてください。");
  return parts;
}

function plan(bank, id, lyrics) {
  check(Number.isInteger(id) && id >= 0 && id < bank.regions.length && list(lyrics, 2, 2));
  return bank.regions[id].lines.map((line, j) => parseLine(bank, lyrics[j], line.length));
}

export function countSyllables(bank, id, lyrics) {
  return plan(bank, id, lyrics).map(s => s.length);
}

// Keep every scoop and pitch bend on its measured clock. Fewer syllables
// carry across notes; extra ones share the length of a single sung note.
function splitPhrase(line, count) {
  if (line.length === count) return line;
  const total = line.length;
  const segments = [];
  for (let j = 0; j < count; j++) {
    const from = j * total / count, to = (j + 1) * total / count;
    const first = Math.floor(from), last = Math.ceil(to) - 1;
    const a = line[first], b = line[last];
    const start = a.start + (from - first) * (a.end - a.start);
    const end = b.start + (to - last) * (b.end - b.start);
    const pitch = [], level = [];
    let k = first;
    for (let t = start; t < end + .015; t += .01) {
      while (k < last && t >= line[k + 1].start) k++;
      const note = line[k], i = (t - note.start) * 100;
      pitch.push(sample(note.pitch, i));
      // Do not fill a breathing space just because a word spans two notes.
      const gap = k < last ? Math.min(t - note.end, line[k + 1].start - t) : 0;
      level.push(sample(note.level, i) - clamp((gap - .035) * 420, 0, 50));
    }
    segments.push({ start, end, pitch, level });
  }
  return segments;
}

function pronounce(spec, note, units) {
  const duration = note.end - note.start;
  if (spec.parts) {
    const ratio = Math.abs(duration - spec.duration) < 1e-6 ? 1 : duration / spec.duration;
    return spec.parts.map(([key, a, b, db, left, right]) =>
      [key, a * ratio, b * ratio, db, left * ratio, right * ratio]);
  }
  const { attack, vowel, release, weak } = spec;
  const parts = [];
  const sum = list => list.reduce((s, p) => s + p[1] / 1000, 0);
  const scale = Math.min(1, .63 * duration / Math.max(.001, sum(attack) + sum(release)));
  const rise = sum(attack) * scale, fall = duration - sum(release) * scale;
  const blend = key => Math.min(duration * .09, (units[key].m ? .04 : .012) * scale);
  function consonants(list, t, tail) {
    for (const [key, ms, db] of list) {
      const stop = t + ms * scale / 1000;
      const fade = blend(key);
      parts.push([key, Math.max(0, t - fade / 2), Math.min(duration, stop + fade / 2),
        db - (tail ? .7 : 0), fade, fade]);
      t = stop;
    }
  }
  consonants(attack, 0, false);
  const mid = sample(note.pitch, (rise + fall) * 50);
  const closest = choices => choices.reduce((best, id) =>
    Math.abs(Math.log(units[id].f / mid)) < Math.abs(Math.log(units[best].f / mid)) ? id : best);
  const left = attack.length ? blend(attack.at(-1)[0]) : Math.min(.024, duration / 8);
  const right = release.length ? blend(release[0][0]) : Math.min(.066, duration / 6);
  const start = attack.length ? rise - left / 2 : 0;
  const end = release.length ? fall + right / 2 : duration;
  const db = weak ? -1.2 : .3;
  if (vowel[1]) {
    const change = end - Math.min(.24, (end - start) * .31);
    const overlap = Math.min((end - start) * .13, .085);
    parts.push([closest(vowel[0]), start, change + overlap, db, left, 2 * overlap]);
    parts.push([closest(vowel[1]), change - overlap, end, db - .55, 2 * overlap, right]);
  } else {
    parts.push([closest(vowel[0]), start, end, db, left, right]);
  }
  consonants(release, fall, true);
  return parts;
}

// Pitch-synchronous overlap-add. Anchor every unit of the same syllable to
// the same glottal clock; only unpitched bursts use their ordinary sample grid.
function fragment(u, pitch, onset, n) {
  const samples = u.x, y = new Float32Array(n);
  if (!u.m) {
    for (let i = 0; i < n; i++) y[i] = sample(samples, i * samples.length / n) / u.r;
    return y;
  }
  const m = u.m, length = samples.length - 2 * u.pad;
  let pos = 0;
  while (pos < onset - RATE / 90) pos += RATE / sample(pitch, pos * 100 / RATE);
  while (pos < onset + n + RATE / 90) {
    const p = pos - onset, target = RATE / sample(pitch, pos * 100 / RATE);
    const src = u.pad + clamp(p / n, 0, 1) * length;
    const j = clamp(nearest(m, src), 1, m.length - 2);
    const center = m[j];
    const ratio = clamp(((m[j + 1] - m[j - 1]) / 2 / target) ** .28, .93, 1.08);
    const factor = 1 / (u.r * clamp(sample(u.e, center / 220) / u.r, .44, 2.2) ** .72);
    for (let i = Math.max(0, Math.ceil(p - target)), b = Math.min(n, p + target); i < b; i++) {
      const d = i - p;
      const win = .5 + .5 * Math.cos(Math.PI * d / target);
      y[i] += factor * win * sample(samples, center + d * ratio);
    }
    pos += target;
  }
  return y;
}

function renderNote(out, offset, note, parts, units) {
  const n = Math.min(out.length - offset, index(note.end - note.start));
  const data = new Float32Array(n), weight = new Float32Array(n);
  for (const [name, a, b, db, left, right] of parts) {
    const start = Math.max(0, index(a)), end = Math.min(n, index(b)), length = end - start;
    if (length < 2) continue;
    const unit = units[name];
    const z = fragment(unit, note.pitch, start, length);
    // A high-intensity take retains the singer's rougher glottal pulses.
    // Keep the original consonant and pitch clock on both sides of the blend.
    if (note.drive && unit.belt) {
      const strong = fragment(units[unit.belt], note.pitch, start, length);
      const angle = 1.09 * note.drive, a = Math.cos(angle), b = Math.sin(angle);
      for (let i = 0; i < length; i++) z[i] = a * z[i] + b * strong[i];
    }
    const trim = gain(db);
    for (let j = 0; j < length; j++) {
      const w = Math.sin(Math.PI * .5 * Math.min(1, j / (left * RATE), (length - 1 - j) / (right * RATE)));
      data[j + start] += z[j] * w * trim;
      weight[j + start] += w * w;
    }
  }
  for (let i = 0; i < n; i++) {
    out[offset + i] += gain(sample(note.level, i * 100 / RATE)) *
      data[i] / Math.max(1, Math.sqrt(weight[i]));
  }
}

export function singEnglish(bank, id, lyrics) {
  const planned = plan(bank, id, lyrics);
  const { song, start, end, lines } = bank.regions[id];
  const samples = new Float32Array(index(end - start));
  for (let l = 0; l < lines.length; l++) {
    const notes = splitPhrase(lines[l], planned[l].length);
    notes.forEach((note, i) => {
      const parts = pronounce(planned[l][i], note, bank.units);
      renderNote(samples, index(note.start - start), note, parts, bank.units);
    });
  }
  for (const [name, at, db] of bank.regions[id].air || []) {
    const { x, r } = bank.units[name];
    const offset = index(at - start), trim = gain(db) / r;
    for (let j = 0; j < x.length && offset + j < samples.length; j++) {
      samples[offset + j] += x[j] * trim * Math.min(1, j / 200, (x.length - j - 1) / 200);
    }
  }
  let peak = 0;
  for (const x of samples) peak = Math.max(peak, Math.abs(x));
  check(bounded(peak, .0001, 4));
  if (peak > .78) {
    for (let i = 0; i < samples.length; i++) samples[i] *= .78 / peak;
  }
  const cues = lines.map((line, i) => ({ t: line[0].start, x: lyrics[i], english: true }));
  return { samples, rate: RATE, start, end, song, cues };
}

// Render in source seconds, preserving the silence on both sides of every
// line. Only one short phrase and the destination have to coexist in memory.
export function singSong(bank, song, drafts) {
  check(owns(bank.full, song) && Array.isArray(drafts) && drafts.length <= bank.regions.length);
  const end = bank.full[song], cues = [];
  const samples = new Float32Array(index(end));
  for (const [id, region] of bank.regions.entries()) {
    if (region.song !== song) continue;
    try {
      const line = singEnglish(bank, id, drafts[id] ?? region.examples[0]);
      const offset = index(line.start);
      samples.set(line.samples.subarray(0, samples.length - offset), offset);
      cues.push(...line.cues, { t: line.end, x: "" });
    } catch (error) {
      const sec = Math.floor(region.start);
      throw new Error(Math.floor(sec / 60) + ":" + String(sec % 60).padStart(2, "0") + "　" + error.message);
    }
  }
  cues.sort((a, b) => a.t - b.t);
  return { samples, rate: RATE, start: 0, end, song, cues, whole: true };
}

// Adjust only the finished working copy in the worker, after assembling all
// phrases. Do not change the input recordings or process samples a second
// time on a seek. Use the same 20 ms blocks as the vocal level envelope.
export function balanceDiction(samples) {
  const HOP = RATE / 50;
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
  for (let i = 0; i < blocks; i++) {
    const next = curve[i + 1] ?? curve[i];
    const from = i * HOP, to = Math.min(samples.length, from + HOP);
    for (let j = from; j < to; j++) {
      samples[j] *= (curve[i] + (next - curve[i]) * (j - from) / HOP);
    }
  }
}
