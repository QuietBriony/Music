import { sourceFor } from "./session-source.mjs?v=6";
import { createMixer } from "./session-mixer.mjs?v=5";

const stride = 6,
  join = 0.12;
export function buffers(context, chunk) {
  const result = {};
  for (const [key, lanes] of Object.entries(chunk.channels)) {
    const rate = key === "ai-voice" && chunk.rate === 44100 ? 22050 : chunk.rate;
    const b = context.createBuffer(lanes.length, lanes[0].length, rate);
    lanes.forEach((x, i) => b.copyToChannel(x, i));
    result[key] = b;
  }
  if (chunk.premix) result.premix = chunk.premix;
  return { tracks: result, lead: chunk.lead || 0, offset: chunk.offset || 0 };
}

// All versions share the same AudioContext clock. Source gains can change
// between two scheduled beats without stopping or seeking any player.
export function schedule(context, graph, block, { at, from, length, fadeIn, fadeOut, whole }, sources) {
  for (const [key, buf] of Object.entries(block.tracks)) {
    let offset = key === "premix" ? from + block.offset : whole ? from : block.lead;
    const delay = Math.max(0, -offset);
    offset = Math.max(0, offset);
    if (offset >= buf.duration) continue;
    const src = context.createBufferSource(),
      g = context.createGain();
    src.buffer = buf;
    src.connect(g);
    g.connect(graph.inputs[key]);
    const f = Math.min(fadeIn, length * 0.4),
      tail = Math.min(fadeOut, length * 0.4);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(1, at + f);
    g.gain.setValueAtTime(1, at + length - tail);
    g.gain.linearRampToValueAtTime(0, at + length);
    src.onended = () => {
      sources.delete(src);
      src.disconnect();
      g.disconnect();
    };
    sources.add(src);
    src.start(at + delay, offset, Math.max(0.001, length - delay));
  }
}

