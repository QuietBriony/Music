// Mobile reconstruction. The private studio render uses a larger, separate
// dictionary and iterative phase recovery. Here the only training material
// is the current part. The estimator is rebuilt for each overlapping window.
import { createVoiceModel, BLOCK, OVERLAP } from "./voice-model.mjs?v=1";

const rate = 44100;
const setups = {
  drums: { n: 1024, top: 16300, blend: 0.31, phase: 0.42, shift: 1.7 },
  bass: { n: 4096, top: 6900, blend: 0.12, phase: 0.33, shift: 1.1 },
  guitar: { n: 2048, top: 16300, blend: 0.19, phase: 0.51, shift: 1.4 },
};
const layouts = new Map();

function layout(role) {
  if (layouts.has(role)) return layouts.get(role);
  const { n, top, phase } = setups[role];
  const h = n >> 2;
  const end = Math.round((top * n) / rate);
  const window = new Float32Array(n),
    rev = new Uint16Array(n);
  const cos = new Float64Array(n),
    sin = new Float64Array(n);
  const turn = new Float32Array(end),
    tilt = new Float32Array(end);
  const bins = new Uint8Array(end);
  let bands = 0;
  for (let k = 0; k < n; k++) {
    rev[k] = (rev[k >> 1] >> 1) | ((k & 1) * (n >> 1));
    cos[k] = Math.cos((2 * Math.PI * k) / n);
    sin[k] = Math.sin((2 * Math.PI * k) / n);
    window[k] = 0.5 * (1 - cos[k]);
  }
  for (let k = 0; k < end; k++) {
    const hz = (k * rate) / n;
    bins[k] = Math.floor(4 * Math.log2(1 + hz / 67));
    bands = bins[k] + 1;
    // Lock the phases within a harmonic neighbourhood. Preserve transient
    // positions while letting each instrument excite its own resonances.
    turn[k] = phase * (0.75 * Math.sin(1.84 * Math.log(1 + hz / 160)) + 0.36 * Math.sin(hz / 807));
    const bell = (center, width) => Math.exp(-0.5 * (Math.log2((hz + 1) / center) / width) ** 2);
    tilt[k] =
      role === "drums"
        ? 1 + 0.065 * bell(152, 0.6) - 0.06 * bell(530, 0.65) + 0.072 * bell(3800, 0.83)
        : role === "bass"
          ? 1 + 0.081 * bell(470, 1) - 0.04 * bell(139, 0.54)
          : 1 + 0.073 * bell(1210, 0.68) - 0.063 * bell(3010, 0.55) + 0.052 * bell(5800, 0.69);
    tilt[k] *= Math.min(1, (end - k) / (end * 0.075), hz / 29);
  }
  function transform(re, im, sign) {
    for (let i = 0; i < n; i++) {
      const j = rev[i];
      if (i >= j) continue;
      const a = re[j],
        b = im[j];
      re[j] = re[i];
      im[j] = im[i];
      re[i] = a;
      im[i] = b;
    }
    for (let len = 2; len <= n; len *= 2) {
      const half = len >> 1,
        step = n / len;
      for (let i = 0; i < n; i += len) {
        for (let j = i, k = 0; j < i + half; j++, k += step) {
          const l = j + half,
            x = cos[k],
            y = sign * sin[k];
          const a = re[l] * x - im[l] * y,
            b = re[l] * y + im[l] * x;
          re[l] = re[j] - a;
          im[l] = im[j] - b;
          re[j] += a;
          im[j] += b;
        }
      }
    }
  }
  const result = { n, h, end, window, turn, tilt, bins, bands, transform };
  layouts.set(role, result);
  return result;
}

function nearest(v, palette) {
  let id = 0,
    min = Infinity;
  for (let j = 0; j < palette.length; j++) {
    const mean = palette[j].shape;
    let d = 0;
    for (let k = 0; k < v.length; k++) d += (v[k] - mean[k]) ** 2;
    if (d < min) {
      min = d;
      id = j;
    }
  }
  return { id, min };
}

function matchPower(source, result, limit = 1.26) {
  let a = 0,
    b = 0;
  for (let i = 0; i < source.length; i++) {
    a += source[i] * source[i];
    b += result[i] * result[i];
  }
  const scale = Math.min(limit, Math.sqrt(a / (b + 1e-15)));
  for (let i = 0; i < result.length; i++) result[i] *= scale;
  return result;
}

