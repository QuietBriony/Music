import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';

process.chdir(fileURLToPath(new URL('../', import.meta.url)));

let clock=0,nodes=[],timers=new Map(),serial=0,allocations=0;
class Param{
  constructor(value=0){this.value=value;this.events=[];}
  cancelScheduledValues(t){this.events=this.events.filter(e=>e[0]<t);}
  setValueAtTime(v,t){assert.ok(Number.isFinite(v)&&t>=clock);this.events.push([t,v]);}
  linearRampToValueAtTime(v,t){this.setValueAtTime(v,t);}
}
class Node{
  constructor(){for(const p of ['gain','frequency','Q','delayTime','pan','playbackRate'])this[p]=new Param();this.links=[];nodes.push(this);}
  connect(to){this.links.push(to);return to;}
  disconnect(to){this.links=to?this.links.filter(n=>n!==to):[];}
  start(at,offset){this.started={at,offset};assert.ok(at>=clock);}
  stop(at){this.stopped=at;}
}
const context={sampleRate:48000,get currentTime(){return clock;},state:'running',createGain:()=>new Node(),createBiquadFilter:()=>new Node(),createStereoPanner:()=>new Node(),createConvolver(){const n=new Node(),sr=this.sampleRate;let buffer=null;Object.defineProperty(n,'buffer',{get:()=>buffer,set:b=>{if(b!==null)assert.equal(b.sampleRate,sr,'Convolver IR must use its context rate');buffer=b;}});return n;},createWaveShaper:()=>new Node(),createDelay:max=>{assert.ok(max<=1.2);return new Node();},createBufferSource:()=>new Node(),createBuffer:(channels,length,sampleRate)=>{allocations++;const data=Array.from({length:channels},()=>new Float32Array(length));return{length,sampleRate,numberOfChannels:channels,duration:length/sampleRate,getChannelData:i=>data[i]};}};
const sb={console,Float32Array,setTimeout:fn=>{timers.set(++serial,fn);return serial;},clearTimeout:id=>timers.delete(id)};vm.createContext(sb);
for(const f of ['audio/dub-arrangement.js','audio/dub-mix.js','audio/stem-live-mix.js'])vm.runInContext(readFileSync(f,'utf8'),sb);
const dub=sb.RecordedDubMix,arr=sb.RecordedDubArrangement,opts={bpm:117.45,duration:239.491,rate:1,offset:0,at:0};
const plan=dub.plan(opts.bpm,opts.duration),form=arr.build(opts.bpm,opts.duration),value=dub.valueAt;
const pickup=arr.plan(opts.bpm,opts.duration,true);
assert.equal(value(pickup.vocals.dry,193),.56);assert.equal(value(plan.vocals.dry,193),.12);
assert.equal(value(pickup.vocals.send,194.7),.55);assert.equal(value(plan.vocals.send,194.7),0);
for(const t of [0,52,190,196.12,231])for(const param of ['dry','send','wet']){
 assert.ok(Math.abs(value(pickup.vocals[param],t)-value(plan.vocals[param],t))<1e-8);
}
assert.deepEqual(pickup.drums,plan.drums);assert.deepEqual(pickup.bass,plan.bass);
assert.equal(form.scenes.length,9);assert.equal(form.loops.length,2);
for(let t=0;t<opts.duration;t+=.071){
  assert.equal(value(plan.drums.dry,t),1,'The drummer is never stopped by the arrangement');
  assert.equal(value(plan.bass.dry,t),1.08,'Bass body remains under the version');
  assert.equal(value(plan.other.source,t),1);assert.equal(value(plan.vocals.source,t),1);
}
for(const j of form.loops){assert.equal(j.part==='bass'||j.part==='drums',true);assert.equal(j.cycle,8*60/opts.bpm);assert.equal(j.end-j.start,4*j.cycle);assert.equal(value(plan[j.part].source,j.start+.1),0);assert.equal(value(plan[j.part].source,j.end+.01),1);}
assert.ok(value(plan.other.dry,60)<.2&&value(plan.vocals.dry,70)<.2,'Rhythm sections leave musical space');
assert.ok(value(plan.vocals.dry,59.7)>.7,'Selected vocal fragments return over the rhythm');
for(const p of ['vocals','other','drums']){
  assert.ok(plan[p].send.some(x=>x[1]>.5));
  assert.ok(plan[p].feedback.every(x=>x[1]>=0&&x[1]<=.685));
  assert.ok(plan[p].pan.every(x=>Math.abs(x[1])<=.4));
}
for(const c of Object.values(plan))for(const points of Object.values(c))for(let i=1;i<points.length;i++)assert.ok(points[i][0]>points[i-1][0]);
const raw=new Float32Array(8000*240);for(let i=0;i<raw.length;i++)raw[i]=.2*Math.sin(i*.071)+.1*Math.sin(i*.117);
const hash=()=>createHash('sha256').update(new Uint8Array(raw.buffer)).digest('hex'),originalHash=hash();
const buffer={length:raw.length,sampleRate:8000,numberOfChannels:1,duration:240,getChannelData:()=>raw},buffers=Object.fromEntries(['vocals','drums','bass','other'].map(p=>[p,{...buffer}]));
for(const bad of [{bpm:0},{rate:0},{offset:-1},{duration:Infinity},{at:NaN},{rate:2}])assert.throws(()=>dub.validate({...opts,...bad}));
const mix=sb.RecordedStemMix.create(context);assert.equal(nodes.length,24);assert.equal(mix.diagnostics().dub,null);
assert.equal(mix.diagnostics().roomBytes,276480);
const roomNode=nodes.find(n=>n.buffer);const roomBuffer=roomNode.buffer;
mix.setRoomActive(false);assert.equal(mix.diagnostics().roomActive,false);
mix.stopDub();assert.equal(mix.diagnostics().roomActive,false,'A pending stop/reset must not reopen the room');
mix.setRoomActive(true);assert.equal(mix.diagnostics().roomActive,true);
assert.equal(roomNode.buffer,roomBuffer,'Transport changes reuse the finite room buffer');
assert.throws(()=>mix.startDub({...opts,bpm:NaN},buffers));assert.equal(nodes.length,24);
for(const rate of [.5,.8,1,1.2,1.5]){
  clock=2;mix.startDub({...opts,at:clock,offset:118,rate},buffers);const d=mix.diagnostics().dub;
  assert.equal(d.revision,5);assert.equal(d.nodes,36);assert.equal(mix.diagnostics().nodes,44);assert.equal(d.springBytes,422400);assert.equal(d.loops.jobs.length,2);assert.ok(d.loops.bytes<300000);
  assert.equal(d.echoBeats.other,.75);assert.equal(d.echoBeats.vocals,1);assert.equal(d.echoBeats.drums,.75);assert.ok(d.lastEchoSeconds>8/rate);
  for(const j of d.loops.jobs){assert.ok(j.at>=clock&&j.stopAt>j.at);assert.ok(Math.abs(j.stopAt-(clock+(j.end-118)/rate))<1e-8);assert.ok(Math.abs(j.phase-(118-j.start)%j.cycleSeconds)<1e-8);}
  assert.ok(timers.size<=1);
}
for(const shape of nodes.filter(n=>n.curve)){
  const c=shape.curve;for(let i=1;i<c.length;i++)assert.ok((c[i]-c[i-1])*(c.length-1)/2<=1.0001,'Tape differential gain must not exceed unity');
}
for(const n of nodes.filter(n=>n.type==='lowpass'&&n.Q.value===.5))assert.ok(n.frequency.events.every(e=>e[1]>0&&e[1]<=context.sampleRate*.45));
const first=mix.diagnostics().dub.settings;clock=3;mix.setDubMuted('vocals',true);assert.ok(mix.diagnostics().dub.settings.offset>first.offset);
for(const p of ['vocals','bass','drums','other']){mix.setDubMuted(p,true);mix.setDubMuted(p,false);mix.setLevel(p,0);mix.setLevel(p,.8);}
assert.equal(allocations,6,'Two short rhythm copies, room/Dub IRs and two cached one-frame clear buffers');assert.equal(hash(),originalHash);
mix.stopDub();assert.equal(mix.diagnostics().dub,null);for(const fn of [...timers.values()])fn();
assert.ok(Object.values(mix.inputs).every(n=>n.links.length));
// Every future source/filter/dry automation is cancelled on a normal return.
for(const n of nodes.slice(24,44))for(const param of [n.gain,n.frequency])assert.ok(param.events.every(e=>e[0]<=clock+.04));
mix.dispose();assert.equal(nodes.filter(n=>n.links.length).length,0);
assert.equal(roomNode.buffer.length,1,'Dispose replaces the active IR with one silent frame');
assert.equal(roomNode.buffer.getChannelData(0)[0],0);

