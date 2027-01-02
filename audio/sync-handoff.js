/* =========================================================
   SYNC の受け渡し（Hazama FM と Core Rig の共用）
   SYNC を押した後に「次は○○ → 開く」と「Deskでくわしく」を出す。兄弟アプリは別の
   サイトにあり、保存領域を共有できないので、行き先の URL に小さな設定だけを付ける。
   音・歌詞・端末の名前は渡さない。開いた先でも勝手には鳴らない。
========================================================= */

(function () {
  "use strict";

  const APPS = {
    music: "Core Rig",
    chill: "chill",
    drum_floor: "Drum Floor",
    namima: "namima",
    openclaw: "Desk"
  };
  const GENRES = ["ambient", "techno", "lofi", "jazz", "funk", "piano"];
  const ENERGIES = ["low", "mid", "high"];
  const DESK_LIMIT = 16000;

  // 受け側は、決まった言葉と 40〜220 の整数だけを読む。分からない項目は付けない。
  function siblingUrl(base, { from, genre, energy, bpm } = {}) {
    const url = new URL(base);
    url.searchParams.set("from", from);
    if (GENRES.includes(genre)) url.searchParams.set("g", genre);
    if (ENERGIES.includes(energy)) url.searchParams.set("energy", energy);
    const tempo = Math.round(Number(bpm));
    if (tempo >= 40 && tempo <= 220) url.searchParams.set("bpm", String(tempo));
    return url.href;
  }

  function base64url(bytes) {
    let text = "";
    for (let i = 0; i < bytes.length; i += 4096) text += String.fromCharCode(...bytes.subarray(i, i + 4096));
    return btoa(text).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  async function deflate(bytes) {
    const packed = new Blob([bytes]).stream().pipeThrough(new CompressionStream("deflate-raw"));
    return new Uint8Array(await new Response(packed).arrayBuffer());
  }

  async function deskUrl(base, payload) {
    const bytes = new TextEncoder().encode(JSON.stringify(payload));
    let value;
    try {
      value = `1.z.${base64url(await deflate(bytes))}`;
    } catch (error) {
      value = `1.j.${base64url(bytes)}`;      // 圧縮が無い端末
    }
    return value.length > DESK_LIMIT ? base : `${base}#sync=${value}`;
  }

  let turn = 0;

  // root の中の [data-sync-*] へ書く。here は、いま開いている画面が行き先と同じ時 true。
  async function show(root, { payload, from, genre, energy, bpm, here = false }) {
    const part = (name) => root?.querySelector(`[data-sync-${name}]`);
    const route = payload?.packet?.routing?.openclaw?.next_action;
    const urls = window.MusicStackRoutes?.ROUTE_URLS;
    if (!root || !route || !urls?.[route.destination]) return;
    const mine = ++turn;
    const { destination } = route;
    const toDesk = destination === "openclaw";
    const open = part("open");
    const desk = part("desk");

    part("title").textContent = here ? "このまま、ここで" : `次は ${APPS[destination]}`;
    part("reason").textContent = route.reason;
    open.hidden = here;
    open.setAttribute("aria-label", `${APPS[destination]}を開く`);
    open.href = toDesk || destination === "music"
      ? urls[destination]
      : siblingUrl(urls[destination], { from, genre, energy, bpm });
    desk.hidden = toDesk;
    desk.href = urls.openclaw;
    root.hidden = false;

    const detailed = await deskUrl(urls.openclaw, payload);
    if (mine === turn) (toDesk ? open : desk).href = detailed;
  }

  window.MusicSyncHandoff = { show, siblingUrl, deskUrl };
})();
