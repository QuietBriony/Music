// SYNC を押した後の行き先リンクを、本物の部品で組み立てて確かめる。
// 兄弟アプリと Desk が受け取れる形か、渡してはいけない物が混ざらないかを見る。
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { inflateRawSync } from "node:zlib";

const sandbox = { URL, TextEncoder, Blob, Response, CompressionStream, btoa, console };
sandbox.window = sandbox;
vm.createContext(sandbox);
for (const file of ["audio/music-stack-routing.js", "audio/sync-handoff.js"]) {
  vm.runInContext(readFileSync(file, "utf8"), sandbox, { filename: file });
}
const { MusicSyncHandoff: handoff, MusicStackRoutes: routes } = sandbox;

const part = () => ({ textContent: "", href: "", hidden: false, attributes: {}, setAttribute(name, value) { this.attributes[name] = value; } });
function box() {
  const parts = { title: part(), reason: part(), open: part(), desk: part() };
  return { hidden: true, parts, querySelector: (selector) => parts[/data-sync-(\w+)/.exec(selector)[1]] };
}
function payloadFor(genre, extra = {}) {
  const next = routes.routingRecommendation({
    selfReview: { densityRisk: 0.2, lowEndRisk: 0.1, brightnessRisk: 0.1, restraintScore: 0.8, referenceFit: 0.7 },
    parts: { energy: 0.3, resource: 0.2, creation: 0.2, body: 0.2, voidness: 0.2, circle: 0.6, observer: 0.5 },
    gradient: { micro: 0.2, ghost: 0.1, haze: 0.4, memory: 0.5 },
    kits: { technoKit: 0.1, pressureKit: 0.1, spaceKit: 0.2, ambientKit: 0.5, idmKit: 0.1 },
    activePads: [],
    hazamaFm: { active: true, genre, listening_trace: { current_genre: genre, bpm: 96, dwell_ms_by_genre: { [genre]: 60000 } } }
  });
  return { schema: "qb.music-stack.packet-sync.v1", packet: { routing: { openclaw: { next_action: next } } }, ...extra };
}
const decode = (href) => {
  const match = /^https:\/\/quietbriony\.github\.io\/openclaw\/#sync=1\.([zj])\.([\w-]+)$/.exec(href);
  assert.ok(match, `Desk のリンクの形: ${href.slice(0, 90)}`);
  const bytes = Buffer.from(match[2], "base64url");
  return JSON.parse((match[1] === "z" ? inflateRawSync(bytes) : bytes).toString("utf8"));
};

// 1. 行き先ごとの「開く」。兄弟アプリにだけ設定が付く。理由は日本語1行。
const expected = {
  ambient: ["namima", "https://quietbriony.github.io/namima/"],
  lofi: ["chill", "https://quietbriony.github.io/chill/session.html"],
  jazz: ["chill", "https://quietbriony.github.io/chill/session.html"],
  piano: ["chill", "https://quietbriony.github.io/chill/session.html"],
  funk: ["Drum Floor", "https://quietbriony.github.io/drum-floor/"],
  techno: ["Core Rig", "https://music-stack.pages.dev/"],
  any: ["Core Rig", "https://music-stack.pages.dev/"]
};
for (const [genre, [name, base]] of Object.entries(expected)) {
  const root = box();
  const payload = payloadFor(genre);
  await handoff.show(root, { payload, from: "fm", genre, energy: "high", bpm: 95.6 });
  const { title, reason, open, desk } = root.parts;
  assert.equal(root.hidden, false);
  assert.equal(title.textContent, `次は ${name}`);
  assert.match(reason.textContent, /[ぁ-ん]/, `${genre}: 理由は日本語`);
  assert.ok(reason.textContent.length <= 40, `${genre}: 理由は1行に収める`);
  const url = new URL(open.href);
  assert.equal(url.origin + url.pathname, base);
  assert.deepEqual(
    Object.fromEntries(url.searchParams),
    name === "Core Rig" ? {} : { from: "fm", g: genre, energy: "high", bpm: "96" }
  );
  assert.equal(desk.hidden, false);
  assert.deepEqual(decode(desk.href), JSON.parse(JSON.stringify(payload)), "Desk へは今のSYNCの中身がそのまま届く");
}

// 2. 分からない項目、受け側が捨てる値は付けない。
assert.equal(handoff.siblingUrl("https://example.test/a?scene=night", { from: "core", genre: "any", energy: "", bpm: 20 }), "https://example.test/a?scene=night&from=core");
assert.equal(handoff.siblingUrl("https://example.test/", { from: "fm", genre: "<b>", energy: "max", bpm: NaN }), "https://example.test/?from=fm");

// 3. いる画面がそのまま行き先の時は「開く」を出さない。Desk が行き先なら1つだけ。
{
  const here = box();
  await handoff.show(here, { payload: payloadFor("techno"), from: "core", here: true });
  assert.equal(here.parts.open.hidden, true);
  assert.equal(here.parts.title.textContent, "このまま、ここで");
  const root = box();
  const payload = payloadFor("lofi");
  payload.packet.routing.openclaw.next_action.destination = "openclaw";
  await handoff.show(root, { payload, from: "core" });
  assert.equal(root.parts.desk.hidden, true);
  assert.deepEqual(decode(root.parts.open.href), JSON.parse(JSON.stringify(payload)));
}

// 4. 大きすぎる時は付けずに開けるようにする。圧縮が無い端末でも渡せる。
{
  const noise = Array.from({ length: 30000 }, (_, i) => String.fromCharCode(33 + (i * 7919 + (i * i) % 8191) % 90)).join("");
  assert.equal(await handoff.deskUrl("https://quietbriony.github.io/openclaw/", { noise }), "https://quietbriony.github.io/openclaw/");
  delete sandbox.CompressionStream;
  const plain = await handoff.deskUrl("https://quietbriony.github.io/openclaw/", { name: "空気" });
  assert.match(plain, /#sync=1\.j\./);
  assert.deepEqual(decode(plain), { name: "空気" });
}

console.log("SYNC handoff check passed: 7 destinations, allowed values, Desk round trip, size limit and uncompressed fallback");