// Move from a vocal echo into the rhythm loop before the old effect finishes fading.
const transport = sb.RecordedStemMix.create(context);
clock = 10;
transport.startDub({...opts, at: clock, offset: 59.7}, buffers);
clock += 0.7;
assert.ok(value(plan.vocals.wet, 60.4) > 0);
const oldDelays = nodes.filter(node => node.delayTime.events.length && node.links.length);
assert.ok(oldDelays.length > 0);
transport.stopDub();
assert.equal(timers.size, 1, 'Stopping queues the fading effect for cleanup');
const [oldCleanup] = timers.values();

clock += 0.01;
const resumeOffset = 118;
const firstNewNode = nodes.length;
transport.startDub({...opts, at: clock, offset: resumeOffset}, buffers);
assert.ok(oldDelays.every(node => !node.links.length), 'Restart disconnects the previous echoes immediately');
assert.equal(timers.size, 0, 'Restart cancels the pending cleanup');
const newNodes = nodes.slice(firstNewNode);
const newDelays = newNodes.filter(node => node.delayTime.events.length);
const loopSources = newNodes.filter(node => node.started);
const jobs = transport.diagnostics().dub.loops.jobs;
assert.ok(newDelays.length > 0);
assert.equal(loopSources.length, 2);
assert.equal(jobs.length, loopSources.length);
oldCleanup(); // Exercise a callback that was already dequeued when restart cancelled it.
assert.ok(newDelays.every(node => node.links.length), 'Old cleanup preserves the new echo routes');
for (const [index, source] of loopSources.entries()) {
  const job = jobs[index];
  assert.equal(source.started.at, clock);
  assert.ok(source.links.length, 'The resumed rhythm loop remains connected');
  assert.ok(Math.abs(source.started.offset - (resumeOffset - job.start) % job.cycleSeconds) < 1e-8);
}
transport.dispose();
assert.ok(nodes.every(node => !node.links.length));

