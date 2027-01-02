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
  // v485までの「1件だけの書きかけ」を引き継ぐ。source は移す前の文字列で、写しとして別名に1つ残す。
  // moved が false のときは、呼んだ側が元の場所に残しておくこと。
  function moveIn(source, draft, heldKey) {
    const kept = held.get(heldKey);
    const own = kept?.key ?? PREFIX + draft.item.id;
    const row = kept?.draft ?? { ...draft, savedAt: draft.savedAt ?? "" }, raw = JSON.stringify(row);
    let key = own;
    try {
      if (parse(localStorage.getItem(BEFORE_KEY))?.source === source) return { moved: true, key };
      const there = localStorage.getItem(own);
      if (there !== null && there !== raw) key = another(draft.item.id);
      if (there !== raw) localStorage.setItem(key, raw);
      try { keepBefore(source); }
      catch (error) { if (there !== raw) localStorage.removeItem(key); throw error; }
      held.delete(key);
      return { moved: true, key };
    } catch {
      held.set(key, { key, raw: null, draft: row, failed: true });
      return { moved: false, key };
    }
  }
  function keepBefore(source) {
    localStorage.setItem(BEFORE_KEY, JSON.stringify({ movedAt: new Date().toISOString(), source }));
  }
  return { PREFIX, BEFORE_KEY, valid, owns, list, put, drop, without, retry, moveIn, keepBefore, get unsaved() { return held.size; } };
})();
