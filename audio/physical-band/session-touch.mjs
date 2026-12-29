// On-device sketches only. Both sides use exactly the same 32 kHz score
// render. All three players keep their own reflections and silences.
const clamp = (v) => Math.max(0, Math.min(1, v));
function ease(u) {
  const v = clamp(u);
  return v * v * (3 - 2 * v);
}

function response(events, part, dub, count) {
  const size = Math.ceil(count / 32);
  const level = new Float32Array(size);
  const colour = new Float32Array(size);
  const hits = events.filter((e) => e.part === part);
  let last = -1;
  for (const [j, e] of hits.entries()) {
    const start = Math.max(0, Math.round(1000 * e.at));
    const v = e.vel;
    if (part === "drums") {
      const hat = e.key === "hat";
      const soft = e.key === "snare-soft";
      const snare = soft || e.key === "snare";
      const kick = e.key === "kick";
      const closing = hat ? hits.slice(j + 1).find((h) => h.key === "hat") : null;
      const gap = closing ? (closing.at - e.at) * 1000 : 420;
      const ring = hat ? Math.min(222, gap) : snare ? 147 : kick ? 104 : 257;
      for (let i = 0; i < ring && start + i < size; i++) {
        const tail = Math.exp(-i / (0.42 * ring)) * (1 - ease(i / ring));
        if (hat) {
          const foot = ease((i + 32 - gap) / 32);
          colour[start + i] += (2.7 * (v - 0.62) - 0.78 * Math.exp(-i / 11) - foot) * tail;
        } else if (snare) {
          level[start + i] += (soft ? 0.95 : -0.57 + 1.75 * ease(i / 23)) * tail;
          colour[start + i] += (-1.4 + 3.6 * v * ease(i / 27)) * tail;
        } else if (kick) {
          level[start + i] += (v - 0.84) * 4.5 * tail;
        } else colour[start + i] -= 0.67 * tail;
      }
      continue;
    }
    // Keep a chord under one hand, with no extra pick attack per string.
    if (part === "guitar" && start - last < 34) continue;
    last = start;
    const length = Math.max(24, e.hold * 1000);
    const linked = e.tech === "link";
    const stop = ["dead", "palm", "scratch", "chop"].includes(e.tech);
    const repeat = j > 0 && hits[j - 1].key === e.key;
    const hand = j % 2 ? 1 : -1;
    for (let i = 0; i < length + 24 && start + i < size; i++) {
      const gate = 1 - ease((i - length) / 24);
      const lift = ease((i / length - 0.35) / 0.64);
      if (part === "bass") {
        const pressure = (linked ? 0.42 : 2.3 + 0.47 * hand) * Math.exp(-i / (dub ? 51 : 36));
        const release = linked ? 1.3 : stop ? 5.8 : repeat ? 4.9 : 3.65;
        level[start + i] = gate * ((v - 0.79) * 7.5 + pressure - release * lift);
        colour[start + i] = gate * (4.3 * (v - 0.79) - 1.85 * lift + hand * 0.89);
      } else {
        const dry = stop ? (dub ? 2.35 : 1.35) : 0.61;
        level[start + i] = gate * ((v - 0.73) * 4.8 - dry * Math.exp(-i / 16) + 1.2 * ease(i / 75));
        colour[start + i] = gate * (3.5 * (v - 0.74) - dry * (0.61 + lift));
      }
    }
  }
  for (let j = 0; j < size; j++) {
    level[j] = 10 ** (level[j] / 20);
    colour[j] = 10 ** (colour[j] / 20);
  }
  return { level, colour };
}

// Match both channels together. A high-pass and a gentle presence shelf
// keep sub-bass from determining the comparison level on small speakers.
function weight(wave) {
  let sub = 0, mid = 0, energy = 0;
  for (let i = 0; i < wave.length; i++) {
    sub += 0.008 * (wave[i] - sub);
    const x = wave[i] - sub;
    mid += 0.285 * (x - mid);
    const z = x + 0.57 * (x - mid);
    energy += z * z;
  }
  return energy;
}

export function touch(lanes, part, events, style) {
  const bass = part === "bass", guitar = part === "guitar";
  const { level, colour } = response(events, part, style === "dub", lanes[0].length);
  const tilt = bass ? 0.71 : guitar ? 0.81 : 0.986;
  const split = bass ? 0.112 : guitar ? 0.325 : 0.516;
  const width = guitar ? 0.74 : 0.81;
  let before = 0, after = 0, peak = 0;
  const output = lanes.map((w, channel) => {
    const y = new Float32Array(w.length);
    let body = 0, amp = 1, edge = 1;
    for (let i = 0; i < w.length; i++) {
      const centre = bass ? w[i] : (w[i] + lanes[1 - channel][i]) * 0.5;
      const x = centre + width * (w[i] - centre);
      amp += 0.009 * (level[i >> 5] - amp);
      edge += 0.006 * (colour[i >> 5] - edge);
      body += split * (x - body);
      let signal = body + tilt * edge * (x - body);
      if (guitar) signal = 0.74 * signal + 0.26 * Math.tanh(5.35 * signal) / 4.8;
      if (!guitar && !bass && i >= 1184) signal += 0.079 * w[i - 677] - 0.053 * w[i - 1184];
      y[i] = amp * signal * Math.min(1, (w.length - i) / 544);
      peak = Math.max(peak, Math.abs(y[i]));
    }
    before += weight(w);
    after += weight(y);
    return y;
  });
  const trim = Math.min(Math.sqrt(before / Math.max(after, 1e-16)), 0.91 / Math.max(peak, 1e-9));
  for (const w of output) for (let i = 0; i < w.length; i++) w[i] *= trim;
  return output;
}
