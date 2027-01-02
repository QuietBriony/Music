// 更新の案内（app-update.js）。Band Room・Hazama FM・Core Rig が同じ物を使う。
// 守る事：確かめるだけでは再生・録音を止めない。読み直すのは押した時だけ。
//         開いた画面がもう新しい版なら、案内を出さない。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";

const source = readFileSync("app-update.js", "utf8");
const link = (src) => ({ getAttribute: (name) => name === "src" ? src : null });
const settle = async () => { for (let i = 0; i < 8; i++) await new Promise((resolve) => setImmediate(resolve)); };

function element(extra = {}) {
  return { hidden: true, disabled: false, textContent: "", style: {}, handlers: {}, children: [], offsetHeight: 48,
    setAttribute() {}, addEventListener(type, fn) { (this.handlers[type] ??= []).push(fn); },
    removeEventListener(type, fn) { this.handlers[type] = (this.handlers[type] || []).filter((f) => f !== fn); },
    fire(type, event = {}) { return Promise.all((this.handlers[type] || []).map((fn) => fn(event))); },
    contains(node) { return node === this; }, ...extra };
}

// pageCurrent: 開いている画面がPWAと同じ版か（null は答えない古いPWA）
async function open({ button = true, pageCurrent = true, register = true, failure = false, installing = null, waiting = false } = {}) {
  const seen = { reloads: 0, updates: 0, skipped: 0, asked: [], bars: 0 };
  const worker = element({ state: "activated", postMessage(data, ports) {
    if (data.type === "SKIP_WAITING") seen.skipped++;
    if (data.type === "RELEASE_CHECK") { seen.asked.push(data.files); if (pageCurrent !== null) ports[0].other.onmessage({ data: { current: pageCurrent } }); }
  } });
  const incoming = installing && element({ state: "installing" });
  const registration = element({ waiting: waiting ? worker : null, active: worker, installing: incoming, async update() {
    seen.updates++;
    if (failure) throw new Error("offline");
    if (incoming) setTimeout(() => { incoming.state = installing; incoming.fire("statechange"); }, 1);
  } });
  const serviceWorker = element({ controller: worker, register: async () => { if (!register) throw new Error("blocked"); return registration; } });
  const check = button ? element() : null, status = button ? element() : null;
  const dock = element({ position: "fixed", getBoundingClientRect: () => ({ height: 120, bottom: 836 }) });
  const shell = element({ position: "fixed", overflowY: "auto", getBoundingClientRect: () => ({ height: 832, bottom: 838 }) });
  const body = element({ bar: null, getBoundingClientRect: () => ({ height: 3000, bottom: 3000 }), append(node) { this.bar = node; seen.bars++; }, querySelectorAll: () => [shell, dock] });
  const document = { body, getElementById: (id) => ({ "br-update-check": check, "br-update-status": status })[id] ?? null,
    baseURI: "https://test/band-room",
    querySelectorAll: (selector) => selector === "template" ? [{ content: { querySelectorAll: () => [link("band-room.js?v=br-1")] } }] : [link("app-update.js?v=1")],
    createElement: () => { const buttons = [element(), element()]; return element({ innerHTML: "", remove() { body.bar = null; }, buttons, querySelectorAll: () => buttons }); } };
  const window = element({ innerHeight: 844, location: { reload() { seen.reloads++; } } });
  class MessageChannel { constructor() { this.port1 = {}; this.port2 = { other: this.port1 }; } }
  vm.runInNewContext(source, { navigator: { serviceWorker }, document, window, MessageChannel, URL, console: { warn() {} }, clearTimeout,
    getComputedStyle: (node) => ({ position: node.position || "static", overflowY: node.overflowY || "visible", paddingBottom: "0px" }),
    setTimeout: (fn, ms) => setTimeout(fn, ms >= 3000 ? 15 : ms) });
  await window.fire("load");
  await settle();
  return { seen, check, status, body, dock, shell, serviceWorker, registration };
}
const press = async (page) => { await page.check.fire("click"); await settle(); };

