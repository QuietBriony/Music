// One fractional-delay loop per string. No sampled attacks. A displaced
// string is read through a pickup comb. The fretting hand damps the loop.
const rate = 32000,
  tau = Math.PI * 2;
export function pluck(w, e, seed) {
  const low = e.part === "bass",
    lead = e.tech === "lead",
    mute = e.tech === "palm" || e.tech === "dead";
  const brush = e.tech === "scratch",
    chop = e.tech === "chop";
  let state = (Math.imul(seed, 0x9e3779b1) ^ 0x73bf07b5) >>> 0;
  const noise = () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return state / 2147483648;
  };
  const start = Math.round(e.at * rate),
    n = Math.min(w.length - start, Math.floor(rate * e.hold));
  const f = 440 * 2 ** ((e.key - 69) / 12);
  const period = rate / f;
  const pick = (low ? 0.18 : lead ? 0.089 : 0.115) + 0.038 * noise();
  const pickup = (low ? 0.217 : 0.144) + 0.011 * noise();
  const p = Math.max(2, Math.floor(period * pick)),
    q = Math.max(2, Math.floor(period * pickup));
  const line = new Float32Array(2048),
    mask = 2047;
  const decay = brush ? 0.014 : mute ? (low ? 0.054 : 0.075) : chop ? 0.119 : low ? 0.41 : lead ? 0.64 : 0.39;
  const damping = brush ? 0.235 : mute ? 0.187 : low ? 0.135 : 0.042;
  // The same hand that leans into an accent lets it ring a little longer.
  // Keep the written end intact so a rest or a choke still cuts through.
  const pressure = Math.max(-0.5, Math.min(0.35, e.vel - 0.76));
  const grip = low ? 1 + 0.58 * pressure : mute || chop ? 0.94 + 0.39 * pressure : 1;
  const sustain = Math.exp(-1 / (f * decay * grip));
  const amp = (low ? 0.181 * (1 + 0.82 * pressure) : lead ? 0.115 : 0.075) * e.vel;
  const tension = (low ? 0.018 : 0.022) * e.vel * (1 + 0.38 * noise());
  const offset = (low ? 0.0016 : 0.0032) * noise();
  const speed = (tau * (5.7 + 0.83 * noise())) / rate;
  const end = Math.min(
    Math.round((low ? 0.046 - 0.036 * pressure : mute || chop ? 0.014 : 0.029) * rate),
    Math.floor(0.33 * n),
  );
  const bend = Math.min(n * 0.51, rate * (low ? 0.054 : 0.076));
  const vibrato = lead ? 0.012 : low ? 0.00086 : 0.00194;
  const loosen = (chop ? 0.031 : mute ? 0.015 : 0.0067) * (1 + 0.55 * noise());
  const slip = low ? 0.084 : mute ? 0.057 : 0.043;
  const fall = Math.exp(-1 / (rate * (low ? 0.025 : 0.014)));
  const life = Math.exp(-1 / (rate * (low ? 0.027 : 0.019)));
  const tilt = low ? 0.181 + 0.13 * pressure : mute ? 0.39 : 0.54;
  // A stable all-pass section makes high modes arrive a little earlier.
  // Compensate its low-frequency group delay to keep the note in tune.
  const dispersion = low ? 0.83 + 0.032 * noise() : 0.694 + 0.067 * noise();
  const compensation = (1 + dispersion) / (1 - dispersion);
  let history = 0,
    phase = 0,
    previous = 0;
  const beat = 1 + 0.0062 * noise();
  let shift = tension,
    contact = 1,
    last = 0,
    filter = 0,
    pickTone = 0,
    rattle = 0,
    tap = 0;
  const stroke = seed % 2 ? 1 : -1;
  // Two travelling velocity steps at the pick point, with smoothed edges.
  const up = Math.max(3, Math.round(rate * (low ? 0.00064 : 0.00019)));
  const height = Math.min(1.7, 0.17 / pick);
  for (let i = 0; i < n; i++) {
    const at = i & mask;
    const release = Math.max(0, 1 - (n - i) / end);
    const change =
      offset +
      shift +
      vibrato * Math.sin(i * speed) * Math.min(1, Math.max(0, (i - 2900) / 4800)) -
      loosen * release ** 2;
    const ratio = e.bend && i < bend ? 2 ** ((-e.bend * (1 - i / bend) ** 2) / 12) : 1;
    const distance = (period * ratio) / (1 + change) - compensation;
    const delay = Math.floor(distance),
      fraction = distance - delay;
    const j = i - delay;
    const u = line[j & mask],
      v = line[(j - 1) & mask];
    const a = u + damping * (line[(j + 1) & mask] + v - 2 * u);
    const b = v + damping * (u + line[(j - 2) & mask] - 2 * v);
    const input = (a + fraction * (b - a)) * sustain;
    const returning = history + dispersion * (phase - input);
    history = input;
    phase = returning;
    const initial =
      i < period
        ? (i < p ? height : (-height * p) / (period - p)) *
          (0.84 + 0.16 * Math.cos((i * tau * beat) / period))
        : 0;
    const x = noise();
    last += 0.462 * (x - last);
    pickTone += 0.056 * (last - pickTone);
    const grit = last - pickTone;
    const hit = (brush ? 1.2 : low ? 0.56 : 0.41) * contact * grit;
    // Relative velocity against a fret injects a very short, imperfect buzz.
    const slap = Math.max(0, Math.abs(returning) - (0.71 + 0.32 * (1 - e.vel)));
    rattle += 0.34 * (slap - rattle);
    const excitation = initial * (brush ? 0.066 : 1) + hit * 0.55;
    tap += (excitation - tap) / up;
    const z = Math.max(-2, Math.min(2, returning * (1 - release * 0.48) + tap));
    line[at] = z;
    const y =
      0.8 * z -
      0.59 * line[(i - q) & mask] +
      0.39 * line[(i - 2 * q) & mask] -
      0.18 * line[(i - 4 * q) & mask];
    filter += tilt * (y - filter);
    const click =
      (grit * (slip * contact + (low ? 0.016 : 0.009) * Math.sin(Math.PI * release)) +
        0.032 * (slap - rattle)) *
      e.vel;
    const stop = 1 - release * release * (3 - 2 * release);
    w[start + i] +=
      (stroke * amp * (filter + 0.58 * (filter - previous)) + click) * stop * Math.min(1, i / 8);
    previous = filter;
    contact *= fall;
    shift *= life;
  }
}
