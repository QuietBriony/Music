import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";
import { spawnSync } from "node:child_process";

const html = readFileSync("lyric-lab.html", "utf8");
const client = readFileSync("lyric-lab.js", "utf8");
const model = readFileSync("lyric-notebook-model.js", "utf8");
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
class Element {
  style = {setProperty() {}}; value = ""; textContent = ""; children = []; hidden = false; dataset = {}; parentElement = {};
  append(...els) { this.children.push(...els); }
  replaceChildren(...els) { this.children = els; }
  addEventListener() {} focus() {} click() {} removeAttribute() {}
}
function harness(storage = new Map()) {
  const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
  const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
  const context = vm.createContext({ console, crypto: webcrypto, Date, Intl, URL, URLSearchParams, Blob, setTimeout,
    navigator: {}, localStorage, location: { hash: "#shelf" }, history: { replaceState() {} },
    window: { addEventListener() {}, scrollTo() {}, confirm: () => true },
    document: { getElementById: id => { assert.ok(elements[id], `missing #${id}`); return elements[id]; }, createElement: () => new Element(), querySelectorAll: () => [] }
  });
  vm.runInContext([model, readFileSync("lyric-flow.js","utf8"), readFileSync("lyric-flow-panel.js","utf8"), client].join("\n"), context);
  return { elements, context, storage, run: code => vm.runInContext(code, context) };
}
const lab = harness();
lab.run("startNewDraft()");
lab.elements["ll-view-final"].value="かって　まって\nよる　ひかる\nふる　ゆれる";
await lab.run("saveFinal()");
const poemId = lab.run("state.working.id");
const flow = lab.context.LyricFlow;
const sample = ["あかり ひかり", "うかぶ ひかり"];
const plans = Object.keys(flow.styles).map(style => flow.score(sample, [], style, "4/4"));
assert.deepEqual(plans.map(p => p.notes[0].tick), [24, -48, 0]);
assert.equal(plans[2].notes.at(-1).tick + plans[2].notes.at(-1).length, plans[2].ticks-96);
assert.ok(plans[0].rhymes.some(r => r.kind==="言葉の返し"));
assert.ok(plans[0].rhymes.some(r => r.sound.includes("a·i")));
const single = flow.score(["きゃっち"], [], "pickup", "3/4");
for (const meter of ["3/4","4/4","5/4","6/8"]) {
  for (const style of Object.keys(flow.styles)) {
    const p = flow.score(sample, [], style, meter, true);
    const {from,to} = p.breaths[0];
    assert.equal(to - from, p.ppq / 2);
    assert.equal(to,p.notes.find(n=>n.line===1).tick);
    assert.ok(p.notes.filter(n=>n.line===0).every(n=>n.tick+n.length<=from));
    const session = flow.rehearsal(p,true);
    assert.equal(flow.cue(p,session,p.bar+from).text,"吸う");
    assert.equal(flow.cue(p,session,session.passTicks).turn,"自分の番");
    assert.equal(flow.cue(p,session,session.passTicks+p.bar+to).text,p.lines[1][0].label);
    assert.equal(flow.cue(p,session,session.ticks),null);
  }
}
assert.equal(flow.score(["うた"], [], "pickup", "3/4",true).breaths.length,0);
assert.equal(single.notes.length,3);
assert.equal(single.notes[1].mora,"っ");
for (const exchange of [false,true]) {
  const midi = Buffer.from(flow.midi(single,84,exchange));
  assert.equal(midi.toString("ascii",0,4),"MThd");
  assert.equal(midi.readUInt16BE(12),96);
  assert.equal(midi.length,22+midi.readUInt32BE(18));
  let ticks=0, ix=22, onsets=[], clicks=[], markers=[], tempo;
  while (ix<midi.length) {
    let delay=0, byte;
    do { byte=midi[ix++]; delay=(delay<<7)+(byte&127); } while(byte&128);
    ticks+=delay;
    if(midi[ix]===255) {
      const type=midi[ix+1], len=midi[ix+2];
      if(type===81) tempo=midi.readUIntBE(ix+3,len);
      if(type===6) markers.push([ticks,midi.toString("ascii",ix+3,ix+3+len)]);
      ix+=3+len;
    } else {
      if(midi[ix]===144) onsets.push(ticks);
      if(midi[ix]===153) clicks.push(ticks);
      ix+=3;
    }
  }
  assert.equal(tempo,Math.round(60000000/84));
  assert.deepEqual(onsets,Array.from(single.notes).filter(n=>n.mora!=="っ").map(n=>single.bar+n.tick));
  const pass=single.bar+single.ticks;
  assert.equal(ticks,pass*(exchange?2:1));
  assert.deepEqual(markers,exchange?[[0,"Guide"],[pass,"Your turn"]]:[]);
  assert.equal(clicks.at(-1),ticks-single.ppq);
}
assert.equal(flow.score(["うた"],[],"cut","6/8").bar,288);

