// 画面も音も出さない検査のための、偽の部品と偽の時計。
// requestAnimationFrame は動かさない（画面を隠した時と同じ）。
export const settle = async () => { for (let i = 0; i < 40; i += 1) await Promise.resolve(); };

export class FakeElement extends EventTarget {
  constructor(id = "", dataset = {}) {
    super();
    Object.assign(this, { id, dataset, attributes: {}, children: [], style: {}, value: "", textContent: "", hidden: false });
    const classes = new Set();
    this.classList = {
      add: (...names) => names.forEach((name) => classes.add(name)),
      remove: (...names) => names.forEach((name) => classes.delete(name)),
      toggle: (name, on = !classes.has(name)) => (on ? classes.add(name) : classes.delete(name)),
      contains: (name) => classes.has(name)
    };
  }
  setAttribute(name, value) { this.attributes[name] = String(value); }
  getAttribute(name) { return this.attributes[name] ?? null; }
  removeAttribute(name) { delete this.attributes[name]; }
  append(...nodes) { this.children.push(...nodes); }
  appendChild(node) { this.children.push(node); return node; }
  replaceChildren(...nodes) { this.children = nodes; }
  closest() { return this; }
  querySelector() { return null; }
  querySelectorAll(selector) {
    const key = /data-([a-z]+)/.exec(selector)?.[1];
    return this.children.filter((child) => child.dataset[key]);
  }
}

// 時計は advance() でだけ進む。
export function createClock() {
  let now = 1000;
  let timerId = 0;
  const timers = new Map();
  const schedule = (callback, ms = 0, every = 0) => {
    timers.set(++timerId, { callback, at: now + Math.max(0, ms), every });
    return timerId;
  };
  const wait = (ms) => new Promise((resolve) => schedule(resolve, ms));
  async function advance(ms) {
    const until = now + ms;
    for (;;) {
      await settle();
      const due = [...timers].filter(([, timer]) => timer.at <= until).sort((a, b) => a[1].at - b[1].at)[0];
      if (!due) break;
      const [id, timer] = due;
      now = Math.max(now, timer.at);
      if (timer.every) timer.at = now + timer.every; else timers.delete(id);
      timer.callback();
    }
    now = until;
    await settle();
  }

  return {
    advance,
    stall: (ms) => { now += ms; },      // 画面が固まり、時間だけ過ぎる
    wait,
    globals: {
      performance: { now: () => now },
      Date: class extends Date { static now() { return now; } },
      setTimeout: (callback, ms) => schedule(callback, ms),
      setInterval: (callback, ms) => schedule(callback, ms, ms),
      clearTimeout: (id) => timers.delete(id),
      clearInterval: (id) => timers.delete(id),
      requestAnimationFrame: () => 1,
      cancelAnimationFrame() {}
    }
  };
}
