// Expression for the trio: string tension settles after a pick, a contact
// component excites the pickup, and all strings share one cabinet per part.
const rate = 32000;
const tau = 2 * Math.PI;
function bell(w, hz, q, db) {
  const a = 10 ** (db / 40),
    w0 = (tau * hz) / rate;
  const alpha = Math.sin(w0) / (2 * q),
    scale = 1 / (1 + alpha / a);
  const b0 = (1 + alpha * a) * scale,
    b1 = -2 * Math.cos(w0) * scale,
    b2 = (1 - alpha * a) * scale,
    a2 = (1 - alpha / a) * scale;
  let x1 = 0,
    x2 = 0,
    y1 = 0,
    y2 = 0;
  for (let i = 0; i < w.length; i++) {
    const x = w[i],
      y = b0 * x + b1 * (x1 - y1) + b2 * x2 - a2 * y2;
    w[i] = y;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
  }
}

function cut(w, hz, high) {
  let state = 0;
  const p = 1 - Math.exp((-tau * hz) / rate);
  for (let i = 0; i < w.length; i++) {
    state += p * (w[i] - state);
    w[i] = high ? w[i] - state : state;
  }
}
function rms(w) {
  let p = 0;
  for (const x of w) p += x * x;
  return Math.sqrt(p / w.length + 1e-14);
}
export function colourOf(kit) {
  function mean(kind, key, base) {
    const rows = (kit?.samples?.[kind] || []).slice(0, 12);
    const values = rows.map((r) => r.features?.[key]).filter((v) => Number.isFinite(v) && v >= 0 && v <= 1);
    if (!values.length) return 0;
    return Math.max(-1, Math.min(1, 4 * (values.reduce((a, b) => a + b, 0) / values.length - base)));
  }
  return {
    body: mean("kick", "low_e", 0.22),
    wire: mean("snare", "snap_e", 0.27),
    brightness: mean("hat", "high_e", 0.49),
    release: mean("snare", "decay_ratio", 0.26),
  };
}

// Measure energy per broad band, throwing away phrase order and phase.
// Onsets and decays are represented separately so the pick gets its own EQ.
const bands = [56, 88, 132, 205, 315, 485, 750, 1160, 1810, 2770, 4200, 6500, 9700, 12800];
export function profile(w, fs) {
  const n = 2048,
    bin = bands.map((f) => Math.max(1, Math.round((f * n) / fs)));
  const attack = bands.map(() => 0),
    body = attack.slice(),
    sum = attack.slice();
  const coeff = bin.map((k) => 2 * Math.cos((2 * Math.PI * k) / n));
  let before = 0;
  // Sparse Goertzel measurements at three frequencies per band. Step
  // through long performances with bounded work independent of duration.
  const hop = Math.max(Math.round(fs * 0.016), Math.floor(w.length / 590));
  const win = Float32Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((tau * i) / n));
  const frame = new Float32Array(n);
  for (let i = 0; i + n < w.length; i += hop) {
    let level = 0;
    for (let j = 0; j < n; j++) {
      frame[j] = w[i + j] * win[j];
      level += frame[j] * frame[j];
    }
    const rise = level > before * 1.38;
    before = level;
    if (level < 0.0005) continue;
    for (let b = 0; b < bands.length; b++) {
      let e = 0;
      const width = Math.max(1, Math.round(bin[b] * 0.13));
      for (let p = -1; p <= 1; p++) {
        const a = p ? 2 * Math.cos((tau * (bin[b] + width * p)) / n) : coeff[b];
        let u = 0,
          v = 0;
        for (let j = 0; j < n; j++) {
          const t = frame[j] + a * u - v;
          v = u;
          u = t;
        }
        e += Math.max(0, u * u + v * v - a * u * v);
      }
      sum[b] += e;
      (rise ? attack : body)[b] += e;
    }
  }
  const normalize = (curve) => {
    const total = curve.reduce((a, b) => a + b, 0);
    if (total < 1e-7) return bands.map(() => 0);
    return curve.map((p, i) => Math.round(20 * Math.log10((p + sum[i] * 0.09) / total + 1e-7)) * 0.5);
  };
  return { attack: normalize(attack), body: normalize(body) };
}

export function learn(reference) {
  return Object.fromEntries(Object.entries(reference).map(([k, x]) => [k, profile(x, 44100)]));
}

