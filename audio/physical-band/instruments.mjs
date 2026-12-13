import { GUITAR_KEYS, BASS_KEYS, TINE_KEYS, nearestKey, MAX_BANK_BYTES } from "./bank.mjs?v=6";
import { createGuitarAmp } from "./amp.mjs?v=1";
import { createBandRoom } from "./room.mjs?v=1";
import { pickStrum } from "./stage-sound.mjs?v=1";
import { createStage, prepareSinger } from "./live-stage.mjs?v=2";
export { preparePerformance, prepareSinger, forgetPerformance } from "./live-stage.mjs?v=2";

// One bank per current audio context. Prepared in a Worker only after START;
// PCM is transferred once, then discarded after copying into AudioBuffers.
let cached;
export async function prepareInstrumentBank(context, { signal, progress = () => {} } = {}) {
  if (signal?.aborted) throw new Error("Instrument preparation cancelled");
  if (cached?.context === context) return cached;
  cached = undefined;
  const bank = await new Promise((resolve, reject) => {
    const worker = new Worker(new URL("./bank-worker.mjs?v=6", import.meta.url), { type: "module" });
    let settled = false;
    const finish = (error, value) => {
      if (settled) return;
      settled = true; clearTimeout(timeout); signal?.removeEventListener("abort", abort);
      worker.terminate(); error ? reject(error) : resolve(value);
    };
    const abort = () => finish(new Error("Instrument preparation cancelled"));
    const timeout = setTimeout(() => finish(new Error("楽器の準備が長引いています。もう一度STARTを押してください。")), 30000);
    signal?.addEventListener("abort", abort, { once: true });
    worker.onmessage = ({ data }) => {
      if (data.error) finish(new Error(data.error));
      else if (data.bank) finish(null, data.bank);
      else progress(data.progress);
    };
    worker.onerror = () => finish(new Error("楽器を準備できませんでした。ページを更新してください。"));
    worker.postMessage({});
  });
  if (signal?.aborted) throw new Error("Instrument preparation cancelled");
  if (bank.bytes > MAX_BANK_BYTES || bank.sampleRate !== 32000) throw new Error("Invalid instrument bank");
  const buffers = new Map();
  for (const [key, samples] of Object.entries(bank.samples)) {
    const rate = bank.sampleRates?.[key];
    if (rate !== (/^(bass|tine):/.test(key) ? 16000 : 32000)) throw new Error("Invalid instrument sample rate");
    const buffer = context.createBuffer(1, samples.length, rate);
    buffer.copyToChannel(samples, 0); buffers.set(key, buffer);
  }
  cached = { context, buffers, bytes: bank.bytes };
  return cached;
}

