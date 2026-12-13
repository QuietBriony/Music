// Magnitude/partial resynthesis for an isolated lead. 46 ms Hann analysis,
// 11.6 ms between frames. No dry path, phase copy, recorded grains or lyrics.
// Each continuously tracked peak drives one oscillator, and the energy left
// outside those peaks excites an independent, coloured breath/noise signal.
const N = 1024, HALF = N / 2, HOP = N / 4;
export const VOICE_RATE = 22050;
const TAU = 2 * Math.PI;
const cos = new Float64Array(N), sin = new Float64Array(N);
const hann = new Float64Array(N), reverse = new Uint16Array(N);
for (let i = 0; i < N; i++) {
  const a = TAU * i / N;
  cos[i] = Math.cos(a); sin[i] = Math.sin(a); hann[i] = .5 * (1 - cos[i]);
  reverse[i] = (reverse[i >> 1] >> 1) | ((i & 1) * HALF);
}

function fft(real, imag, direction) {
  for (let a = 0; a < N; a++) {
    const b = reverse[a];
    if (b <= a) continue;
    const x = real[a], y = imag[a];
    real[a] = real[b]; imag[a] = imag[b]; real[b] = x; imag[b] = y;
  }
  for (let size = 2; size <= N; size *= 2) {
    const step = N / size, half = size / 2;
    for (let start = 0; start < N; start += size) {
      for (let j = 0, k = 0; j < half; ++j, k += step) {
        const a = start + j, b = a + half;
        const r = cos[k], i = direction * sin[k];
        const x = r * real[b] - i * imag[b], y = r * imag[b] + i * real[b];
        real[b] = real[a] - x; imag[b] = imag[a] - y;
        real[a] += x; imag[a] += y;
      }
    }
  }
}

// Frequency-domain footprint of a windowed sinusoid, including fractional
// frequencies between DFT bins. The phases are referenced to the frame centre.
function lobe(t) {
  const x = Math.abs(t);
  if (x < 1e-6) return 1;
  if (Math.abs(x - 1) < 1e-6) return .5;
  return Math.sin(Math.PI * x) / (Math.PI * x * (1 - x * x));
}
const lobes = Array.from({length: 257}, (_, i) => {
  const delta = (i-128) / 256;
  return Float64Array.from([-2,-1,0,1,2], d => lobe(d - delta));
});

function partials() {
  return {
    count: 0, bin: new Float64Array(HALF), level: new Float64Array(HALF),
    measured: new Float64Array(HALF), phase: new Float64Array(HALF)
  };
}

// One message is just under six seconds of mono PCM. Keep one FFT tail
// across messages so there is no new attack or phase reset at a boundary.
export const BLOCK = 131072;
export const OVERLAP = N - HOP;
const colour = Float64Array.from({length: HALF}, (_, k) => {
  const body = Math.exp(-(((k-15)/7) ** 2));
  const presence = Math.exp(-(((k-99)/52) ** 2));
  const teeth = Math.exp(-(((k-255)/66) ** 2));
  return (1.045 - .066*body + .125*presence - .09*teeth) *
    Math.min(1, k/4) * Math.min(1,(HALF-k)/45);
});