function fit(w, part, target) {
  if (!target) return;
  const base = profile(w, rate);
  const drums = part === "drums",
    bass = part === "bass";
  function compare(kind) {
    const delta = target[kind].map((db, i) => db - base[kind][i]);
    const anchor = bass ? 2 : drums ? 4 : 6;
    const shift = (delta[anchor - 1] + 2 * delta[anchor] + delta[anchor + 1]) / 4;
    return delta.map((v, i) => {
      const smoothed = (v * 2 + (delta[i - 1] ?? v) + (delta[i + 1] ?? v)) / 4;
      return Math.max(-7, Math.min(7, smoothed - shift));
    });
  }
  const attack = compare("attack"),
    body = compare("body");
  // The percussive EQ sits in parallel. A fast envelope follows the
  // pick or stick without raising the level as a note dies away.
  const hit = w.slice();
  for (let i = 0; i < bands.length; i++) {
    const f = bands[i];
    if ((bass && f > 3200) || (!drums && !bass && f < 106)) continue;
    bell(w, f, 1.85, 0.43 * body[i]);
    bell(hit, f, 1.85, 0.5 * attack[i]);
  }
  let quick = 0,
    tail = 0;
  for (let i = 0; i < w.length; i++) {
    const level = Math.abs(w[i]);
    quick += 0.014 * (level - quick);
    tail += 0.00061 * (level - tail);
    const k = Math.min(1, Math.max(0, (quick - tail * 0.8) / (tail + 0.0003)));
    w[i] += k * (hit[i] - w[i]);
  }
}

function woundString(w, start, n, e, seed) {
  const bass = e.part === "bass",
    palm = e.tech === "palm",
    lead = e.tech === "lead";
  const fundamental = 440 * 2 ** ((e.key - 69) / 12);
  const position = (bass ? 0.146 : 0.073) + 0.023 * (seed % 4);
  const pickup = (bass ? 0.235 : 0.113) + 0.015 * (seed % 3);
  const last = Math.min(n * 0.26, rate * 0.026);
  const top = bass ? 19 : 25,
    limit = Math.min(top, Math.floor((bass ? 4400 : 8200) / fundamental));
  const stiffness = bass ? 0.000065 : 0.00004;
  for (let h = 1; h <= limit; h++) {
    const hz = fundamental * h * Math.sqrt(1 + stiffness * (h * h - 1)) * (1 + 0.0013 * Math.sin(h * seed));
    const speed = (tau * hz) / rate;
    const life = (palm ? 0.089 : bass ? 0.88 : 0.77) / (1 + 0.033 * h + 0.00000019 * hz * hz);
    const frames = Math.min(n, Math.ceil(rate * life * 5.2));
    const amp =
      (Math.sin(Math.PI * h * position) * Math.sin(Math.PI * h * pickup)) / h ** (bass ? 1.14 : 0.91);
    const decay = Math.exp(-1 / (rate * life));
    const c = Math.cos(speed) * decay,
      s = Math.sin(speed) * decay;
    const phase = 0.16 * h + 0.18 * Math.sin(1.7 * seed * h);
    const strength = (bass ? 0.12 : 0.081) * amp * e.vel * (lead ? 1.34 : 1);
    let re = strength * Math.cos(phase),
      im = strength * Math.sin(phase);
    for (let i = 0; i < frames; i++) {
      const r = c * re - s * im;
      im = s * re + c * im;
      re = r;
      w[start + i] += im * Math.min(1, i / 19, (frames - i) / last);
    }
  }
}

export function excite(w, start, n, e, seed, colour) {
  const drum = e.part === "drums",
    low = e.part === "bass",
    lead = e.tech === "lead";
  const kick = e.key === "kick",
    snare = e.key === "snare" || e.key === "snare-soft",
    hat = e.key === "hat";
  if (drum && !kick && !snare && !hat) return;
  if (!drum) woundString(w, start, n, e, seed);
  let state = seed >>> 0 || 1;
  const noise = () => {
    state = (Math.imul(1664525, state) + 1013904223) | 0;
    return state / 2147483648;
  };
  const life = snare
    ? 0.068 + colour.release * 0.016
    : hat
      ? 0.034
      : kick
        ? 0.009
        : low
          ? 0.016
          : e.tech === "palm"
            ? 0.012
            : 0.023;
  const length = Math.min(n, Math.ceil(life * rate * 5));
  const power = kick
    ? 0.065
    : snare
      ? 0.18 + colour.wire * 0.041
      : hat
        ? 0.061
        : low
          ? 0.039
          : lead
            ? 0.015
            : 0.021;
  const pitch = snare ? 173 + noise() * 8 : hat ? 6200 : low ? 1400 : 2600;
  let l = 0,
    body = 0;
  for (let i = 0; i < length; i++) {
    const t = i / rate;
    const x = noise();
    l += 0.55 * (x - l);
    body += 0.18 * (l - body);
    const snap = drum
      ? snare
        ? 0.76 * x + 0.46 * (x - l) + 0.19 * Math.sin(pitch * t * tau)
        : x - l
      : l - body + 0.31 * (x - l) + 0.15 * Math.sin(t * pitch * tau);
    w[start + i] +=
      e.vel * power * snap * Math.min(1, t / 0.001) * Math.min(1, (length - i) / 165) * Math.exp(-t / life);
  }
}

