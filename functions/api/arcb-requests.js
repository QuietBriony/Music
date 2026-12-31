import { cues } from "../../audio/karaoke-cues.mjs";
import { allowedOrigin, problem } from "../../audio/karaoke-requests.mjs";

const limit = 4096;
async function read(request) {
  if (Number(request.headers.get("Content-Length")) > limit) return { error:413 };
  if (!request.body) return { error:400 };
  const reader = request.body.getReader();
  const bytes = new Uint8Array(limit);
  let size = 0;
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      if (size + value.length > limit) {
        await reader.cancel();
        return { error:413 };
      }
      bytes.set(value,size);
      size += value.length;
    }
    const raw = new TextDecoder("utf-8",{ fatal:true }).decode(bytes.subarray(0,size));
    const data = JSON.parse(raw);
    return problem(data,cues) ? { error:400 } : { data };
  } catch {
    return { error:400 };
  } finally {
    reader.releaseLock();
  }
}

// An indexed, atomic limit on the whole box. We do not store visitor
// identifiers, IP addresses, original lyrics or browser notebook data.
const insert = [
  "INSERT INTO arcb_requests (id,kind,song_id,part,place,line_no,at_ms,body)",
  "SELECT ?,?,?,?,?,?,?,?",
  "WHERE (SELECT count(*) FROM arcb_requests WHERE created_at > unixepoch()-60) < 40",
  "AND (SELECT count(*) FROM arcb_requests WHERE created_at > unixepoch()-86400) < 400",
  "ON CONFLICT(id) DO NOTHING"
].join(" ");

export async function onRequest({ request, env }) {
  const url = new URL(request.url);
  const origin = request.headers.get("Origin");
  const headers = {
    "Cache-Control":"private, no-store", "Vary":"Origin",
    "Content-Type":"application/json; charset=utf-8", "X-Content-Type-Options":"nosniff",
    "Allow":"POST, OPTIONS"
  };
  const reply = status => new Response(status === 204 ? null : JSON.stringify({ ok:status === 200 }),
    { status, headers });
  if (!["POST","OPTIONS"].includes(request.method)) return reply(405);
  if (!allowedOrigin(url.origin,origin) || url.search) return reply(403);
  headers["Access-Control-Allow-Origin"] = origin;
  if (request.method === "OPTIONS") {
    headers["Access-Control-Allow-Methods"] = "POST";
    headers["Access-Control-Allow-Headers"] = "Content-Type";
    return reply(204);
  }
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(request.headers.get("Content-Type") || ""))
    return reply(415);
  const { data, error } = await read(request);
  if (error) return reply(error);
  const db = env.LYRIC_LAB_DB;
  try {
    const result = await db.prepare(insert).bind(data.id,data.kind,data.song,data.part ?? null,
      data.place ?? null,data.line ?? null,data.atMs ?? null,data.note ?? data.revision).run();
    if (!result.success) return reply(503);
    if (!result.meta.changes) {
      // A retry with the same random ID receives the same receipt, even at
      // capacity. No request body, database ID or inbox count is returned.
      const known = await db.prepare("SELECT 1 FROM arcb_requests WHERE id = ?").bind(data.id).first();
      if (!known) return reply(429);
    }
    return reply(200);
  } catch {
    return reply(503);
  }
}