lab.elements["ll-flow-line"].value="1"; lab.elements["ll-flow-line"].onchange();
lab.elements["ll-flow-style"].value="pickup"; lab.elements["ll-flow-style"].onchange();
lab.elements["ll-flow-breath"].checked=true; lab.elements["ll-flow-breath"].onchange();
lab.elements["ll-flow-reading"].value="よる ひかる\nふる ゆれる"; lab.elements["ll-flow-reading"].oninput();
const trial=harness(new Map(lab.storage));
trial.run("resumeWorkspace()");
assert.equal(trial.elements["ll-flow-line"].value,"1");
assert.equal(trial.elements["ll-flow-style"].value,"pickup");
await trial.run("keepFlow()");
assert.match(trial.run("buildAiHandoffPacket()"),/2行目〜　先に入って渡す/);
const restored=harness(new Map(trial.storage)); restored.run("loadDraftFromLibrary("+JSON.stringify(poemId)+")");
assert.equal(restored.elements["ll-flow-line"].value,"1");
assert.equal(restored.elements["ll-flow-style"].value,"pickup");
assert.equal(restored.elements["ll-flow-breath"].checked,true);
assert.match(restored.run("flowSheet(state.working)"),/半拍吸う/);
restored.elements["ll-flow-line"].value="0";restored.elements["ll-flow-line"].onchange();
restored.elements["ll-flow-style"].value="cut";restored.elements["ll-flow-style"].onchange();
await restored.run("keepFlow()");
assert.equal(restored.run("state.working.result.flowTakes.length"),2);
restored.run("state.working.result.final='new text'; renderWork()");
assert.equal(restored.run("flowSheet(state.working)"),"");
restored.run("startNewDraft()");
assert.equal(restored.run("flowTakes(state.working).length"),0);


