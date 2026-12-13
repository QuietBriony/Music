// Execute the actual Band Room scheduler with silent instrument stubs. No
// browser/audio is started. Test-only hooks are injected into the VM copy;
// the shipped runtime gains no API.
//
// Contract: a song that carries a drum transcription owns its crashes
// (including intentional rests). The v106 section-entry crash hint is only
// for pattern-only songs. Both the native ARCB clock (Tabasco default) and
// the legacy ?physical=0 clock run the same per-bar scheduler.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import vm from 'node:vm';

const source = readFileSync('band-room.js', 'utf8');
const end = source.lastIndexOf('\n})();');
assert.ok(end > 0, 'Band Room IIFE boundary must be present');
const hook = `
  window.__drumTest = {
    start(data, mode, native, offset) {
      state.songData = data;
      state.currentBandId = 'tabasco';
      state.currentSongId = 'scheduler-fixture-' + Math.random();
      state.barCount = 0; state.sectionIdx = 0; state.sectionBarStart = 0;
      state.loopA = null; state.loopB = null; state.pendingSeekOffsetSec = offset;
      currentMode = mode;
      drumKit = window.__silentKit;
      synthBass = window.__strings.bass;
      guitarSynth = window.__strings.guitar;
      voiceSynth = window.__strings.melody;
      physicalArcb = native ? { drums: drumKit } : null;
      // UI and bus ramps are outside this test's trigger contract.
      updateChordDisplay = () => null;
      updateSectionDisplay = () => {};
      rampInstrumentBusForSection = () => {};
      return scheduleBar();
    },
    native: () => currentMode === 'synth' && physicalArcbEnabled(),
    totalBars: () => playbackStructure().reduce((sum, sec) => sum + (Number(sec.bars) || 0), 0)
  };
`;

const BAR_SECONDS = 2;  // 120 BPM, 4/4
const SUB_SECONDS = 0.125;

function boot({ light, native, muted = false, ensemble = false, bpm = 120 }) {
  const barSeconds = 240 / bpm;
  const hits = [];
  const repeats = [];
  let bar = -1;
  const inert = () => ({
    addEventListener() {}, appendChild() {}, remove() {}, setAttribute() {},
    querySelector() { return null; }, querySelectorAll() { return []; },
    classList: { add() {}, remove() {}, toggle() {}, contains() { return false; } },
    style: {}, dataset: {}, textContent: '', value: '', checked: false
  });
  const elements = new Map();
  const document = {
    addEventListener() {}, body: inert(), documentElement: inert(),
    querySelector() { return null; }, querySelectorAll() { return []; },
    createElement: inert,
    getElementById(id) {
      if (!elements.has(id)) elements.set(id, inert());
      const el = elements.get(id);
      el.checked = !muted && (id === 'br-toggle-drums' ||
        (ensemble && ['br-toggle-bass', 'br-toggle-guitar', 'br-toggle-voice'].includes(id)));
      return el;
    }
  };
  const nav = { userAgent: light ? 'iPhone' : 'desktop', hardwareConcurrency: light ? 6 : 16, deviceMemory: light ? 4 : 16 };
  const Tone = {
    Transport: { bpm: { value: bpm }, scheduleRepeat(fn, interval, start) { repeats.push({ fn, interval, start }); return repeats.length; } },
    Frequency(note) { return { toNote: () => note }; },
    Time(note) { return { toSeconds: () => note === '4n' ? barSeconds / 4 : barSeconds / 16 }; }
  };
  const search = `?aiLight=${light ? 1 : 0}&physical=${native ? 1 : 0}`;
  const silentKit = Object.fromEntries(['kick', 'snare', 'hat', 'crash', 'ghost', 'fill'].map(cls => [cls, {
    triggerAttackRelease(...args) { hits.push({ cls, bar, time: args.at(-2), velocity: args.at(-1) }); }
  }]));
  silentKit._physical = native;
  const win = {
    document, navigator: nav, Tone, location: { search },
    localStorage: { getItem() { return null; }, setItem() {}, removeItem() {} },
    addEventListener() {}, dispatchEvent() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    __silentKit: silentKit,
    __strings: Object.fromEntries(['bass', 'guitar', 'melody'].map(cls => [cls, {
      _physical: native,
      triggerAttackRelease(notes, duration, time, velocity, options) {
        hits.push({ cls, notes: Array.isArray(notes) ? [...notes] : [notes], bar, time, duration, velocity,
          options: options && { ...options } });
      }
    }]))
  };
  const sandbox = {
    window: win, document, navigator: nav, Tone, localStorage: win.localStorage,
    location: win.location, matchMedia: win.matchMedia, URLSearchParams, console,
    performance: { now: () => 0 }, Event: class {},
    setTimeout() { return 0; }, setInterval() { return 0; }, clearTimeout() {}, clearInterval() {},
    requestAnimationFrame() { return 0; }, cancelAnimationFrame() {}
  };
  sandbox.globalThis = sandbox;
  vm.runInNewContext(source.slice(0, end) + hook + source.slice(end), sandbox, { filename: 'band-room.js' });

  return {
    hits,
    validate: win.BandRoomTestHooks.validatedEnsembleScore,
    start(data, mode = 'synth', offset = 0) {
      const resumeBar = win.__drumTest.start(data, mode, native, offset);
      assert.equal(repeats.length, 1, 'Scheduler must register exactly one bar repeat');
      const nativeClock = win.__drumTest.native();
      assert.equal(nativeClock, mode === 'synth' && native, 'Fixture must exercise the intended clock');
      assert.equal(typeof resumeBar === 'function', nativeClock, 'Only the native clock returns a resume-bar bootstrap');
      if (nativeClock) assert.equal(repeats[0].start, barSeconds, 'Native repeats start on the next bar boundary');
      // Mirror production: native start plays bar 0 through the bootstrap,
      // then the Transport repeat owns every later bar.
      return (n) => {
        bar = n;
        const time = n * barSeconds - offset;
        if (n === 0 && resumeBar) resumeBar(0);
        else repeats[0].fn(time);
      };
    },
    totalBars: () => win.__drumTest.totalBars()
  };
}

