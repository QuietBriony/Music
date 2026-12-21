import { createPremixPlayer } from "./premix-player.mjs?v=3";

const original = document.documentElement.dataset.brSurface === "original";
const $ = (id) => document.getElementById(id);
const query = new URLSearchParams(location.search);
let selection;
let readTransport;
let jumpToPosition;
let drumLeadInSecond;
let rehearseDrums;
let readPracticeLoop;
let restorePracticeLoop;
let cue = null;
const pin = $("br-cue-pin");
const cueButtons = [$("br-cue-return"), $("br-stem-cue")];
const saveRehearsal = $("br-save-rehearsal");
const recallRehearsal = $("br-recall-rehearsal");
const savedRehearsalStatus = $("br-saved-rehearsal-status");
const loopParams = ["loopFirst", "loopLast", "loopSpeed"];

function rehearsalKey({ band, song, mode }) {
  return `br.saved-rehearsal.v1:${encodeURIComponent(band)}:${encodeURIComponent(song)}:${encodeURIComponent(mode)}`;
}

function validRehearsal(value) {
  return value && typeof value.first === "string" && value.first &&
    typeof value.last === "string" && value.last &&
    Number.isInteger(value.speed) && value.speed >= 50 && value.speed <= 120
    ? { first:value.first, last:value.last, speed:value.speed } : null;
}

function storedRehearsal() {
  if (!selection || selection.mode !== "stems") return null;
  try {
    const raw = localStorage.getItem(rehearsalKey(selection));
    if (raw === null) return null;
    return validRehearsal(JSON.parse(raw));
  } catch {
    return null;
  }
}

function rehearsalLabel(value) {
  const range = value.first === value.last ? value.first : `${value.first} 〜 ${value.last}`;
  return `${range} · ${value.speed}%`;
}

function refreshSavedRehearsal() {
  if (!saveRehearsal || !recallRehearsal || !savedRehearsalStatus) return;
  const stems = selection?.mode === "stems";
  const current = stems ? validRehearsal(readPracticeLoop?.()) : null;
  const saved = stems ? storedRehearsal() : null;
  saveRehearsal.hidden = !stems;
  recallRehearsal.hidden = !stems;
  saveRehearsal.disabled = !current;
  recallRehearsal.disabled = !restorePracticeLoop || !saved;
  savedRehearsalStatus.hidden = !stems || !saved;
  if (saved) savedRehearsalStatus.textContent = `保存済み: ${rehearsalLabel(saved)}`;
}

function cueTime(seconds) {
  const tenths = Math.round(seconds * 10);
  const fraction = tenths % 10 ? "." + (tenths % 10) : "";
  return `${Math.floor(tenths / 600)}:${String(Math.floor(tenths / 10) % 60).padStart(2, "0")}${fraction}`;
}

function showCue(seconds) {
  cue = seconds;
  pin.setAttribute("aria-pressed", String(cue !== null));
  for (const button of cueButtons) {
    button.hidden = cue === null;
    if (cue !== null) button.textContent = cueTime(cue) + "に戻る";
  }
  refreshDrumRehearsal();
  refreshModeLinks();
}

function refreshDrumRehearsal() {
  const transport = readTransport?.();
  const loop = selection?.mode === "stems" ? transport?.drumLoop : null;
  const target = loop?.start ?? cue;
  const rehearsal = $("br-drum-rehearsal");
  rehearsal.hidden = selection?.mode !== "stems" || !drumLeadInSecond || target == null || target >= transport.duration;
  $("br-loop-practice").hidden = !loop || rehearsal.hidden;
  if (rehearsal.hidden) return;
  const start = drumLeadInSecond(target);
  $("br-rehearsal-times").textContent = (loop ? loop.label + " を反復 · " : "") +
    cueTime(target) + " からお手本 · " + cueTime(start) + " から伴奏";
  $("br-drum-reference").textContent = loop ? "この区間のお手本" : "お手本を聴く";
  $("br-drum-backing").textContent = start === target ? "曲頭から叩く" : "助走つきで叩く";
}

window.addEventListener("band-room:loop-change", () => {
  refreshDrumRehearsal();
  refreshSavedRehearsal();
});

function navigation(band, song, mode) {
  if (selection?.band === band && selection.song === song && selection.mode === mode) return;
  const trackChanged = selection && (selection.band !== band || selection.song !== song);
  const dropCue = cue !== null && trackChanged;
  selection = { band, song, mode };
  if (dropCue) showCue(null);
  else {
    refreshModeLinks();
    refreshDrumRehearsal();
  }
  refreshSavedRehearsal();
  if (dropCue || cue !== null || (readTransport && trackChanged && loopParams.some(key => new URL(location.href).searchParams.has(key)))) updateCueAddress(trackChanged);
}

