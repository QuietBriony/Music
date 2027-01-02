/* Music-Stack Routing — extracted from engine.js (BL-008).
   Pure data + pure functions (route labels/URLs + Hazama FM review cue + recommendation);
   no engine state, no Tone.js, no DOM. Published as window.MusicStackRoutes. */
(function () {
  // Self-contained copy of engine.js selfReviewNumber (clamp 0..1, round).
  function routeNumber(value, digits = 3) {
    const safe = Number.isFinite(Number(value)) ? Number(value) : 0;
    const factor = 10 ** digits;
    return Math.round(Math.min(1, Math.max(0, safe)) * factor) / factor;
  }

  const MUSIC_STACK_ROUTE_LABELS = Object.freeze({
    music: "Musicで削る",
    chill: "chillで聴く",
    drum_floor: "drum-floorで再生",
    namima: "namimaで空気に逃がす",
    openclaw: "Deskで見る"
  });

  const MUSIC_STACK_ROUTE_URLS = Object.freeze({
    music: "https://music-stack.pages.dev/",
    chill: "https://quietbriony.github.io/chill/session.html",
    drum_floor: "https://quietbriony.github.io/drum-floor/",
    namima: "https://quietbriony.github.io/namima/",
    openclaw: "https://quietbriony.github.io/openclaw/"
  });

  function hazamaFmTraceDwell(trace, genre) {
    if (!trace || !genre) return 0;
    const dwell = Number(trace.dwell_ms_by_genre?.[genre]);
    return Number.isFinite(dwell) ? Math.max(0, dwell) : 0;
  }

  function hazamaFmDominantTraceGenre(hazamaFm) {
    const trace = hazamaFm?.listening_trace || {};
    const current = trace.current_genre || hazamaFm?.genre || "any";
    const currentDwell = hazamaFmTraceDwell(trace, current);
    if (currentDwell >= 1000) {
      return { genre: current, dwellMs: currentDwell };
    }
    let dominant = current;
    let dominantDwell = currentDwell;
    const dwellMap = trace.dwell_ms_by_genre || {};
    Object.keys(dwellMap).forEach((genre) => {
      const dwell = hazamaFmTraceDwell(trace, genre);
      if (dwell > dominantDwell) {
        dominant = genre;
        dominantDwell = dwell;
      }
    });
    return { genre: dominant, dwellMs: dominantDwell };
  }

  function hazamaFmReviewCue(hazamaFm) {
    if (!hazamaFm || !hazamaFm.active) return null;
    const trace = hazamaFm.listening_trace || null;
    const currentGenre = trace?.current_genre || hazamaFm.genre || "any";
    const dominant = hazamaFmDominantTraceGenre(hazamaFm);
    const dwellSeconds = Math.round((dominant.dwellMs || 0) / 1000);
    const switchCount = Number(trace?.switch_count) || 0;
    const bpm = Number(trace?.bpm);
    const highBpm = Number.isFinite(bpm) && bpm >= 124;
    const profile = {
      techno: {
        destination: "music",
        target_repo: "Music",
        short_label: "techno balance",
        next_task: highBpm ? "techno-acid-kick-ratchet-listening-pass" : "techno-acid-kick-hat-listening-pass",
        reason: highBpm
          ? "速いテンポ。キックと細かい音が詰まっていないか、Core Rigで確かめる。"
          : "キックと高い音の強さを、Core Rigで確かめる。",
        action: "Core RigでPUNCHとREPEATを押しながら、太鼓の強さと細かさを聴く。",
        cluster_reference: "drum-floor"
      },
      piano: {
        destination: "chill",
        target_repo: "chill",
        short_label: "piano foreground",
        next_task: "piano-foreground-chill-reference-listening-pass",
        reason: "ピアノの静けさを、chillの演奏と聴き比べる。",
        action: "chillを開いてSTART。静かなピアノのどこを残したいかを聴く。",
        cluster_reference: "Music"
      },
      ambient: {
        destination: "namima",
        target_repo: "namima",
        short_label: "safe ambient",
        next_task: "namima-safe-ripple-reference-check",
        reason: "静かな空気を、namimaの水の音と聴き比べる。",
        action: "namimaを開いて画面を押す。Musicの響きが濃すぎないかを聴く。",
        cluster_reference: "Music"
      },
      lofi: {
        destination: "chill",
        target_repo: "chill",
        short_label: "lofi memory",
        next_task: "lofi-tape-memory-restraint-check",
        reason: "くすんだ響きを、chillの長い演奏と聴き比べる。",
        action: "chillを開いてSTART。長く聴いて、残したい響きと間を決める。",
        cluster_reference: "Music"
      },
      jazz: {
        destination: "chill",
        target_repo: "chill",
        short_label: "jazz pocket",
        next_task: "jazz-brush-walking-bass-pocket-check",
        reason: "ブラシと歩くベースを、chillの演奏と聴き比べる。",
        action: "chillを開いてSTART。拍の並びを確かめたい時はDrum Floorも使う。",
        cluster_reference: "drum-floor"
      },
      funk: {
        destination: "drum_floor",
        target_repo: "drum-floor",
        short_label: "funk pocket",
        next_task: "funk-clavi-drum-floor-pocket-check",
        reason: "跳ねる拍を、Drum Floorの太鼓で確かめる。",
        action: "Drum Floorを開いて再生。太鼓だけでも体が動くかを聴く。",
        cluster_reference: "Music"
      },
      any: {
        destination: "music",
        target_repo: "Music",
        short_label: "core arc",
        next_task: "core-radio-arc-listening-pass",
        reason: "いろいろ混ざった音なので、Core Rigのつまみで好みを探す。",
        action: "Core Rigを開き、ENERGYとCREATIONで音の多さを決める。",
        cluster_reference: "openclaw"
      }
    }[dominant.genre] || null;
    if (!profile) return null;
    return {
      schema: "hazama-fm-review-cue.v1",
      active_genre: currentGenre,
      dominant_genre: dominant.genre,
      dwell_ms: Math.round(dominant.dwellMs || 0),
      dwell_seconds: dwellSeconds,
      switch_count: switchCount,
      destination: profile.destination,
      target_repo: profile.target_repo,
      label: MUSIC_STACK_ROUTE_LABELS[profile.destination] || profile.destination,
      short_label: profile.short_label,
      next_task: profile.next_task,
      reason: profile.reason,
      action: profile.action,
      cluster_reference: profile.cluster_reference,
      confidence: routeNumber(Math.min(0.92, 0.46 + Math.min(dwellSeconds, 90) / 180 + Math.min(switchCount, 4) * 0.03), 2),
      metadata_only: true,
      human_review_required: true
    };
  }

  function routingRecommendation(input = {}) {
    const review = input.selfReview || {};
    const parts = input.parts || {};
    const gradient = input.gradient || {};
    const kits = input.kits || {};
    const activePads = input.activePads || [];
    const fmCue = input.hazamaFmReviewCue || hazamaFmReviewCue(input.hazamaFm);
    const producerHabitCuriosity = input.producerHabitCuriosity || 0;
    const density = routeNumber(input.density ?? (parts.energy * 0.3 + parts.resource * 0.28 + parts.creation * 0.18 + gradient.micro * 0.14 + kits.technoKit * 0.1));
    const pressure = routeNumber(input.pressure ?? (parts.body * 0.26 + parts.energy * 0.24 + parts.resource * 0.16 + gradient.ghost * 0.16 + kits.pressureKit * 0.16 - parts.voidness * 0.12));
    const namimaCalm = routeNumber(input.namimaCalm ?? (parts.circle * 0.3 + parts.observer * 0.28 + parts.voidness * 0.18 + gradient.haze * 0.14 + kits.spaceKit * 0.1));
    const chillMemory = routeNumber(input.chillMemory ?? (gradient.memory * 0.28 + gradient.haze * 0.18 + parts.circle * 0.14 + parts.observer * 0.14 + kits.ambientKit * 0.12 + kits.spaceKit * 0.08));
    const chillDrumSupport = routeNumber(input.chillDrumSupport ?? (density * 0.42 + gradient.ghost * 0.18 + kits.idmKit * 0.12 + kits.technoKit * 0.08 - parts.voidness * 0.18));

    const scores = {
      music: routeNumber(review.densityRisk * 0.34 + review.lowEndRisk * 0.28 + review.brightnessRisk * 0.22 + Math.max(0, 1 - review.restraintScore) * 0.08),
      chill: routeNumber(chillMemory * 0.42 + gradient.memory * 0.18 + kits.ambientKit * 0.12 + parts.circle * 0.1 + Math.max(0, 1 - review.brightnessRisk) * 0.08),
      drum_floor: routeNumber(density * 0.36 + chillDrumSupport * 0.16 + kits.technoKit * 0.16 + kits.idmKit * 0.12 + gradient.ghost * 0.1 - review.lowEndRisk * 0.16 - parts.voidness * 0.08),
      namima: routeNumber(namimaCalm * 0.44 + parts.voidness * 0.16 + gradient.haze * 0.14 + kits.spaceKit * 0.16 + Math.max(0, 1 - review.densityRisk) * 0.05),
      openclaw: routeNumber(Math.max(0, 1 - review.referenceFit) * 0.26 + producerHabitCuriosity * 0.12 + Math.max(review.densityRisk, review.lowEndRisk, review.brightnessRisk) * 0.08)
    };

    let destination = "chill";
    let reason = "落ち着いた音なので、chillのピアノとベースに合う。";
    let action = "chillを開いてSTART。太鼓は要る時だけ足す。";

    if (review.lowEndRisk > 0.72 || review.densityRisk > 0.78 || review.brightnessRisk > 0.8) {
      destination = "music";
      reason = review.lowEndRisk > 0.72
        ? "低い音が強め。次へ渡す前に、少し減らす。"
        : review.densityRisk > 0.78
          ? "音が多め。足すより、間を空ける。"
          : "高い音が目立つ。少し柔らかくする。";
      action = "VOIDかDRIFTで間を作り、もう一度SYNCする。";
    } else if (activePads.includes("void") || kits.spaceKit > 0.54 || scores.namima > Math.max(scores.chill, scores.drum_floor) + 0.05) {
      destination = "namima";
      reason = "広がる静かな音なので、namimaの水の音に合う。";
      action = "namimaを開いて画面を押す。勝手には鳴らない。";
    } else if (scores.drum_floor > 0.48 && density > 0.3 && pressure < 0.72 && parts.voidness < 0.58) {
      destination = "drum_floor";
      reason = "拍がはっきりしているので、Drum Floorの太鼓に合う。";
      action = "Drum Floorを開いて再生を押す。";
    } else if (scores.openclaw > 0.48 && review.referenceFit < 0.38) {
      destination = "openclaw";
      reason = "方向がまだ定まっていないので、Deskで見比べる。";
      action = "Deskを開き、次に進める案を選ぶ。";
    }
    if (fmCue && fmCue.confidence >= 0.46) {
      destination = fmCue.destination;
      reason = fmCue.reason;
      action = fmCue.action;
    }

    return {
      schema: "music.stack-routing-review.v1",
      destination,
      label: MUSIC_STACK_ROUTE_LABELS[destination] || destination,
      reason,
      action,
      confidence: routeNumber(Math.max(scores[destination] || 0, 0.28), 2),
      scores: {
        music: routeNumber(scores.music, 2),
        chill: routeNumber(scores.chill, 2),
        drum_floor: routeNumber(scores.drum_floor, 2),
        namima: routeNumber(scores.namima, 2),
        openclaw: routeNumber(scores.openclaw, 2)
      },
      fm_review_cue: fmCue,
      manual_start_required: true,
      metadata_only: true
    };
  }

  window.MusicStackRoutes = {
    ROUTE_LABELS: MUSIC_STACK_ROUTE_LABELS,
    ROUTE_URLS: MUSIC_STACK_ROUTE_URLS,
    reviewCue: hazamaFmReviewCue,
    routingRecommendation
  };
})();
