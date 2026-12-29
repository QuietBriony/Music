import { loadPackTrack, loadTakes, readTone, parts, withVoice } from "./session-media.mjs?v=5";

// Small playback settings for the seven public songs. Time zero is the
// separated-track clock. The premix leads by 1,203 frames at 48 kHz.
export const catalog = [
  ["tabasco", "TABASCO", 44.722, 136, 31.3, -6.72, -7.05, [-5.9, -5.9, -5.9]],
  ["hey", "Hey", 304.927, 123, 72, -5.05, -5.28, [-4.18, -4.18, -4.18, -4.18]],
  ["i-got-a-feeling", "I got a feeling", 368.718, 117, 96.56, -6.67, -6.88, [-5.88, -5.88, -5.88, -5.88]],
  ["under-the-moon", "Under the Moon", 313.313, 161, 172, -4.35, -4.46, [-2.87, -2.78, -3.9, -2.62]],
  ["electric-sheep", "Electric Sheep", 150.073, 129, 66, -7.47, -7.63, [-5.77, -5.78, -5.46]],
  ["human-fly", "Human Fly", 239.491, 117, 67.07, -7.19, -7.31, [-6.33, -6.33, -6.33, -6.33]],
  ["sister", "Sister", 281.287, 117, 63.42, -6.17, -6.21, [-5.3, -5.3, -5.3, -5.3]],
].map(([id, title, seconds, bpm, cue, original, master, trims]) => ({
  id,
  title,
  seconds,
  bpm,
  cue,
  original,
  master,
  trims,
  parts: trims.length === 3 ? parts : withVoice,
}));

function compute(signal) {
  const worker = new Worker(new URL("./session-worker.mjs?v=4", import.meta.url), { type: "module" });
  let serial = 0,
    stopped = false;
  const pending = new Map();
  const cancel = () => {
    stopped = true;
    worker.terminate();
    for (const job of pending.values()) {
      clearTimeout(job.timeout);
      job.reject(new Error("Worker stopped"));
    }
    pending.clear();
  };
  signal.addEventListener("abort", cancel, { once: true });
  worker.onerror = worker.onmessageerror = cancel;
  worker.onmessage = ({ data }) => {
    const job = pending.get(data.id);
    if (!job) return;
    pending.delete(data.id);
    clearTimeout(job.timeout);
    if (data.error) job.reject(new Error("Cannot render"));
    else job.resolve(data);
  };
  return (input, transfer = []) =>
    new Promise((resolve, reject) => {
      signal.throwIfAborted();
      if (stopped) throw new Error("Renderer unavailable");
      const id = ++serial;
      pending.set(id, { resolve, reject, timeout: setTimeout(cancel, 60000) });
      try {
        worker.postMessage({ id, ...input }, transfer);
      } catch {
        cancel();
      }
    });
}

// Verify the codec time origin once with a short, downsampled comparison.
// AAC priming can be handled differently by different system decoders.
export function locateMix(premix, layers, start) {
  const data = premix.getChannelData(0),
    waves = Object.values(layers);
  const sampleRate = premix.sampleRate;
  const known = -1203 / 48000;
  const n = waves[0].length;
  if (n < 22050) return known;
  const positions = [],
    values = [];
  for (let i = 0; i < n; i += 83) {
    const j = Math.round((start + i / 44100) * sampleRate);
    if (j < 0.1 * sampleRate || j > data.length - 0.1 * sampleRate) continue;
    positions.push(j);
    values.push(waves.reduce((a, x) => a + x[i], 0));
  }
  const signal = values.reduce((a, v) => a + v * v, 0);
  if (signal < 0.001) return known;
  let best = -Infinity,
    lag = 0;
  const scan = (a, b, inc) => {
    for (let d = a; d <= b; d += inc) {
      let dot = 0,
        norm = 0;
      for (let j = 0; j < positions.length; j++) {
        const y = data[positions[j] + d];
        dot += y * values[j];
        norm += y * y;
      }
      const score = dot / Math.sqrt(signal * norm + 1e-16);
      if (score > best) {
        best = score;
        lag = d;
      }
    }
  };
  scan(-Math.round(0.08 * sampleRate), Math.round(0.08 * sampleRate), 4);
  scan(lag - 5, lag + 5, 1);
  return best > 0.46 ? lag / sampleRate : known;
}

export async function sourceFor(song, signal, progress, { aiOnly = false } = {}) {
  signal.throwIfAborted();
  if (song.audio) return loadPackTrack(song, signal);
  const run = compute(signal);
  if (song.score) {
    const basis = catalog.find((s) => s.id === song.basis);
    if (!basis) throw new Error("Missing timing");
    async function get(path) {
      const response = await fetch(new URL("../../presets/" + path, import.meta.url), { signal });
      if (!response.ok) throw new Error("No score");
      return response.json();
    }
    const [groove, kit, reference, chart] = await Promise.all([
      get("arcb-groove/" + basis.id + ".json"),
      get("sample-kits/tabasco/" + basis.id + "/summary.json").catch(() => null),
      readTone(basis, signal),
      get("drum-frames-tabasco-" + basis.id + ".json").catch(() => null),
    ]);
    const take = await run(
      { score: { ...song.score, paired: song.paired === true }, groove, kit, reference, chart },
      Object.values(reference).map((x) => x.buffer),
    );
    return async () => take;
  }
  if (!catalog.some((s) => s.id === song.id)) throw new Error("Unknown song");
  const takes = await loadTakes(song, signal, progress, aiOnly);
  let offset;
  return async (start, end) => {
    // A short run-in lets drum envelopes and the voice analysis settle.
    const from = Math.max(0, start - 0.18);
    const layers = await takes.read(from, end);
    if (!aiOnly) offset ??= locateMix(takes.original, layers, from);
    const result = await run(
      { layers, trims: song.trims },
      Object.values(layers).map((x) => x.buffer),
    );
    result.lead = start - from;
    if (aiOnly) {
      for (const key of Object.keys(result.channels)) {
        if (!key.startsWith("ai-")) delete result.channels[key];
      }
    } else {
      result.premix = takes.original;
      result.offset = offset;
    }
    return result;
  };
}
