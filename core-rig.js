/* =========================================================
   Core Rig の画面
   音は engine.js が作る。ここは、押した事がそのまま音になる順番と、いまの状態を
   日本語で見せる所だけを受け持つ。engine.js は変えない。
========================================================= */

(function () {
  "use strict";

  const $ = (id) => document.getElementById(id);
  const PAD_HIT_MS = 420;              // 停止中の一打・キーボードの一打の長さ
  const SIX_GENRES = ["ambient", "techno", "lofi", "jazz", "funk", "piano"];

  // engine.js が #status-text に書く英語のうち、本人に伝えるべき物だけ。
  const NOTES = [
    [/^Start failed/, "始められませんでした。もう一度押してください"],
    [/^Recorder unavailable/, "このブラウザーでは録音できません"],
    [/^No recording/, "録音が空でした。鳴らしてから録ってください"],
    [/^Recorder stopped/, "録音が途中で止まりました"],
    [/^(Recorded|WebM saved)/, "録音できました。「保存」で残せます"],
    [/^MIC (ERR|unavailable)/, "マイクを使えません。端末の設定で許可してください"],
    [/^SYNCできません/, "うまく渡せませんでした。もう一度押してください"]
  ];

  let starting = false;
  let startSeq = 0;                    // 開始ごとの番号。STOPか中断で進み、前の開始は無効になる
  let startWork = Promise.resolve();
  let note = "";
  let noteTimer = null;

  // Tone.js が届かないと engine.js は途中で止まり、後ろの変数は見るだけで例外になる。
  function engineLoaded() {
    try {
      return typeof Tone !== "undefined" && typeof window.startPlayback === "function" && typeof MODE_LAYERS === "object";
    } catch (error) {
      return false;
    }
  }

  // ---- いまの状態 ------------------------------------------------

  function render() {
    const mode = EngineParams.mode;
    const next = isPlaying ? resolveMode() : mode;
    const recording = document.body.dataset.recording === "true";
    const state = starting ? "準備中" : recording ? "録音中" : isPlaying ? "再生中" : "停止中。STARTかパッドで鳴ります";
    const line = note || state;
    if ($("core-state").textContent !== line) $("core-state").textContent = line;
    $("btn_start").setAttribute("aria-pressed", String(isPlaying));
    document.querySelectorAll(".bands [data-mode]").forEach((band) => {
      band.classList.toggle("on", band.dataset.mode === mode);
      band.classList.toggle("next", next !== mode && band.dataset.mode === next);
    });
  }

  function say(text, ms = 6000) {
    clearTimeout(noteTimer);
    note = text;
    noteTimer = setTimeout(() => { note = ""; render(); }, ms);
    render();
  }

  // ---- 始める・止める --------------------------------------------

  const faderValues = () => Object.fromEntries(
    Object.keys(UCM_CUR).map((key) => [key, Number($("fader_" + key).value)])
  );

  // 画面の START も、iPhoneのロック画面の再生も、engine.js のこの2つを通る。
  function watchPlayback() {
    const guard = window.MusicPlaybackGuard;
    const engineStart = window.startPlayback;
    const engineStop = window.stopPlayback;

    async function begin(options, seq) {
      const stopped = () => seq !== startSeq;
      let playing = false;
      try {
        const unlocked = await window.MusicEngineStart.unlock(startWork);
        if (stopped()) return false;
        if (!isPlaying) window.MusicEngineStart.settle(faderValues());
        playing = unlocked && await engineStart(options);
      } catch (error) {
        console.warn("[Core Rig] start failed:", error);
      }
      if (stopped()) {
        // 準備している間に止められていた。あとから鳴り出さないよう、その場で止める。
        if (playing) engineStop({ source: "start-cancelled" });
        return false;
      }
      if (!playing) {
        window.stopPlayback({ source: "start-failed" });
        say("始められませんでした。もう一度押してください", 20000);
        return false;
      }
      starting = false;
      guard.started();
      render();
      return true;
    }

    window.startPlayback = (options) => {
      if (starting) return Promise.resolve(false);
      starting = true;
      note = "";
      render();
      startWork = begin(options, ++startSeq);
      return startWork;
    };
    window.stopPlayback = (options) => {
      startSeq += 1;
      starting = false;
      note = "";
      guard.end();
      engineStop(options);
      render();
    };

    guard.watch({
      context: () => Tone.getContext().rawContext,
      onInterrupted() {
        window.stopPlayback({ source: "interrupted" });
        say("音が途切れて止まりました。STARTで続けられます", 20000);
      }
    });
  }

  // ---- パッド ----------------------------------------------------

  function hit(pad) {
    const name = pad.dataset.performancePad;
    setPerformancePad(name, true);
    pad.classList.add("active");
    setTimeout(() => {
      setPerformancePad(name, false);
      pad.classList.remove("active");
    }, PAD_HIT_MS);
  }

  // 止まっている時のパッドは、そこから始めて一打目も鳴らす。iPhoneは指を離した時
  // （touchend か click）でないと音を始められない。鳴っている間は engine.js が
  // 押している長さどおりに動かす。キーボードは長さが無いので一打にする。
  async function tapPad(pad, byKey) {
    if (isPlaying) {
      if (byKey) hit(pad);
      return;
    }
    if (starting) return;
    if (await window.startPlayback({ source: "pad" })) hit(pad);
  }

  function bindPads() {
    document.querySelectorAll("[data-performance-pad]").forEach((pad) => {
      let wasPlaying = false;
      pad.addEventListener("pointerdown", () => { wasPlaying = isPlaying; });
      pad.addEventListener("touchend", (event) => {
        const touch = event.changedTouches[0];
        const inside = pad.contains(document.elementFromPoint(touch.clientX, touch.clientY));
        if (inside && !wasPlaying) tapPad(pad, false);
      });
      pad.addEventListener("click", (event) => tapPad(pad, event.detail === 0));
      pad.addEventListener("contextmenu", (event) => event.preventDefault());
    });
  }

  // ---- SYNC ------------------------------------------------------

  function bindSync() {
    const root = $("sync-next");
    window.addEventListener("music-stack-route-updated", ({ detail }) => {
      const energy = UCM_CUR.energy;
      window.MusicSyncHandoff.show(root, {
        payload: window.MusicSessionPacket.lastSync,
        from: "core",
        genre: SIX_GENRES.includes(EngineParams.mode) ? EngineParams.mode : "",
        energy: energy < 34 ? "low" : energy < 68 ? "mid" : "high",
        bpm: Tone.Transport.bpm.value,
        here: detail.route.destination === "music"
      });
    });
  }

  // ---- engine.js が書き込む英語を、画面の言葉に合わせる ----------

  function bindWords() {
    new MutationObserver(() => {
      const text = $("status-text").textContent;
      const match = NOTES.find(([pattern]) => pattern.test(text));
      if (match) say(match[1]);
    }).observe($("status-text"), { childList: true });

    new MutationObserver(() => {
      if ($("rec_download").textContent !== "保存") $("rec_download").textContent = "保存";
    }).observe($("rec_download"), { childList: true });

    // engine.js は押すたびに MIC ON、KEEP.ON などの英語の札と読み上げ名へ書き戻す。
    // 何を使うかは行の見出しにあるので、ボタンは使っているかどうかだけを言う。
    ["btn_acid_lock", "btn_mic_follow", "btn_keep_awake"].forEach((id) => {
      const button = $(id);
      const word = () => {
        const text = button.getAttribute("aria-pressed") === "true" ? "使っています" : "使う";
        if (button.textContent !== text) button.textContent = text;
        button.removeAttribute("title");
        button.setAttribute("aria-label", `${button.dataset.name}：${text}`);
      };
      new MutationObserver(word).observe(button, { childList: true });
      word();
    });

    // 読み込みのたびに作り直される選択欄。先頭の「自動」だけ言い換える。
    [["preset_select", "おまかせ"], ["catalog-select", "おまかせ"], ["audio_output_select", "端末と同じ"]].forEach(([id, text]) => {
      const select = $(id);
      const rename = () => {
        const first = select.options[0];
        if (first && first.textContent !== text) first.textContent = text;
      };
      new MutationObserver(rename).observe(select, { childList: true });
      rename();
    });

    const credit = () => {
      if (!/^AUTO/.test($("catalog-info").textContent)) return;
      $("catalog-info").textContent = "";
      $("catalog-detail-body").textContent = "おまかせの時は、いま鳴っている音に合う物が選ばれます。1つ選ぶと、作者と使ってよい条件がここに出ます。";
    };
    new MutationObserver(credit).observe($("catalog-info"), { childList: true });
    credit();

    const cycle = $("auto_cycle");
    const showCycle = () => { $("auto-cycle-value").textContent = `${cycle.value}分`; };
    cycle.addEventListener("input", showCycle);
    showCycle();

    new MutationObserver(render).observe(document.body, {
      attributes: true, attributeFilter: ["data-playing", "data-recording"]
    });
    setInterval(render, 500);          // 音の種類が替わるのは、つまみより後の曲の区切り
  }

  // ---- 開いた時 --------------------------------------------------

  function boot() {
    const start = $("btn_start");
    start.disabled = false;
    if (!engineLoaded()) {
      start.textContent = "開き直す";
      start.addEventListener("click", () => window.location.reload());
      $("core-state").textContent = "音の部品を読み込めませんでした";
      return;
    }
    window.MusicEngineStart.ownLayerStops();
    window.MusicEngineStart.staySilentAfterStop();
    window.MusicEngineStart.steadyTempo();
    watchPlayback();
    bindPads();
    bindSync();
    bindWords();
    if (start.textContent === "準備中") start.textContent = "START";
    document.body.dataset.ready = "true";
    render();
  }

  // engine.js は window の DOMContentLoaded で画面とつながる。その後に動かす。
  if (document.readyState === "complete") boot();
  else window.addEventListener("DOMContentLoaded", boot);
})();