const live=sb.RecordedStemMix.create(context),target=new Node();let mutedTaps=0;
const untap=live.tap('vocals',target,()=>mutedTaps++);
live.setLevel('vocals',0);assert.equal(mutedTaps,1,'Zero also closes a post-fader live throw');
live.setLevel('vocals',.8);live.setDubMuted('vocals',true);assert.equal(mutedTaps,2);
untap();live.setDubMuted('vocals',false);live.setRoomAmount(.3);live.dispose();assert.equal(mutedTaps,2,'Detached effect is no longer called');
assert.equal(nodes.filter(n=>n.links.length).length,0);
delete context.createStereoPanner;const fallback=sb.RecordedStemMix.create(context);fallback.startDub({...opts,at:clock,offset:118},buffers);assert.equal(fallback.diagnostics().dub.nodes,36);fallback.dispose();assert.equal(nodes.filter(n=>n.links.length).length,0);
const c44={...context,sampleRate:44100},mix44=sb.RecordedStemMix.create(c44);mix44.startDub({...opts,at:clock,offset:118},buffers);assert.equal(mix44.diagnostics().dub.springBytes,388080);mix44.dispose();
let convolvers=0;const failed=sb.RecordedStemMix.create({...context,createConvolver(){if(++convolvers>1)throw Error('Unavailable Dub convolver');return context.createConvolver();}});assert.throws(()=>failed.startDub({...opts,at:clock,offset:118},buffers));failed.dispose();assert.equal(nodes.filter(n=>n.links.length).length,0,'A constructor failure disconnects every partially built echo loop');
assert.throws(()=>arr.validateBuffers({...buffers,bass:null},opts));
const evidence=JSON.parse(readFileSync('docs/human-fly-dub-console-cues-20261024.json','utf8'));
for(const[p,h]of Object.entries(evidence.source_sha256))assert.equal(createHash('sha256').update(readFileSync(`presets/tabasco-stems/human-fly/${p}.mp3`)).digest('hex'),h);
const arrangement=readFileSync('audio/dub-arrangement.js','utf8');for(const[k,n]of [['VOICES','vocal_ends'],['GUITARS','guitar_attacks'],['SNARES','snare_attacks']])assert.deepEqual(JSON.parse(arrangement.match(new RegExp(`const ${k} = (.*);`))[1]),evidence[n]);
const dialogue=JSON.parse(readFileSync('docs/human-fly-dub-dialogue-cues-20261026.json','utf8'));
assert.deepEqual(dialogue.source_sha256,evidence.source_sha256);
for(const[k,n]of [['VOCAL_PHRASES','vocal_phrases'],['GUITAR_THROWS','guitar_throws'],['GUITAR_ANSWERS','guitar_answers']])assert.deepEqual(JSON.parse(arrangement.match(new RegExp(`const ${k} = (.*);`))[1]),dialogue[n]);
for(const[start,end]of dialogue.vocal_phrases)for(let t=start;t<=end;t+=.05)assert.ok(value(plan.vocals.dry,t)>=.7199,'Selected phrases keep their lead-in, not just a last syllable');
const beat=60/opts.bpm;
for(const [part,t]of [['vocals',59.985],['other',62.65]]){
 const a=part==='vocals'?t-.36:t+.012,delay=beat*(part==='vocals'?1:.75);
 const sides=[1,2,3].map(i=>value(plan[part].pan,a+delay*i));
 assert.ok(sides[0]*sides[1]<0&&sides[1]*sides[2]<0,'Echo repeats cross sides');
 assert.ok(value(plan[part].cutoff,t+delay*4)<value(plan[part].cutoff,t+delay),'Later repeats darken');
}
assert.ok(value(plan.vocals.wet,59.7)<value(plan.vocals.wet,60.4),'Return opens after lead phrase');
for(const bpm of [110,117.45,125])for(const duration of [1,6,16,60,118,131,234,239.491,600]){
 const p=arr.plan(bpm,duration);
 for(const curve of Object.values(p))for(const points of Object.values(curve))for(let i=0;i<points.length;i++){
  const[t,v]=points[i];assert.ok(Number.isFinite(t)&&Number.isFinite(v)&&t>=0&&t<=duration);
  if(i)assert.ok(t>points[i-1][0]);
 }
}
for(const f of ['band-room.html','sw.js'])assert.ok(readFileSync(f,'utf8').includes('audio/dub-mix.js?v=8'));
console.log('Human Fly Dub console: continuous rhythm, source-backed phrase response, bounded damped feedback, 2-bar loop phase, ordinary bypass, mute/seek/rate/Stop ownership passed');
