// Shared by the preview and the write-only Pages Function. Never serialize
// a notebook entry or an arbitrary form. There are just two wire formats.
export const partNames = { voice:"歌", guitar:"ギター", bass:"ベース", drums:"ドラム" };
const site = "https://music-stack.pages.dev";
const mirror = "https://quietbriony.github.io";
const local = /^http:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?$/;

export function endpoint(origin, path) {
  if (origin === site || local.test(origin)) return origin + "/api/arcb-requests";
  if (origin === mirror && path.startsWith("/Music/")) return site + "/api/arcb-requests";
  return null; // Don't send from forks, file copies or preview deployments.
}

export function allowedOrigin(target, origin) {
  return target === site ? origin === site || origin === mirror
    : local.test(target) && target === origin;
}

function plain(value, max, optional = false) {
  if (typeof value !== "string" || value.length > max || value !== value.trim()) return false;
  if (!optional && !value.replace(/[\s\u200b-\u200f\ufeff]/gu,"")) return false;
  const text = value.normalize("NFKC");
  return !/[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069<>@]|https?:|:\/\/|www\.|(?:data|mailto|tel):|\b[\w-]+(?:\.[\w-]+)*\.[a-z]{2,63}\b|(?:\d[\s()-]*){10}/iu.test(text);
}

const keys = (data, fields) => Object.keys(data).sort().join(",") === fields;
export function problem(data, cues) {
  const invalid = "曲と位置を選び直してください。";
  const privateText = "リンクや連絡先、改行を入れずに書いてください。";
  if (!data || typeof data !== "object" || Array.isArray(data) ||
      typeof data.song !== "string" || !Object.hasOwn(cues,data.song) ||
      typeof data.id !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(data.id))
    return invalid;
  if (data.kind === "retake" && keys(data,"id,kind,note,part,place,song")) {
    if (typeof data.part !== "string" || !Object.hasOwn(partNames,data.part)) return invalid;
    if (!data.place) return "録り直したい場所を入れてください。";
    return plain(data.place,40) && plain(data.note,120,true) ? "" : privateText;
  }
  if (data.kind === "lyric" && keys(data,"atMs,id,kind,line,revision,song")) {
    if (!Number.isInteger(data.line) || !Number.isInteger(data.atMs) ||
        cues[data.song][data.line - 1]?.[0] !== data.atMs) return invalid;
    if (!data.revision) return "英詞の修正案を一行入れてください。";
    return plain(data.revision,240) ? "" : privateText;
  }
  return invalid;
}