const h = harness();
assert.equal(h.run("NB.body({result:{final:'',draft:'legacy draft'},seed:'legacy seed'})"), "legacy draft");
assert.equal(h.run("NB.body({result:{final:'',draft:''},seed:'legacy seed'})"), "legacy seed");
await h.run("importLibraryJson({text: async () => JSON.stringify({drafts:[{id:'bad',result:{notes:'broken'}}]})})");
assert.equal(h.run("state.library.length"), 0, "invalid backup must not mutate the library");
const set = (id, value) => { h.elements[id].value = value; };
h.run("startNewDraft()");
assert.match(h.elements["ll-saved-state"].textContent, /まだ保存/);
set("ll-title", "Test title"); set("ll-view-final", "first\n\nsecond");
await h.run("saveFinal()");
assert.equal(h.elements["ll-poem"].textContent, "first\n\nsecond");
const id = h.run("state.working.id");
// Follow the reader → line note → shelf → editor path with an unsent note.
const annotated = harness(new Map(h.storage));
annotated.run(`loadDraftFromLibrary(${JSON.stringify(id)})`);
annotated.elements["ll-note-line"].value = "second";
annotated.elements["ll-note"].value = "hold the vowel";
annotated.run("markDirty(); openShelf()");
const back = harness(annotated.storage);
back.context.window.confirm = () => { throw new Error("Resuming an annotation must not discard it"); };
back.run(`loadDraftFromLibrary(${JSON.stringify(id)})`);
back.elements["ll-edit"].onclick();
assert.equal(back.elements["ll-edit-note-list"].children[0].children[0].textContent, "second");
back.elements["ll-cancel-edit"].onclick();
assert.equal(back.elements["ll-note"].value, "hold the vowel");
back.elements["ll-edit"].onclick();
back.elements["ll-view-final"].value = "reworded";
await back.run("saveFinal()");
assert.equal(back.elements["ll-note-line"].value, "second");
await back.run("addNote({preventDefault(){}})");
assert.equal(back.run("state.working.result.notes[0].quote"), "second");
assert.equal(back.elements["ll-note-line"].value, "");
assert.equal(back.run("NB.body(state.working)"), "reworded");
assert.match(back.run("buildAiHandoffPacket()"), /「second」\nhold the vowel/);
h.run("state.working.settings.extra = { preserved: true }; state.working.result.production = 'custom sound directions';");
set("ll-note", "personal note"); set("ll-sound-note", "quiet voice");
await h.run("addNote({preventDefault(){}})");
assert.equal(h.run("state.working.result.notes.length"), 1);
assert.equal(h.run("state.working.result.soundNote"), "quiet voice");
set("ll-view-final", "revision");
await h.run("saveFinal()");
assert.equal(h.run("state.working.result.original.text"), "first\n\nsecond");
assert.equal(h.run("state.working.result.revisions[0].text"), "first\n\nsecond");
assert.equal(h.run("state.working.settings.extra.preserved"), true);
assert.equal(h.run("state.working.result.production"), "custom sound directions");
await h.run("forkDraftToLibrary()");
assert.notEqual(h.run("state.working.id"), id);
assert.equal(h.run("NB.body(state.working)"), "revision", "fork must copy, never generate");
h.run("state.working.result.notes[0].text = 'changed on copy'");
assert.equal(h.run(`state.library.find(i => i.id === ${JSON.stringify(id)}).result.notes[0].text`), "personal note", "no result aliases");
set("ll-view-final", "unsaved revision"); h.run("state.editing = true; markDirty()");
const reopened = harness(h.storage);
assert.ok(reopened.run("state.resume"));
reopened.run("persist(); resumeWorkspace()");
assert.equal(reopened.elements["ll-view-final"].value, "unsaved revision");
// A cloud pull must preserve the base revision of an open dirty editor.
const fresh = JSON.parse(h.run("JSON.stringify(state.working)")); fresh.updatedAt = "2099-01-01T00:00:00.000Z"; fresh.result.final = "other device";
h.run(`state.bases[state.working.id] = '2026-01-01T00:00:00.000Z'; delete state.pending[state.working.id]`);
set("ll-sync-token-main", "fixture-token");
h.context.fetch = async () => ({ ok: true, json: async () => ({ drafts: [fresh] }) });
await h.run("cloudPull()");
assert.equal(h.run("state.bases[state.working.id]"), "2026-01-01T00:00:00.000Z");
assert.equal(h.elements["ll-view-final"].value, "unsaved revision");
let sent;
h.context.fetch = async (_url, init) => { sent = JSON.parse(init.body); return { status: 409, ok: false }; };
await h.run("saveFinal()");
assert.equal(sent.drafts.length, 1, "only changed poem is posted");
assert.equal(sent.drafts[0].baseUpdatedAt, "2026-01-01T00:00:00.000Z");
assert.ok(h.run("state.conflicts[state.working.id]"));
assert.equal(h.run("NB.body(state.working)"), "unsaved revision");
h.context.localStorage.setItem = () => { throw new Error("quota"); };
set("ll-view-final", "quota text"); await h.run("saveFinal()");
assert.match(h.elements["ll-saved-state"].textContent, /保存に失敗/);
assert.equal(h.run("NB.body(state.working)"), "quota text");

const race = harness();
race.run("startNewDraft()");
race.elements["ll-view-final"].value = "sending";
race.elements["ll-sync-token-main"].value = "fixture-token";
race.context.fetch = async () => {
  race.run("state.library[0].updatedAt = '2099-01-01T00:00:00.000Z'; state.library[0].result.final = 'typed during sync'; state.pending[state.library[0].id] = true");
  return { ok: true, status: 200 };
};
await race.run("saveFinal()");
assert.equal(race.run("Object.keys(state.pending).length"), 1);
assert.match(race.elements["ll-status"].textContent, /新しい変更/, "an older response must not claim a new edit was synced");

