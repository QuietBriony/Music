/* =========================================================
   鳴り始めの音の種類を決める（Hazama FM と Core Rig の共用）
   engine.js は、音の種類（ambient / lofi / techno …）を曲の区切りでしか替えない。
   止まっている間に選んだ事を鳴り始めから効かせ、前の切替の残りで新しい音まで
   止まらないようにする。engine.js は変えない。
========================================================= */

(function () {
  "use strict";

  // engine.js の切替は「前の層を約5秒後に止める」予約を時計に残す。ページを開いた
  // 時や前回の再生の予約が残ると、次に選んだ層まで止まる。ここで予約を持ち、
  // 次の切替で必ず片づける。無音の間の切替は、その場で終わらせる。
  const pendingLayerStops = [];

  function ownLayerStops() {
    const original = window.crossfadeOutOtherModes;
    if (typeof original !== "function") return;
    window.crossfadeOutOtherModes = (keepMode, transitionSec) => {
      pendingLayerStops.splice(0).forEach(({ id, mode }) => {
        try { Tone.Transport.clear(id); } catch (e) {}
        if (mode !== keepMode) { try { MODE_LAYERS[mode].stop(); } catch (e) {} }
      });
      if (!(transitionSec > 0) || !isPlaying) {
        original(keepMode, 0);
        return;
      }
      Object.entries(MODE_LAYERS).forEach(([mode, layer]) => {
        if (mode === keepMode) return;
        layer.samplers().forEach((sampler) => {
          try { sampler?.volume?.rampTo(-60, transitionSec); } catch (e) {}
        });
        const id = Tone.Transport.scheduleOnce(() => {
          try { layer.stop(); } catch (e) {}
        }, `+${transitionSec + 0.3}`);
        pendingLayerStops.push({ id, mode });
      });
    };
  }

  // START の時、まだ音が出ていない間に呼ぶ。values は { energy, wave, … } の 0〜100。
  function settle(values) {
    Object.entries(values).forEach(([key, value]) => {
      UCM_CUR[key] = value;
      UCM_TARGET[key] = value;
    });
    EngineParams.mode = resolveMode();
    BarCounter.pendingMode = null;
    applyModeChangeHooks(false, 0);
  }

  window.MusicEngineStart = { ownLayerStops, settle };
})();