for (const file of ["band-room.html", "fm.html", "index.html"]) {
  const html = readFileSync(file, "utf8");
  assert.equal((html.match(/<script src="app-update\.js\?v=\d+" defer><\/script>/g) || []).length, 1, `${file} は共通の案内を1回だけ読む`);
  assert.doesNotMatch(html, /serviceWorker\.register|location\.reload/, `${file} に別の登録や読み直しを残さない`);
}

{ // もう新しい画面：何も出さず、読み直さない。
  const page = await open();
  assert.equal(page.body.bar, null);
  assert.ok(page.seen.asked[0].includes("https://test/band-room.js?v=br-1"), "画面が指す部品の番号で確かめる（後から読む物も）");
  await page.serviceWorker.fire("controllerchange"); await settle();
  assert.equal(page.body.bar, null, "新しいPWAへ替わっても、画面がもう新しければ案内しない");
  await press(page);
  assert.match(page.status.textContent, /最新/);
  assert.equal(page.body.bar, null);
  assert.equal(page.check.disabled, false);
  assert.ok(page.seen.updates >= 2, "起動時の確認と、ボタンの確認は別に動く");
  assert.equal(page.seen.reloads, 0);
}
{ // 前の版の画面：1行だけ出し、押すまで読み直さない。下の操作部は上へ逃がす。
  const page = await open({ pageCurrent: false });
  assert.ok(page.body.bar);
  assert.match(page.body.bar.innerHTML, /white-space:nowrap/);
  assert.equal(page.dock.style.translate, "0 -48px", "下に固定された操作部に重ねない");
  assert.equal(page.shell.style.translate, undefined, "画面いっぱいの土台は動かさない");
  assert.match(page.shell.style.paddingBottom, /48px/, "縦に動く面は、最後まで見えるように余白を足す");
  await page.serviceWorker.fire("controllerchange"); await settle();
  assert.equal(page.seen.bars, 1, "案内は1つだけ");
  assert.equal(page.seen.reloads, 0, "勝手に読み直さない（再生・録音を守る）");
  await page.body.bar.buttons[1].fire("click");
  assert.equal(page.body.bar, null);
  assert.deepEqual([page.dock.style.translate, page.shell.style.paddingBottom], [undefined, undefined], "閉じたら操作部と余白を元へ戻す");
  await press(page);
  assert.match(page.status.textContent, /再生・録音は止まります/);
  await page.body.bar.buttons[0].fire("click");
  assert.equal(page.seen.reloads, 1, "押した時だけ開き直す");
}
{ // 待っている更新があれば、先に替わるのを待ってから開き直す。
  const page = await open({ pageCurrent: false, waiting: true, button: false });
  await page.body.bar.buttons[0].fire("click");
  assert.deepEqual([page.seen.skipped, page.seen.reloads], [1, 0]);
  await page.serviceWorker.fire("controllerchange");
  assert.equal(page.seen.reloads, 1);
}
{ // 取り込みの途中なら終わるまで待つ。欠けて見送られた時は、確認できなかったと伝える。
  const done = await open({ installing: "activated" });
  await done.check.fire("click"); await settle();
  assert.match(done.status.textContent, /最新/);
  const failed = await open({ installing: "redundant" });
  await failed.check.fire("click"); await settle();
  assert.match(failed.status.textContent, /確認できませんでした/);
}
for (const options of [{ failure: true }, { pageCurrent: null }]) { // 圏外、答えない古いPWA
  const page = await open(options);
  await press(page); await new Promise((resolve) => setTimeout(resolve, 40));
  assert.match(page.status.textContent, /確認できませんでした/);
  assert.equal(page.check.disabled, false);
  assert.equal(page.body.bar, null);
  assert.equal(page.seen.reloads, 0);
}
{ // PWAを登録できない端末では、ふつうの再読み込みに替わる。
  const page = await open({ register: false });
  assert.deepEqual([page.check.hidden, page.check.textContent], [false, "再読み込み"]);
  await page.check.fire("click");
  assert.equal(page.seen.reloads, 1);
}
console.log("更新の案内: 新しい画面では出さない・1行・操作部を避ける・押した時だけ開き直す・圏外と途中の失敗");
