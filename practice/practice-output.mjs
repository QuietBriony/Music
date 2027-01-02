import { pluckDuration, preparePluck, schedulePluck } from './instrument-voice.mjs?v=62';
import { holdAudio } from './device-session.mjs?v=62';

// Every sound the app makes leaves through one output, so loudness is set and
// stops are softened in a single place. One string goes straight through;
// strummed chords are held back gently; a safety curve that a single string
// never reaches keeps the total under -3 dBFS.
export const LEVELS = {
  sanshin: { note: .46, reference: .5, click: .16 },
  guitar: { note: .3, reference: .42, click: .12 },
  arpeggio: .17, easy: .165, backing: .06, strum: .14, chord: .3
};
const FADE = .08, RANGE = 4, KNEE = .58, CEILING = .7;
const SAFETY = Float32Array.from({ length: 8193 }, (_, i) => {
  const x = (i / 4096 - 1) * RANGE, size = Math.abs(x), room = CEILING - KNEE;
  return size <= KNEE ? x : Math.sign(x) * (KNEE + room * Math.tanh((size - KNEE) / room));
});
const INTERRUPTED = '音声を再開できませんでした。もう一度押してください。';

export class PracticeOutput {
  constructor(createContext, { onInterrupt = () => {} } = {}) {
    holdAudio(this, 'playback');
    try { this.context = createContext(); } catch (error) { holdAudio(this, null); throw error; }
    const ctx = this.context;
    this.voices = new Set(); this.waiting = 0;
    this.ended = this.closed = this.ringing = this.ran = false;
    this.master = ctx.createGain();
    this.single = ctx.createGain(); this.single.gain.value = 1 / RANGE;
    this.chords = ctx.createDynamicsCompressor();
    this.chords.threshold.value = -18; this.chords.knee.value = 12; this.chords.ratio.value = 3;
    this.chords.attack.value = .004; this.chords.release.value = .16;
    const safety = ctx.createWaveShaper(); safety.curve = SAFETY;
    this.chords.connect(this.single);
    this.single.connect(safety); safety.connect(this.master); this.master.connect(ctx.destination);
    ctx.addEventListener?.('statechange', () => {
      if (ctx.state === 'running') { this.ran = true; return; }
      if (!this.ran || this.ended) return;
      if (this.ringing) this.close(); else onInterrupt(this);
    });
  }

  // A call, Siri or an unplugged headset can leave resume() unanswered. Say so
  // instead of showing playback that never moves.
  async resume() {
    const ctx = this.context;
    if (ctx.state !== 'running') {
      let timer;
      try {
        await Promise.race([ctx.resume(), new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(INTERRUPTED)), 2500); })]);
      } catch { if (!this.ended) throw new Error(INTERRUPTED); } finally { clearTimeout(timer); }
      if (this.ended) return;
      if (ctx.state !== 'running') throw new Error(INTERRUPTED);
    }
    this.ran = true;
  }

  // Play after resuming, even if the exercise finishes while we wait.
  async whenReady(play) {
    this.waiting++;
    try { await this.resume(); if (!this.ended) play(this); }
    finally { this.waiting--; this.settle(); }
  }

  add(voice, done) {
    // A long imported score must not accumulate unbounded ringing voices.
    if (this.voices.size >= 48) { const oldest = this.voices.values().next().value; this.voices.delete(oldest); try { oldest.stop(); } catch { /* Already ended. */ } }
    this.voices.add(voice);
    voice.addEventListener('ended', () => { this.voices.delete(voice); done?.(); this.settle(); }, { once: true });
    return voice;
  }

  pluck(midi, { instrument, length = .55, reference = false, when = this.context.currentTime, volume, to = this.single }) {
    if (this.ended) return null;
    const voice = schedulePluck(this.context, { instrument, midi, duration: pluckDuration(instrument, length, reference), when, volume, destination: to });
    return voice && this.add(voice);
  }

  // Build every string first, then read the clock once. Otherwise a slow first
  // synthesis would push each string later than the one before it.
  strum(midis, { instrument = 'guitar', length = .55, reference = false, when = 0, gap, volume, to = this.chords }) {
    if (this.ended) return [];
    const duration = pluckDuration(instrument, length, reference);
    for (const midi of midis) preparePluck(this.context, { instrument, midi, duration });
    const start = Math.max(this.context.currentTime + .005, when);
    return midis.map((midi, i) => this.pluck(midi, { instrument, length, reference, when: start + i * gap, volume, to })).filter(Boolean);
  }

  click(frequency, { length, when, volume }) {
    if (this.ended) return;
    const ctx = this.context, oscillator = ctx.createOscillator(), gain = ctx.createGain();
    oscillator.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(5), new Float32Array([0, 1, .25, .1, .04])));
    oscillator.frequency.value = frequency;
    const at = Math.max(ctx.currentTime, when);
    gain.gain.setValueAtTime(0, at); gain.gain.linearRampToValueAtTime(volume, at + .008);
    gain.gain.exponentialRampToValueAtTime(.0001, at + length);
    oscillator.connect(gain); gain.connect(this.single);
    this.add(oscillator, () => { oscillator.disconnect(); gain.disconnect(); });
    oscillator.start(at); oscillator.stop(at + length + .015);
  }

  // A reference note can stop on its own while the microphone keeps listening.
  group(chord) {
    const level = this.context.createGain();
    level.connect(chord ? this.chords : this.single);
    return level;
  }
  release(level, voices) {
    const now = this.context.currentTime;
    this.lower(level.gain, now);
    for (const voice of voices) { this.voices.delete(voice); try { voice.stop(now + FADE + .02); } catch { /* Already ended. */ } }
  }
  lower(gain, now) {
    gain.cancelScheduledValues(now); gain.setValueAtTime(gain.value, now); gain.linearRampToValueAtTime(0, now + FADE);
  }

  // Three ways out: soften a stop, let a finished phrase ring, or leave now.
  fade() {
    if (this.ended) return;
    this.ended = true;
    if (!this.voices.size || this.context.state !== 'running') { this.close(); return; }
    this.lower(this.master.gain, this.context.currentTime);
    setTimeout(() => this.close(), FADE * 1000 + 50);
  }
  ringOut() { this.ringing = true; this.settle(); }
  settle() { if (this.ringing && !this.waiting && !this.voices.size) this.close(); }
  close() {
    if (this.closed) return;
    this.ended = this.closed = true; this.voices.clear();
    holdAudio(this, null);
    if (this.context.state !== 'closed') Promise.resolve(this.context.close()).catch(() => {});
  }
}