export function rebuild(x, role) {
  const { n, h, end, window, turn, tilt, bins, bands, transform } = layout(role);
  const { shift, blend } = setups[role];
  const re = new Float32Array(n),
    im = new Float32Array(n);
  const power = new Float32Array(end),
    feature = new Float32Array(bands);
  const palette = [];
  const y = new Float32Array(x.length);
  function analyse(start) {
    re.fill(0);
    im.fill(0);
    for (let i = Math.max(0, -start); i < Math.min(n, x.length - start); i++)
      re[i] = x[start + i] * window[i];
    transform(re, im, -1);
    feature.fill(0);
    let sum = 1e-16;
    for (let k = 0; k < end; k++) {
      const p = re[k] * re[k] + im[k] * im[k];
      feature[bins[k]] += p;
      power[k] = p;
      sum += p;
    }
    for (let k = 0; k < bands; k++) feature[k] = Math.sqrt(feature[k] / sum);
    return sum;
  }
  // Online clustering of short attacks, sustains and releases. Per-part
  // representatives contain normalized energy only, never PCM or phase.
  for (let i = 0; i < x.length; i += Math.max(h, 768)) {
    const energy = analyse(i);
    if (energy < 0.00012) continue;
    const { id, min } = nearest(feature, palette);
    if (min > 0.065 && palette.length < 22) {
      palette.push({ shape: feature.slice(), power: power.map((p) => p / energy), weight: 1 });
    } else {
      const row = palette[id],
        w = 1 / ++row.weight;
      for (let k = 0; k < bands; k++) row.shape[k] += w * (feature[k] - row.shape[k]);
      for (let k = 0; k < end; k++) row.power[k] += w * (power[k] / energy - row.power[k]);
    }
  }
  if (!palette.length) return y;
  for (let start = h - n; start < x.length; start += h) {
    const energy = analyse(start);
    if (energy < 1e-10) continue;
    const { id, min } = nearest(feature, palette);
    const template = palette[id].power,
      weight = blend / (1 + min * 1.6);
    re.fill(0, end, n - end + 1);
    im.fill(0, end, n - end + 1);
    for (let k = 0; k < end; k++) {
      const p = power[k],
        model = energy * template[k] + 1e-12;
      let u = 0,
        v = 0;
      if (p > energy * 1e-9) {
        const delta = Math.max(-32, Math.min(24, 10 * Math.log10(p / model)));
        const rounded = Math.round(delta / shift) * shift;
        const correction = (rounded - delta) * 0.7 - Math.max(-8, Math.min(7, rounded)) * weight;
        const amp = tilt[k] * 10 ** (correction / 20);
        const phase = Math.atan2(im[k], re[k]) + turn[k] + weight * 0.06 * Math.tanh(delta / 4);
        const radius = amp * Math.sqrt(p);
        u = radius * Math.cos(phase);
        v = radius * Math.sin(phase);
      }
      re[k] = u;
      im[k] = v;
      if (k > 0) {
        re[n - k] = u;
        im[n - k] = -v;
      }
    }
    transform(re, im, 1);
    for (let i = Math.max(0, -start); i < Math.min(n, x.length - start); i++)
      y[start + i] += re[i] * window[i] * (2 / (3 * n));
  }
  if (role === "bass") {
    let low = 0,
      mid = 0;
    for (let i = 0; i < y.length; i++) {
      const a = Math.tanh(4.6 * y[i] + 0.13) - 0.12927258;
      low += 0.025 * (a - low);
      mid += 0.236 * (a - mid);
      y[i] += 0.032 * (mid - low);
    }
  }
  return matchPower(x, y);
}

function sing(x) {
  const input = new Float32Array(Math.ceil(x.length / 2));
  for (let i = 0; i < input.length; i++) {
    const j = i * 2;
    input[i] =
      0.375 * x[j] +
      0.25 * ((x[j - 1] || 0) + (x[j + 1] || 0)) +
      0.0625 * ((x[j - 2] || 0) + (x[j + 2] || 0));
  }
  const singer = createVoiceModel(input.length);
  const output = new Float32Array(input.length);
  for (let i = 0; i < input.length; i += BLOCK) {
    output.set(singer.next(input.subarray(i, i + BLOCK + OVERLAP)).samples, i);
  }
  return matchPower(input, output, 1.8);
}

// Signed attack returns from the reconstructed drums. The bass feeds a
// second-harmonic band; it never duplicates a second line of bass notes.
export function reinforcement(d, b) {
  const z = new Float32Array(d.length);
  let instant = 0,
    body = 0,
    deep = 0,
    dull = 0,
    fast = 0,
    slow = 0,
    lo = 0,
    hi = 0;
  for (let i = 0; i < z.length; i++) {
    instant += 0.365 * (d[i] - instant);
    body += 0.024 * (d[i] - body);
    deep += 0.006 * (d[i] - deep);
    dull += 0.072 * (d[i] - dull);
    fast += 0.018 * (Math.abs(d[i]) - fast);
    slow += 0.00044 * (Math.abs(d[i]) - slow);
    const onset = Math.min(1, Math.max(0, (fast - 1.05 * slow) / (slow + 0.002)));
    const energy = (10 * b[i] * b[i]) / (1 + 14 * b[i] * b[i]);
    lo += 0.017 * (energy - lo);
    hi += 0.143 * (energy - hi);
    z[i] = (0.26 * (body - deep) + 0.136 * (instant - dull)) * onset + 0.092 * (hi - lo);
  }
  return z;
}

export function renderParts(layers, trims) {
  const channels = {};
  let j = 0;
  for (const key of ["drums", "bass", "guitar", "voice"]) {
    const x = layers[key];
    if (!x) continue;
    const volume = 10 ** (trims[j++] / 20);
    for (let i = 0; i < x.length; i++) x[i] *= volume;
    channels["take-" + key] = [x];
    channels["ai-" + key] = [key === "voice" ? sing(x) : rebuild(x, key)];
  }
  channels.accents = [reinforcement(channels["ai-drums"][0], channels["ai-bass"][0])];
  return channels;
}
