// Performance models for the Band Room bank. All oscillators and resonances
// are rendered in the bank worker. The live scheduler only plays buffers.
import { midiFrequency } from "./dsp.mjs?v=4";

function random(seed) {
  let x = seed >>> 0 || 1;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return (x >>> 0) / 4294967296; };
}

function bounded(value, min, max, name) {
  if (!Number.isFinite(value) || value < min || value > max) throw new RangeError("Invalid " + name);
}

function mode(frequency, decay, level, rate) {
  const r = Math.exp(-1 / (rate * decay)), a = 2 * Math.PI * frequency / rate;
  return { re: level, im: 0, real: r * Math.cos(a), imag: r * Math.sin(a) };
}

function advance(modes) {
  let value = 0;
  for (const m of modes) {
    const re = m.real * m.re - m.imag * m.im;
    m.im = m.real * m.im + m.imag * m.re;
    m.re = re; value += m.im;
  }
  return value;
}

export function pickStrum(notes, velocity, beatIndex) {
  if (!Array.isArray(notes) || notes.length < 1 || notes.length > 6) {
    throw new RangeError("Expected 1 to 6 guitar notes");
  }
  if (!Number.isFinite(velocity) || velocity < 0 || velocity > 1) {
    throw new RangeError("Invalid strum velocity");
  }
  if (!Number.isSafeInteger(beatIndex) || beatIndex < 0) {
    throw new RangeError("Invalid sixteenth-note index");
  }
  for (let i = 0; i < notes.length; i++) {
    const note = notes[i];
    if (!Number.isInteger(note) || note < 40 || note > 84 || (i > 0 && note <= notes[i - 1])) {
      throw new RangeError("Expected strictly ascending MIDI notes from 40 to 84");
    }
  }

  // Alternate pick direction on the sixteenth-note grid, including across rests.
  const upstroke = beatIndex % 2 === 1;
  const accent = [1, 0.87, 0.95, 0.9][beatIndex % 4];
  const count = notes.length;
  const spanMs = Math.min(18, (count - 1) * (upstroke ? 3.2 : 3.6)) * (1 - 0.2 * velocity);
  const stroke = [];
  for (let i = 0; i < count; i++) {
    const note = notes[upstroke ? count - 1 - i : i];
    const position = count === 1 ? 0 : i / (count - 1);
    // The pick accelerates slightly as it clears the strings and sheds force.
    const offsetMs = spanMs * (position + 0.12 * position * (1 - position));
    const strength = 1 - (upstroke ? 0.18 : 0.14) * position;
    stroke.push({ note, offsetMs, velocity: velocity * accent * strength });
  }
  return stroke;
}

export function renderTinePiano(event, sampleRate, seed = 1) {
  const { note, duration, velocity } = event;
  bounded(sampleRate, 16000, 48000, "sample rate");
  bounded(note, 36, 84, "note");
  bounded(duration, 0.02, 8, "note duration");
  bounded(velocity, 0, 1, "velocity");
  const frames = Math.ceil((duration + 0.35) * sampleRate);
  const output = new Float32Array(frames);
  if (velocity === 0) return output;

  const frequency = midiFrequency(note);
  const omega = 2 * Math.PI * frequency / sampleRate;
  const rand = random(seed);
  const hardness = velocity * velocity;
  const register = (note - 36) / 48;
  const sustain = 3.8 - 1.8 * register;
  const hammerLP = 1 - Math.exp(-2 * Math.PI * 1800 / sampleRate);
  let hammer = 0;
  for (let i = 0; i < frames; i++) {
    const t = i / sampleRate, phase = omega * i;
    const attack = 1 - Math.exp(-t / (0.0035 - 0.002 * velocity));
    const released = Math.max(0, t - duration);
    const fade = Math.min(1, (frames - 1 - i) / (sampleRate * 0.025));
    const damper = Math.exp(-released / 0.065) * fade;

    // The fundamental outlasts the brighter pickup harmonics.
    const body = Math.sin(phase) * Math.exp(-t / sustain);
    const octave = (0.12 + 0.15 * hardness) * Math.sin(2 * phase + 0.18)
      * Math.exp(-t / (sustain * 0.48));
    const bark = hardness * (0.19 * Math.sin(3 * phase) + 0.065 * Math.sin(5 * phase))
      * Math.exp(-t / 0.32);
    // Slightly stretched tine modes settle quickly into the pitched body.
    const tine = (0.055 + 0.15 * hardness) * (1 - 0.35 * register)
      * (Math.sin(3.014 * phase) + 0.42 * Math.sin(6.19 * phase))
      * Math.exp(-t / 0.14);
    hammer += hammerLP * (rand() * 2 - 1 - hammer);
    const felt = hammer * (0.035 + 0.055 * hardness) * Math.exp(-t / 0.009);
    const pickup = Math.tanh((0.85 + 0.38 * hardness) * (body + octave + bark));
    output[i] = 0.68 * velocity * attack * damper * (pickup + tine + felt);
  }
  return output;
}

