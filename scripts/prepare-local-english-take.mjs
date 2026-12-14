import { mkdir, readFile, realpath, stat, writeFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { countSyllables, MAX_VOICE_BYTES, readSinger, singSong } from "../audio/physical-band/english-singer.mjs";

const sha256 = bytes => createHash("sha256").update(bytes).digest("hex");

// A private voice-bank editor with the same score check as Band Room.
// Work locally; do not log uploaded material or write any outputs to this checkout.
async function main([source, drafts, song, output, ...extra]) {
  if (!source || !drafts || !song || !output || extra.length || !/^[a-z0-9-]{1,48}$/.test(song)) {
    throw Error("Usage: node scripts/prepare-local-english-take.mjs VOICE.json LYRICS.json SONG NEW_OUTPUT_DIR");
  }
  const repo = await realpath(fileURLToPath(new URL("..", import.meta.url)));
  const destination = resolve(output);
  const parent = await realpath(dirname(destination));
  const dir = join(parent, relative(dirname(destination), destination));
  const rel = relative(repo, dir);
  if (!rel || (!rel.split(/[\\/]/).includes("..") && !isAbsolute(rel))) throw Error("Use an output folder outside this checkout.");

  if ((await stat(source)).size > MAX_VOICE_BYTES || (await stat(drafts)).size > 65536) throw Error("Input exceeds the size limit.");
  const bytes = await readFile(source), edits = await readFile(drafts);
  const bank = readSinger(bytes.toString("utf8"));
  const rows = JSON.parse(edits);
  const regions = bank.regions.map((r, id) => ({r, id})).filter(({r}) => r.song === song);
  if (!Object.hasOwn(bank.full ?? {}, song) || !Array.isArray(rows) || rows.length !== regions.length) {
    throw Error("Supply each region of a supported full song exactly once.");
  }

  const lines = [], next = JSON.parse(bytes);
  let changed = 0;
  for (const row of rows) {
    if (!Array.isArray(row) || row.length !== 3 || !Number.isInteger(row[0])) throw Error("Each row must have a region number and two lyric lines.");
    const [id, a, b] = row, region = bank.regions[id];
    if (region?.song !== song || lines[id]) throw Error("Unexpected or duplicate region number: " + id);
    let counts;
    try { counts = countSyllables(bank, id, [a, b]); }
    catch { throw Error("Check the pronunciation or line format in region " + id + "."); }
    if (counts.some((n, i) => n !== region.lines[i].length)) throw Error("Check the syllable count in region " + id + ".");
    lines[id] = [a, b];
    if (a !== region.examples[0][0] || b !== region.examples[0][1]) changed++;
    next.regions[id].examples[0] = lines[id];
  }
  if (!changed) throw Error("No lyrics changed.");
  const packed = JSON.stringify(next);
  if (Buffer.byteLength(packed) > MAX_VOICE_BYTES) throw Error("Updated bank exceeds the file-size limit.");
  const rendered = singSong(bank, song, lines);
  const revised = singSong(readSinger(packed), song, []);
  const pcm = Buffer.from(rendered.samples.buffer);
  if (!pcm.equals(Buffer.from(revised.samples.buffer))) throw Error("Edited bank and direct render differ.");
  const receipt = { song, regions: regions.length, changed, rate: rendered.rate, samples: rendered.samples.length,
    inputSha256: sha256(bytes), lyricsSha256: sha256(edits), dryVoiceSha256: sha256(pcm) };
  await mkdir(dir); // Exclusive: never replace an earlier take.
  await writeFile(join(dir, "edited.brvoice.json"), packed, {flag: "wx"});
  await writeFile(join(dir, "dry-lead.f32"), pcm, {flag: "wx"});
  await writeFile(join(dir, "cues.json"), JSON.stringify(rendered.cues, null, 2), {flag: "wx"});
  await writeFile(join(dir, "receipt.json"), JSON.stringify(receipt, null, 2) + "\n", {flag: "wx"});
  console.log(JSON.stringify(receipt));
}

main(process.argv.slice(2)).catch(e => {
  console.error(e.code ? "Local file operation failed (" + e.code + "). Check the paths and use a new output folder." : e.message);
  process.exitCode = 1;
});