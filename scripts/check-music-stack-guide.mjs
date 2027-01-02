import assert from "node:assert/strict";
import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { escapeHtml, guideTargets, renderHtml, replaceBlock } from "./render-stack-guide.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (path) => readFileSync(resolve(ROOT, path), "utf8");
const repos = ["Music", "chill", "drum-floor", "namima", "openclaw"];
const catalog = JSON.parse(read("config/music-stack-tools.json"));
const html = read("listen.html");
const manual = read("docs/MUSIC-STACK-SYSTEM-MANUAL.md");
const slug = /^[a-z][a-z0-9-]*$/;

function safePath(path) {
  assert.equal(typeof path, "string");
  assert.match(path, /^[A-Za-z0-9_./-]+$/);
  assert.ok(!path.startsWith("/") && !path.split("/").some((part) => ["", ".", ".."].includes(part)), `Unsafe source path: ${path}`);
}

function safeHref(href) {
  assert.equal(typeof href, "string");
  assert.doesNotMatch(href, /[\s<>"'\\]/);
  if (href.startsWith("https://")) {
    const url = new URL(href);
    assert.ok(["quietbriony.github.io", "github.com", "music-stack.pages.dev", "music-private-live-workbench.pages.dev"].includes(url.hostname), `Unexpected public destination: ${href}`);
    assert.ok(!url.username && !url.password && !url.port);
  } else {
    safePath(href.split(/[?#]/)[0]);
  }
}

function validate(data) {
  assert.equal(data.schema_version, 1);
  assert.match(data.reviewed_at, /^\d{4}-\d{2}-\d{2}$/);
  assert.equal(new Date(`${data.reviewed_at}T00:00:00Z`).toISOString().slice(0, 10), data.reviewed_at);
  assert.equal(typeof data.evidence_scope, "string");
  assert.deepEqual(Object.keys(data.source_revisions).sort(), [...repos].sort());
  for (const revision of Object.values(data.source_revisions)) assert.match(revision, /^[a-f0-9]{7,40}$/);
  assert.deepEqual(Object.keys(data.statuses).sort(), ["candidate", "implemented", "manual", "planned"]);
  assert.ok(data.groups.length > 0 && data.tools.length > 0);
  const groups = new Set();
  for (const group of data.groups) {
    assert.match(group.id, slug);
    assert.ok(!groups.has(group.id));
    assert.ok(typeof group.title === "string" && group.title.trim());
    groups.add(group.id);
  }
  const ids = new Set();
  for (const tool of data.tools) {
    assert.match(tool.id, slug);
    assert.ok(!ids.has(tool.id), `Duplicate tool: ${tool.id}`);
    ids.add(tool.id);
    assert.ok(repos.includes(tool.repo), `Private / unknown owner must not enter public catalog: ${tool.repo}`);
    assert.ok(groups.has(tool.group));
    assert.ok(Object.hasOwn(data.statuses, tool.status));
    for (const field of ["title", "purpose", "first_step", "outputs", "boundary", "action"]) {
      assert.ok(typeof tool[field] === "string" && tool[field].trim(), `${tool.id}.${field} is required`);
    }
    safeHref(tool.href);
    assert.ok(Array.isArray(tool.sources) && tool.sources.length > 0, `${tool.id} needs source evidence`);
    for (const source of tool.sources) {
      assert.ok(repos.includes(source.repo));
      safePath(source.path);
    }
  }
  for (const id of groups) assert.ok(data.tools.some((tool) => tool.group === id), `Empty group ${id}`);
  const navigation = data.public_navigation;
  assert.equal(navigation.bookmark, "https://music-stack.pages.dev/listen.html");
  assert.equal(navigation.mirror, "https://quietbriony.github.io/Music/listen.html");
  safeHref(navigation.bookmark);
  safeHref(navigation.mirror);
  const publicGroups = new Set();
  const publicIds = new Set();
  for (const group of navigation.groups) {
    assert.match(group.id, slug);
    assert.ok(!publicGroups.has(group.id));
    publicGroups.add(group.id);
    assert.ok(group.title.trim() && group.note.trim() && group.tool_ids.length);
    for (const id of group.tool_ids) {
      assert.ok(!publicIds.has(id), `Repeated public entry: ${id}`);
      publicIds.add(id);
      const tool = data.tools.find((entry) => entry.id === id);
      assert.ok(tool, `Unknown public entry: ${id}`);
      assert.equal(tool.status, "implemented", `Public app list must not promote a plan: ${id}`);
      assert.ok(typeof tool.public_summary === "string" && tool.public_summary.trim());
      // Listenの表紙は、スマホの幅で1行に名前と用途が収まる長さ。くわしい説明は public_summary へ。
      assert.ok(tool.listen_name?.trim() && tool.listen_name.length <= 13, `${id}: short name for the Listen row`);
      assert.ok(tool.listen_line?.trim() && tool.listen_line.length <= 16, `${id}: one short line for the Listen row`);
    }
  }
  assert.ok(publicIds.size > 0);
  const pathIds = new Set();
  assert.ok(navigation.play_paths.length >= 1 && navigation.play_paths.length <= 6);
  for (const path of navigation.play_paths) {
    assert.match(path.id, slug);
    assert.ok(!pathIds.has(path.id), `Repeated play path: ${path.id}`);
    pathIds.add(path.id);
    for (const field of ["title", "feel", "first"]) assert.ok(typeof path[field] === "string" && path[field].trim());
    assert.ok(path.steps.length >= 1 && path.steps.length <= 3);
    assert.ok(path.first.length <= 52, `${path.id}: two lines on a phone`);
    // more は Listen だけの直リンク（試聴メモの選択肢には入れない）。行き先は同じアプリの中。
    assert.ok((path.more || []).length <= 3);
    for (const step of [...path.steps, ...(path.more || []).map((link) => ({ ...link, tool_id: path.steps[0].tool_id }))]) {
      assert.ok(publicIds.has(step.tool_id), `Play path must use an existing public app: ${step.tool_id}`);
      assert.ok(typeof step.label === "string" && step.label.trim());
      if (step.listening_variant) {
        assert.ok(typeof step.listening_variant.label === "string" && step.listening_variant.label.trim());
        assert.ok(step.listening_variant.href);
      }
      for (const href of [step.href, step.listening_variant?.href].filter(Boolean)) {
        safeHref(href);
        const tool = data.tools.find(tool => tool.id === step.tool_id);
        const base = "https://music-stack.pages.dev/";
        const destination = new URL(href, base);
        const canonical = new URL(tool.href, base);
        assert.equal(destination.origin + destination.pathname, canonical.origin + canonical.pathname, "Play paths may vary a known app query, not invent a destination");
        if (!href.startsWith("https://") && destination.hash) {
          const page = href.split(/[?#]/)[0];
          assert.ok(read(page).includes(`id="${destination.hash.slice(1)}"`), `Missing play panel: ${href}`);
        }
      }
    }
  }
}

validate(catalog);
let checkedSources = 0;
const absentSiblings = new Set();
for (const tool of catalog.tools) {
  for (const source of tool.sources) {
    const base = source.repo === "Music" ? ROOT : resolve(ROOT, "..", source.repo);
    if (!existsSync(base)) { absentSiblings.add(source.repo); continue; }
    const path = resolve(base, source.path);
    assert.ok(existsSync(path) && statSync(path).isFile(), `${tool.id} evidence missing: ${source.repo}/${source.path}`);
    checkedSources++;
  }
  const githubDoc = tool.href.startsWith("https://github.com/QuietBriony/Music/blob/main/")
    ? tool.href.slice("https://github.com/QuietBriony/Music/blob/main/".length) : null;
  if (!tool.href.startsWith("https://") || githubDoc) {
    const [path, fragment] = (githubDoc || tool.href).split("#");
    const localPath = path.split("?")[0];
    assert.ok(existsSync(resolve(ROOT, localPath)), `Missing entry ${tool.href}`);
    if (fragment) assert.ok(read(localPath).includes(`id="${fragment}"`), `Missing named anchor ${tool.href}`);
  }
}

for (const target of guideTargets(catalog)) {
  const actual = read(target.path).replace(/\r\n/g, "\n");
  assert.equal(actual, replaceBlock(actual, target.block, target.begin, target.end), `${target.path}: generated catalog is stale; run render-stack-guide.mjs --write`);
}

// Each listening return route must come from an existing public performance link.
const notebook = read("lyric-lab.html");
for (const [page,tool] of [["index.html","core-rig"],["fm.html","hazama-fm"]]) {
  assert.ok(read(page).includes(`href="https://music-stack.pages.dev/lyric-lab.html?tool=${tool}#listen-notes" target="_blank" rel="noopener noreferrer"`));
}
const options = [...notebook.matchAll(/<option value="([^"]+)" data-path="([^"]*)" data-tool="([^"]+)">/g)];
const expected = new Set();
const publicHref = id => catalog.tools.find(tool => tool.id === id).href;
const canonical = href => new URL(href, catalog.public_navigation.bookmark).href;
// Start a casual listen with the record. Deep links remain available for rehearsal and old notes.
const livePath = catalog.public_navigation.play_paths.find(path => path.id === "live");
assert.equal(livePath.steps[0].tool_id,"band-room");
assert.equal(livePath.steps[0].href,"band-room.html");
assert.match(html,/data-play-path="live">\s*<h3><a class="path-primary" href="band-room\.html">/);
assert.ok(livePath.steps.slice(1).some(step => step.href.includes("mix=drums-only")));
assert.ok(livePath.steps.slice(1).some(step => step.href.includes("song=hey")));
assert.ok(options.some(([_, href]) => href.includes("song=human-fly") && href.includes("mode=original")));
// Band Roomの面は、名前と行き先の組で確かめる。mode=retakes は昔のリンク用で、今は遊び検討が開く。
const surfaces = { カラオケ: ["album-sing", "karaoke"], リテイク: ["album-ai", "remake"], 遊び検討: ["album-ideas", "ideas"] };
const bandRoom = read("band-room.html");
for (const [name, [id, mode]] of Object.entries(surfaces)) {
  const [link] = bandRoom.match(new RegExp(`<a [^>]*id="${id}"[^>]*>[^<]*`)) || [""];
  assert.ok(link.includes(`href="band-room.html?mode=${mode}"`) && link.endsWith(name), `Band Room surface moved: ${name}`);
}
const surfaceLinks = catalog.public_navigation.play_paths.flatMap(path => [...path.steps, ...(path.more || [])])
  .flatMap(link => Object.entries(surfaces).filter(([name]) => link.label.includes(name)).map(([name, [, mode]]) => ({ ...link, name, mode })));
assert.deepEqual(surfaceLinks.map(link => link.name).sort(), Object.keys(surfaces).sort(), "Listen links each Band Room surface once");
for (const { label, href, mode } of surfaceLinks) assert.equal(new URL(href, "https://music-stack.pages.dev/").searchParams.get("mode"), mode, `${label} opens another surface`);
for (const path of catalog.public_navigation.play_paths) {
  for (const step of path.steps) {
    expected.add(canonical(step.href || publicHref(step.tool_id)));
    if (step.listening_variant) expected.add(canonical(step.listening_variant.href));
  }
  assert.ok(html.includes(`https://music-stack.pages.dev/lyric-lab.html?listen=${path.id}#listen-notes`));
  assert.ok(options.some(([, , group]) => group === path.id));
}
for (const group of catalog.public_navigation.groups) {
  for (const id of group.tool_ids) expected.add(canonical(publicHref(id)));
}
const scenes = catalog.tools.find(tool => tool.id === "namima").listening_scenes;
const radio = catalog.tools.find(tool => tool.id === "chill").radio_href;
assert.equal(radio, new URL(".",publicHref("chill")).href);
expected.add(radio);
assert.deepEqual(Object.keys(scenes).sort(), ["family_room","garden_morning","soft_sleep","transparent_evening","water_day"]);
for (const [scene,label] of Object.entries(scenes)) {
  expected.add(`${publicHref("namima")}?scene=${scene}`);
  const app = resolve(ROOT,"../namima/index.html");
  if (existsSync(app)) assert.ok(readFileSync(app,"utf8").includes(`<option value="${scene}">${label}</option>`));
}
for (const [, href, , id] of options) {
  const selected = new URL(href.replaceAll("&amp;", "&")), tool = new URL(canonical(publicHref(id)));
  if (id === "chill" && selected.href === radio) continue;
  assert.equal(selected.origin + selected.pathname, tool.origin + tool.pathname);
}
assert.equal(options.length, expected.size);
assert.deepEqual(new Set(options.map(([, value]) => value.replaceAll("&amp;", "&"))), expected);

// Navigation, no runtime activation, and key limitations survive future editing.
for (const id of ["public-pages", "start-here", "production-flow", "tool-map", "first-session", "current-pass"]) assert.ok(html.includes(`id="${id}"`));
for (const match of html.matchAll(/href="#([^"]+)"/g)) assert.ok(html.includes(`id="${match[1]}"`), `Missing section link #${match[1]}`);
for (const path of ["MUSIC-STACK-SYSTEM-MANUAL.md", "VISUAL-COMPOSER-PLAN.md"]) {
  assert.ok(html.includes(`href="https://github.com/QuietBriony/Music/blob/main/docs/${path}"`), "New guide links must use the readable Markdown view");
  assert.ok(!html.includes(`href="docs/${path}"`), "Do not send phone users to raw Markdown");
}
for (const tool of catalog.tools) assert.ok(html.includes(`data-tool-entry="${tool.id}" href="${escapeHtml(tool.href)}"`));
assert.ok(html.includes(`href="${catalog.public_navigation.mirror}"`), "The mirror stays reachable from the notes");
assert.doesNotMatch(html, /<(?:script|audio|video|iframe)\b|\son[a-z]+\s*=/i);
assert.equal((html.match(/<details\b/g) || []).length, (html.match(/<\/details>/g) || []).length, "Details disclosures must close");
assert.match(manual, /先頭1小節/);
assert.match(manual, /別PCやiPhoneへは自動で共有されません/);
assert.match(manual, /公開担当[\s\S]*未監査/);
assert.match(manual, /private `music-ops`/);
assert.equal(catalog.tools.find((tool) => tool.id === "visual-composer")?.status, "planned");
assert.equal(catalog.tools.find((tool) => tool.id === "offline-render")?.status, "candidate");
assert.match(read("docs/VISUAL-COMPOSER-PLAN.md"), /未実装/);
assert.match(read("sw.js"), /"docs\/MUSIC-STACK-SYSTEM-MANUAL.md"/);
assert.match(read("sw.js"), /"config\/music-stack-tools.json"/);
assert.match(read("README.md"), /MUSIC-STACK-SYSTEM-MANUAL.md/);

// Negative fixtures: malformed catalogs and unsafe source paths must fail closed.
for (const mutate of [
  (data) => data.tools.push({ ...data.tools[0] }),
  (data) => { data.tools[0].status = "verified_on_device"; },
  (data) => { data.tools[0].repo = "music-ops"; },
  (data) => { data.tools[0].sources = []; },
  (data) => { data.tools[0].sources[0].path = "../../private.json"; },
  (data) => { data.tools[0].href = "javascript:alert(1)"; },
  (data) => { data.tools[0].href = "https://example.com/unknown"; },
  (data) => { data.tools[0].boundary = ""; },
  (data) => { data.reviewed_at = "2026-02-31"; },
  (data) => { data.public_navigation.bookmark = "https://new-site.pages.dev/listen.html"; },
  (data) => { data.public_navigation.groups[0].tool_ids.push("visual-composer"); },
  (data) => { data.public_navigation.groups[0].tool_ids.push("unknown-app"); },
  (data) => { data.public_navigation.groups[0].tool_ids.push(data.public_navigation.groups[0].tool_ids[0]); },
  (data) => { data.public_navigation.play_paths[0].steps[0].tool_id = "unknown-app"; },
  (data) => { data.public_navigation.play_paths[0].steps[0].href = "https://music-stack.pages.dev/new-portal.html"; },
  (data) => { data.public_navigation.play_paths[0].steps[0].href = "band-room.html#missing-panel"; },
  (data) => { data.public_navigation.play_paths.find(path => path.id === "dub").steps[0].listening_variant.href = "band-room.html#missing-panel"; },
  (data) => { data.public_navigation.play_paths.push(data.public_navigation.play_paths[0]); },
  (data) => { data.public_navigation.play_paths[0].more[0].href = "fm.html"; },
  (data) => { data.tools.find((tool) => tool.id === "band-room").listen_line = "長い説明に戻すと、スマホで何行にもなってしまいます"; }
]) {
  const fixture = structuredClone(catalog);
  mutate(fixture);
  assert.throws(() => validate(fixture));
}
const escaped = structuredClone(catalog);
escaped.tools[0].title = '<script>alert("x")</script>';
assert.doesNotMatch(renderHtml(escaped), /<script>/);
assert.throws(() => replaceBlock("no markers", "anything"));
assert.throws(() => replaceBlock("<!-- stack-tools:end --><!-- stack-tools:begin -->", "anything"));

console.log(`Music Stack guide passed: ${catalog.tools.length} tools, ${checkedSources} evidence paths, Listen / manual / listening notes, negative fixtures`);
if (absentSiblings.size) console.log(`Source files not checked (public clone without siblings): ${[...absentSiblings].join(", ")}`);