function run({ light, native, transcribed = true, mode = 'synth', muted = false, emptyLine = false, missingBar = false, section = 'chorus-1' }) {
  const room = boot({ light, native, muted });
  // [bar, step16, durSteps, CLASS(kick/snare/hat/crash), velocity]
  const events = [[0, 0.25, 1, 0, 0.73], [1, 0.5, 4, 3, 0.81], [1, 4.125, 1, 1, 0.67]];
  const data = {
    bpm: 120, key: 'G major', frames: [{ id: 'quiet', events: [], energy: 0 }],
    structure: [{ section: 'intro', bars: 1, frame_id: 'quiet' }, { section, bars: 1, frame_id: 'quiet' }],
    ...(transcribed ? { drum_line: { events: emptyLine ? [] : missingBar ? events.slice(0, 1) : events } } : {})
  };
  const playBar = room.start(data, mode);
  playBar(0);
  playBar(1);  // crosses intro -> lift section
  return room.hits.map(({ cls, time, velocity }) => ({ cls, time, velocity }));
}

const sectionCrash = (hits) => hits.filter(h => h.cls === 'crash' && h.time === BAR_SECONDS && h.velocity === 0.62);

for (const native of [true, false]) {
  for (const light of [true, false]) {
    const label = `${native ? 'native' : 'legacy'}/${light ? 'light' : 'full'}`;
    assert.deepEqual(run({ light, native }), [
      { cls: 'kick', time: 0.03125, velocity: 0.73 },
      { cls: 'crash', time: 2.0625, velocity: 0.81 },
      { cls: 'snare', time: 2.515625, velocity: 0.67 }
    ], `${label}: transcribed playback must preserve every fixture hit and add no section crash`);
    for (const section of ['chorus-1', 'bridge', 'outro', 'chant-b']) {
      assert.equal(run({ light, native, section }).filter(h => h.cls === 'crash').length, 1, `${label}: no generated crash over transcription at ${section}`);
      assert.equal(sectionCrash(run({ light, native, section, transcribed: false })).length, 1, `${label}: pattern-only songs keep the ${section} entry hint`);
    }
    assert.deepEqual(run({ light, native, muted: true }), [], `${label}: drum mute remains silent`);
    assert.deepEqual(run({ light, native, mode: 'stems' }), [], `${label}: original-stem mode never triggers synthetic drums`);
    assert.equal(run({ light, native, missingBar: true }).some(h => h.cls === 'crash'), false, `${label}: a missing transcription bar must not restore the section hint`);
    assert.equal(sectionCrash(run({ light, native, emptyLine: true })).length, 1, `${label}: an empty line is a pattern-only song`);
  }
}

