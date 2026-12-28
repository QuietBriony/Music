import { createPremixPlayer } from "./premix-player.mjs?v=4";

const $ = id => document.getElementById(id);
const time = seconds => Math.floor(seconds / 60) + ":" + String(Math.floor(seconds % 60)).padStart(2,"0");
const active = state => state.phase === "playing" || state.phase === "loading";

export function chapterAt(tracks, seconds) {
  for (let i = tracks.length - 1; i > 0; i--) if (tracks[i].start <= seconds) return i;
  return 0;
}

export async function liveTracks() {
  const response = await fetch("presets/tabasco-premix/provenance.json");
  if (!response.ok) throw new Error("catalog");
  const tracks = (await response.json()).files.map(f => ({
    id: f.song_id, title: f.title, track: f.track, start: 0, duration: f.duration_s,
    original_mix: { url: f.path, duration_s: f.duration_s }
  })).sort((a,b) => a.track - b.track);
  if (tracks.length !== 7 || new Set(tracks.map(t => t.id)).size !== 7 ||
      !tracks.every((t,i) => Number(t.track) === i+1 && t.duration > 0)) throw new Error("catalog");
  return tracks;
}

export async function mountAlbum({ local, query, selectSong, restore, setProfile }) {
  const play = $("br-premix-play"), seek = $("br-premix-seek"), volume = $("br-premix-volume");
  const media = $("br-premix-audio"), mastering = $("br-premix-mastering"), stop = $("br-premix-stop");
  const prev = $("br-premix-prev"), next = $("br-premix-next"), list = $("album-list");
  const tools = $("album-tools"), status = $("br-premix-status"), message = $("album-message");
  const preferenceKey = "br.premix.mastering.v1";
  const album = local ? "リテイク検討" : "Tabasco";
  const session = navigator.mediaSession;
  let tracks = [], index = -1, context, scrubbing = false, currentPhase, shown = -1;
  document.title = album + " · ARCB | Band Room";
  $(local ? "album-retakes" : "album-live").setAttribute("aria-current", "page");
  tools.hidden = local;
  if (!local) $("br-premix").after($("br-listening-mode"));
  tools.addEventListener("click", () => {
    const open = tools.getAttribute("aria-expanded") !== "true";
    tools.setAttribute("aria-expanded", String(open));
    $("br-listening-mode").classList.toggle("album-open",open);
    if (open) $("br-listening-mode").scrollIntoView({block:"nearest"});
  });
  const player = createPremixPlayer({ media, onChange: render, onEnded(id) {
    // No wrap, no crossover to another record, and no starts on selection changes
    // from a stale stream. Only a real, uninterrupted end advances the album.
    if (!local && id === tracks[index]?.id && index + 1 < tracks.length) move(index + 1, true);
  }, getContext() {
    context ||= new (window.AudioContext || window.webkitAudioContext)();
    return context;
  } });

  function displayTrack() {
    const song = tracks[index];
    if (!song || shown === index) return;
    shown = index;
    $("album-current").textContent = song.title;
    $("album-number").textContent = song.track;
    $("album-up-next").textContent = tracks[index+1] ? "次は " + tracks[index+1].title : "最後の曲";
    [...list.children].forEach((li,i) => {
      if (i === index) li.firstChild.setAttribute("aria-current","true");
      else li.firstChild.removeAttribute("aria-current");
    });
    prev.disabled = index === 0;
    next.disabled = index === tracks.length - 1;
    if (session && window.MediaMetadata) {
      session.metadata = new MediaMetadata({ title:song.title, artist:"ARCB", album });
    }
  }

  function render(state) {
    if (!tracks.length || index < 0 || (!local && tracks[index].id !== state.songId)) return;
    if (local) index = chapterAt(tracks,state.position);
    displayTrack();
    const track = tracks[index];
    const duration = local ? track.duration : state.duration;
    const position = Math.max(0, Math.min(duration, state.position - track.start));
    const complete = state.phase === "ended" && index === tracks.length-1;
    if (state.phase !== currentPhase) {
      currentPhase = state.phase;
      play.dataset.phase = state.phase;
      play.textContent = state.phase === "playing" ? "一時停止" :
        state.phase === "loading" ? "読み込みを中止" : complete ? "最初から再生" : "再生";
      list.dataset.playing = String(state.phase === "playing");
      status.textContent = state.error || (complete ? "全曲を再生しました。" : "");
      if (session) session.playbackState = state.phase === "playing" ? "playing" : "paused";
    }
    seek.max = String(duration);
    if (!scrubbing) seek.value = String(position);
    $("br-premix-time").textContent = time(position) + " / " + time(duration);
    $("br-premix-volume-value").value = Math.round(state.volume * 100) + "%";
    mastering.value = state.profile;
    if (session && duration > 0) {
      try { session.setPositionState({ duration, playbackRate:1, position }); } catch {}
    }
  }

  function move(target, playNow) {
    const song = tracks[target];
    if (!song) return;
    scrubbing = false;
    if (local) {
      player.seek(song.start);
    } else {
      const changed = index !== target;
      index = target;
      if (changed) {
        player.select(song);
        selectSong(song.id);
      } else player.seek(0);
    }
    if (playNow) player.play();
  }
  function start() {
    const state = player.snapshot();
    if (state.phase === "ended") move(0,true);
    else player.play();
  }
  function toggle() {
    if (active(player.snapshot())) player.pause();
    else start();
  }
  function adjacent(step) { move(index + step, active(player.snapshot())); }
  function seekTo(seconds) {
    if (!tracks[index]) return;
    const t = tracks[index];
    player.seek(t.start + Math.min(t.duration, Math.max(0, seconds)));
  }
  function rewind() { player.pause(); seekTo(0); }
  function groupShortcuts() {
    const groupNav = $("album-groups");
    groupNav.replaceChildren();
    const starts = tracks.map((song,i) => i).filter(i =>
      tracks[i].group && tracks[i].group !== tracks[i - 1]?.group);
    groupNav.hidden = starts.length < 2;
    if (groupNav.hidden) return;
    for (const i of starts) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = tracks[i].group;
      button.setAttribute("aria-label", tracks[i].group + "を" + tracks[i].title + "から再生");
      button.addEventListener("click", () => move(i,true));
      groupNav.append(button);
    }
  }
  function showRecord() {
    list.replaceChildren();
    groupShortcuts();
    shown = -1;
    const seconds = tracks.reduce((n,s) => n+s.duration,0);
    $("album-count").textContent = (local ? "検討盤" : "ライブ原音") + " · " + tracks.length + "曲 · " + time(seconds);
    tracks.forEach((song,i) => {
      const li = document.createElement("li"), button = document.createElement("button");
      button.type = "button";
      for (const value of [song.track, song.title, time(song.duration)]) {
        const span = document.createElement("span");
        span.textContent = value;
        button.append(span);
      }
      button.addEventListener("click", () => move(i,true));
      li.append(button);
      list.append(li);
    });
    for (const el of [play,stop,seek,volume]) el.disabled = false;
    $("br-premix").classList.remove("album-empty");
    $("album-deck").hidden = false;
    $("album-settings").hidden = false;
  }

  play.addEventListener("click", toggle);
  stop.addEventListener("click", rewind);
  prev.addEventListener("click", () => adjacent(-1));
  next.addEventListener("click", () => adjacent(1));
  seek.addEventListener("pointerdown", () => { scrubbing = true; });
  for (const type of ["pointerup","pointercancel","lostpointercapture","blur"]) {
    seek.addEventListener(type, () => { scrubbing = false; });
  }
  seek.addEventListener("input", () => seekTo(Number(seek.value)));
  volume.addEventListener("input", () => player.setVolume(Number(volume.value)/100));
  window.addEventListener("pagehide", () => player.pause());
  document.addEventListener("keydown", e => {
    if (!tracks.length || e.code !== "Space" || e.repeat || e.ctrlKey || e.altKey || e.metaKey ||
        e.target.closest("input,textarea,select,button,a,summary,[contenteditable]")) return;
    e.preventDefault();
    toggle();
  });
  if (session) {
    const skip = seconds => seekTo(player.snapshot().position - tracks[index].start + seconds);
    for (const [name,fn] of Object.entries({play:start, pause:player.pause, stop:rewind,
      previoustrack:() => adjacent(-1), nexttrack:() => adjacent(1), seekto:d => seekTo(d.seekTime),
      seekbackward:d => skip(-(d.seekOffset || 10)), seekforward:d => skip(d.seekOffset || 10)})) {
      try { session.setActionHandler(name, d => { if (tracks.length) fn(d); }); } catch {}
    }
  }
  if (!local) {
    tracks = await liveTracks();
    showRecord();
    const requestedSong = query.get("song") || query.get("songId");
    move(Math.max(0, tracks.findIndex(s => s.id === requestedSong)),false);
    const requested = query.get("master");
    let master = "original";
    try { master = localStorage.getItem(preferenceKey) || master; } catch {}
    player.setProfile(["live","original"].includes(requested) ? requested : master);
    restore(player);
    mastering.disabled = false;
    mastering.addEventListener("change", () => {
      player.setProfile(mastering.value);
      setProfile(mastering.value);
      try { localStorage.setItem(preferenceKey,mastering.value); } catch {}
    });
    return;
  }

  $("br-premix-heading").textContent = album;
  $("album-print").textContent = "TAKES";
  $("album-count").textContent = "この端末の検討盤";
  $("album-master").hidden = true;
  $("album-import").hidden = false;
  $("album-deck").hidden = $("album-settings").hidden = true;
  $("br-premix").classList.add("album-empty");
  const input = $("album-file"), clear = $("album-clear");
  input.disabled = true;
  message.textContent = "この端末の保存を確認しています…";
  const { readChapters, localAlbum, verifyDuration } = await import("./retake-chapters.mjs?v=1");
  async function openAlbum(file, remember) {
    const items = await readChapters(file);
    const total = items.at(-1).finish;
    await verifyDuration(file,total);
    player.pause();
    tracks = items;
    showRecord();
    index = 0;
    currentPhase = null;
    $("album-settings").append($("album-import"));
    document.querySelector("#album-settings summary").textContent = "音量・検討盤の管理";
    player.selectLocal(file,total);
    render(player.snapshot());
    if (remember) {
      try { await localAlbum("write",await file.arrayBuffer()); }
      catch {
        $("album-settings").open = true;
        message.textContent = "このページで再生できます。端末には保存できませんでした。";
        return;
      }
    }
    clear.hidden = false;
    $("album-settings").open = false;
    message.textContent = "この端末に保存済み";
    document.querySelector("#album-import label").textContent = "検討盤を選び直す";
  }
  input.addEventListener("change", async () => {
    const file = input.files?.[0];
    if (!file) return;
    input.disabled = clear.disabled = true;
    try { await openAlbum(file, true); }
    catch (error) { message.textContent = error.message; }
    finally { input.value = ""; input.disabled = clear.disabled = false; }
  });
  clear.addEventListener("click", async () => {
    if (!confirm("この端末の検討盤を解除しますか？ 元のMP3は残ります。")) return;
    input.disabled = clear.disabled = true;
    try {
      await localAlbum("remove");
      player.pause();
      location.reload();
    } catch {
      message.textContent = "端末から解除できませんでした。";
      input.disabled = clear.disabled = false;
    }
  });
  try {
    const saved = await localAlbum("read");
    if (saved) await openAlbum(saved,false);
    else message.textContent = "最初に検討盤を読み込みます。";
  } catch { message.textContent = "端末の保存を開けません。MP3を選んでください。"; }
  finally { input.disabled = false; }
}
