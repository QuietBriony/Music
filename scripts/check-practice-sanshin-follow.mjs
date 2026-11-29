import assert from 'node:assert/strict';
import { SanshinFollower,detectSanshinPitch,sanshinAttack } from '../practice/sanshin-follow.mjs';
import { frequencyFor,centsFrom,detectPitch } from '../practice/music.mjs';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { asatoyaMidi,asatoyaNotes,ASATOYA_PARTS } from './build-practice-asatoya.mjs';
import {tsukinuMidi} from './build-practice-tsukinu.mjs';
import { parseMidi } from '../practice/midi.mjs';
import { scoreNotes } from '../practice/scores.mjs';
import { sheetEntries } from '../practice/full-score.mjs';
import { renderPluck } from '../practice/instrument-voice.mjs';
import {retainSanshinCapture,ListeningDisplay} from '../practice/full-score-support.mjs';
const data=readFileSync('practice/songs/asatoya.mid'),meta=JSON.parse(readFileSync('practice/songs/asatoya-provenance.json','utf8'));
assert.deepEqual(data,asatoyaMidi(),'Native Asatoya is reproducible from the elementary score');assert.equal(createHash('sha256').update(data).digest('hex'),meta.sha256);
const parsed=parseMidi(data),notes=scoreNotes(parsed,parsed.groups[0].id,'sanshin').notes;
assert.equal(notes.length,92);assert.equal(parsed.endBeat,97);assert.equal(ASATOYA_PARTS.length,6);assert.equal(sheetEntries(notes).filter(n=>n.rest).length,4);
assert.equal(meta.license,'CC0-1.0');assert.ok(!meta.lyrics.includes('サア'));assert.equal(asatoyaNotes().at(-1).beats,2);
for(const transpose of [-3,-2,-1,0,2]){const shifted=scoreNotes(parsed,parsed.groups[0].id,'sanshin',{tuning:transpose}).notes;assert.deepEqual(shifted.map(n=>n.symbol),notes.map(n=>n.symbol));assert.deepEqual(shifted.map(n=>n.midi),notes.map(n=>n.midi+transpose));}
const moonData=readFileSync('practice/songs/tsukinu.mid'),moonMeta=JSON.parse(readFileSync('practice/songs/tsukinu-provenance.json','utf8')),moon=parseMidi(moonData);
assert.deepEqual(moonData,tsukinuMidi());assert.equal(createHash('sha256').update(moonData).digest('hex'),moonMeta.sha256);
const moonScore=scoreNotes(moon,moon.groups[0].id,'sanshin').notes;
assert.equal(sheetEntries(moonScore).filter(e=>e.rest).length,4);
// Equivalent pitches of the familiar niage phrase in the new honchoshi study.
assert.deepEqual(moonScore.filter(n=>n.beat>=16&&n.beat<32).map(n=>n.midi),[55,55,60,55,60,62,62,64,62,60,57,55,53,55,48]);
for(const shift of [-3,-2,-1,0,2]){
 const tuned=scoreNotes(moon,moon.groups[0].id,'sanshin',{tuning:shift}).notes;
 assert.ok(tuned.every(n=>n.finger<=2),'The beginner study needs only open, index and middle-finger positions');
 assert.deepEqual(tuned.map(n=>n.symbol),moonScore.map(n=>n.symbol));assert.deepEqual(tuned.map(n=>n.midi),moonScore.map(n=>n.midi+shift));
}
const signal=(midi,extra={})=>({frequency:frequencyFor(midi),rms:.02,clarity:.8,attack:.0005,...extra});
const gap={frequency:null,clarity:0,rms:.003,attack:.0001};
const soft=new SanshinFollower([{midi:53}],{gate:.0015});
soft.feed(signal(53),0);soft.feed(signal(53),45);assert.equal(soft.feed(signal(53),90).done,true,'A short bright string with moderate clarity is enough');
const interrupted=new SanshinFollower([{midi:53}],{gate:.0015});
interrupted.feed(signal(53),0);interrupted.feed(signal(53),45);interrupted.feed(gap,90);interrupted.feed(gap,135);assert.equal(interrupted.feed(signal(53),180).matched,false);assert.equal(interrupted.feed(signal(53),225).done,true,'Short pitch dropouts retain evidence, without counting missing time');
const absent=new SanshinFollower([{midi:53}],{gate:.0015});absent.feed(signal(53),0);for(let t=45;t<800;t+=45)assert.equal(absent.feed(gap,t).matched,false);assert.equal(absent.feed(signal(53),900).matched,false,'Silence cannot complete an isolated pitch');
for(const wrong of [52,54,41,65]){const f=new SanshinFollower([{midi:53}]);for(let t=0;t<1000;t+=45)assert.equal(f.feed(signal(wrong),t).matched,false,'Wrong semitone or octave cannot advance');}
for(const detune of [-50,50]){const f=new SanshinFollower([{midi:53}]);const s=signal(53,{frequency:frequencyFor(53)*2**(detune/1200)});f.feed(s,0);f.feed(s,45);assert.equal(f.feed(s,90).done,true,'Fretless beginners have room to approach the note');}
const repeat=new SanshinFollower([{midi:53},{midi:53}]);repeat.feed(signal(53),0);repeat.feed(signal(53),45);assert.equal(repeat.feed(signal(53),90).matched,true);
for(let t=135;t<800;t+=45)assert.equal(repeat.feed(signal(53,{rms:.012,attack:.0003}),t).matched,false,'Sustained ringing never consumes a repeated note');
repeat.feed(signal(53,{rms:.016,attack:.0012}),810);repeat.feed(signal(53,{rms:.0155,attack:.0008}),855);assert.equal(repeat.feed(signal(53,{rms:.015,attack:.0006}),900).done,true,'A modest new bachi attack can count over a ringing tail');
const click=new SanshinFollower([{midi:53},{midi:53}]);click.feed(signal(53),0);click.feed(signal(53),45);click.feed(signal(53),90);for(let t=135;t<800;t+=45)click.feed(signal(53,{rms:.012,attack:.0003}),t);
click.feed(signal(53,{rms:.03,clarity:.3,attack:.006}),810);for(let t=855;t<1700;t+=45)assert.equal(click.feed(signal(53,{rms:.012,attack:.0003}),t).matched,false,'A short unpitched click over an old tail cannot advance');
const delayed=new SanshinFollower([{midi:53},{midi:53}]);delayed.feed(signal(53),0);delayed.feed(signal(53),45);delayed.feed(signal(53),90);for(let t=135;t<800;t+=45)delayed.feed(signal(53,{rms:.012,attack:.0003}),t);
delayed.feed(signal(53,{rms:.0133,attack:.0012}),810);delayed.feed(signal(53,{rms:.017,attack:.0008}),855);delayed.feed(signal(53,{rms:.017,attack:.0007}),900);assert.equal(delayed.feed(signal(53,{rms:.0165,attack:.0006}),945).done,true,'Attack and windowed RMS can rise in neighboring frames');
const gain=new SanshinFollower([{midi:53},{midi:53}]);gain.feed(signal(53),0);gain.feed(signal(53),45);gain.feed(signal(53),90);gain.rebaseEnvelope();gain.armed=false;gain.lastRms=.08;for(let t=500;t<1200;t+=45)assert.equal(gain.feed(signal(53,{rms:.08,attack:.002}),t).matched,false,'A gain adjustment is not a pluck');
// Public capture regression: the next bachi arrived 226ms after the previous
// pitch was accepted. Its peak preceded the old 240ms gate, then decayed while
// the 85ms analysis window's RMS was still rising. Keep that physical onset.
for(const delay of [120,150,180,210,226,239,240,270]){
 const f=new SanshinFollower([{midi:52},{midi:52}]);f.feed(signal(52,{rms:.08052,attack:.00586}),0);f.feed(signal(52,{rms:.08052,attack:.00586}),45);f.feed(signal(52,{rms:.08052,attack:.00586}),90);
 for(let t=135;t<90+delay;t+=45)assert.equal(f.feed(signal(52,{rms:.06305,attack:.0043}),t).matched,false,'The old tail cannot advance during cooldown');
 const at=90+delay;f.feed(signal(52,{rms:.06974,attack:.00995}),at);f.feed(signal(52,{rms:.0955,attack:.00975}),at+45);
 for(let t=at+90;t<=at+315;t+=45)f.feed(signal(52,{rms:.095,attack:.006}),t);
 assert.equal(f.done,true,`Fresh repeated bachi survives acceptance phase ${delay}ms`);
}
const earlyClick=new SanshinFollower([{midi:53},{midi:53}]);earlyClick.feed(signal(53),0);earlyClick.feed(signal(53),45);earlyClick.feed(signal(53),90);earlyClick.feed(signal(53,{rms:.012,attack:.0003}),135);earlyClick.feed(signal(53,{rms:.012,attack:.0003}),180);
earlyClick.feed(signal(53,{rms:.03,clarity:.3,attack:.006}),225);for(let t=270;t<800;t+=45)assert.equal(earlyClick.feed(signal(53,{rms:.012,attack:.0003}),t).matched,false,'A click buffered during cooldown is still rejected');
const gradual=new SanshinFollower([{midi:52},{midi:52}]);for(const t of [0,45,90])gradual.feed(signal(52,{rms:.08863,attack:.00834}),t);
for(const [t,rms,attack]of[[135,.08455,.00618],[180,.08122,.00576],[225,.07739,.00544],[270,.07363,.00501],[312,.07333,.00962],[357,.08944,.01174],[402,.10042,.0096],[447,.09673,.00888]])gradual.feed(signal(52,{rms,attack}),t);
assert.equal(gradual.done,true,'A fresh rising edge, peak and RMS rise split across callbacks still confirm one pitched pluck');
const decaying=new SanshinFollower([{midi:52},{midi:52}]);for(const t of [0,45,90])decaying.feed(signal(52,{rms:.09134,attack:.00802}),t);
for(const [t,rms,attack]of[[135,.09134,.00726],[180,.09179,.00656],[225,.07922,.0056],[270,.08173,.00612],[315,.07493,.00491],[360,.07596,.00583],[405,.1031,.00969],[450,.10961,.00837],[495,.11317,.00805]])decaying.feed(signal(52,{rms,attack}),t);
assert.equal(decaying.done,true,'A fresh peak is compared with the recent decaying tail, without waiting for a lagging average');
let pluckPhases=0;
for(const rate of [44100,48000])for(const offset of [0,9,18,27,36])for(const interval of [465,480,511])for(const midi of [47,52,59]){
 const f=new SanshinFollower([{midi},{midi}],{gate:.0015}),wave=renderPluck({instrument:'sanshin',midi,sampleRate:rate,duration:1.8});
 for(let now=offset;now<interval*2;now+=45){
  const expected=Math.min(1,Math.floor(now/interval));assert.ok(f.index>=expected,'The previous pluck was recognized before the next attack');
  const samples=new Float32Array(4096);
  for(let j=0;j<=expected;j++)for(let k=0;k<samples.length;k++){const p=Math.floor(now*rate/1000)-samples.length+k-Math.round(j*interval*rate/1000);if(p>=0&&p<wave.length)samples[k]+=.4*wave[p];}
  f.feed(detectSanshinPitch(samples,rate,.0015),now);assert.ok(f.index<=expected+1,'A lingering modeled string cannot consume the next note');
 }
 assert.equal(f.done,true,`Independent string re-pluck ${rate}/${offset}/${interval}/${midi}`);pluckPhases++;
}
let seed=445,improved=0;const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32-.5)*2;
for(const rate of [44100,48000])for(const midi of [45,48,50,52,53,55,57,60,62,64,67,69])for(const detune of [-30,0,30]){
 const hz=frequencyFor(midi)*2**(detune/1200);const samples=Float32Array.from({length:4096},(_,i)=>{const p=2*Math.PI*hz*i/rate;return .004*(Math.sin(p)+.85*Math.sin(p*2)+.45*Math.sin(p*3))+.0018*random();});
 const heard=detectSanshinPitch(samples,rate,.0015);assert.ok(heard.frequency&&Math.abs(centsFrom(heard.frequency,midi)-detune)<12,`Independent quiet string ${rate}/${midi}/${detune}`);assert.ok(heard.attack>=0);
 const previous=detectPitch(samples,rate,.0015);if(!previous.frequency)improved++;
 const wrong=new SanshinFollower([{midi:midi+1}],{gate:.0015});if(detune<=0){wrong.feed(heard,0);wrong.feed(heard,45);assert.equal(wrong.feed(heard,90).matched,false,'A quiet lower neighbor cannot be mistaken for its target');}
}
for(const samples of [new Float32Array(4096),new Float32Array(4096).fill(.1),Float32Array.from({length:4096},()=>random()*.03)])assert.equal(detectSanshinPitch(samples,48000,.0015).frequency,null,'Silence/DC/unpitched noise cannot advance');
let noisyFrames=0,oldMisses=0;
for(const midi of [48,53,60]){
 const follower=new SanshinFollower([{midi}],{gate:.0015}),hz=frequencyFor(midi);
 for(let frame=0;frame<12;frame++){
  const samples=Float32Array.from({length:4096},(_,i)=>{const p=2*Math.PI*hz*(i+frame*2160)/48000;return .004*(Math.sin(p)+.85*Math.sin(p*2)+.45*Math.sin(p*3))+.003*random();});
  const detection=detectSanshinPitch(samples,48000,.0015),old=detectPitch(samples,48000,.0015);
  if(detection.frequency){assert.ok(Math.abs(centsFrom(detection.frequency,midi))<35, `noisy ${midi}/${frame}: ${centsFrom(detection.frequency,midi)}`);noisyFrames++;if(!old.frequency)oldMisses++;}
  follower.feed(detection,frame*45);
 }
 assert.equal(follower.done,true,'A noisy string progresses using real voiced observations across short dropouts');
}
assert.ok(oldMisses>0,'Independent noisy-string fixtures reproduce strict pitch dropouts');
assert.equal(sanshinAttack(new Float32Array(4096).fill(.1),48000),0);
const between=new Float32Array(4096);for(let i=between.length-1800;i<between.length-1300;i++)between[i]=.01*(i%2?1:-1);
assert.ok(sanshinAttack(between,48000)>.005,'A bachi transient between callbacks is still observed');
const oldTransient=new Float32Array(4096);for(let i=20;i<100;i++)oldTransient[i]=.01*(i%2?1:-1);assert.equal(sanshinAttack(oldTransient,48000),0,'An old transient does not keep rearming notes');
// Existing ringing must not become a new answer after a live range change.
for(const acceptedMidi of [52,55]){
 const old=new SanshinFollower([{midi:acceptedMidi},{midi:52}]);for(const now of [0,45,90])old.feed(signal(acceptedMidi),now);
 for(let now=135;now<=540;now+=45)old.feed(signal(52,{rms:.012,attack:.0003}),now);
 const next=new SanshinFollower([{midi:52},{midi:52}]);retainSanshinCapture(next,old,signal(52,{rms:.012,attack:.0003}),600);
 for(let now=645;now<1100;now+=45)assert.equal(next.feed(signal(52,{rms:.012,attack:.0003}),now).matched,false,'A range change rejects the actual old ringing tone');
 for(const [t,rms,attack]of[[1140,.018,.0014],[1185,.018,.0008],[1230,.017,.0006],[1275,.016,.0005]])next.feed(signal(52,{rms,attack}),t);
 assert.equal(next.index,1,'A real re-pluck progresses without reacquiring capture');
}
const oldDifferent=new SanshinFollower([{midi:52},{midi:57}]);for(const now of [0,45,90])oldDifferent.feed(signal(52),now);
const newDifferent=new SanshinFollower([{midi:57}]);retainSanshinCapture(newDifferent,oldDifferent,signal(52),500);
for(let now=545;now<950;now+=45)assert.equal(newDifferent.feed(signal(52),now).matched,false);
for(const now of [1000,1045,1090])newDifferent.feed(signal(57),now);
assert.equal(newDifferent.done,true,'A different correct pitch progresses without a forced mute');
const display=new ListeningDisplay();assert.equal(display.observe(signal(52),0).held,false);
const hintFollower=new SanshinFollower([{midi:52},{midi:57},{midi:57}]);
hintFollower.reset(1);
for(const now of [0,45,90,135])hintFollower.feed(signal(52),now);
hintFollower.ignoreReference(signal(57));
for(let now=180;now<=900;now+=45)assert.equal(hintFollower.feed(signal(57,{rms:.018,attack:.0004}),now).matched,false,'The ringing reference cannot count as the target');
assert.equal(hintFollower.index,1,'Listening keeps the selected note');
for(const now of [945,990,1035])hintFollower.feed(signal(57,{frequency:null,rms:0,attack:0}),now);
for(const now of [1080,1125,1170])hintFollower.feed(signal(57),now);
assert.equal(hintFollower.index,2,'The next played target advances once');
const held=display.observe({rms:0,frequency:null},500);assert.equal(held.held,true);assert.match(held.heard,/直前/,'A held label never claims a live observation');
assert.equal(display.observe({rms:0,frequency:null},1200).held,false);
assert.equal(display.observe(signal(64,{clarity:.2}),1300).state,'unclear','Uncertain pitch never becomes a confident display');
display.accepted(52,1400);assert.match(display.observe(null,1500).accepted,/○.*OK/);assert.equal(display.observe(null,2100).accepted,'');
display.reset();assert.equal(display.observe(null,2200).accepted,'');assert.equal(display.observe(null,2200).held,false);
// A soft second pluck arrives while the first fundamental is still audible.
// Vary the observation phase, physical string and device sample rate.
for(const rate of [44100,48000])for(const midi of [47,53,59])for(const phase of [0,15,30]){
 const follower=new SanshinFollower([{midi},{midi},{midi}],{gate:.0015});
 const hz=frequencyFor(midi),hits=[];
 const envelope=t=>.0048*(1-Math.exp(-t/.012))*Math.exp(-t/.86);
 for(let ms=phase;ms<1300;ms+=45){
  const samples=Float32Array.from({length:4096},(_,i)=>{
   const t=ms/1000+(i-4096)/rate;
   if(t<0)return 0;
   const p=2*Math.PI*hz*t;
   const level=envelope(t)+(t>=.6?.86*envelope(t-.6):0);
   return level*(Math.sin(p)+.2*Math.sin(2*p)+.12*Math.sin(3*p));
  });
  if(follower.feed(detectSanshinPitch(samples,rate,.0015),ms).matched)hits.push(ms);
 }
 assert.equal(hits.length,2,`Two soft plucks, no third advance: ${rate}/${midi}/${phase}`);
 assert.ok(hits[0]<600 && hits[1]>=600,'Each match belongs to its own physical onset');
}
const tail=new SanshinFollower([{midi:53},{midi:53}],{gate:.0015});
for(const t of [0,45,90])tail.feed(signal(53),t);
for(let t=135;t<1300;t+=45){
 const harmonic=t===405||t===450;
 const reading=signal(harmonic?65:53,{rms:.006*Math.exp(-t/1800),attack:.00012*Math.exp(-t/1800)});
 assert.equal(tail.feed(reading,t).matched,false,'A brief octave reading in an uninterrupted tail never counts as a second pluck');
}
for(const t of [1350,1395,1440])tail.feed({rms:0,frequency:null,attack:0},t);
for(const t of [1485,1530,1575])tail.feed(signal(53),t);
assert.equal(tail.done,true,'A new note after a quiet gap still counts');
const meterAt=rms=>display.observe({rms},0,{gate:.0015,scaleToGate:true});
assert.deepEqual([0,.0015,.0045,1].map(rms=>meterAt(rms).level),[0,15,30,100]);
assert.equal(meterAt(.0045).accepted,'','Visible microphone input alone is not a correct note');
console.log(`Sanshin follow: 72 quiet/detuned pitch fixtures, ${pluckPhases} independent pluck phases, noise/dropout/onset guards, live range rebasing and honest held-pitch feedback PASS (${oldMisses} formerly missed noisy pitch frames)`);