const legacyStorage = new Map([["music-stack.lyric-lab.library.v1", JSON.stringify([{id:"offline-legacy",title:"Test",result:{final:"local revision"},updatedAt:"2026-02-01T00:00:00.000Z"}])]]);
const legacy = harness(legacyStorage);
legacy.elements["ll-sync-token-main"].value = "fixture-token";
legacy.context.fetch = async () => ({ok:true,json:async()=>({drafts:[{id:"offline-legacy",result:{final:"older cloud"},updatedAt:"2026-01-01T00:00:00.000Z"}]})});
await legacy.run("cloudPull()");
assert.equal(legacy.run("state.library[0].result.final"), "local revision", "migration must not discard newer offline work");
assert.equal(legacy.run("state.pending['offline-legacy']"), true);

// Exercise the actual upsert SQL against SQLite, including stale devices.
const api = await import(`data:text/javascript;base64,${Buffer.from(readFileSync("functions/api/lyric-drafts.js", "utf8")).toString("base64")}`);
const py = `import sqlite3,json,sys\np=json.load(sys.stdin); d=sqlite3.connect(':memory:'); d.row_factory=sqlite3.Row\nd.execute('CREATE TABLE lyric_drafts(id TEXT PRIMARY KEY,title TEXT,source_url TEXT,seed TEXT,settings_json TEXT,result_json TEXT,reroll INTEGER,active_view TEXT,created_at TEXT,updated_at TEXT)')\nfor r in p['rows']: d.execute('INSERT INTO lyric_drafts VALUES(?,?,?,?,?,?,?,?,?,?)',list(r.values()))\nchanges=[]\nfor s in p['statements']: changes.append(d.execute(s['sql'],s['values']).rowcount)\nprint(json.dumps({'changes':changes,'rows':[dict(r) for r in d.execute('SELECT * FROM lyric_drafts')]}))`;
const db = { rows: [], prepare(sql) { return { bind(...values) { return { sql, values }; } }; }, async batch(statements) {
  const child = spawnSync("python", ["-X", "utf8", "-c", py], { input: JSON.stringify({ rows: this.rows, statements }), encoding: "utf8" });
  assert.equal(child.status, 0, child.stderr);
  const out = JSON.parse(child.stdout); this.rows = out.rows; return out.changes.map(changes => ({ meta: { changes } }));
} };
const post = draft => api.onRequest({ env: { LYRIC_LAB_TOKEN: "fixture-token", LYRIC_LAB_DB: db }, request: new Request("https://test.invalid/api/lyric-drafts", { method: "POST", headers: { "X-Lyric-Lab-Token": "fixture-token" }, body: JSON.stringify({ drafts: [draft] }) }) });
const draft = { id: "sql-test", title: "Test", result: { final: "initial" }, updatedAt: "2026-01-01T00:00:00.000Z", baseUpdatedAt: null };
assert.equal((await post(draft)).status, 200);
assert.equal((await post({ ...draft, result: { final: "new" }, updatedAt: "2026-01-02T00:00:00.000Z", baseUpdatedAt: draft.updatedAt })).status, 200);
assert.equal((await post({ ...draft, result: { final: "stale" }, updatedAt: "2026-01-03T00:00:00.000Z", baseUpdatedAt: draft.updatedAt })).status, 409);
assert.equal((await post({ ...draft, updatedAt: "2026-01-04T00:00:00.000Z" })).status, 409, "unverified copy cannot overwrite cloud");
delete draft.baseUpdatedAt;
assert.equal((await post(draft)).status, 409, "legacy old timestamp cannot replace newer row");
assert.equal((await post({ ...draft, updatedAt: "2099-01-01T00:00:00.000Z" })).status, 409, "legacy clients must refresh before updating existing records");
assert.equal(JSON.parse(db.rows[0].result_json).final, "new");
console.log("Lyric notebook: preservation, resume, quota, selective sync and SQLite concurrency passed");
