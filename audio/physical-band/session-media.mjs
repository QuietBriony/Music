// Local audio only. A session contains bounded constant-rate MPEG frames.
// No command, markup, lyric, URL or remotely resolved file is accepted.
const magic = "BRMIX01\n";
const sizeLimit = 160 * 1024 * 1024;
const kbps = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const samples = 1152,
  padding = 1105;
const names = { drums: "drums", bass: "bass", guitar: "other", voice: "vocals" };
export const parts = ["drums", "bass", "guitar"];
export const withVoice = [...parts, "voice"];
export const versions = ["original", "master", "hybrid", "ai"];
const check = (ok) => {
  if (!ok) throw new Error("Invalid session audio");
};
export const gain = (value) => 10 ** (value / 20);

function alignedFrames(bytes, rate, fixedRate) {
  const header = (n) => bytes[n] === 255 && bytes[n + 1] === 251;
  let i = 0;
  if (bytes[0] === 73 && bytes[1] === 68 && bytes[2] === 51) {
    i = 10 + bytes.slice(6, 10).reduce((size, b) => size * 128 + b, 0);
  }
  const start = i;
  const positions = [];
  while (i < bytes.length) {
    check(header(i));
    const b = bytes[i + 2],
      speed = kbps[b >> 4];
    check(!!speed && (!fixedRate || speed === fixedRate) && [44100, 48000][(b >> 2) & 3] === rate);
    // Public stems have a leading tag frame. It is not part of the waveform.
    if (i !== start || !["Info", "Xing"].includes(String.fromCharCode(...bytes.subarray(i + 36, i + 40))))
      positions.push(i);
    i += Math.floor((144000 * speed) / rate) + ((b >> 1) & 1);
  }
  check(i === bytes.length && positions.length > 3);
  positions.push(i);
  return positions;
}

// Decode a reservoir prefix, then strip it at sample precision. The full
// decoded parts for a long song never have to coexist on a phone.
export function openStream(bytes, rate, speed = 0) {
  const pos = alignedFrames(bytes, rate, speed);
  const count = pos.length - 1;
  return {
    length: count * samples - padding,
    async read(decoder, start, end, stereo) {
      check(decoder.sampleRate === rate && Number.isInteger(start) && start >= 0 && end > start);
      const lo = Math.max(0, Math.floor((start + padding) / samples) - 16);
      const hi = Math.min(count, Math.ceil((end + padding) / samples) + 2);
      check(lo < hi);
      const buf = await decoder.decodeAudioData(bytes.slice(pos[lo], pos[hi]).buffer);
      const off = start + padding - lo * samples;
      const n = end - start;
      check(buf.sampleRate === rate && buf.length >= off + n - 128 && buf.numberOfChannels <= 2);
      const ac = buf.getChannelData(0),
        bc = buf.getChannelData(buf.numberOfChannels - 1);
      const a = new Float32Array(n);
      if (stereo) {
        const b = new Float32Array(n);
        a.set(ac.subarray(off, off + n));
        b.set(bc.subarray(off, off + n));
        return [a, b];
      }
      for (let i = 0; i < n && i + off < ac.length; i++) a[i] = (ac[off + i] + bc[off + i]) * 0.5;
      return [a];
    },
  };
}

async function digest(bytes) {
  const sum = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(sum, (b) => b.toString(16).padStart(2, "0")).join("");
}