// Real catalog sweep on the default Tabasco path (native clock): every crash
// the scheduler fires must be a transcribed crash row at its exact time and
// velocity. Full mode plays every transcribed crash; light may only thin.
const DRUM_CLASS = ['kick', 'snare', 'hat', 'crash'];
let songs = 0, crashes = 0, lifts = 0;
for (const file of readdirSync('presets').filter(f => /^drum-frames-tabasco-.+\.json$/.test(f)).sort()) {
  const data = JSON.parse(readFileSync(`presets/${file}`, 'utf8'));
  if (!data.drum_line?.events?.length) continue;
  songs++;
  lifts += data.structure.filter(s => /^(chorus|outro)/.test(s.section || '') || ['bridge', 'chant-b'].includes(s.section)).length;
  for (const light of [true, false]) {
    const room = boot({ light, native: true });
    const playBar = room.start(data);
    const total = room.totalBars();
    assert.ok(total > 0, `${file}: playback structure must have bars`);
    for (let n = 0; n < total; n++) playBar(n);
    const expected = data.drum_line.events
      .filter(row => DRUM_CLASS[Number(row[3])] === 'crash' && Number(row[0]) < total)
      .map(row => `${row[0]}@${Number(row[0]) * BAR_SECONDS + (Number(row[1]) || 0) * SUB_SECONDS}/${Math.min(1, Math.max(0.05, Number(row[4]) || 0.5))}`);
    const fired = room.hits.filter(h => h.cls === 'crash').map(h => `${h.bar}@${h.time}/${h.velocity}`);
    const pool = new Map();
    for (const key of expected) pool.set(key, (pool.get(key) || 0) + 1);
    for (const key of fired) {
      assert.ok(pool.get(key) > 0, `${file} ${light ? 'light' : 'full'}: crash ${key} is not in the transcription (generated section crash?)`);
      pool.set(key, pool.get(key) - 1);
    }
    if (!light) {
      assert.equal(fired.length, expected.length, `${file} full: every transcribed crash must play`);
      crashes += fired.length;
    }
  }
}
assert.ok(songs >= 7 && lifts > 0, 'The sweep must cover the transcribed Tabasco catalog and its lift sections');

console.log(`Band Room transcribed-drum scheduler check passed (native+legacy clock, light/full, real trigger timing, original mode, mute, pattern fallback; ${songs} transcribed songs / ${lifts} lift sections / ${crashes} crashes, no generated section crash).`);