export function createPlayer({ song, mix, context, notify, reader = sourceFor }) {
  let readerPromise,
    controller,
    ready = false,
    graph;
  let position = 0,
    state = "idle",
    serial = 0,
    loop = null,
    excerpt = null,
    timer,
    clock;
  const decoded = new Map();
  const sources = new Set();
  let disposed = false;

  function now() {
    if (state !== "playing") return position;
    const t = clock.offset + Math.max(0, context.currentTime - clock.at);
    if (loop && t >= loop.end) return loop.start + ((t - loop.end) % (loop.end - loop.start));
    return Math.min(excerpt?.end ?? song.seconds, t);
  }
  function report(text = "") {
    if (!disposed) notify({ state, position: now(), loop, text });
  }
  function release() {
    controller?.abort();
    controller = null;
    readerPromise = null;
    ready = false;
    decoded.clear();
  }
  function pause(next = "paused") {
    position = now();
    state = next;
    serial++;
    clearTimeout(timer);
    graph?.close();
    graph = null;
    for (const src of sources) {
      try {
        src.stop(context.currentTime + 0.048);
      } catch {}
    }
    sources.clear();
    if (!ready) release();
    report();
  }
  function fail(id, reason) {
    if (id !== serial) return;
    pause("error");
    release();
    report(reason);
  }
  async function start() {
    if (disposed) return;
    if (position >= (excerpt?.end ?? song.seconds) - 0.03) position = excerpt?.start ?? 0;
    if (loop && (position < loop.start || position > loop.end - 0.03)) position = loop.start;
    const id = ++serial;
    state = "loading";
    report();
    const current = () => id === serial && !disposed;
    try {
      await context.resume();
      if (!current()) return;
      if (!readerPromise) {
        controller = new AbortController();
        readerPromise = reader(song, controller.signal, (p) => {
          if (!disposed && state === "loading" && controller && !controller.signal.aborted)
            report("曲を準備中　" + Math.round(p * 100) + "%");
        });
      }
      const read = await readerPromise;
      if (!current()) return;
      ready = true;
      graph = createMixer(context, song, mix);
      let nextAt = 0,
        from = position,
        first = true,
        fadeIn = 0.012;
      const end = loop?.end ?? excerpt?.end ?? song.seconds;
      async function plan() {
        if (!current()) return;
        try {
          if (nextAt && nextAt - context.currentTime > 7.6) {
            timer = setTimeout(plan, 280);
            return;
          }
          const remaining = end - from;
          if (remaining <= 0.00001 && !loop) {
            if (now() >= end - 0.001) {
              pause("ended");
              position = end;
              report();
            } else timer = setTimeout(plan, 100);
            return;
          }
          const last = song.score || remaining <= stride + join + 0.01;
          const length = last ? remaining : stride + join;
          const key = song.score ? "score" : from.toFixed(5) + ":" + length.toFixed(5);
          let block = decoded.get(key);
          if (!block) {
            const chunk = await read(from, from + length);
            if (!current()) return;
            block = buffers(context, chunk);
            decoded.set(key, block);
            // The sketch now lives in AudioBuffers for the rest of this
            // reader's lifetime. Avoid retaining a second full paired copy.
            if (song.score && song.paired) chunk.channels = null;
            if (decoded.size > 2) decoded.delete(decoded.keys().next().value);
          }
          if (!current()) return;
          if (first) {
            nextAt = context.currentTime + 0.082;
            clock = { at: nextAt, offset: position };
            state = "playing";
            report();
            first = false;
          }
          if (nextAt < context.currentTime + 0.003) {
            fail(id, "先読みが間に合いませんでした。再生で続きから再開できます。");
            return;
          }
          schedule(
            context,
            graph,
            block,
            { at: nextAt, from, length, fadeIn, fadeOut: last ? 0.018 : join, whole: !!song.score },
            sources,
          );
          from = last ? (loop?.start ?? end) : from + stride;
          nextAt += last ? length : stride;
          fadeIn = last ? 0.014 : join;
          timer = setTimeout(plan, 0);
        } catch {
          fail(id, "音を準備できませんでした。曲のデータまたは接続を確認し、再生を押してください。");
        }
      }
      await plan();
    } catch {
      fail(id, "読み込めませんでした。接続やブラウザの音声対応を確認し、もう一度再生してください。");
    }
  }
  function seek(t) {
    if (!Number.isFinite(t) || disposed) return;
    const play = state === "playing" || state === "loading";
    pause();
    if (excerpt) loop = excerpt = null;
    position = Math.max(0, Math.min(t, song.seconds));
    if (loop && (position < loop.start || position >= loop.end)) loop = null;
    report();
    if (play && position < song.seconds - 0.03) return start();
  }
  function repeat() {
    const play = state === "playing" || state === "loading";
    pause();
    excerpt = null;
    if (loop) loop = null;
    else {
      position = Math.min(position, Math.max(0, song.seconds - 12));
      loop = { start: position, end: Math.min(song.seconds, position + 12) };
    }
    report();
    if (play) return start();
  }
  return {
    now,
    repeat,
    // Select a bounded phrase without starting audio. The normal seek and
    // repeat controls always return to the whole track.
    cueExcerpt({ start, end }, repeat = false) {
      if (disposed || !Number.isFinite(start) || !Number.isFinite(end) ||
          start < 0 || end > song.seconds || end - start < 0.25) return false;
      pause();
      position = start;
      excerpt = { start, end };
      loop = repeat ? excerpt : null;
      report();
      return true;
    },
    seek,
    pause,
    get canExport() {
      return !!song.score && !song.audio && !song.privateSong && decoded.has("score");
    },
    backing: () => exportSketch(song, mix, decoded.get("score")),
    toggle: () => (state === "playing" || state === "loading" ? pause() : start()),
    set: (next) => {
      mix = next;
      graph?.update(mix);
    },
    close: () => {
      disposed = true;
      pause();
      release();
    },
    get state() {
      return state;
    },
  };
}
// Export is available only for a freshly generated trio. No decoded song,
// separated take or imported recording may enter this offline graph.
export function stereoWave(buffer) {
  const n = buffer.length,
    a = buffer.getChannelData(0),
    b = buffer.getChannelData(1);
  const out = new DataView(new ArrayBuffer(44 + n * 4));
  const label = (offset, s) => {
    for (let i = 0; i < s.length; i++) out.setUint8(offset + i, s.charCodeAt(i));
  };
  const u32 = (i, v) => out.setUint32(i, v, true);
  label(0, "RIFF");
  u32(4, n * 4 + 36);
  label(8, "WAVEfmt ");
  u32(16, 16);
  out.setUint16(20, 1, true);
  out.setUint16(22, 2, true);
  u32(24, buffer.sampleRate);
  u32(28, buffer.sampleRate * 4);
  out.setUint16(32, 4, true);
  out.setUint16(34, 16, true);
  label(36, "data");
  u32(40, n * 4);
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(a[i]), Math.abs(b[i]));
  if (!Number.isFinite(peak) || peak < 1e-6) throw new Error("Silent backing");
  const gain = 32767 * Math.min(1, 0.93 / peak);
  for (let i = 0; i < n; i++) {
    const fade = Math.min(1, (n - i) / (buffer.sampleRate * 0.035));
    out.setInt16(44 + 4 * i, Math.round(a[i] * gain * fade), true);
    out.setInt16(46 + 4 * i, Math.round(b[i] * gain * fade), true);
  }
  return new Blob([out], { type: "audio/wav" });
}

async function exportSketch(song, mix, block) {
  if (
    !song.score ||
    song.audio ||
    song.privateSong ||
    !block ||
    Object.keys(block.tracks).sort().join(" ") !==
      (song.paired ? "ai-bass ai-drums ai-guitar base-bass base-drums base-guitar" : "ai-bass ai-drums ai-guitar")
  )
    throw new Error("Unavailable");
  const rate = 32000;
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const tail = mix.view === "mix" && mix.dub > 0 ? 3 : 0.24;
  const ctx = new Offline(2, Math.ceil((song.seconds + tail) * rate), rate);
  const graph = createMixer(ctx, song, { ...mix, volume: 1 });
  try {
    schedule(
      ctx,
      graph,
      block,
      { at: 0, from: 0, length: song.seconds, fadeIn: 0.01, fadeOut: 0.02, whole: true },
      new Set(),
    );
    return stereoWave(await ctx.startRendering());
  } finally {
    graph.close();
  }
}