export async function openPack(file, catalog, progress = () => {}) {
  check(file instanceof Blob && file.size >= 100 && file.size <= sizeLimit);
  const prefix = await file.slice(0, 12).arrayBuffer();
  check(new TextDecoder().decode(prefix.slice(0, 8)) === magic);
  const length = new DataView(prefix).getUint32(8, true);
  check(length > 0 && length <= 65536);
  let at = 12 + length;
  const data = JSON.parse(await file.slice(12, at).text());
  check(
    data.version === 1 && Array.isArray(data.tracks) && data.tracks.length > 0 && data.tracks.length <= 12,
  );
  const songs = new Map();
  for (const t of data.tracks) {
    const id = t.id;
    check(typeof id === "string" && !songs.has(id));
    const original = catalog.find((row) => row.id === id);
    const songParts = original?.parts ?? parts;
    check(
      original ||
        (/^new-[1-9][0-9]?$/.test(id) &&
          typeof t.title === "string" &&
          t.title.length > 0 &&
          t.title.length <= 70 &&
          !/[<>\x00-\x1F\u202a-\u202e\u2066-\u2069]/.test(t.title)),
    );
    check(Number.isInteger(t.frames) && t.frames >= 48000 && t.frames <= 48000 * 390);
    const seconds = t.frames / 48000;
    check(!original || Math.abs(original.seconds - seconds) < 0.004);
    check(
      Number.isFinite(t.cue) &&
        t.cue >= 0 &&
        t.cue < seconds &&
        Number.isFinite(t.bpm) &&
        t.bpm >= 50 &&
        t.bpm <= 220,
    );
    const expected = new Set(songParts.map((k) => "ai-" + k));
    // A paired local song has two performances on one clock. Recorded
    // catalogue tracks never accept replacement "base" or extra lanes.
    const paired = !original && data.edition === 4;
    check(paired ? t.compare === "B" : t.compare === undefined);
    if (paired) for (const k of songParts) expected.add("base-" + k);
    if (original) {
      for (const k of songParts) expected.add("take-" + k);
      for (const k of versions.slice(0, 3)) expected.add(k);
    }
    check(Array.isArray(t.audio) && t.audio.length === expected.size);
    const audio = new Map();
    for (const part of t.audio) {
      const { key, kbps: speed, bytes, sha256 } = part;
      check(expected.delete(key) && kbps.includes(speed) && speed >= 96 && speed <= 224);
      const n = bytes / (3 * speed);
      check(
        Number.isInteger(bytes) &&
          Number.isInteger(n) &&
          n * samples >= t.frames + padding &&
          n * samples < t.frames + padding + 2350 &&
          at + bytes <= file.size,
      );
      const blob = file.slice(at, at + bytes);
      const binary = new Uint8Array(await blob.arrayBuffer());
      check(sha256 === (await digest(binary)));
      check(alignedFrames(binary, 48000, speed).length === n + 1);
      audio.set(key, { blob, speed });
      at += bytes;
      progress(at / file.size);
    }
    songs.set(id, {
      id,
      seconds,
      edition: [2, 3, 4].includes(data.edition) ? "0" + data.edition : "01",
      paired,
      bpm: t.bpm,
      cue: t.cue,
      title: original?.title ?? t.title,
      parts: songParts,
      privateSong: !original,
      audio,
    });
  }
  check(at === file.size);
  return songs;
}

