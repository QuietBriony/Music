import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { backing } from "../audio/karaoke.mjs";
import { songs, sheet, excerpt, frame, progress, link, openSelection, notebook, empty, noteText, singingText } from "../audio/karaoke-sheet.mjs";
import { createPlayer } from "../audio/physical-band/session-player.mjs";
import { levels } from "../audio/physical-band/session-mixer.mjs";

const read = f => readFileSync(new URL("../" + f, import.meta.url),"utf8");
const html = read("band-room.html"), sw = read("sw.js");
const source = read("audio/karaoke.mjs"), boot = read("audio/premix-entry.js");
for (const [search, expected] of [
  ["?mode=karaoke","karaoke"],["?mode=karaoke&mix=dub",undefined],["?mode=karaoke&safe",undefined],
  ["?band=hazama&mode=karaoke",undefined],["?mode=remake","ai"],["?mode=ideas","ideas"]
]) {
  const dataset = {};
  runInNewContext(boot,{document:{documentElement:{dataset}},location:{search,hash:""},URLSearchParams});
  assert.equal(dataset.brAlbum,expected);
  if (expected) assert.equal(dataset.brSurface,"original");
}
assert.match(html,/id="album-sing"/);
assert.match(html,/一行ずつ自然な英詞に仕上げて、今の声でリテイク/);
const inbox = read("audio/karaoke-inbox.mjs");
for (const [,id] of (source+inbox).matchAll(/\b(?:el|put|pressed)\("([a-z-]+)"/g)) {
  assert.equal(html.split('id="sing-' + id + '"').length,2,"unique karaoke element " + id);
}
for (const asset of ["audio/karaoke.mjs?v=2", "audio/karaoke-sheet.mjs?v=1", "audio/karaoke-cues.mjs?v=1",
  "audio/karaoke-inbox.mjs?v=1", "audio/karaoke-requests.mjs?v=1",
  "docs/tabasco-lyrics-final.md", "docs/tabasco-lyrics-timed.json"]) assert.ok(sw.includes('"' + asset + '"'), asset);
assert.doesNotMatch(source+inbox,/getUserMedia|MediaRecorder|\.innerHTML|sendBeacon/);
assert.doesNotMatch(inbox,/localStorage|el\("(memo|mark|draft|take)"\)/);
assert.deepEqual([...html.matchAll(/data-sing-part="([^"]+)"/g)].map(m=>m[1]),["voice","guitar","bass","drums"]);
const text = read("docs/tabasco-lyrics-final.md");
const raw = JSON.parse(read("docs/tabasco-lyrics-timed.json")).songs;
assert.deepEqual(songs.map(s => s.id),["under-the-moon","human-fly","sister","hey","i-got-a-feeling"]);
const expected = [52,41,53,57,58], total = songs.reduce((a,s) => a+s.seconds,0);
assert(Math.abs(total - 1507.736) < 0.0001);
const space = new Map();
const storage = () => ({getItem:k=>space.get(k) ?? null, setItem:(k,v)=>space.set(k,v), removeItem:k=>space.delete(k)});
let rows = 0, sources = 0, unmatched = 0;
for (const [i,song] of songs.entries()) {
  const withVoice = levels(song,backing(song,true,0.7));
  const band = levels(song,backing(song,false,0.7));
  assert.ok(withVoice["take-voice"] > 0);
  assert.equal(band["take-voice"],0);
  assert.deepEqual(Object.keys(band).filter(k => band[k] > 0),["take-drums","take-bass","take-guitar"]);
  for (const k of Object.keys(band)) if (k !== "take-voice") assert.equal(withVoice[k],band[k]);
  for (const part of song.parts) {
    const minus = levels(song,backing(song,false,0.7,part));
    assert.deepEqual(minus,{...withVoice,["take-"+part]:0});
    assert.deepEqual(levels(song,backing(song,true,0.7,part)),withVoice);
  }
  const {lines, other} = sheet(song,text,raw[song.id]);
  assert.deepEqual(sheet(song,text.replace(/\r?\n/g,"\r\n"),raw[song.id]).lines,lines);
  assert.equal(lines.length,expected[i]);
  const captions = lines.flatMap(l => l.takes).concat(other).sort((a,b)=>a.t-b.t);
  assert.deepEqual(captions,raw[song.id]);
  sources += captions.length;
  unmatched += other.length;
  assert.equal(frame(lines,0).index,0);
  assert.equal(frame(lines,song.seconds).index,-1);
  assert.equal(sheet(song,text).lines.length,expected[i]);
  for (const [j,line] of lines.entries()) {
    rows++;
    const range = excerpt(song,line);
    assert.ok(line.draft && text.toLowerCase().includes(line.draft.toLowerCase()));
    assert.ok(line.start >= (lines[j-1]?.end ?? 0) && line.end > line.start);
    assert.ok(range.start >= 0 && range.start < line.start && range.end >= line.end && range.end <= song.seconds);
    assert.equal(frame(lines,line.start).index,j);
    assert.equal(progress(line,line.start),0);
    assert.equal(progress(line,line.end),1);
    assert.ok(line.curve.every((p,k) => Number.isFinite(p) && (!k || p >= line.curve[k-1])));
    const url = new URL(link("https://example.org/Music/band-room.html?private=secret#old",song,j));
    assert.equal(url.pathname,"/Music/band-room.html");
    assert.equal(url.hash,"");
    assert.deepEqual([...url.searchParams.keys()],["mode","song","line"]);
    assert.deepEqual(openSelection(url.searchParams),{index:i,line:j});
    const entry = {...empty(), english:"revision " + j, memo:song.id + ":" + j};
    const book = notebook(storage);
    assert.deepEqual(book.get(song,line),empty());
    assert.ok(book.put(song,line,entry));
    assert.deepEqual(notebook(storage).get(song,line),entry);
    assert.equal(singingText(line,entry,false),line.draft);
    assert.equal(singingText(line,entry,true),entry.english);
    assert.equal(singingText(line,empty(),true),line.draft);
    const note = noteText(url.href,song,line,j,entry);
    assert.ok(note.includes(entry.english) && note.includes(entry.memo) && note.endsWith(url.href));
  }
}
assert.equal(rows,261);
assert.equal(space.size,261);
assert.equal(sources,160);
assert.equal(unmatched,5);
assert.deepEqual(openSelection(new URLSearchParams("song=bogus&line=-1")),{index:0,line:0});
const song = songs[0], first = sheet(song,text).lines[0];
assert.ok(notebook(storage).put(song,first,empty()));
assert.equal(space.size,260);
const temporary = notebook(() => { throw Error("unavailable"); });
assert.equal(temporary.put(song,first,{...empty(),memo:"test"}),false);
assert.equal(temporary.get(song,first).memo,"test");

// Advance only the test audio clock. There is no connection to an output device.
const param = () => ({ value:0, setValueAtTime(){}, linearRampToValueAtTime(){}, setTargetAtTime(){} });
const starts = [];
const node = () => ({connect(){},disconnect(){},gain:param(),frequency:param(),Q:param(),delayTime:param(),
  threshold:param(),ratio:param(),knee:param(),attack:param(),release:param(),
  start(at,offset,duration){ starts.push({at,offset,duration}); },stop(){}});
const context = {
  destination:node(),currentTime:0,async resume(){},createGain:node,createDelay:node,
  createBiquadFilter:node,createDynamicsCompressor:node,createBufferSource:node,
  createBuffer:() => ({ duration:8, copyToChannel(){} })
};
const intervals = [];
const player = createPlayer({ song,context,mix:backing(song,false,0.7),notify:()=>{},
  reader:async () => async (from,end) => {
    intervals.push([from,end]);
    return {rate:44100,channels:{"take-drums":[new Float32Array(1)]}};
  }
});
const clip = excerpt(song,first);
assert.equal(player.cueExcerpt({start:1,end:Infinity}),false);
assert.equal(player.cueExcerpt({start:1,end:0.5}),false);
assert.equal(player.cueExcerpt(clip),true);
assert.equal(starts.length,0);
await player.toggle();
assert.equal(player.state,"playing");
assert.deepEqual(intervals,[[clip.start,clip.end]]);
assert.ok(Math.abs(starts[0].duration-(clip.end-clip.start)) < 1e-7);
context.currentTime = 20;
await new Promise(resolve => setTimeout(resolve,140));
assert.equal(player.state,"ended");
assert.equal(player.now(),clip.end);
assert.ok(player.cueExcerpt(clip,true));
await player.toggle();
context.currentTime = 20.082 + 2*(clip.end-clip.start)+0.1;
assert.ok(Math.abs(player.now()-clip.start-0.1) < 1e-6);
player.pause();
player.seek(35);
await player.toggle();
assert.deepEqual(intervals.at(-1),[35,41.12]);
player.close();
assert.equal(player.cueExcerpt(clip),false);
console.log("Karaoke OK: 5 songs, 261 positions, 160 captions, local edits, links, backing, one-shot, repeat and full seek");
