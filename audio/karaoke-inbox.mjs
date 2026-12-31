import { cues } from "./karaoke-cues.mjs?v=1";
import { clock } from "./karaoke-sheet.mjs?v=1";
import { endpoint, partNames, problem } from "./karaoke-requests.mjs?v=1";

// Whitelist fields even if the caller has a complete notebook or song object.
export function proposal(selection, fields) {
  const { song, part, line, atMs } = selection;
  return selection.kind === "lyric"
    ? { kind:"lyric", song, line, atMs, revision:fields.revision.trim() }
    : { kind:"retake", song, part, place:fields.place.trim(), note:fields.note.trim() };
}

export async function deliver(url, data) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(),12000);
  try {
    const res = await fetch(url,{
      method:"POST", headers:{ "Content-Type":"application/json" },
      credentials:"omit", cache:"no-store", redirect:"error", referrerPolicy:"no-referrer",
      signal:controller.signal, body:JSON.stringify(data)
    });
    if (res.status === 429) return "受付が混み合っています。時間をおいて送ってください。";
    if (res.status === 400) return "内容を確認できません。ページを更新して曲と位置を選び直してください。";
    if (res.status === 200 && (await res.json()).ok === true) return "";
  } catch {}
  return "送信を確認できませんでした。内容をコピーするか、接続を確認してもう一度送ってください。";
}

export function bindInbox(el, selection) {
  const url = endpoint(location.origin,location.pathname);
  const box = el("box"), send = el("send"), receipt = el("receipt");
  const place = el("place"), note = el("note"), copy = el("copy-request");
  // In-memory only, keyed by song and part. A switch of songs must never
  // attach an earlier note to the new song or move an open request.
  const drafts = new Map(), attempts = new Map();
  let target, busy = false, done = false;
  function current() {
    return proposal(target,{ place:place.value, note:note.value, revision:el("revision").textContent });
  }
  function lock() {
    el("close").disabled = busy;
    copy.disabled = busy;
    send.disabled = busy || done || !url || !globalThis.crypto?.randomUUID;
    send.textContent = busy ? "送信中…" : done ? "送信済み" : "この内容で送る";
    // Even if "曲全体" was just sent without a note, another position in
    // the same song is still editable. Only an identical send is disabled.
    for (const field of [place,note,el("position"),el("whole")]) field.disabled = busy;
  }
  function open(kind) {
    const lyric = kind === "lyric";
    const revision = el("english").value.trim();
    if (lyric && !revision) {
      el("result").textContent = "英詞の修正案を一行入れてから、修正箱へ進んでください。";
      el("english").focus();
      return;
    }
    target = { ...selection(), kind };
    const { song, title, part, position, line, atMs } = target;
    target.key = song + "/" + part;
    const previous = drafts.get(target.key);
    el("box-title").textContent = lyric ? "歌詞の修正箱" : "録り直しの受付";
    el("box-target").textContent = title + "  ·  " +
      (lyric ? line + "行目  ·  " + clock(atMs/1000) : partNames[part]);
    el("retake-fields").hidden = lyric;
    el("lyric-fields").hidden = !lyric;
    el("revision").textContent = lyric ? revision : "";
    place.value = lyric ? "" : previous?.place ?? "曲全体";
    note.value = lyric ? "" : previous?.note ?? "";
    el("position").textContent = "再生位置 " + position;
    receipt.textContent = "";
    changed();
    box.showModal();
  }
  el("retake").onclick = () => open("retake");
  el("propose").onclick = () => open("lyric");
  function changed() {
    if (busy) return;
    done = !!attempts.get(JSON.stringify(current()))?.sent;
    lock();
    receipt.textContent = done ? "この内容は送信済みです。"
      : send.disabled ? "この環境では送れません。内容をコピーして残せます。" : "";
  }
  note.oninput = place.oninput = changed;
  el("position").onclick = () => { place.value = target.position; changed(); };
  el("whole").onclick = () => { place.value = "曲全体"; changed(); };
  el("close").onclick = () => box.close();
  box.oncancel = e => { if (busy) e.preventDefault(); };
  box.onclose = () => {
    if (target.kind === "retake") {
      if (done) drafts.delete(target.key);
      else drafts.set(target.key,{ place:place.value, note:note.value });
    }
  };
  copy.onclick = async () => {
    const item = current();
    const text = [el("box-title").textContent,el("box-target").textContent,
      item.place,item.note,item.revision].filter(Boolean).join("\n");
    const opened = target;
    let message;
    try {
      await navigator.clipboard.writeText(text);
      message = "内容をコピーしました。";
    } catch { message = text; }
    if (opened === target && !busy) receipt.textContent = message;
  };
  send.onclick = async () => {
    if (send.disabled || busy || done) return;
    const item = current(), key = JSON.stringify(item);
    const attempt = attempts.get(key) || { id:crypto.randomUUID() };
    const data = { ...item, id:attempt.id };
    const issue = problem(data,cues);
    if (issue) { receipt.textContent = issue; return; }
    attempts.set(key,attempt);
    busy = true;
    lock();
    receipt.textContent = "送信中…";
    const error = attempt.sent ? "" : await deliver(url,data);
    busy = false;
    done = attempt.sent = !error;
    lock();
    receipt.textContent = error || "受け付けました。ありがとう！";
    if (done) el("close").focus();
  };
}