export function renderPocketSnare({ note, velocity }, rate = 48000, seed = 1) {
  bounded(rate, 16000, 48000, "sample rate");
  bounded(velocity, 0, 1, "velocity");
  if (note !== 37 && note !== 38) throw new Error("Invalid pocket snare note");
  const stick = note === 37, v = velocity;
  const output = new Float32Array(Math.round(rate * (stick ? 0.46 : 0.72)));
  if (v === 0) return output;
  const rand = random(seed);
  rand(); rand();
  const pitch = 1 + (rand() - 0.5) * 0.009;
  const attack = (stick ? 0.00038 : 0.00095) * (1.28 - 0.4 * v) * (0.94 + 0.12 * rand());
  const life = 0.64 + 0.36 * v, bright = 0.32 + 0.68 * v;
  const body = [], wires = [];
  // Short, inharmonic wood resonances sit above a lightly coupled shell.
  const partials = stick ? [
    [192, 0.052, 0.052], [326, 0.038, 0.035], [738, 0.024, 0.31],
    [1196, 0.017, 0.26], [1840, 0.009, 0.19 * bright], [2970, 0.005, 0.12 * bright]
  ] : [
    [178, 0.105, 0.274], [283, 0.079, 0.166], [381, 0.057, 0.12],
    [414, 0.046, 0.085], [531, 0.036, 0.09 * bright], [682, 0.023, 0.068 * bright],
    [1090, 0.009, 0.09 * bright], [2130, 0.004, 0.065 * bright]
  ];
  for (const [hz, tau, gain] of partials) body.push(mode(hz * pitch, tau * life, gain, rate));
  // Individual wire contacts excite brief resonances as the bottom head moves.
  for (const hz of [1360, 1790, 2260, 2810, 3470, 4210, 5130, 6130]) {
    wires.push(mode(hz * (0.985 + 0.03 * rand()), 0.0016 / (1 + hz / 4500), 0, rate));
  }
  const wireGain = stick ? 0.022 + 0.023 * v : 0.055 + 0.15 * v ** 1.4;
  const wireLife = (stick ? 0.026 : 0.081) * life;
  const level = v ** 1.22, pole = Math.exp(-2 * Math.PI * 22 / rate);
  let previous = 0, dc = 0, contactBody = 0;
  for (let i = 0; i < output.length; i++) {
    const t = i / rate, skin = advance(body);
    const u = Math.max(0, t - (stick ? 0.0018 : 0.00085));
    const contact = 0.68 + 0.32 * Math.cos(2 * Math.PI * 178 * pitch * u);
    const snap = (1 - Math.exp(-u / 0.0012)) * (Math.exp(-u / wireLife)
      + 0.48 * bright * Math.exp(-u / 0.009)) * contact;
    for (const wire of wires) {
      if (rand() < 3100 / rate) wire.re += (2 * rand() - 1) * snap;
    }
    // Brief, diffuse wire chatter after the stick has left the skin.
    const chatter = rand()*2-1;
    contactBody += .54*(chatter-contactBody);
    const rattle = advance(wires) * wireGain + (stick ? 0 : .28) * bright * snap * (chatter-contactBody);
    const onset = Math.sin(Math.min(1, t / attack) * Math.PI / 2) ** 2;
    const release = Math.min(1, (output.length - 1 - i) / (rate * 0.028));
    const raw = Math.tanh((skin + rattle) * onset * level * 1.45);
    dc = raw - previous + pole * dc;
    previous = raw;
    output[i] = Math.max(-1, Math.min(1, dc)) * release;
  }
  return output;
}

// A kick has an initial beater, a short ringing head and a longer cavity.
// The pitch starts above the shell and settles without moving the onset.
export function renderKick(rate = 32000) {
  const strike = new Float32Array(Math.ceil(.82 * rate));
  const rand = random(175);
  const shell = [mode(93, .081, .49, rate), mode(151, .083, .53, rate),
    mode(194, .051, -.35, rate), mode(273, .037, .32, rate), mode(398, .026, .18, rate)];
  let soft = 0, click = 0;
  for (let i = 0; i < strike.length; i++) {
    const t = i / rate;
    const head = Math.sin(2 * Math.PI * (51*t + 2.27 * (1-Math.exp(-t * 51))));
    soft += .5 * (rand()*2 - 1 - soft);
    click += .14 * (soft - click);
    const beater = ((soft-click)*1.71 + .37*Math.sin(t*2*Math.PI*1735)
      + .21*Math.sin(t*2*Math.PI*3012)) * Math.exp(-t/.0075);
    const body = 1.24 * head * Math.exp(-t/.117) + .93*advance(shell);
    strike[i] = Math.min(1, t/.00055) * Math.tanh(1.43 * (body + 1.24*beater));
  }
  return strike;
}


