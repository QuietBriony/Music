/* =========================================================
   鳴らし始めと止めた後の支度（Hazama FM と Core Rig の共用）
   engine.js は、音の種類（ambient / lofi / techno …）を曲の区切りでしか替えない。
   止まっている間に選んだ事を鳴り始めから効かせ、前の切替の残りで新しい音まで
   止まらないようにする。電話の最中など、音を出せない時は待ち続けずに諦める。
   止めたら、次に始めるまで必ず無音にし、拍は抜かさない。engine.js は変えない。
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

  // engine.js は止まっている間も、音量を約0.2秒ごとに元の大きさへ寄せる。STOP で下げても
  // すぐ戻り、先に並べた打音が2秒近く鳴り、電話が終わった時にも続きが漏れる。次の START
  // までは寄せる先を渡さない（数でない時、engine.js は何もしない）ので、下げたままになる。
  function staySilentAfterStop() {
    const original = { start: window.startPlayback, stop: window.stopPlayback, level: window.engineOutputGainTarget };
    let silent = false;
    window.engineOutputGainTarget = (...args) => (silent ? NaN : original.level(...args));
    window.startPlayback = (options) => { silent = false; return original.start(options); };
    window.stopPlayback = (options) => { silent = true; original.stop(options); };
  }

  // Tone 14.8.49 は、テンポが移る間の「次の拍の時刻」を大きく外すことがある。移る前後が
  // ほぼ同じ速さの時は桁落ちで、ちょうど移り始めの拍では端数の差で逆の答えを選んで、
  // 何秒も先か、0秒より前になる。拍が抜け、画面の下に英語のエラーが出る。同じ式を、
  // 引き算で桁が落ちない形にして答える。
  function steadyTempo() {
    const tempo = Tone.Transport.bpm?._param;
    if (typeof tempo?.getTimeOfTick !== "function") return;
    const original = tempo.getTimeOfTick;
    tempo.getTimeOfTick = function (tick) {
      const before = this._events.get(tick, "ticks");
      const after = this._events.getAfter(tick, "ticks");
      if (!before || after?.type !== "linearRampToValueAtTime") return original.call(this, tick);
      const from = this._fromType(this.getValueAtTime(before.time));
      const slope = (this._fromType(this.getValueAtTime(after.time)) - from) / (after.time - before.time);
      const ticks = Math.max(0, tick - before.ticks);
      const time = before.time + 2 * ticks / (from + Math.sqrt(from * from + 2 * slope * ticks));
      return Number.isFinite(time) ? time : original.call(this, tick);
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

  // 本人が押した、その操作の中で呼ぶ。電話の最中などは、音の仕組みが戻るまで返事が
  // 来ないので、8秒で諦める。previous は途中でやめた前回の開始。片づくのを待ち、
  // 二重に始めない。鳴らせる時だけ true を返す。
  const UNLOCK_MS = 8000;

  async function unlock(previous) {
    const context = Tone.getContext().rawContext;
    const ready = Promise.all([Tone.start(), context.resume?.(), previous]
      .map((work) => Promise.resolve(work).catch(() => {})));
    await Promise.race([ready, new Promise((resolve) => setTimeout(resolve, UNLOCK_MS))]);
    return context.state === "running";
  }

  window.MusicEngineStart = { ownLayerStops, staySilentAfterStop, steadyTempo, settle, unlock };
})();
