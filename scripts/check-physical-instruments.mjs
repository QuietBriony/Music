import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createStage, preparePerformance, prepareSinger} from '../audio/physical-band/live-stage.mjs';
import {createVoiceModel, BLOCK, OVERLAP, VOICE_RATE} from '../audio/physical-band/voice-model.mjs';
import {pickStrum, renderPocketSnare, renderTinePiano} from '../audio/physical-band/stage-sound.mjs';
import { renderInstrumentBank, nearestKey, GUITAR_KEYS, BASS_KEYS, MAX_BANK_BYTES } from '../audio/physical-band/bank.mjs';
import { midiFrequency } from '../audio/physical-band/dsp.mjs';
import { createPhysicalBand, prepareInstrumentBank } from '../audio/physical-band/instruments.mjs';
const bank=renderInstrumentBank();
assert.ok(bank.bytes<MAX_BANK_BYTES); assert.equal(Object.keys(bank.samples).length,59);
function pitch(data,note,rate=32000){
 const period=rate/midiFrequency(note), from=Math.round(rate*.06), to=Math.min(data.length-Math.ceil(period*1.2),Math.round(rate*.24)), s=new Map();
 for(let lag=Math.floor(period*.9);lag<=Math.ceil(period*1.1);lag++){let dot=0,a=0,b=0;for(let i=from;i<to;i++){dot+=data[i]*data[i+lag];a+=data[i]**2;b+=data[i+lag]**2;}s.set(lag,dot/Math.sqrt(a*b));}
 const [lag,c]=[...s].sort((a,b)=>b[1]-a[1])[0], l=s.get(lag-1),r=s.get(lag+1);
 return rate/(lag+.5*(l-r)/(l-2*c+r));
}
for(const [key,data] of Object.entries(bank.samples)){
 assert.ok(data.every(Number.isFinite),key);assert.ok(data.at(-1)===0);assert.ok(data.some(x=>Math.abs(x)>.02));
 const mean=data.reduce((sum,x)=>sum+x,0)/data.length;assert.ok(Math.abs(mean)<.0001,`${key} DC ${mean}`);
 assert.equal(bank.sampleRates[key],/^(bass|tine):/.test(key)?16000:32000);
 if(!key.startsWith('drums')&&!key.startsWith('palm')){const n=+key.split(':')[1],cents=1200*Math.log2(pitch(data,n,bank.sampleRates[key])/midiFrequency(n));assert.ok(Math.abs(cents)<20,`${key}: ${cents}`);}
}
for(let n=24;n<=84;n++){const keys=n<40?BASS_KEYS:GUITAR_KEYS; assert.ok(Math.abs(nearestKey(n,keys)-n)<=1);}
const rms=(data,from,to,rate=32000)=>Math.sqrt(data.slice(Math.round(from*rate),Math.round(to*rate)).reduce((sum,x)=>sum+x*x,0)/Math.round((to-from)*rate));
assert.ok(rms(bank.samples['guitar:49'],.4,.65)>.001,'Open string retains an audible body after a short score gate');
assert.ok(rms(bank.samples['bass:36'],.4,.65,16000)>.003,'Bass body survives a short score gate');
assert.ok(rms(bank.samples['guitar:40'],1.6,1.9)/rms(bank.samples['guitar:40'],.08,.38)>.18,'Promoted electric guitar retains its low-string ring');
assert.ok(rms(bank.samples['bass:27'],1.6,1.9,16000)/rms(bank.samples['bass:27'],.08,.38,16000)>.22,'Promoted electric bass retains its low-note body');
assert.ok(rms(bank.samples['bass:30'],3.2,3.6,16000)>.003,'A scored long hold must not end at the old three-second buffer limit');
assert.ok(rms(bank.samples['bass:30'],6,6.5,16000)>.0001,'The final Sister bass note retains its decaying fundamental');
assert.ok(rms(bank.samples['palm:49'],.3,.5)<rms(bank.samples['guitar:49'],.3,.5)*.1,'Explicit palm articulation remains short');
assert.ok(rms(bank.samples['drums:snare'],.2,.35)>.003,'Snare has a decaying body after its attack');
assert.ok(bank.samples['drums:crash'].length===96000 && rms(bank.samples['drums:crash'],.8,1.1)>.006,'Promoted cymbal keeps a natural finite tail');
assert.notDeepEqual(bank.samples['drums:snare'],bank.samples['drums:snare-soft'],'Quiet snare has its own wire/body balance');
// Exercise the actual adapter: fractional pitches, scheduling, hard STOP of
// future notes, capacity bound, and disconnect of every source and amp node.
const made=[];const param=()=>({value:0,events:[],setValueAtTime(value,time){this.events.push([value,time]);},linearRampToValueAtTime(v,t){this.ramp=[v,t];},
 setTargetAtTime(v,t,tau){this.target=[v,t,tau];(this.targets??=[]).push(this.target);},setValueCurveAtTime(a,t,d){this.curve=[a[0],a.length,t,d];},
 cancelScheduledValues(){}});