// Optional, explicitly requested device storage. No service-worker cache or
// sync. One atomic transaction replaces the previous file only on success.
export async function localPack(action, file) {
  const db = await new Promise((resolve, reject) => {
    const req = indexedDB.open("br-local-performance", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("local");
    let blocked = false;
    req.onblocked = () => {
      blocked = true;
      reject(new Error("Local storage blocked"));
    };
    req.onsuccess = () => (blocked ? req.result.close() : resolve(req.result));
    req.onerror = () => reject(req.error);
  });
  // Some WebKit stores accept ArrayBuffer but reject even tiny Blobs.
  // Queue every write synchronously so an incomplete file cannot replace
  // the previous one, even if a transaction fails halfway through.
  const span = 4 * 1024 * 1024;
  function transaction(chunks) {
    return new Promise((resolve, reject) => {
      const tx = db.transaction("local", action === "get" ? "readonly" : "readwrite");
      const store = tx.objectStore("local");
      let result;
      const fail = (err) => {
        reject(err);
        try {
          tx.abort();
        } catch {}
      };
      tx.oncomplete = () => resolve(result);
      tx.onabort = () => reject(tx.error);
      tx.onerror = (event) => reject(event.target.error);
      try {
        if (action === "get") {
          const active = store.get("active");
          active.onsuccess = () => {
            const entry = active.result;
            if (entry?.format !== "blocks-v1") {
              result = entry;
              return;
            }
            if (!Number.isInteger(entry.bytes) || entry.bytes < 1 || entry.bytes > sizeLimit)
              return fail(new Error("Invalid saved size"));
            const blobs = [];
            function next(at) {
              const part = store.get("block:" + at);
              part.onsuccess = () => {
                try {
                  const bytes = part.result;
                  check(
                    bytes instanceof ArrayBuffer && bytes.byteLength === Math.min(span, entry.bytes - at),
                  );
                  blobs.push(new Blob([bytes]));
                  if (at + span < entry.bytes) next(at + span);
                  else result = new Blob(blobs);
                } catch (e) {
                  fail(e);
                }
              };
            }
            next(0);
          };
          return;
        }
        check(action === "put" || action === "delete");
        store.delete(IDBKeyRange.bound("block:", "block:\uffff"));
        if (action === "delete") store.delete("active");
        else {
          store.put({ format: "blocks-v1", bytes: file.size }, "active");
          for (let i = 0; i < chunks.length; i++) {
            store.put(chunks[i], "block:" + i * span);
            chunks[i] = null;
          }
        }
      } catch (e) {
        fail(e);
      }
    });
  }
  try {
    if (action !== "put") return await transaction();
    check(file instanceof Blob && file.size > 0 && file.size <= sizeLimit);
    const chunks = [];
    for (let at = 0; at < file.size; at += span)
      chunks.push(await file.slice(at, at + span).arrayBuffer());
    return await transaction(chunks);
  } finally {
    db.close();
  }
}

export async function loadPackTrack(song, signal) {
  const streams = new Map();
  for (const [key, { blob, speed }] of song.audio) {
    signal.throwIfAborted();
    streams.set(key, openStream(new Uint8Array(await blob.arrayBuffer()), 48000, speed));
  }
  const decoder = new (globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext)(2, 1, 48000);
  return async (start, end) => {
    const result = {};
    for (const [key, stream] of streams) {
      signal.throwIfAborted();
      result[key] = await stream.read(decoder, Math.round(start * 48000), Math.round(end * 48000), true);
    }
    return { rate: 48000, channels: result };
  };
}

// A score needs no singer or premix. Analyse three short windows of
// instrument sound. No phrase, sample, pitch or original phase is reused.
export async function readTone(song, signal) {
  const base = new URL("../../presets/tabasco-stems/" + song.id + "/", import.meta.url);
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const decoder = new Offline(2, 1, 44100);
  const result = {};
  for (const role of parts) {
    signal.throwIfAborted();
    const res = await fetch(new URL(names[role] + ".mp3", base), { signal, credentials: "omit" });
    if (!res.ok) throw new Error("Timbre unavailable");
    const bytes = new Uint8Array(await res.arrayBuffer());
    check(bytes.length <= 8 * 1024 * 1024);
    const stream = openStream(bytes, 44100);
    const material = new Float32Array(44100 * 12);
    const cues = [song.seconds * 0.27, song.cue, song.seconds * 0.79];
    for (let i = 0; i < cues.length; i++) {
      const pos = Math.round(44100 * Math.min(cues[i], song.seconds - 5));
      const [mono] = await stream.read(decoder, pos, pos + 44100 * 4, false);
      material.set(mono, i * 44100 * 4);
    }
    result[role] = material;
  }
  return result;
}

export async function loadTakes(song, signal, progress, aiOnly = false) {
  const base = new URL("../../presets/", import.meta.url);
  const Offline = globalThis.OfflineAudioContext || globalThis.webkitOfflineAudioContext;
  const decoder = new Offline(2, 1, 44100);
  let done = 0;
  async function request(path) {
    const res = await fetch(new URL(path, base), { signal, credentials: "omit" });
    if (!res.ok) throw new Error("Song unavailable");
    const bytes = await res.arrayBuffer();
    check(bytes.byteLength > 128 && bytes.byteLength <= 12 * 1024 * 1024);
    progress(++done / (song.parts.length + (aiOnly ? 0 : 1)));
    return bytes;
  }
  const sources = {};
  // AI-only playback needs the parts, never the full stereo recording.
  const premix = aiOnly ? null : request("tabasco-premix/" + song.id + ".m4a").then(async (data) => {
    const context = new Offline(2, 1, 32000);
    const audio = await context.decodeAudioData(data);
    check(Math.abs(audio.duration - song.seconds) < 0.25);
    return audio;
  });
  const [original] = await Promise.all([
    premix,
    ...song.parts.map(async (k) => {
      const f = await request("tabasco-stems/" + song.id + "/" + names[k] + ".mp3");
      const stream = openStream(new Uint8Array(f), 44100);
      check(Math.abs(stream.length / 44100 - song.seconds) < 0.09);
      sources[k] = stream;
    }),
  ]);
  return {
    original,
    async read(start, end) {
      const layers = {};
      for (const k of song.parts) {
        signal.throwIfAborted();
        [layers[k]] = await sources[k].read(
          decoder,
          Math.round(start * 44100),
          Math.round(end * 44100),
          false,
        );
      }
      return layers;
    },
  };
}
