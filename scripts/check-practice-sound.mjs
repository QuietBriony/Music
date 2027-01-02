import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { mock } from 'node:test';

const session = { type: 'auto', log: [] };
const tracked = new Proxy(session, { set(target, key, value) { target[key] = value; if (key === 'type') target.log.push(value); return true; } });
const locks = { asked: 0, released: 0, answer: null };
const page = { visibilityState: 'visible', listeners: [], addEventListener(type, run) { if (type === 'visibilitychange') this.listeners.push(run); } };
Object.defineProperty(globalThis, 'navigator', { configurable: true, value: {
  audioSession: tracked,
  wakeLock: { request() { locks.asked++; return new Promise((resolve, reject) => { locks.answer = { grant() { const lock = { listeners: [], addEventListener(_, run) { this.listeners.push(run); }, async release() { locks.released++; for (const run of this.listeners) run(); } }; resolve(lock); return lock; }, refuse: () => reject(new Error('NotAllowedError')) }; }); } }
} });
globalThis.document = page;
// The same versioned module instances the page shares.
const shell = readFileSync('practice/sw.js', 'utf8'), version = /const VERSION = '(\d+)'/.exec(shell)[1];
const { PracticeOutput, LEVELS } = await import(`../practice/practice-output.mjs?v=${version}`);
const { holdScreen } = await import(`../practice/device-session.mjs?v=${version}`);

const param = value => ({ value, moves: [], setValueAtTime(v, t) { this.moves.push(['set', v, t]); }, linearRampToValueAtTime(v, t) { this.moves.push(['ramp', v, t]); }, exponentialRampToValueAtTime() {}, cancelScheduledValues(t) { this.moves.push(['cancel', t]); } });
// Every node remembers where it goes; synthesis can be made to cost time.
function fakeContext({ sampleRate = 8000, cost = 0 } = {}) {
  const listeners = [], node = extra => ({ to: [], connect(target) { this.to.push(target); return target; }, disconnect() {}, ...extra });
  const ctx = {
    sampleRate, currentTime: 1, state: 'suspended', destination: node(), sources: [], renders: 0, closes: 0,
    addEventListener: (type, run) => listeners.push(run),
    enter(state) { this.state = state; for (const run of listeners) run(); },
    async resume() { this.enter('running'); },
    async close() { this.closes++; this.enter('closed'); },
    createGain: () => node({ gain: param(1) }),
    createWaveShaper: () => node({ curve: null }),
    createDynamicsCompressor: () => node({ threshold: param(0), knee: param(0), ratio: param(1), attack: param(0), release: param(0) }),
    createBuffer(_, length) { ctx.renders++; ctx.currentTime += cost; const data = new Float32Array(length); return { getChannelData: () => data }; },
    createBufferSource() { const ended = []; const source = node({ started: null, stopped: [], addEventListener: (_, run) => ended.push(run), start(t) { this.started = t; }, stop(t) { this.stopped.push(t); }, end() { for (const run of ended) run(); } }); ctx.sources.push(source); return source; }
  };
  return ctx;
}
const opened = (ctx, hooks) => new PracticeOutput(() => ctx, hooks);
const tick = () => new Promise(resolve => setImmediate(resolve));

