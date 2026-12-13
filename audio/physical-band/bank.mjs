import { renderCymbal, renderKick, renderPocketSnare, renderTinePiano, addStringBody } from "./stage-sound.mjs?v=1";
import { renderDrum } from "./dsp.mjs?v=4";
import { renderElectricString } from "./electric-string.mjs?v=1";
import { renderElectricBass, renderAcousticDrum } from "./rhythm-synthesis.mjs?v=2";

export const BANK_SAMPLE_RATE = 32000;
// Bass needs the recorded long holds, including the 6.63-second final note.
// Its model is band-limited below 6.5 kHz. 16 kHz keeps an eight-second tail
// bounded without doubling the whole bank or adding live synthesis nodes.
export const BASS_SAMPLE_RATE = 16000;
export const BASS_BANK_SECONDS = 8;
export const MAX_BANK_BYTES = 15_400_000;
export const GUITAR_KEYS = [...Array.from({ length: 15 }, (_, i) => 40 + i * 3), 84];
export const BASS_KEYS = Array.from({ length: 13 }, (_, i) => 24 + i * 3);
export const TINE_KEYS = [45, 51, 57, 63, 69, 75];
export const DRUM_KEYS = ["kick", "snare", "hat", "ride", "crash", "tom", "cowbell"];

function finish(data, target, sampleRate = BANK_SAMPLE_RATE) {
  // DC-free samples with a level ceiling; velocity remains a live gain.
  let previous = 0, dc = 0, peak = 0;
  const pole = Math.exp(-2 * Math.PI * 18 / sampleRate);
  for (let i = 0; i < data.length; i++) {
    dc = data[i] - previous + pole * dc;
    previous = data[i]; data[i] = dc; peak = Math.max(peak, Math.abs(dc));
  }
  const scale = peak ? target / peak : 0;
  for (let i = 0; i < data.length; i++) {
    const tail = Math.min(1, (data.length - 1 - i) / (sampleRate * 0.025));
    data[i] *= scale * tail;
  }
  return data;
}

export function renderInstrumentBank(progress = () => {}) {
  const samples = {}, sampleRates = {};
  const jobs = [
    ...GUITAR_KEYS.flatMap(note => [
      [`guitar:${note}`, () => addStringBody(
        renderElectricString({ note, duration: 3, velocity: 1, technique: "open" }, BANK_SAMPLE_RATE),
        note, BANK_SAMPLE_RATE), .124],
      // Explicitly damped strings have already decayed by 390 ms. Spend the
      // freed memory on six short, pitched electric-piano samples.
      [`palm:${note}`, () => renderElectricString({ note, duration: .39, velocity: 1, technique: "palm" }, BANK_SAMPLE_RATE), .139]
    ]),
    ...BASS_KEYS.map(note => [`bass:${note}`, () => addStringBody(
      renderElectricBass({ note, duration: BASS_BANK_SECONDS, velocity: 1 }, BASS_SAMPLE_RATE),
      note, BASS_SAMPLE_RATE, true), .30, BASS_SAMPLE_RATE]),
    ...TINE_KEYS.map(note => [`tine:${note}`, () =>
      renderTinePiano({ note, duration: .95, velocity: .67 }, 16000, 109+note), .153, 16000]),
    ...DRUM_KEYS.map((drum, i) => [`drums:${drum}`, () => {
      if (drum === "kick") return renderKick(BANK_SAMPLE_RATE);
      if (drum === "snare") return renderPocketSnare({ note: 38, velocity: .96 }, BANK_SAMPLE_RATE, 3309);
      if (drum === "ride" || drum === "crash") return renderCymbal(drum, BANK_SAMPLE_RATE, 408+i);
      const render = drum === "cowbell" ? renderDrum : renderAcousticDrum;
      return render({ drum, velocity: 1 }, BANK_SAMPLE_RATE, 331+i);
    }, ({ kick: .61, snare: .64, hat: .33, crash: .38, ride: .35 })[drum] ?? .40]),
    ["drums:snare-soft", () => renderPocketSnare({ note: 38, velocity: .38 }, BANK_SAMPLE_RATE, 610), .51]
  ];
  jobs.forEach(([key, render, peak, rate = BANK_SAMPLE_RATE], i) => {
    samples[key] = finish(render(), peak, rate);
    sampleRates[key] = rate;
    if (i % 8 === 0 || i === jobs.length - 1) progress((i + 1) / jobs.length);
  });
  const bytes = Object.values(samples).reduce((sum, sample) => sum + sample.byteLength, 0);
  if (bytes > MAX_BANK_BYTES) throw new Error("Instrument bank exceeds memory budget");
  return { samples, sampleRates, bytes, sampleRate: BANK_SAMPLE_RATE };
}

export function nearestKey(note, keys) {
  if (!Number.isFinite(note)) throw new Error("Invalid instrument note");
  return keys.reduce((best, key) => Math.abs(key - note) < Math.abs(best - note) ? key : best);
}