// Capture all four parts at their actual score BPM. The optional dump feeds
// the offline measurements without adding an event recorder to the app.
const dump = {};
const report = JSON.parse(readFileSync('docs/arcb-ensemble-20261213.json', 'utf8'));
let totalRows = 0;
for (const file of readdirSync('presets').filter(f => /^drum-frames-tabasco-.+\.json$/.test(f)).sort()) {
  const data = JSON.parse(readFileSync('presets/' + file, 'utf8'));
  const song = data.song_id.slice('tabasco-'.length);
  const score = data.ensemble_refinement;
  const review = report.songs[song];
  assert.equal(score.method, report.method);
  const measured = JSON.stringify([score, data.vocal_melody?.events || []]);
  assert.equal(createHash('sha256').update(measured).digest('hex'), review.score_sha256,
    song + ' needs remeasurement after an annotation or guide change');
  assert.equal(score.hats.length, review.hat_error_ms.length);
  assert.ok(review.hat_error_ms.every(ms => ms >= 0 && ms <= 30));
  assert.equal(score.bass_rests.length, review.quiet_bass);
  assert.equal(score.melody_rests.length, review.quiet_melody);
  for (const [, , , other0, other1, mix0, mix1, accepted] of review.guitar) {
    assert.equal(accepted, other1 > other0 && mix1 > mix0);
  }
  assert.deepEqual(score.guitar_roots.map(([i,row,newRoot]) => [i,row[3],newRoot]),
    review.guitar.filter(row => row.at(-1)).map(row => row.slice(0,3)));
  const bpm = data.drum_line.bpm_fit, sub = 15 / bpm;
  const at = row => (row[0]*16 + row[1])*sub;
  const args = { native: true, ensemble: true, bpm };
  const validator = boot({ ...args, light: true }).validate;
  assert.ok(validator(data), song + ' must load all annotations');
  for (const [part, hash] of Object.entries(score.source_sha256)) {
    const path = part === 'premix' ? 'presets/tabasco-premix/' + song + '.m4a'
      : 'presets/tabasco-stems/' + song + '/' + part + '.mp3';
    assert.equal(createHash('sha256').update(readFileSync(path)).digest('hex'), hash);
  }
  const changes = [
    d => d.ensemble_refinement.bpm_fit++,
    d => d.ensemble_refinement.source_sha256.drums = '0'.repeat(64),
    d => d.ensemble_refinement.event_counts.bass_line++,
    d => d.ensemble_refinement.hats[0][3] = 0,
    d => d.ensemble_refinement.hats[0][4] = 1,
    d => d.ensemble_refinement.hats.unshift(d.ensemble_refinement.hats[0]),
    d => d.ensemble_refinement.bass_rests[0][1][1]++,
    d => d.ensemble_refinement.guitar_roots[0][2] = 80,
    d => d.ensemble_refinement.guitar_roots[0][1][3]++
  ];
  for (const change of changes) {
    const stale = structuredClone(data);
    change(stale);
    assert.equal(validator(stale), null, song + ' must discard invalid annotations');
  }
  const drums = [...data.drum_line.events, ...score.hats].sort((a,b) => at(a) - at(b));
  const remaining = (line, omitted) => {
    const rests = new Set(omitted.map(([i]) => i));
    return (line?.events || []).filter((row, i) => !rests.has(i));
  };
  const bass = remaining(data.bass_line, score.bass_rests);
  const melody = remaining(data.vocal_melody, score.melody_rests);
  const guitar = data.guitar_line.events;
  const roots = new Map(score.guitar_roots.map(([i, , root]) => [i, root]));
  const expected = { drums, bass, guitar, melody };
  assert.deepEqual(report.row_order.map(part => expected[part].length), review.after_rows);
  for (const [part, rows] of Object.entries(expected)) {
    const bars = new Map();
    for (const row of rows) {
      assert.ok(row.length === 5 && row.every(Number.isFinite) && row[1] >= 0 && row[1] < 16 && row[2] > 0);
      assert.ok(at(row) >= 0 && at(row) < data.performance_duration_s, song + ' ' + part + ' must stay in the recording');
      bars.set(row[0], (bars.get(row[0]) || 0) + 1);
    }
    assert.ok(Math.max(...bars.values()) <= (part === 'drums' ? 24 : 16));
  }
  if (song === 'electric-sheep') {
    assert.equal(data.vocal_melody.partial, true);
    assert.equal(melody.length, 34);
    assert.ok(melody.some(r => at(r) >= 130 && at(r) < 132));
  }
  if (song === 'tabasco') assert.equal(melody.length, 0);
  for (const light of [true, false]) {
    const room = boot({ ...args, light });
    const play = room.start(data);
    for (let n = 0; n < room.totalBars(); n++) play(n);
    const actual = {};
    for (const [part, rows] of Object.entries(expected)) {
      const events = room.hits.filter(hit => part === 'drums' ? DRUM_CLASS.includes(hit.cls) : hit.cls === part);
      assert.equal(events.length, rows.length, song + ' ' + part + ' runtime count');
      events.forEach((hit, i) => {
        const row = rows[i];
        assert.ok(Math.abs(hit.time - at(row)) < 1e-8, song + ' ' + part + ' onset ' + i);
        if (part === 'drums') assert.equal(hit.cls, DRUM_CLASS[row[3]]);
        if (part === 'guitar') {
          assert.ok(hit.notes.length > 0 && hit.notes.length <= 3 && hit.notes.every(Number.isFinite));
          const root = roots.get(i);
          if (root) assert.deepEqual(hit.notes, [root, root + 7, root + 12]);
        } else {
          assert.equal(hit.velocity, row[4]);
          if (part !== 'drums') assert.deepEqual(hit.notes, [row[3]]);
        }
      });
      actual[part] = events;
    }
    if (light) {
      dump[song] = actual;
      totalRows += room.hits.length;
    } else assert.deepEqual(actual, dump[song], song + ' native light/full parity');
  }
}
assert.equal(Object.keys(dump).length, 7);
// A seek after an attack must not replay that attack during the audio look-ahead.
for (const bpm of [96, 120, 144]) {
  const fixture = {
    bpm, frames: [{ id: 'f', events: [] }], structure: [{ section: 'intro', bars: 2, frame_id: 'f' }],
    ...Object.fromEntries(['drum_line','bass_line','guitar_line','vocal_melody'].map(key =>
      [key, { bpm_fit: bpm, events: [1,2,3,4].map(step => [0,step,1,key === 'drum_line' ? 0 : 48,.6]) }]))
  };
  const room = boot({ light: true, native: true, ensemble: true, bpm });
  room.start(fixture, 'synth', 3 * 15/bpm)(0);
  assert.equal(room.hits.length, 8);
  assert.equal(room.hits.filter(hit => Math.abs(hit.time) < 1e-8).length, 4);
  assert.ok(room.hits.every(hit => hit.time >= -1e-8));
}
console.log('Native ensemble PASS: ' + totalRows + ' scheduled rows, 7 songs, light/full, partial starts and stale-score fallback.');
if (process.argv.includes('--dump-schedule')) console.log(JSON.stringify(dump));
