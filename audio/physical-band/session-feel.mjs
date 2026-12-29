// Use the measured attack positions, never the notes of the reference.
// These robust summaries deliberately discard phrase order. A missed kick
// or a silent guitar channel must not pull an entire performance off time.
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
function quantile(a, q, fallback = 0) {
  if (!a.length) return fallback;
  const i = q * (a.length - 1),
    j = Math.floor(i);
  const z = a.slice().sort((x, y) => x - y);
  return z[j] + ((z[j + 1] ?? z[j]) - z[j]) * (i - j);
}

function relation(from, to, prior) {
  let index = 0;
  const hits = [];
  for (const [ms, velocity] of from) {
    while (index + 1 < to.length && Math.abs(to[index + 1][0] - ms) < Math.abs(to[index][0] - ms)) index++;
    const next = to[index];
    if (!next || Math.abs(next[0] - ms) > 45) continue;
    hits.push([next[0] - ms, velocity]);
    index++; // One string onset cannot answer two different kicks.
  }
  const diff = hits.map((row) => row[0]),
    mid = quantile(diff, 0.5, prior);
  const strong = quantile(
    hits.map((row) => row[1]),
    0.5,
  );
  const accent = quantile(
    hits.filter((row) => row[1] > strong).map((row) => row[0]),
    0.5,
    mid,
  );
  const weight = clamp((diff.length - 4) / 38, 0, 1);
  const spread = (quantile(diff, 0.8) - quantile(diff, 0.2)) / 2;
  return {
    count: hits.length,
    bias: prior + weight * (clamp(mid, -14, 16) - prior),
    width: 9 + weight * (clamp(spread, 5, 25) - 9),
    accent: weight * clamp(accent - mid, -6, 6),
  };
}

function touch(rows, bass) {
  const pressures = rows.map((row) => row[0]).filter((p) => p >= 60 && p <= 120);
  // 1400 is a censored bass measurement. 0 means the end was unknown.
  const tails = rows.map((row) => row[1]).filter((t) => t >= 56 && t < (bass ? 1400 : 850));
  // Bass tails start at the written release; guitar releases start at
  // the attack. Most bass tails hit the 80 ms measurement floor.
  // Include the upper quartile and shrink sparse observations.
  const typical = bass ? 110 : 164;
  const span = 0.43 * quantile(tails, 0.5, typical) + 0.57 * quantile(tails, 0.75, typical);
  const weight = tails.length / (tails.length + 16);
  return {
    force: clamp((quantile(pressures, 0.82, 96) - quantile(pressures, 0.18, 72)) / 24, 0.55, 1.45),
    length: 1 + weight * clamp(span / typical - 1, -0.3, 0.32),
  };
}

export function players(groove, chart) {
  const rests = new Set((chart?.ensemble_refinement?.bass_rests ?? []).map((row) => row[0]));
  function hand(name) {
    const part = chart?.[name + "_line"];
    if (!part || !(part.bpm_fit > 0) || !Array.isArray(part.events)) return [];
    const step = 15000 / part.bpm_fit;
    return part.events
      .flatMap(([bar, cell, , , v], i) =>
        v >= 0.35 && !(name === "bass" && rests.has(i)) ? [[(bar * 16 + cell) * step, v]] : [],
      )
      .sort((a, b) => a[0] - b[0]);
  }
  const kick = groove.drums.filter((row) => row[1] === 0 && row[2] > 46).map((row) => [row[0], row[2]]);
  const bass = hand("bass"),
    guitar = hand("guitar");
  const beats = groove.beats_ms;
  const periods = beats.slice(1).map((t, i) => t - beats[i]);
  const middle = quantile(periods, 0.5, 500);
  const drift = (quantile(periods, 0.8, middle) - quantile(periods, 0.2, middle)) / (2 * middle);
  return {
    bass: { ...relation(kick, bass, 4), ...touch(groove.bass_touch ?? [], true) },
    guitar: { ...relation(kick, guitar, 3), ...touch(groove.guitar_touch ?? [], false) },
    answer: relation(bass, guitar, 0),
    drift: clamp(drift, 0.008, 0.034),
  };
}

// A single moving beat for the three players. Return to tempo every four
// bars so the score stays exactly the same length, including at a loop.
export function breath(rand, step, drift) {
  const pulse = [0];
  for (let phrase = 0; phrase < 8; phrase++) {
    const curve = [];
    let carry = 0;
    for (let i = 0; i < 16; i++) {
      carry = carry * 0.47 + rand() * 0.83;
      curve.push(carry + 0.43 * Math.cos(((i + phrase) * Math.PI) / 8));
    }
    const mean = curve.reduce((a, b) => a + b, 0) / 16;
    for (const x of curve) pulse.push(clamp(pulse.at(-1) + (x - mean) * drift * step * 4, -0.032, 0.032));
    // Constrain the whole curve smoothly even if an excursion was clipped.
    const end = pulse.at(-1);
    for (let i = 1; i <= 16; i++) pulse[phrase * 16 + i] -= (end * i) / 16;
  }
  return (cell) => {
    const i = Math.floor(cell / 4),
      w = (cell % 4) * 0.25;
    return pulse[i] * (1 - w) + (pulse[i + 1] ?? 0) * w;
  };
}

export function response(relation, rand, carry, strong) {
  const d = relation.bias + (strong ? relation.accent : 0);
  return 0.001 * clamp(d * 0.74 + relation.width * (0.53 * carry + 1.46 * rand()), -29, 31);
}
