import { gain } from "./session-media.mjs?v=5";

export function freshMix(song) {
  return {
    view: song.privateSong || song.score ? "ai" : "hybrid",
    volume: 0.78,
    room: 0,
    dub: 0,
    solo: "",
    parts: Object.fromEntries(song.parts.map((k) => [k, { source: "ai", db: 0, muted: false }])),
  };
}

export function audible(mix, k) {
  if (mix.solo === "rhythm") return k === "drums" || k === "bass";
  return mix.solo ? mix.solo === k : !mix.parts[k].muted;
}

// The four references remain flat. Touching a part recalls an independent
// mix; going back to a reference never erases that mix.
export function levels(song, mix) {
  const custom = mix.view === "mix",
    band = custom || mix.view === "ai";
  const live = !song.audio && !song.score;
  const out = {
    original: mix.view === "original" ? (live ? gain(song.original) : 1) : 0,
    master:
      mix.view === "master" || (live && mix.view === "hybrid")
        ? live
          ? gain(song.master - (mix.view === "hybrid" ? 0.26 : 0))
          : 1
        : 0,
    hybrid: mix.view === "hybrid" && !live ? 1 : 0,
    accents: mix.view === "hybrid" && live ? 1 : 0,
  };
  for (const k of song.parts) {
    const p = mix.parts[k];
    const active = !custom || audible(mix, k);
    for (const src of ["take", "ai"]) {
      const prefix = song.paired && src === "take" ? "base" : src;
      out[prefix + "-" + k] =
        band && active && (custom ? p.source : "ai") === src ? gain(custom ? p.db : 0) : 0;
    }
  }
  return out;
}

export function createMixer(context, song, mix, destination = context.destination) {
  const ctx = context;
  const nodes = [];
  const own = (node) => {
    nodes.push(node);
    return node;
  };
  const bus = (target, level = 1) => {
    const g = own(ctx.createGain());
    g.gain.value = level;
    if (target) g.connect(target);
    return g;
  };
  const filter = (type, hz, q, db = 0) => {
    const eq = own(ctx.createBiquadFilter());
    eq.type = type;
    eq.frequency.value = hz;
    eq.Q.value = q;
    eq.gain.value = db;
    return eq;
  };
  const main = bus(destination, 0);
  const guard = own(ctx.createDynamicsCompressor());
  guard.threshold.value = -3;
  guard.knee.value = 3;
  guard.ratio.value = 14;
  guard.attack.value = 0.002;
  guard.release.value = 0.13;
  guard.connect(main);
  const sum = bus(guard),
    send = bus(null);
  const echo = own(ctx.createDelay(1.2)),
    feedback = bus(echo, 0.43);
  const tone = filter("lowpass", 3300, 0.6),
    cut = filter("highpass", 195, 0.7);
  echo.delayTime.value = 45 / song.bpm;
  const dub = bus(echo, 0);
  send.connect(dub);
  echo.connect(cut);
  cut.connect(tone);
  const wet = bus(sum, 0);
  tone.connect(feedback);
  tone.connect(wet);
  const space = bus(null, 0);
  send.connect(space);
  // Uneven early returns keep a short room without a remote impulse file.
  for (const [time, level, pan] of [
    [0.017, 0.4, -0.61],
    [0.029, 0.34, 0.7],
    [0.046, 0.23, -0.51],
    [0.078, 0.18, 0.47],
    [0.113, 0.11, -0.14],
  ]) {
    const tap = own(ctx.createDelay(0.25)),
      amp = bus(sum, level);
    tap.delayTime.value = time;
    space.connect(tap);
    if (ctx.createStereoPanner) {
      const p = own(ctx.createStereoPanner());
      p.pan.value = pan;
      tap.connect(p);
      p.connect(amp);
    } else tap.connect(amp);
  }
  const inputs = {};
  const gains = levels(song, mix);
  for (const [k, v] of Object.entries(gains)) {
    const g = (inputs[k] = bus(sum, v));
    if (k.startsWith("ai-") || k.startsWith("take-") || k.startsWith("base-")) {
      const part = k.split("-")[1];
      g.connect(bus(send, { drums: 0.57, bass: 0.11, guitar: 0.94, voice: 1 }[part]));
    }
  }
  if (!song.audio && !song.score) {
    let prev = (inputs.premix = bus(inputs.original));
    for (const f of [
      filter("highpass", 27, 0.707),
      filter("peaking", 83, 0.76, 1.82),
      filter("peaking", 292, 1.04, -1.34),
      filter("peaking", 1330, 1, 0.78),
      filter("highshelf", 9150, 0.7, 0.76),
    ]) {
      prev.connect(f);
      prev = f;
    }
    prev.connect(inputs.master);
  }
  const set = (node, value) => node.gain.setTargetAtTime(value, ctx.currentTime, 0.009);
  function update(next) {
    for (const [name, value] of Object.entries(levels(song, next))) set(inputs[name], value);
    set(main, next.volume);
    const use = next.view === "mix";
    set(wet, use && next.dub > 0 ? 1 : 0);
    set(dub, use ? next.dub * 0.45 : 0);
    set(space, use ? next.room * 0.65 : 0);
    set(feedback, 0.34 + 0.23 * next.dub);
  }
  function close() {
    set(main, 0);
    setTimeout(() => {
      for (const n of nodes) n.disconnect();
    }, 85);
  }
  update(mix);
  return { inputs, update, close, output: main };
}
