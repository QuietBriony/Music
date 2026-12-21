import { renderInstrumentBank, nearestKey, BASS_KEYS, GUITAR_KEYS } from "./bank.mjs?v=7";

import { colourOf, excite, finishPart } from "./session-tone.mjs?v=1";

// New performances use the same player bank as Band Room. Only the mean
// position inside a beat and its spread are learned from a selected score.
const rate = 32000;
export const styles = {
  rock: {
    bpm: 126,
    title: "高架下のロック",
    verse: [0, 0, 10, 5, 0, 3, 5, 10],
    lift: [8, 10, 0, 3, 8, 10, 5, 7],
  },
  dub: {
    bpm: 86,
    title: "明け方のダブ",
    verse: [0, 0, 5, 5, 0, 0, 10, 7],
    lift: [3, 3, 5, 7, 3, 10, 0, 0],
  },
  funk: {
    bpm: 112,
    title: "夜更けのファンク",
    verse: [0, 0, 0, 3, 5, 5, 0, 10],
    lift: [5, 8, 0, 10, 5, 3, 10, 10],
  },
};
export const duration = (bpm) => (32 * 240) / bpm + 2.5;
export function timing(groove) {
  const points = Array.from({ length: 12 }, () => []);
  let pos = 0;
  for (const [ms, key, v] of groove.drums) {
    const beats = groove.beats_ms;
    if (key < 0 || key > 2 || v < 36 || ms < beats[0]) continue;
    while (pos + 1 < beats.length && beats[pos + 1] <= ms) pos++;
    if (pos + 1 >= beats.length) break;
    const beat = beats[pos + 1] - beats[pos];
    const q = Math.round((4 * (ms - beats[pos])) / beat);
    const delta = ms - beats[pos] - (q * beat) / 4;
    if (Math.abs(delta) < 33) points[4 * key + (q % 4)].push(delta);
  }
  return points.map((p) => {
    if (p.length < 4) return [0, 4];
    const mean = p.reduce((a, b) => a + b, 0) / p.length;
    const sd = Math.sqrt(p.reduce((a, b) => a + (b - mean) ** 2, 0) / p.length);
    return [Math.min(16, Math.max(-16, mean)), Math.min(11, sd)];
  });
}

