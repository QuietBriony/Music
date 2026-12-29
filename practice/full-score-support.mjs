import {centsFrom,noteName} from './music.mjs?v=61';
import {lyricPhraseRange} from './score-lyrics.mjs?v=61';

// The sheet displays rests too. Endpoints are playable note indices only.
// The second tap includes the selected note. Playback always follows the score.
export function noteSegment(first, last, count) {
 if (![first,last,count].every(Number.isSafeInteger) ||
     Math.min(first,last)<0 || Math.max(first,last)>=count) return null;
 return {start:Math.min(first,last),end:Math.max(first,last)+1,segment:true};
}

export function nextSegment({start,end}, count) {
 if (![start,end,count].every(Number.isSafeInteger) || start<0 || end<=start || end>=count) return null;
 return noteSegment(end,Math.min(count,end+(end-start))-1,count);
}

export function rangeLabel(range) {
 if (!range.segment) return `${range.line+1}行目`;
 return range.start+1===range.end ? `${range.end}音目` : `${range.start+1}〜${range.end}音`;
}

// Single-line examples and loops keep their own practice start.
export function guidePauseIndex({instrument,mode,previewLine,loop,index,count}){
 if(instrument!=='sanshin'||mode!=='demo'||previewLine!=null||loop)return null;
 return Number.isInteger(index)&&index>=0&&index<count?index:null;
}

export function sanshinResumeDetail(notes,progress,sheet,verse){
 if(progress.done)return '前回の範囲を完了';
 const {index,start,end,loop}=progress;
 const range=sheet?.follow===false?null:lyricPhraseRange(notes,sheet,index);
 const repeat=loop&&(!progress.segment&&range?.start===start&&range.end===end?'一行反復':`${rangeLabel({start,end,segment:true})}を反復`);
 return [verse&&`${verse}番`,range&&`${range.line+1}行目`,`${index+1} / ${notes.length}音`,repeat].filter(Boolean).join(' · ');
}

// Only verified bundled positions can move the musical playhead. Personal text
// and custom timing retain their existing manual controls without inferred notes.
export function scoreSungLines(notes,sheet={}){
 if(sheet.presetTiming!==true)return [];
 return (sheet.lines||[]).flatMap((text,line)=>{
  const range=lyricPhraseRange(notes,{...sheet,manualLine:line},0);
  return range?[{...range,text,reading:sheet.notes?.[line]?.reading||''}]:[];
 });
}
export function adjacentSungLine(notes,sheet,index,delta){
 const lines=scoreSungLines(notes,sheet);if(!lines.length)return null;
 const manual=Number.isInteger(sheet.manualLine)?lines.findIndex(r=>r.line===sheet.manualLine):-1;
 const current=manual>=0?manual:lines.findIndex(r=>index>=r.start&&index<r.end);
 if(current>=0)return lines[current+delta]||null;
 return delta>0?lines.find(r=>r.start>index)||null:[...lines].reverse().find(r=>r.end<=index)||null;
}

// Describe the actual destination, not just the next row in the lyric file.
// Only the microphone drill advances beyond a one-line loop.
export function sungLineCue(lines,state){
 if(!lines.length||state.done)return null;
 if(state.segment&&state.loop){
  // Let the singer see the next lyric inside a multi-line passage. At its
  // final line, the range controls supply the actual repeat or drill target.
  const next=lines.find(r=>r.start>state.index&&r.start<state.end);
  return next?{label:next===lines[0]?'歌い出し':'次',text:next.text}:null;
 }
 if(state.previewLine!=null)return {label:'試聴後',text:'この行の頭へ'};
 if(state.loop){
  const row=lines.find(r=>r.start===state.start&&r.end===state.end);
  if(!row)return null;
  if(!state.drilling||!state.rounds)return {label:'次',text:'この行をもう一度'};
  const next=lines[lines.indexOf(row)+1];
  return next?{label:'次',text:next.text}:{label:'このあと',text:'練習終了'};
 }
 const next=lines.find(r=>r.start>state.index);
 if(!next)return null;
 return {label:next===lines[0]?'歌い出し':'次',text:next.text};
}

// A user-initiated range change can keep an already open capture. Rebase the
// new follower against the actual sound, so a lingering target still requires a
// fresh pluck. This never opens capture or changes pitch/clarity tolerances.
export function retainSanshinCapture(next,previous,reading,now){
 const reliable=reading?.frequency>0&&reading.clarity>=next.minClarity&&reading.rms>=next.gate;
 const target=next.notes[next.index]?.midi;
 next.lastMidi=reliable?Math.abs(centsFrom(reading.frequency,target))<=next.tolerance?target:Math.round(69+12*Math.log2(reading.frequency/440)):previous.lastMidi;
 next.acceptedAt=now;next.armed=false;next.lastRms=previous.lastRms;
 next.attackBaseline=previous.attackBaseline??null;next.previousAttack=previous.previousAttack||0;
 next.candidateAt=null;next.voicedMs=0;next.lastGoodAt=null;next.previousGood=false;
 next.repluck=null;next.onset=null;
}

// Presentation only: a held label is never fed back to the pitch follower.
export class ListeningDisplay{
 constructor(){this.reset();}
 reset(){this.last=null;this.goodAt=-Infinity;this.okAt=-Infinity;this.okName='';}
 accepted(midi,now){this.okAt=now;this.okName=noteName(midi);}
 observe(reading,now,{gate=.0015,minClarity=.74,scaleToGate=false}={}){
  reading=reading||{};
  const reliable=reading?.frequency>0&&reading.clarity>=minClarity&&reading.rms>=gate;
  if(reliable){this.last=noteName(Math.round(69+12*Math.log2(reading.frequency/440)));this.goodAt=now;}
  const held=!reliable&&now-this.goodAt<=1100,ok=now-this.okAt<=600;
  const heard=reliable?`聴こえた音 ${this.last}`:held?`直前の音 ${this.last}`:'音を待っています';
  const state=ok?'matched':reliable?'heard':held?'held':reading.rms>=gate?'unclear':'waiting';
  const rms=Math.max(0,reading.rms||0);
  const level=scaleToGate?15*Math.log2(1+rms/gate):rms*700;
  return {heard,state,accepted:ok?`○ ${this.okName} OK`:'',held,level:Math.min(100,Math.round(level))};
 }
}