let audition;
function stampPerformance(url) {
  if (!audition) return;
  for (const key of ["vocal", "guitar", "arrangement"]) url.searchParams.delete(key);
  if (url.searchParams.get("mode") !== "synth" || url.searchParams.get("band") !== "tabasco") return;
  if (audition.arrangement === "score") url.searchParams.set("arrangement", "score");
  if (audition.arrangement === "band") url.searchParams.set("guitar", "score");
  if (audition.resynth) url.searchParams.set("vocal", "resynth");
}
window.addEventListener("band-room:performance", ({ detail }) => {
  audition = detail;
  if (selection) refreshModeLinks();
});

const listeningSongs = new Set(["tabasco","hey","i-got-a-feeling","under-the-moon","electric-sheep","human-fly","sister"]);
const feedback = $("br-listen-note");
function refreshListeningNote() {
  if (!selection || !feedback) return;
  const { band, song, mode } = selection;
  feedback.hidden = !readTransport || band !== "tabasco" || !listeningSongs.has(song) || !["original","stems","synth"].includes(mode);
  if (feedback.hidden) return feedback.removeAttribute("href");
  // Preserve only named listening choices, never an incoming URL, transport
  // state, a custom mixer or the singer's own audio. Keep one public shelf.
  const base = location.hostname === "quietbriony.github.io" ? "https://music-stack.pages.dev/" : location.href;
  const url = new URL("lyric-lab.html#listen-notes", base);
  url.search = new URLSearchParams({ listen:"live", tool:"band-room", band, song, mode });
  if (cue !== null) stampPosition(url, cue, true);
  if (mode === "original") {
    const { profile } = readTransport();
    if (profile === "live" || profile === "original") url.searchParams.set("master",profile);
  }
  if (mode === "synth") stampPerformance(url);
  if (mode === "stems") {
    const { mix, mastering, practice } = readTransport();
    if (mix === "dub" && song === "human-fly") url.searchParams.set("mix","dub");
    else if (["drums-only","minus-drums","karaoke"].includes(mix)) url.searchParams.set("mix",mix);
    else if (practice === "bass" || practice === "other") url.searchParams.set("mix",practice === "bass" ? "minus-bass" : "minus-guitar");
    else if (["blend","dense","live"].includes(mastering)) url.searchParams.set("mix",mastering);
  }
  feedback.href = url.href;
}
for (const type of ["focus","click","auxclick","contextmenu"]) {
  feedback?.addEventListener(type, refreshListeningNote);
}
window.addEventListener("band-room:listening-change",refreshListeningNote);
function refreshModeLinks() {
  const { band, song, mode } = selection;
  refreshListeningNote();
  const shelf = $("br-lyric-shelf");
  if (shelf) {
    const lyrics = new URL("lyric-lab.html", location.href);
    const key = new URLSearchParams({ "band-room": band, song, mode });
    if (cue !== null) key.set("t", String(cue));
    lyrics.hash = key.toString();
    shelf.href = lyrics.href;
  }
  for (const a of document.querySelectorAll("#br-listening-mode a[data-mode]")) {
    if (a.dataset.mode === "stage") a.hidden = band !== "tabasco";
    const isOriginal = a.dataset.mode === "original";
    const useTabasco = isOriginal && band !== "tabasco";
    const url = new URL("band-room.html", location.href);
    url.searchParams.set("band", useTabasco ? "tabasco" : band);
    url.searchParams.set("song", useTabasco ? "human-fly" : song);
    url.searchParams.set("mode", a.dataset.mode);
    stampPerformance(url);
    // A long press can read the link before dispatching a click or contextmenu.
    if (cue !== null) stampPosition(url, cue, true);
    a.href = url.href;
    a.textContent = isOriginal && useTabasco ? "Tabascoのライブ原音" : a.dataset.label;
    if (mode === "stage" && a.dataset.mode === "synth") a.textContent = "従来のAI再現";
    if (mode === "stage" && a.dataset.mode === "stems") a.textContent = "パート別";
    if (a.dataset.mode === mode) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  }
}
navigation(query.get("band") || query.get("bandId") || "tabasco", query.get("song") || query.get("songId") || "human-fly", original ? "original" : query.get("mode") || "stems");
window.addEventListener("band-room:selection", ({ detail }) => navigation(detail.band, detail.song, detail.mode));