function sweep(w, depth) {
  let state = 0,
    low = 0,
    band = 0;
  for (let i = 0; i < w.length; i++) {
    const x = w[i];
    state += (Math.abs(x) - state) * (Math.abs(x) > state ? 0.0027 : 0.00058);
    const f = 0.086 + Math.min(0.362, state * 4.7);
    low += f * band;
    band += f * (x - low - 0.52 * band);
    w[i] = x + depth * band;
  }
}

function guitar(w, rock, funk) {
  // Count the pick once, before the non-linearity. Keep a dry path for
  // the struck edge so the cabinet doesn't mask the shortest upstrokes.
  cut(w, 103, true);
  bell(w, 330, 0.88, -2.4);
  bell(w, 1650, 0.9, 3.2);
  sweep(w, rock ? 0.2 : funk ? 0.95 : 0.68);
  const edge = w.slice();
  cut(edge, 2210, true);
  cut(edge, 7400, false);
  const drive = rock ? 15.5 : funk ? 6.7 : 4.8;
  let prev = 0;
  for (let i = 0; i < w.length; i++) {
    const x = w[i] * drive + 0.077;
    const a = 0.66 * Math.tanh(x) + 0.34 * Math.tanh((x + prev) * 0.5) - 0.07685;
    prev = x;
    w[i] = rock ? Math.tanh(1.88 * a) : a;
  }
  cut(w, 105, true);
  bell(w, 244, 0.93, 1.9);
  cut(w, 5850, false);
  cut(w, 6150, false);
  bell(w, 1180, 1, 0.83);
  bell(w, 2570, 0.95, 3.8);
  bell(w, 3610, 1.8, -1.55);
  for (let i = w.length - 1; i >= 16; i--) w[i] += w[i - 15] * 0.097 + edge[i] * (rock ? 3.9 : 2.8);
}

// A close and a side return. A dub phrase receives a short, dark repeat
// at the end of the beat. The user-controlled Dub send remains separate.
function room(w, part, mix, bpm) {
  if (part === "bass") return [w];
  const right = w.slice();
  const left = w;
  const g = part === "guitar";
  const width = g ? 0.127 : 0.092;
  const tap = Math.round((45 * rate) / bpm);
  let history = 0;
  for (let i = w.length - 1; i >= 0; i--) {
    let side = 0;
    if (i > 1122) side = width * (w[i - 229] - 0.66 * w[i - 365] + 0.51 * w[i - 639] - 0.37 * w[i - 1122]);
    const back = i > 502 ? w[i - 502] * (g ? 0.086 : 0.062) : 0;
    if (g && mix !== "rock" && i > tap) history += 0.42 * (w[i - tap] - history);
    left[i] += back + side + history * (mix === "dub" ? 0.27 : 0.064);
    right[i] += back - side + history * (mix === "dub" ? 0.18 : 0.041);
  }
  return [left, right];
}
export function finishPart(w, part, config, kit, targetProfile) {
  const dub = config.style === "dub",
    funk = config.style === "funk",
    rock = config.style === "rock";
  cut(w, 27, true);
  if (part === "drums") {
    bell(w, 64, 0.87, -2.6);
    bell(w, 149, 1.05, 3.1 + 1.5 * kit.body);
    bell(w, 365, 0.92, -1.6);
    bell(w, 3100, 0.84, 2.1 + kit.wire);
    bell(w, 8300, 1, 1.9 * kit.brightness);
  } else if (part === "bass") {
    cut(w, 34, true);
    bell(w, 74, 0.83, 1.6);
    bell(w, 228, 0.71, -2.2);
    bell(w, 690, 0.8, 2.4);
    if (funk) sweep(w, 0.93);
    for (let i = 0; i < w.length; i++) w[i] = Math.tanh(3.8 * w[i] + 0.06) - 0.05993;
    cut(w, 31, true);
    cut(w, 2730, false);
    bell(w, 1710, 1, 1.56);
  } else guitar(w, rock, funk);
  fit(w, part, targetProfile);
  const target = part === "drums" ? 0.049 : part === "bass" ? (dub ? 0.057 : 0.043) : rock ? 0.054 : 0.045;
  const amp = target / rms(w);
  for (let i = 0; i < w.length; i++)
    w[i] = 0.65 * Math.tanh((w[i] * amp) / 0.65) * Math.min(1, (w.length - i) / 1760);
  return room(w, part, config.style, config.bpm);
}
