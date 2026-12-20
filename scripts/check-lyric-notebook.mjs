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
  addEventListener() {} focus() {} click() {} scrollIntoView() {} removeAttribute() {} setAttribute() {}
}
function harness(storage = new Map(), hash = "#shelf", search = "") {
  const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
  const route = elements["ll-listen-route"];
  route.options = route.children;
  route.append = (o) => {
    Object.defineProperty(o,"selected",{set:() => {route.selectedOptions=[o];}});
    route.options.push(o);
    if (!route.selectedOptions) o.selected=true;
  };
  for (const [,url,path,tool,label] of html.matchAll(/<option value="([^"]+)" data-path="([^"]*)" data-tool="([^"]+)">([^<]+)/g)) {
    route.append({value:url.replaceAll("&amp;","&"),dataset:{path,tool},textContent:label});
  }
  const localStorage = { getItem: k => storage.get(k) ?? null, setItem: (k, v) => storage.set(k, v) };
  const listeners = {};
  const context = vm.createContext({ console, crypto: webcrypto, Date, Intl, URL, URLSearchParams, Blob, setTimeout,
    navigator: {}, localStorage, location: { hash, search }, history: { replaceState() {} },
    window: { addEventListener(name,fn) { listeners[name]=fn; }, scrollTo() {}, confirm: () => true },
    document: { getElementById: id => { assert.ok(elements[id], `missing #${id}`); return elements[id]; }, createElement: () => new Element(), querySelectorAll: () => [] }
  });
  vm.runInContext([model, readFileSync("lyric-flow.js","utf8"), readFileSync("lyric-flow-panel.js","utf8"), readFileSync("lyric-singing.js","utf8"), client].join("\n"), context);
  return { elements, context, storage, listeners, run: code => vm.runInContext(code, context) };
}
// The same notebook is used from every app. Fresh links select a bookmark
// without saving, opening a draft, or feeding device state into its URL.
const memo = (search,storage) => harness(storage,"#listen-notes",search);
const oldArrangement = "https://music-stack.pages.dev/band-room.html?band=tabasco&song=human-fly&mode=stems#br-acid-live";
assert.equal(memo("?listen=dub").run(`listeningLink(${JSON.stringify(oldArrangement)})`)?.value, oldArrangement);
const gardenQuery = "?listen=water&scene=garden_morning&view=orbit&trace=local&token=private";
const garden = memo(gardenQuery);
const bookmark = "https://quietbriony.github.io/namima/?scene=garden_morning&view=orbit";
assert.equal(garden.elements["ll-listen-try"].href,bookmark);
assert.equal(garden.storage.size,0);
garden.run("openListeningNote()");
assert.equal(garden.elements["ll-listen-replay"].href,bookmark);
assert.match(garden.elements["ll-note"].placeholder,/指を離した/);
const record = async (h,kind,text) => {
  h.elements["ll-listen-kind"].value=kind;
  h.elements["ll-note"].value=text;
  await h.run("addNote({preventDefault(){}})");
};
const known = memo("?tool=band-room&band=tabasco&song=under-the-moon&mode=synth&t=172&cue=1");
assert.match(known.elements["ll-listen-selection"].textContent,/Under the Moon.*AI再現.*2:52/);
const compare = new Map();
for (const [mode,variant,title] of [
  ["original","master=live","ライブ補正"], ["original","master=original","元の仮ミックス"],
  ["stems","mix=minus-bass","ベース抜き"], ["stems","mix=minus-guitar","ギターほか抜き"],
  ["stems","mix=dub","Dub"], ["stems","mix=blend","調和ミックス"],
  ["stems","mix=drums-only","ドラムだけ"], ["stems","mix=minus-drums","ドラム抜き"],
  ["stems","mix=karaoke","歌抜き"], ["stems","mix=live","以前のライブ設定"], ["stems","mix=dense","厚め"],
  ["synth","guitar=score&vocal=resynth","楽器を再演・再合成の歌"], ["synth","arrangement=score","譜面だけ"]
]) {
  const params = "band=tabasco&song=human-fly&mode="+mode+"&t=53&cue=1&"+variant;
  const version = memo("?listen=live&tool=band-room&"+params+"&trace=private&solo=1&file=secret", compare);
  version.run("openListeningNote()");
  assert.ok(version.elements["ll-work-title"].textContent.includes(title));
  assert.equal(version.elements["ll-listen-replay"].href,"https://music-stack.pages.dev/band-room.html?"+params);
  if (variant==="mix=dub") assert.match(version.elements["ll-note"].placeholder,/エコー/);
  assert.equal(version.run("state.working.result.notes.length"),0,"Distinct mixes must not reuse the previous notes");
  await record(version,"adjust",title);
}
assert.equal(memo(gardenQuery,compare).run("state.library.length"),13);
for(const query of ["hey&mode=stems&mix=dub","tabasco&mode=synth&vocal=resynth","hey&mode=stems&mix=constructor","human-fly&mode=original&mix=dub&vocal=resynth"]) {
  assert.doesNotMatch(memo("?tool=band-room&band=tabasco&song="+query).elements["ll-listen-try"].href,/mix=|vocal=/);
}
assert.doesNotMatch(memo("?tool=band-room&band=tabasco&song=hey&mode=synth&cue=1&t=304.99").elements["ll-listen-try"].href,/cue=|&t=/);
const shared=new Map();
const a=memo(gardenQuery,shared), b=memo("?tool=drum-floor",shared);
a.run("openListeningNote()");
await record(a,"adjust","庭を少し遠く");
// A delayed storage event must not let an old tab overwrite a new entry.
b.run("openListeningNote()");
await record(b,"playback","キックの頭");
a.listeners.storage({key:a.run("NOTEBOOK_KEY")});
assert.match(a.run("listeningReport()"),/キックの頭/);
await record(a,"keep","葉っぱ");
assert.equal(memo(gardenQuery,shared).run("state.library.length"),2);
const c=memo(gardenQuery,shared);
c.run("openListeningNote()");
await record(a,"adjust","今の余韻");
c.elements["ll-note"].value="まだ送っていない文";
c.run("markDirty()");
await c.run("addNote({preventDefault(){}})");
assert.match(c.elements["ll-saved-state"].textContent,/別の画面/);
assert.equal(c.elements["ll-note"].value,"まだ送っていない文");
assert.match(memo(gardenQuery,shared).run("listeningReport()"),/今の余韻/);
c.elements["ll-sync-token-main"].value="fixture";
let pushes=0;
c.context.fetch=async()=>{pushes++;return {ok:true}};
assert.equal(await c.run("cloudPush()"),false);
assert.equal(pushes,0,"Do not post a superseded local copy");
await record(garden,"keep","余韻を残す");
await record(garden,"note","個人的な感想");
await record(garden,"adjust","返事は遠く");
await record(garden,"playback","復帰で無音");
assert.match(garden.elements["ll-listen-count"].textContent,/2件/);
garden.run("state.library.push({id:'poem',title:'詩',result:{final:'秘密',notes:[{text:'詩の追記',listeningKind:'adjust'}]}})");
garden.elements["ll-listen-kind"].value="keep";
garden.elements["ll-note"].value="未送信の書きかけ";
garden.run("markDirty()");
await garden.run("markListeningCheck(state.working.result.notes[2].id)");
assert.equal(garden.elements["ll-note"].value,"未送信の書きかけ");
assert.equal(garden.elements["ll-listen-kind"].value,"keep");
assert.match(garden.elements["ll-listen-count"].textContent,/1件/);
const report=garden.run("listeningReport()");
assert.match(report,/余韻を残す/);assert.match(report,/復帰で無音/);
assert.doesNotMatch(report,/秘密|詩の追記|個人的|未送信|返事は遠く|token|trace/);
assert.equal(garden.run("NB.listeningQueue(state.library,false).length"),1);
const reopenedGarden=memo(gardenQuery,new Map(garden.storage));
reopenedGarden.context.window.confirm=()=>{throw Error("Returning to the same scene must resume the draft");};
reopenedGarden.run("openListeningNote()");
assert.equal(reopenedGarden.elements["ll-note"].value,"未送信の書きかけ");
assert.equal(reopenedGarden.elements["ll-listen-kind"].value,"keep");
await reopenedGarden.run("markListeningCheck(state.working.result.notes[3].id)");
assert.equal(reopenedGarden.run("listeningReport()"),"");
await reopenedGarden.run("markListeningCheck(state.working.result.notes[2].id)");
assert.match(reopenedGarden.run("listeningReport()"),/返事は遠く/);
const otherScene=memo("?listen=water&scene=soft_sleep",new Map(garden.storage));
otherScene.context.window.confirm=()=>false;
otherScene.run("openListeningNote()");
assert.equal(otherScene.run("state.resume.note"),"未送信の書きかけ");
const band=memo("?tool=band-room&band=tabasco&song=hey&mode=stems&t=59.3&cue=1&token=private&loopStart=7");
band.run("openListeningNote()");
assert.equal(band.elements["ll-listen-replay"].href,"https://music-stack.pages.dev/band-room.html?band=tabasco&song=hey&mode=stems&t=59.3&cue=1");
assert.match(band.elements["ll-work-title"].textContent,/Hey.*0:59.3/);
await record(band,"adjust","打感");
const recheck = memo("?tool=band-room&band=tabasco&song=hey&mode=stems&t=59.3&cue=1",new Map(band.storage));
recheck.run("openListeningNote()");
assert.equal(recheck.run("state.working.result.notes[0].text"),"打感");
for(const url of [bookmark+"&token=bad","https://example.test/?scene=garden_morning","javascript:alert(1)",band.elements["ll-listen-replay"].href+"&trace=hidden"]) {
  assert.equal(band.run(`listeningLink(${JSON.stringify(url)})`),null);
}
assert.equal(band.run("NB.bandBookmark(new URLSearchParams('band=tabasco&song=__proto__&mode=original'))"),null);
for(const time of ["-1","1000","a","Infinity","500"]) {
  assert.doesNotMatch(memo("?tool=band-room&band=tabasco&song=hey&mode=synth&cue=1&t="+time).elements["ll-listen-try"].href,/cue=|&t=/);
}
for (const [q,path] of [["chill","/chill/session.html"],["chill&page=radio","/chill/"],["drum-floor","/drum-floor/"],["desk","/openclaw/"],["core-rig","/index.html"],["hazama-fm","/fm.html"],["practice","/practice/index.html"]]) {
  assert.equal(new URL(memo("?tool="+q).elements["ll-listen-try"].href).pathname,path);
}
for (const song of JSON.parse(readFileSync("presets/bands.json","utf8")).bands.tabasco.songs) {
  for (const mode of ["original","stems","synth"]) {
    const query="band=tabasco&song="+song.id+"&mode="+mode+"&t=0&cue=1";
    assert.equal(memo("?tool=band-room&"+query).elements["ll-listen-try"].href,"https://music-stack.pages.dev/band-room.html?"+query);
  }
}
// The singing tools do not fetch linked audio, capture the microphone or edit the cloud directly.
assert.doesNotMatch(readFileSync("lyric-singing.js", "utf8"), /getUserMedia|MediaRecorder|fetch\s*\(|XMLHttpRequest|sendBeacon|innerHTML/);
const fromBand = "#band-room=demo-band&song=sample&mode=synth&t=6.5&vocal=owner&token=private";
const singer = harness(new Map(), fromBand);
singer.run("startNewDraft()");
singer.elements["ll-title"].value = "見本";
singer.elements["ll-view-final"].value = "つき ひかる\nひとつ まわる";
await singer.run("saveFinal()");
const bandLink = "https://music-stack.pages.dev/band-room.html?band=demo-band&song=sample&mode=synth&t=6.5&cue=1";
singer.elements["ll-use-band"].onclick();
assert.equal(singer.elements["ll-link-url"].value, bandLink);
assert.equal(singer.elements["ll-song-kind"].value, "rock");
assert.equal(singer.elements["ll-link-role"].value, "reference");
assert.equal(singer.run("Singing.songs(state.working).length"), 0);
const continueTake = harness(new Map(singer.storage), fromBand);
continueTake.run("resumeWorkspace()");
assert.equal(continueTake.elements["ll-link-url"].value, bandLink);
assert.equal(continueTake.elements["ll-singing"].hidden, false);
await continueTake.elements["ll-link-form"].onsubmit({preventDefault(){}});
assert.equal(continueTake.run("state.dirty"), false);
assert.equal(continueTake.run("Singing.songs(state.working)[0].href"), bandLink);
assert.equal(continueTake.run("Singing.kind(state.working)"), "rock");
assert.equal(continueTake.run("Singing.filterShelf([...state.library,{id:'other',result:{}}]).length"), 1);
assert.equal(continueTake.run("Singing.filterShelf(state.library).length"), 1);
assert.throws(() => continueTake.run("Singing.add(state.working, {role:'reference',kind:'rock',url:" + JSON.stringify(bandLink) + "})"), /すでに/);
for (const bad of ["http://example.org/song", "javascript:alert(1)", "https://me:secret@example.org/track", "blob:https://local/take", "file:///local", ""]) {
  assert.throws(() => continueTake.run("Singing.add(state.working, {role:'me',kind:'song',url:" + JSON.stringify(bad) + "})"), /https/);
}
continueTake.run("const savedWork = NB.clone(state.working); const alt = Singing.add(savedWork, {role:'me',kind:'rock',name:'2回目',url:'https://example.org/two'})");
assert.equal(continueTake.run("savedWork.result.singing.links.length"), 1);
assert.equal(continueTake.run("alt.result.singing.links.length"), 2);
assert.equal(continueTake.run("alt.result.singing.pages.length"), 1);
continueTake.run("const different = NB.clone(alt); different.result.final = 'ちがううた'; const changed = NB.checkpoint(alt, different, nowFor(alt))");
assert.equal(continueTake.run("Singing.songs(changed)[0].text"), "つき ひかる\nひとつ まわる");
assert.equal(continueTake.run("changed.result.revisions.length"), 1);
assert.equal(continueTake.run("NB.body(changed)"), "ちがううた");
continueTake.run("const triplet = Singing.add(changed, {role:'guide',kind:'rock',url:'https://example.org/three'})");
assert.equal(continueTake.run("triplet.result.singing.pages.length"), 2);
assert.equal(continueTake.run("Singing.songs(triplet)[0].text"), "ちがううた");
const both = harness();
both.run("state.library = [Singing.add({id:'demo',result:{final:'うた'}}, {role:'backing',kind:'both',url:'https://example.org/work'})]; renderLibrary()");
assert.deepEqual(Array.from(both.elements["ll-song-filter"].children, b => b.textContent), ["すべて", "音源あり", "ロック", "ラップ"]);
for (const i of [2,3]) {
  both.elements["ll-song-filter"].children[i].onclick();
  assert.equal(both.elements["ll-library-main-count"].textContent,"1篇");
}
continueTake.elements["ll-link-name"].value = "新しい声";
continueTake.elements["ll-link-name"].oninput();
continueTake.elements["ll-clear-link"].onclick();
assert.equal(continueTake.run("state.dirty"), false);
continueTake.elements["ll-note"].value = "ひと息";
continueTake.elements["ll-link-url"].oninput();
continueTake.elements["ll-clear-link"].onclick();
assert.equal(continueTake.run("state.dirty"), true);
assert.equal(continueTake.elements["ll-note"].value, "ひと息");
const studioPacket = continueTake.run("const lines = flowLines(savedWork); const take = {at:0,texts:lines,readings:['ツキ ヒカル','ヒトツ マワル'],style:'pickup',breath:true}; Singing.packet(savedWork,take,84,'4/4')");
assert.equal(studioPacket.format, "lyric-lab-voice");
assert.equal(studioPacket.notes[0].tick, -48);
assert.equal(studioPacket.breaths[0].to, studioPacket.notes.find(x => x.line === 1).tick);
assert.doesNotMatch(JSON.stringify(studioPacket), /https:|token|ひと息|settings|example\.org|singing/i);
assert.throws(() => continueTake.run("Singing.packet(changed,take,84,'4/4')"), /選び直し/);
assert.throws(() => continueTake.run("Singing.packet(savedWork,{...take,readings:['月','Light']},84,'4/4')"), /かな/);
assert.throws(() => continueTake.run("Singing.packet(savedWork,{...take,readings:['あ'.repeat(20),'ひかり']},300,'4/4')"), /近すぎ/);
continueTake.run("const study={...take, bpm:84, meter:'4/4', url:'https://example.org/exchange'}; const practice={settings:{bpm:'84'},result:{final:NB.body(alt),flowTakes:[take],flowStudies:[{at:0,texts:lines,url:'https://example.org/demo',rehearsal:study}]}}");
assert.equal(continueTake.run("Singing.songs(practice).length"), 2);
for (const patch of ["{bpm:104}", "{meter:'3/4'}", "{style:'cut'}", "{readings:['a','b']}", "{breath:false}"]) {
  assert.equal(continueTake.run("practice.result.flowStudies[0].rehearsal={...study,..."+patch+"}; Singing.songs(practice).length"), 1);
}
assert.equal(continueTake.run("practice.result.final='別の行'; Singing.songs(practice).length"), 0);
assert.equal(harness(new Map(),"#band-room=demo&song=../private&mode=synth").elements["ll-band-hint"].hidden,true);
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


// New poems use a question as context. Only the writer's two visible fragments
// go into the body. The optional notebook suggestions are independent.
{
  const draft = harness();
  const f = draft.elements;
  draft.run("startNewDraft()");
  assert.equal(f["ll-form"].value, "gesture");
  assert.equal(f["ll-voice"].value, "personal");
  assert.equal(f["ll-gesture"].hidden, false);
  assert.equal(f["ll-hint-choice"].hidden, true);
  assert.equal(f["ll-draw-question"].hidden, true);
  f["ll-question"].value = "context-only";
  draft.run("markDirty(); appendGesture(); generate()");
  assert.equal(f["ll-view-final"].value, "");
  assert.equal(f["ll-view-draft"].textContent, "");
  assert.match(f["ll-pattern-status"].textContent, /一行/);
  const bank = {id:"bank",title:"saved",updatedAt:"2026-01-01T00:00:00.000Z",
    result:{final:"not a hint",writingHints:{question:["q1", null, " Q1 ", "q2"],scenery:["s1","s2"]}}};
  f["ll-sync-token-main"].value = "fixture-token";
  draft.context.fetch = async () => ({ok:true,json:async()=>({drafts:[bank]})});
  await draft.run("cloudPull()");
  f["ll-sync-token-main"].value = "";
  assert.equal(f["ll-draw-question"].hidden, false, "hints arrive without replacing open edits");
  assert.equal(f["ll-question"].value, "context-only");
  f["ll-draw-question"].onclick();
  assert.equal(f["ll-choice-label"].textContent, "このヒントを残す");
  f["ll-draw-scenery"].onclick();
  f["ll-draw-scenery"].onclick();
  assert.equal(f["ll-hint-question"].textContent, "q1");
  assert.equal(f["ll-hint-scenery"].textContent, "s2");
  assert.equal(f["ll-scenery"].value, "");
  assert.equal(f["ll-view-final"].value, "");
  f["ll-scenery"].value = "scene\nscene";
  f["ll-gesture-line"].value = "motion";
  f["ll-view-final"].value = "original  \n";
  const body = "original  \n\nscene\nscene\n\nmotion";
  f["ll-append-gesture"].onclick();
  f["ll-append-gesture"].onclick();
  assert.equal(f["ll-view-final"].value, body);
  const packet = draft.run("buildAiHandoffPacket()");
  assert.match(packet, /context-only/);
  assert.ok(packet.includes(body));
  assert.doesNotMatch(packet, /q1|s2|not a hint|Hook別案/);
  assert.equal(f["ll-hint-choice"].hidden, false);
  assert.equal(f["ll-choice-label"].textContent, "この組み合わせを残す");
  assert.equal(draft.run("controls().writingSelection"), null);
  f["ll-keep-hints"].checked = true;
  draft.run("markDirty()");
  assert.match(draft.run("buildAiHandoffPacket()"), /q1\ns2/);
  assert.doesNotMatch(draft.run("buildAiHandoffPacket()"), /not a hint|q2|s1/);
  draft.run("generate()");
  assert.equal(f["ll-view-draft"].textContent, "scene\nscene\n\nmotion");
  f["ll-form"].value = "compact"; f["ll-form"].onchange();
  assert.equal(f["ll-gesture"].hidden, true);
  assert.equal(f["ll-view-draft"].textContent, "");
  assert.equal(draft.run("state.generated"), null);
  assert.doesNotMatch(draft.run("buildAiHandoffPacket()"), /context-only|q1|s2/);
  f["ll-form"].value = "gesture"; f["ll-form"].onchange();
  draft.run("openShelf()");
  const again = harness(new Map(draft.storage));
  again.run("resumeWorkspace()");
  assert.equal(again.elements["ll-question"].value, "context-only");
  assert.equal(again.elements["ll-gesture-line"].value, "motion");
  assert.equal(again.elements["ll-keep-hints"].checked, true);
  assert.equal(again.elements["ll-hint-scenery"].textContent, "s2");
  assert.equal(again.elements["ll-view-final"].value, body);
  await again.run("saveFinal()");
  assert.equal(again.run("state.working.settings.scenery"), "scene\nscene");
  assert.equal(again.run("state.working.settings.writingSelection.question"), "q1");
  assert.equal(again.run("NB.body(state.working)"), body);
  const savedId = again.run("state.working.id");
  again.run("loadDraftFromLibrary('bank')");
  assert.equal(again.elements["ll-keep-hints"].checked, false);
  assert.equal(again.elements["ll-hint-question"].textContent, "");
  assert.equal(again.elements["ll-form"].value, "full", "legacy works retain the old default");
  assert.equal(again.elements["ll-gesture"].hidden, true);
  assert.equal(again.elements["ll-question"].value, "");
  again.elements["ll-form"].value = "chant";
  again.elements["ll-form"].onchange();
  await again.elements["ll-save-pattern"].onclick();
  const reopened = harness(new Map(again.storage));
  reopened.run("loadDraftFromLibrary(" + JSON.stringify(savedId) + ")");
  assert.match(reopened.run("buildAiHandoffPacket()"), /q1\ns2/);
  reopened.elements["ll-keep-hints"].checked = false;
  await reopened.elements["ll-save-pattern"].onclick();
  assert.equal(reopened.run("state.working.settings.writingSelection"), null);
  assert.doesNotMatch(reopened.run("buildAiHandoffPacket()"), /q1|s2/);
  reopened.run("loadDraftFromLibrary('bank')");
  assert.equal(reopened.elements["ll-form"].value, "chant");
  assert.equal(reopened.run("writingHints('question').join(',')"), "q1,q2");
  reopened.elements["ll-form"].value = "gesture";
  reopened.elements["ll-form"].onchange();
  reopened.elements["ll-gesture-line"].value = "one line";
  reopened.elements["ll-append-gesture"].onclick();
  assert.equal(reopened.run("state.editing"), true);
  assert.equal(reopened.elements["ll-view-final"].value, "not a hint\n\none line");
  assert.equal(reopened.run("NB.body(state.working)"), "not a hint");
  reopened.run("state.working.result.listeningRoute = {}; renderWork()");
  assert.equal(reopened.elements["ll-writing"].hidden, true);
}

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
console.log("Lyric notebook: bookmarks, review, multiple tabs, preservation, resume, quota, selective sync and SQLite concurrency passed");