function node(){const n={gain:param(),frequency:param(),Q:param(),pan:param(),delayTime:param(),playbackRate:param(),connect(target){this.target=target;},disconnect(){this.disconnected=true;},start(t,offset){this.startAt=t;this.offset=offset;},stop(t){this.stopped=true;this.stopAt=t;}};made.push(n);return n;}
function createBuffer(channels,length,sampleRate) {
  const pcm=Array.from({length:channels},()=>new Float32Array(length));
  return {length,sampleRate,duration:length/sampleRate,getChannelData:i=>pcm[i],
    copyToChannel(arr,i,at=0){pcm[i].set(arr,at);},
    copyFromChannel(arr,i,at=0){arr.set(pcm[i].subarray(at,at+arr.length));}};
}
const context={currentTime:2,createBuffer,createGain:node,createBiquadFilter:node,createWaveShaper:node,createBufferSource:node,createDelay:node,createStereoPanner:node};
const buffers=new Map(Object.entries(bank.samples).map(([k,s])=>[k,{duration:s.length/bank.sampleRates[k],getChannelData:()=>s}]));
const band=createPhysicalBand(context,{buffers,bytes:bank.bytes},{},{connect:(s,t)=>s.connect(t),seconds:Number,midi:Number});
band.bass.triggerAttackRelease(36,.2,1,.8);band.drums.snare.triggerAttackRelease('16n',1,.7);
assert.equal(band.snapshot().pending,0,'Elapsed attacks on a mid-bar seek must not burst together at the current time');
band.bass.triggerAttackRelease(26.5,.4,3,.8);band.guitar.triggerAttackRelease([48,55,60],.2,3,.8);band.drums.kick.triggerAttackRelease('C1','16n',3,.6);
let snap=band.snapshot();assert.equal(snap.pending,5);assert.equal(snap.last.bass.rate,2**(-.5/12));
const firstBass=made.find(n=>n.startAt===3);
assert.ok(Math.abs(firstBass.target.gain.events[0][0]-.8*10**(-3/20))<1e-12,'Native bass trim happens in its existing note gain, before the shared room and master');
assert.ok(firstBass.stopAt>4,'Short bass score gate does not chop the body');
assert.ok(made.filter(n=>n.startAt>=3&&n.startAt<3.02).every(n=>n.stopAt>3.45),'Strings in one stroke do not choke each other');
band.bass.triggerAttackRelease(36,.12,3.6,.8);
assert.ok(firstBass.stopAt<=3.661,'The next bass note damps the old pitch');
band.bass.releaseAll();assert.equal(band.snapshot().pending,4);
band.guitar.releaseAll();band.drums.dispose();assert.equal(band.snapshot().pending,0);
band.drums.snare.triggerAttackRelease('16n',3.8,.3);
assert.equal(band.snapshot().last.drums.key,'drums:snare-soft');
band.drums.snare.triggerAttackRelease('16n',3.9,.8);
assert.equal(band.snapshot().last.drums.key,'drums:snare');
band.drums.dispose();
let longStart=made.length;
band.bass.triggerAttackRelease(31,6.63,3,.8);
const longBass=made.slice(longStart).find(n=>Number.isFinite(n.startAt));
assert.ok(longBass.stopAt>9.63,'Pitch-shifted bank sustains the complete scored hold, not just the first three seconds');
band.bass.triggerAttackRelease(36,.12,4.2,.8);
assert.ok(longBass.stopAt<=4.261,'A longer buffer must still damp promptly on the next bass note');
band.bass.releaseAll();
longStart=made.length;
band.bass.triggerAttackRelease(31,6.63,3,.8,{maxDuration:1.2});
const boundedBass=made.slice(longStart).find(n=>Number.isFinite(n.startAt));
assert.ok(Math.abs(boundedBass.stopAt-4.2)<1e-8,'Recording end bounds the complete release, including a long buffer');
band.bass.releaseAll();longStart=made.length;
for(const maxDuration of [0,-1,NaN,.01])band.bass.triggerAttackRelease(31,6.63,3,.8,{maxDuration});
assert.equal(made.length,longStart,'Out-of-recording notes allocate no audio nodes');
let start=made.length;
band.guitar.triggerAttackRelease([48,55,60],.12,4,.8,{technique:'cut',upstroke:true,sweep:.003});
const cut=made.slice(start).filter(n=>Number.isFinite(n.startAt));
assert.equal(cut.length,3);assert.ok(cut[0].buffer===buffers.get('guitar:61')&&cut[2].buffer===buffers.get('guitar:49'),'An upstroke crosses high to low strings');
assert.ok(cut.every(n=>n.stopAt>4.12&&n.stopAt<4.15),'One cut mutes the entire chord together, after its playable gate');
assert.ok(Math.max(...cut.map(n=>n.stopAt))-Math.min(...cut.map(n=>n.stopAt))<1e-8,'Fretting release is common to every string');
band.guitar.releaseAll();start=made.length;
band.guitar.triggerAttackRelease([48,55,60],.12,4,.8,{technique:'palm',sweep:.003});
const muted=made.slice(start).filter(n=>Number.isFinite(n.startAt));
assert.ok(muted[0].buffer===buffers.get('palm:49')&&muted[2].buffer===buffers.get('palm:61'),'Palm technique really uses loss-model buffers, rather than just turning down open strings');
assert.ok(muted.every(n=>n.stopAt<4.2));
assert.deepEqual(band.snapshot().guitarStrokes,{open:1,palm:1,cut:1,up:1,down:2});
band.guitar.releaseAll();
for(let i=0;i<150;i++)band.guitar.triggerAttackRelease(48,.2,3,.8);
assert.equal(band.snapshot().pending,128);assert.ok(band.snapshot().dropped>0);
band.dispose();band.dispose();assert.equal(band.snapshot().pending,0);assert.ok(made.every(n=>n.disconnected));
const sendsRemoved=[];
const withRoom=createPhysicalBand(context,{buffers,bytes:bank.bytes},{guitar:{},bass:{},drums:{},voice:{},room:{}},{connect:(s,t)=>s.connect?.(t),disconnect:(bus,send)=>sendsRemoved.push([bus,send]),seconds:Number,midi:Number});
assert.equal(withRoom.snapshot().roomNodes,26);withRoom.setRoom(0);assert.equal(withRoom.snapshot().roomWet,0);
withRoom.releaseAll();assert.equal(sendsRemoved.length,4);assert.equal(withRoom.snapshot().pending,0);
withRoom.dispose();assert.equal(sendsRemoved.length,8);assert.ok(made.every(n=>n.disconnected),'STOP disconnects every owned room node and send');
console.log(`Physical instruments PASS: 59 finite/DC-free buffers, measured tuning, fractional playback rates, ${bank.bytes} bytes, natural sustain, chord grouping, bass damping, future-note cancellation and owned-room disposal`);


