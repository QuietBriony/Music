/* 書きかけの置き場所。保存済みの詩（music-stack.lyric-lab.notebook.v2）の名前と形は変えず、
   書きかけだけを作品ごとの別の名前に置く。画面には触らない。 */
const DraftStore = (() => {
  const PREFIX = "music-stack.lyric-lab.draft.v1:";
  const BEFORE_KEY = "music-stack.lyric-lab.workspace-before-drafts.v1";
  // Writing that did not fit in storage. It lives only as long as this page.
  const held = new Map();
  const isObject = value => value !== null && typeof value === "object" && !Array.isArray(value);
  const parse = raw => { try { return JSON.parse(raw); } catch { return null; } };
  const another = id => `${PREFIX}${id}~${crypto.randomUUID().slice(0, 8)}`;
  const valid = draft => isObject(draft) && isObject(draft.item) && typeof draft.item.id === "string" && draft.item.id !== "" &&
    (draft.item.result == null || isObject(draft.item.result)) &&
    ["title", "text", "note", "noteLine", "sound", "audio", "seed"].every(key => draft[key] == null || typeof draft[key] === "string") &&
    ["settings", "flowEdits", "singingDraft"].every(key => draft[key] == null || isObject(draft[key]));
  // Two drafts written in the same instant still have an order.
  let last = 0;
  const stamp = () => new Date(last = Math.max(Date.now(), last + 1)).toISOString();
  const owns = key => typeof key === "string" && key.startsWith(PREFIX);

  // rows: [{ key, raw, draft }], newest first. Unreadable entries are counted, never removed.
  function list() {
    const rows = new Map();
    let unreadable = 0;
    try {
      for (let i = 0; i < localStorage.length; i += 1) {
        const key = localStorage.key(i);
        if (!owns(key)) continue;
        const raw = localStorage.getItem(key), draft = parse(raw);
        if (valid(draft)) rows.set(key, { key, raw, draft });
        else unreadable += 1;
      }
    } catch { /* A browser that refuses storage still keeps the held rows below. */ }
    for (const [key, row] of held) rows.set(key, row);
    const time = row => String(row.draft.savedAt || "");
    return { rows: [...rows.values()].sort((a, b) => time(b).localeCompare(time(a))), unreadable };
  }
  // at: what this page last read or wrote, { key, raw }. If another page (or an
  // unreadable entry) has the name now, keep both by writing under a new one.
  function put(draft, at = null) {
    let key = at?.key || PREFIX + draft.item.id, now = null;
    const row = { ...draft, savedAt: draft.savedAt ?? stamp() };
    const raw = JSON.stringify(row);
    try { now = localStorage.getItem(key); } catch { /* setItem reports it */ }
    if (at) held.delete(at.key);
    if (now !== null && now !== (at?.raw ?? null)) { key = another(draft.item.id); now = null; }
    try {
      localStorage.setItem(key, raw);
      return { key, raw, failed: false };
    } catch {
      held.set(key, { key, raw: now, draft: JSON.parse(raw), failed: true });
      return { key, raw: now, failed: true };
    }
  }
  // Removes only the text this page knows about, never a newer one from another page.
  function drop(at) {
    if (!at) return;
    held.delete(at.key);
    try { if (at.raw != null && localStorage.getItem(at.key) === at.raw) localStorage.removeItem(at.key); } catch { /* nothing to remove */ }
  }
  function changed(at) {
    try { return localStorage.getItem(at.key) !== at.raw; } catch { return false; }
  }
  // 容量いっぱいのとき：書きかけの分を空けて保存を試す。だめなら書きかけを元へ戻す。
  function without(at, save) {
    if (at?.raw == null) return false;
    try {
      if (localStorage.getItem(at.key) !== at.raw) return false;
      localStorage.removeItem(at.key);
    } catch { return false; }
    if (save()) return true;
    try { localStorage.setItem(at.key, at.raw); }
    catch { held.set(at.key, { key: at.key, raw: null, draft: parse(at.raw), failed: true }); }
    return false;
  }
  function retry(...skip) {
    for (const row of [...held.values()]) if (!skip.includes(row.key)) put(row.draft, row);
  }
  // newer が older の続きを書いただけか。older の言葉と設定が全部入っているときだけ true。
  function covers(newer, older) {
    const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
    const has = (a, b) => b == null || b === "" || (typeof a === "string" && typeof b === "string" ? a.includes(b) : same(a, b));
    const empty = value => value == null || !Object.keys(value).length;
    return same(newer.item, older.item) &&
      ["title", "text", "note", "noteLine", "sound", "audio", "seed"].every(key => has(newer[key], older[key])) &&
      Object.entries(older.settings || {}).every(([key, value]) => has(newer.settings?.[key], value)) &&
      ["flowEdits", "singingDraft"].every(key => empty(older[key]) || same(newer[key], older[key]));
  }
  // v485までの「1件だけの書きかけ」を引き継ぐ。source は移す前の文字列で、写しとして別名に1つ残す。
  // 前に引き継いだ書きかけの続きなら、それと入れかえる。言葉が1つでも減るなら、別の書きかけとして並べる。
  // openKey は画面に開いている書きかけで、入れかえない。moved が false のときは、呼んだ側が元の場所に残しておくこと。
  function moveIn(source, draft, heldKey, openKey) {
    const kept = held.get(heldKey);
    const row = kept?.draft ?? { ...draft, savedAt: draft.savedAt ?? "" };
    const older = kept ? null : list().rows.find(old => old.key !== openKey && covers(row, old.draft));
    if (older) Object.assign(row, { openedAt: older.draft.openedAt, base: older.draft.base });
    const raw = JSON.stringify(row);
    let key = kept?.key ?? older?.key ?? PREFIX + row.item.id, there = null;
    try {
      if (parse(localStorage.getItem(BEFORE_KEY))?.source === source) return { moved: true, key };
      there = localStorage.getItem(key);
      const known = there === null || there === raw || there === (kept ?? older)?.raw;
      if (!known || (!kept && !older && held.has(key))) { key = another(row.item.id); there = null; }
      if (there !== raw) localStorage.setItem(key, raw);
      try { keepBefore(source); }
      catch (error) {
        if (there === null) localStorage.removeItem(key);
        else if (there !== raw) localStorage.setItem(key, there);
        throw error;
      }
      held.delete(key);
      return { moved: true, key };
    } catch {
      held.set(key, { key, raw: there, draft: row, failed: true });
      return { moved: false, key };
    }
  }
  function keepBefore(source) {
    localStorage.setItem(BEFORE_KEY, JSON.stringify({ movedAt: new Date().toISOString(), source }));
  }
  return { PREFIX, BEFORE_KEY, valid, owns, list, put, drop, changed, without, retry, moveIn, keepBefore, get unsaved() { return held.size; } };
})();
