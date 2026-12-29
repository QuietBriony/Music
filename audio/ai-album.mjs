import { catalog, sourceFor } from "./physical-band/session-source.mjs?v=2";
import { freshMix } from "./physical-band/session-mixer.mjs?v=2";
import { createPlayer } from "./physical-band/session-player.mjs?v=2";

// Same performances and clock as ARCB Lab's AI position, in album order.
// There is no file picker, score import or recording path on this surface.
export const tracks = catalog.map(({ id, title, seconds }, i) => ({
  id, title, track: String(i + 1).padStart(2, "0"), start: 0, duration: seconds
}));

export function createAIAlbumPlayer({ getContext, onChange, onEnded, createEngine = createPlayer }) {
  let song, engine, mix, context, interval;
  let phase = "idle", position = 0, volume = 0.78, message = "";

  function snapshot() {
    return {
      songId: song?.id, phase, volume, profile: "original",
      position: engine?.now() ?? position, duration: song?.seconds || 0,
      error: phase === "error" ? message : "",
      loading: phase === "loading" ? message || "演奏を準備しています…" : ""
    };
  }
  const render = () => onChange(snapshot());
  function select(track) {
    const next = catalog.find(s => s.id === track.id);
    if (!next) throw new Error("Unknown performance");
    clearInterval(interval);
    const previous = engine;
    engine = null;
    previous?.close();
    song = next;
    mix = { ...freshMix(song), view: "ai", volume };
    phase = "idle";
    position = 0;
    message = "";
    render();
  }
  function pause() {
    if (phase === "playing" || phase === "loading") engine.pause();
  }
  function seek(seconds) {
    if (!song || !Number.isFinite(seconds)) return;
    position = Math.max(0, Math.min(song.seconds, seconds));
    if (engine) engine.seek(position);
    else render();
  }
  function play() {
    if (!song || phase === "playing" || phase === "loading") return;
    if (!engine) {
      if (!context) {
        try {
          context = getContext();
          context.addEventListener("statechange", () => {
            if (phase === "playing" && ["interrupted","suspended"].includes(context.state)) pause();
          });
        } catch {
          phase = "error";
          message = "音声を開始できませんでした。ページを開き直してみてください。";
          render();
          return;
        }
      }
      const current = createEngine({
        song, mix, context,
        reader: (song, signal, progress) => sourceFor(song, signal, progress, { aiOnly: true }),
        notify({ state, text }) {
          if (engine !== current) return;
          const ended = state === "ended" && phase === "playing";
          if (state !== phase) {
            clearInterval(interval);
            if (state === "playing") interval = setInterval(render, 200);
          }
          phase = state;
          message = text || "";
          render();
          if (ended) onEnded(song.id);
        }
      });
      engine = current;
      if (position > 0) engine.seek(position);
    }
    return engine.toggle();
  }
  function setVolume(value) {
    if (!Number.isFinite(value)) return;
    volume = Math.max(0, Math.min(1, value));
    mix = { ...mix, volume };
    engine?.set(mix);
    render();
  }
  return { snapshot, select, play, pause, seek, setVolume };
}
