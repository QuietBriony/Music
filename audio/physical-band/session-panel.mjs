import { catalog } from "./session-source.mjs?v=6";
import { parts, versions, openPack, localPack } from "./session-media.mjs?v=5";
import { createPlayer } from "./session-player.mjs?v=7";
import { freshMix, audible } from "./session-mixer.mjs?v=5";
import { duration, styles } from "./session-score.mjs?v=4";

const labels = { drums: "ドラム", bass: "ベース", guitar: "ギター", voice: "歌" };
const versionsText = {
  original: "原曲　分離前のライブ録音",
  master: "リマスター　低域と輪郭を調整",
  hybrid: "ハイブリッド　打音とベースの倍音を補強",
  ai: "AI再現　パート別に再合成",
  mix: "自分のミックス",
};
const clock = (t) => Math.floor(t / 60) + ":" + String(Math.floor(t % 60)).padStart(2, "0");
const press = (button, yes) => button.setAttribute("aria-pressed", String(yes));
const partName = (k, key) => labels[k] + "の" + key;
function control(tag, name, text = "") {
  const x = document.createElement(tag);
  x.setAttribute("aria-label", name);
  x.textContent = text;
  if (tag === "button") x.type = "button";
  return x;
}
const emit = (name, detail) => window.dispatchEvent(new CustomEvent("band-room:" + name, { detail }));