// A time belongs to an explicit recording. A missing track or unsupported
// mode may fall back to another selection during boot.
function restorePosition(seek) {
  const raw = query.get("t");
  if ((query.get("band") || query.get("bandId")) !== selection.band ||
      (query.get("song") || query.get("songId")) !== selection.song ||
      query.get("mode") !== selection.mode || raw === null || !/^\d+(?:\.\d+)?$/.test(raw)) return;
  const seconds = Number(raw);
  if (!Number.isFinite(seconds)) return;
  if (seconds > 0) seek(seconds);
  if (query.get("cue") === "1" && seconds <= readTransport().duration) showCue(seconds);
}

function restoreLinkedLoop() {
  const requestedBand = query.get("band") || query.get("bandId");
  const requestedSong = query.get("song") || query.get("songId");
  if (selection.mode !== "stems" || requestedBand !== selection.band ||
      requestedSong !== selection.song || query.get("mode") !== selection.mode) return;
  const [first, last, rawSpeed] = loopParams.map(key => query.get(key));
  if (loopParams.some(key => query.getAll(key).length !== 1) || !/^\d+$/.test(rawSpeed)) return;
  const loop = validRehearsal({ first, last, speed:Number(rawSpeed) });
  if (!loop) return;
  if (!restorePracticeLoop?.(loop)) return;
  refreshSavedRehearsal();
  savedRehearsalStatus.hidden = false;
  savedRehearsalStatus.textContent = `リンクの練習: ${rehearsalLabel(loop)}`;
}

window.addEventListener("band-room:transport-ready", ({ detail }) => {
  readTransport = detail.read;
  refreshListeningNote();
  jumpToPosition = detail.jump;
  drumLeadInSecond = detail.drumLeadInSecond;
  rehearseDrums = detail.rehearseDrums;
  readPracticeLoop = detail.readPracticeLoop;
  restorePracticeLoop = detail.restorePracticeLoop;
  pin.disabled = false;
  restorePosition(detail.seek);
  refreshDrumRehearsal();
  refreshSavedRehearsal();
  restoreLinkedLoop();
}, { once:true });

saveRehearsal?.addEventListener("click", () => {
  const owner = selection;
  const loop = validRehearsal(readPracticeLoop?.());
  if (!loop || owner.mode !== "stems") return;
  try {
    localStorage.setItem(rehearsalKey(owner), JSON.stringify(loop));
  } catch {
    savedRehearsalStatus.hidden = false;
    savedRehearsalStatus.textContent = "この端末に保存できませんでした。「この位置のリンク」で区間と速さを残せます。";
    return;
  }
  if (selection === owner) refreshSavedRehearsal();
});

recallRehearsal?.addEventListener("click", () => {
  const owner = selection;
  const loop = storedRehearsal();
  if (!loop || owner.mode !== "stems" || !restorePracticeLoop) return;
  if (!restorePracticeLoop(loop)) {
    savedRehearsalStatus.hidden = false;
    savedRehearsalStatus.textContent = "この区間を呼び出せませんでした。曲の準備ができたらもう一度押してください。";
    return;
  }
  if (selection === owner) {
    savedRehearsalStatus.hidden = false;
    savedRehearsalStatus.textContent = `呼び出し: ${rehearsalLabel(loop)}`;
  }
});

function stampPosition(url, position, pinned = false) {
  url.searchParams.delete("t");
  url.searchParams.delete("cue");
  if (url.searchParams.get("band") !== selection.band || url.searchParams.get("song") !== selection.song) return;
  const seconds = Math.floor(position * 10) / 10;
  if (Number.isFinite(seconds) && (seconds > 0 || (pinned && seconds === 0))) {
    url.searchParams.set("t", String(seconds));
    if (pinned) url.searchParams.set("cue", "1");
  }
}
// Read the clock on activation, including auxiliary clicks and the native
// link menu. No per-frame DOM or history writes during playback.
const modeNav = $("br-listening-mode");
for (const type of ["click", "auxclick", "contextmenu"]) {
  modeNav.addEventListener(type, event => {
    const link = event.target.closest("a[data-mode]");
    if (!link) return;
    const url = new URL(link.href);
    stampPosition(url, cue ?? readTransport?.().position, cue !== null);
    link.href = url.href;
  });
}

