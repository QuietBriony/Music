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
  const at = (height, bottom) => () => ({ height, bottom });
  const dock = element({ position: "fixed", getBoundingClientRect: at(120, 836) });
  // 案内が出た時は隠れていて、後から出てくる物：再生中の停止ボタン、全面の窓、上に出る知らせ。
  const pause = element({ position: "fixed", bottom: "12px", getBoundingClientRect: at(0, 0) });
  const sheet = element({ position: "fixed", top: "0px", bottom: "0px", getBoundingClientRect: at(0, 0) });
  const hint = element({ position: "fixed", top: "8px", getBoundingClientRect: at(0, 0) });
  const shell = element({ position: "fixed", overflowY: "auto", getBoundingClientRect: () => ({ height: 832, bottom: 838 }) });
  const body = element({ bar: null, spoken: null, isConnected: true, getBoundingClientRect: () => ({ height: 3000, bottom: 3000 }), querySelectorAll: () => [shell, dock, pause, sheet, hint],
    append(node) { if (node.id === "app-update") { this.bar = node; seen.bars++; } else this.spoken = node; } });
  const document = { body, getElementById: (id) => ({ "br-update-check": check, "br-update-status": status })[id] ?? null,
    baseURI: "https://test/band-room",
    querySelectorAll: (selector) => selector === "template" ? [{ content: { querySelectorAll: () => [link("band-room.js?v=br-1")] } }] : [link("app-update.js?v=1")],
    createElement: () => { const buttons = [element(), element()]; return element({ innerHTML: "", remove() { body.bar = null; }, buttons, querySelectorAll: () => buttons }); } };
  const watch = { on: false, add: null };
  class MutationObserver { constructor(fn) { watch.add = (...nodes) => fn([{ addedNodes: nodes }]); } observe(node, options) { watch.on = node === body && options.subtree; } disconnect() { watch.on = false; } }
  const window = element({ innerHeight: 844, innerWidth: 390, location: { reload() { seen.reloads++; } } });
  class MessageChannel { constructor() { this.port1 = {}; this.port2 = { other: this.port1 }; } }
  vm.runInNewContext(source, { navigator: { serviceWorker }, document, window, MessageChannel, MutationObserver, URL, console: { warn() {} }, clearTimeout,
    getComputedStyle: (node) => ({ position: node.position || "static", overflowY: node.overflowY || "visible", paddingBottom: node.style.paddingBottom || "0px", top: node.top || "auto", bottom: node.bottom || "auto" }),
    setTimeout: (fn, ms) => setTimeout(fn, ms >= 3000 ? 15 : 1) });
  await window.fire("load");
  await settle();
  return { seen, check, status, body, dock, shell, pause, sheet, hint, at, watch, window, serviceWorker, registration };
}
const wait = () => new Promise((resolve) => setTimeout(resolve, 15));
const press = async (page) => { await page.check.fire("click"); await settle(); };

for (const file of ["band-room.html", "fm.html", "index.html"]) {
  const html = readFileSync(file, "utf8");
  assert.equal((html.match(/<script src="app-update\.js\?v=\d+" defer><\/script>/g) || []).length, 1, `${file} は共通の案内を1回だけ読む`);
  assert.doesNotMatch(html, /serviceWorker\.register|location\.reload/, `${file} に別の登録や読み直しを残さない`);
}

{ // もう新しい画面：何も出さず、読み直さない。
  const page = await open();
  assert.equal(page.body.bar, null);
  assert.equal(page.body.spoken.textContent, "", "案内がなければ読み上げない");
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
  assert.equal(page.pause.style.translate, "0 -48px", "再生してから出る停止ボタンも、先に逃がしておく");
  assert.match(page.sheet.style.paddingBottom, /48px/, "後から開く全面の窓は、下に余白を足す");
  assert.deepEqual([page.hint.style.translate, page.hint.style.paddingBottom], [undefined, undefined], "上に出る物は動かさない");
  // 案内の後に足された部品（後で届く演奏の面、音の失敗の知らせ）も逃がす。二重には動かさない。
  const late = element({ nodeType: 1, isConnected: true, position: "fixed", getBoundingClientRect: page.at(40, 844), querySelectorAll: () => [] });
  assert.ok(page.watch.on, "画面の途中に足される部品も見る");
  page.watch.add(late, { nodeType: 3 });
  page.watch.add(late, Object.assign(page.shell, { nodeType: 1, isConnected: true, querySelectorAll: () => [] }));
  await wait();
  assert.equal(late.style.translate, "0 -48px", "後から足された部品にも重ねない");
  assert.equal(page.shell.style.paddingBottom, "calc(0px + 48px)", "同じ物に二重に足さない");
  // 向きが変わったら計算し直す。下に来なくなった物は元へ戻す。
  page.dock.getBoundingClientRect = page.at(120, 300); page.window.innerWidth = 844;
  await page.window.fire("resize"); await wait();
  assert.deepEqual([page.dock.style.translate, page.pause.style.translate], [undefined, "0 -48px"], "向きが変わったら計算し直す");
  page.dock.getBoundingClientRect = page.at(120, 836); page.window.innerWidth = 390;
  await page.window.fire("resize"); await wait();
  assert.equal(page.dock.style.translate, "0 -48px");
  assert.match(page.body.spoken.textContent, /新しい版/, "読み上げの枠は先に置き、案内が出た時に文字を入れる");
  await page.serviceWorker.fire("controllerchange"); await settle();
  assert.equal(page.seen.bars, 1, "案内は1つだけ");
  assert.equal(page.seen.reloads, 0, "勝手に読み直さない（再生・録音を守る）");
  await page.body.bar.buttons[1].fire("click");
  assert.equal(page.body.bar, null);
  for (const node of [page.dock, page.shell, page.pause, page.sheet]) assert.deepEqual([node.style.translate, node.style.paddingBottom], [undefined, undefined], "閉じたら操作部と余白を元へ戻す");
  assert.deepEqual([page.watch.on, page.body.spoken.textContent], [false, ""], "閉じたら見張りも終える");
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