let workers=0, terminated=0;
globalThis.Worker=class {
 constructor(){workers++;} postMessage(){} terminate(){terminated++;}
};
const abort=new AbortController(), preparing=prepareInstrumentBank({}, {signal:abort.signal});
abort.abort();await assert.rejects(preparing,/cancelled/);assert.equal(workers,1);assert.equal(terminated,1);
await assert.rejects(prepareInstrumentBank({}, {signal:abort.signal}),/cancelled/);assert.equal(workers,1);
delete globalThis.Worker;
console.log('Physical bank cancellation PASS: terminate in-flight Worker and reject pre-aborted preparation without allocation');

// The hand, bell and drum are deterministic across seeks.
const ups = pickStrum([41,48,53], .8, 3), downs = pickStrum([41,48,53], .8, 4);
assert.deepEqual(ups.map(n=>n.note),[53,48,41]);
assert.deepEqual(downs.map(n=>n.note),[41,48,53]);
for (const notes of [ups,downs]) {
  assert.equal(notes[0].offsetMs,0);
  assert.ok(notes[2].offsetMs > notes[1].offsetMs && notes[2].offsetMs < 8);
  assert.ok(notes[1].velocity < notes[0].velocity);
}
assert.throws(()=>pickStrum([47,47],.8,1));
assert.throws(()=>pickStrum([45],.9,-1));
assert.throws(()=>renderPocketSnare({note:47,velocity:.8}));
assert.ok(renderTinePiano({note:61,duration:.18,velocity:0},16000).every(v=>v===0));

