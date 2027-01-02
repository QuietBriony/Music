/* =========================================================
   再生中の見張り（Hazama FM と Core Rig の共用）
   - 再生している間だけ画面を消さない。止めたら必ず放す
   - 電話などで音が切れたら「再生中」をやめる。勝手に鳴らし直さない
   - iPhoneの消音スイッチには逆らわない。消音の時は鳴らさない（本人の決定）ので、
     navigator.audioSession には触らない
   設定項目は持たない。使えない端末では何もしない。
========================================================= */

(function () {
  "use strict";
  if (window.MusicPlaybackGuard) return;

  // 出力先の切替では一瞬だけ止まって戻ることがある。それは中断と数えない。
  const GRACE_MS = 1200;

  let playing = false;
  let getContext = () => null;
  let onInterrupted = () => {};
  let context = null;
  let brokenAt = 0;
  let graceTimer = null;
  let screenLock = null;
  let screenLockPending = false;

  // ---- 画面を消さない -------------------------------------------

  async function holdScreen() {
    if (!playing || screenLock || screenLockPending) return;
    if (!navigator.wakeLock || document.visibilityState !== "visible") return;
    screenLockPending = true;
    try {
      const lock = await navigator.wakeLock.request("screen");
      if (!playing) {
        // 待っている間に止められた。取れた物はその場で放す。
        await lock.release();
        return;
      }
      screenLock = lock;
      lock.addEventListener?.("release", () => {
        if (screenLock === lock) screenLock = null;
      });
    } catch (error) {
      // 電池の節約中など。再生は続ける。
    } finally {
      screenLockPending = false;
    }
  }

  function releaseScreen() {
    const lock = screenLock;
    screenLock = null;
    try { lock?.release?.()?.catch?.(() => {}); } catch (error) {}
  }

  // ---- 中断 ------------------------------------------------------

  function clearGrace() {
    if (graceTimer) clearTimeout(graceTimer);
    graceTimer = null;
    brokenAt = 0;
  }

  function interrupt(reason) {
    if (!playing) return;
    const state = context?.state || "missing";
    end();
    try { onInterrupted({ reason, state }); } catch (error) {
      console.warn("[Playback guard] interruption handler failed:", error);
    }
  }

  function checkContext() {
    if (!playing || !context) return;
    const gap = brokenAt ? Date.now() - brokenAt : 0;
    if (gap > GRACE_MS) {
      interrupt(context.state === "running" ? "came-back" : "stopped");
      return;
    }
    if (context.state === "running") {
      clearGrace();
      return;
    }
    if (!brokenAt) brokenAt = Date.now();
    if (!graceTimer) graceTimer = setTimeout(() => {
      graceTimer = null;
      checkContext();
    }, GRACE_MS + 50);
  }

  // ---- 入口 ------------------------------------------------------

  function watch(options) {
    if (typeof options?.context === "function") getContext = options.context;
    if (typeof options?.onInterrupted === "function") onInterrupted = options.onInterrupted;
  }

  // 音が出始めたら呼ぶ。
  function started() {
    playing = true;
    clearGrace();
    let next = null;
    try { next = getContext(); } catch (error) {}
    if (next !== context) {
      context?.removeEventListener?.("statechange", checkContext);
      context = next;
      context?.addEventListener?.("statechange", checkContext);
    }
    checkContext();
    holdScreen();
  }

  function end() {
    playing = false;
    clearGrace();
    releaseScreen();
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    checkContext();
    holdScreen();
  });

  window.MusicPlaybackGuard = {
    watch,
    started,
    end,
    get state() {
      return { playing, interrupted: brokenAt > 0, screenHeld: !!screenLock };
    }
  };
})();
