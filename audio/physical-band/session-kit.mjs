import { renderCymbal, renderKick, renderPocketSnare } from "./stage-sound.mjs?v=2";
import { renderAcousticDrum } from "./rhythm-synthesis.mjs?v=2";

const rate = 32000,
  tau = 2 * Math.PI;
function normalize(x, peak) {
  let p = 0.00001;
  for (const z of x) p = Math.max(p, Math.abs(z));
  for (let i = 0; i < x.length; i++) x[i] *= peak / p;
  return x;
}

// All velocities share the same kit dimensions. Changing the strike point
// changes the shell resonances and snare-wire excitation, not the whole kit.
export function kitVoices() {
  const voices = new Map();
  return (name, hit) => {
    const k = name + ":" + hit;
    if (voices.has(k)) return voices.get(k);
    const ghost = name === "snare-soft",
      snare = name === "snare" || ghost;
    const source =
      name === "kick"
        ? renderKick(rate)
        : snare
          ? renderPocketSnare({ note: 38, velocity: ghost ? 0.37 : 0.83 + 0.05 * hit }, rate, 791 + 73 * hit)
          : name === "ride" || name === "crash"
            ? renderCymbal(name, rate, 608 + hit)
            : renderAcousticDrum({ drum: name, velocity: 1 }, rate, 433 + hit * 3);
    const a = normalize(
      source,
      { kick: 0.53, snare: 0.44, "snare-soft": 0.36, tom: 0.52, hat: 0.29, ride: 0.32, crash: 0.37 }[name],
    );
    voices.set(k, a);
    return a;
  };
}

export function strike(w, e, seed, kit, voice) {
  let state = (Math.imul(0x9e3779b1, seed) ^ 0xa7d11) >>> 0;
  const random = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state / 2147483648;
  };
  const kind = e.key,
    hat = kind === "hat",
    kick = kind === "kick",
    ghost = kind === "snare-soft";
  const snare = kind === "snare" || ghost,
    metal = hat || kind === "ride" || kind === "crash";
  const hit = kick ? 0 : Math.floor((random() + 1) * (hat || snare ? 2 : 1));
  const f = voice(kind, hit);
  const start = Math.round(e.at * rate);
  const length = Math.min(w.length - start, Math.round(e.hold * rate), f.length - 1);
  const pitch = 1 + random() * (metal ? 0.024 : 0.009) + (e.vel - 0.75) * (snare ? 0.044 : 0.018);
  const attack = (0.82 + 0.16 * e.vel) * (1 + 0.07 * random());
  const release = Math.min(rate * 0.036, length / 3);
  const scale = kick
    ? 1.09
    : snare
      ? 1.27
      : hat
        ? 1.55
        : kind === "ride"
          ? 0.91
          : kind === "crash"
            ? 0.81
            : 1;
  const tone = kick ? 81 + kit.body * 3 : snare ? 188 + random() * 7 : hat ? 6790 + random() * 540 : 4600;
  const snap = snare ? 0.12 + 0.029 * kit.wire : kick ? 0.136 : hat ? 0.082 : 0.062;
  const life = snare ? 0.119 + kit.release * 0.021 : kick ? 0.062 : hat ? 0.039 + e.hold * 0.17 : 0.102;
  const fall = Math.exp(-1 / (life * rate)),
    edge = Math.exp(-1 / ((metal ? 0.008 : 0.005) * rate));
  // The bass drum excites a short, quiet wire response on the snare.
  // Its strength follows the shell and the beater, including soft hits.
  const coupling = kick ? (0.071 + kit.wire * 0.016) * e.vel : 0;
  const speed = (tau * tone) / rate;
  let r = 1,
    head = 1,
    pos = 0,
    lo = 0,
    hi = 0,
    v = 0,
    wire = 0,
    body = 0;
  const hard = ghost ? 0.2 : hat ? 0.49 + e.vel * 0.47 : 0.74 + e.vel * 0.19;
  for (let i = 0; i < length && pos < f.length - 1; i++) {
    const j = Math.floor(pos);
    const sample = f[j] + (f[j + 1] - f[j]) * (pos - j);
    const a = random();
    lo += 0.145 * (a - lo);
    hi += 0.57 * (a - hi);
    const strike = snap * (hi - lo) * head * 2.3;
    const phase = i * speed * (1 + 0.083 * head);
    const shell = kick
      ? 0.163 * Math.sin(phase) + 0.087 * Math.sin(phase * 1.821)
      : snare
        ? 0.164 * Math.sin(phase) + 0.084 * Math.sin(phase * 1.432) + 0.051 * Math.sin(phase * 2.16)
        : metal
          ? 0.031 * Math.sin(phase) + 0.027 * Math.sin(phase * 0.741) + 0.02 * Math.sin(phase * 1.384)
          : 0;
    // The snares chatter as the head moves. The two hi-hat plates close
    // faster under the pedal. Give each stroke a fresh, bounded excitation.
    wire += 0.32 * (a - wire);
    const noise = snare
      ? (hi - lo) * (0.34 + 0.22 * Math.abs(Math.sin(phase * 0.53)))
      : metal
        ? 0.48 * (a - wire)
        : 0;
    const tail = snare
      ? snap * noise * 2.25
      : metal
        ? snap * noise * 1.04
        : coupling * Math.min(1, i / 92) * (hi - lo) * (0.24 + Math.abs(shell) * 3.7);
    const send = (strike + (shell + tail) * r) * Math.min(1, i / 10);
    v += hard * (sample * (kick ? 0.77 : snare ? 0.87 : 0.91) + send - v);
    body += 0.158 * (v - body);
    const value = kick ? 0.64 * v + 0.366 * body : v;
    w[start + i] += value * e.vel * scale * attack * Math.min(1, (length - i) / release);
    pos += pitch * (1 + head * 0.016);
    head *= edge;
    r *= fall;
  }
}
