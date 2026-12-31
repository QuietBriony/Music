// One streaming media element; lightweight mastering and matched original A/B.
import { createPremixMastering } from "./premix-mastering.mjs?v=1";
export { PREMIX_GAIN_DB, PREMIX_GAIN } from "./premix-mastering.mjs?v=1";

// Keep the published review set separate from both the live masters and device files.
export const RETAKE_IDS = Object.freeze(["high-water", "let-it-turn-red", "first-ferry",
  "bass-reply", "night-steps", "pocket-dub", "koishi"]);
export function retakePath(id) {
  return RETAKE_IDS.includes(id) ? "presets/arcb-retakes/" + id + ".m4a" : null;
}

// Keep saved song links stable and version each stream independently, including
// on the range host. A changed mix does not imply a different performance.
const revisions = Object.freeze({
  "high-water": "b7938e4ca7d5",
  "let-it-turn-red": "c4d098207d6f",
  "first-ferry": "077f732dba2e",
  "bass-reply": "2fe489dbf58f",
  "night-steps": "4e85e9c3e62d",
  "pocket-dub": "5c094ce43558",
  "koishi": "67d4950f2ae8"
});
export function streamRevision(id) {
  return Object.hasOwn(revisions, id) ? revisions[id] : null;
}

export function premixMediaUrl(path, pageHref = globalThis.location?.href || "http://localhost/") {
  const host = new URL(pageHref).hostname;
  // Pages currently returns full 200 responses to Range. Reuse our existing
  // GitHub Pages copy, whose 206 + CORS responses allow seeking on phones.
  return host === "music-stack.pages.dev" || host.endsWith(".music-stack.pages.dev")
    ? new URL(path, "https://quietbriony.github.io/Music/").href : path;
}

export function createPremixPlayer({ media, getContext, onChange = () => {}, onEnded = () => {} }) {
  let context, source, output, mastering, song, token = 0, volume = 1, graphReady = false;
  let localUrl;
  let profile = "live";
  let phase = "idle", error = "", offset = 0, loaded = false;
  media.preload = "none";
  media.crossOrigin = "anonymous"; // Set before src so cross-host Web Audio is not muted.
  const snapshot = () => ({ songId: song?.id, phase, error, volume, profile,
    position: loaded && media.readyState > 0 ? media.currentTime : offset,
    duration: loaded && Number.isFinite(media.duration) ? media.duration : song?.original_mix.duration_s || 0 });
  const notify = () => onChange(snapshot());
  function gain(value) {
    if (!output) return;
    output.gain.cancelScheduledValues(context.currentTime);
    output.gain.setValueAtTime(value, context.currentTime);
  }
  function pause() {
    ++token;
    gain(0);
    media.pause();
    phase = "idle";
    notify();
  }
  function seek(second) {
    const value = Number(second);
    if (!Number.isFinite(value)) return;
    offset = Math.max(0, Math.min(snapshot().duration, value));
    if (phase === "ended" && offset < snapshot().duration) phase = "idle";
    if (loaded && media.readyState > 0) media.currentTime = offset;
    notify();
  }
  function stop() { pause(); seek(0); }
  function select(next) {
    if (!next?.id || !/^presets\/tabasco-premix\/[a-z-]+\.m4a$/.test(next.original_mix?.url || "")) {
      throw new Error("原音の登録情報が不正です。");
    }
    loadSong(next);
  }
  function selectRetake(next) {
    const path = retakePath(next?.id);
    if (!path || next?.original_mix?.url !== path) throw new Error("検討盤の登録情報が不正です。");
    loadSong(next);
    setProfile("original");
  }
  // Only accept a Blob supplied by the album reader. Never accept a caller's URL.
  function selectLocal(blob, duration) {
    if (!(blob instanceof Blob) || !(duration > 0) || !Number.isFinite(duration)) throw new TypeError("album");
    loadSong({ id: "retakes", original_mix: { duration_s: duration } });
    localUrl = URL.createObjectURL(blob);
    setProfile("original");
  }
  function loadSong(next) {
    pause();
    if (localUrl) URL.revokeObjectURL(localUrl);
    localUrl = null;
    loaded = false; offset = 0; error = ""; song = next;
    mastering?.configure(song.id, profile, false);
    media.removeAttribute("src"); media.load();
    notify();
  }
  async function play() {
    if (!song || phase === "loading" || phase === "playing") return;
    const run = ++token;
    phase = "loading"; error = ""; notify();
    try {
      if (!context) {
        context = getContext();
        source = context.createMediaElementSource(media);
        output = context.createGain(); output.gain.value = 0;
        mastering = createPremixMastering(context, source, output, { songId: song.id, profile });
        output.connect(context.destination);
        graphReady = true;
        context.addEventListener("statechange", () => {
          if (context.state !== "running" && phase === "playing") pause();
        });
      }
      if (!graphReady) throw new Error("音声出力を準備できません。ページを開き直してください。");
      if (!loaded) {
        loaded = true;
        const revision = streamRevision(song.id);
        media.src = localUrl || premixMediaUrl(song.original_mix.url + (revision ? "?v=" + revision : ""));
      }
      if (media.ended) seek(0);
      gain(volume);
      // Both calls remain inside the user's gesture, including iOS.
      const resume = context.resume();
      const playing = media.play();
      await Promise.all([resume, playing]);
      // A stale promise must neither restart a stopped track nor pause a newer one.
      if (run !== token) return;
      if (context.state !== "running") throw new Error("再生ボタンをもう一度押してください。");
      phase = "playing"; notify();
    } catch (cause) {
      if (run !== token) return;
      pause();
      error = cause?.message || "原音を読み込めませんでした。";
      phase = "error"; notify();
    }
  }
  media.addEventListener("loadedmetadata", () => { if (loaded) seek(offset); });
  media.addEventListener("timeupdate", notify);
  media.addEventListener("pause", () => {
    // Browsers queue a pause event immediately before ended. A user pause cancels the queue.
    if (media.paused && !media.ended && phase === "playing") pause();
  });
  media.addEventListener("ended", () => {
    if (!loaded || !media.ended || phase !== "playing") return;
    ++token;
    gain(0);
    phase = "ended";
    notify();
    onEnded(song.id);
  });
  media.addEventListener("error", () => {
    if (!loaded || !media.error) return;
    pause(); error = "仮ミックスを読み込めません。接続を確認して再生し直してください。";
    loaded = false; phase = "error"; notify();
  });
  function setVolume(value) {
    const next = Number(value);
    if (!Number.isFinite(next)) return;
    volume = Math.max(0, Math.min(1, next));
    gain(phase === "playing" || phase === "loading" ? volume : 0);
    notify();
  }
  function setProfile(value) {
    profile = value === "original" ? "original" : "live";
    mastering?.configure(song?.id, profile);
    notify();
  }
  return { play, pause, stop, seek, select, selectRetake, selectLocal, setVolume, setProfile, snapshot };
}