export async function mountSession(slot) {
  const byId = (id) => document.getElementById(id);
  const el = (id) => byId("session-" + id);
  slot.replaceChildren(byId("br-stage-template").content.cloneNode(true));
  const panel = byId("br-stage");
  panel.hidden = false;
  byId("br-subtitle").textContent = "ARCB · 4つの音と新曲";
  byId("br-boot-status").textContent = "release v486 · 4つの音";
  const query = new URLSearchParams(location.search);
  const selector = el("song"),
    play = el("play"),
    seek = el("seek"),
    info = el("info");
  const rowButtons = [...el("versions").querySelectorAll("button")];
  const basis = (id) => catalog.find((s) => s.id === id);
  const selected = basis(query.get("song") || query.get("songId")) || basis("under-the-moon");
  let shared = selected;
  let pack = new Map(),
    stored = false,
    usePack = true,
    sketch = null,
    pending = false,
    saving = false;
  let ctx,
    player,
    mix,
    point = 0,
    loop = null,
    lastMessage = "",
    dragging = false,
    frame = 0;
  let partsUI = {},
    song = selected;
  let status = "idle";
  const personal = () => !!(song.privateSong || song.score);
  const paired = () => personal() && song.paired;
  const switches = el("take").parentElement;
  const sourceName = (src) => {
    if (paired()) return src === "ai" ? "磨き版" : "B";
    return src === "ai" ? "再合成" : "録音";
  };
  // Only the audible players count. Solo, room, delay and fader settings
  // survive each comparison, even while repeating the same twelve seconds.
  function soundNow() {
    if (mix.view !== "mix") return mix.view;
    const selected = new Set(song.parts.filter((k) => audible(mix, k)).map((k) => mix.parts[k].source));
    if (!selected.size) return "silent";
    return selected.size > 1 ? "both" : selected.values().next().value;
  }
  const current = () => player?.now() ?? point;
  function modeText() {
    if (paired()) {
      const sound = soundNow();
      if (sound === "silent") return "全員を消音中";
      const who = mix.solo === "rhythm" ? "ドラム＋ベース" : mix.solo ? labels[mix.solo] + "だけ" : "";
      const which = sound === "both" ? "Bと磨き版" : sourceName(sound);
      return who ? who + "　" + which : which;
    }
    if (personal() && mix.view === "ai") return "3人の伴奏";
    if (mix.view === "mix" && mix.solo) {
      const who = mix.solo === "rhythm" ? "ドラム＋ベース" : labels[mix.solo] + "だけ";
      if (personal()) return who;
      const src = new Set(song.parts.filter((k) => audible(mix, k)).map((k) => mix.parts[k].source));
      return who + "　" + (src.size > 1 ? "録音と再合成" : src.has("ai") ? "再合成" : "録音");
    }
    return versionsText[mix.view];
  }

  let exportUrl = "",
    revision = 0,
    rendering = false;
  const wave = el("wav"),
    download = el("download");
  function waveStatus(message = "") {
    el("output").hidden = !song.score;
    if (!song.score) return;
    wave.disabled = rendering || !player?.canExport;
    download.hidden = !exportUrl;
    wave.hidden = !!exportUrl;
    el("wav-status").textContent =
      message ||
      (rendering
        ? "WAVを作成中…"
        : exportUrl
          ? "保存前に設定を変えると作り直せます。"
          : player?.canExport
            ? "全編の伴奏にパートとエフェクトの設定が反映されます。"
            : "一度再生すると、伴奏を保存できます。");
  }
  function clearWave() {
    revision++;
    if (exportUrl) URL.revokeObjectURL(exportUrl);
    download.removeAttribute("href");
    exportUrl = "";
    waveStatus();
  }
  wave.addEventListener("click", async () => {
    if (rendering || !player?.canExport || !song.score) return;
    const id = revision;
    rendering = true;
    waveStatus();
    let message = "";
    try {
      const blob = await player.backing();
      if (revision !== id) return;
      exportUrl = URL.createObjectURL(blob);
      download.href = exportUrl;
      const s = song.score;
      download.download =
        [
          "ARCB",
          song.basis,
          s.style,
          el("key").querySelector('[value="' + s.root + '"]').textContent,
          s.bpm,
          s.variation,
          !paired() || soundNow() === "take" ? "B" : soundNow() === "ai" ? "B-touch" : "B-mix",
        ].join("-") + ".wav";
    } catch {
      if (revision === id) message = "WAVを作れませんでした。消音と端末の空き容量を確認してください。";
    } finally {
      rendering = false;
      waveStatus(message);
    }
  });
  function list() {
    const coll = catalog.map((s) => (usePack && pack.has(s.id) ? pack.get(s.id) : s));
    if (usePack) for (const value of pack.values()) if (value.privateSong) coll.push(value);
    if (sketch) coll.push(sketch);
    selector.replaceChildren();
    for (const s of coll) {
      const op = new Option((s.score ? "作った曲　" : s.privateSong ? "新曲　" : "") + s.title, s.id);
      selector.add(op);
    }
    selector.value = song.id;
  }
  function drawTime(at) {
    if (!dragging) seek.value = String(at);
    const t = dragging ? Number(seek.value) : at;
    seek.style.setProperty("--played", (100 * t) / song.seconds + "%");
    el("time").textContent = clock(t);
    seek.setAttribute("aria-valuetext", clock(t));
  }
  function tick() {
    drawTime(current());
    if (offscreen) updateDock();
    if (status === "playing") frame = requestAnimationFrame(tick);
  }
  function description() {
    const msg =
      lastMessage ||
      (status === "loading"
        ? song.score
          ? "演奏を組み立てています…"
          : "パートを準備しています…"
        : status === "ended"
          ? "演奏が終わりました。"
          : modeText());
    if (info.textContent !== msg) info.textContent = msg;
    info.classList.toggle("is-error", status === "error");
  }
  function notify(event) {
    status = event.state;
    point = event.position;
    loop = event.loop;
    lastMessage = event.text;
    play.textContent =
      { playing: "Ⅱ 一時停止", loading: "中止", paused: "▶ 再開", ended: "▶ もう一度" }[status] || "▶ 再生";
    if (status === "paused" && point === 0) play.textContent = "▶ 再生";
    press(el("repeat"), !!loop);
    el("repeat").textContent = loop ? clock(loop.start) + " 反復中" : "12秒反復";
    updateDock();
    cancelAnimationFrame(frame);
    tick();
    description();
    waveStatus();
  }
  let offscreen = false;
  function updateDock() {
    el("dock").hidden = !offscreen || (status !== "loading" && status !== "playing");
    if (el("dock").hidden) return;
    if (el("pause").textContent !== play.textContent) el("pause").textContent = play.textContent;
    const t = "↑ " + clock(current()) + "　" + (mix.view === "mix" ? "ミックス" : "再生位置");
    if (el("up").textContent !== t) el("up").textContent = t;
  }
  function toDeck() {
    panel.scrollIntoView({ block: "start" });
  }
  if (window.IntersectionObserver)
    new IntersectionObserver((entries) => {
      offscreen = !entries[0].isIntersecting;
      updateDock();
    }).observe(play);
  el("pause").addEventListener("click", () => play.click());
  el("up").addEventListener("click", toDeck);
  el("ready").addEventListener("click", () => {
    toDeck();
    selector.focus({ preventScroll: true });
  });
  function ensurePlayer() {
    if (!ctx) {
      const Audio = window.AudioContext || window.webkitAudioContext;
      if (!Audio || !(window.OfflineAudioContext || window.webkitOfflineAudioContext)) {
        info.textContent = "このブラウザでは音声を処理できません。Safari または Chrome でお試しください。";
        return null;
      }
      try {
        ctx = new Audio({ latencyHint: "playback" });
      } catch {
        info.textContent = "音声を開始できませんでした。ブラウザを開き直してください。";
        return null;
      }
      ctx.addEventListener("statechange", () => {
        if ((ctx.state === "interrupted" || ctx.state === "suspended") && player?.state === "playing")
          player.pause();
      });
    }
    if (!player) {
      const startAt = point;
      player = createPlayer({ song, mix, context: ctx, notify });
      if (startAt > 0) player.seek(startAt);
    }
    return player;
  }
  function jump(t) {
    if (!Number.isFinite(t)) return;
    if (player) player.seek(t);
    else {
      point = Math.max(0, Math.min(song.seconds, t));
      drawTime(point);
    }
  }
  function change(fn) {
    if (fn) {
      fn();
      mix.view = "mix";
    }
    for (const btn of rowButtons) press(btn, btn.dataset.version === mix.view);
    press(el("mix"), mix.view === "mix");
    for (const [key, row] of Object.entries(partsUI)) {
      const p = mix.parts[key];
      press(row.take, p.source === "take");
      press(row.ai, p.source === "ai");
      press(row.mute, p.muted && !audible(mix, key));
      press(row.solo, mix.solo === key);
      row.volume.value = p.db;
      row.value.textContent = (p.db > 0 ? "+" : "") + p.db + " dB";
      row.box.classList.toggle("quiet", !audible(mix, key));
    }
    for (const key of ["room", "dub"]) {
      el(key).value = Math.round(mix[key] * 100);
      el((key === "dub" ? "echo" : key) + "-value").textContent = el(key).value + "%";
    }
    el("percent").textContent = el("volume").value + "%";
    press(el("rhythm"), mix.view === "mix" && mix.solo === "rhythm");
    const target = mix.solo ? "ソロを" : "全員を";
    for (const src of ["take", "ai"]) {
      el(src).textContent = target + sourceName(src) + "に";
      if (paired()) press(el(src), soundNow() === src);
      else el(src).removeAttribute("aria-pressed");
    }
    press(el("minus"), !!mix.parts.voice?.muted && !audible(mix, "voice"));
    player?.set(mix);
    description();
    clearWave();
  }
  function rows() {
    const all = el("parts");
    all.replaceChildren();
    partsUI = {};
    for (const k of song.parts) {
      const box = document.createElement("div");
      box.className = "session-part";
      box.dataset.part = k;
      const name = document.createElement("strong");
      name.textContent = labels[k];
      const make = (key, title, action) => {
        const btn = control("button", partName(k, title), title);
        btn.dataset.control = key;
        btn.addEventListener("click", () => change(action));
        return btn;
      };
      const take = make("take", sourceName("take"), () => {
        mix.parts[k].source = "take";
      });
      const ai = make("ai", sourceName("ai"), () => {
        mix.parts[k].source = "ai";
      });
      const mute = make("mute", "消音", () => {
        if (mix.solo && audible(mix, k)) {
          mix.parts[k].muted = true;
          mix.solo = mix.solo === "rhythm" ? (k === "bass" ? "drums" : "bass") : "";
        } else mix.parts[k].muted = !mix.parts[k].muted;
      });
      const solo = make("solo", "ソロ", () => {
        mix.solo = mix.solo === k ? "" : k;
      });
      const volume = control("input", partName(k, "音量"));
      Object.assign(volume, { type: "range", min: "-18", max: "6", step: ".5", value: "0" });
      volume.addEventListener("input", () =>
        change(() => {
          mix.parts[k].db = Number(volume.value);
        }),
      );
      const value = document.createElement("span");
      value.className = "session-db";
      box.append(name);
      if (!personal() || paired()) box.append(take, ai);
      box.append(mute, solo, volume, value);
      all.append(box);
      partsUI[k] = { box, take, ai, mute, solo, volume, value };
    }
  }
  function select(s, at = 0, initial = false) {
    player?.close();
    player = null;
    dragging = false;
    song = s;
    if (song.score) {
      shared = basis(song.basis);
      for (const [key, val] of Object.entries(song.score))
        el(key === "root" ? "key" : key).value = String(val);
    } else if (!personal()) shared = basis(song.id);
    mix = freshMix(song);
    mix.volume = Number(el("volume").value) / 100;
    if (initial && versions.includes(query.get("sound")) && !personal()) mix.view = query.get("sound");
    selector.value = song.id;
    seek.max = String(song.seconds);
    el("length").textContent = clock(Math.round(song.seconds));
    el("source").textContent =
      (song.audio
        ? "手元の制作版 " + song.edition + (song.privateSong && song.edition === "03" ? " · B" : "")
        : song.score
          ? "新曲 · B · " + song.score.variation + " 番"
          : "端末で再合成") +
      "　/　" +
      song.bpm +
      " BPM";
    el("versions").hidden = personal();
    el("take").hidden = el("ai").hidden = personal() && !paired();
    if (paired()) el("versions").after(switches);
    else el("parts").before(switches);
    el("minus").hidden = !mix.parts.voice;
    el("jump").textContent = clock(song.cue) + " へ";
    el("hint").textContent = paired()
      ? "同じフレーズのまま、パートごとにBと磨き版を切り替えられます。"
      : personal()
        ? "2人のリズムを聴いてから、ギターを重ねられます。"
        : "2人だけで録音と再合成を比較できます。もう一度押すと元のミックスに戻ります。";
    el("influence").textContent =
      shared.title + " の打点と音色をもとに、Bの押し引きで演奏します。番号でフレーズが変わります。";
    panel.classList.toggle("personal", personal() && !paired());
    document.documentElement.toggleAttribute("data-br-private-song", personal());
    rows();
    notify({ state: "idle", position: at, loop: null, text: "" });
    change();
    emit("selection", { band: "tabasco", song: shared.id, mode: "stage" });
    if (!initial) {
      const url = new URL("band-room.html", location.href);
      url.search = new URLSearchParams({ band: "tabasco", song: shared.id, mode: "stage" });
      history.replaceState(history.state, "", url);
    }
  }
  function choose(id) {
    return (usePack && pack.get(id)) || (sketch?.id === id && sketch) || basis(id) || shared;
  }
  function recall() {
    const id = song.id,
      at = current();
    list();
    const choice = choose(id);
    if (choice !== song) {
      const same = choice.id === id && choice.parts.length === song.parts.length;
      const previous = mix;
      select(choice, same ? at : 0, same);
      if (same) {
        mix = previous;
        // Earlier editions have no B comparison lanes. A leftover solo on
        // one of those lanes would otherwise be silent after switching files.
        if (personal() && !paired()) {
          for (const part of Object.values(mix.parts)) part.source = "ai";
        }
        change();
      }
    }
    const picks = el("picks");
    picks.replaceChildren();
    if (usePack) {
      for (const entry of pack.values()) {
        if (!entry.paired || !entry.privateSong) continue;
        const btn = control("button", entry.title + "を選んで聴き比べる", entry.title);
        btn.addEventListener("click", () => {
          if (pending || !usePack || pack.get(entry.id) !== entry) return;
          if (song !== entry) {
            el("sketch").hidden = true;
            el("write").setAttribute("aria-expanded", "false");
            select(entry);
          }
          toDeck();
          play.focus({ preventScroll: true });
        });
        picks.append(btn);
      }
    }
    picks.hidden = !picks.childElementCount;
    el("ready").hidden = !pack.size;
    el("remove").hidden = !pack.size && !earlierFile;
    el("remember").checked = stored;
    el("use-pack").hidden = !pack.size;
    el("use-pack").textContent = usePack ? "端末の軽量版に戻す" : "手元の制作版を使う";
    el("pack-link").textContent = pack.size && usePack ? "制作版 " + pack.size + "曲" : "手元の音源";
  }
  function lockFile(value) {
    pending = value;
    for (const id of ["file", "remove", "remember", "use-pack"]) el(id).disabled = value;
    for (const btn of el("picks").children) btn.disabled = value;
    play.disabled = value;
  }
  function packStatus(text) {
    el("pack-status").textContent = text;
  }
  async function readFile(file, remember, restoring = false) {
    lockFile(true);
    try {
      const songs = await openPack(file, catalog, (p) =>
        packStatus("読み込み中　" + Math.round(p * 100) + "%"),
      );
      let failed = false;
      if (!restoring) {
        if (remember) {
          try {
            packStatus("このブラウザに保存しています…");
            await localPack("put", file);
            stored = true;
            earlierFile = false;
          } catch {
            failed = true;
            earlierFile = stored || earlierFile;
            stored = false;
          }
        } else stored = false;
      } else stored = true;
      activeFile = file;
      pack = songs;
      usePack = true;
      recall();
      packStatus(
        pack.size +
          "曲を読み込みました。" +
          (earlierFile
            ? "今回はこのタブで使えます。前のファイルは保存されたままです。"
            : failed
              ? "保存できなかったので今回はこのタブだけで使えます。"
              : stored
                ? "次回もこのブラウザで使えます。"
                : "このタブだけで使えます。"),
      );
    } catch {
      if (restoring) {
        earlierFile = true;
        el("remove").hidden = false;
      }
      packStatus("読み込めませんでした。ダウンロード済みの .brmix を選んでください。");
    } finally {
      lockFile(false);
    }
  }
  let activeFile = null,
    earlierFile = false;
  el("file").addEventListener("change", async (e) => {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file || pending) return;
    if (player) player.pause();
    await readFile(file, el("remember").checked);
  });
  el("remember").addEventListener("change", async () => {
    if (!activeFile || pending || saving) return;
    saving = true;
    lockFile(true);
    try {
      const save = el("remember").checked;
      if (save) {
        packStatus("このブラウザに保存しています…");
        await localPack("put", activeFile);
      } else await localPack("delete");
      stored = save;
      earlierFile = false;
      packStatus(save ? "このブラウザに保存しました。" : "保存を解除しました。このタブだけで使えます。");
    } catch {
      el("remember").checked = stored;
      packStatus("保存設定を変更できませんでした。端末の容量を確認してください。");
    } finally {
      saving = false;
      lockFile(false);
    }
  });
  el("remove").addEventListener("click", async () => {
    lockFile(true);
    try {
      if (stored || earlierFile) await localPack("delete");
      earlierFile = false;
      stored = false;
      activeFile = null;
      pack.clear();
      recall();
      packStatus("このブラウザから外しました。元のファイルは残っています。");
    } catch {
      packStatus("保存の解除ができませんでした。");
    } finally {
      lockFile(false);
    }
  });
  el("use-pack").addEventListener("click", () => {
    usePack = !usePack;
    recall();
  });
  el("pack-link").addEventListener("click", () => {
    el("install").open = true;
    el("install").scrollIntoView({ block: "center" });
  });
  selector.addEventListener("change", () => {
    el("sketch").hidden = true;
    el("write").setAttribute("aria-expanded", "false");
    select(choose(selector.value));
  });
  el("write").addEventListener("click", () => {
    el("sketch").hidden = !el("sketch").hidden;
    el("write").setAttribute("aria-expanded", String(!el("sketch").hidden));
  });
  el("style").addEventListener("change", () => {
    el("bpm").value = styles[el("style").value].bpm;
  });
  el("compose").addEventListener("click", () => {
    if (!el("bpm").reportValidity() || !el("variation").reportValidity()) return;
    const score = {
      style: el("style").value,
      bpm: Number(el("bpm").value),
      root: Number(el("key").value),
      variation: Number(el("variation").value),
    };
    const title =
      styles[score.style].title + "　" + el("key").selectedOptions[0].text + " · " + score.variation;
    sketch = {
      id: "sketch",
      paired: true,
      score,
      basis: shared.id,
      bpm: score.bpm,
      parts,
      title,
      seconds: duration(score.bpm),
      cue: Math.floor((8 * 240) / score.bpm),
    };
    list();
    select(sketch);
    el("write").click();
  });
  play.addEventListener("click", () => {
    if (!pending) ensurePlayer()?.toggle();
  });
  seek.addEventListener("input", () => {
    dragging = true;
    drawTime(Number(seek.value));
  });
  seek.addEventListener("change", () => {
    dragging = false;
    jump(Number(seek.value));
  });
  seek.addEventListener("pointercancel", () => {
    dragging = false;
    drawTime(current());
  });
  el("home").addEventListener("click", () => jump(0));
  el("jump").addEventListener("click", () => jump(song.cue));
  el("repeat").addEventListener("click", () => ensurePlayer()?.repeat());
  el("volume").addEventListener("input", () => {
    mix.volume = Number(el("volume").value) / 100;
    change();
  });
  rowButtons.forEach((btn) =>
    btn.addEventListener("click", () => {
      mix.view = btn.dataset.version;
      change();
    }),
  );
  el("mix").addEventListener("click", () => {
    mix.view = "mix";
    change();
  });
  el("rhythm").addEventListener("click", () =>
    change(() => {
      mix.solo = mix.view === "mix" && mix.solo === "rhythm" ? "" : "rhythm";
    }),
  );
  el("minus").addEventListener("click", () =>
    change(() => {
      mix.parts.voice.muted = mix.solo === "voice" || !mix.parts.voice.muted;
      mix.solo = "";
    }),
  );
  for (const src of ["take", "ai"])
    el(src).addEventListener("click", () =>
      change(() => {
        for (const k of song.parts) if (!mix.solo || audible(mix, k)) mix.parts[k].source = src;
      }),
    );
  for (const key of ["room", "dub"])
    el(key).addEventListener("input", () =>
      change(() => {
        mix[key] = Number(el(key).value) / 100;
      }),
    );
  el("reset").addEventListener("click", () => {
    const volume = mix.volume;
    mix = freshMix(song);
    mix.volume = volume;
    change();
  });
  el("text").addEventListener("input", () => {
    el("copied").textContent = "";
  });
  el("mark").addEventListener("click", () => {
    el("copied").textContent = "";
    const lines = [song.title + "　" + clock(current()) + "　" + modeText(), el("source").textContent];
    if (song.score) lines.push("打点の参考　" + shared.title);
    if (mix.view === "mix") {
      for (const [k, p] of Object.entries(mix.parts))
        lines.push(
          labels[k] +
            "　" +
            (personal() && !paired() ? "" : sourceName(p.source) + " ") +
            p.db +
            " dB" +
            (!audible(mix, k) ? " 消音" : mix.solo ? " ソロ" : ""),
        );
      lines.push("Dub " + Math.round(mix.dub * 100) + "%　響き " + Math.round(mix.room * 100) + "%");
    }
    const note = el("text");
    note.value += (note.value ? "\n\n" : "") + lines.join("\n") + "\n";
    note.focus();
    note.setSelectionRange(note.value.length, note.value.length);
  });
  el("copy").addEventListener("click", async () => {
    if (!el("text").value.trim()) el("mark").click();
    try {
      await navigator.clipboard.writeText(el("text").value);
      el("copied").textContent = "コピーしました。";
    } catch {
      el("text").select();
      el("copied").textContent = "選択した文をコピーしてください。";
    }
  });
  window.addEventListener("pagehide", () => {
    player?.pause();
    clearWave();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.hidden && ["playing", "loading"].includes(player?.state)) player.pause();
  });
  window.addEventListener("keydown", (e) => {
    if (
      e.code !== "Space" ||
      e.repeat ||
      e.ctrlKey ||
      e.altKey ||
      e.metaKey ||
      e.target.closest("input,textarea,select,button,a,summary")
    )
      return;
    e.preventDefault();
    play.click();
  });
  list();
  select(selected, 0, true);
  // A guide may link to the import section, never to a file or an autoplay action.
  if (location.hash === "#session-install") el("pack-link").click();
  emit("transport-ready", {
    read: () => ({
      position: personal() ? 0 : current(),
      duration: song.seconds,
      sound: personal() ? "" : mix.view,
    }),
    seek: jump,
    jump,
  });
  lockFile(true);
  try {
    const saved = await localPack("get");
    if (saved) await readFile(saved, true, true);
  } catch {
    packStatus("ブラウザ保存は使えません。ファイルを選んでこのタブで再生できます。");
  } finally {
    lockFile(false);
  }
}
