// This module is loaded only by the file picker. Inputs, unit data and
// rendered samples stay out of position links and normal practice settings.
const element = name => document.getElementById("br-english-" + name);
const time = sec => Math.floor(sec / 60) + ":" + String(Math.floor(sec % 60)).padStart(2, "0");

export function createEnglishPanel({ use, clear, seek, busy }) {
  const status = element("status"), edit = element("edit"), forget = element("clear");
  const location = element("place"), example = element("example"), apply = element("apply");
  const whole = element("whole");
  const drafts = [];
  const boxes = [element("line1"), element("line2")];
  let worker, deadline, timer, song, active, job = 0, regions = [];
  const selected = () => regions[Number(location.value)];
  const lines = () => boxes.map(box => box.value.trim());
  function note(text) {
    status.textContent = text;
  }
  function cancel() {
    job++;
    clearTimeout(timer);
    clearTimeout(deadline);
  }
  function reset(message = "") {
    cancel();
    worker?.terminate();
    worker = null;
    regions = [];
    drafts.length = 0;
    location.replaceChildren();
    example.replaceChildren();
    forget.hidden = edit.hidden = true;
    boxes.forEach(box => { box.value = ""; });
    note(message);
    clear();
  }
  function enquire(action, params, ready) {
    if (!worker) return;
    cancel();
    const key = job;
    apply.disabled = whole.disabled = true;
    deadline = setTimeout(() => reset("処理がタイムアウトしました。ファイルを選び直してください。"), 30000);
    worker.onmessage = ({ data }) => {
      if (key !== job || data.job !== key) return;
      clearTimeout(deadline);
      if (data.error) {
        if (action === "open") reset(data.error);
        else {
          if (action === "whole") apply.disabled = whole.disabled = false;
          note(data.error);
        }
        return;
      }
      ready(data);
    };
    worker.postMessage({ job: key, action, ...params });
  }
  function count() {
    if (!selected() || !active) return;
    enquire("count", { id: Number(location.value), lyrics: lines() }, ({ counts }) => {
      apply.disabled = whole.disabled = false;
      note("前半 " + counts[0] + "音節、後半 " + counts[1] + "音節。" +
        (selected().whole ? "全編にはほかの区間の書き換えも反映します。" : "「この区間を合成」で聴けます。"));
    });
  }
  function useExample() {
    const row = selected()?.examples[Number(example.value)];
    if (!row) return;
    boxes.forEach((box, i) => { box.value = row[i]; });
    drafts[Number(location.value)] = lines();
    count();
  }
  function choose() {
    const region = selected();
    if (!region) return;
    element("first").textContent = "前半 " + region.counts[0] + "音";
    element("second").textContent = "後半 " + region.counts[1] + "音";
    example.replaceChildren(...region.examples.map((_, i) => new Option("例 " + (i + 1), String(i))));
    whole.hidden = !region.whole;
    const saved = drafts[Number(location.value)];
    if (saved) {
      boxes.forEach((box, i) => { box.value = saved[i]; });
      example.selectedIndex = region.examples.findIndex(row => row.every((v, i) => v === saved[i]));
      count();
    } else useExample();
  }
  function populate() {
    const options = [];
    regions.forEach((r, id) => {
      if (r.song === song) options.push(new Option(time(r.start) + " – " + time(r.end), String(id)));
    });
    const preferred = options[0]?.value;
    options.sort((a, b) => regions[a.value].start - regions[b.value].start);
    location.replaceChildren(...options);
    if (preferred != null) location.value = preferred;
    edit.hidden = !options.length;
    if (edit.hidden) {
      example.replaceChildren();
      boxes.forEach(box => { box.value = ""; });
      note("この曲の歌い替え区間はファイルにありません。");
    } else choose();
  }
  function setSong(id, enabled) {
    const changed = id !== song;
    if (!changed && active === enabled) return;
    song = id;
    active = enabled;
    if (!regions.length) return;
    cancel();
    if (changed) populate();
    else if (active) count();
  }
  function open(file) {
    reset();
    if (file.size > 16 * 1024 * 1024) return note("16 MB以内の歌い替え用ファイルを選んでください。");
    forget.hidden = false;
    note("発音と歌う位置を確認しています。");
    const failed = () => reset("歌い替えを準備できませんでした。もう一度ファイルを選んでください。");
    try {
      worker = new Worker(new URL("./english-worker.mjs?v=1", import.meta.url), { type: "module" });
      worker.onerror = worker.onmessageerror = failed;
      enquire("open", { file }, data => {
        regions = data.regions;
        populate();
      });
    } catch {
      failed();
    }
  }
  boxes.forEach(box => box.addEventListener("input", () => {
    cancel();
    drafts[Number(location.value)] = lines();
    example.selectedIndex = -1;
    apply.disabled = whole.disabled = true;
    timer = setTimeout(count, 170);
  }));
  example.addEventListener("change", useExample);
  location.addEventListener("change", choose);
  forget.addEventListener("click", () => {
    reset("このタブから歌い替えのデータを外しました。");
    element("open").focus();
  });
  element("seek").addEventListener("click", () => {
    if (active && selected() && !busy()) seek(selected().start);
  });
  function render(all) {
    if (!active || !selected()) return;
    if (busy()) return note("再生の準備が終わってからもう一度押してください。");
    const id = Number(location.value);
    drafts[id] = lines();
    note(all ? "全編を合成しています。" : "歌を合成しています。");
    const changes = drafts.map((row, i) => regions[i].song === song ? row : null);
    enquire(all ? "whole" : "sing", all ? { song, drafts: changes } : { id, lyrics: lines() }, ({ clip }) => {
      apply.disabled = whole.disabled = false;
      if (!active || song !== clip.song || busy()) return note("歌う位置を選び直してください。");
      const message = use(clip);
      if (!message) return note("曲の長さが合いません。この曲に対応するファイルを選んでください。");
      note(message + (all ? " 曲の最初から最後まで新しい歌詞で歌います。" :
        "　" + time(clip.start) + " – " + time(clip.end) + " の前後は録音の歌に戻ります。"));
    });
  }
  apply.addEventListener("click", () => render(false));
  whole.addEventListener("click", () => render(true));
  return { open, setSong };
}