const shareButton = document.querySelector("[data-share-link]");
const shareStatus = document.querySelector("[data-share-link-status]");
let shareTimer;
function passageUrl(useCue = false) {
  const url = new URL(location.href);
  if (readTransport) {
    const { position, mix, profile, practice, mastering } = readTransport();
    if (selection.mode === "stage") {
      // A shared public cue contains no personal track, file or mix metadata.
      url.search = ""; url.hash = "";
      const sound = readTransport().sound;
      if (["original","master","hybrid","ai"].includes(sound)) url.searchParams.set("sound",sound);
    }
    for (const key of ["bandId", "songId", "mix", "master"]) url.searchParams.delete(key);
    for (const [key, value] of Object.entries(selection)) url.searchParams.set(key, value);
    if (mix) url.searchParams.set("mix", mix);
    else if (selection.mode === "stems" && selection.band === "tabasco") {
      if (practice === "bass" || practice === "other") url.searchParams.set("mix",practice === "bass" ? "minus-bass" : "minus-guitar");
      else if (practice === "all" && ["blend","dense","live"].includes(mastering)) url.searchParams.set("mix",mastering);
    }
    if (selection.mode === "original" && ["live","original"].includes(profile)) url.searchParams.set("master",profile);
    stampPerformance(url);
    if (url.hash && !document.getElementById(url.hash.slice(1))?.getClientRects().length) url.hash = "";
    for (const key of loopParams) url.searchParams.delete(key);
    const loop = selection.mode === "stems" ? validRehearsal(readPracticeLoop?.()) : null;
    const pinned = cue !== null && (useCue || !!loop);
    stampPosition(url, pinned ? cue : position, pinned);
    if (loop) {
      url.searchParams.set("loopFirst", loop.first);
      url.searchParams.set("loopLast", loop.last);
      url.searchParams.set("loopSpeed", String(loop.speed));
    }
  }
  return url;
}
function updateCueAddress(changedTrack = false) {
  const url = passageUrl(cue !== null);
  if (changedTrack) {
    url.searchParams.delete("t");
    url.searchParams.delete("mix");
    for (const key of loopParams) url.searchParams.delete(key);
  }
  history.replaceState(history.state, "", url);
}
pin.addEventListener("click", () => {
  if (cue !== null) showCue(null);
  else {
    const { position, duration } = readTransport();
    if (!(duration > 0) || !Number.isFinite(position)) return;
    showCue(Math.floor(Math.max(0, Math.min(position, duration)) * 10) / 10);
  }
  updateCueAddress();
});
for (const button of cueButtons) button.addEventListener("click", () => {
  if (cue !== null) jumpToPosition(cue);
});
for (const [id, backing] of [["br-drum-reference", false], ["br-drum-backing", true]]) {
  $(id).addEventListener("click", () => {
    rehearseDrums?.(cue, backing);
  });
}
shareButton.addEventListener("click", async () => {
  const url = passageUrl();
  let message;
  try {
    if (navigator.share) {
      await navigator.share({ title: document.title, url: url.href });
      message = "共有しました";
    } else {
      await navigator.clipboard.writeText(url.href);
      message = "リンクをコピーしました";
    }
  } catch (error) {
    if (error?.name === "AbortError") return;
    window.prompt("この位置のリンク", url.href);
    return;
  }
  clearTimeout(shareTimer);
  shareStatus.hidden = false;
  shareStatus.textContent = message;
  shareTimer = setTimeout(() => { shareStatus.hidden = true; }, 4200);
});

if (document.documentElement.dataset.brSurface === "stage") {
  const slot = $("br-stage-slot");
  slot.hidden = false;
  import("./physical-band/session-panel.mjs?v=1").then(m => m.mountSession(slot)).catch(() => {
    slot.textContent = "4つの音を開けませんでした。「更新を確認」から再度お試しください。";
  });
}

if (original) boot().catch(() => {
  $("br-premix-status").textContent = "曲一覧を読み込めませんでした。接続を確認してページを開き直してください。";
});