export function arrange({ style, bpm, root, variation }, feel) {
  if (
    !Object.hasOwn(styles, style) ||
    !Number.isInteger(bpm) ||
    bpm < 72 ||
    bpm > 160 ||
    !Number.isInteger(root) ||
    root < 28 ||
    root > 35 ||
    !Number.isInteger(variation) ||
    variation < 1 ||
    variation > 99
  )
    throw new Error("Score out of range");
  let seed = variation * 9127 + root * 37;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
    return (seed >>> 0) / 4294967296;
  };
  const rand = () => random() + random() - 1;
  const spec = styles[style],
    dub = style === "dub",
    funk = style === "funk";
  const step = 15 / bpm,
    events = [];
  const answer = [0, 3, 5, 7, 10, 12, 15];
  const chorus = variation % 3 === 2 ? [5, 10, 3, 0, 5, 8, 10, 7] : spec.lift;
  const phrase = variation % 3 === 0 ? [0, 5, 0, 10, 3, 5, 0, 7] : spec.verse;
  const changes = [...phrase, ...chorus, ...phrase, ...chorus, 0];
  for (let bar = 0; bar <= 32; bar++) {
    const end = bar === 32,
      lift = (bar & 8) !== 0,
      fill = bar % 8 === 7,
      space = bar === 16 || bar === 17;
    const base = bar * 16 * step + 0.052,
      bass = root + changes[bar];
    const down = rand() * 0.006 + (lift ? -0.005 : 0.004);
    const respond = (bar + variation) % 4 === 1;
    const time = (cell, kind = 0) => {
      const [p, s] = feel[4 * kind + (cell % 4)];
      const swing = cell % 2 === 1 ? (funk ? 0.145 : dub ? 0.092 : 0.024) * step : 0;
      return base + cell * step + down + swing + (p + s * rand()) * 0.001;
    };
    const put = (part, at, key, vel, hold = 2, tech = "", bend = 0) => {
      const accent = end ? 1 : space ? 0.73 : lift ? 1.05 : bar % 4 === 3 ? 0.95 : 0.91;
      events.push({
        part,
        at,
        key,
        vel: Math.min(1, vel * accent * (1 + rand() * 0.119)),
        hold: hold * (1 + rand() * 0.096),
        tech,
        bend,
      });
    };
    const kick = end
      ? [0]
      : space
        ? [0, 10]
        : dub
          ? bar % 2
            ? [4, 10]
            : [4, 12]
          : funk
            ? [0, 3, 6, 10, 14]
            : [0, 6, 8, ...(bar % 2 ? [11] : [10, 14])];
    if (fill && !end) kick.splice(2);
    if (!end && !fill && !space && respond) {
      if (dub) kick.push(15);
      else kick.splice(1, 1, 5);
    }
    const lock = new Map(kick.map((i) => [i, time(i)]));
    for (const [i, t] of lock) put("drums", t, "kick", i === 0 ? 0.99 : 0.82);
    if ((lift && bar % 4 === 0) || bar === 0 || end) put("drums", base, "crash", 0.77, 2.25);
    if (!space && !end) {
      for (const c of dub ? [8] : [4, 12])
        if (!fill || c < 12) put("drums", time(c, 1) + 0.006, "snare", lift ? 0.99 : 0.86);
      if (!fill && !dub && (funk || bar % 2)) put("drums", time(7, 1), "snare-soft", 0.32);
      for (let i = 0; i < (fill ? 12 : 16); i += funk ? 1 : 2) {
        if (i === 0 && bar % 8 === 0) continue;
        const accent = i % 4 === 2;
        if (respond && i === 12 && !dub) continue;
        const wide = (lift && !funk && i % 4 === 0) || (respond && i === 14);
        put(
          "drums",
          time(i, 2),
          wide ? "ride" : "hat",
          i % 2 ? 0.23 : accent ? 0.72 : 0.49,
          wide ? 0.61 : accent ? 0.16 : 0.096,
        );
      }
      if (!fill && respond) put("drums", time(14, 1), "snare-soft", 0.29, 0.19);
      if (fill)
        for (const i of bar === 15
          ? [10, 11, 12, 13, 14, 15]
          : bar === 23
            ? [9, 12, 14]
            : [11, 12, 14, 15]) {
          if (bar === 31 && i > 12) continue;
          put("drums", time(i, 1), i === 14 ? "tom" : "snare", i === 11 ? 0.55 : 0.9, 0.54);
        }
    }
    const pulse = end
      ? [0]
      : space
        ? [0, 6, 11]
        : dub
          ? [0, 3, 6, 10, 12]
          : funk
            ? [0, 3, 5, 6, 10, 12, 15]
            : [0, 3, 6, 8, 11, 14];
    if (respond && !end && !space && !fill && !dub) pulse.splice(1, 1, 2);
    const next = root + (changes[bar + 1] || 0);
    for (let j = 0; j < pulse.length; j++) {
      const i = pulse[j],
        last = j === pulse.length - 1;
      if (fill && i > 10) continue;
      const length = end ? 1.61 : ((pulse[j + 1] ?? 16) - i) * step * (i % 2 ? 0.56 : dub ? 0.94 : 0.79);
      const note =
        last && !end
          ? bar % 2
            ? next + (next > bass ? -1 : 1)
            : bass + 7
          : bass + (i === 6 && (funk || bar % 2) ? 12 : i === 11 ? 7 : i === 5 ? 3 : 0);
      put(
        "bass",
        (lock.get(i) ?? time(i)) + (dub ? 0.017 : 0.004) + rand() * 0.005,
        note,
        i % 2 ? 0.69 : 0.9,
        length,
        "",
        i === 0 && bar % 4 === 0 ? -1.48 : 0,
      );
    }
    if (space && bar === 16) continue;
    const moves = end
      ? [0]
      : space
        ? [6, 14]
        : dub
          ? [2, 6, 10, 14]
          : funk
            ? [2, 3, 6, 7, 10, 13, 14]
            : lift
              ? [0, 3, 6, 8, 11, 14]
              : [0, 6, 8, 10, 14];
    if (respond && !end && !space && !fill) {
      if (funk) moves.splice(0, 2, 0, 2);
      else if (dub) moves.pop();
      else moves.splice(1, 1, 5, 7);
    }
    const riff = !end && (bar % 4 === 3 || bar === 18 || bar === 21);
    for (const i of moves) {
      if (fill && i > 10) continue;
      const t = time(i, 2) - 0.004;
      if (riff && i >= 8) {
        const j = (Math.floor(i / 2) + bar + variation) % answer.length;
        put("guitar", t, root + 24 + answer[j], 0.91, 1.6 * step, "lead", i === 8 ? -1.8 : -0.32);
        continue;
      }
      const open = end || (!dub && !funk && (i === 0 || (lift && i === 8)));
      const duration = end ? 1.88 : open ? 2.65 * step : (funk ? 0.57 : dub ? 0.69 : 1.13) * step;
      const up = i % 4 !== 0;
      const grip =
        dub || funk
          ? [
              bass + 19,
              bass + 22,
              bass + (changes[bar] === 10 || changes[bar] === 3 || changes[bar] === 8 ? 28 : 27),
            ]
          : [bass + 12, bass + 19, bass + 24, ...(lift && i === 0 ? [bass + 31] : [])];
      if (up) grip.reverse();
      if ((!open && up && bar % 2) || i % 2) grip.pop();
      const palm = i % 2 || (!lift && !funk && !dub && !open);
      for (let j = 0; j < grip.length; j++)
        put(
          "guitar",
          t + j * (up ? 0.005 : 0.0075) + rand() * 0.002,
          grip[j],
          (open ? 0.86 : i % 2 ? 0.44 : 0.72) - j * 0.06,
          duration,
          palm ? "palm" : "open",
        );
    }
  }
  return events.sort((a, b) => a.at - b.at);
}