export function createPhysicalBand(context, bank, targets, { connect, disconnect = (source, target) => source.disconnect(target), seconds, midi, tone = "crunch", roomWet = 0.35, performance = null }) {
  const pending = new Set();
  const stats = { played: 0, dropped: 0, last: {}, guitarStrokes: { open: 0, palm: 0, cut: 0, up: 0, down: 0 }, guitarVoicings: { attack: 0, harmonic: 0, fallback: 0 } };
  const amp = createGuitarAmp(context, tone);
  const stage = createStage(context, targets, connect, performance, roomWet);
  const comp = context.createGain();
  amp.output.connect(comp);
  connect(comp, targets.guitar);
  const destinations = { bass: targets.bass, guitar: amp.input, drums: targets.drums, melody: targets.voice, tine: targets.guitar };
  // Shape the backline before its part faders. A little more shell and
  // stick above the sub-bass helps the beat survive small speakers.
  // Keep the lead, recording playback and shared master untouched.
  const filters = [];
  function toneBand(target, type, hz, q, db) {
    const n = context.createBiquadFilter();
    n.type = type; n.frequency.value = hz; n.Q.value = q; n.gain.value = db;
    connect(n, target); filters.push(n);
    return n;
  }
  let bassSpace;
  if (performance?.feel) {
    const head = toneBand(targets.drums, "lowshelf", 68, .7, 1.38);
    const sheen = toneBand(head, "highshelf", 9340, .7, -2.6);
    destinations.drums = toneBand(toneBand(sheen, "peaking", 3890, .91, 3.9), "peaking", 189, 1.1, -.63);
    bassSpace = context.createGain();
    bassSpace.connect(toneBand(toneBand(targets.bass, "lowshelf", 70, .7, .74), "peaking", 102, 1.06, -3.19));
    destinations.bass = bassSpace;
    filters.push(bassSpace);
  }
  for (const [part, pan] of [["keys", -.41], ["pick", .54]]) {
    const side = context.createStereoPanner();
    side.pan.value = pan;
    connect(side, targets.guitar);
    destinations[part] = side;
    filters.push(side);
  }
  const overhead = context.createStereoPanner();
  overhead.pan.value = .28;
  connect(overhead, destinations.drums);
  let disposed = false;
  let room, sends = [];

  function clearRoom() {
    for (const [bus, send] of sends) { disconnect(bus, send); send.disconnect(); }
    sends = []; room?.dispose(); room = undefined;
  }
  function attachRoom() {
    if (!targets.room || disposed) return;
    room = createBandRoom(context, roomWet);
    // Post-fader sends: muting a part also removes its room input. Return
    // through the existing instrument/master/REC path, with no dry bypass.
    for (const [part, level] of Object.entries({ guitar: 0.35, bass: 0.08, drums: 0.4, voice: 0.15 })) {
      const send = context.createGain(); send.gain.value = level;
      connect(targets[part], send); send.connect(room.input); sends.push([targets[part], send]);
    }
    connect(room.output, targets.room);
  }
  attachRoom();

  function damp(part, at, fade, group) {
    for (const hit of pending) {
      if (hit.part !== part || (group && hit.group !== group) || hit.at >= at || hit.end <= at) continue;
      const end = Math.min(hit.end, at + fade);
      const level = at < hit.settleAt
        ? hit.attack + (hit.level-hit.attack)*(at-hit.at)/(hit.settleAt-hit.at)
        : hit.level * Math.max(0, Math.min(1, (hit.end - at) / (hit.end - hit.releaseAt)));
      hit.gain.gain.cancelScheduledValues(at);
      // Preserve the original slope up to the damping time: cancelling its
      // old ramp endpoint and adding a set-value event would create a step.
      hit.gain.gain.linearRampToValueAtTime(level, at);
      hit.gain.gain.linearRampToValueAtTime(0, end);
      hit.releaseAt = at; hit.level = level; hit.settleAt = Math.min(hit.settleAt, at); hit.end = end;
      try { hit.source.stop(end); } catch {}
    }
  }

  function fire(part, key, time, velocity, rate = 1, duration = Infinity, technique = "open", upstroke = false, maxDuration = Infinity, bend, scale = 1) {
    if (disposed || !Number.isFinite(time) || !Number.isFinite(velocity) || velocity <= 0) return;
    if (!(maxDuration >= 0.035)) return;
    if (time < context.currentTime - 0.05) return; // elapsed attacks when resuming inside a bar
    const buffer = stage.hit(key, technique) || bank.buffers.get(key);
    if (!buffer || pending.size >= 128) { stats.dropped++; return; }
    const at = Math.max(context.currentTime, time);
    if (at - context.currentTime > 8) { stats.dropped++; return; }
    const source = context.createBufferSource(), gain = context.createGain();
    source.buffer = buffer; source.playbackRate.value = rate;
    if (part === "guitar" && performance?.feel) {
      // One string can carry measured pitch motion. A chord only gets
      // the short settling of a picked string as its tension relaxes.
      const pitch = cents => rate * 2 ** (cents / 1200);
      const base = bend?.[0] || 0;
      source.playbackRate.setValueAtTime(pitch(base + 4 + 10*velocity), at);
      source.playbackRate.linearRampToValueAtTime(pitch(base), at + .041*scale);
      for (let i = 1; i < (bend?.length || 0); ++i) {
        source.playbackRate.linearRampToValueAtTime(pitch(bend[i]), at + (.041 + i*.045)*scale);
      }
    }
    const palm = key.startsWith("palm:");
    const articulated = part === "guitar" && (palm || technique === "cut");
    const hold = Number.isFinite(duration) ? Math.max(articulated ? 0.025 : (part === "guitar" ? 0.2 : 0.12), duration) : Infinity;
    const tail = articulated ? (palm ? 0.065 : 0.025) : (part === "guitar" ? 1.8 : (part === "bass" ? (stage.live ? .27 : 1.4) : 0.3));
    const length = Math.min(maxDuration, Math.max(0.035, Math.min(buffer.duration / rate, hold + tail)));
    const releaseAt = at + Math.min(hold, length - 0.025);
    // Keep the scored sustain. Reduce the free tail between short notes.
    const expression = stage.expression(time, key === "drums:lift" ? "lift" : part);
    const bassTrim = performance?.feel ? .61 : 10 ** (-3 / 20);
    const trim = part === "guitar" ? .9 : part === "melody" ? .46 : part === "bass" ? bassTrim : 1;
    const attack = expression * Math.min(1, velocity) * trim;
    const finger = part === "bass" && stage.live;
    const settleAt = finger ? Math.min(releaseAt, at+.154) : at;
    const level = finger ? attack * .65 : attack;
    gain.gain.setValueAtTime(attack, at);
    if (finger) gain.gain.linearRampToValueAtTime(level, settleAt);
    gain.gain.setValueAtTime(level, releaseAt);
    gain.gain.linearRampToValueAtTime(0, at + length);
    const metal = key === "drums:hat" || key === "drums:ride" || key === "drums:crash" || key === "drums:brush";
    source.connect(gain); connect(gain, metal ? overhead : destinations[part]);
    const hit = { part, group: technique, source, gain, at, level, attack, settleAt, releaseAt, end: at + length };
    function cleanup() { source.onended = null; source.disconnect(); gain.disconnect(); pending.delete(hit); }
    hit.cleanup = cleanup; pending.add(hit); source.onended = cleanup;
    try { source.start(at); source.stop(at + length); stats.played++; stats.last[part] = { at, key, rate, velocity, ...(part === "guitar" ? { technique, upstroke } : {}) }; }
    catch { cleanup(); stats.dropped++; return; }
    if (key === "drums:kick" && stage.live && bassSpace) {
      // Follow only kicks that were actually scheduled. A short recovery
      // lets the bass sustain breathe between two closely spaced attacks.
      const gain = bassSpace.gain;
      gain.cancelScheduledValues(at);
      gain.setTargetAtTime(1 - .46*level, at, .003);
      gain.setTargetAtTime(1, at + .031, .068);
    }
  }
  function release(part) {
    if (bassSpace && (!part || part === "drums")) {
      bassSpace.gain.cancelScheduledValues(context.currentTime);
      bassSpace.gain.setTargetAtTime(1, context.currentTime, .004);
    }
    for (const hit of [...pending]) {
      if (part && hit.part !== part && !(part === "guitar" && ["keys", "pick", "tine"].includes(hit.part))) continue;
      try { hit.source.stop(); } catch {} hit.cleanup();
    }
  }
  function string(part, keys) {
    return {
      _physical: true,
      triggerAttackRelease(notes, duration, time, velocity = 0.7, { technique = "open", upstroke = false, sweep = 0.007, voicingSource = "fallback", maxDuration = Infinity, sixteenth, tine = false, bend, scale } = {}) {
        if (disposed || !Number.isFinite(velocity) || velocity <= 0) return;
        if (!(maxDuration >= 0.035)) return;
        const gate = Math.max(0.02, Number(seconds(duration)) || 0.2);
        if (Number(time) < context.currentTime - 0.05) return;
        const at = Math.max(context.currentTime, Number(time));
        if (!Number.isFinite(at) || at - context.currentTime > 8) return;
        const pitches = (Array.isArray(notes) ? notes.slice(0, 3) : [notes]).map((note) => Number(midi(note)))
          .filter((pitch) => Number.isFinite(pitch) && pitch >= 24 && pitch <= 84);
        if (!pitches.length) return;
        // One stroke owns the whole chord; crossing its strings must never
        // choke its siblings. A later stroke / bass note damps the old one.
        const articulated = part === "guitar" && ["palm", "cut"].includes(technique);
        damp(part, at, part === "bass" ? 0.06 : (part === "guitar" ? (articulated ? 0.018 : 0.1) : 0.04));
        // The measured local beat drives the pick. Do not move the attack
        // to that beat: only the other strings follow the first by a few ms.
        const usePick = part === "guitar" && Number.isSafeInteger(sixteenth) && sixteenth >= 0 &&
          pitches.every(n => Number.isInteger(n) && n >= 40) && new Set(pitches).size === pitches.length;
        let stroke;
        if (usePick) {
          pitches.sort((a, b) => a - b);
          stroke = pickStrum(pitches, Math.min(1, velocity), sixteenth);
          upstroke = sixteenth % 2 === 1;
        }
        if (upstroke) pitches.reverse();
        const spread = Number.isFinite(sweep) ? Math.max(0.002, Math.min(0.012, sweep)) : 0.007;
        const playedBefore = stats.played;
        pitches.forEach((pitch, i) => {
          const root = nearestKey(pitch, keys);
          const key = part === "guitar" && technique === "palm" ? "palm" : (part === "melody" ? "guitar" : part);
          const offset = stroke ? stroke[i].offsetMs / 1000 : part === "guitar" ? i * spread : 0;
          const strength = stroke ? stroke[i].velocity : velocity * (part === "guitar" ? 1 - i * 0.06 : 1);
          // One fretting-hand release closes all strings of a cut together.
          fire(part, `${key}:${root}`, at + offset, strength, 2 ** ((pitch - root) / 12), articulated ? Math.max(0.025, gate - offset) : gate, technique, upstroke, maxDuration - offset, pitches.length === 1 ? bend : undefined, scale);
        });
        if (part === "guitar" && stats.played > playedBefore) {
          stats.guitarStrokes[["palm", "cut"].includes(technique) ? technique : "open"]++;
          stats.guitarStrokes[upstroke ? "up" : "down"]++;
          const source = ["attack", "harmonic"].includes(voicingSource) ? voicingSource : "fallback";
          stats.guitarVoicings[source]++;
          stats.lastStrum = { at, notes: pitches.slice(), source, technique, upstroke };
          // A low, short answer from the electric piano follows open accents.
          // Its dry and room returns share the guitar fader and mute.
          if (tine && !articulated) {
            const n = Math.min(...pitches);
            const pitch = n < 47 ? n + 12 : (n > 64 ? n - 12 : n);
            const root = nearestKey(pitch, TINE_KEYS);
            damp("tine", at, .045);
            fire("tine", "tine:" + root, at + .013, velocity * (stage.guitar ? .39 : .52), 2 ** ((pitch-root)/12), Math.min(.47, gate), "open", false, maxDuration - .013);
          }
        }
      },
      releaseAll() { release(part); }, dispose() { release(part); }
    };
  }
  const drums = { _physical: true, dispose() { release("drums"); } };
  for (const [name, drum] of Object.entries({ kick: "kick", snare: "snare", hat: "hat", ghost: "snare", fill: "tom", crash: "crash", ride: "ride", cowbell: "cowbell" })) {
    drums[name] = { triggerAttackRelease(...args) {
      const [time, velocity] = name === "kick" ? args.slice(2) : args.slice(1);
      const level = (velocity ?? 0.6) * (name === "ghost" ? 0.45 : 1);
      const touch = name === "kick" ? 0 : args[3] || 0;
      if (drum === "hat" && performance?.feel) {
        // A foot close damps the previous pair of plates, never a crash
        // or another part of a simultaneous backbeat.
        if (touch <= 1) damp("drums", Number(time), .036, "open-hat");
        if (touch) {
          const size = (stage.live ? [0, .079, .145, .306] : [0, .15, .36, .79])[touch];
          const rate = [1, 1.24, 1.06, .89][touch] + (level - .53) * .14;
          fire("drums", "drums:ride", Number(time), level * (stage.live ? .79 : .59), rate, .42 * size, "open-hat", false, size);
          return;
        }
      }
      if (drum === "snare" && touch) {
        fire("drums", "drums:tom", Number(time), level * 1.18, [1, 1.39, 1.16, .97][touch], .17, "fill");
        return;
      }
      const key = drum === "snare" && level < 0.4 ? "snare-soft" : drum;
      // Small velocity-dependent pitch changes, repeatable across seeks.
      const width = drum === "hat" ? .089 : drum === "snare" ? .047 : .018;
      const tuning = drum === "kick" && stage.live ? .962 : 1;
      const rate = performance?.feel ? tuning + width * (level - .67) : 1;
      const emphasis = drum === "crash" ? .54 : drum === "kick" ? stage.kickWeight(Number(time)) : (drum === "snare" ? 1.055 : 1);
      const close = stage.live && drum === "hat";
      const strike = drum === "kick" && emphasis < 1 ? "heel" : "open";
      fire("drums", "drums:" + key, Number(time), level * emphasis, rate, close ? .047 : Infinity, strike, false, close ? .116 : Infinity);
    } };
  }
  return { bass: string("bass", BASS_KEYS), guitar: string("guitar", GUITAR_KEYS), melody: string("melody", GUITAR_KEYS), drums,
    setTone: amp.setTone, feel: performance?.feel, song: performance?.song,
    startTake(at, offset, options) {
      if (disposed) return;
      stage.start(at, offset, options);
      comp.gain.value = stage.guitar ? .15 : stage.live ? .69 : performance?.feel ? .81 : 1;
    },
    accompany(part, bar, time, subTime, firstStep = 0) {
      if (!stage.live) return;
      const rows = performance.feel.phrases?.[part]?.get(bar);
      if (!rows) return;
      for (const { step, key, level, pitch, duration } of rows) {
        if (step + 1e-7 < firstStep) continue;
        const at = time + step*subTime;
        if (part === "drums") {
          fire(part, "drums:"+key, at, level, pitch, duration);
        } else {
          const piano = key === "keys";
          const root = nearestKey(pitch, piano ? TINE_KEYS : GUITAR_KEYS);
          fire(key, (piano ? "tine:" : "guitar:")+root, at, level, 2 ** ((pitch-root)/12), duration);
        }
      }
    },
    setPart: stage.setPart,
    selectSinger: stage.selectSinger,
    renderSinger: (signal, progress) => prepareSinger(performance, signal, progress),
    get usingVocal() { return stage.voice; },
    get usingGuitar() { return stage.guitar; },
    setRoom(value) { if (Number.isFinite(value)) { roomWet = Math.max(0, Math.min(1, value)); room?.setWet(roomWet); stage.setWet(roomWet); } },
    snapshot: () => ({ pending: pending.size, bytes: bank.bytes, roomWet, roomNodes: room ? room.nodes.length + sends.length : 0, ...stage.status(), ...stats }),
    releaseAll() { stage.stop(); release(); clearRoom(); attachRoom(); },
    dispose() { if (disposed) return; disposed = true; stage.stop(); release(); clearRoom(); amp.dispose(); comp.disconnect(); overhead.disconnect(); filters.forEach(n => n.disconnect()); }
  };
}