// One string is never shaped; anything louder than a chord should be stays
// under -3 dBFS, and silence stays silent.
{
  const ctx = fakeContext(), out = opened(ctx), curve = out.single.to[0].curve, middle = (curve.length - 1) / 2;
  const through = x => { const at = middle + x * out.single.gain.value * middle, i = Math.floor(at), f = at - i; return curve[i] * (1 - f) + (curve[i + 1] ?? curve[i]) * f; };
  assert.equal(through(0), 0);
  for (const level of [LEVELS.sanshin.note, LEVELS.guitar.reference, LEVELS.sanshin.reference]) assert.ok(Math.abs(through(level * .88) - level * .88) < 1e-4, 'A single string must leave untouched');
  for (const x of [1, 2, 3.9, -1, -3.9]) assert.ok(Math.abs(through(x)) <= 10 ** (-3 / 20), 'The total stays under -3 dBFS');
  assert.ok(through(.9) > through(.7), 'Louder input must not fold back');
  out.close();
}
// Strings of one chord share one clock reading, however long synthesis takes.
// A stop must not throw finished strings away.
{
  const ctx = fakeContext({ cost: .05 }), out = opened(ctx); await out.resume();
  out.strum([40, 45, 50, 55], { length: .8, gap: .024, volume: .1 });
  const starts = ctx.sources.map(s => s.started);
  starts.slice(1).forEach((t, i) => assert.ok(Math.abs(t - starts[i] - .024) < 1e-9, `Uneven strum ${starts}`));
  assert.ok(starts[0] >= ctx.currentTime); assert.equal(ctx.renders, 4); out.close();
  const again = fakeContext(), next = opened(again); await next.resume();
  next.strum([40, 45, 50, 55], { length: .8, gap: .024, volume: .1 }); assert.equal(again.renders, 0, 'Finished strings survive a stop'); next.close();
  const other = fakeContext({ sampleRate: 11025 }), third = opened(other); await third.resume();
  third.strum([40], { length: .8, gap: .024, volume: .1 }); assert.equal(other.renders, 1, 'Another sample rate needs its own strings'); third.close();
}
mock.timers.enable({ apis: ['setTimeout'] });
// A stop glides down before closing; nothing new may start meanwhile.
{
  const ctx = fakeContext(), out = opened(ctx); await out.resume();
  assert.ok(out.pluck(60, { instrument: 'sanshin', volume: .4 })); out.fade();
  const ramp = out.master.gain.moves.at(-1);
  assert.deepEqual([ramp[0], ramp[1]], ['ramp', 0]); assert.ok(ramp[2] - ctx.currentTime >= .06 && ramp[2] - ctx.currentTime <= .12);
  assert.equal(ctx.closes, 0); assert.equal(out.pluck(62, { instrument: 'sanshin', volume: .4 }), null);
  mock.timers.tick(200); assert.equal(ctx.closes, 1); out.close(); assert.equal(ctx.closes, 1);
}
{ // Microphone-only contexts give the device back at once.
  const ctx = fakeContext(), out = opened(ctx); await out.resume(); out.fade(); assert.equal(ctx.closes, 1);
}
// The last answer is pressed while sound is still waking up: it must be heard
// to its end, and only then is the output closed.
{
  const ctx = fakeContext(), out = opened(ctx); let wake;
  ctx.resume = () => new Promise(resolve => { wake = () => { ctx.enter('running'); resolve(); }; });
  const playing = out.whenReady(o => o.pluck(64, { instrument: 'sanshin', volume: .4 }));
  out.ringOut(); assert.equal(ctx.closes, 0);
  wake(); await playing; assert.equal(ctx.sources.length, 1); assert.equal(ctx.closes, 0, 'The last note keeps ringing');
  ctx.sources[0].end(); assert.equal(ctx.closes, 1);
}
// Interruptions are reported once sound had really started, and a silent
// resume() gives up with words instead of waiting for ever.
{
  const heard = [], ctx = fakeContext(), out = opened(ctx, { onInterrupt: o => heard.push(o) });
  ctx.enter('suspended'); assert.equal(heard.length, 0); await out.resume();
  ctx.enter('interrupted'); assert.deepEqual(heard, [out]); assert.equal(ctx.closes, 0);
  ctx.resume = () => new Promise(() => {});
  const failed = assert.rejects(out.resume(), /もう一度/); mock.timers.tick(3000); await failed;
  out.close(); ctx.enter('closed'); assert.equal(heard.length, 1);
}
// The silent switch belongs to the player: sounding never claims the phone's
// audio session, so a silenced phone stays silent.
{
  const out = opened(fakeContext()); await out.resume(); out.pluck(60, { instrument: 'sanshin', volume: .4 }); out.fade(); out.close();
  assert.deepEqual([session.type, session.log], ['auto', []], 'Sound must obey the silent switch');
  for (const file of readdirSync('practice').filter(name => name.endsWith('.mjs'))) assert.ok(!readFileSync(`practice/${file}`, 'utf8').includes('audioSession'), `${file} must leave the silent switch alone`);
}
mock.timers.reset();
// Screen: kept only while practising, returned even when the phone answers late.
{
  holdScreen('practice', true); holdScreen('practice', true); assert.equal(locks.asked, 1);
  const lock = locks.answer.grant(); await tick(); holdScreen('practice', false); await tick(); assert.equal(locks.released, 1);
  holdScreen('practice', true); assert.equal(locks.asked, 2); holdScreen('practice', false); locks.answer.grant(); await tick(); assert.equal(locks.released, 2, 'A late lock is released');
  holdScreen('practice', true); const taken = locks.answer.grant(); await tick();
  for (const run of taken.listeners) run(); page.visibilityState = 'hidden'; for (const run of page.listeners) run(); assert.equal(locks.asked, 3);
  page.visibilityState = 'visible'; for (const run of page.listeners) run(); assert.equal(locks.asked, 4, 'Still practising: take the screen back');
  locks.answer.refuse(); await tick();
  for (let i = 0; i < 50; i++) holdScreen('practice', true); await tick(); assert.equal(locks.asked, 4, 'A refusal is not repeated while the song runs');
  holdScreen('practice', false);
  for (const run of page.listeners) run(); assert.equal(locks.asked, 4, 'Nothing running: leave the screen alone');
  holdScreen('practice', true); assert.equal(locks.asked, 5, 'The next start may ask again'); locks.answer.refuse(); await tick(); holdScreen('practice', false);
  assert.ok(lock);
}
// Everything the modules import must be in the offline shell.
for (const file of readdirSync('practice').filter(name => name.endsWith('.mjs'))) for (const [, name] of readFileSync(`practice/${file}`, 'utf8').matchAll(/from '\.\/([^']+)'/g)) assert.ok(shell.includes(`'./${name}'`), `Offline shell is missing ${name}`);
console.log('Practice sound: untouched single strings, -3 dBFS ceiling, even strums, soft stops, a ringing last note, interruptions, silent switch and screen hold PASS');