const graph = {guitar:{},voice:{},bass:{},drums:{}};
const take = {duration:200,length:200*22050};
const series = new Float32Array(10000).fill(.78);
const performance = {
  song:"under-the-moon", tracks:{other:{...take},vocals:{...take}}, contacts:new Map(),
  feel:{beats:797, trims:{other:0,vocals:0},pickup:{breakAt:172,from:174.071,down:174.887}},
  data:{drum_line:{bpm_fit:161.5}}, breakCurve:series,
  balance:{gain:series,space:series,depth:series.map(x=>1-x),tail:series}
};
const route = (a,b)=>a.connect(b);
const stage = createStage(context,graph,route,performance);
const options = {live:true,guitar:true,voice:true,originalGuitar:true};
let first = made.length;
stage.start(3,172,options);
let pair = made.slice(first).filter(n=>n.buffer);
assert.equal(pair.length,2);
for (const src of pair) {
  assert.equal(src.startAt,3);
  assert.equal(src.offset,172);
  assert.equal(src.stopped,undefined);
}
assert.ok(stage.expression(3.5,"bass")<.25 && stage.expression(5.1,"drums")<.2);
assert.equal(stage.expression(5.89,"drums"),1);
stage.setPart("voice",false);
assert.ok(stage.expression(5.1,"drums")<.2 && stage.expression(3.5,"bass")<.25,
  "Backing-only comparison keeps the same break as the sung version");
assert.ok(pair.every(n=>!n.stopped),"Muting the lead must preserve both playheads");
stage.setPart("guitar",false);
stage.setWet(.82);
const channelNodes=made.slice(first);
assert.equal(channelNodes.filter(n=>n.gain.target?.[2]===.022).length,5);
stage.setWet(0);
assert.ok(channelNodes.filter(n=>n.gain.target?.[2]===.022).every(n=>n.gain.target[0]===0));
assert.equal(channelNodes.filter(n=>n.gain.target?.[0]===0 && n.gain.target[2]===.004).length,2);
assert.equal(channelNodes.filter(n=>n.gain.curve?.[1]===1400).length,5);
performance.singer={...take};
stage.setPart("voice",true);
context.currentTime=4;
stage.selectSinger(true);
const replacement=made.findLast(n=>n.buffer===performance.singer);
assert.ok(stage.status().resynth);
assert.equal(replacement.startAt,4.012);
assert.ok(Math.abs(replacement.offset-173.012)<1e-9);
assert.ok(Math.abs(pair[1].stopAt-replacement.startAt-.025)<1e-8 && !pair[0].stopped);
stage.selectSinger(false);
assert.ok(replacement.stopped && !stage.status().resynth);
assert.equal(made.findLast(n=>n.buffer).buffer,performance.tracks.vocals);
context.currentTime=2;
stage.start(4,19,{...options,originalGuitar:false});
assert.ok(pair.every(n=>n.stopped)&&channelNodes.every(n=>n.disconnected));
assert.ok(stage.voice && !stage.guitar);
stage.start(5,0,{...options,live:false});
assert.ok(!stage.voice&&!stage.guitar);
assert.equal(stage.expression(5.1,"drums"),1);
for (const song of ["tabasco","electric-sheep"]) {
  const instrumental = createStage(context,graph,route,{...performance,song});
  instrumental.start(3,0,{...options,resynth:true});
  assert.equal(await prepareSinger({...performance,song},new AbortController().signal),false);
  assert.ok(!instrumental.voice && instrumental.guitar,"A stray stem cannot enable an instrumental singer");
  instrumental.stop();
}
const part = createPhysicalBand(context,{buffers,bytes:bank.bytes},graph,{connect:route,seconds:Number,midi:Number,performance});
first = made.length;
part.guitar.triggerAttackRelease(61,.5,3,.8,{sixteenth:4,bend:[2,-12,30],scale:2,maxDuration:.16,tine:true});
const pick = made.slice(first).find(n=>n.buffer===buffers.get("guitar:61"));
assert.ok(Math.abs(pick.playbackRate.ramp[0] - 2**(30/1200))<1e-7);
assert.equal(pick.stopAt,3.16);
assert.ok(part.snapshot().last.tine);
part.guitar.releaseAll();
assert.equal(part.snapshot().pending,0);
part.drums.hat.triggerAttackRelease("16n",4,.8,3);
const hat=made.findLast(n=>n.buffer===buffers.get("drums:ride"));
part.drums.hat.triggerAttackRelease("16n",4.15,.58,0);
assert.ok(hat.stopAt<4.19,"Closing the hat damps the open plates");
part.drums.snare.triggerAttackRelease("16n",4.3,.9,2);
assert.equal(part.snapshot().last.drums.key,"drums:tom");
part.dispose();
assert.ok(made.every(n=>n.disconnected));