// A cracked hat is short at the edge and a little slower at its bow.
// The two plates stop touching as they open. Diffuse high modes outlive
// the stick, while a quieter set of low, inharmonic modes gives body.
export function renderCymbal(kind, rate, seed) {
  const crash = kind === "crash";
  if (!crash && kind !== "ride") throw Error("Invalid cymbal");
  const rand = random(seed);
  const out = new Float32Array(Math.round((crash ? 3 : 2.7) * rate));
  const metal = [];
  for (let i = 0; i < 48; ++i) {
    const f = (crash ? 560 : 1450) + 8210 * ((i + rand()) / 48) ** 1.5;
    const life = (crash ? .66 : .29) * (.57 + rand() * .63) / (1 + f / 14500);
    metal.push(mode(f, life, (rand() - .5) * (i < 11 ? .023 : .036), rate));
  }
  // Bright bell and bow resonances travel at different speeds. The very
  // first impact rings above the wash, especially when the hat is half open.
  for (const [hz, level] of [[3770,.072],[4494,.075],[5815,.107],[7263,.051],[9217,.048]]) {
    metal.push(mode(hz * (crash ? .83 : 1), crash ? .27 : .11, level*(rand() > .5 ? 1 : -1), rate));
  }
  let slow = 0, mid = 0, fast = 0, roughness = 0, air = 0;
  const pole = hz => 1 - Math.exp(-2 * Math.PI * hz / rate);
  const a = pole(crash ? 1260 : 2100), b = pole(4500), c = pole(9350);
  for (let i = 0; i < out.length; ++i) {
    const t = i / rate;
    const x = rand() * 2 - 1;
    slow += (x-slow)*a; mid += (x-mid)*b; fast += (x-fast)*c;
    roughness += .008 * (x - roughness);
    const shimmer = (fast-mid)*.9 + (mid-slow)*.59 + (x-fast)*.21;
    const bloom = Math.min(1, t / (crash ? .048 : .016));
    const tail = Math.exp(-t / (crash ? .48 : .147));
    air += .2 * (shimmer-air);
    const wash = (shimmer + .27 * air) * (.38 + .44 * bloom) * (1 + 1.4 * roughness);
    const strike = (crash ? .9 : 1.46) * (mid-slow) * Math.exp(-t / .011);
    out[i] = Math.min(1, t/.0014) * Math.tanh(1.32*(strike + wash * tail + advance(metal)));
  }
  return out;
}

// Wound strings develop a short, brighter release under the finger. The
// added second/third harmonics make a low bass line audible on small speakers.
export function addStringBody(samples, note, rate, bass = false) {
  const omega = 2*Math.PI*midiFrequency(note);
  const rand = random(note*97+123);
  let last = 0, lo = 0, peak = 0, body = 0;
  for (let i = 0; i < samples.length; i++) peak = Math.max(peak, Math.abs(samples[i]));
  for (let i = 0; i < samples.length; i++) {
    const t = i/rate;
    const p = omega * (t + .00016*(1-Math.exp(-t/.047)));
    const attack = Math.min(1, t/.002);
    const partial = bass
      ? .168*Math.sin(p)*Math.exp(-.91*t) + .21*Math.sin(2*p)*Math.exp(-1.6*t)
        + .33*Math.sin(3*p)*Math.exp(-1.92*t)
        + .24*Math.sin(4.001*p)*Math.exp(-3.25*t) + .15*Math.sin(5.002*p)*Math.exp(-5.9*t)
      : .23*Math.sin(p)*Math.exp(-1.27*t) + .14*Math.sin(2.001*p)*Math.exp(-2.14*t)
        + .081*Math.sin(3.003*p)*Math.exp(-5.6*t);
    const noise = rand()*2-1;
    lo += .4*(noise-lo);
    const scratch = (noise-lo) * .15 * Math.exp(-t/.013);
    last += (bass ? .77 : .54) * (samples[i]/peak - last);
    // The pick is bright at the bridge and the upper partials die first.
    // Keep the slow part of the note alive during the decay.
    body += .123 * (last-body);
    const edge = .38 + .58*Math.exp(-t/.19) + .78*Math.exp(-t/.027);
    const string = bass ? last : body + edge*(last-body);
    const click = bass ? scratch : 2.15*scratch;
    samples[i] = Math.tanh((string + attack*(partial+click)) * (bass ? 1.55 : 1.07));
  }
  return samples;
}
