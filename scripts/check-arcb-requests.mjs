import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { cues } from "../audio/karaoke-cues.mjs";
import { bindInbox, proposal, deliver } from "../audio/karaoke-inbox.mjs";
import { problem, endpoint } from "../audio/karaoke-requests.mjs";
import { onRequest } from "../functions/api/arcb-requests.js";

// Exercise the actual migration and bound SQL with no Cloudflare account,
// network, recording or existing drafts.
const sqlite = new DatabaseSync(":memory:");
for (const name of ["0001_lyric_lab","0002_arcb_requests","0002_arcb_requests"]) {
  sqlite.exec(readFileSync(new URL("../migrations/"+name+".sql",import.meta.url),"utf8"));
}
const db = {
  prepare(sql) {
    const stmt = sqlite.prepare(sql);
    return { bind:(...params)=>({
      run:()=>({ success:true, meta:stmt.run(...params) }),
      first:()=>stmt.get(...params)
    }) };
  }
};
const site = "https://music-stack.pages.dev";
const mirror = "https://quietbriony.github.io";
const api = site + "/api/arcb-requests";
assert.equal(endpoint(site,"/band-room"),api);
assert.equal(endpoint(mirror,"/Music/band-room.html"),api);
assert.equal(endpoint(mirror,"/Other/"),null);
assert.equal(endpoint("https://preview.music-stack.pages.dev","/band-room"),null);
const local = "http://127.0.0.1:8700";
assert.equal(endpoint(local,"/"),local+"/api/arcb-requests");
const count = () => sqlite.prepare("SELECT COUNT(*) AS n FROM arcb_requests").get().n;
const query = async (data, expected, options={}) => {
  const { method="POST",origin=site, type="application/json", url=api, env={ LYRIC_LAB_DB:db } } = options;
  const headers = { "Content-Type":type };
  if (origin) headers.Origin = origin;
  const body = method === "POST" ? (typeof data === "string" ? data : JSON.stringify(data)) : undefined;
  const response = await onRequest({ request:new Request(url,{ method,headers,body }),env });
  assert.equal(response.status,expected);
  assert.equal(response.headers.get("cache-control"),"private, no-store");
  assert.equal(response.headers.get("vary"),"Origin");
  assert.equal(response.headers.get("access-control-allow-origin"),[403,405].includes(expected)?null:origin);
  if (expected === 204) assert.equal(await response.text(),"");
  else assert.deepEqual(await response.json(),{ ok:expected === 200 });
};
const fields = { place:" 1:12 ",note:"  テスト  ",revision:" Test ",memo:"private",mark:"private",audio:"private" };
const song = "under-the-moon", atMs = cues[song][0][0];
const retake = proposal({kind:"retake",song,part:"bass",line:1,atMs},fields);
const lyric = proposal({kind:"lyric",song,part:"bass",line:1,atMs},fields);
assert.deepEqual(retake,{ kind:"retake",song,part:"bass",place:"1:12",note:"テスト" });
assert.deepEqual(lyric,{ kind:"lyric",song,line:1,atMs,revision:"Test" });
for (const [name,rows] of Object.entries(cues)) {
  for (const [index,[start]] of rows.entries()) {
    const data = { ...lyric,song:name,line:index+1,atMs:start,id:randomUUID() };
    assert.equal(problem(data,cues),"");
    assert.ok(problem({...data,atMs:start+1},cues));
  }
}
const A = { ...retake,id:randomUUID() }, B = { ...lyric,id:randomUUID() };
for (const method of ["GET","DELETE","PUT","HEAD"]) await query(null,405,{method});
await query(null,204,{method:"OPTIONS",origin:mirror});
await query(A,403,{origin:"https://example.org"});
await query(A,403,{origin:""});
await query(A,403,{url:api+"?anything=1"});
await query(A,403,{url:"https://preview.music-stack.pages.dev/api/arcb-requests"});
await query(A,415,{type:"multipart/form-data"});
await query(A,503,{env:{}});
await query("あ".repeat(1500),413);
for (const data of [
  null,"no JSON",{},[],{...A,id:""},{...A,song:"missing"},{...A,song:"constructor"},{...A,part:"other"},
  {...A,part:"__proto__"},{...A,place:""},{...A,note:"a".repeat(121)},{...A,place:"http://example.org"},
  {...A,note:"test@example.org"},{...A,place:"a\nb"},{...A,note:123},{...A,memo:"private"},{...A,audio:"blob"},
  {...B,revision:" "},{...B,revision:"\u200b"},{...B,line:0},{...B,atMs:0},{...B,line:"1"},
  {...B,revision:"x".repeat(241)},{...B,mark:"x"},{...B,revision:"data:audio/wav;base64,AA"}
]) await query(data,400);
assert.equal(count(),0);
await query(A,200);
await query(A,200);
await query(B,200,{origin:mirror});
assert.equal(count(),2);
const row = sqlite.prepare("SELECT song_id,part,place,line_no,at_ms,body FROM arcb_requests WHERE id = ?");
assert.deepEqual({...row.get(A.id)},{song_id:song,part:"bass",place:"1:12",line_no:null,at_ms:null,body:"テスト"});
assert.deepEqual({...row.get(B.id)},{song_id:song,part:null,place:null,line_no:1,at_ms:atMs,body:"Test"});
for (let i = count(); i < 40; i++) await query({...A,id:randomUUID(),note:""},200);
await query({...A,id:randomUUID()},429);
await query(A,200);
assert.equal(count(),40);
sqlite.exec("UPDATE arcb_requests SET created_at = unixepoch()-65");
await query({...A,id:randomUUID()},200);
const older = sqlite.prepare("INSERT INTO arcb_requests (id,created_at,kind,song_id,part,place,body) VALUES (?,unixepoch()-600,'retake','hey','drums','0:11','')");
for (let i = count(); i < 400; i++) older.run(randomUUID());
await query({...A,id:randomUUID()},429);
assert.equal(count(),400);
assert.equal(sqlite.prepare("SELECT count(*) AS n FROM lyric_drafts").get().n,0);
sqlite.close();

