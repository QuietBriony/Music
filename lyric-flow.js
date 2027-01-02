/* Japanese rap phrasing. All times are measured from the first written downbeat. */
(function (root) {
  const ppq = 96;
  const styles = {
    pocket: "少し待って入る",
    pickup: "半拍早く入る",
    cut: "最後の一拍をあける",
  };
  const vowelRows = [
    "あかさたなはまやらわがざだばぱぁゃゎ",
    "いきしちにひみりゐぎじぢびぴぃ",
    "うくすつぬふむゆるぐずづぶぷぅゅゔ",
    "えけせてねへめれゑげぜでべぺぇ",
    "おこそとのほもよろをごぞどぼぽぉょ",
  ];
  const vowels = ["a", "i", "u", "e", "o"];
  const split = (s) =>
    s
      .trim()
      .split(/[\s、。，,.！？!?／/・]+/u)
      .filter(Boolean);
  const kana = (s) =>
    s.normalize("NFKC").replace(/[ァ-ヶ]/gu, (c) => String.fromCharCode(c.charCodeAt(0) - 96));
  function moras(word) {
    const units = [];
    for (const c of kana(word)) {
      const row = vowelRows.findIndex((chars) => chars.includes(c));
      const previous = units.at(-1);
      if (/[ゃゅょぁぃぅぇぉゎ]/u.test(c) && previous?.vowel) {
        previous.text += c;
        previous.vowel = vowels[row];
      } else {
        const vowel = c === "ー" ? previous?.vowel : vowels[row];
        units.push({ text: c, vowel: vowel || "", known: Boolean(vowel) || /[んっ]/u.test(c) });
      }
    }
    return units;
  }
  function tokens(text) {
    const chunks = split(text);
    if (chunks.length !== 1 || chunks[0].length < 6 || !globalThis.Intl?.Segmenter) return chunks;
    const words = [];
    for (const part of new Intl.Segmenter("ja", { granularity: "word" }).segment(chunks[0])) {
      if (!part.isWordLike) continue;
      if (/^(が|を|に|は|と|の|で|も|へ|て|た|だ|ます|です)$/u.test(part.segment) && words.length)
        words[words.length - 1] += part.segment;
      else words.push(part.segment);
    }
    return words.length ? words : chunks;
  }
  function readLine(text, reading) {
    const source = tokens(text);
    const given = split(reading || "");
    const phrases = given.length ? given : source;
    return phrases.map((word, index) => ({
      label: phrases.length === source.length ? source[index] : word,
      reading: word,
      units: moras(word),
    }));
  }
  // Search inside phrases too. Keep the actual matched sounds so the user can say them back.
  function echoes(lines) {
    const phrases = lines.flatMap((parts, line) => parts.map((part, index) => ({ ...part, line, index })));
    const best = [];
    for (let b = 1; b < phrases.length; b++)
      for (let a = 0; a < b; a++) {
        const left = phrases[a],
          right = phrases[b];
        if (kana(left.reading) === kana(right.reading)) {
          if (left.units.length > 1)
            best.push({
              left,
              right,
              kind: "言葉の返し",
              sound: left.reading,
              leftEnd: left.units.length - 1,
              rightEnd: right.units.length - 1,
              strength: 3,
            });
          continue;
        }
        let match;
        left.units.forEach((u, i) =>
          right.units.forEach((v, j) => {
            if (
              !u.vowel ||
              u.vowel !== v.vowel ||
              (i && j && left.units[i - 1].vowel && left.units[i - 1].vowel === right.units[j - 1].vowel)
            )
              return;
            let n = 0;
            while (left.units[i + n]?.vowel && left.units[i + n].vowel === right.units[j + n]?.vowel) n++;
            if (n < 2) return;
            const tailL = i + n === left.units.length,
              tailR = j + n === right.units.length;
            if (n === 2 && !tailL && !tailR) return;
            const chain = left.units.slice(i, i + n).map((x) => x.vowel);
            if (new Set(chain).size === 1 && !(tailL && tailR)) return;
            const strength = n + 0.4 * (tailL + tailR) + 0.2 * Number(left.line !== right.line);
            if (!match || strength > match.strength)
              match = {
                left,
                right,
                kind:
                  tailL &&
                  tailR &&
                  left.line !== right.line &&
                  left.index === lines[left.line].length - 1 &&
                  right.index === lines[right.line].length - 1
                    ? "行末の韻"
                    : "内韻",
                sound: chain.join("·"),
                leftEnd: i + n - 1,
                rightEnd: j + n - 1,
                strength,
              };
          }),
        );
        if (match) best.push(match);
      }
    return best.sort((a, b) => b.strength - a.strength).slice(0, 3);
  }
  function score(texts, readings, style = "pocket", meter = "4/4", breath = false) {
    if (!Object.hasOwn(styles, style)) style = "pocket";
    const meters = { "4/4": 384, "3/4": 288, "5/4": 480, "6/8": 288 };
    if (!Object.hasOwn(meters, meter)) meter = "4/4";
    const bar = meters[meter];
    const lines = texts.map((s, i) => readLine(s, readings[i]));
    if (!lines.length || lines.some((parts) => !parts.length))
      throw new Error("声に出す言葉を入力してください。");
    if (lines.some((parts) => parts.reduce((n, p) => n + p.units.length, 0) > 80))
      throw new Error("一行が長いので、本文を息継ぎの位置で改行してください。");
    const rhymes = echoes(lines);
    let cursor = 0;
    const breaths = [],
      notes = [],
      starts = [];
    lines.forEach((parts, line) => {
      const count = parts.reduce((n, p) => n + p.units.length, 0);
      const span = bar * Math.max(1, Math.ceil(count / ((bar / ppq) * 5)));
      const pickup = style === "pickup" ? -ppq / 2 : style === "pocket" ? (line ? 12 : 24) : 0;
      let stop = cursor + span - (style === "cut" ? ppq : style === "pickup" ? ppq * 0.63 : 18);
      if (breath === true && line + 1 < lines.length) {
        const nextOnset = cursor + span + (style === "pocket" ? 12 : pickup);
        const inhale = { from: nextOnset - ppq / 2, to: nextOnset };
        stop = Math.min(stop, inhale.from);
        breaths.push(inhale);
      }
      let tick = cursor + pickup;
      starts.push(cursor);
      const gap = Math.min(
        style === "pocket" ? 20 : style === "cut" ? 9 : 3,
        ((stop - tick) / Math.max(1, parts.length)) * 0.2,
      );
      const atoms = parts.flatMap((p, j) =>
        p.units.map((unit, k) => {
          const end = k === p.units.length - 1;
          const echo = rhymes.some(
            (r) =>
              (r.left.line === line && r.left.index === j && r.leftEnd === k) ||
              (r.right.line === line && r.right.index === j && r.rightEnd === k),
          );
          const weight =
            (style === "cut"
              ? [1.45, 0.73, 0.82][k % 3]
              : style === "pickup"
                ? [0.85, 0.84, 1.18, 1.0][k % 4]
                : [1.18, 0.84][k % 2]) * (echo ? 1.72 : end ? 1.24 : 1);
          return { unit, phrase: j, end, weight, accent: k === 0 || echo };
        }),
      );
      const total = atoms.reduce((n, a) => n + a.weight, 0);
      const scale = (stop - tick - gap * (parts.length - 1)) / total;
      for (const a of atoms) {
        const on = Math.round(tick);
        tick += a.weight * scale;
        notes.push({
          line,
          phrase: a.phrase,
          mora: a.unit.text,
          tick: on,
          length: Math.max(1, Math.round(tick) - on),
          accent: a.accent,
        });
        if (a.end) tick += gap;
      }
      cursor += span;
    });
    return { style, meter, bar, ppq, lines, starts, ticks: cursor, notes, rhymes, breaths };
  }
  // Each pass has its own count-in so an early pickup still has room after the guide.
  function rehearsal(plan, exchange = false) {
    const passTicks = plan.bar + plan.ticks;
    return { passTicks, ticks: passTicks * (exchange ? 2 : 1) };
  }
  function cue(plan, session, elapsed) {
    if (elapsed >= session.ticks) return null;
    const answer = elapsed >= session.passTicks;
    const tick = (elapsed % session.passTicks) - plan.bar;
    const first = plan.notes[0];
    const turn = answer ? "自分の番" : session.ticks > session.passTicks ? "お手本" : "";
    if (tick < first.tick)
      return { turn, tick, text: "入りまで　" + Math.ceil((first.tick - tick) / plan.ppq) + "拍" };
    if (plan.breaths.some((b) => b.from <= tick && tick < b.to)) return { turn, tick, text: "吸う" };
    const n = plan.notes.find((n) => n.tick <= tick && tick < n.tick + n.length);
    if (!n) return { turn, tick, text: "間" };
    const word = plan.lines[n.line][n.phrase];
    // 読みがなが分からない言葉では、仮の一文字は見せない。
    const reading = !answer && word.units.every((u) => u.known) ? "　" + n.mora : "";
    return { turn, tick, line: n.line, phrase: n.phrase, text: word.label + reading };
  }
  function midi(plan, bpm, exchange = false) {
    bpm = Math.max(30, Math.min(300, Number(bpm) || 84));
    const tempo = Math.round(60000000 / bpm),
      [num, den] = plan.meter.split("/").map(Number);
    const offset = plan.bar; // One count-in bar, including negative pickups.
    const events = [
      [0, [255, 81, 3, tempo >> 16, (tempo >> 8) & 255, tempo & 255]],
      [0, [255, 88, 4, num, Math.log2(den), 24, 8]],
    ];
    const unit = den === 8 ? ppq / 2 : ppq;
    const session = rehearsal(plan, exchange);
    if (exchange) {
      for (const [tick, label] of [
        [0, "Guide"],
        [session.passTicks, "Your turn"],
      ])
        events.push([tick, [255, 6, label.length, ...Array.from(label, (c) => c.charCodeAt(0))]]);
    }
    for (let t = 0; t < session.ticks; t += unit) {
      events.push(
        [t, [153, t % plan.bar === 0 ? 76 : 77, t % plan.bar === 0 ? 85 : 48]],
        [t + 6, [137, t % plan.bar === 0 ? 76 : 77, 0]],
      );
    }
    for (const n of plan.notes) {
      if (n.mora === "っ") continue;
      const t = offset + n.tick,
        key = n.accent ? 62 : 60;
      events.push([t, [144, key, n.accent ? 100 : 64]], [t + Math.max(1, n.length - 1), [128, key, 0]]);
    }
    events.sort((a, b) => a[0] - b[0]);
    const data = [];
    const varlen = (n) => {
      const out = [n & 127];
      while ((n >>>= 7) > 0) out.unshift((n & 127) | 128);
      return out;
    };
    let last = 0;
    for (const [t, bytes] of events) {
      data.push(...varlen(t - last), ...bytes);
      last = t;
    }
    data.push(...varlen(Math.max(0, session.ticks - last)), 255, 47, 0);
    const len = data.length;
    return new Uint8Array([
      77,
      84,
      104,
      100,
      0,
      0,
      0,
      6,
      0,
      0,
      0,
      1,
      0,
      ppq,
      77,
      84,
      114,
      107,
      len >>> 24,
      (len >>> 16) & 255,
      (len >>> 8) & 255,
      len & 255,
      ...data,
    ]);
  }
  root.LyricFlow = { styles, score, rehearsal, cue, midi };
})(globalThis);
