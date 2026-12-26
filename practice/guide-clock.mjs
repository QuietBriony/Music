// A score second is independent of playback speed. Only the conversion to
// AudioContext time changes. Never retune a pluck or replay an attack.
export const guideTempo = value => {
  const tempo = Number(value);
  return [42.5, 60, 85, 110].includes(tempo) ? tempo : 85;
};

export function countInBeats(position, beat, count) {
  return Math.min(count, Math.max(0, Math.ceil(-position / beat)));
}

// Queue the next downbeat before the visible playhead crosses a loop seam.
// The cursor survives that crossing, so the first attack is never repeated.
export function guideQueue(events, span, play) {
  let pass = 0, index = 0;
  return (round, through, repeat) => {
    if (!events.length) return;
    if (pass < round) { pass = round; index = 0; }
    const last = repeat ? round + 1 : round;
    while (pass <= last) {
      const start = pass * span;
      while (index < events.length) {
        const event = events[index], position = start + event.time;
        if (position >= through) return;
        play(event, position);
        index++;
      }
      pass++;
      index = 0;
    }
  };
}

export class GuideClock {
  constructor(startTime, leadIn, tempo) {
    this.origin = startTime;
    this.offset = -leadIn;
    this.rate = guideTempo(tempo) / 85;
    this.queuedUntil = -Infinity;
  }

  // A pluck or count-in click may already be queued up to 120 ms ahead.
  // Drain just those onsets before anchoring the new rate at the same point.
  frame(now, tempo) {
    const position = this.offset + (now - this.origin) * this.rate;
    const requested = guideTempo(tempo) / 85;
    if (requested !== this.rate && now >= this.queuedUntil) {
      this.origin = now;
      this.offset = position;
      this.rate = requested;
    }
    const through = position + (requested === this.rate ? .12 * this.rate : 0);
    return { position, through, rate:this.rate };
  }

  schedule(position) {
    const when = this.origin + (position - this.offset) / this.rate;
    this.queuedUntil = Math.max(this.queuedUntil, when);
    return when;
  }
}