export function createVoiceModel(length) {
  if (!Number.isSafeInteger(length) || length <= 0 || length > VOICE_RATE*372) {
    throw new RangeError("Invalid isolated voice length");
  }
  const carry = new Float32Array(OVERLAP);
  let offset = 0;
  const re = new Float64Array(N), im = new Float64Array(N);
  const mag = new Float64Array(HALF), power = new Float64Array(HALF);
  const sr = new Float64Array(HALF), si = new Float64Array(HALF);
  let prev = partials(), now = partials();
  let seed = 0x52fa8d9;
  const noise = () => {
    seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
    return (seed >>> 0) / 4294967296;
  };
  let frames = 0, activeFrames = 0, continuations = 0, peaks = 0;
  function processFrame(input, output, start) {
    let energy = 0;
    for (let i = 0; i < N; i++) {
      const j = start + i;
      const v = j >= 0 && j < input.length ? input[j] * hann[i] : 0;
      re[i] = v; im[i] = 0;
      energy += v * v;
    }
    if (!Number.isFinite(energy)) throw new Error("Invalid vocal samples");
    frames++;
    if (energy < 1e-7) { prev.count = 0; return; }
    fft(re, im, -1);
    let max = 0;
    for (let k = 0; k < HALF; k++) {
      mag[k] = Math.sqrt(re[k]*re[k] + im[k]*im[k]);
      if (k >= 3 && mag[k] > max) max = mag[k];
    }
    sr.fill(0); si.fill(0); power.fill(0);
    now.count = 0;
    let cursor = 0;
    // Estimate fractional frequency from the log spectrum. Successive
    // peak phases give the average frequency over a hop, never the
    // oscillator's absolute phase. Keep close harmonics from sharing a track.
    for (let k = 3; k < 390; k++) {
      const m = mag[k];
      if (m < max * .009 || m <= mag[k-1] || m < mag[k+1]) continue;
      const a = Math.log((mag[k-1]+1e-15)/m), b = Math.log((mag[k+1]+1e-15)/m);
      const d = Math.max(-.5, Math.min(.5, .5 * (a-b) / (a+b || -1e-7)));
      const bin = k + d;
      const measured = Math.atan2(im[k],re[k]) + (k&1)*Math.PI;
      const reach = Math.min(3.5, 1.15 + bin*.014);
      while (cursor < prev.count && prev.bin[cursor] < bin-reach) cursor++;
      let best = -1, cost = reach;
      for (let j = cursor; j < prev.count && prev.bin[j] < bin+reach; ++j) {
        const delta = Math.abs(bin-prev.bin[j]) + .14 * Math.abs(Math.log(m/prev.level[j]));
        if (delta < cost) { best = j; cost = delta; }
      }
      let phase;
      if (best < 0) phase = TAU * noise();
      else {
        phase = prev.phase[best] + measured - prev.measured[best];
        cursor = best+1; ++continuations;
      }
      const i = now.count++;
      now.bin[i] = bin; now.level[i] = m; now.phase[i] = phase; now.measured[i] = measured;
      const shape = lobes[Math.round(d*256)+128];
      const level = m / shape[2];
      // Leave the unstable high partials to the unvoiced component.
      const tone = Math.min(1, Math.max(.25, (400-k)/195));
      const rx = level * Math.cos(phase) * tone, iy = level * Math.sin(phase) * tone;
      for (let q = -2; q <= 2; ++q) {
        const j = k+q, scale = shape[q+2] * (j&1 ? -1 : 1);
        sr[j] += rx * scale; si[j] += iy * scale;
        power[j] += level*level*tone*tone*scale*scale;
      }
    }
    if (now.count) ++activeFrames;
    peaks += now.count;
    const tmp = prev; prev = now; now = tmp;
    // New random-phase energy at the residual spectrum. Two independent
    // frames do not sum coherently, unlike a continuing harmonic.
    re[0] = re[HALF] = im[0] = im[HALF] = 0;
    const gate = Math.min(1, Math.sqrt(energy / (N * .375)) / .0038);
    for (let k = 1; k < HALF; k++) {
      power[k] = Math.max(0, mag[k]*mag[k] - power[k]);
    }
    // Spread the hiss over neighbouring bins so individual sibilants
    // don't ring like narrow tones. Keep the vowel core in the partials.
    for (let k = 1; k < HALF; k++) {
      const floor = .56*power[k] + .22*(power[k-1] + (power[k+1] || 0));
      const breath = Math.sqrt(floor) * (k < 110 ? 1.12 : 1.55);
      const angle = (noise()*N)|0;
      const gain = gate * colour[k];
      re[k] = re[N-k] = gain * (sr[k] + cos[angle]*breath);
      im[k] = gain * (si[k] + sin[angle]*breath); im[N-k] = -im[k];
    }
    fft(re, im, 1);
    const from = Math.max(0,-start), to = Math.min(N,input.length-start);
    for (let i = from; i < to; i++) output[start+i] += re[i] * hann[i] * (2 / (3*N));
  }

  function next(input) {
    const count = Math.min(length-offset, BLOCK);
    if (count <= 0 || !(input instanceof Float32Array) ||
        input.length !== Math.min(length-offset, count + OVERLAP)) {
      throw new Error("Unexpected voice block");
    }
    const output = new Float32Array(count + OVERLAP);
    output.set(carry);
    for (let start = offset ? 0 : -OVERLAP; start < count; start += HOP) {
      processFrame(input, output, start);
    }
    carry.set(output.subarray(count));
    for (let j = 0; j < count; ++j) {
      const a = Math.abs(output[j]);
      if (a > .84) output[j] = Math.sign(output[j]) * (.84 + .15*Math.tanh((a-.84)/.15));
    }
    const from = offset;
    offset += count;
    return { offset: from, samples: output.subarray(0,count), done: offset === length,
      frames, activeFrames, peaks, continuations };
  }
  return { next };
}
