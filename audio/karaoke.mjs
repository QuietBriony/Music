import { createPlayer } from "./physical-band/session-player.mjs?v=7";
import { loadTakes } from "./physical-band/session-media.mjs?v=5";
import { freshMix } from "./physical-band/session-mixer.mjs?v=5";
import { clock, frame, excerpt, link, marks, notebook, openSelection, sheet, songs, hasNote, singingText, noteText } from "./karaoke-sheet.mjs?v=1";
import { partNames } from "./karaoke-requests.mjs?v=1";
import { bindInbox } from "./karaoke-inbox.mjs?v=1";

// Read only the existing separated tracks. No need to load the premix, start
// the synthesis worker, open a microphone or persist any audio.
export async function takeReader(song, signal, progress) {
  const takes = await loadTakes(song,signal,progress,true);
  return async (start,end) => {
    const layers = await takes.read(start,end);
    const channels = {};
    for (const key of song.parts) channels["take-" + key] = [layers[key]];
    return { channels, rate:44100 };
  };
}

export function backing(song, includePart, volume, part = "voice") {
  const mix = freshMix(song);
  mix.view = "mix";
  mix.volume = volume;
  song.parts.forEach((key,i) => {
    mix.parts[key] = { source:"take", db:song.trims[i], muted:key === part && !includePart };
  });
  return mix;
}

const el = id => document.getElementById("sing-" + id);
const pressed = (id, yes) => el(id).setAttribute("aria-pressed", String(yes));
function put(id, value) {
  const node = el(id);
  if (node.textContent !== value) node.textContent = value;
}

async function load(path) {
  const response = await fetch(path);
  if (!response.ok) throw new Error("Sheet unavailable");
  return response;
}

