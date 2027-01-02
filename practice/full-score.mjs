import { noteName } from './music.mjs?v=62';
import { scoreLyricAnnotations,setScoreLyric,renderLyricReference,lyricPhraseRange } from './score-lyrics.mjs?v=62';
import {scoreSungLines,adjacentSungLine,sungLineCue,ListeningDisplay,noteSegment,nextSegment,rangeLabel} from './full-score-support.mjs?v=62';

// Keep note indices separate from rests: selecting a cell must seek the actual
// note, and must never count as a correct microphone answer.
export function sheetEntries(notes){
  const entries=[];let end=0;
  notes.forEach((note,index)=>{
    if(Number.isFinite(note.beat)&&note.beat>end+.01)entries.push({rest:true,beats:note.beat-end});
    entries.push({note,index});
    end=Number.isFinite(note.beat)?note.beat+(note.beats||0):end;
  });
  return entries;
}
export function practiceSheetEntries(notes,{instrument,chords}={}){
 if(instrument!=='guitar'||!chords)return sheetEntries(notes);
 const entries=notes.flatMap((note,index)=>!index||note.cueIndex!==notes[index-1].cueIndex?[{note,index}]:[]);
 entries.forEach((e,i)=>e.end=entries[i+1]?.index??notes.length);return entries;
}