export function perform(config, feel, kit, learned = {}) {
  const bank = renderInstrumentBank(),
    colour = colourOf(kit);
  const events = arrange(config, feel);
  const count = Math.round(duration(config.bpm) * rate);
  const channels = {};
  let index = 817 * config.variation;
  for (const part of ["drums", "bass", "guitar"]) {
    const bass = part === "bass",
      drums = part === "drums";
    const wave = new Float32Array(count);
    for (const e of events) {
      if (e.part !== part) continue;
      const pitch = drums ? e.key : nearestKey(e.key, bass ? BASS_KEYS : GUITAR_KEYS);
      const id = (e.tech === "palm" ? "palm" : part) + ":" + pitch;
      const f = bank.samples[id],
        step = (bank.sampleRates[id] / rate) * (drums ? 1 : 2 ** ((e.key - pitch) / 12));
      const start = Math.round(e.at * rate),
        length = Math.min(count - start, Math.floor(e.hold * rate), Math.floor((f.length - 1) / step));
      const strike = ++index;
      const detune = 1 + Math.sin(strike * 13.85) * (drums ? 0.018 : 0.0019);
      const edge = Math.min(length, 0.026 * rate);
      const strength = drums
        ? { hat: 1.31, ride: 0.91, kick: 0.81, snare: 1.14, crash: 0.86 }[e.key] || 1
        : 1;
      excite(wave, start, length, e, strike, colour);
      let p = 0;
      const last = Math.min(length * 0.31, rate * (bass ? 0.043 : 0.026));
      for (let i = 0; i < length && p < f.length - 1; i++) {
        const j = Math.floor(p);
        const value = f[j] + (f[j + 1] - f[j]) * (p - j);
        const attack = i < edge ? 1 - i / edge : 0;
        wave[start + i] +=
          value *
          strength *
          e.vel *
          (1 + (bass ? 0.34 : 0.2) * attack) *
          Math.min(1, (length - i) / last) *
          (e.tech === "lead" ? 1.47 : 1);
        const wobble = e.tech === "lead" && i > 1600 ? 0.007 * Math.sin(i * 0.00109) : 0;
        p +=
          detune *
          (1 + attack * 0.012 + wobble) *
          (e.bend && i < 2300 ? step * 2 ** ((e.bend * (1 - i / 2300) ** 2) / 12) : step);
      }
    }
    channels["ai-" + part] = finishPart(wave, part, config, colour, learned[part]);
  }
  return { channels, rate };
}
