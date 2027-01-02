// 音や拍が動いている間だけ画面を点けておく。使えない端末や断られたときは何もしない。
const Awake = (() => {
  const wants = new Set();
  let lock = null, asking = false;
  async function ask() {
    if (lock || asking || !wants.size || document.hidden || !navigator.wakeLock) return;
    asking = true;
    try {
      const got = await navigator.wakeLock.request("screen");
      if (wants.size) {
        lock = got;
        got.addEventListener("release", () => { if (lock === got) lock = null; });
      } else got.release().catch(() => {});
    } catch { /* The screen follows the phone's own setting. */ }
    asking = false;
  }
  document.addEventListener?.("visibilitychange", () => { void ask(); });
  return {
    hold(who) { wants.add(who); void ask(); },
    free(who) {
      if (!wants.delete(who) || wants.size || !lock) return;
      const held = lock;
      lock = null;
      held.release().catch(() => {});
    },
  };
})();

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
        !Object.hasOwn(kinds, draft.kind)) throw new Error("本文と音源の種類を確認してください。");
    const next = NB.clone(item);
    next.result ||= {};
    if (next.result.singing != null && !collection(next)) throw new Error("この詩の音源の記録を読み込めません。");
    const set = next.result.singing ||= { version: 1, links: [], pages: [] };
    const duplicate = set.links.find(x => https(x?.url) === url);
    if (duplicate) throw new Error("この音源はすでにつないでいます。");
    set.kind = draft.kind;
    let page = set.pages.indexOf(text);
    if (page === -1) page = set.pages.push(text) - 1;
    set.links.unshift({ role: draft.role, name: clean(draft.name).slice(0, 72), url, page });
    if (new Blob([JSON.stringify([next.settings, next.result])]).size > 240000)
      throw new Error("前の形やリンクが多くなりました。先にバックアップを取り、新しい詩に分けてください。");
    return next;
  }
  function packet(item, trial, bpm, meter) {
    if (!Array.isArray(trial?.texts) || !trial.texts.length || trial.texts.length > 2 ||
        !Array.isArray(trial.readings) || trial.readings.length !== trial.texts.length ||
        !trial.readings.every(x => typeof x === "string") || !Number.isInteger(trial.at) || trial.at < 0 ||
        !samePassage(trial, flowLines(item)))
      throw new Error("本文から歌うところを選び直してください。");
    if (!Number.isFinite(bpm) || bpm < 30 || bpm > 300 || !Object.hasOwn(LyricFlow.styles, trial.style))
      throw new Error("速さと言葉のはめ方を確認してください。");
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
      throw new Error("音が近すぎます。速さを下げるか、行を分けてください。");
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
    setTimeout(() => URL.revokeObjectURL(url), 120000);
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
      const rows = isAway(item) ? [] : songs(item);
      if (band && rows.some(x => forBand(x.href, band))) matching.add(item);
      return rows.length > 0;
    });
    const hint = $("ll-band-hint");
    hint.hidden = !band;
    if (band) hint.textContent = "Band Roomの " + band.name + (matching.size ?
      "　つないだ詩 " + matching.size + "篇" :
      "　つないだ詩はまだありません。詩を開いて「歌う」→「録音や伴奏のリンクをつなぐ」でつなげます。");
    root.hidden = !all.length;
    root.replaceChildren();
    const groups = { all: "すべて", singing: "♪ 音源あり" };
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
  function addBadge(title, item) {
    if (!songs(item).length) return;
    const tag = node("span", " ♪", "ll-song-tag");
    tag.setAttribute("aria-label", "音源あり");
    tag.setAttribute("role", "img");
    title.append(tag);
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
    // Another edit on the same page stays in the draft.
    markDirty();
  }
  async function saveLink(event) {
    event.preventDefault();
    if (!state.working || state.editing || state.busy) { message("同期が終わったら、もう一度押してください。"); return; }
    formChanged();
    try {
      const next = add(state.working, draft), entered = draft;
      draft = null;
      const saved = await commitItem(next, "この詩に音源をつなぎました");
      if (state.working?.id !== next.id) return;
      if (!saved && state.otherTab) {
        draft = entered; fill(state.working); markDirty();
        message("別の画面に新しい形があります。画面の上の「こちらを別の詩として残す」で、入力ごと残せます。");
      }
      else if (saved && !editing(next.id)) { $("ll-link-take").open = false; message(""); window.scrollTo({ top: 0 }); }
      else if (saved) message("リンクをつなぎました。次の入力は書きかけです。");
      else message("端末に保存できませんでした。画面を閉じずにバックアップを取ってください。");
    } catch (error) { message(error.message); }
  }

  // Only blob URLs chosen here reach a media element. Reference links never autoplay.
  const files = new Map(), players = new Map(), buttons = new Map(), names = new Map();
  const voices = { guide: "お手本の歌", backing: "伴奏", me: "自分の録音" };
  let owner = "", selected = "", mark = null, end = null, frame = null;
  const current = () => players.get(selected);
  const playing = () => { const p = current(); return Boolean(p && !p.paused && !p.ended); };
  const clockOf = s => Number.isFinite(s) ? Math.floor(s / 60) + ":" + String(Math.floor(s % 60)).padStart(2, "0") : "–:––";
  function localStatus(text) { $("ll-local-message").textContent = text; }
  // 今どの曲か、いつも見せる。2つ以上あるときは、どれを聴いているかも。
  function showPlayer() {
    const some = players.size > 0;
    $("ll-listening").hidden = !some;
    $("ll-pick-song").hidden = $("ll-pick-help").hidden = some;
    $("ll-song-name").textContent = selected ? (players.size > 1 ? voices[selected] + "　" : "") + names.get(selected) : "";
  }
  function pause() {
    for (const p of players.values()) if (!p.paused) p.pause();
  }
  function showTime() {
    const p = current(), seek = $("ll-seek"), length = p && Number.isFinite(p.duration) ? p.duration : 0;
    const at = p?.currentTime || 0;
    seek.disabled = !length;
    seek.max = String(length || 1);
    seek.value = String(at);
    const clock = clockOf(at) + " / " + clockOf(length || NaN);
    if ($("ll-clock").textContent !== clock) {
      $("ll-clock").textContent = clock;
      seek.setAttribute("aria-valuetext", clock);
    }
    const part = value => (length && value !== null ? 100 * Math.min(1, value / length) : 0) + "%";
    seek.style.setProperty("--done", part(at));
    seek.style.setProperty("--from", part(end === null ? null : mark));
    seek.style.setProperty("--to", part(end));
  }
  // 再生中だけ動く。くり返しの終わりは、画面を描くたびに見る（timeupdate だけだと約0.2秒行き過ぎる）。
  function follow() {
    frame = null;
    if (!playing()) return;
    const p = current();
    if (end !== null && p.currentTime >= end) p.currentTime = mark;
    showTime();
    frame = requestAnimationFrame(follow);
  }
  function refresh() {
    const on = playing();
    $("ll-play").setAttribute("aria-label", on ? "止める" : "再生");
    $("ll-play").dataset.on = $("ll-singing").dataset.playing = on ? "1" : "";
    if (on) Awake.hold("song"); else Awake.free("song");
    if (on && frame === null) frame = requestAnimationFrame(follow);
    showTime();
  }
  function playOrPause() {
    const p = current();
    if (!p) return;
    if (!p.paused) { p.pause(); return; }
    p.play().catch(() => { if (current() === p) localStatus("再生できませんでした。もう一度押してください。"); });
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
      players.delete(role);
      p.pause(); p.removeAttribute("src"); p.load(); p.remove();
    }
    if (files.has(role)) { URL.revokeObjectURL(files.get(role)); files.delete(role); }
  }
  function showSlots(open) {
    $("ll-local-slots").hidden = !open;
    $("ll-more-takes").setAttribute("aria-expanded", String(open));
  }
  function close() {
    for (const role of slots) release(role);
    owner = selected = "";
    buttons.clear(); clearLoop(); localStatus(""); message("");
    $("ll-local-slots").replaceChildren();
    showSlots(false);
    $("ll-lyric-window").textContent = "";
    showPlayer();
    $("ll-link-take").open = false;
    refresh();
  }
  function select(role) {
    const next = players.get(role);
    if (!next || selected === role) return;
    const play = playing(), time = current()?.currentTime || 0;
    pause();
    selected = role;
    for (const [key, btn] of buttons) pressed(btn, key === role);
    showPlayer();
    const seek = () => {
      if (selected !== role || players.get(role) !== next) return;
      const short = Number.isFinite(next.duration) && time >= next.duration;
      if (Number.isFinite(next.duration) && mark !== null && (mark >= next.duration || end > next.duration)) clearLoop();
      next.currentTime = short ? 0 : time;
      if (short) localStatus(voices[role] + "は短いので、最初に戻りました。");
      refresh();
    };
    if (next.readyState) seek();
    else next.addEventListener("loadedmetadata", seek, { once: true });
    if (play) next.play().catch(() => {
      if (selected === role && players.get(role) === next) localStatus("▶ で続きを再生してください。");
    });
    refresh();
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
    p.preload = "metadata";
    p.onplay = () => {
      if (current() !== p) { p.pause(); return; }
      stopFlowPreview(); localStatus(""); refresh();
    };
    p.onpause = p.onseeked = p.ondurationchange = () => { if (current() === p) refresh(); };
    p.ontimeupdate = () => {
      if (current() !== p) return;
      if (end !== null && p.currentTime >= end && !p.paused) p.currentTime = mark;
      if (frame === null) showTime();
    };
    p.onended = () => {
      if (current() !== p) return;
      if (end === null || document.hidden || $("ll-player").hidden) { refresh(); return; }
      p.currentTime = mark;
      p.play().catch(() => { if (current() === p) localStatus("▶ でくり返しを再開できます。"); });
    };
    p.onerror = () => {
      if (players.get(role) !== p) return;
      release(role);
      const b = buttons.get(role);
      b.textContent = voices[role] + "を足す"; pressed(b, false);
      const rest = [...players.keys()][0];
      if (selected === role) { selected = ""; clearLoop(); if (rest) select(rest); }
      showPlayer();
      localStatus("この曲は再生できませんでした。別のファイルを選んでください。");
      refresh();
    };
    files.set(role, URL.createObjectURL(file));
    p.src = files.get(role);
    $("ll-local-audio").append(p);
    buttons.get(role).textContent = voices[role];
    names.set(role, file.name.slice(0, 60));
    localStatus("");
    select(role);
  }
  // 最初の1曲は伴奏の場所に入る。お手本の歌や自分の録音を足すと、同じ位置のまま切り替えられる。
  function setupFiles() {
    const box = $("ll-local-slots");
    box.replaceChildren();
    const pickers = new Map();
    for (const role of slots) {
      const input = node("input"); input.type = "file"; input.hidden = true;
      input.accept = "audio/*,.mp3,.wav,.m4a";
      input.onchange = () => { openFile(role, input.files?.[0]); input.value = ""; };
      const b = makeButton(voices[role] + "を足す", () => players.has(role) ? select(role) : input.click());
      pressed(b, false);
      box.append(b, input); buttons.set(role, b); pickers.set(role, input);
    }
    $("ll-change-song").onclick = () => pickers.get(selected || "backing").click();
    $("ll-pick-song").onclick = () => pickers.get("backing").click();
  }
  function setMode(mode) {
    state.singMode = mode;
    const song = mode === "song";
    pressed($("ll-mode-song"), song); pressed($("ll-mode-beat"), !song);
    $("ll-sing-song").hidden = !song; $("ll-flow").hidden = song;
    if (song) stopFlowPreview(); else pause();
    showFoot();
  }
  function render(item) {
    if (owner !== item.id) {
      close();
      if (draft && draft.id !== item.id) draft = null;
      owner = item.id;
      if (editing(owner)) $("ll-link-take").open = true;
    }
    if (!canSing(item)) return;
    if (!buttons.size) setupFiles();
    if ($("ll-lyric-window").textContent !== NB.body(item)) $("ll-lyric-window").textContent = NB.body(item);
    const rows = songs(item);
    const links = $("ll-sing-links");
    links.replaceChildren();
    links.hidden = !rows.length;
    for (const row of rows) {
      const box = node("div", null, "ll-recording");
      const a = node("a");
      a.href = row.href; a.target = "_blank"; a.rel = "noopener noreferrer";
      a.onclick = () => { pause(); stopFlowPreview(); };
      a.append(node("span", roles[row.role], "ll-recording-role"), node("span", row.name), node("span", "↗"));
      box.append(a);
      if (row.text != null && row.text !== NB.body(item)) {
        const old = node("details");
        old.append(node("summary", "つないだ時の歌詞を見る"), node("pre", row.text));
        box.append(old);
      }
      links.append(box);
    }
    fill(item);
  }
  function bind() {
    for (const [id, opts] of [["ll-song-kind", kinds], ["ll-link-role", roles]]) {
      for (const [value, label] of Object.entries(opts)) {
        const option = node("option", label); option.value = value; $(id).append(option);
      }
    }
    $("ll-open-singing").onclick = () => showWork("sing");
    $("ll-mode-song").onclick = () => setMode("song");
    $("ll-mode-beat").onclick = () => setMode("beat");
    $("ll-play").onclick = playOrPause;
    $("ll-seek").oninput = () => { const p = current(); if (p) { p.currentTime = Number($("ll-seek").value) || 0; showTime(); } };
    $("ll-more-takes").onclick = () => showSlots($("ll-local-slots").hidden);
    $("ll-mark-in").onclick = () => {
      const p = current(); if (!p) return;
      // 決まっているくり返しは変えず、頭へ戻る。決め直すときは「やめる」から。
      if (end !== null) { p.currentTime = mark; showTime(); return; }
      clearLoop(); mark = p.currentTime;
      $("ll-mark-in").textContent = clockOf(mark) + " から";
      $("ll-clear-loop").hidden = false;
      localStatus("くり返したい所の終わりで「ここまで」を押してください。");
      showTime();
    };
    $("ll-mark-out").onclick = () => {
      const p = current(); if (!p) return;
      if (end !== null) { localStatus("くり返す所を変えるときは、「やめる」を押してから決めます。"); return; }
      if (mark === null || p.currentTime < mark + .5) {
        localStatus("先に「ここから」を押し、少し進んでから「ここまで」を押してください。"); return;
      }
      end = p.currentTime; $("ll-mark-out").textContent = clockOf(end) + " まで";
      p.currentTime = mark; localStatus("この間をくり返します。"); showTime();
    };
    $("ll-clear-loop").onclick = () => { clearLoop(); localStatus("くり返しをやめました。"); showTime(); };
    $("ll-use-band").onclick = () => {
      if (!band || !state.working) return;
      if (clean($("ll-link-url").value)) { message("別のリンクを入力中です。先につなぐか、入力を消してください。"); return; }
      if (kind(state.working) === "song" && $("ll-song-kind").value === "song") $("ll-song-kind").value = "rock";
      $("ll-link-name").value ||= "Band Room · " + band.song;
      $("ll-link-url").value = band.url;
      $("ll-link-role").value = "reference";
      formChanged();
      message("曲と種類を見て、「この詩につなぐ」を押してください。");
    };
    for (const id of Object.values(fields)) $(id).oninput = formChanged;
    $("ll-link-form").onsubmit = saveLink;
    $("ll-clear-link").onclick = cancelDraft;
    $("ll-export-words").onclick = () => {
      const title = state.working.title.replace(/[\\/:*?"<>|\x00-\x1f]/g, "_").slice(0, 72);
      download((title || "lyrics") + ".txt", "\ufeff" + NB.body(state.working), "text/plain;charset=utf-8");
      status("文字ファイルを書き出しました"); said($("ll-export-words"), "書き出しました");
    };
    $("ll-studio-flow").onclick = () => {
      const out = $("ll-studio-message");
      try {
        if ($("ll-flow-save").disabled) throw new Error("読みがなと切れ目を確認してください。");
        const data = packet(state.working, flowTrial(state.working), flowTempo(), flowMeter());
        download("voice-" + data.fromLine + "-" + data.style + ".json", JSON.stringify(data, null, 2), "application/json");
        out.textContent = "この行の歌詞・読み・はめ方を書き出しました。PCの歌声スタジオで使えます。";
      } catch (error) { out.textContent = error.message; }
    };
    window.addEventListener("pagehide", () => { pause(); });
    document.addEventListener?.("visibilitychange", () => { if (document.hidden) pause(); });
  }
  return { add, addBadge, songs, kind, packet, pause, filterShelf, bind, render, close, restore, editing, setMode };
})();
