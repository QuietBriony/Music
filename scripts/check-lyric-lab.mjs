import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { harness, scripts } from "./lib/lyric-lab-harness.mjs";

const html = readFileSync("lyric-lab.html", "utf8");
const css = readFileSync("lyric-lab.css", "utf8");
const client = readFileSync("lyric-lab.js", "utf8");
const api = readFileSync("functions/api/lyric-drafts.js", "utf8");

const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map((match) => match[1]);
assert.equal(new Set(ids).size, ids.length, "Lyric Lab HTML ids must be unique");

for (const id of [
  "ll-copy-ai-handoff",
  "ll-source-link",
  "ll-library-main",
  "ll-sync-token-main",
  "ll-production-source",
  "ll-production-target",
  "ll-bpm",
  "ll-key",
  "ll-duration",
  "ll-meter",
  "ll-production-route-label"
]) {
  assert.ok(ids.includes(id), `Lyric Lab should expose #${id}`);
}

for (const id of ["ll-shelf", "ll-reading", "ll-poem", "ll-note-form", "ll-note", "ll-history-list", "ll-editor", "ll-view-final", "ll-drafts", "ll-actions", "ll-saved-state"]) {
  assert.ok(ids.includes(id), `Notebook should expose ${id}`);
}

assert.match(client, /function startNewDraft\(\)/, "Shelf should start a new lyric workspace");
assert.match(client, /function buildAiHandoffPacket\(\)/, "Drafts should build an AI handoff packet");
assert.match(client, /function buildProductionPacket\(/, "Drafts should build a target-specific production packet");
assert.match(client, /function buildAceStepPacket\(/, "Production handoff should support ACE-Step");
assert.match(client, /function buildBandLabPacket\(/, "Production handoff should support BandLab");
assert.match(client, /function buildBandRoomPacket\(/, "Production handoff should support Band Room metadata");
assert.match(client, /productionSource:\s*\$\("ll-production-source"\)/, "Shelf snapshots should persist the production source");
assert.match(client, /productionTarget:\s*\$\("ll-production-target"\)/, "Shelf snapshots should persist the production target");
assert.match(client, /function normalizedSourceUrl\(/, "Voice memo links should be normalized before rendering");
assert.match(client, /currentControls\.direction === "hitotobi"/, "AI handoff should preserve direction-specific ending rules");
assert.match(css, /\.ll-source-link\[hidden\]\s*{\s*display:\s*none;/, "Empty voice memo links should stay hidden");
assert.match(css, /\.ll-production-grid/, "Production controls should have a stable grid");
assert.match(css, /\.ll-poem\s*{[^}]*white-space:\s*pre-wrap/, "Poem line breaks should remain visible");
assert.match(css, /\.ll-page::after[^}]*white-space:\s*pre-wrap/, "The page should grow by the same line breaks the writer typed");

assert.match(api, /constantTimeEqual/, "Cloud API should compare sync tokens without early exit");
assert.match(api, /X-Lyric-Lab-Token/i, "Cloud API should require the Lyric Lab token header");
assert.match(api, /request\.method === "DELETE"/, "Cloud API should synchronize shelf deletion");
assert.doesNotMatch(client, /LYRIC_LAB_TOKEN\s*=/, "Client must not contain a server sync token");

// ---- 書きかけを守る：動きの検査（試験の詩はダミー文だけ） ----
const NOTEBOOK = "music-stack.lyric-lab.notebook.v2";
const DRAFT = "music-stack.lyric-lab.draft.v1:";
const BEFORE = "music-stack.lyric-lab.workspace-before-drafts.v1";
const UNREADABLE = NOTEBOOK + ".unreadable";
const quote = JSON.stringify;
const day = n => `2027-01-0${n}T00:00:00.000Z`;
const poem = (id, text, at = day(1)) => ({ id, title: "題" + id, seed: "", sourceUrl: "", createdAt: at, updatedAt: at,
  settings: { form: "gesture", voice: "personal" }, result: { final: text, draft: text, status: "working", notes: [], original: { text, createdAt: at }, revisions: [] } });
const notebook = (library, extra = {}) => JSON.stringify({ library, pending: {}, bases: Object.fromEntries(library.map(i => [i.id, i.updatedAt])), conflicts: {}, workspace: null, ...extra });
const device = (library = [], extra) => new Map(library.length || extra ? [[NOTEBOOK, notebook(library, extra)]] : []);
const stored = storage => JSON.parse(storage.get(NOTEBOOK));
const entries = storage => [...storage].filter(([key]) => key.startsWith(DRAFT)).map(([key, raw]) => ({ key, ...JSON.parse(raw) }));
function tab(storage, hash) {
  const t = harness(storage, hash);
  t.context.window.confirm = text => { throw new Error("確認を出さない: " + text); };
  t.type = (id, value) => { t.elements[id].value = value; t.run("markDirty()"); };
  t.open = id => t.run(`loadDraftFromLibrary(${quote(id)})`);
  t.edit = (id, text) => { t.open(id); t.elements["ll-edit"].onclick(); t.type("ll-view-final", text); };
  t.rows = () => t.elements["ll-drafts"].children;
  t.hears = key => t.listeners.storage({ key });
  return t;
}
const resumed = (storage, id, field = "ll-view-final") => { const t = tab(new Map(storage)); t.open(id); return t.elements[field].value; };
async function backup(t) {
  let text;
  const Real = t.context.Blob;
  t.context.Blob = class extends Real { constructor(parts, options) { super(parts, options); text = parts[0]; } };
  t.run("exportLibraryJson()");
  t.context.Blob = Real;
  return text;
}
const restore = (t, text) => { t.context.backupFile = { text: async () => text }; return t.run("importLibraryJson(backupFile)"); };
function fullStorage(t, allow = () => false) {
  const real = t.context.localStorage.setItem;
  t.context.localStorage.setItem = (key, value) => { if (!allow(key, value)) throw new Error("quota"); real(key, value); };
  return () => { t.context.localStorage.setItem = real; };
}

// LL-01：いくつ書きかけても、別の詩を開いても、新しく書き始めても、聞かれず、消えない。
{
  const storage = device([poem("a", "あ"), poem("b", "い"), poem("c", "う")]);
  const t = tab(storage);
  t.edit("a", "あ\n途中の一");
  t.edit("b", "い\n途中の二");
  t.run("startNewDraft()");
  t.type("ll-view-final", "途中の三\nつづき");
  t.open("c");
  t.type("ll-note", "途中の四");
  t.run("openShelf()");
  assert.equal(t.rows().length, 4, "Every draft should be offered on the shelf");
  assert.match(t.rows().map(el => el.words).join("\n"), /途中の三 .*続き/, "An untitled draft is named by its first line");
  assert.match(t.rows().map(el => el.attributes["aria-label"]).join("\n"), /「途中の三」の続きを書く/);
  assert.match(t.rows().at(-1).words, /題a .*あ .*続き/);
  assert.equal(stored(storage).library.length, 3, "A draft is not a saved poem");
  assert.equal(entries(storage).length, 4);
  for (const [id, text] of [["a", "あ\n途中の一"], ["b", "い\n途中の二"]]) assert.equal(resumed(storage, id), text);
  assert.equal(resumed(storage, "c", "ll-note"), "途中の四");
  assert.equal(t.elements["ll-library-main"].children.filter(el => /書きかけ/.test(el.words)).length, 3);
  // The row opens exactly that draft, including one that was never saved.
  t.rows().find(el => /途中の三/.test(el.words)).onclick();
  assert.equal(t.elements["ll-view-final"].value, "途中の三\nつづき");
  assert.equal(t.run("state.editing"), true);
  const unsavedId = t.run("state.working.id");
  assert.equal(tab(new Map(storage), "#work=" + unsavedId).elements["ll-view-final"].value, "途中の三\nつづき", "Reloading the page continues the same draft");
  await t.run("saveFinal()");
  assert.equal(entries(storage).length, 3, "Saving one poem finishes only its own draft");
  assert.equal(stored(storage).library.find(i => i.id === unsavedId).result.final, "途中の三\nつづき");
  // 打って元に戻しただけなら、書きかけとして残さない。
  t.edit("c", "う");
  t.type("ll-note", "");
  t.run("openShelf()");
  assert.deepEqual(entries(storage).map(d => d.item.id).sort(), ["a", "b"]);
}

// 捨てる道は1つ。聞いてから、その書きかけだけを捨てる。
{
  const storage = device([poem("a", "あ"), poem("b", "い")]);
  const t = tab(storage);
  t.edit("a", "残す書きかけ");
  t.open("b");
  assert.equal(t.elements["ll-discard-draft"].hidden, true);
  t.type("ll-note", "捨てる書きかけ");
  assert.equal(t.elements["ll-discard-draft"].hidden, false);
  let asked = 0;
  t.context.window.confirm = () => { asked += 1; return false; };
  t.elements["ll-discard-draft"].onclick();
  assert.equal(entries(storage).length, 2, "Answering no keeps the draft");
  t.context.window.confirm = () => { asked += 1; return true; };
  t.elements["ll-discard-draft"].onclick();
  assert.equal(asked, 2);
  assert.equal(t.elements["ll-note"].value, "");
  assert.deepEqual(entries(storage).map(d => d.text), ["残す書きかけ"]);
}

// 今ある書きかけ1件（v485の workspace）の引き継ぎ。移す前の写しを残し、保存済みの棚は変えない。
{
  const a = poem("a", "あ"), b = poem("b", "い");
  const workspace = { item: a, editing: true, dirty: true, title: "題a", readingDirty: false, flowEdits: {}, flowAt: null, text: "v485で書いた途中", note: "送っていない一言", noteLine: "", sound: "", listeningKind: "note", audio: "", seed: "", settings: a.settings, singingDraft: null };
  const storage = device([{ ...a, updatedAt: day(3), result: { ...a.result, final: "別の端末の版" } }, b], { bases: { a: day(1), b: day(1) }, workspace });
  const original = storage.get(NOTEBOOK);
  const t = tab(storage);
  assert.equal(t.rows().length, 1);
  assert.match(t.rows()[0].words, /題a/);
  assert.equal(JSON.parse(storage.get(BEFORE)).source, quote(workspace), "The moved draft also stays as an exact copy");
  assert.equal(storage.get(NOTEBOOK), original, "Opening the page rewrites nothing that is already saved");
  const [moved] = entries(storage);
  assert.equal(moved.key, DRAFT + "a");
  assert.deepEqual([moved.openedAt, moved.base], [day(1), day(1)], "The draft remembers which version it started from");
  assert.equal(entries((tab(storage), storage)).length, 1, "A second visit must not duplicate it");
  t.open("b"); t.type("ll-note", "ひとこと");
  await t.run("addNote({preventDefault(){}})");
  assert.equal(stored(storage).workspace, null);
  t.run("resumeWorkspace()");
  assert.equal(t.elements["ll-view-final"].value, "v485で書いた途中");
  assert.equal(t.elements["ll-note"].value, "送っていない一言");
  t.context.window.confirm = () => true;
  t.elements["ll-cancel-edit"].onclick();
  t.elements["ll-discard-draft"].onclick();
  assert.equal(tab(storage).rows().length, 0, "A discarded draft must not come back from the old place");
  // 前の版へ戻し、そこで別の書きかけを作り、また新しい版へ来たとき。両方残る。
  const back = device([a, b], { workspace });
  tab(back).edit("a", "新しい版での続き");
  const rolled = stored(back); rolled.workspace = { ...workspace, text: "戻した版での続き" };
  back.set(NOTEBOOK, quote(rolled));
  assert.equal(tab(back).rows().length, 2);
  assert.deepEqual(entries(back).map(d => d.text).sort(), ["戻した版での続き", "新しい版での続き"].sort());
  // さらに古い v1 の保存。
  const old = new Map([["music-stack.lyric-lab.v1", quote({ title: "", seed: "むかしの一行" })], ["music-stack.lyric-lab.library.v1", quote([b])]]);
  assert.equal(tab(old).rows().length, 1);
  assert.equal(tab(old).rows().length, 1, "Older data is moved once");
  const legacy = tab(old);
  legacy.run("resumeWorkspace()");
  assert.equal(legacy.elements["ll-view-final"].value, "むかしの一行");
  legacy.run("openShelf()");
  assert.equal(legacy.rows().length, 1, "Reading an old unsaved draft must not remove it");
}

// 前の版のタブが開いたまま、あとから書いた分。続きは入れかえ、そうでなければ並べる。どちらでも言葉は減らない。
{
  const a = { id: "new-a", title: "無題", seed: "", settings: { form: "gesture" }, result: { final: "", draft: "" } };
  const words = (item, text, more = {}) => ({ item, editing: true, dirty: true, title: "山", text, note: "", noteLine: "", sound: "", audio: "", seed: "", settings: item.settings, flowEdits: {}, flowAt: null, singingDraft: null, ...more });
  const late = (storage, workspace) => { storage.set(NOTEBOOK, quote({ ...stored(storage), workspace })); };
  const start = () => { const storage = device([poem("z", "海")], { workspace: words(a, "一行目") }); return [storage, tab(storage)]; };
  const all = storage => quote(entries(storage)) + storage.get(NOTEBOOK);
  for (const finish of [t => t.run("saveFinal()"), t => t.type("ll-view-final", t.elements["ll-view-final"].value + "！")]) {
    const [storage, t] = start();
    late(storage, words(a, "一行目\n二行目")); t.hears(NOTEBOOK);
    assert.equal(t.rows().length, 1, "Nothing is moved while the other page is still writing");
    t.rows()[0].onclick();
    assert.equal(t.elements["ll-view-final"].value, "一行目\n二行目", "The row opens what the old page wrote last");
    await finish(t);
    assert.ok(all(storage).includes("二行目"));
    t.run("openShelf()");
    assert.equal(t.rows().length + stored(storage).library.length, 2, "One poem, not two copies of it");
  }
  // 開いたまま戻ってきたら、続きが見える。
  {
    const [storage, t] = start();
    t.rows()[0].onclick(); late(storage, words(a, "一行目\n二行目"));
    t.run("lookAgain(true)");
    assert.equal(t.elements["ll-view-final"].value, "一行目\n二行目");
    assert.equal(entries(storage).length, 1);
  }
  // 画面に開いている書きかけの置き場所は、ほかの物に使わない。
  {
    const [storage, t] = start();
    t.rows()[0].onclick(); late(storage, words(a, "一行目\n二行目")); t.run("persist()");
    assert.deepEqual(entries(storage).map(d => d.text).sort(), ["一行目", "一行目\n二行目"]);
  }
  // こちらでも書いていたら、両方残る。
  for (const text of ["一行目\n二行目", "書きかえた"]) {
    const [storage, t] = start();
    t.rows()[0].onclick(); t.type("ll-view-final", "一行目、こちらの続き");
    late(storage, words(a, text)); t.run("lookAgain(true)");
    assert.equal(t.elements["ll-view-final"].value, "一行目、こちらの続き", "The open words are never replaced");
    await t.run("saveFinal()");
    assert.deepEqual(entries(storage).map(d => d.text), [text]);
    assert.equal(stored(storage).library.find(i => i.id === a.id).result.final, "一行目、こちらの続き");
  }
  // 前の版のタブが別の詩へ移っていた。開いていた詩を「できた」にしても、その詩は消えない。
  {
    const [storage, t] = start(), river = { ...a, id: "new-b" };
    t.rows()[0].onclick(); late(storage, words(river, "川の一行目")); t.hears(NOTEBOOK);
    await t.run("saveFinal()");
    assert.deepEqual(entries(storage).map(d => d.text), ["川の一行目"]);
    assert.equal(stored(storage).workspace, null);
  }
  // 設定だけ変えた続きも、送っていない一言も、捨てない。
  {
    const [storage, t] = start();
    late(storage, words(a, "一行目", { note: "ひとこと" })); t.run("openShelf()");
    assert.deepEqual(entries(storage).map(d => d.note), ["ひとこと"]);
    late(storage, words(a, "一行目", { note: "ひとこと", settings: { form: "chant" } })); t.run("openShelf()");
    assert.deepEqual(entries(storage).map(d => d.settings.form).sort(), ["chant", "gesture"]);
  }
}

// 前の版（v485）へ戻しても読めるよう、保存済みの形は変えない。
{
  const storage = device([poem("a", "あ")]);
  const t = tab(storage);
  t.edit("a", "新しい本文");
  await t.run("saveFinal()");
  t.edit("a", "まだ途中");
  const saved = stored(storage);
  assert.deepEqual(Object.keys(saved), ["library", "pending", "bases", "conflicts", "workspace"]);
  assert.equal(saved.workspace, null);
  assert.equal(saved.library[0].result.final, "新しい本文");
  assert.equal(saved.library[0].result.revisions[0].text, "あ");
  assert.equal("openedAt" in saved.library[0], false);
}

// 別の端末の更新と同期。書きかけは何件でも元の版の時刻を守り、黙って上書きしない。
{
  const storage = device([poem("a", "あ"), poem("b", "い"), poem("c", "う")]);
  const t = tab(storage);
  t.edit("a", "こちらのa");
  t.edit("b", "こちらのb");
  t.run("openShelf()");
  const cloud = new Map(["a", "b", "c"].map(id => [id, poem(id, "よその" + id, day(5))]));
  const sent = [];
  t.context.fetch = async (_url, init) => {
    if (init.method !== "POST") return { ok: true, json: async () => ({ drafts: [...cloud.values()].map(i => JSON.parse(quote(i))) }) };
    const [draft] = JSON.parse(init.body).drafts;
    sent.push([draft.id, draft.baseUpdatedAt]);
    if (cloud.has(draft.id) && cloud.get(draft.id).updatedAt !== draft.baseUpdatedAt) return { ok: false, status: 409 };
    cloud.set(draft.id, draft);
    return { ok: true, status: 200 };
  };
  t.run(`state.token = "fixture-token"`);
  await t.run("cloudPull()");
  assert.deepEqual(stored(storage).bases, { a: day(1), b: day(1), c: day(5) });
  for (const id of ["a", "b"]) {
    t.open(id);
    assert.equal(t.elements["ll-view-final"].value, "こちらの" + id);
    await t.run("saveFinal()");
    assert.deepEqual(sent.at(-1), [id, day(1)], "The cloud must see the version this draft started from");
    assert.equal(stored(storage).conflicts[id], true);
    assert.equal(cloud.get(id).result.final, "よその" + id);
    assert.match(t.elements["ll-conflict-text"].textContent, /ほかの端末/);
    await t.elements["ll-conflict-fork"].onclick();
    const library = stored(storage).library;
    assert.equal(library.find(i => i.id === id).result.final, "よその" + id);
    assert.ok(library.some(i => i.id !== id && i.result.final === "こちらの" + id), "Both versions remain");
    assert.equal(stored(storage).conflicts[id], undefined);
  }
  assert.deepEqual(stored(storage).pending, {});
  // ほかの画面や前の版が元の時刻を進めてしまっても、書きかけ自身の記録で気づく。
  t.edit("c", "こちらのc");
  t.run("openShelf()");
  cloud.set("c", poem("c", "さらに新しいc", day(7)));
  const moved = stored(storage);
  moved.library = moved.library.map(i => i.id === "c" ? cloud.get("c") : i); moved.bases.c = day(7);
  storage.set(NOTEBOOK, quote(moved));
  t.open("c");
  await t.run("saveFinal()");
  assert.deepEqual(sent.at(-1), ["c", day(5)]);
  assert.equal(cloud.get("c").result.final, "さらに新しいc");
  // 捨てたあとは、読んだ新しい版が元になる。偽の競合を出さない。
  const d = device([poem("a", "あ")]), u = tab(d);
  u.edit("a", "捨てる"); u.run("openShelf()");
  u.context.fetch = async () => ({ ok: true, json: async () => ({ drafts: [poem("a", "新しいa", day(5))] }) });
  u.run(`state.token = "fixture-token"`);
  await u.run("cloudPull()");
  u.open("a"); u.context.window.confirm = () => true;
  u.elements["ll-cancel-edit"].onclick();
  u.run("openShelf()");
  let base;
  u.context.fetch = async (_url, init) => { base = JSON.parse(init.body).drafts[0].baseUpdatedAt; return { ok: true, status: 200 }; };
  u.edit("a", "新しいaの続き");
  await u.run("saveFinal()");
  assert.equal(base, day(5));
}

// 競合の片づけ。どの順で直しても、どの画面から押しても、全部の形が残り、もとの詩はほかの端末の形になる。
{
  const ago = ms => new Date(Date.now() - ms).toISOString();
  const online = (t, cloud, { fail = () => false } = {}) => {
    t.run(`state.token = "fixture-token"`);
    t.context.fetch = async (_url, init = {}) => {
      if (fail(init.method)) throw new TypeError("offline");
      if (init.method !== "POST") return { ok: true, status: 200, json: async () => ({ drafts: [...cloud.values()].map(i => JSON.parse(quote(i))) }) };
      const [{ baseUpdatedAt, ...draft }] = JSON.parse(init.body).drafts;
      if (quote(draft).length > 20000) return { ok: false, status: 413 };
      if (cloud.has(draft.id) && cloud.get(draft.id).updatedAt !== baseUpdatedAt) return { ok: false, status: 409 };
      cloud.set(draft.id, draft);
      return { ok: true, status: 200 };
    };
  };
  const forms = library => library.map(i => i.result.final).sort();
  const begin = ago(600000);
  // ほかの端末が先、この端末があと。読み込みが一度切れても、写しは増えない。
  {
    const storage = device([poem("a", "もと", begin)]), t = tab(storage);
    const cloud = new Map([["a", poem("a", "よそで直した", ago(60000))]]);
    let cut = false;
    online(t, cloud, { fail: method => cut && method !== "POST" });
    t.edit("a", "こちらで直した"); await t.run("saveFinal()");
    assert.equal(stored(storage).conflicts.a, true);
    cut = true; await t.elements["ll-conflict-fork"].onclick();
    assert.equal(stored(storage).conflicts.a, true, "The mark stays until the other form has been read");
    assert.equal(stored(storage).pending.a, true);
    assert.match(t.elements["ll-status"].textContent, /もう一度押すと/);
    cut = false; t.open("a"); await t.elements["ll-conflict-fork"].onclick();
    assert.deepEqual(forms(stored(storage).library), ["こちらで直した", "よそで直した"]);
    assert.deepEqual([stored(storage).pending, stored(storage).conflicts], [{}, {}]);
    await t.run("cloudPull()"); await t.run("cloudPush()");
    assert.deepEqual(forms(stored(storage).library), forms([...cloud.values()]), "Settled for good on both sides");
  }
  // 別のタブで仕上げた形が、古い画面から片づけても残る。
  {
    const storage = device([poem("a", "もと", begin)]), x = tab(storage), y = tab(storage);
    const cloud = new Map([["a", poem("a", "よそで直した", ago(60000))]]);
    x.edit("a", "xの途中");
    y.open("a"); y.type("ll-view-final", "yで仕上げた"); await y.run("saveFinal()");
    online(y, cloud); await y.run("cloudPush()");
    x.hears(NOTEBOOK); online(x, cloud);
    assert.equal(x.elements["ll-conflict"].hidden, false);
    await x.elements["ll-conflict-fork"].onclick();
    assert.deepEqual(forms(stored(storage).library), ["xの途中", "yで仕上げた", "よそで直した"].sort());
    assert.deepEqual(forms([...cloud.values()]), ["xの途中", "yで仕上げた", "よそで直した"].sort());
  }
  // 送った物は届き、返事だけが届かなかった。自分の版とぶつかったことにしない。
  {
    const storage = device([poem("a", "もと", begin)]), t = tab(storage), cloud = new Map([["a", poem("a", "もと", begin)]]);
    online(t, cloud);
    const send = t.context.fetch;
    t.context.fetch = async (url, init) => { await send(url, init); throw new TypeError("reply lost"); };
    t.edit("a", "届いた形"); await t.run("saveFinal()");
    assert.equal(stored(storage).pending.a, true);
    online(t, cloud); await t.run("cloudPush()");
    assert.equal(stored(storage).conflicts.a, true);
    await t.run("cloudPull()");
    assert.deepEqual([stored(storage).pending, stored(storage).conflicts], [{}, {}]);
  }
  // 長すぎて送れない1篇があっても、ほかの詩は送る。
  {
    const storage = device([poem("a", "長".repeat(20000)), poem("b", "い")], { pending: { a: true, b: true }, bases: {} }), t = tab(storage), cloud = new Map();
    online(t, cloud); await t.run("cloudPush()");
    assert.deepEqual([...cloud.keys()], ["b"]);
    assert.deepEqual(stored(storage).pending, { a: true });
    assert.match(t.elements["ll-status"].textContent, /題a.*送れません/);
  }
  // ほとんど同時に書いたほかの画面が「できた」を消しても、少しあとに入れ直す。
  {
    const storage = device([poem("a", "あ"), poem("b", "い")]), before = storage.get(NOTEBOOK), t = tab(storage);
    t.edit("a", "消えては困る"); await t.run("saveFinal()");
    storage.set(NOTEBOOK, before);
    await new Promise(done => setTimeout(done, 450));
    assert.equal(stored(storage).library.find(i => i.id === "a").result.final, "消えては困る");
    assert.equal(stored(storage).pending.a, true);
    assert.equal(stored(storage).library.length, 2);
  }
}

// LL-02：詩を書いている画面と、試聴メモを残す画面。互いの邪魔をしない。
{
  const storage = device([poem("a", "あ"), poem("b", "い")]);
  const write = tab(storage), memo = harness(storage, "#listen-notes", "?tool=hazama-fm");
  memo.context.window.confirm = () => { throw new Error("The memo must not ask about a poem"); };
  write.run("startNewDraft()");
  write.type("ll-view-final", "途中の行");
  memo.run("openListeningNote()");
  memo.elements["ll-note"].value = "低音がいい";
  await memo.run("addNote({preventDefault(){}})");
  write.hears(NOTEBOOK);
  write.type("ll-view-final", "途中の行\nその続き");
  await write.run("saveFinal()");
  assert.match(write.elements["ll-status"].textContent, /残しました/);
  const texts = quote(stored(storage).library);
  for (const text of ["低音がいい", "途中の行\nその続き"]) assert.ok(texts.includes(quote(text).slice(1, -1)), text);
  // 別々の詩の保存は、どちらの順でも両方残る。知らせが届く前でも。
  const x = tab(storage), y = tab(storage);
  x.edit("a", "xのa"); y.edit("b", "yのb");
  await x.run("saveFinal()");
  await y.run("saveFinal()");
  assert.deepEqual(["a", "b"].map(id => stored(storage).library.find(i => i.id === id).result.final), ["xのa", "yのb"]);
  assert.equal(entries(storage).length, 0);
}

// 同じ詩を2つの画面で書いたとき。書きかけも保存も、片方がもう片方を消さない。
{
  const storage = device([poem("a", "あ")]);
  const x = tab(storage), y = tab(storage);
  x.edit("a", "xの途中");
  y.open("a");
  assert.equal(y.elements["ll-view-final"].value, "xの途中", "The second page continues the stored draft");
  y.type("ll-view-final", "yの途中");
  x.type("ll-view-final", "xの途中、続き");
  assert.match(x.elements["ll-status"].textContent, /別の書きかけとして/);
  assert.deepEqual(entries(storage).map(d => d.text).sort(), ["xの途中、続き", "yの途中"]);
  assert.equal(tab(storage).rows().length, 2);
  await y.run("saveFinal()");
  await x.run("saveFinal()");
  assert.equal(stored(storage).library.find(i => i.id === "a").result.final, "yの途中", "The later page must not overwrite silently");
  assert.match(x.elements["ll-saved-state"].textContent, /別の画面/);
  assert.equal(x.elements["ll-conflict"].hidden, false);
  assert.equal(x.elements["ll-view-final"].value, "xの途中、続き");
  await x.elements["ll-conflict-fork"].onclick();
  assert.deepEqual(stored(storage).library.map(i => i.result.final).sort(), ["xの途中、続き", "yの途中"]);
  assert.equal(x.run("NB.body(state.working)"), "xの途中、続き");
  assert.equal(entries(storage).length, 0);
  assert.equal(x.elements["ll-conflict"].hidden, true);
  // 読んでいるだけの画面は新しい版に替わり、そのまま一言を足せる。
  const reading = tab(storage), other = tab(storage);
  reading.open("a");
  other.edit("a", "三つ目の版");
  await other.run("saveFinal()");
  reading.hears(NOTEBOOK);
  assert.equal(reading.elements["ll-poem"].textContent, "三つ目の版");
  reading.type("ll-note", "一言");
  await reading.run("addNote({preventDefault(){}})");
  const both = stored(storage).library.find(i => i.id === "a");
  assert.equal(both.result.final, "三つ目の版");
  assert.equal(both.result.notes[0].text, "一言");
  // 片方が捨てても、もう片方の書きかけは消えない。
  const p = tab(storage), q = tab(storage);
  p.edit("a", "pの途中"); q.open("a"); q.type("ll-view-final", "qの途中");
  p.context.window.confirm = () => true;
  p.elements["ll-cancel-edit"].onclick();
  assert.deepEqual(entries(storage).map(d => d.text), ["qの途中"]);
}

// 同期の返事を待つあいだに、別の画面で保存したとき。
{
  const storage = device([poem("a", "あ"), poem("b", "い")]);
  const x = tab(storage), y = tab(storage);
  x.run(`state.token = "fixture-token"`);
  x.context.fetch = async () => {
    y.edit("b", "待つ間に保存");
    await y.run("saveFinal()");
    y.edit("a", "待つ間の書きかけ");
    return { ok: true, json: async () => ({ drafts: [poem("a", "よそのa", day(5)), poem("b", "よそのb", day(5))] }) };
  };
  await x.run("cloudPull()");
  const after = stored(storage);
  assert.equal(after.library.find(i => i.id === "b").result.final, "待つ間に保存");
  assert.equal(after.pending.b, true);
  assert.equal(after.library.find(i => i.id === "a").result.final, "よそのa");
  assert.equal(after.bases.a, day(1), "A draft in the other page also keeps its base");
  x.context.fetch = async (_url, init) => {
    const [draft] = JSON.parse(init.body).drafts;
    x.sent = draft.updatedAt;
    y.open("b"); y.elements["ll-edit"].onclick(); y.type("ll-view-final", "送る間に保存");
    await y.run("saveFinal()");
    return { ok: true, status: 200 };
  };
  await x.run("cloudPush()");
  assert.equal(stored(storage).library.find(i => i.id === "b").result.final, "送る間に保存");
  assert.equal(stored(storage).pending.b, true, "The version written during the upload still has to be sent");
  assert.equal(stored(storage).bases.b, x.sent, "and it follows the version the cloud has just accepted");
}

// バックアップ：書きかけを全部入れて、全部戻す。前のバックアップも読む。
{
  const t = tab(device([poem("a", "あ"), poem("b", "い")]));
  t.edit("a", "aの途中");
  t.open("b"); t.type("ll-note", "bの一言");
  t.run("startNewDraft()"); t.type("ll-view-final", "名のない途中");
  const text = await backup(t), data = JSON.parse(text);
  assert.equal(data.version, 2);
  assert.equal(data.drafts.length, 2);
  assert.equal(data.workspaces.length, 3, "The open draft and the parked ones are all in the backup");
  assert.equal(data.workspace.text, "名のない途中", "v485 still reads one draft from the same place");
  assert.equal(data.workspace.dirty, true);
  const fresh = tab(new Map());
  await restore(fresh, text);
  assert.match(fresh.elements["ll-status"].textContent, /2篇と書きかけ3件/);
  assert.equal(fresh.rows().length, 3);
  const again = tab(fresh.storage);
  const saved = entries(fresh.storage);
  assert.deepEqual(saved.map(d => d.text + "|" + d.note).sort(), ["aの途中|", "い|bの一言", "名のない途中|"].sort());
  const copyOfA = stored(fresh.storage).library.find(i => i.title === "題a");
  assert.equal(saved.find(d => d.text === "aの途中").item.id, copyOfA.id, "A draft stays with the poem it belongs to");
  again.open(copyOfA.id);
  await again.run("saveFinal()");
  const finished = stored(fresh.storage).library.find(i => i.id === copyOfA.id);
  assert.deepEqual([finished.result.final, finished.title], ["aの途中", "題a"]);
  assert.equal(finished.result.revisions.at(-1).text, "あ");
  // 今この端末にある詩と書きかけは、読み込みで変わらない。
  const busy = tab(device([poem("a", "この端末のa")]));
  busy.edit("a", "この端末の途中"); busy.run("openShelf()");
  await restore(busy, text);
  assert.equal(stored(busy.storage).library.find(i => i.id === "a").result.final, "この端末のa");
  assert.equal(entries(busy.storage).find(d => d.item.id === "a").text, "この端末の途中");
  assert.equal(busy.rows().length, 4);
  // v485までの形：書きかけは workspace に1件だけ。
  const a = poem("a", "あ");
  const before = { format: "music-stack-lyric-lab-library", version: 2, drafts: [a], workspace: { item: a, editing: true, dirty: true, title: "題a", text: "前のバックアップの途中", note: "", settings: a.settings } };
  const older = tab(new Map());
  await restore(older, quote(before));
  assert.equal(older.rows().length, 1);
  older.run("resumeWorkspace()");
  assert.equal(older.elements["ll-view-final"].value, "前のバックアップの途中");
  await restore(older, quote([a]));
  assert.equal(stored(older.storage).library.length, 2);
  const broken = tab(new Map());
  await restore(broken, quote({ drafts: [a], workspaces: [{ dirty: true, item: {} }, before.workspace] }));
  assert.match(broken.elements["ll-status"].textContent, /書きかけ1件は読めませんでした/);
  assert.equal(broken.rows().length, 1);
}

// 容量いっぱい：画面の言葉を失わず、知らせ、空いたら残す。
{
  const storage = device([poem("a", "あ"), poem("b", "い")]);
  const t = tab(storage);
  const before = storage.get(NOTEBOOK);
  let free = fullStorage(t);
  t.edit("a", "入らない途中");
  assert.match(t.elements["ll-saved-state"].textContent, /残せていません/);
  assert.match(t.elements["ll-status"].textContent, /バックアップ/);
  let warned = 0;
  t.listeners.beforeunload({ preventDefault() { warned += 1; } });
  assert.equal(warned, 1, "Closing the page would lose these words, so the browser asks");
  t.open("b");
  t.run("openShelf()");
  assert.equal(t.rows().length, 1, "The words stay within reach while this page is open");
  assert.equal(JSON.parse(await backup(t)).workspaces[0].text, "入らない途中");
  t.open("a");
  assert.equal(t.elements["ll-view-final"].value, "入らない途中");
  await t.run("saveFinal()");
  assert.equal(storage.get(NOTEBOOK), before, "A failed save leaves the saved poems as they were");
  assert.equal(t.run("NB.body(state.working)"), "入らない途中");
  assert.equal(JSON.parse(await backup(t)).workspaces[0].text, "入らない途中");
  free();
  t.run("openShelf()");
  assert.deepEqual(entries(storage).map(d => d.text), ["入らない途中"]);
  const visit = tab(storage);
  visit.open("a"); visit.run("openShelf()");
  assert.equal(visit.rows().length, 1, "Looking at words that were never saved must not finish them");
  t.open("a"); t.elements["ll-edit"].onclick();
  await t.run("saveFinal()");
  const saved = stored(storage).library.find(i => i.id === "a");
  assert.equal(saved.result.final, "入らない途中");
  assert.deepEqual(saved.result.revisions.map(r => r.text), ["あ"]);
  assert.equal(entries(storage).length, 0);
  t.listeners.beforeunload({ preventDefault() { throw new Error("Stored drafts need no warning"); } });
  // 棚には入らず、書きかけだけ入るとき。言葉は書きかけとして残り、そう伝える。
  const narrow = device([poem("a", "あ")]), n = tab(narrow), shelfBefore = narrow.get(NOTEBOOK);
  n.edit("a", "棚に入らない版");
  const widen = fullStorage(n, key => key.startsWith(DRAFT));
  await n.run("saveFinal()");
  assert.match(n.elements["ll-status"].textContent, /書きかけとして残しています/);
  assert.match(n.elements["ll-saved-state"].textContent, /この端末に残っています（書きかけ）/);
  assert.equal(narrow.get(NOTEBOOK), shelfBefore);
  assert.equal(resumed(narrow, "a"), "棚に入らない版");
  await restore(n, quote({ drafts: [poem("z", "入らない")] }));
  assert.match(n.elements["ll-status"].textContent, /読み込めませんでした/);
  assert.equal(narrow.get(NOTEBOOK), shelfBefore);
  assert.equal(n.run("state.library.length"), 1);
  widen();
  n.open("a"); n.elements["ll-edit"].onclick(); await n.run("saveFinal()");
  assert.deepEqual(stored(narrow).library.map(i => i.result.final), ["棚に入らない版"]);
  // 書きかけの分を空ければ入るときは、保存できる。
  t.edit("b", "ぎりぎりの版");
  const size = () => [...storage].reduce((n, [key, value]) => n + key.length + value.length, 0);
  const limit = size() + 60;
  free = fullStorage(t, (key, value) => size() - (storage.get(key)?.length || 0) + value.length + (storage.has(key) ? 0 : key.length) <= limit);
  await t.run("saveFinal()");
  free();
  assert.equal(stored(storage).library.find(i => i.id === "b").result.final, "ぎりぎりの版");
  assert.equal(entries(storage).length, 0);
  // 引き継ぎの途中で入らないとき：元の場所に残し、続きは書ける。
  const a = poem("a", "あ"), workspace = { item: a, editing: true, dirty: true, title: "題a", text: "前の版の途中", note: "", settings: a.settings };
  const tight = device([a], { workspace }), raw = tight.get(NOTEBOOK);
  const probe = harness(new Map()); // the quota must already be in force while the page starts
  const set = probe.context.localStorage.setItem;
  Object.assign(probe.context.localStorage, { getItem: key => tight.get(key) ?? null, setItem() { throw new Error("quota"); }, removeItem: key => { tight.delete(key); } });
  probe.run("restoreNotebook(); renderLibrary()");
  assert.equal(probe.elements["ll-drafts"].children.length, 1);
  assert.equal(tight.get(NOTEBOOK), raw);
  probe.run("resumeWorkspace()");
  assert.equal(probe.elements["ll-view-final"].value, "前の版の途中");
  probe.elements["ll-view-final"].value = "前の版の途中、続き";
  probe.context.localStorage.setItem = (key, value) => { tight.set(key, value); };
  probe.run("markDirty()");
  assert.deepEqual(entries(tight).map(d => d.text), ["前の版の途中、続き"]);
  assert.equal(JSON.parse(tight.get(BEFORE)).source, quote(workspace));
  assert.equal(stored(tight).workspace, null);
  assert.equal(tab(tight).rows().length, 1);
  assert.ok(set);
}

// 壊れた保存データ：画面は開き、読める物は読め、元のデータは別名で残る。
{
  const draftOf = (id, text) => quote({ item: poem(id, "あ"), openedAt: day(1), base: day(1), dirty: true, editing: true, title: "", text, note: "", settings: {}, flowEdits: {}, savedAt: day(2) });
  for (const raw of ["{こわれた", "[]", quote({ library: "文字" })]) {
    const storage = new Map([[NOTEBOOK, raw], [DRAFT + "a", draftOf("a", "無事な途中")], [DRAFT + "b", "{こわれた"]]);
    const t = tab(storage);
    assert.match(t.elements["ll-status"].textContent, /読み込め/);
    assert.equal(storage.get(NOTEBOOK), raw, "Reading must not replace data it cannot understand");
    assert.equal(t.rows().length, 1);
    t.run("resumeWorkspace()");
    await t.run("saveFinal()");
    assert.equal(storage.get(UNREADABLE), raw);
    assert.equal(stored(storage).library[0].result.final, "無事な途中");
    assert.equal(storage.get(DRAFT + "b"), "{こわれた");
    t.run("startNewDraft()"); t.run("state.working.id = 'b'");
    t.type("ll-view-final", "同じ名前の新しい途中");
    assert.equal(storage.get(DRAFT + "b"), "{こわれた", "An unreadable draft is never written over");
    assert.equal(tab(storage).rows().length, 1);
  }
  const partly = JSON.parse(notebook([poem("a", "あ")])); partly.library.push(null, { title: "idがない" });
  const storage = new Map([[NOTEBOOK, quote(partly)]]), t = tab(storage);
  t.edit("a", "直した"); await t.run("saveFinal()");
  assert.equal(stored(storage).library.length, 1);
  assert.equal(storage.get(UNREADABLE), quote(partly));
  // 読めない workspace も、置き場所ごとそのまま残す。
  const odd = device([poem("a", "あ")], { workspace: { dirty: true, item: null, text: "読めない" } }), o = tab(odd);
  o.edit("a", "直した"); await o.run("saveFinal()");
  assert.equal(stored(odd).workspace.text, "読めない");
}

// LL-09：一文字ごとに書くのは、その1篇の書きかけだけ。
{
  const storage = device(Array.from({ length: 40 }, (_, i) => poem("p" + i, ("行" + i + "\n").repeat(20))));
  const t = tab(storage);
  t.open("p0"); t.elements["ll-edit"].onclick();
  const touched = [];
  const { getItem, setItem } = t.context.localStorage;
  t.context.localStorage.getItem = key => { touched.push(key); return getItem(key); };
  t.context.localStorage.setItem = (key, value) => { touched.push(key); setItem(key, value); };
  for (const text of ["一", "一文", "一文字"]) {
    t.type("ll-view-final", text);
    assert.equal(JSON.parse(storage.get(DRAFT + "p0")).text, text, "Each keystroke is stored at once");
  }
  assert.deepEqual([...new Set(touched)], [DRAFT + "p0"]);
  assert.ok(storage.get(DRAFT + "p0").length * 10 < storage.get(NOTEBOOK).length);
}

// ---- 画面の並びと、書く・直す・歌うの動き ----
const settle = () => new Promise(done => setTimeout(done, 5));
const shown = (t, ...ids) => ids.filter(id => t.elements[id].hidden !== true);
const places = ["ll-home", "ll-back", "ll-editor", "ll-shelf", "ll-work", "ll-reading", "ll-singing", "ll-more", "ll-actions", "ll-save-final", "ll-open-more"];
// 指で打つのと同じ道：欄の値が先に変わり、あとから知らせが来る。
const write = (t, text) => { t.elements["ll-view-final"].value = text; t.run(`onType({ target: $("ll-view-final") })`); };
const on = (t, id) => { t.elements[id].onclick(); return settle(); };

// 最初の画面：書く欄 → 書きかけ → 自分の詩 → 小さく2つ。説明は閉じている。画面の言葉はふつうの日本語。
{
  const order = ["ll-home", "ll-shelf-title", "ll-view-final", "ll-drafts", "ll-library-main", "ll-cloud-settings-main", "listen-notes", "ll-work"];
  assert.deepEqual([...order].sort((a, b) => ids.indexOf(a) - ids.indexOf(b)), order, "The shelf should lead with the place to write");
  assert.match(html, /<a id="ll-home"[^>]*href="listen\.html"[^>]*>← 音を選ぶ<\/a>/);
  assert.equal(html.match(/href="listen\.html"/g).length, 1, "One way home");
  assert.doesNotMatch(html, /<details[^>]*\sopen\b/, "Nothing is unfolded before it is asked for");
  const words = html.replace(/<!--[\s\S]*?-->/g, "");
  assert.doesNotMatch(words, /クラウド|未同期|合言葉|棚|追記|別案|この版|試聴メモ|言葉を置く/, "The page should use the words its readers use");
  const empty = tab(new Map());
  assert.deepEqual(shown(empty, ...places), ["ll-home", "ll-editor", "ll-shelf"]);
  assert.deepEqual(shown(empty, "ll-start", "ll-drafts-block", "ll-list-head", "ll-search", "ll-sync-row"), ["ll-start"], "An empty notebook shows three short lines and no sample lyric");
  const few = tab(device(Array.from({ length: 7 }, (_, i) => poem("p" + i, "い"))));
  assert.deepEqual(shown(few, "ll-start", "ll-search"), []);
  const many = tab(device(Array.from({ length: 8 }, (_, i) => poem("p" + i, "い"))));
  assert.deepEqual(shown(many, "ll-start", "ll-search"), ["ll-search"], "Searching appears once there is something to search");
}

// 始まる前に打てる欄を見せない。打てても残らないため。部品が届かなければ、そう伝える。
{
  const field = /<textarea id="ll-view-final"[^>]*\sreadonly>/;
  assert.match(html, field, "The page must not take words before it can keep them");
  const t = tab(new Map());
  assert.equal(t.elements["ll-view-final"].readOnly, false);
  assert.equal(t.elements["ll-app"].dataset.ready, "1");
  assert.equal(t.elements["ll-loading"].hidden, true);
  const last = html.lastIndexOf("<script>");
  assert.ok(last > html.lastIndexOf("<script src="), "The note about missing files comes after every file");
  assert.match(html.slice(last), /dataset\.ready !== "1"[\s\S]*開き直してください/);
}

// iPhoneの消音スイッチに従う。消音中に鳴らす指定は、どの部品にも入れない（2027-01-02 本人の決定）。
for (const name of scripts) assert.doesNotMatch(readFileSync(name, "utf8"), /audioSession/, name);
assert.match(html, /音が出ないときは、iPhoneの消音スイッチを確かめてください/);

// 一覧で打ち始めた欄に、そのまま書き続けられる。欄の値には触らない（変換中の文字を切らない）。
{
  const storage = device([poem("a", "あ")]), t = tab(storage), field = t.elements["ll-view-final"];
  let text = "", rewrites = 0;
  Object.defineProperty(field, "value", { get: () => text, set: value => { text = value; rewrites += 1; } });
  const type = value => { text = value; t.run(`onType({ target: $("ll-view-final") })`); };
  type(" ");
  assert.equal(t.run("state.working"), null, "A blank is not a poem yet");
  rewrites = 0;
  for (const value of ["ｙ", "よ", "よる", "夜"]) type(value);
  assert.equal(rewrites, 0, "Typing must never be written back into the field");
  assert.deepEqual(shown(t, ...places), ["ll-back", "ll-editor", "ll-save-final"]);
  assert.deepEqual(entries(storage).map(d => d.text), ["夜"], "The very first line is kept without a button");
  // 全部消して離れたら、空の書きかけは残さない。
  type(""); t.run("openShelf()");
  assert.equal(entries(storage).length, 0);
  assert.equal(stored(storage).library.length, 1);
}

// 「できた」は、変えていなければ前の形を増やさない。前の形へ戻しても、今の形は残る。
{
  const storage = device([poem("a", "はじめ")]), t = tab(storage), saved = () => stored(storage).library[0].result;
  const forms = () => t.elements["ll-history-list"].children;
  t.open("a"); await on(t, "ll-edit"); await t.run("saveFinal()");
  assert.equal(saved().revisions.length, 0);
  assert.equal(t.elements["ll-history-label"].textContent, "まだありません");
  t.edit("a", "二つめ"); await t.run("saveFinal()");
  assert.match(forms()[0].words, /いちばん最初の形.*この形に戻す.*はじめ/s);
  forms()[0].children.find(el => el.textContent === "この形に戻す").onclick();
  await settle();
  assert.equal(saved().final, "はじめ");
  assert.ok(saved().revisions.some(form => form.text === "二つめ"), "Going back keeps the form that was replaced");
  assert.equal(t.elements["ll-poem"].textContent, "はじめ");
  // 「元に戻す」は題と本文だけ。ひとことの書きかけは残る。
  t.type("ll-note", "途中のひとこと"); await on(t, "ll-edit");
  assert.equal(t.elements["ll-cancel-edit"].hidden, true, "Nothing to undo yet");
  write(t, "やめる形");
  assert.equal(t.elements["ll-cancel-edit"].hidden, false);
  t.context.window.confirm = () => true; await on(t, "ll-cancel-edit");
  assert.equal(t.elements["ll-poem"].textContent, "はじめ");
  assert.equal(entries(storage)[0].note, "途中のひとこと");
}

// 前の版で「原文」として読めた言葉は、記録の形が古くても「前の形」で読める。
{
  const at = day(1), old = (id, result) => ({ id, title: id, seed: "", settings: {}, createdAt: at, updatedAt: at, result });
  const t = tab(device([old("a", { draft: "最初の下書き", final: "仕上げ" }), old("b", { draft: "三の下書き", final: "三のいま", revisions: [{ text: "三の途中", createdAt: at }] }),
    old("c", { final: "いま", revisions: [{ text: "途中", createdAt: at }] }), old("d", { draft: "同じ", final: "同じ" })]));
  const forms = id => { t.open(id); return t.elements["ll-history-list"].children.map(el => el.words); };
  assert.match(forms("a").join("|"), /^いちばん最初の形.*最初の下書き$/);
  const [middle, first] = forms("b");
  assert.match(middle, /三の途中/); assert.doesNotMatch(middle, /いちばん最初/);
  assert.match(first, /いちばん最初の形.*三の下書き/);
  assert.doesNotMatch(forms("c").join("|"), /いちばん最初/, "A form between two others is not called the first one");
  assert.equal(t.elements["ll-history-label"].textContent, "1つ残っています");
  forms("d"); assert.equal(t.elements["ll-history-label"].textContent, "まだありません");
}

// 歌う・その他 → 詩 → 一覧 → 前のページ。ボタンでも端末の戻る操作でも、一段ずつ。
{
  const t = tab(device([poem("a", "あ")]), "#band-room=tabasco&song=hey&mode=stems"), pages = t.context.history;
  const view = () => t.run("state.view");
  t.open("a"); await on(t, "ll-open-singing");
  assert.deepEqual([view(), pages.at, pages.entries.length], ["sing", 2, 3]);
  assert.deepEqual(shown(t, ...places), ["ll-back", "ll-work", "ll-singing"]);
  pages.go(-1); await settle();
  assert.deepEqual([view(), pages.at], ["read", 1]);
  assert.deepEqual(shown(t, ...places), ["ll-back", "ll-work", "ll-reading", "ll-actions", "ll-open-more"]);
  await on(t, "ll-open-more"); await on(t, "ll-back"); await on(t, "ll-back");
  assert.deepEqual([view(), pages.at], ["shelf", 0], "One more step back leaves Lyric Lab");
  assert.equal(t.context.location.hash, "#band-room=tabasco&song=hey&mode=stems", "The shelf keeps the address it was opened with");
  // 詩の住所から直接来ても、戻る先は一覧。
  const direct = tab(device([poem("a", "あ")]), "#work=a");
  assert.equal(direct.run("state.view"), "read");
  direct.context.history.go(-1); await settle();
  assert.equal(direct.run("state.view"), "shelf");
}

// 自動で読むときは、圏外でもキー違いでも説明を開かない（画面を動かさない）。知らせは1行。詩は読める。
{
  const KEY = "music-stack.lyric-lab.sync-token.v1";
  for (const [answer, line] of [
    [() => Promise.reject(new TypeError("offline")), /今はつながりません/],
    [async () => ({ ok: false, status: 500 }), /今はつながりません/],
    [async () => ({ ok: false, status: 401 }), /同期キーが違う/],
  ]) {
    const t = tab(device([poem("a", "あ")]));
    t.context.localStorage.setItem(KEY, "dummy"); t.run(`state.token = "dummy"`);
    t.context.fetch = answer;
    await t.run("cloudPull()");
    assert.equal(Boolean(t.elements["ll-cloud-settings-main"].open), false);
    assert.match(t.elements["ll-cloud-state-main"].textContent, line);
    assert.equal(t.elements["ll-library-main"].children.length, 1);
  }
}

// 同期キー：自分で決めた言葉は送らない。つながるまで覚えない。前からのキーは、その間もそのまま。
{
  const KEY = "music-stack.lyric-lab.sync-token.v1", field = "ll-sync-token-main";
  const storage = device([poem("a", "あ")]), t = tab(storage), used = [];
  const line = () => t.elements["ll-cloud-state-main"].textContent;
  t.context.fetch = async (_url, { headers }) => {
    used.push(headers["X-Lyric-Lab-Token"]);
    return headers["X-Lyric-Lab-Token"] === "real-key" ? { ok: true, status: 200, json: async () => ({ drafts: [poem("b", "い", day(5))] }) } : { ok: false, status: 401 };
  };
  const enter = async value => { t.elements[field].value = value; t.elements[field].oninput(); await t.elements["ll-connect"].onclick(); };
  for (const own of ["わたしのことば", "my key", "neko1234"]) {
    await enter(own);
    assert.equal(storage.get(KEY), undefined, "A key that never connected is not kept");
    assert.match(t.elements["ll-status"].textContent, own === "neko1234" ? /同期キーが違う/ : /このキーは使えません/);
    assert.equal(line(), "1篇は、この端末だけにあります", "The reminder to back up stays");
  }
  assert.deepEqual(used, ["neko1234"], "Words that cannot be sent are never blamed on the connection");
  await enter("real-key");
  assert.equal(storage.get(KEY), "real-key");
  assert.match(t.elements["ll-status"].textContent, /つながりました。1篇を読みました/);
  assert.equal(t.elements["ll-disconnect"].hidden, false);
  await enter("other-key");
  assert.equal(storage.get(KEY), "real-key", "A mistyped key does not replace the one that works");
  await t.run("cloudPull()");
  assert.equal(used.at(-1), "real-key");
  // 書きかけは、つないであっても、この端末だけ。そう書いてある。
  t.edit("a", "途中"); t.run("openShelf()");
  assert.match(t.elements["ll-drafts-where"].textContent, /この端末だけ.*「できた」を押すと、ほかの端末でも/);
  t.context.window.confirm = () => true; t.elements["ll-disconnect"].onclick();
  assert.equal(storage.get(KEY), undefined);
  assert.equal(t.run("state.library.length"), 2, "The poems stay on this device");
  assert.equal(t.elements["ll-drafts-where"].textContent, "この端末だけに残っています。");
  // 前の版で覚えてしまった、使えないキー。圏外とは言わない。
  const kept = device([poem("a", "あ")]); kept.set(KEY, "わたしのことば");
  const old = tab(kept); await settle();
  assert.match(old.elements["ll-cloud-state-main"].textContent, /同期キーが違う/);
  assert.equal(old.elements["ll-keep-copy"].hidden, false);
}

// この端末だけの詩は1行で知らせ、バックアップが手元に渡ったら黙る。新しく直したら、また知らせる。
{
  const t = tab(device([poem("a", "あ"), poem("b", "い")]));
  const line = () => t.elements["ll-sync-row"].hidden ? "" : t.elements["ll-cloud-state-main"].textContent;
  assert.equal(line(), "2篇は、この端末だけにあります");
  assert.equal(t.elements["ll-keep-copy"].hidden, false);
  // 書き出しただけでは、取れたとは言えない。本人が見つけたら黙る。
  await backup(t);
  assert.equal(line(), "2篇は、この端末だけにあります");
  assert.equal(t.elements["ll-backup-check"].hidden, false);
  t.elements["ll-backup-found"].onclick();
  assert.equal(line(), "");
  assert.equal(t.elements["ll-backup-check"].hidden, true);
  await settle();
  t.edit("b", "い、つづき"); await t.run("saveFinal()"); t.run("openShelf()");
  assert.equal(line(), "1篇は、この端末だけにあります");
  // 共有の画面が使える端末。やめたら取れていない。渡せたら黙る。
  let answer = () => { throw Object.assign(new Error("closed"), { name: "AbortError" }); };
  const given = [];
  t.context.File = class { constructor(parts, name) { Object.assign(this, { text: parts[0], name }); } };
  Object.assign(t.context.navigator, { canShare: ({ files }) => files.length === 1, share: async ({ files }) => { given.push(files[0]); answer(); } });
  await t.elements["ll-export-json"].onclick();
  assert.match(t.elements["ll-status"].textContent, /まだ取れていません/);
  assert.equal(line(), "1篇は、この端末だけにあります");
  answer = () => {}; await t.elements["ll-export-json"].onclick();
  assert.equal(line(), "");
  assert.equal(JSON.parse(given[1].text).drafts.length, 2);
  assert.match(given[1].name, /^lyric-lab-\d{4}-\d\d-\d\d\.json$/);
  // 渡す画面が開けない端末では、これまでどおり書き出す。
  answer = () => { throw new Error("NotAllowedError"); };
  await t.elements["ll-export-json"].onclick();
  assert.equal(t.elements["ll-backup-check"].hidden, false);
}

// 読み込み：空の端末では題も並びも元のまま。同じ詩がもうあれば見分けられる題。形の違う物は数えて飛ばす。
{
  const text = await backup(tab(device([poem("a", "あ"), poem("b", "い"), poem("c", "う")])));
  const t = tab(new Map()), titles = () => stored(t.storage).library.map(i => i.title);
  await restore(t, text);
  assert.deepEqual(titles(), ["題a", "題b", "題c"]);
  const mixed = JSON.parse(text); mixed.drafts[1].result.notes = [{ text: 5 }];
  await restore(t, quote(mixed));
  assert.deepEqual(titles(), ["題a（読込）", "題c（読込）", "題a", "題b", "題c"]);
  assert.match(t.elements["ll-status"].textContent, /2篇を、別の詩として足しました。1篇は読めませんでした/);
}

// 音楽を聴いた感想は、詩の一覧に混ぜない。探したときだけ一緒に出る。
{
  const storage = device([poem("a", "あ")]), t = tab(storage, "#listen-notes");
  assert.equal(t.run("state.view"), "listen");
  t.run("openListeningNote()"); t.elements["ll-note"].value = "低い音が好き";
  await t.run("addNote({ preventDefault() {} })"); t.run("openShelf()");
  const rows = () => t.elements["ll-library-main"].children;
  assert.equal(stored(storage).library.length, 2);
  assert.equal(rows().length, 1); assert.match(rows()[0].words, /題a/);
  t.elements["ll-library-search-main"].oninput({ target: { value: "低い音" } });
  assert.equal(rows().length, 1); assert.match(rows()[0].words, /低い音が好き/);
}

// 画面を点けておくのは、鳴っている間と拍が動いている間だけ。断られても使えなくても、動きは変わらない。
{
  for (const mode of ["ok", "deny", "none"]) {
    const t = tab(device([poem("a", "よるのはし\nかぜがふく")]));
    let held = 0;
    if (mode !== "none") t.context.navigator.wakeLock = { request: async () => {
      if (mode === "deny") throw new Error("denied");
      held += 1;
      return { addEventListener() {}, release: async () => { held -= 1; } };
    } };
    t.context.performance = { now: () => 0 }; t.context.window.matchMedia = () => ({ matches: false });
    t.elements["ll-flow-stage"].getBoundingClientRect = () => ({ top: 100, bottom: 300 }); t.context.window.innerHeight = 800;
    t.open("a"); await on(t, "ll-open-singing"); await on(t, "ll-mode-beat");
    assert.equal(held, 0, "Opening the page does not hold the screen");
    await on(t, "ll-flow-play");
    assert.equal(t.elements["ll-flow-play"].textContent, "止める");
    assert.equal(held, mode === "ok" ? 1 : 0);
    await on(t, "ll-back");
    assert.equal(t.elements["ll-flow-play"].textContent, "拍に合わせて読む", "Leaving the page stops the beat");
    assert.equal(held, 0, "and lets the screen sleep");
    // すぐ止めたとき、あとから届いた許可も放す。
    if (mode !== "ok") continue;
    await on(t, "ll-open-singing");
    t.elements["ll-flow-play"].onclick(); t.elements["ll-flow-play"].onclick();
    await settle();
    assert.equal(held, 0);
  }
}

// 手持ちの曲：選んだだけでは鳴らない。押した時だけ鳴り、その間だけ画面を点けておく。くり返しは印の所で戻る。
{
  const t = tab(device([poem("a", "あ")])), made = [];
  const make = t.context.document.createElement;
  t.context.document.createElement = tag => {
    const el = make(tag);
    if (tag === "audio") made.push(Object.assign(el, { paused: true, ended: false, duration: 60, currentTime: 0, readyState: 1, remove() {}, load() {},
      async play() { this.paused = false; this.onplay(); }, pause() { if (!this.paused) { this.paused = true; this.onpause(); } } }));
    return el;
  };
  t.context.URL = class extends URL { static createObjectURL() { return "blob:dummy"; } static revokeObjectURL() {} };
  let held = 0, draw = null;
  t.context.navigator.wakeLock = { request: async () => { held += 1; return { addEventListener() {}, release: async () => { held -= 1; } }; } };
  t.context.requestAnimationFrame = fn => { draw = fn; return 1; };
  t.open("a"); await on(t, "ll-open-singing");
  // 場所は お手本の歌・伴奏・自分の録音 の順。最初の1曲は伴奏に入る。
  const [, , , picker] = t.elements["ll-local-slots"].children;
  picker.files = [{ name: "dummy.wav", type: "audio/wav", size: 9 }];
  picker.onchange(); await settle();
  const song = made[0];
  assert.deepEqual([song.paused, held], [true, 0], "Choosing a song must not start it");
  await on(t, "ll-play");
  assert.deepEqual([song.paused, held], [false, 1]);
  song.currentTime = 10; await on(t, "ll-mark-in");
  song.currentTime = 20; await on(t, "ll-mark-out");
  assert.equal(song.currentTime, 10);
  song.currentTime = 20.01; draw();
  assert.equal(song.currentTime, 10, "The loop returns on the next drawn frame");
  // もう一度押しても、決めた終わりは消えない。頭へ戻るだけ。決め直しは「やめる」から。
  song.currentTime = 15; await on(t, "ll-mark-in");
  assert.equal(song.currentTime, 10);
  song.currentTime = 15; await on(t, "ll-mark-out");
  assert.deepEqual([t.elements["ll-mark-in"].textContent, t.elements["ll-mark-out"].textContent], ["0:10 から", "0:20 まで"]);
  await on(t, "ll-clear-loop"); song.currentTime = 30; await on(t, "ll-mark-in");
  assert.equal(t.elements["ll-mark-in"].textContent, "0:30 から");
  await on(t, "ll-play");
  assert.deepEqual([song.paused, held], [true, 0], "Stopping lets the screen sleep");
  await on(t, "ll-play"); await on(t, "ll-back");
  assert.deepEqual([song.paused, held], [true, 0], "Leaving the page stops the song");
  await on(t, "ll-open-singing");
  assert.equal(song.paused, true, "Coming back does not start it again");
  // 今どの曲かは、流しても止めても見えている。替えるのも同じ所から。
  const name = () => t.elements["ll-song-name"].textContent;
  assert.equal(name(), "dummy.wav");
  let asked = 0; picker.click = () => { asked += 1; };
  await on(t, "ll-change-song");
  assert.equal(asked, 1);
  picker.files = [{ name: "other.wav", type: "audio/wav", size: 9 }]; picker.onchange(); await settle();
  assert.equal(name(), "other.wav");
  assert.equal(made[1].paused, true, "Changing the song does not start it");
  const [, own, , , voice, input] = t.elements["ll-local-slots"].children;
  assert.deepEqual([t.elements["ll-local-slots"].children[0].textContent, voice.textContent], ["お手本の歌を足す", "自分の録音を足す"]);
  assert.ok(own);
  input.files = [{ name: "voice.wav", type: "audio/wav", size: 9 }]; input.onchange(); await settle();
  assert.equal(name(), "自分の録音　voice.wav");
  made[2].onerror();
  assert.equal(name(), "other.wav", "A song that cannot be read leaves the other one in place");
}

// 拍の速さは、その画面で変わる。動いている拍は止めない。止めたあと、曲づくりの設定と同じ所に残る。
{
  const storage = device([poem("a", "（1番）\nよるのはし\nかぜがふく\n（サビ）\nひかる")]), t = tab(storage);
  let clock = 0, draw = null;
  Object.assign(t.context, { performance: { now: () => clock }, requestAnimationFrame: fn => { draw = fn; return 1; } });
  t.context.window.matchMedia = () => ({ matches: false }); t.context.window.innerHeight = 800;
  t.elements["ll-flow-stage"].getBoundingClientRect = () => ({ top: 100, bottom: 300 });
  t.open("a"); await on(t, "ll-open-singing"); await on(t, "ll-mode-beat");
  assert.deepEqual(t.elements["ll-flow-line"].children.map(el => el.textContent), ["2　よるのはし", "3　かぜがふく", "5　ひかる"], "Headings are not lines to read");
  assert.equal(t.elements["ll-flow-line"].value, "1");
  await on(t, "ll-flow-play");
  await on(t, "ll-faster"); await on(t, "ll-faster");
  assert.equal(t.elements["ll-flow-play"].textContent, "止める", "Changing the speed does not stop the beat");
  assert.equal(t.elements["ll-tempo"].textContent, "92");
  // 1小節（4拍）ぶん進む時間が、新しい速さになっている。
  const beat = () => t.elements["ll-flow-beats"].children.findIndex(dot => dot.dataset.on === "1");
  clock = 60000 / 92 * 1.01; draw(); assert.equal(beat(), 1);
  clock = 60000 / 92 * 3.01; draw(); assert.equal(beat(), 3);
  assert.equal(stored(storage).library[0].settings.bpm, undefined);
  await on(t, "ll-flow-play"); await on(t, "ll-back");
  assert.equal(stored(storage).library[0].settings.bpm, "92");
  assert.equal(entries(storage).length, 0, "Nothing is left as an unfinished poem");
  assert.equal(t.run("state.view"), "read");
  assert.equal(stored(storage).library[0].result.revisions.length, 0);
  assert.equal(tab(storage).run("state.library[0].settings.bpm"), "92");
}

// 始まる前に欄へ入っていた文字も、1篇の書きかけとして残る。
{
  const storage = device([poem("a", "あ")]), t = harness(storage, "#shelf", "", "まちきれない一行");
  assert.deepEqual(entries(storage).map(d => d.text), ["まちきれない一行"]);
  assert.equal(t.run("state.view"), "write");
  assert.equal(t.elements["ll-view-final"].value, "まちきれない一行");
  assert.equal(harness(device([poem("a", "あ")])).run("state.working"), null);
}

// 一覧の1行：見出しを飛ばした最初の言葉。横には日付と、1つだけの印。
{
  const noted = { ...poem("b", "（1番）\nかわのおと"), title: "無題" };
  noted.result.notes = [{ id: "n1", text: "ここは低く", createdAt: day(1) }];
  const t = tab(device([poem("a", "【サビ】\n\nよるのはし"), noted, { ...poem("c", "（サビ）"), title: "無題" }]));
  const rows = () => t.elements["ll-library-main"].children.map(el => el.children[0].children.map(part => part.textContent).join("|"));
  const marks = () => t.elements["ll-library-main"].children.map(el => el.children[1].children.at(-1).textContent);
  assert.deepEqual(rows(), ["題a|よるのはし", "かわのおと", "（サビ）"], "A heading stands in only when there is nothing else");
  assert.equal(marks()[1], "ひとこと1");
  t.edit("b", "かわのおと ひかる"); await on(t, "ll-back");
  assert.equal(marks()[1], "書きかけ", "What is unfinished comes first");
  // 「無題」を押すと、題の欄から直せる。題のある詩では、何も起きない。
  const at = []; for (const id of ["ll-title", "ll-view-final"]) t.elements[id].focus = () => at.push(id);
  t.open("c"); await on(t, "ll-work-title");
  assert.deepEqual([at, t.run("state.view")], [["ll-title"], "write"]);
  await on(t, "ll-back"); t.open("a"); await on(t, "ll-work-title");
  assert.deepEqual([at.length, t.run("state.view")], [1, "read"]);
}

// 片づけた詩：消えず、一覧の下に移り、探せば出る。印は settings だけ。写しには付かず、確かめが要る間は一覧に出る。
{
  const storage = device([poem("a", "よるのはし"), poem("b", "かわのおと"), poem("c", "ひかる")]), t = tab(storage);
  const list = id => t.elements[id].children.map(el => el.dataset.work).filter(Boolean);
  const before = stored(storage).library.find(i => i.id === "b");
  t.open("b"); await on(t, "ll-open-more"); await on(t, "ll-put-away");
  assert.equal(t.run("state.view"), "read");
  assert.deepEqual(shown(t, "ll-away-note", "ll-put-away"), ["ll-away-note"]);
  await on(t, "ll-back");
  assert.deepEqual([list("ll-library-main"), list("ll-away-list")], [["a", "c"], ["b"]]);
  assert.deepEqual([t.elements["ll-library-main-count"].textContent, t.elements["ll-away-count"].textContent, t.elements["ll-away"].hidden], ["2篇", "1篇", false]);
  const kept = stored(storage).library.find(i => i.id === "b");
  assert.deepEqual([kept.result.final, kept.result.revisions.length, kept.title], [before.result.final, 0, before.title], "Only the mark was added");
  assert.ok(kept.settings.putAway);
  const again = tab(storage);
  assert.equal(again.elements["ll-away"].hidden, false, "It stays away after the page is opened again");
  // 探したときは、片づけた詩も出る。
  again.elements["ll-library-search-main"].oninput({ target: { value: "かわ" } });
  assert.deepEqual(again.elements["ll-library-main"].children.map(el => [el.dataset.work, el.children[1].children.at(-1).textContent]), [["b", "片づけた"]]);
  // ほかの端末とぶつかったときは、一覧に出て確かめられる。
  again.run('state.librarySearch = ""; state.conflicts.b = true; renderLibrary()');
  assert.ok(again.elements["ll-library-main"].children.some(el => el.dataset.work === "b"));
  // 写しは一覧に出る。
  t.open("b"); await on(t, "ll-fork-draft");
  assert.equal(stored(storage).library.find(i => i.title === "題b（写し）").settings.putAway, undefined);
  await on(t, "ll-back"); t.open("b"); await on(t, "ll-bring-back"); await on(t, "ll-back");
  assert.ok(list("ll-library-main").includes("b"));
  assert.equal(t.elements["ll-away"].hidden, true);
  assert.equal("putAway" in stored(storage).library.find(i => i.id === "b").settings, false);
  // 全部片づけても、はじめての画面には戻らない。
  for (const { id } of stored(storage).library) { t.open(id); await on(t, "ll-put-away"); await on(t, "ll-back"); }
  assert.deepEqual(shown(t, "ll-start", "ll-list-head", "ll-away"), ["ll-away"]);
  // バックアップを読み込んでも、片づけた詩は片づけたまま。
  const copy = tab(device([]));
  await copy.run("importLibraryJson")({ text: async () => JSON.stringify({ drafts: stored(storage).library }) });
  assert.deepEqual(shown(copy, "ll-list-head", "ll-away"), ["ll-away"]);
  assert.equal(copy.elements["ll-away-count"].textContent, "4篇");
}

console.log("Lyric Lab check passed: many drafts, move from v485, late words from an old page, versions, settled conflicts, two pages, sync, backup, full and damaged storage, first screen, typing, history, one step back, waking");