export async function mountKaraoke(query) {
  const [draft, raw] = await Promise.all([
    load("docs/tabasco-lyrics-final.md").then(res => res.text()),
    load("docs/tabasco-lyrics-timed.json").then(res => res.json()).catch(() => null)
  ]);
  const sheets = songs.map(s => sheet(s, draft, raw?.songs?.[s.id]));
  const notes = notebook(() => localStorage);
  const initial = openSelection(query);
  let index, song, lines, row, point = 0;
  let ctx, player, sample = null, loop = false, included = false, dragging = false, raf = 0;
  let part = "voice";
  const choices = document.querySelectorAll("#br-karaoke [data-sing-part]");
  let lastLine, temporary = false;
  const volume = () => Number(el("volume").value) / 100;
  const mix = () => backing(song,included,volume(),part);
  const busy = () => player?.state === "playing" || player?.state === "loading";
  const live = () => player ? player.now() : point;
  const lyric = line => line ? singingText(line,notes.get(song,line),el("revised").checked) : "";
  function refreshText() { lastLine = null; paint(); }

  function paint() {
    const t = live();
    const f = frame(lines,t);
    if (!dragging) {
      el("seek").value = t;
      put("progress",clock(t) + " / " + clock(song.seconds));
    }
    put("tag", f.tag);
    put("mix",included ? "全パート" : partNames[part]+"抜き");
    if (f.index !== lastLine) {
      lastLine = f.index;
      put("live", f.index < 0 ? "♪" : lyric(lines[f.index]));
      put("ahead", f.index < 0 ? "" : lyric(lines[f.index+1]));
      el("current").disabled = f.index < 0;
    }
    el("live").style.setProperty("--fill",(f.fill * 100).toFixed(2) + "%");
  }
  function update() {
    paint();
    if (player?.state === "playing") raf = requestAnimationFrame(update);
  }
  function include(value) {
    included = value;
    player?.set(mix());
    const name = part === "voice" ? "歌声" : partNames[part];
    put("voice",name + (included ? "を消す" : "を入れる"));
    pressed("voice",included);
    paint();
  }
  function choosePart(key) {
    if (!song.parts.includes(key)) return;
    part = key;
    for (const button of choices) button.setAttribute("aria-pressed",String(button.dataset.singPart === key));
    if (sample) sample.priorIncluded = false;
    include(false);
    status();
  }
  function status(text = "") {
    const running = busy();
    const end = player?.state === "ended";
    const loading = player?.state === "loading";
    put("play", loading ? "読み込みを中止" : running ? "一時停止" : end && !sample ? "最初から再生" : sample ? "曲に戻る" : live() > 0 ? "ここから再生" : "曲を再生");
    put("status", text || (sample ? (end ? "この区間を聴き終えました。" : running ? "区間を再生中" : "区間を一時停止中")
      : end ? "曲の終わりです。" : running ? "再生中" : "「"+el("play").textContent+"」で始められます。"));
    const full = part === "voice" ? "歌声ありで聴く" : "全パートで聴く";
    const minus = part === "voice" ? "伴奏で歌う" : partNames[part]+"抜き";
    for (const [id,withPart] of [["listen",true],["minus",false]]) {
      const on = running && sample?.row === row && included === withPart;
      put(id, on ? "区間を止める" : withPart ? full : minus);
      pressed(id, on);
    }
    put("sample-info",sample && running ? clock(sample.start) + " 〜 " + clock(sample.end) + (loop ? " を反復中" : " を再生中")
      : loop ? "次の区間再生から反復します。" : "少し手前から再生し、行末で止まります。");
  }
  function ready() {
    if (player) return true;
    try {
      ctx ||= new (window.AudioContext || window.webkitAudioContext)();
      const engine = createPlayer({ song, mix:mix(), context:ctx, reader:takeReader,
        notify(event) {
          if (engine !== player) return;
          cancelAnimationFrame(raf);
          status(event.text);
          update();
          if (event.state === "ended" && !sample) {
            // A single player may report the last frame twice. Check identity
            // after it settles, before continuing the manually started set.
            queueMicrotask(() => {
              if (engine === player && player.state === "ended" && index+1 < songs.length &&
                  el("auto").checked && !document.hidden) {
                selectSong(index+1);
                play();
              }
            });
          }
        }
      });
      player = engine;
      if (point) player.seek(point);
      return true;
    } catch {
      status("音声を準備できません。ブラウザの再生設定を確認してください。");
      return false;
    }
  }

  function go(t) {
    const restore = sample?.priorIncluded ?? included;
    sample = null;
    point = t;
    include(restore);
    player?.seek(t);
    paint();
    status();
  }
  function exitSample() {
    if (!sample) return;
    player.pause();
    go(sample.resume);
  }
  function play() {
    if (busy()) { player.pause(); return; }
    exitSample();
    if (ready()) player.toggle();
  }
  function audition(bounds, withPart, target = row) {
    if (!ready()) return;
    const resume = sample?.resume ?? live();
    const priorIncluded = sample?.priorIncluded ?? included;
    if (!player.cueExcerpt(bounds,loop)) return;
    sample = { ...bounds, row:target, resume, priorIncluded };
    include(withPart);
    player.toggle();
  }
  function listen(withPart) {
    if (sample?.row === row && busy() && included === withPart) { exitSample(); return; }
    audition(excerpt(song,lines[row]),withPart);
  }

  function updateProgress() {
    const marked = lines.filter(line => notes.get(song,line).mark !== marks[0]).length;
    put("count", "判断済み " + marked + " / " + lines.length);
    el("unchecked").disabled = marked === lines.length;
    el("copy").disabled = !hasNote(notes.get(song,lines[row]));
    el("export").disabled = !sheets.some((s,i) => s.lines.some(line => hasNote(notes.get(songs[i],line))));
  }
  function option(i) {
    const line = lines[i], entry = notes.get(song,line);
    return (i+1) + "  " + clock(line.start) + "  " + (entry.mark !== marks[0] ? "✓ " : "") + line.draft;
  }
  function selectLine(i, cue = true) {
    if (!lines[i]) return;
    if (sample && sample.row !== i) exitSample();
    row = i;
    const line = lines[row];
    if (cue && !busy()) go(excerpt(song,line).start);
    el("line").value = row;
    el("back").disabled = !row;
    el("forward").disabled = row === lines.length-1;
    put("draft",line.draft);
    put("range",clock(line.start) + " – " + clock(line.end));
    put("take",line.takes.map(t => t.x).join(" / ") ||
        (raw ? "この位置には聞き取りがありません。歌声で確認できます。" : "聞き取りデータを読み込めませんでした。"));
    el("take").lang = line.takes.length ? "en" : "ja";
    const entry = notes.get(song,line);
    for (const key of ["mark","english","memo"]) el(key).value = entry[key];
    put("local",temporary ? "保存領域を使えないため、このタブ内だけのメモがあります。書き出して残してください。"
      : "このブラウザだけに自動保存します。入力内容はリンクに含まれません。");
    put("result","");
    updateProgress();
    status();
    try { history.replaceState(history.state,"",link(location.href,song,row)); } catch {}
  }
  function selectSong(i, startRow = 0) {
    if (!songs[i]) return;
    cancelAnimationFrame(raf);
    player?.close();
    player = null;
    sample = null;
    index = i;
    song = songs[i];
    lines = sheets[i].lines;
    lastLine = null;
    point = 0;
    dragging = false;
    el("prev").disabled = i === 0;
    el("next").disabled = i === songs.length-1;
    el("song").value = String(i);
    el("seek").max = song.seconds;
    el("line").replaceChildren(...lines.map((_,j) => new Option(option(j),String(j))));
    const other = sheets[i].other;
    el("other").hidden = !other.length;
    el("other").open = false;
    el("extra").replaceChildren(...other.map(take => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = "▷ " + clock(take.t) + "  " + take.x;
      button.onclick = () => audition(excerpt(song,{ start:take.t, end:take.t+3.5 }), true, -1);
      return button;
    }));
    include(false);
    selectLine(startRow,startRow > 0);
  }
  function edit() {
    const entry = {mark:el("mark").value,english:el("english").value,memo:el("memo").value};
    const saved = notes.put(song,lines[row],entry);
    if (!saved) temporary = true;
    put("local",temporary ? "一部のメモはこのタブ内だけです。閉じる前に書き出してください。"
      : "このブラウザに保存済み。入力内容はリンクに含まれません。");
    el("line").options[row].textContent = option(row);
    put("result","");
    if (el("revised").checked) refreshText();
    updateProgress();
  }
  function exportNotes() {
    const parts = [];
    sheets.forEach((s,i) => s.lines.forEach((line,j) => {
      const track = songs[i], note = notes.get(track,line);
      if (!hasNote(note)) return;
      parts.push(noteText(location.href,track,line,j,note));
    }));
    if (!parts.length) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff"+parts.join("\r\n\r\n")],{type:"text/plain;charset=utf-8"}));
    a.download = "ARCB-lyric-notes.txt";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href),30000);
    put("result",parts.length+" 行分のメモを書き出しました。");
  }

  el("song").replaceChildren(...songs.map((s,i) => new Option(
    "0" + (i+1) + "   " + (i===0 ? "月下 / " : "") + s.title, String(i))));
  el("mark").replaceChildren(...marks.map(m => new Option(m,m)));
  el("song").onchange = e => selectSong(Number(e.target.value));
  el("prev").onclick = () => selectSong(index-1);
  el("next").onclick = () => selectSong(index+1);
  el("play").onclick = play;
  for (const button of choices) button.onclick = () => choosePart(button.dataset.singPart);
  el("voice").onclick = () => { include(!included); status(); };
  el("start").onclick = () => { player?.pause(); go(0); };
  el("volume").oninput = () => player?.set(mix());
  el("seek").oninput = e => {
    dragging = true;
    put("progress",clock(Number(e.target.value))+" / "+clock(song.seconds));
  };
  el("seek").onchange = e => { dragging = false; go(Number(e.target.value)); };
  el("seek").onpointercancel = () => { dragging = false; paint(); };
  el("expand").onclick = () => {
    const on = document.getElementById("br-karaoke").classList.toggle("sing-wide");
    pressed("expand",on);
    put("expand",on ? "元の大きさ" : "歌詞を大きく");
    if (on) el("screen").scrollIntoView({block:"start"});
  };
  el("line").onchange = e => selectLine(Number(e.target.value));
  el("back").onclick = () => selectLine(row-1);
  el("forward").onclick = () => selectLine(row+1);
  el("current").onclick = () => {
    const at = frame(lines,live()).index;
    if (at < 0) return;
    selectLine(at,false);
    el("title").focus({preventScroll:true});
    el("title").scrollIntoView({block:"start"});
  };
  el("unchecked").onclick = () => {
    for (let j = 1; j <= lines.length; j++) {
      const i = (row+j) % lines.length;
      if (notes.get(song,lines[i]).mark === marks[0]) { selectLine(i); return; }
    }
  };
  el("listen").onclick = () => listen(true);
  el("minus").onclick = () => listen(false);
  el("loop").onclick = () => {
    loop = !loop;
    pressed("loop",loop);
    if (sample && busy()) audition({start:sample.start,end:sample.end},included,sample.row);
    else status();
  };
  el("english").oninput = el("memo").oninput = el("mark").onchange = edit;
  el("revised").onchange = refreshText;
  async function copy(value,message) {
    try {
      await navigator.clipboard.writeText(value);
      put("result",message);
    } catch { put("result",value); }
  }
  el("link").onclick = () => copy(link(location.href,song,row),"曲と行のリンクをコピーしました。メモは含まれません。");
  el("copy").onclick = () => copy(noteText(location.href,song,lines[row],row,notes.get(song,lines[row])),
    "この行の英詞案、修正案、要望、リンクをコピーしました。");
  el("export").onclick = exportNotes;
  function pause() { if (busy()) player.pause(); }
  document.addEventListener("visibilitychange",() => { if (document.hidden) pause(); });
  window.addEventListener("pagehide",pause);
  selectSong(initial.index, initial.line);
  // The operator can reopen a part and an exact position without autoplay.
  if (query.get("song") === song.id && song.parts.includes(query.get("part"))) {
    choosePart(query.get("part"));
    const at = query.get("at");
    if (/^\d{1,3}$/.test(at) && Number(at) < song.seconds) {
      go(Number(at));
      const active = frame(lines,Number(at)).index;
      selectLine(active < 0 ? lines.length - 1 : active,false);
    }
  }
  bindInbox(el, () => ({
    song:song.id, title:song.title, part, position:clock(live()),
    line:row+1, atMs:Math.round(lines[row].start*1000)
  }));
  el("error").hidden = true;
  el("grid").hidden = false;
}
