import { cues } from "./karaoke-cues.mjs?v=1";
import { catalog } from "./physical-band/session-source.mjs?v=6";

export const songs = Object.keys(cues).map(id => catalog.find(song => song.id === id));
export const marks = ["未確認", "残したい", "英詞を直す", "聞き直す", "歌い直す"];
export const clock = t => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");

// Use only the fenced lines in the existing v5 song section. Parenthesized
// directions are not performed text. The recording is a separate witness.
function words(markdown, song) {
  const section = markdown.replace(/\r/g, "").split(/^## \d+ /m)
    .find(part => part.startsWith(song.title + " - "));
  if (!section) return [];
  return Array.from(section.matchAll(/^\x60{3}\n([\s\S]*?)^\x60{3}/gm), m => m[1].split("\n"))
    .flat().map(line => line.trim()).filter(line => line && !line.startsWith("("));
}

export function sheet(song, markdown, transcription = []) {
  const text = words(markdown, song);
  const result = cues[song.id].map(([a,b,index,points]) => {
    const draft = text[index];
    if (!draft) throw new Error("Missing draft");
    return {
      start: a / 1000, end: b / 1000, draft: draft[0].toUpperCase() + draft.slice(1),
      curve: [0, ...Array.from(points, ch => parseInt(ch,36) / 35), 1], takes: []
    };
  });
  // An ASR caption may cover several lines. Associate each timestamp once,
  // never fill a silent gap with a guess, and retain unmatched timestamps.
  const other = [];
  for (const take of transcription) {
    if (!Number.isFinite(take.t) || take.t < 0 || take.t >= song.seconds || typeof take.x !== "string") continue;
    let match, best = Infinity;
    for (const line of result) {
      const delay = take.t - line.start;
      if (delay >= -0.85 && take.t <= line.end + 0.22 && Math.abs(delay) < best) {
        best = Math.abs(delay);
        match = line;
      }
    }
    (match?.takes || other).push(take);
  }
  return { lines: result, other };
}

export function progress(line, time) {
  const x = 16 * Math.min(1, Math.max(0, (time - line.start) / (line.end - line.start)));
  const i = Math.min(15, Math.floor(x));
  return line.curve[i] + (x-i) * (line.curve[i+1] - line.curve[i]);
}

export function frame(lines, time) {
  const index = lines.findIndex(line => line.end > time);
  if (index < 0) return { index, tag:"後奏", fill:0 };
  const line = lines[index], wait = Math.ceil(line.start - time);
  const tag = wait > 0 ? (index ? "次の行まで " : "歌い出しまで ") + wait + " 秒" : "歌詞 " + (index+1) + " / " + lines.length;
  return { index, tag, fill:progress(line,time) };
}

export function excerpt(song, line) {
  return { start:Math.max(0,line.start - 1.25), end:Math.min(song.seconds,line.end + 0.45) };
}

export function openSelection(params) {
  const index = Math.max(0,songs.findIndex(s => s.id === params.get("song")));
  const row = Number(params.get("line"));
  const valid = Number.isInteger(row) && row >= 1 && row <= cues[songs[index].id].length;
  return { index, line:valid ? row-1 : 0 };
}

export function link(base, song, index) {
  const url = new URL("band-room.html", base);
  url.search = new URLSearchParams({ mode:"karaoke", song:song.id, line:String(index+1) });
  return url.href;
}

export const empty = () => ({ mark:marks[0], english:"", memo:"" });
export function hasNote(entry) {
  return entry.mark !== marks[0] || !!(entry.english.trim() || entry.memo.trim());
}
export function singingText(line, entry, revised) {
  return (revised && entry.english.trim()) || line.draft;
}

export function noteText(base, song, line, index, note) {
  return [song.title + "  " + (index+1) + "行目  " + clock(line.start) + "  " + note.mark,
    "英詞案　" + line.draft, "修正案　" + note.english, "要望　" + note.memo,
    link(base,song,index)].join("\r\n");
}
const clean = (value, max) => typeof value === "string" ? value.slice(0,max) : "";
export function notebook(storage) {
  const memory = new Map();
  const key = (song, line) => "br.lyric-review.v1:" + song.id + ":" + Math.round(line.start*1000);
  return {
    get(song, line) {
      const id = key(song,line);
      if (memory.has(id)) return memory.get(id);
      try {
        const value = JSON.parse(storage().getItem(id));
        if (value && marks.includes(value.mark)) memory.set(id,{
          mark:value.mark, english:clean(value.english,240), memo:clean(value.memo,600)
        });
      } catch {}
      if (!memory.has(id)) memory.set(id,empty());
      return memory.get(id);
    },
    put(song,line,value) {
      const id = key(song,line);
      memory.set(id, value);
      try {
        if (hasNote(value)) storage().setItem(id,JSON.stringify(value));
        else storage().removeItem(id);
        return true;
      } catch { return false; }
    }
  };
}