async function boot() {
  // New path also works under an old SW whose cached bands.json has no premixes.
  const response = await fetch("presets/tabasco-premix/provenance.json");
  if (!response.ok) throw new Error("catalog");
  const songs = (await response.json()).files.map((f) => ({
    id: f.song_id, title: f.title, track: f.track,
    original_mix: { url: f.path, duration_s: f.duration_s }
  }));
  if (songs.length !== 7) throw new Error("catalog");
  const select = $("br-premix-song"), play = $("br-premix-play"), seek = $("br-premix-seek"), volume = $("br-premix-volume");
  const media = $("br-premix-audio"), mastering = $("br-premix-mastering");
  const preferenceKey = "br.premix.mastering.v1";
  let context, player;
  const time = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
  function render(state) {
    play.textContent = state.phase === "playing" ? "一時停止" : state.phase === "loading" ? "読み込みを中止" : "再生";
    seek.max = String(state.duration);
    if (document.activeElement !== seek) seek.value = String(state.position);
    $("br-premix-time").textContent = `${time(state.position)} / ${time(state.duration)}`;
    $("br-premix-volume-value").value = `${Math.round(state.volume * 100)}%`;
    mastering.value = state.profile;
    $("br-premix-status").textContent = state.error || ({ loading: "原音を準備しています…", playing: state.profile === "live" ? "ライブ補正で再生中" : "元の仮ミックスを再生中（比較用の音量調整のみ）", idle: "再生で原音を読み込みます。", ended: "曲が終わりました。" }[state.phase] || "");
    if ("mediaSession" in navigator) {
      navigator.mediaSession.playbackState = state.phase === "playing" ? "playing" : "paused";
      try { navigator.mediaSession.setPositionState({ duration: state.duration, playbackRate: 1, position: Math.min(state.duration, state.position) }); } catch {}
    }
  }
  player = createPremixPlayer({ media, onChange: render, getContext() {
    context ||= window.Tone?.getContext?.().rawContext || new (window.AudioContext || window.webkitAudioContext)();
    return context;
  } });
  for (const song of songs) select.add(new Option(`${song.track} · ${song.title}`, song.id));
  function choose(id) {
    const song = songs.find((s) => s.id === id) || songs[0];
    select.value = song.id; player.select(song);
    navigation("tabasco", song.id, "original");
    const url = new URL(location.href);
    if ((url.searchParams.get("song") || url.searchParams.get("songId")) !== song.id) url.searchParams.delete("t");
    url.searchParams.set("band", "tabasco"); url.searchParams.set("song", song.id); url.searchParams.set("mode", "original");
    history.replaceState(history.state, "", url);
    if ("mediaSession" in navigator && window.MediaMetadata) navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: "Air Rock Connect Box", album: "Tabasco. LIVE · 仮ミックス" });
  }
  function toggle() {
    const phase = player.snapshot().phase;
    if (phase === "playing" || phase === "loading") player.pause();
    else player.play();
  }
  function adjacent(direction) {
    const index = songs.findIndex((s) => s.id === select.value);
    choose(songs[(index + direction + songs.length) % songs.length].id);
  }
  choose(query.get("song") || query.get("songId") || songs[0].id);
  readTransport = player.snapshot;
  jumpToPosition = player.seek;
  pin.disabled = false;
  restorePosition(player.seek);
  const requested = query.get("master");
  if (requested === "live" || requested === "original") player.setProfile(requested);
  else {
    try { player.setProfile(localStorage.getItem(preferenceKey)); } catch {}
  }
  refreshListeningNote();
  mastering.disabled = false;
  mastering.addEventListener("change", () => {
    player.setProfile(mastering.value);
    refreshListeningNote();
    const url = new URL(location.href);
    if (url.searchParams.has("master")) {
      url.searchParams.set("master",mastering.value);
      history.replaceState(history.state,"",url);
    }
    try { localStorage.setItem(preferenceKey, mastering.value); } catch {}
  });
  play.disabled = false; $("br-premix-stop").disabled = false; select.disabled = false;
  play.addEventListener("click", toggle);
  $("br-premix-stop").addEventListener("click", () => player.stop());
  select.addEventListener("change", () => choose(select.value));
  seek.addEventListener("input", () => player.seek(seek.value));
  volume.addEventListener("input", () => player.setVolume(Number(volume.value) / 100));
  $("br-premix-prev").addEventListener("click", () => adjacent(-1));
  $("br-premix-next").addEventListener("click", () => adjacent(1));
  window.addEventListener("pagehide", () => player.pause());
  document.addEventListener("keydown", (event) => {
    if (event.code !== "Space" || event.repeat || event.ctrlKey || event.altKey || event.metaKey || event.target.closest("input,textarea,select,button,a,[contenteditable]")) return;
    event.preventDefault(); toggle();
  });
  // OS transport controls use this stream. Track changes stay stopped.
  if ("mediaSession" in navigator) {
    for (const [name, fn] of Object.entries({ play: () => player.play(), pause: () => player.pause(), stop: () => player.stop(),
      previoustrack: () => adjacent(-1), nexttrack: () => adjacent(1),
      seekto: (d) => player.seek(d.seekTime), seekbackward: (d) => player.seek(player.snapshot().position - (d.seekOffset || 10)),
      seekforward: (d) => player.seek(player.snapshot().position + (d.seekOffset || 10)) })) {
      try { navigator.mediaSession.setActionHandler(name, fn); } catch {}
    }
  }
  $("br-subtitle").textContent = "Tabasco. LIVE · 分離前の仮ミックス";
  $("br-boot-status").textContent = "release v473 · ライブ原音";
}