const previousFetch = globalThis.fetch, urls = [];
try {
  globalThis.fetch = async url=>{
    urls.push(url.pathname);
    if(url.pathname.endsWith(".json")) return {ok:true,json:async()=>JSON.parse(readFileSync(url,"utf8"))};
    return {ok:false,status:404};
  };
  for(const song of ["electric-sheep","tabasco","under-the-moon"]) {
    const data=JSON.parse(readFileSync(new URL("../presets/drum-frames-tabasco-"+song+".json",import.meta.url),"utf8"));
    const controller=new AbortController(), signal=controller.signal;
    urls.length=0;
    await preparePerformance(context,{buffers},{song,data,live:false,signal});
    assert.equal(urls.length,1);assert.ok(urls[0].endsWith(".json"));
    const fallback = await preparePerformance(context,{buffers},{song,data,live:true,withGuitar:song==="under-the-moon",signal});
    assert.ok(fallback.live && fallback.air && !fallback.tracks.other);
    if (song!=="under-the-moon") assert.equal(urls.filter(url=>url.endsWith(".mp3")).length,0);
    assert.ok(fallback.feel && !fallback.tracks.other && !fallback.tracks.vocals);
    assert.equal(urls.filter(url=>url.endsWith("vocals.mp3")).length,song==="under-the-moon"?1:0);
    const phrases=fallback.feel.phrases;
    assert.ok(phrases.drums.size && fallback.air.has("drums:brush"));
    assert.equal(fallback.air.has("drums:lift"),song==="under-the-moon");
    assert.equal(phrases.guitar.size>0,song==="under-the-moon");
    for(const [,buf] of fallback.air)assert.ok(buf.getChannelData(0).every(x=>Number.isFinite(x)&&Math.abs(x)<1));
    if (song==="under-the-moon") {
      const sec=15/data.drum_line.bpm_fit;
      const chord=[...phrases.guitar.entries()][0];
      const barAt=3+chord[0]*16*sec-172,barIndex=chord[0];
      const initial=made.length;
      const live=createPhysicalBand(context,{buffers,bytes:bank.bytes},graph,
        {connect:route,seconds:Number,midi:Number,performance:fallback});
      live.startTake(3,172,options);
      live.accompany("guitar",barIndex,barAt,sec,16);
      assert.equal(live.snapshot().pending,0,"Do not replay earlier answers after a seek");
      live.accompany("guitar",barIndex,barAt,sec,0);
      assert.ok(live.snapshot().pending>=3 && live.snapshot().last.keys);
      live.guitar.releaseAll();
      assert.equal(live.snapshot().pending,0,"The keys and the picked answer belong to the guitar switch");
      live.drums.kick.triggerAttackRelease("C1","16n",5.887,.97);
      live.drums.kick.triggerAttackRelease("C1","16n",6.067,.98);
      const bassGate=made.slice(initial).find(n=>n.gain.targets?.some(([,,tau])=>tau===.003));
      const dips=bassGate.gain.targets;
      assert.ok(dips[0][0]<.6 && dips[2][0]>dips[0][0] && dips[2][0]<1);
      assert.ok(dips[1][0]===1 && dips[1][1]>5.887 && dips[3][0]===1);
      live.drums.dispose();
      assert.equal(dips.at(-1)[0],1);
      live.startTake(3,172,{...options,live:false});
      live.accompany("guitar",barIndex,barAt,sec,0);
      assert.equal(live.snapshot().pending,0,"No backing touches in the bare score");
      live.dispose();
    }
    assert.ok(urls.every(url=>!/(?:bass|drums)\.mp3$|\.m4a$/.test(url)));
    const count=urls.length;
    controller.abort();
    await assert.rejects(preparePerformance(context,{buffers},{song,data,live:true,signal}),/cancel/i);
    assert.equal(urls.length,count);
  }
} finally { globalThis.fetch=previousFetch; }
console.log("Live arrangement PASS: common clock, lead space and mute, beat accents, pitch, damping, seek, score fallback, instrumental and abort.");


