// The notebook stores the chosen reading and delivery separately from the poem.
function flowLines(item) {
  return NB.body(item)
    .split(/\r?\n/)
    .map((x) => x.trim())
    .filter(Boolean);
}
function flowTakes(item) {
  const list = item?.result?.flowTakes;
  return Array.isArray(list)
    ? list.filter(
        (t) =>
          t &&
          Number.isInteger(t.at) &&
          t.at >= 0 &&
          Array.isArray(t.texts) &&
          t.texts.length >= 1 &&
          t.texts.length <= 2 &&
          t.texts.every((x) => typeof x === "string") &&
          Array.isArray(t.readings) &&
          t.readings.every((x) => typeof x === "string") &&
          Object.hasOwn(LyricFlow.styles, t.style),
      )
    : [];
}
function samePassage(t, lines) {
  return t.texts.every((s, i) => lines[t.at + i] === s);
}
function flowTrial(item) {
  const lines = flowLines(item);
  const at = Math.max(0, Math.min(Number($("ll-flow-line").value) || 0, lines.length - 1));
  const texts = lines.slice(at, at + 2);
  const saved = flowTakes(item).find((t) => t.at === at && samePassage(t, lines));
  const pending = state.flowEdits?.[at];
  if (
    pending &&
    Array.isArray(pending.texts) &&
    Array.isArray(pending.readings) &&
    pending.texts.length === texts.length &&
    samePassage(pending, lines)
  )
    return pending;
  if (saved && saved.texts.length === texts.length) return saved;
  const dictionary = Array.isArray(item.result?.flowReadings) ? item.result.flowReadings : [];
  const prior = flowTakes(item).flatMap((t) => t.texts.map((text, i) => ({ text, reading: t.readings[i] })));
  return {
    at,
    texts,
    readings: texts.map(
      (text) =>
        [...prior, ...dictionary].find((p) => p?.text === text && typeof p.reading === "string" && p.reading)
          ?.reading || "",
    ),
    style: "pocket",
  };
}
function flowTempo() {
  return Math.max(30, Math.min(300, Number($("ll-bpm").value) || 84));
}
function flowMeter() {
  return $("ll-meter").value || "4/4";
}
function flowSheet(item) {
  const lines = flowLines(item);
  return flowTakes(item)
    .filter((t) => samePassage(t, lines))
    .map((t) => {
      try {
        const p = LyricFlow.score(t.texts, t.readings, t.style, flowMeter(), t.breath);
        const timing = p.lines
          .map((parts, i) =>
            parts
              .map((part, j) => {
                const first = p.notes.find((n) => n.line === i && n.phrase === j);
                return Number(((first.tick - p.starts[i]) / p.ppq).toFixed(2)) + "拍 " + part.label;
              })
              .join(" ／ "),
          )
          .join("\n");
        return [
          `${t.at + 1}行目〜　${LyricFlow.styles[t.style]}（小節頭を0拍）`,
          ...t.texts,
          timing,
          ...(p.breaths.length ? ["二行目の入りの前、半拍吸う。"] : []),
          ...p.rhymes.map((r) => `${r.kind}　${r.left.reading}／${r.right.reading}　${r.sound}`),
        ].join("\n");
      } catch {
        return "";
      }
    })
    .filter(Boolean)
    .join("\n\n");
}
let flowTimer;
function stopFlowPreview() {
  if (flowTimer != null) {
    clearInterval(flowTimer);
    flowTimer = null;
  }
  $("ll-flow-play").textContent = "拍に合わせて読む";
  $("ll-flow-practice-lines").hidden = true;
  $("ll-flow-cue").textContent = "";
}
function flowScore() {
  const t = flowTrial(state.working);
  return LyricFlow.score(t.texts, t.readings, t.style, flowMeter(), t.breath);
}
function matchesRehearsal(recording, trial, bpm, meter) {
  return Boolean(
    recording &&
    recording.style === trial.style &&
    recording.breath === Boolean(trial.breath) &&
    recording.bpm === bpm &&
    recording.meter === meter &&
    Array.isArray(recording.readings) &&
    recording.readings.length === trial.readings.length &&
    trial.readings.every((reading, i) => reading === recording.readings[i])
  );
}
function drawFlow() {
  $("ll-studio-message").textContent = "";
  stopFlowPreview();
  const view = $("ll-flow-grid"),
    echoes = $("ll-flow-rhymes"),
    hint = $("ll-flow-hint");
  view.replaceChildren();
  echoes.replaceChildren();
  const trial = flowTrial(state.working);
  const studies = state.working.result?.flowStudies;
  const study =
    Array.isArray(studies) &&
    studies.find(
      (s) =>
        s?.at === trial.at &&
        Array.isArray(s.texts) &&
        s.texts.length === trial.texts.length &&
        trial.texts.every((text, i) => s.texts[i] === text),
    );
  const recording = study?.rehearsal;
  const matches = matchesRehearsal(recording, trial, flowTempo(), flowMeter());
  for (const [id, raw] of [
    ["ll-flow-study", study?.url],
    ["ll-flow-practice-link", matches && recording.url],
  ]) {
    const link = $(id),
      url = typeof raw === "string" && normalizedSourceUrl(raw);
    link.hidden = !url;
    link.href = url || "#";
  }
  try {
    if ($("ll-flow-reading").value.trimEnd().split(/\r?\n/).length > flowTrial(state.working).texts.length)
      throw new Error("選んだ本文と同じ行数で読みを入力してください。");
    const p = flowScore();
    const unknown = p.lines.some((parts) => parts.some((part) => part.units.some((u) => !u.known)));
    hint.textContent = unknown
      ? "漢字や英語は仮の長さです。読みをかなで入れると、母音と譜割りを確かめられます。"
      : "";
    $("ll-flow-session").textContent =
      flowTempo() +
      " BPM · " +
      p.meter +
      "　" +
      {
        pocket: "最初は4分の1拍待って入ります。",
        pickup: "半拍早く、次の行へ渡ります。",
        cut: "最後の一拍は声を抜きます。",
      }[p.style] +
      " 縦線が四分音符、帯が声の位置です。";
    const beat = p.ppq,
      offset = Math.min(0, p.notes[0].tick);
    for (let i = 0; i < p.lines.length; i++) {
      const section = node("div", null, "ll-flow-row");
      const start = p.starts[i] + offset,
        end = Math.max(p.starts[i + 1] ?? p.ticks, p.breaths[i]?.to ?? 0);
      const strip = node("div", null, "ll-flow-strip");
      for (let tick = p.starts[i]; tick < end; tick += beat) {
        const line = node("i", null, "ll-flow-beat");
        line.style.left = String((100 * (tick - start)) / (end - start)) + "%";
        strip.append(line);
      }
      p.lines[i].forEach((part, j) => {
        const ns = p.notes.filter((n) => n.line === i && n.phrase === j);
        const chip = node("span", part.label, "ll-flow-word");
        const rhyme = p.rhymes.some((r) =>
          [r.left, r.right].some((point) => point.line === i && point.index === j),
        );
        if (rhyme) chip.className += " ll-echo";
        const onset = ns[0].tick,
          stop = ns.at(-1).tick + ns.at(-1).length;
        const mark = node("i", null, rhyme ? "ll-flow-mark ll-echo" : "ll-flow-mark");
        mark.style.left = `${(100 * (onset - start)) / (end - start)}%`;
        mark.style.width = `${(100 * (stop - onset)) / (end - start)}%`;
        strip.append(mark);
        section.append(chip);
      });
      const breath = p.breaths[i];
      if (breath) {
        const mark = node("i", null, "ll-flow-inhale");
        mark.style.left = String((100 * (breath.from - start)) / (end - start)) + "%";
        mark.style.width = String((100 * (Math.min(end, breath.to) - breath.from)) / (end - start)) + "%";
        strip.append(mark);
        section.append(node("span", "／ 吸う", "ll-breath-word"));
      }
      section.append(strip);
      view.append(section);
    }
    for (const r of p.rhymes)
      echoes.append(node("li", `${r.kind}　${r.left.reading} ／ ${r.right.reading}　${r.sound}`));
    if (!p.rhymes.length && !unknown)
      hint.textContent = "この二行では重なる母音が少なめです。間を変えるだけでも試せます。";
    $("ll-flow-play").disabled = false;
    $("ll-flow-midi").disabled = false;
    $("ll-flow-save").disabled = false;
  } catch (err) {
    hint.textContent = err.message;
    $("ll-flow-play").disabled = true;
    $("ll-flow-midi").disabled = true;
    $("ll-flow-save").disabled = true;
  }
}
function selectFlow() {
  const t = flowTrial(state.working);
  $("ll-flow-style").value = t.style;
  $("ll-flow-reading").value = t.raw ?? t.readings.join("\n").trimEnd();
  $("ll-flow-quote").textContent = t.texts.join("\n");
  $("ll-flow-breath-field").hidden = t.texts.length < 2;
  $("ll-flow-breath").checked = t.breath === true && t.texts.length > 1;
  drawFlow();
}
function renderFlow(item) {
  stopFlowPreview();
  const lines = flowLines(item);
  const panel = $("ll-flow");
  panel.hidden = state.editing || !lines.length || Boolean(item.result?.listeningRoute);
  $("ll-open-flow").hidden = panel.hidden;
  if (panel.hidden) return;
  const firstSaved = flowTakes(item).find((t) => samePassage(t, lines));
  const current = Math.min(state.flowAt ?? firstSaved?.at ?? 0, lines.length - 1);
  const select = $("ll-flow-line");
  select.replaceChildren();
  lines.forEach((s, i) => {
    const option = node("option", `${i + 1}　${s}`);
    option.value = String(i);
    select.append(option);
  });
  select.value = String(current);
  const saved = $("ll-flow-saved");
  saved.replaceChildren();
  for (const t of flowTakes(item)) {
    const currentText = samePassage(t, lines);
    const button = node(
      "button",
      `${currentText ? t.at + 1 + "行目" : "以前の行"} · ${LyricFlow.styles[t.style]}　${t.texts[0]}`,
    );
    button.type = "button";
    if (currentText)
      button.onclick = () => {
        select.value = String(t.at);
        state.flowAt = t.at;
        selectFlow();
      };
    else button.disabled = true;
    saved.append(button);
  }
  selectFlow();
}
function changeFlow() {
  const current = flowTrial(state.working),
    values = $("ll-flow-reading").value.split(/\r?\n/);
  const readings = current.texts.map((_, i) => values[i]?.trim() || "");
  state.flowEdits[current.at] = {
    at: current.at,
    texts: current.texts,
    readings,
    raw: $("ll-flow-reading").value,
    style: $("ll-flow-style").value,
    breath: current.texts.length > 1 && $("ll-flow-breath").checked === true,
  };
  markDirty();
  drawFlow();
}
async function keepFlow() {
  if (!state.working || state.busy) return;
  const item = NB.clone(state.working),
    chosen = flowTrial(item);
  if ($("ll-flow-save").disabled) return;
  flowScore();
  item.result ||= {};
  item.result.flowTakes = [
    ...flowTakes(item).filter((t) => !(t.at === chosen.at && samePassage(t, flowLines(item)))),
    {
      at: chosen.at,
      texts: chosen.texts,
      readings: chosen.readings,
      style: chosen.style,
      breath: chosen.breath === true,
    },
  ];
  const edit = state.flowEdits[chosen.at];
  delete state.flowEdits[chosen.at];
  const saved = await commitItem(item, "この譜割りを残しました");
  if (!saved && state.otherTab && edit) {
    state.flowEdits[chosen.at] = edit;
    markDirty();
  }
}
function previewFlow() {
  if (flowTimer != null) return stopFlowPreview();
  const plan = flowScore(),
    session = LyricFlow.rehearsal(plan, $("ll-flow-mode").value === "exchange"),
    bpm = flowTempo(),
    start = performance.now();
  $("ll-flow-play").textContent = "止める";
  const lyrics = $("ll-flow-practice-lines");
  lyrics.textContent = flowTrial(state.working).texts.join("\n");
  lyrics.hidden = false;
  function frame() {
    const elapsed = ((performance.now() - start) * bpm * plan.ppq) / 60000;
    const cue = LyricFlow.cue(plan, session, elapsed);
    if (!cue) return stopFlowPreview();
    $("ll-flow-cue").textContent = [cue.turn, cue.text].filter(Boolean).join("　·　");
  }
  frame();
  const stage = $("ll-flow-stage");
  const bounds = stage.getBoundingClientRect();
  if (bounds.top < 0 || bounds.bottom > window.innerHeight) stage.scrollIntoView({ block: "center" });
  flowTimer = setInterval(frame, 35);
}
function exportFlowMidi() {
  const p = flowScore(),
    exchange = $("ll-flow-mode").value === "exchange",
    url = URL.createObjectURL(new Blob([LyricFlow.midi(p, flowTempo(), exchange)], { type: "audio/midi" }));
  const a = node("a");
  a.href = url;
  a.download = `flow-${flowTrial(state.working).at + 1}-${p.style}${exchange ? "-exchange" : ""}.mid`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  status(
    exchange
      ? "ガイドと、自分の番のクリック入りMIDIを書き出しました"
      : "カウント一小節つきの譜割りMIDIを書き出しました",
  );
}