export function mountFullScore({onSeek,onGuide,onPreviewLine,onLineDrill,onStop,onTuning,onMic,onLoop=()=>{},onLine=()=>{},onLyricFollow=()=>{},onSoftInput=()=>{}}){
  const $=id=>document.getElementById(`full-score-${id}`),dialog=$('dialog');
  let state=null,renderedNotes=null,renderedKind='',sheet={},annotationNotes=null,annotationLines=null,annotationCues=null,annotationSyllables=null,referenceLines=null,referenceNotes=null;
  // A guitar chord can cover several note indices. Rests have no playable index.
  let playable=[],noteToCell=[],currentCell=null,renderedRange=null;
  const listening=new ListeningDisplay(),text=(el,value)=>{if(el.textContent!==value)el.textContent=value;};
  const tempo=document.getElementById('tempo'),countIn=document.getElementById('count-in');
  const pace=$('pace'),pacePanel=$('pace-panel');
  let anchor=null,hasLyrics=false;
  const rates=Array.from(tempo.options,option=>{
    const label=document.createElement('label'),radio=document.createElement('input');
    radio.type='radio';radio.name='score-tempo';radio.value=option.value;
    label.append(radio,option.textContent);
    $('rates').append(label);
    radio.onchange=()=>{
      tempo.value=radio.value;
      tempo.dispatchEvent(new Event('change',{bubbles:true}));
    };
    return radio;
  });
  $('count-in').onchange=()=>{
    countIn.checked=$('count-in').checked;
    countIn.dispatchEvent(new Event('change',{bubbles:true}));
  };
  function syncPace(){
    const name=tempo.selectedOptions[0].textContent;
    text($('pace-value'),name);
    pace.setAttribute('aria-label',`お手本の速さ ${name}、4カウント${countIn.checked?'あり':'なし'}`);
    for(const radio of rates)radio.checked=tempo.value===radio.value;
    $('count-in').checked=countIn.checked;
  }
  for(const input of [tempo,countIn])input.addEventListener('change',syncPace);
  function showPace(open){
    pacePanel.hidden=!open;
    pace.setAttribute('aria-expanded',String(open));
    if(open){
      $('mic-adjust').hidden=true;
      renderMicControl();
      syncPace();
    }
  }
  pace.onclick=()=>showPace(pacePanel.hidden);
  dialog.addEventListener('cancel',event=>{
    if(anchor!==null){event.preventDefault();endSelection();$('segment').focus();return;}
    if(!pacePanel.hidden){event.preventDefault();showPace(false);pace.focus();}
  });
  function showCountIn(remaining){
    const row=$('countdown');
    row.hidden=!remaining||state?.instrument!=='sanshin';
    $('level').hidden=!row.hidden;
    for(const step of row.children)step.classList.toggle('active',Number(step.textContent)===remaining);
  }
  function focus(value){
    endSelection();
    dialog.dataset.focus=String(!!value);
    $('focus').setAttribute('aria-pressed',String(!!value));
    $('focus').textContent=value?'設定':'譜面を広く';
    $('mic-adjust').hidden=true;
    showPace(false);
    syncPace();
    renderMicControl();
    requestAnimationFrame(()=>{fit();reveal(true,false);});
  }
  $('focus').onclick=()=>focus(dialog.dataset.focus!=='true');
  $('size').onchange=()=>{dialog.dataset.size=$('size').value;fit();reveal(true,false);};
  const duration=beats=>Number.isFinite(beats)?`${Number(beats.toFixed(2))}拍`:'';
  function annotate(){
    if(!renderedNotes)return;
    if(annotationNotes===renderedNotes&&annotationLines===sheet.lines&&annotationCues===sheet.cues&&annotationSyllables===sheet.syllables)return;
    const annotations=scoreLyricAnnotations(renderedNotes,sheet);
    for(const cell of $('sheet').querySelectorAll('[data-index]')){const i=Number(cell.dataset.index),end=Number(cell.dataset.end)||i+1,parts=annotations.slice(i,end).filter(a=>a.text);setScoreLyric(cell,parts.length?{...parts[0],text:parts.map(a=>a.text).join(' / ')}:null);}
    annotationNotes=renderedNotes;annotationLines=sheet.lines;annotationCues=sheet.cues;annotationSyllables=sheet.syllables;fit();phraseControls();
  }
  function reveal(force=false,smooth=true){
    if(!dialog.open||!state||(!force&&!$('follow').checked))return;
    const cell=anchor===null?currentCell:playable[noteToCell[anchor]]?.cell;if(!cell)return;
    const viewport=$('sheet'),v=viewport.getBoundingClientRect(),c=cell.getBoundingClientRect(),b=cell.closest('.sheet-block').getBoundingClientRect();
    const context=Math.max(0,Math.min(65,v.height/4,(v.height-c.height)/2));
    if(!force&&c.top>=v.top+context&&c.bottom<=v.bottom-context&&c.left>=v.left&&c.right<=v.right)return;
    const target=b.height+20<=v.height?b.top-8:c.top-context;
    viewport.scrollTo({top:viewport.scrollTop+target-v.top,left:viewport.scrollLeft+(c.right>v.right?c.right-v.right:c.left<v.left?c.left-v.left:0),behavior:smooth&&!matchMedia('(prefers-reduced-motion: reduce)').matches?'smooth':'instant'});
  }
  function fit(){
    if(!dialog.open||state?.instrument!=='sanshin'||dialog.dataset.size==='large')return;
    const viewport=$('sheet'),blocks=[...viewport.querySelectorAll('.sheet-block')];if(!blocks.length)return;
    const rows=new Set(blocks.map(b=>Math.round(b.offsetTop))).size,style=getComputedStyle(viewport),heading=blocks[0].querySelector('p').getBoundingClientRect().height+5;
    const room=viewport.clientHeight-parseFloat(style.paddingTop)-parseFloat(style.paddingBottom)-(rows-1)*parseFloat(style.rowGap||'0')-rows*heading;
    const fragments=[...viewport.querySelectorAll('.score-note-lyric[data-kind="syllable"]')];
    const short=matchMedia('(max-height:500px) and (orientation:landscape)').matches;
    const minimum=Math.max(44,...fragments.map(n=>(short?18:20)+Math.min(4,[...n.textContent].length)*parseFloat(getComputedStyle(n).fontSize)));
    const limit=matchMedia('(min-width:740px) and (min-height:600px)').matches?80:68;
    const size=Math.max(Math.ceil(minimum),Math.min(limit,Math.floor(room/(rows*4))));
    viewport.style.setProperty('--sheet-cell-height',size+'px');
  }
  new ResizeObserver(()=>{fit();reveal(false,false);}).observe($('sheet'));
  // Picking an endpoint does not move the follower or alter the saved loop.
  // Only a tap on a playable cell (or a shortcut) commits the range.
  const selectButton=$('segment');
  const shortcuts=[['four',4],['eight',8]];
  for(const [id,size] of shortcuts)$(id).onclick=()=>{
    if(anchor!==null)selectEnd(Math.min(anchor+size,state.notes.length)-1);
  };
  function showSelection(){
    const picking=anchor!==null;
    dialog.dataset.selecting=String(picking);
    $('pick').hidden=!picking;
    selectButton.setAttribute('aria-expanded',String(picking));
    text(selectButton,picking?'取消':state?.segment?'区間変更':'区間反復');
    const remaining=picking?state.notes.length-anchor:0;
    for(const [id,size] of shortcuts){
      $(id).hidden=!picking||size===8&&remaining<=4;
      if(!$(id).hidden)text($(id),remaining>=size?`${size}音だけ`:remaining===1?'この1音':`残り${remaining}音`);
    }
    if(picking){
      text($('anchor'),`${anchor+1}音目「${state.notes[anchor].symbol}」から`);
      text($('pick-help'),state.mode==='mic'?'選択中はマイク判定を休みます。前の音も選べます。':'前の音も選べます。同じ枠を押すと1音だけ反復します。');
    }
    $('sheet').querySelector('.anchor')?.classList.remove('anchor');
    if(picking)$('sheet').querySelector(`[data-index="${anchor}"]`)?.classList.add('anchor');
    $('lyric-actions').inert=picking;
    $('choose-line').disabled=picking;
  }
  function endSelection(){
    if(anchor===null)return;
    anchor=null;
    showSelection();
    reveal(false,false);
  }
  function selectEnd(index){
    if(anchor===null){onSeek(index);return;}
    const range=noteSegment(anchor,index,state.notes.length);
    if(!range)return;
    anchor=null;
    showSelection();
    $('follow').checked=true;
    onLoop(range,range.start);
    reveal(true,false);
  }
  selectButton.onclick=()=>{
    if(anchor!==null){endSelection();return;}
    const start=state.index;
    if(state.mode==='demo')onStop();
    showPace(false);
    $('mic-adjust').hidden=true;
    renderMicControl();
    anchor=start;
    showSelection();
    reveal(true,false);
  };
  const segment=()=>state?.segment&&state.loop?{start:state.start,end:state.end,segment:true}:null;
  const phrase=()=>state?.instrument==='sanshin'?lyricPhraseRange(state.notes,sheet,state.index):null;
  const repeating=range=>!!range&&state.loop===true&&state.start===range.start&&state.end===range.end;
  const picker=$('line-picker'),chooseLine=$('choose-line');
  let fallbackNext='';
  chooseLine.onclick=()=>{
    const lines=scoreSungLines(state.notes,sheet);
    if(!lines.length)return;
    const active=phrase()?.line;
    $('line-list').replaceChildren(...lines.map(range=>{
      const button=document.createElement('button'),title=document.createElement('strong');
      button.type='button';button.dataset.line=String(range.line);
      title.textContent=`${range.line+1}行目　${range.text}`;button.append(title);
      if(range.reading){
        const reading=document.createElement('small');reading.textContent=range.reading;button.append(reading);
      }
      const meaning=sheet.notes?.[range.line]?.meaning;
      if(meaning){
        const gloss=document.createElement('span');
        gloss.className='line-meaning';gloss.textContent=meaning;button.append(gloss);
      }
      if(range.line===active)button.setAttribute('aria-current','true');
      button.onclick=()=>{
        picker.close();
        onLine(range,state.loop&&!state.segment);
      };
      return button;
    }));
    picker.showModal();
    ($('line-list').querySelector('[aria-current=true]')||$('line-list').firstElementChild).focus();
  };
  $('line-picker-close').onclick=()=>picker.close();
  dialog.addEventListener('close',()=>{endSelection();if(picker.open)picker.close();});
  function phraseControls(){
    const section=segment(),lineRange=phrase(),range=section||lineRange;
    const native=state?.instrument==='sanshin',lines=native?scoreSungLines(state.notes,sheet):[];
    const nextSection=section&&nextSegment(section,state.notes.length);
    dialog.dataset.segment=String(!!section);
    $('lyrics').hidden=!hasLyrics&&!section;
    $('lyrics').setAttribute('aria-label',hasLyrics?'工工四と一緒に歌う歌詞':'反復区間の練習');
    const preview = $('listen-once');
    const playing = state?.previewLine != null || state?.previewSegment;
    preview.hidden = !range && !playing;
    text(preview, playing ? '試聴を止める' : '1回聴く');
    if (!preview.hidden) {
      preview.setAttribute('aria-label',playing ? `この${section?'区間':'行'}の試聴を止める` : `${rangeLabel(range)}のお手本を1回聴く`);
    }
    for(const button of dialog.querySelectorAll('[data-score-phrase]')){
      button.hidden=!range;button.disabled=!range;text(button,repeating(range)?'反復解除':'この行を反復');
      button.setAttribute('aria-pressed',String(repeating(range)));
      if(range)button.setAttribute('aria-label',section?`${rangeLabel(section)}の反復を終える`:`${range.line+1}行目「${range.text}」${repeating(range)?'の反復を終える':'を反復する'}`);
    }
    let cue=sheet.follow===false?null:sungLineCue(lines,state);
    if(section&&!cue){
      if(playing)cue={label:'試聴後',text:'区間の頭へ'};
      else if(state.drilling&&state.rounds)cue=nextSection
        ? {label:'次',text:`${rangeLabel(nextSection)}「${state.notes[nextSection.start].symbol}」から`}
        : {label:'このあと',text:'練習終了'};
      else cue={label:'次',text:`区間の頭「${state.notes[section.start].symbol}」へ`};
    }
    const upcoming=$('lyric-next');
    const nextText=cue?.text??(lines.length&&sheet.follow!==false?'':fallbackNext);
    text($('cue-label'),cue?.label||'');
    text($('cue-text'),nextText);
    upcoming.toggleAttribute('data-cue',!!cue);
    upcoming.hidden=!nextText;
    chooseLine.hidden=!lines.length;
    if(picker.open){
      if(!lines.length)picker.close();
      else for(const row of $('line-list').children){
        if(Number(row.dataset.line)===lineRange?.line)row.setAttribute('aria-current','true');
        else row.removeAttribute('aria-current');
      }
    }
    const drill = $('line-drill');
    drill.hidden = !repeating(range) || !['idle','mic','pending'].includes(state.mode);
    drill.disabled = state?.mode === 'pending';
    drill.setAttribute('aria-pressed', String(!!state?.drilling));
    text(drill, state?.drilling ? '自動送り停止' : '2回ずつ進む');
    for(const [id,delta]of[['line-previous',-1],['line-next',1]]){
      if(section){
        const target=delta<0?section:nextSection;
        $(id).hidden=false;$(id).disabled=!target;
        text($(id),delta<0?'頭へ':'次へ');
        $(id).setAttribute('aria-label',delta<0?'反復区間の頭に戻る':target?`次の区間 ${rangeLabel(target)}へ`:'次の区間はありません');
        continue;
      }
      const next=native?adjacentSungLine(state.notes,sheet,state.index,delta):null;
      $(id).hidden=!lines.length;$(id).disabled=!next;
      $(id).setAttribute('aria-label',next?`${next.line+1}行目「${next.text}」から練習`:(delta>0?'次の行はありません':'前の行はありません'));
      text($(id),delta>0&&next&&state.index<lines[0].start?'歌い出しへ':delta>0?'次の行':'前の行');
    }
    $('lyric-follow').hidden=!native||!lines.length||sheet.follow!==false;
    $('lyric-actions').hidden=!lines.length&&!section;
    const current=range||lines.find(r=>state.index>=r.start&&state.index<r.end),ahead=lines.find(r=>r.start>state?.index);
    if (playing) {
      text($('phrase-state'), `${section?rangeLabel(section):state.previewLine+1+'行目'}のお手本 · 1回`);
    } else if (state?.drilling && range) {
      text($('phrase-state'), `${rangeLabel(range)} · ${state.rounds+1} / 2回目`);
    } else if (repeating(range)) {
      text($('phrase-state'), `${rangeLabel(range)}を反復 · ${(state.rounds||0)+1}周目`);
    } else if (current) {
      text($('phrase-state'), `${current.line+1} / ${sheet.lines.length}行 · ${sheet.follow===false?'手動表示':'譜面に連動'}`);
    } else {
      const inGap=ahead&&ahead!==lines[0];
      text($('phrase-state'), !lines.length?'':inGap?'間奏 · 次の行へ':`全${lines.length}行 · 譜面に連動`);
    }
    $('phrase-state').hidden=!$('phrase-state').textContent;
  }
  $('line-drill').onclick = () => {
    if(segment()){onLineDrill([segment()]);return;}
    const range = phrase();
    if (repeating(range)) onLineDrill(scoreSungLines(state.notes,sheet).filter(r=>r.line >= range.line));
  };
  $('listen-once').onclick = () => {
    if (state?.previewLine != null || state?.previewSegment) { onStop(); return; }
    const range = segment()||phrase();
    if (range) onPreviewLine(range);
  };
  for(const button of dialog.querySelectorAll('[data-score-phrase]'))button.onclick=()=>{
    const range=segment()||phrase();
    if(range)onLoop(repeating(range)?null:range,state.index);
  };
  for(const [id,delta]of[['line-previous',-1],['line-next',1]])$(id).onclick=()=>{
    if(!state)return;
    const section=segment();
    if(section){
      const target=delta<0?section:nextSegment(section,state.notes.length);
      if(target)onLoop(target,target.start);
      return;
    }
    const range=adjacentSungLine(state.notes,sheet,state.index,delta);
    if(range)onLine(range,state.loop);
  };
  $('lyric-follow').onclick=onLyricFollow;
  $('soft-input').onclick=()=>{onSoftInput();$('soft-input').disabled=$('mic-boost').value==='16';};
  function renderMicControl(){
    const mic=$('mic'),panel=$('mic-adjust');
    const running=state?.mode==='mic';
    const canAdjust=running&&state.instrument==='sanshin'&&dialog.dataset.focus==='true';
    if(!canAdjust)panel.hidden=true;
    mic.disabled=state?.mode==='pending'||(running&&!canAdjust);
    mic.textContent=canAdjust?(panel.hidden?'マイク調整':'調整を閉じる'):running?'マイクで聴いています':'マイクで進む';
    if(canAdjust){
      mic.setAttribute('aria-expanded',String(!panel.hidden));
      mic.setAttribute('aria-controls',panel.id);
    }else{
      mic.removeAttribute('aria-expanded');
      mic.removeAttribute('aria-controls');
    }
  }
  function update(next){
    if(anchor!==null&&(state.notes!==next.notes||state.mode!==next.mode))endSelection();
    if(picker.open&&state?.notes!==next.notes)picker.close();
    if(state?.mode!==next.mode)listening.reset();state=next;if(!dialog.open)return;
    const guitar=state.instrument==='guitar';dialog.dataset.instrument=guitar?'guitar':'sanshin';dialog.dataset.chords=String(!!state.chords);dialog.dataset.strum=String(!!state.chords&&!!state.strum);dialog.dataset.mode=state.mode;dialog.dataset.done=String(!!state.done);
    pace.hidden=guitar;
    selectButton.hidden=guitar;
    selectButton.disabled=state.mode==='pending'||!!state.previewSegment||state.previewLine!=null;
    if(anchor===null)text(selectButton,state.segment?'区間変更':'区間反復');
    if(guitar)showPace(false);
    $('title').textContent=`${state.title} · ${guitar?state.chords?'コード譜と歌詞':'TABと歌詞':'工工四'}`;
    $('tuning').closest('label').hidden=guitar;$('reading').textContent=guitar?(state.chords?'コードを左から右へ。枠を押すと、そのコードから練習できます。':'TABは左から右へ。数字はフレット、0は開放弦です。枠を押すと、その音から練習できます。'):'各段の右上から下へ、次は左の列。色の枠が今の音です。始めたい音を押し、「譜面を広く」から「区間反復」で最後の音を選べます。';
    $('tuning').value=state.tuning;
    const kind=`${state.instrument}:${state.chords}`;
    if(renderedNotes!==state.notes||renderedKind!==kind){
      renderedNotes=state.notes;renderedKind=kind;annotationNotes=null;
      currentCell=null;renderedRange=null;playable=[];noteToCell=[];
      const entries=practiceSheetEntries(state.notes,state),blocks=[];
      for(let start=0;start<entries.length;start+=16){
        const block=document.createElement('section');block.className='sheet-block';block.setAttribute('aria-label',`${Math.floor(start/16)+1}つ目の段`);
        const heading=document.createElement('p');heading.textContent=guitar?`${start+1}〜${Math.min(entries.length,start+16)}${state.chords?'コード':'音'}`:`${Math.floor(start/16)+1}段目`;block.append(heading);
        const grid=document.createElement('div');grid.className='sheet-column-grid';
        for(const entry of entries.slice(start,start+16)){
          const cell=document.createElement(entry.rest?'div':'button'),symbol=document.createElement('strong'),detail=document.createElement('small');
          cell.className='sheet-cell';symbol.textContent=entry.rest?'休':guitar?(state.chords?entry.note.chord:entry.note.fret):entry.note.symbol;
          detail.textContent=entry.rest?duration(entry.beats):guitar?(state.chords?state.strum?'ジャーンと1回':`${entry.index+1}音目から · ${entry.end-entry.index}本の弦`:`${entry.note.string}弦 · ${duration(entry.note.beats)}`):`${entry.index+1} ${duration(entry.note.beats)}`;
          const lyric=document.createElement('span');lyric.className='score-note-lyric';cell.append(symbol,lyric,detail);
          if(entry.rest){cell.classList.add('rest');cell.setAttribute('aria-label',`${duration(entry.beats)}休む`);}
          else{
            const end=entry.end??entry.index+1;
            for(let i=entry.index;i<end;i++)noteToCell[i]=playable.length;
            playable.push({cell,index:entry.index,end});
            cell.dataset.index=entry.index;cell.dataset.end=end;
            cell.setAttribute('aria-label',`${entry.index+1}音目 ${entry.note.symbol||entry.note.chord||entry.note.fret} ${entry.note.position}`);
            cell.onclick=()=>selectEnd(entry.index);
          }
          grid.append(cell);
        }
        block.append(grid);blocks.push(block);
      }
      $('sheet').replaceChildren(...blocks);
      requestAnimationFrame(()=>{fit();reveal(false,false);});
    }
    annotate();
    const rangeKey=`${state.start}:${state.end}:${state.segment}`;
    if(renderedRange!==rangeKey){
      for(const {cell,index,end} of playable){
        cell.classList.toggle('outside',end<=state.start||index>=state.end);
        cell.classList.toggle('segment-start',state.segment&&index===state.start);
        cell.classList.toggle('segment-end',state.segment&&end===state.end);
      }
      renderedRange=rangeKey;
    }
    const active=noteToCell[state.index],target=playable[active]?.cell;
    if(target!==currentCell){
      currentCell?.classList.remove('current');
      currentCell?.removeAttribute('aria-current');
      currentCell=target;
      currentCell?.classList.add('current');
      currentCell?.setAttribute('aria-current','true');
      reveal();
    }
    const note=state.notes[state.index];
    const noteTone = $('note-tone');
    noteTone.hidden = guitar;
    noteTone.disabled = state.done || state.mode === 'demo' || state.mode === 'pending';
    $('position').textContent=state.done?'○ 最後まで弾けました':guitar&&state.chords?`${active+1} / ${playable.length}コード · ${note.chord} · ${state.mode==='demo'&&state.easy?'4拍で下へ1回':state.strum?'まとめて鳴らす':`${note.string}弦 ${note.fret===0?'開放':note.fret+'F'}`}`:`${state.index+1} / ${state.notes.length}音 · ${guitar?`${note.string}弦 ${note.fret}F`:note.symbol} · ${noteName(note.midi)}`;
    $('instruction').textContent=guitar&&state.chords?state.guitarInstruction||'':'';
    if(!guitar)$('finger').replaceChildren();
    else if(state.guitarDiagram)$('finger').replaceChildren(state.guitarDiagram.cloneNode(true));
    else{const label=document.createElement('strong');label.textContent=`${note.string}弦 ${note.fret===0?'開放':note.fret+'F'}`;$('finger').replaceChildren(label);}
    $('previous').disabled=active<=0;$('next').disabled=active===playable.length-1;
    const guide = $('guide'),playing=state.mode==='demo';
    // Keep the play/pause control under the same finger. During a single
    // example its own lyric button is the stop control.
    $('stop').hidden=playing;
    guide.hidden=playing&&(state.previewLine!=null||state.previewSegment);
    if (guitar) guide.textContent = playing ? '■ 止める' : state.paused ? '▶ ここから続ける' : '♪ お手本';
    else {
      guide.textContent = playing ? (state.loop?'停止':'一時停止') : state.paused ? '▶ ここから続ける' : '♪ お手本';
      guide.setAttribute('aria-label', playing ? (state.loop?'反復のお手本を停止':'お手本を今の音で一時停止') :
        state.loop ? '反復範囲の最初からお手本を聴く' : state.done ? '曲の最初からお手本を聴く' : '今の音からお手本を聴く');
    }
    if (guitar) guide.removeAttribute('aria-label');
    $('next').textContent=guitar&&state.chords?'次のコード':'次の音';
    $('stop').disabled=state.mode==='idle';
    renderMicControl();
    if(!guitar)text($('adjust-target'),`今は「${note.symbol}」 ${note.position}（${noteName(note.midi)}）`);
    if(state.mode!=='mic'){
      $('level').querySelector('span').style.width='0%';
      $('level').setAttribute('aria-valuenow','0');
      text($('heard'),state.mode==='pending'?'マイクを準備中':state.done?'演奏を確認しました · マイク停止':
        playing?'お手本を再生中':'マイクは押したときだけ始まります');
      $('accepted').textContent='';
      dialog.dataset.listening=state.done?'matched':'idle';
    }
    $('soft-input').hidden=guitar;$('soft-input').disabled=$('mic-boost').value==='16';
    $('status').textContent=state.mode==='pending'?'マイクを準備しています。':state.mode==='demo'?'ガイドに合わせて音と歌詞が進みます。':state.mode==='mic'?'正しい音を弾くと、演奏位置が自動で見えるように進みます。':'ガイドかマイクで始めると、演奏位置が自動で見えるように進みます。';
    $('range').textContent=state.start===0&&state.end===state.notes.length?'全体を練習':`${state.start+1}〜${state.end}音の反復中（全体はすべて表示）`;
    $('all').hidden=state.start===0&&state.end===state.notes.length;
    phraseControls();
  }
  function navigate(delta){
    const target=playable[noteToCell[state.index]+delta];
    if(target)onSeek(target.index);
  }
  $('previous').onclick=()=>navigate(-1);
  $('next').onclick=()=>navigate(1);
  $('guide').onclick=()=>onGuide(false);
  $('mic').onclick=()=>{
    showPace(false);
    if(state?.mode!=='mic'){onMic();return;}
    $('mic-adjust').hidden=!$('mic-adjust').hidden;
    renderMicControl();
  };
  $('follow').onchange=()=>{if($('follow').checked)reveal(true);};
  $('current').onclick=()=>{$('follow').checked=true;reveal(true);};
  $('all').onclick=()=>onGuide(true);
  $('stop').onclick=onStop;
  $('tuning').onchange=()=>onTuning(Number($('tuning').value));
  $('close').onclick=()=>dialog.close();
  dialog.addEventListener('close',onStop);
  function showReading(detection,now=performance.now(),referenceStatus=''){
    if(!dialog.open)return;
    if (referenceStatus) listening.reset();
    const result=listening.observe(detection,now,{gate:state?.gate,scaleToGate:state?.instrument==='sanshin'});
    $('level').querySelector('span').style.width=result.level+'%';$('level').setAttribute('aria-valuenow',String(result.level));
    text($('heard'),referenceStatus || (state?.instrument==='sanshin'?result.heard:detection.name?`聴こえたコード ${detection.name}`:detection.frequency?`聴こえた音 ${noteName(Math.round(69+12*Math.log2(detection.frequency/440)))}`:'音を聴いています'));
    text($('accepted'),result.accepted);dialog.dataset.listening=result.state;
  }
  return{update,selecting:()=>dialog.open&&anchor!==null,countIn:showCountIn,reading:showReading,accepted(midi,now){if(state?.instrument!=='sanshin')return;listening.accepted(midi,now);if(dialog.open){text($('accepted'),`○ ${noteName(midi)} OK`);dialog.dataset.listening='matched';}},resetListening(){listening.reset();if(dialog.open){$('accepted').textContent='';dialog.dataset.listening='waiting';}},lyrics(display){
    if(picker.open&&(sheet.lines!==display.sheet.lines||sheet.cues!==display.sheet.cues))picker.close();
    fallbackNext=display.next||'';
    if(anchor!==null&&sheet.lines!==display.sheet.lines)endSelection();
    sheet=display.sheet;
    hasLyrics=display.hasLyrics;
    annotate();
    phraseControls();
    for(const field of ['status','current','reading']){
      const el=$(`lyric-${field}`);
      text(el,display[field]||'');
      el.hidden=!hasLyrics||!el.textContent;
    }
    $('reference').hidden=!sheet.notes?.some(n=>n.reading||n.meaning);
    if(referenceLines!==sheet.lines||referenceNotes!==sheet.notes){
      renderLyricReference($('reference-lines'),sheet.lines||[],sheet.notes);
      referenceLines=sheet.lines;
      referenceNotes=sheet.notes;
    }
  },open(){dialog.showModal();$('title').focus({preventScroll:true});focus(true);renderedNotes=null;$('sheet').scrollTop=0;update(state);reveal(true,false);},close(){if(dialog.open)dialog.close();}};
}