// Resynthesis uses measured frequency changes but independently generated
// phases. Reversing polarity must not pass an inverted dry take through.
{
  const length = BLOCK*2+1739;
  const hz = 223.61;
  const sine = Float32Array.from({length}, (_,i)=>.24*Math.sin(2*Math.PI*i*hz/VOICE_RATE));
  function render(input) {
    const model = createVoiceModel(input.length);
    const result = new Float32Array(input.length);
    for(let i=0;i<input.length;i+=BLOCK) {
      const block = model.next(input.subarray(i, i+BLOCK+OVERLAP));
      assert.equal(block.offset, i);
      assert.equal(block.done, i+BLOCK>=input.length);
      result.set(block.samples, i);
      if (block.done && input===sine) {
        assert.ok(block.peaks>900 && block.continuations>900);
        assert.equal(block.frames, 3+Math.ceil(length/256));
      }
    }
    assert.throws(()=>model.next(new Float32Array(1)), /block/);
    return result;
  }
  const wave = render(sine), inverse = render(sine.map(x=>-x));
  assert.ok(wave.every((v,i)=>Number.isFinite(v)&&Math.abs(v)<1&&Math.abs(v-inverse[i])<1e-5));
  assert.ok(render(new Float32Array(730)).every(x=>x===0));
  const mid = wave.subarray(2048,-2048);
  const energy = x=>Math.sqrt(x.reduce((a,v)=>a+v*v,0)/x.length);
  assert.ok(Math.abs(energy(mid)/energy(sine)-1)<.075);
  const ticks=[];
  for(let i=1;i<mid.length;i++) if(mid[i-1]<=0 && mid[i]>0) ticks.push(i);
  const measured=(ticks.length-1)*VOICE_RATE/(ticks.at(-1)-ticks[0]);
  assert.ok(Math.abs(measured-hz)<.08);
  for(const seam of [BLOCK,2*BLOCK]) {
    assert.ok(Math.abs(wave[seam]-wave[seam-1])<.023);
    assert.ok(Math.abs(energy(wave.subarray(seam-300,seam+300))/energy(mid)-1)<.025);
  }
  assert.throws(()=>createVoiceModel(373*VOICE_RATE),/length/);
  assert.throws(()=>createVoiceModel(100).next(new Float32Array(99)),/block/);
  assert.throws(()=>createVoiceModel(20).next(new Float32Array(20).fill(NaN)),/samples/);
  console.log("Lead resynthesis PASS: pitch", measured.toFixed(3),"Hz, polarity, silence, two block boundaries and malformed input");
}

// The worker is optional. Discard aborted blocks and malformed responses
// before the rebuilt source can become selectable or share a cache entry.
{
  const track=createBuffer(1,2000,VOICE_RATE);
  let closed=0;
  const song={song:"hey",tracks:{vocals:track},context};
  globalThis.Worker=class {
    postMessage(){}
    terminate(){closed++;}
  };
  const job=new AbortController();
  const pending=prepareSinger(song,job.signal);
  job.abort();
  await assert.rejects(pending,/cancel/i);
  assert.equal(closed,1);
  assert.equal(song.singer,undefined);
  globalThis.Worker=class {
    postMessage(){queueMicrotask(()=>this.onmessage({data:{offset:1,samples:new Float32Array(11),done:true}}));}
    terminate(){closed++;}
  };
  await assert.rejects(prepareSinger(song,new AbortController().signal),/unavailable/);
  assert.equal(closed,2);
  assert.equal(song.singer,undefined);
  delete globalThis.Worker;
}
