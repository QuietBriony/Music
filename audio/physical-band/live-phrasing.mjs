// Extra live colours follow the measured beats, not a repeating metronome.
// All source material is either an existing played note or a generated buffer.
// Keep these separate from the transcription and its practice / speed modes.
export function livePhrases(sheet, data, pickup) {
  const step = 15000 / sheet.bpm;
  const parts = { drums: new Map(), guitar: new Map() };
  function add(part, ms, key, level, pitch = 1, duration = Infinity) {
    if (ms < 0 || ms >= sheet.length_ms) return;
    const bar = Math.floor(ms / (16*step));
    const events = parts[part];
    if (!events.has(bar)) events.set(bar, []);
    events.get(bar).push({ step: ms/step - 16*bar, key, level, pitch, duration });
  }
  // The inside of a closed hand is quieter on the way back. Only play
  // between active beats. Leave real subdivisions and rests alone.
  const beats = sheet.beats_ms, hits = sheet.drums;
  let first = 0;
  for (let i = 0; i+1 < beats.length; i++) {
    const start = beats[i], end = beats[i+1];
    while (first < hits.length && hits[first][0] < start-65) first++;
    let front = 0, back = 0, occupied = false;
    for (let j = first; j < hits.length && hits[j][0] < end+65; j++) {
      const [ms, , v] = hits[j];
      if (ms < start+64) front = Math.max(front, v);
      else if (ms > end-64) back = Math.max(back, v);
      else occupied = true;
    }
    if (occupied || !front || !back || end-start > 605) continue;
    const accent = (i-sheet.downbeat+4)%4;
    const at = (start+end)/2 + [12, 19, 9, 16][accent];
    const level = .59 * Math.sqrt(front*back)/100 * [1, .69, 1.06, .77][accent];
    add("drums", at, "brush", level, [1, .917, 1.073, .948][accent]);
  }
  if (!pickup) return parts;
  // Let a quiet cymbal rise under the singer. The first full hit shares
  // the drummer's actual landing, a little ahead of the measured beat.
  const start = pickup.breakAt * 1000, down = pickup.down * 1000;
  const span = (down-start)/1000 - .273;
  if (span > 1 && span < 4) add("drums", start+74, "lift", .312, 2.6/span);
  add("drums", down, "crash", .19, .94);

  // Under the Moon: short, open piano voicings for the refrain. Take
  // the low note from the bass player as each two-beat chord arrives.
  // Neither a guessed chord symbol nor a missing bass row forces a root.
  const colours = new Map([
    [34, [53, 56, 61]], [35, [51, 61, 66]], [30, [53, 58, 61]], [39, [55, 61, 65]]
  ]);
  const bass = data.bass_line.events.map(([b, s, len, note]) => ({
    ms: (b*16+s)*step, end: (b*16+s+len)*step, note
  }));
  for (let i = 444; i+4 < beats.length && i < 516; i += 4) {
    const ms = beats[i], width = beats[i+4] - ms;
    const held = bass.find(n => n.ms <= ms+80 && n.end > ms+80);
    const next = held || bass.find(n => n.ms > ms+80 && n.ms < ms+245);
    const notes = colours.get(next?.note);
    if (!notes || i === 448) continue;
    const opening = i === 444;
    const accent = (i-444)%8 === 0;
    const level = opening ? .324 : accent ? .21 : .15;
    notes.forEach((note, j) => {
      add("guitar", ms + [8, 29, 55][j], "keys", level * [1, .86, .73][j],
        note, (opening ? .79 : .38) * width / 1000);
    });
    const pluck = notes[accent ? 1 : 2] + (notes[2] > 65 && !accent ? 0 : 12);
    add("guitar", beats[i+1]+9, "pick", opening ? .48 : .51, pluck, .16);
    if (!opening && !accent)
      add("guitar", (beats[i+2]+beats[i+3])/2+14, "keys", .19, notes[0]+12, .18);
    if (!opening && accent) {
      // A quiet left-hand tap in the gap after the backbeat.
      const reply = (beats[i+2]+beats[i+3])/2 - 27;
      if (!hits.some(([ms, drum]) => drum === 1 && Math.abs(reply-ms)<80))
        add("drums", reply, "snare-soft", .168, 1.174, .095);
    }
  }
  return parts;
}

// A dry swish and an optional reverse wash. They stop with the drum
// fader and do not require an audio download or a second worker.
export function makeAir(context, crash, pickup) {
  const buffers = new Map();
  const rate = 32000;
  const short = context.createBuffer(1, Math.round(.134*rate), rate);
  const x = short.getChannelData(0);
  let state = 4321907, last = 0, lp = 0;
  function grain() {
    state ^= state << 13; state ^= state >>> 17; state ^= state << 5;
    const n = state / 2147483648;
    lp += .631 * (n-last-lp);
    last = n;
    return lp;
  }
  for (let i = 0; i < x.length; ++i) {
    const t = i/rate;
    x[i] = .162 * grain() * (1 - Math.exp(-t*175)) * Math.exp(-t*30)
      * (.69 + .31*Math.cos(179*t)) * Math.min(1, (x.length-1-i)/150);
  }
  buffers.set("drums:brush", short);
  if (pickup && crash?.getChannelData) {
    const wash = context.createBuffer(2, Math.round(2.6*rate), rate);
    const source = crash.getChannelData(0);
    for (const side of [0, 1]) {
      const channel = wash.getChannelData(side);
      for (let i = 0; i < channel.length; ++i) {
        const t = i/channel.length;
        const back = source[Math.floor((1-t)*(source.length-1)*(side ? .88 : .92))];
        const shape = t*t * Math.min(1, (channel.length-1-i)/3150);
        channel[i] = shape * (back * 2.03 + .086 * grain());
      }
    }
    buffers.set("drums:lift", wash);
  }
  return buffers;
}
