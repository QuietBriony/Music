import { kitVoices, strike } from "./session-kit.mjs?v=2";
import { touch } from "./session-touch.mjs?v=1";
import { pluck } from "./session-strings.mjs?v=2";
import { colourOf, finishPart } from "./session-tone.mjs?v=3";
import { players, breath, response, openResponses } from "./session-feel.mjs?v=2";

// A new score uses statistical timing and touch from the selected performance.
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
export function timing(groove, chart) {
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
  const feel = points.map((p) => {
    if (p.length < 4) return [0, 4];
    const mean = p.reduce((a, b) => a + b, 0) / p.length;
    const sd = Math.sqrt(p.reduce((a, b) => a + (b - mean) ** 2, 0) / p.length);
    return [Math.min(16, Math.max(-16, mean)), Math.min(11, sd)];
  });
  feel.players = players(groove, chart);
  return feel;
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
    events = [],
    strokes = [];
  const hand = feel.players;
  const movement = breath(rand, step, hand.drift);
  const answer = [0, 3, 5, 7, 10, 12, 15];
  let bassLean = 0,
    guitarLean = 0;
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
    const down = rand() * 0.004 + (lift ? -0.004 : 0.003);
    bassLean = 0.52 * bassLean + 0.74 * rand();
    guitarLean = 0.41 * guitarLean + 0.62 * rand() + 0.24 * bassLean;
    const respond = (bar + variation) % 4 === 1;
    const grid = (cell) => {
      const swing = cell % 2 === 1 ? (funk ? 0.145 : dub ? 0.092 : 0.024) * step : 0;
      return base + cell * step + movement(bar * 16 + cell) + down + swing;
    };
    const time = (cell, kind = 0) => {
      const [p, s] = feel[4 * kind + (cell % 4)];
      return grid(cell) + (p + s * rand()) * 0.001;
    };
    const line = new Map();
    function link(cell, role) {
      if (!line.has(cell)) {
        const stroke = { cell, base: grid(cell) };
        line.set(cell, stroke);
        strokes.push(stroke);
      }
      const row = line.get(cell);
      const note = events.at(-1);
      row[role] ??= {
        ms: 1000 * (note.at - row.base),
        force: note.vel,
        notes: [],
      };
      row[role].notes.push(note);
    }
    const put = (part, at, key, vel, hold = 2, tech = "", bend = 0) => {
      const accent = end ? 1 : space ? 0.73 : lift ? 1.05 : bar % 4 === 3 ? 0.95 : 0.91;
      events.push({
        part,
        at,
        key,
        vel: Math.min(1, vel * accent * (1 + rand() * 0.14 * (hand[part]?.force ?? 1))),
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
    for (const [i, t] of lock) {
      put("drums", t, "kick", i === 0 ? 0.99 : 0.82);
      link(i, "kick");
    }
    if ((lift && bar % 4 === 0) || bar === 0 || end)
      put("drums", (lock.get(0) ?? time(0, 2)) + 0.004, "crash", 0.71, 2.25);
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
        for (const i of bar === 15 ? [10, 11, 12, 13, 14, 15] : bar === 23 ? [9, 12, 14] : [11, 12, 14, 15]) {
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
    const fingers = new Map();
    for (let j = 0; j < pulse.length; j++) {
      const i = pulse[j],
        last = j === pulse.length - 1;
      if (fill && i > 10) continue;
      const gap = ((pulse[j + 1] ?? 16) - i) * step;
      const dead =
        !end && !space && !dub && ((respond && i === 2) || (funk && i === 5) || (i === 11 && bar % 4 === 2));
      const connect = !end && !fill && (dub || i === 0 || (i === 8 && bar % 2 === 0));
      const gate = dead ? 0.34 : connect ? 0.985 : i % 2 ? 0.49 : lift ? 0.85 : 0.715;
      const length = end
        ? 1.61
        : Math.max(0.045, Math.min(gap, gap * (gate + rand() * 0.151) * (0.66 + 0.34 * hand.bass.length)));
      const push = response(hand.bass, rand, bassLean, i === 0 || i === 8);
      const at = (lock.get(i) ?? time(i)) + (dub ? 0.003 : 0) + push;
      fingers.set(i, at);
      const note =
        last && !end
          ? bar % 2
            ? next + (next > bass ? -1 : 1)
            : bass + 7
          : bass + (i === 6 && (funk || bar % 2) ? 12 : i === 11 ? 7 : i === 5 ? 3 : 0);
      put(
        "bass",
        at,
        note,
        dead ? 0.48 : i % 2 ? 0.66 : i % 8 === 0 ? 0.96 : 0.82,
        length,
        dead ? "dead" : last && bar % 2 ? "link" : "finger",
        i === 0 && bar % 4 === 0 ? -1.48 : last && bar % 2 ? -0.62 : 0,
      );
      link(i, "bass");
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
    const riff = !end && (bar % 4 === 3 || bar === 18 || bar === 21 || bar === 25);
    if (!end && !space && !fill) {
      if (!funk && !dub && bar % 8 === 5) moves.splice(0, moves.length, 0, 3, 6, 7, 10, 14);
      if (bar === 18 || bar === 21 || bar === 25) moves.splice(0, moves.length, 0, 6, 8, 10, 11, 14);
      if (bar === 28) moves.splice(0, moves.length, 0, 8, 14);
    }
    for (const i of moves) {
      if (fill && i > 10) continue;
      const anchored = lock.get(i),
        low = fingers.get(i);
      const onset = (anchored ?? time(i, 2)) + response(hand.guitar, rand, guitarLean, i % 8 === 0);
      const t =
        low === undefined
          ? onset
          : 0.61 * onset + 0.39 * (low + response(hand.answer, rand, guitarLean, i % 8 === 0));
      // Leave room for a fill and let the bass finish an answer alone.
      if (!end && !space && ((bar % 8 === 6 && i === 14) || (bar % 8 === 2 && i === 10))) continue;
      if (riff && i >= 8) {
        const j =
          (({ 8: 2, 10: 3, 11: 4, 12: 3, 13: 1, 14: 0 }[i] ?? 1) + (variation % 3) + (bar === 21 ? 1 : 0)) %
          answer.length;
        put(
          "guitar",
          t,
          root + 24 + answer[j],
          i === 10 ? 0.71 : 0.94,
          (i === 14 ? 2.49 : i === 11 ? 2.57 : 1.88) * step,
          "lead",
          i === 8 ? -1.87 : i === 11 ? -0.92 : -0.22,
        );
        link(i, "guitar");
        continue;
      }
      const open = end || (!dub && !funk && (i === 0 || (lift && i === 8) || (bar % 4 === 2 && i === 8)));
      const span = open
        ? bar === 28
          ? 7.75
          : i === 0 && !lift
            ? 5.68
            : 3.31
        : funk
          ? 0.57
          : dub
            ? 0.68
            : respond
              ? 0.73
              : lift
                ? 1.54
                : 1.11;
      const duration = end
        ? 1.88
        : Math.max(0.04, span * step * (0.61 + 0.39 * hand.guitar.length) * (1 + 0.21 * rand()));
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
      const palm = i % 2 || (!lift && !funk && !dub && !open && (i !== 8 || bar % 2 === 0));
      const scratch = !open && !end && ((funk && i % 4 === 3) || (!dub && i === 6 && bar % 4 === 2));
      for (let j = 0; j < grip.length; j++) {
        put(
          "guitar",
          t + j * (up ? 0.0046 : 0.0074) + rand() * 0.0016,
          grip[j],
          (open ? 0.86 : i % 2 ? 0.44 : 0.72) - j * 0.06,
          duration,
          scratch ? "scratch" : palm ? "palm" : !open && (funk || dub) ? "chop" : "open",
        );
        link(i, "guitar");
      }
    }
  }
  // One stroke can include several strings. The hand moves as a unit.
  strokes.sort((a, b) => a.base - b.base);
  openResponses(strokes, style, step);
  events.sort((a, b) => a.at - b.at);
  const nextOnset = {};
  for (let j = events.length - 1; j >= 0; j--) {
    const e = events[j];
    if (e.part === "drums") continue;
    const edge = nextOnset[e.part];
    if (!edge || edge.stroke - e.at > 0.034) {
      nextOnset[e.part] = {
        stroke: e.at,
        cut: edge?.start ?? Infinity,
        start: e.at,
      };
    } else edge.start = e.at;
    const left = nextOnset[e.part].cut - e.at;
    e.hold = Math.min(e.hold, Math.max(0.024, left - (e.tech === "link" ? -0.006 : 0.003)));
  }
  return events;
}

export function perform(config, feel, kit, learned = {}) {
  const voice = kitVoices(),
    colour = colourOf(kit);
  const events = arrange(config, feel);
  const count = Math.round(duration(config.bpm) * rate);
  const channels = {};
  const weight = new Float32Array(Math.ceil(count / 32));
  for (const e of events) {
    if (e.key !== "kick") continue;
    const start = Math.round(e.at * 1000);
    for (let ms = 0; ms < 115 && start + ms < weight.length; ms++) {
      const fraction = Math.min(1, ms / 7) * (1 - ms / 115) ** 2;
      weight[start + ms] = Math.max(weight[start + ms], fraction * e.vel);
    }
  }
  let index = 817 * config.variation;
  for (const part of ["drums", "bass", "guitar"]) {
    const wave = new Float32Array(count);
    for (const e of events) {
      if (e.part !== part) continue;
      if (part === "drums") strike(wave, e, ++index, colour, voice);
      else pluck(wave, e, ++index);
    }
    const lanes = finishPart(wave, part, config, colour, learned[part]);
    if (part === "bass") {
      let low = 0,
        follow = 0;
      for (let i = 0; i < count; i++) {
        low += 0.027 * (lanes[0][i] - low);
        follow += 0.035 * (weight[i >> 5] - follow);
        lanes[0][i] -= 0.179 * low * follow;
      }
    }
    if (config.paired) {
      channels["base-" + part] = lanes;
      channels["ai-" + part] = touch(lanes, part, events, config.style);
    } else channels["ai-" + part] = lanes;
  }
  return { channels, rate };
}
