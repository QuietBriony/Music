/* Lyrics and references remain in the current private notebook.
   File objects and object URLs live only until this work is closed. */
const Singing = (() => {
  const kinds = { song: "うた", kids: "童謡", rock: "ロック", rap: "ラップ", both: "ロックとラップ" };
  const roles = { me: "自分の歌", backing: "伴奏", guide: "仮歌", mix: "完成版", practice: "練習", reference: "参考" };
  const slots = ["guide", "backing", "me"];
  const clean = s => typeof s === "string" ? s.trim() : "";
  function https(raw) {
    try {
      const value = clean(raw);
      if (value.length > 2048 || !/^https:\/\//i.test(value)) return "";
      const url = new URL(value);
      return !url.username && !url.password && url.href.length <= 2048 ? url.href : "";
    } catch { return ""; }
  }
  function collection(item) {
    const set = item.result?.singing;
    return set?.version === 1 && Array.isArray(set.pages) && Array.isArray(set.links) ? set : null;
  }
  function kind(item) {
    const value = collection(item)?.kind;
    return Object.hasOwn(kinds, value) ? value : item.result?.flowTakes?.length ? "rap" : "song";
  }
  function inGroup(item, id) {
    const value = kind(item);
    return id === value || (value === "both" && (id === "rock" || id === "rap"));
  }
  function bandFrom(hash) {
    if (!hash.startsWith("#band-room=")) return null;
    const qs = new URLSearchParams(hash.slice(1));
    const band = qs.get("band-room"), song = qs.get("song"), mode = qs.get("mode");
    if (![band, song].every(x => x && /^[a-z0-9_-]{1,80}$/i.test(x)) ||
        !["stems", "original", "synth"].includes(mode)) return null;
    const link = new URL("https://music-stack.pages.dev/band-room.html");
    link.search = new URLSearchParams({ band, song, mode });
    const at = qs.get("t");
    if (at && /^\d{1,4}(\.\d+)?$/.test(at)) {
      link.searchParams.set("t", at); link.searchParams.set("cue", "1");
    }
    return { band, song, url: link.href, name: band + " / " + song };
  }
  function forBand(href, ref) {
    if (!ref || !https(href)) return false;
    const u = new URL(href);
    return ["https://music-stack.pages.dev/band-room", "https://music-stack.pages.dev/band-room.html",
      "https://quietbriony.github.io/Music/band-room.html"].includes(u.origin + u.pathname) &&
      u.searchParams.get("band") === ref.band && u.searchParams.get("song") === ref.song;
  }
  const band = bandFrom(location.hash);
  function songs(item) {
    if (!item || item.result?.listeningRoute) return [];
    const set = collection(item), rows = [], seen = new Set();
    const push = (role, name, url, text) => {
      const href = https(url);
      if (!href || seen.has(href) || !Object.hasOwn(roles, role)) return;
      seen.add(href);
      rows.push({ role, name: clean(name).slice(0, 72) || roles[role], href, text });
    };
    for (const entry of set?.links || []) {
      if (!entry || !Number.isInteger(entry.page) || typeof set.pages[entry.page] !== "string") continue;
      push(entry.role, entry.name, entry.url, set.pages[entry.page]);
    }
    push("reference", "声と音のメモ", item.result?.audioUrl, null);
    // A study of a passage is only current for the exact lines it refers to.
    const lines = flowLines(item);
    const studies = item.result?.flowStudies;
    for (const study of Array.isArray(studies) ? studies : []) {
      if (!Number.isInteger(study?.at) || study.at < 0 || !Array.isArray(study.texts) ||
          study.texts.length < 1 || study.texts.length > 2 || !study.texts.every(x => typeof x === "string") ||
          !samePassage(study, lines)) continue;
      const start = String(study.at + 1) + "行目から　";
      push("practice", start + "乗り方を比べる", study.url, null);
      const take = flowTakes(item).find(t => t.at === study.at && t.texts.length === study.texts.length && samePassage(t, lines));
      if (take && matchesRehearsal(study.rehearsal, take, Number(item.settings?.bpm) || 84, item.settings?.meter || "4/4")) {
        push("practice", start + "声入り → 伴奏", study.rehearsal.url, null);
      }
    }
    return rows;
  }
  function add(item, draft) {
    const text = NB.body(item), url = https(draft.url);
    if (!url) throw new Error("https で始まるリンクを確認してください。");
    if (!text.trim() || item.result?.listeningRoute || !Object.hasOwn(roles, draft.role) ||
        !Object.hasOwn(kinds, draft.kind)) throw new Error("作品の本文と音源の種類を確認してください。");
    const next = NB.clone(item);
    next.result ||= {};
    if (next.result.singing != null && !collection(next)) throw new Error("この作品の歌の記録を読み込めません。");
    const set = next.result.singing ||= { version: 1, links: [], pages: [] };
    const duplicate = set.links.find(x => https(x?.url) === url);
    if (duplicate) throw new Error("この音源はすでに残しています。");
    set.kind = draft.kind;
    let page = set.pages.indexOf(text);
    if (page === -1) page = set.pages.push(text) - 1;
    set.links.unshift({ role: draft.role, name: clean(draft.name).slice(0, 72), url, page });
    if (new Blob([JSON.stringify([next.settings, next.result])]).size > 240000)
      throw new Error("履歴が大きくなりました。先にバックアップを取り、新しい作品に分けてください。");
    return next;
  }
  function packet(item, trial, bpm, meter) {
    if (!Array.isArray(trial?.texts) || !trial.texts.length || trial.texts.length > 2 ||
        !Array.isArray(trial.readings) || trial.readings.length !== trial.texts.length ||
        !trial.readings.every(x => typeof x === "string") || !Number.isInteger(trial.at) || trial.at < 0 ||
        !samePassage(trial, flowLines(item)))
      throw new Error("本文から歌うところを選び直してください。");
    if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300 || !Object.hasOwn(LyricFlow.styles, trial.style))
      throw new Error("テンポと乗り方を確認してください。");
    const p = LyricFlow.score(trial.texts, trial.readings, trial.style, meter, trial.breath);
    if (meter !== p.meter) throw new Error("拍子を確認してください。");
    if (p.lines.some(line => line.some(part => part.units.some(u => !u.known))))
      throw new Error("漢字や英語の部分は、歌いたい読みをかなで入れてください。");
    const voiced = p.notes.filter(n => !["っ", "ー"].includes(n.mora));
    if (!voiced.length || p.lines.some((_, i) => {
      const first = p.notes.find(n => n.line === i);
      return !first || ["っ", "ー"].includes(first.mora);
    })) throw new Error("行のはじめの読みを確認してください。");
    if (voiced.some((n, i) => i && (n.tick - voiced[i - 1].tick) * 60 / (bpm * p.ppq) < .079))
      throw new Error("音が近すぎます。テンポを下げるか、行を分けてください。");
    // Use a strict field list. Do not carry links, notes, credentials or other drafts into a song.
    return {
      format: "lyric-lab-voice", version: 1, work: item.id, title: item.title,
      updatedAt: item.updatedAt || "", fromLine: trial.at + 1, lines: trial.texts.slice(),
      readings: p.lines.map((line, i) => trial.readings[i].trim() || line.map(part => part.reading).join(" ")),
      style: p.style, bpm, meter: p.meter, ppq: p.ppq,
      bar: p.bar, starts: p.starts, ticks: p.ticks, breaths: p.breaths, notes: p.notes,
    };
  }
  function download(name, data, type) {
    const url = URL.createObjectURL(new Blob([data], { type }));
    const a = node("a");
    a.download = name;
    a.href = url;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
  const makeButton = (label, action, css) => {
    const b = node("button", label, css);
    b.type = "button"; b.onclick = action;
    return b;
  };
  const pressed = (b, on) => b.setAttribute("aria-pressed", String(on));
  let filter = band ? "current" : "all";
  function filterShelf(items) {
    const root = $("ll-song-filter");
    const matching = new Set();
    const all = state.library.filter(item => {
      const rows = songs(item);
      if (band && rows.some(x => forBand(x.href, band))) matching.add(item);
      return rows.length > 0;
    });
    const hint = $("ll-band-hint");
    hint.hidden = !band;
    if (band) hint.textContent = band.name + (matching.size ?
      "　曲につないだ作品 " + matching.size + "篇" :
      "　作品を開いて「歌う」→「音源のリンクを残す」からこの曲をつなげます。");
    root.hidden = !all.length;
    root.replaceChildren();
    const groups = { all: "すべて", singing: "音源あり" };
    if (matching.size) groups.current = "この曲";
    for (const [id, label] of Object.entries(kinds)) {
      if (!["song", "both"].includes(id) && all.some(item => inGroup(item, id))) groups[id] = label;
    }
    if (!Object.hasOwn(groups, filter) && !(band && filter === "current")) filter = "all";
    if (!root.hidden) {
      for (const [id, label] of Object.entries(groups)) {
        const b = makeButton(label, () => {
          filter = id; renderLibrary(); $("ll-song-filter").children[Object.keys(groups).indexOf(id)].focus();
        });
        pressed(b, filter === id || (id === "all" && filter === "current" && !matching.size)); root.append(b);
      }
    }
    if (filter === "current") return matching.size ? items.filter(x => matching.has(x)) : items;
    return filter === "all" ? items : items.filter(x => all.includes(x) && (filter === "singing" || inGroup(x, filter)));
  }
  function addBadge(card, item) {
    const rows = songs(item);
    if (rows.length) {
      const list = [...new Set(rows.map(s => roles[s.role]))];
      card.append(node("span", kinds[kind(item)] + "　" + list.join("・"), "ll-song-tag"));
    }
  }
  let draft = null;
  const fields = { kind: "ll-song-kind", role: "ll-link-role", name: "ll-link-name", url: "ll-link-url" };
  function editing(id) { return draft?.id === id ? draft : null; }
  function fill(item) {
    const values = editing(item.id) || { kind: kind(item), role: "me", name: "", url: "" };
    for (const [field, id] of Object.entries(fields)) $(id).value = values[field] || "";
    const take = $("ll-use-band");
    take.hidden = !band || songs(item).some(x => x.href === band.url);
    if (!take.hidden) take.textContent = band.name + " を入れる";
  }
  function restore(value) {
    draft = null;
    if (!value || value.id !== state.working?.id) return;
    draft = { id: value.id };
    for (const field of Object.keys(fields)) draft[field] = clean(value[field]);
    $("ll-link-take").open = true;
  }
  function message(text) { $("ll-sing-message").textContent = text; }
  function formChanged() {
    draft = { id: state.working.id };
    for (const [key, id] of Object.entries(fields)) draft[key] = $(id).value;
    markDirty();
  }
  function cancelDraft() {
    if (!state.working) return;
    draft = null; fill(state.working); message("");
    const w = workspace();
    // Do not discard another edit on the same page.
    const item = state.working;
    state.dirty = Boolean(w.note || w.noteLine || state.editing || Object.keys(state.flowEdits).length ||
      w.sound !== (item.result?.soundNote || "") || w.audio !== (item.result?.audioUrl || "") ||
      w.seed !== (item.seed || "") || Object.keys(w.settings).some(k => {
        if (k === "title") return false;
        const base = k === "sourceUrl" ? item.sourceUrl : (item.settings?.[k] ?? defaults[k]);
        return String(w.settings[k] ?? "") !== String(base ?? "");
      }));
    persist(); renderSaved();
  }
  async function saveLink(event) {
    event.preventDefault();
    if (!state.working || state.editing || state.busy) { message("同期が終わったら、もう一度押してください。"); return; }
    formChanged();
    try {
      const next = add(state.working, draft);
      draft = null;
      const saved = await commitItem(next, "今の歌詞に音源をつなぎました");
      if (state.working?.id !== next.id) return;
      if (saved && !editing(next.id)) { $("ll-link-take").open = false; message("この歌詞にリンクを残しました。"); }
      else if (saved) message("リンクを残しました。次の入力は書きかけです。");
      else message("端末に保存できませんでした。画面を閉じずにバックアップを取ってください。");
    } catch (error) { message(error.message); }
  }

  // Only blob URLs chosen here reach a media element. Reference links never autoplay.
  const files = new Map(), players = new Map(), buttons = new Map();
  let owner = "", selected = "", mark = null, end = null;
  function localStatus(text) { $("ll-local-message").textContent = text; }
  function pause() {
    for (const p of players.values()) if (!p.paused) p.pause();
  }
  function clearLoop() {
    mark = end = null;
    $("ll-mark-in").textContent = "ここから";
    $("ll-mark-out").textContent = "ここまで";
    $("ll-clear-loop").hidden = true;
  }
  function release(role) {
    const p = players.get(role);
    if (p) {
      p.pause(); p.removeAttribute("src"); p.load(); p.remove();
      players.delete(role);
    }
    if (files.has(role)) { URL.revokeObjectURL(files.get(role)); files.delete(role); }
  }
  function close() {
    for (const role of slots) release(role);
    owner = selected = "";
    buttons.clear(); clearLoop(); localStatus(""); message("");
    $("ll-local-slots").replaceChildren();
    $("ll-lyric-window").textContent = "";
    $("ll-listening").hidden = true;
    $("ll-local").open = $("ll-link-take").open = false;
    $("ll-singing").hidden = true;
    $("ll-open-singing").setAttribute("aria-expanded", "false");
  }
  function select(role) {
    const next = players.get(role);
    if (!next || selected === role) return;
    const last = players.get(selected), play = last && !last.paused && !last.ended;
    const time = last?.currentTime || 0;
    pause();
    selected = role;
    for (const [key, el] of players) el.hidden = key !== role;
    for (const [key, btn] of buttons) pressed(btn, key === role);
    $("ll-listening").hidden = false;
    const seek = () => {
      if (selected !== role || players.get(role) !== next) return;
      const short = Number.isFinite(next.duration) && time >= next.duration;
      if (Number.isFinite(next.duration) && mark !== null && (mark >= next.duration || end > next.duration)) clearLoop();
      next.currentTime = short ? 0 : time;
      localStatus(roles[role] + (short ? "は短いので、最初に戻りました。" : "を選びました。"));
    };
    if (next.readyState) seek();
    else next.addEventListener("loadedmetadata", seek, { once: true });
    if (play) next.play().catch(() => {
      if (selected === role && players.get(role) === next) localStatus("▶ で続きを再生してください。");
    });
  }
  function openFile(role, file) {
    if (!file) return;
    if (!file.size || !/^audio\//i.test(file.type) && !/\.(mp3|m4a|aac|wav|flac|ogg|opus|webm)$/i.test(file.name)) {
      localStatus("MP3やWAVなどの音声ファイルを選んでください。"); return;
    }
    pause();
    if (selected === role) { selected = ""; clearLoop(); }
    release(role);
    const p = node("audio");
    players.set(role, p);
    p.controls = true; p.preload = "metadata";
    p.setAttribute("aria-label", roles[role]);
    p.onplay = () => {
      if (players.get(selected) !== p) { p.pause(); return; }
      stopFlowPreview();
    };
    p.ontimeupdate = () => {
      if (players.get(selected) === p && end !== null && p.currentTime >= end && !p.paused) p.currentTime = mark;
    };
    p.onended = () => {
      if (players.get(selected) !== p || end === null || document.hidden || $("ll-singing").hidden || !$("ll-local").open) return;
      p.currentTime = mark;
      p.play().catch(() => { if (players.get(selected) === p) localStatus("▶ で反復を再開できます。"); });
    };
    p.onerror = () => {
      if (players.get(role) === p) {
        localStatus(roles[role] + "を再生できません。別のファイルを選んでください。");
        release(role);
        const b = buttons.get(role);
        b.disabled = true; pressed(b, false);
        if (selected === role) { selected = ""; clearLoop(); $("ll-listening").hidden = true; }
      }
    };
    files.set(role, URL.createObjectURL(file));
    p.src = files.get(role);
    $("ll-local-audio").append(p);
    buttons.get(role).disabled = false;
    select(role);
  }
  function setupFiles() {
    const box = $("ll-local-slots");
    box.replaceChildren();
    for (const role of slots) {
      const input = node("input"); input.type = "file"; input.hidden = true;
      input.accept = "audio/*,.mp3,.wav,.m4a";
      input.onchange = () => { openFile(role, input.files?.[0]); input.value = ""; };
      const choose = makeButton("選ぶ", () => input.click());
      choose.setAttribute("aria-label", roles[role] + "を選ぶ");
      const b = makeButton(roles[role], () => select(role));
      b.disabled = true; pressed(b, false);
      const cell = node("div"); cell.append(b, choose, input);
      box.append(cell); buttons.set(role, b);
    }
  }
  function toggle(on) {
    $("ll-singing").hidden = !on;
    $("ll-open-singing").setAttribute("aria-expanded", String(on));
    if (!on) pause();
  }
  function render(item) {
    const button = $("ll-open-singing");
    button.hidden = state.editing || !NB.body(item).trim() || Boolean(item.result?.listeningRoute);
    if (owner !== item.id) {
      close();
      if (draft && draft.id !== item.id) draft = null;
      owner = item.id;
      if (editing(owner)) { toggle(true); $("ll-link-take").open = true; }
    }
    if (button.hidden) { toggle(false); return; }
    if ($("ll-lyric-window").textContent !== NB.body(item)) $("ll-lyric-window").textContent = NB.body(item);
    const rows = songs(item);
    button.textContent = rows.length ? "歌う　音源 " + rows.length : "歌う";
    $("ll-sing-heading").textContent = ({ song: "自分で歌う", kids: "童謡を歌う", rock: "ロックを歌う",
      rap: "ラップを練習する", both: "ロックとラップを歌い分ける" })[kind(item)];
    $("ll-sing-hint").textContent = rows.length ? "リンクは別の画面で開きます。" : "仮歌を聴いて、伴奏で歌い、自分の録音を聴き返せます。";
    const links = $("ll-sing-links");
    links.replaceChildren();
    for (const row of rows) {
      const box = node("div", null, "ll-recording");
      const a = node("a");
      a.href = row.href; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.onclick = () => { pause(); stopFlowPreview(); };
      a.append(node("span", roles[row.role], "ll-recording-role"), node("span", row.name), node("span", "↗"));
      box.append(a);
      if (row.text != null && row.text !== NB.body(item)) {
        const old = node("details");
        old.append(node("summary", "録音時の歌詞を見る"), node("pre", row.text));
        box.append(old);
      }
      links.append(box);
    }
    if (rows.length) links.hidden = false;
    else links.hidden = true;
    fill(item);
  }
  function bind() {
    for (const [id, opts] of [["ll-song-kind", kinds], ["ll-link-role", roles]]) {
      for (const [value, label] of Object.entries(opts)) {
        const option = node("option", label); option.value = value; $(id).append(option);
      }
    }
    $("ll-open-singing").onclick = () => {
      toggle($("ll-singing").hidden);
      if (!$("ll-singing").hidden && !buttons.size) setupFiles();
    };
    $("ll-local").ontoggle = () => {
      if (!$("ll-local").open) pause();
      else if (!buttons.size) setupFiles();
    };
    $("ll-mark-in").onclick = () => {
      const p = players.get(selected); if (!p) return;
      clearLoop(); mark = p.currentTime;
      $("ll-mark-in").textContent = mark.toFixed(1) + "秒から";
      $("ll-clear-loop").hidden = false;
      localStatus("終わりの位置で「ここまで」を押すと反復します。");
    };
    $("ll-mark-out").onclick = () => {
      const p = players.get(selected); if (!p) return;
      if (mark === null || p.currentTime < mark + .5) {
        localStatus("「ここから」を決めて、0.5秒以上先で「ここまで」を押してください。"); return;
      }
      end = p.currentTime; $("ll-mark-out").textContent = end.toFixed(1) + "秒まで";
      p.currentTime = mark; localStatus("この区間を繰り返します。");
    };
    $("ll-clear-loop").onclick = () => { clearLoop(); localStatus("反復を解除しました。"); };
    $("ll-use-band").onclick = () => {
      if (!band || !state.working) return;
      if (clean($("ll-link-url").value)) { message("別のリンクを入力中です。先に残すか、入力を取り消してください。"); return; }
      if (kind(state.working) === "song" && $("ll-song-kind").value === "song") $("ll-song-kind").value = "rock";
      $("ll-link-name").value ||= "Band Room · " + band.song;
      $("ll-link-url").value = band.url;
      $("ll-link-role").value = "reference";
      formChanged();
      message("曲と種類を確認して「この歌詞に残す」を押してください。");
    };
    for (const id of Object.values(fields)) $(id).oninput = formChanged;
    $("ll-link-form").onsubmit = saveLink;
    $("ll-clear-link").onclick = cancelDraft;
    $("ll-export-words").onclick = () => {
      const title = state.working.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 72);
      download((title || "lyrics") + ".txt", "\ufeff" + NB.body(state.working), "text/plain;charset=utf-8");
    };
    $("ll-studio-flow").onclick = () => {
      const out = $("ll-studio-message");
      try {
        if ($("ll-flow-save").disabled) throw new Error("読みと切れ目を確認してください。");
        const data = packet(state.working, flowTrial(state.working), flowTempo(), flowMeter());
        download("voice-" + data.fromLine + "-" + data.style + ".json", JSON.stringify(data, null, 2), "application/json");
        out.textContent = "この行の歌詞・読み・譜割りを保存しました。PCの歌声スタジオで使えます。";
      } catch (error) { out.textContent = error.message; }
    };
    window.addEventListener("pagehide", () => { pause(); });
    document.addEventListener?.("visibilitychange", () => { if (document.hidden) pause(); });
  }
  return { add, addBadge, songs, kind, packet, pause, filterShelf, bind, render, close, restore, editing };
})();
