/* Private notebook data helpers. No poems or credentials are bundled here. */
(function (root) {
  const clone = value => JSON.parse(JSON.stringify(value));
  const body = item => item?.result?.final || item?.result?.draft || item?.seed || "";
  // 「（1番）」「【サビ】」のような、歌わない見出しの行。
  const heading = line => /^[（(［[【〔<＜]\s*[^）)\]］】〕>＞]*([0-9０-９一二三四五六]番|サビ|メロ|前奏|間奏|後奏|くり返し|繰り返し|verse|chorus|bridge|hook|intro|outro|pre-?chorus)[^）)\]］】〕>＞]*[）)\]］】〕>＞]$/i.test(String(line).trim());
  const validItem = item => Boolean(item) && typeof item === "object" && typeof item.id === "string"
    && (!item.result || (typeof item.result === "object" && !Array.isArray(item.result)
      && [item.result.notes, item.result.revisions].every(list => list == null || (Array.isArray(list) && list.every(n => n && typeof n.text === "string")))));
  function checkpoint(previous, edited, now) {
    const next = clone(edited);
    const result = next.result ||= {};
    const before = previous ? body(previous) : body(next);
    result.original ??= { text: previous?.result?.draft || before, createdAt: previous?.createdAt || now };
    result.revisions ||= [];
    if (previous && before !== body(next)) {
      result.revisions.push({ text: before, title: previous.title, createdAt: previous.updatedAt || now });
      result.status = "working";
    }
    next.createdAt = previous?.createdAt || next.createdAt || now;
    next.updatedAt = now;
    return next;
  }
  function mergeCloud(local, incoming, pending) {
    const byId = new Map(local.map(item => [item.id, clone(item)]));
    for (const item of incoming) {
      if (!pending[item.id]) byId.set(item.id, clone(item));
    }
    return [...byId.values()].sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }
  function fork(item, id, now) {
    const copy = clone(item);
    copy.id = id;
    copy.title = `${item.title || "無題"}（写し）`;
    copy.createdAt = now;
    copy.updatedAt = now;
    copy.settings = { ...copy.settings, forkedFrom: item.id };
    delete copy.settings.putAway; // 写しは、いつも一覧に出す。
    return copy;
  }
  // listening-tracks:begin
  const listeningTracks = {
    "tabasco": [
      "TABASCO",
      44.721633
    ],
    "hey": [
      "Hey",
      304.924444
    ],
    "i-got-a-feeling": [
      "I got a feeling",
      368.73288
    ],
    "under-the-moon": [
      "Under the Moon",
      313.330068
    ],
    "electric-sheep": [
      "Electric Sheep",
      150.093787
    ],
    "human-fly": [
      "Human Fly",
      239.490612
    ],
    "sister": [
      "Sister",
      281.286531
    ]
  };
  // listening-tracks:end
  const listeningModes = { original:"ライブ原音", stems:"パート別・再ミックス", synth:"AI再現" };
  const listeningMixes = { blend:"調和ミックス", dub:"Dub", live:"以前のライブ設定", dense:"厚め", karaoke:"歌抜き", "drums-only":"ドラムだけ", "minus-drums":"ドラム抜き", "minus-bass":"ベース抜き", "minus-guitar":"ギターほか抜き" };
  const listeningKinds = { note:"ひとこと", keep:"残したい", adjust:"調整したい", playback:"再生の不具合" };
  const listeningKind = note => Object.hasOwn(listeningKinds,note?.listeningKind) ? note.listeningKind : "note";
  const actionable = note => ["adjust","playback"].includes(listeningKind(note));
  const waiting = note => actionable(note) && !note.checkedAt;

  // Construct a public bookmark from known keys. No arbitrary return URL,
  // private query, transport state or text ever passes through this function.
  function bandBookmark(query) {
    const song = query.get("song"), mode = query.get("mode");
    if (query.get("band") !== "tabasco" || !Object.hasOwn(listeningTracks,song) || !Object.hasOwn(listeningModes,mode)) return null;
    const [title,duration] = listeningTracks[song];
    const params = new URLSearchParams({band:"tabasco",song,mode});
    const raw = query.get("t");
    let position = "";
    if (query.get("cue") === "1" && /^\d{1,3}(?:\.\d{1,6})?$/.test(raw) && Number(raw) <= duration) {
      const t = Number(raw);
      params.set("t",String(t)); params.set("cue","1");
      const s = String(Number((t % 60).toFixed(6))).split(".");
      position = ` · ${Math.floor(t/60)}:${s[0].padStart(2,"0")}${s[1] ? "."+s[1] : ""}`;
    }
    const instrumental = song === "tabasco" || song === "electric-sheep";
    let version = listeningModes[mode];
    const master = query.get("master");
    if (mode === "original" && (master === "live" || master === "original")) {
      params.set("master",master);
      version = master === "live" ? "ライブ補正" : "元の仮ミックス";
    }
    const mix = query.get("mix");
    if (mode === "stems" && Object.hasOwn(listeningMixes,mix) && (mix !== "dub" || song === "human-fly")) {
      params.set("mix",mix);
      version = instrumental && mix === "karaoke" ? "分離の残りを消音" : listeningMixes[mix];
    }
    if (mode === "synth") {
      if (query.get("arrangement") === "score") {
        params.set("arrangement","score");
        version += "・譜面だけ";
      } else {
        if (query.get("guitar") === "score") {
          params.set("guitar","score");
          version += "・楽器を再演";
        }
        if (!instrumental && query.get("vocal") === "resynth") {
          params.set("vocal","resynth");
          version += "・再合成の歌";
        }
      }
    }
    return {value:`https://music-stack.pages.dev/band-room.html?${params}`, label:`${title} · ${version}${position}`, tool:"band-room"};
  }

  function listeningQueue(items,onlyWaiting=true) {
    return items.filter(item => item.result?.listeningRoute && Array.isArray(item.result.notes))
      .map(item => ({item,notes:item.result.notes.filter(note => !onlyWaiting || waiting(note))}))
      .filter(row => row.notes.length);
  }
  root.LyricNotebook = { clone, body, heading, validItem, checkpoint, mergeCloud, fork, listeningKinds, listeningKind, actionable, waiting, bandBookmark, listeningQueue };
})(globalThis);