const original = globalThis.fetch;
try {
  let response;
  globalThis.fetch = async (url,init) => {
    assert.equal(url,api);
    assert.equal(init.credentials,"omit");
    assert.equal(init.cache,"no-store");
    assert.equal(init.referrerPolicy,"no-referrer");
    assert.equal(init.redirect,"error");
    assert.deepEqual(JSON.parse(init.body),B);
    return response;
  };
  response = Response.json({ok:true});
  assert.equal(await deliver(api,B),"");
  response = new Response("<html></html>");
  assert.match(await deliver(api,B),/確認できません/);
  response = new Response("",{ status:429 });
  assert.match(await deliver(api,B),/混み合って/);
  globalThis.fetch = async () => { throw Error("offline"); };
  assert.match(await deliver(api,B),/コピー/);

  // Opening a preview never posts. A playing album can change songs
  // underneath it, but retries retain the original position and ID.
  globalThis.location = new URL(mirror+"/Music/band-room.html?mode=karaoke");
  const elements = new Map();
  const el = id => {
    if (!elements.has(id)) elements.set(id,{
      value:"",textContent:"",focus(){this.focused = true;},
      showModal(){this.open = true;},close(){this.open = false; this.onclose();}
    });
    return elements.get(id);
  };
  let selection = {song,part:"guitar",title:"Track",position:"1:07",line:1,atMs};
  const requests = [];
  globalThis.fetch = async (url,options) => {
    requests.push({url,data:JSON.parse(options.body)});
    return Response.json({ok:requests.length !== 1});
  };
  bindInbox(el,()=>selection);
  el("memo").value = "private";
  el("propose").onclick();
  assert.equal(el("english").focused,true);
  el("english").value = "Test";
  el("propose").onclick();
  selection = {...selection,song:"sister",title:"Next"};
  assert.equal(requests.length,0);
  const task = el("send").onclick();
  assert.ok(el("send").disabled);
  await Promise.all([task,el("send").onclick()]);
  assert.equal(requests.length,1);
  assert.match(el("receipt").textContent,/確認できません/);
  await el("send").onclick();
  assert.equal(requests.length,2);
  assert.deepEqual(requests[0],requests[1]);
  assert.equal(requests[0].url,api);
  assert.deepEqual(requests[0].data,{...lyric,id:requests[0].data.id});
  assert.ok(el("send").disabled);
  el("close").onclick();
  el("retake").onclick();
  await el("send").onclick();
  assert.equal(requests.at(-1).data.place,"曲全体");
  el("close").onclick();
  el("retake").onclick();
  assert.ok(el("send").disabled);
  el("position").onclick();
  assert.equal(el("send").disabled,false);
  el("note").value = "QA";
  el("note").oninput();
  await el("send").onclick();
  assert.deepEqual(requests.at(-1).data,{kind:"retake",part:"guitar",song:"sister",
    place:"1:07",note:"QA",id:requests.at(-1).data.id});
} finally {
  globalThis.fetch = original;
  delete globalThis.location;
}
console.log("ARCB inbox OK: two payloads, 261 cue times, private notes excluded, SQLite isolation, retry and limits");
