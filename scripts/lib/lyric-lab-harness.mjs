// Runs the shipped Lyric Lab scripts, in page order, against a small fake page.
// Tabs of one browser are harnesses that share the same storage Map.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

const html = readFileSync("lyric-lab.html", "utf8");
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
export const scripts = [...html.matchAll(/<script src="([^"?]+)[^"]*"><\/script>/g)].map(m => m[1]);
const source = scripts.map(name => readFileSync(name, "utf8")).join("\n");

class Element {
  style = {setProperty() {}}; value = ""; textContent = ""; children = []; hidden = false; dataset = {}; parentElement = {}; attributes = {};
  append(...els) { this.children.push(...els); }
  replaceChildren(...els) { this.children = els; }
  setAttribute(name, text) { this.attributes[name] = text; }
  addEventListener() {} focus() {} blur() {} click() {} scrollIntoView() {} removeAttribute() {}
  closest() { return null; }
  // Everything a reader sees in this element, in order.
  get words() { return [this.textContent, ...this.children.map(el => el.words)].filter(Boolean).join(" "); }
}

// The browser's own list of pages: pushState, replaceState and stepping back, which answers later with popstate.
function browserHistory(location, listeners) {
  const entries = [{ state: null, hash: location.hash }];
  let at = 0;
  const show = () => { location.hash = entries[at].hash; };
  return {
    entries, get at() { return at; }, get state() { return entries[at].state; },
    pushState(state, _, hash = location.hash) { entries.splice(at + 1, Infinity, { state, hash }); at += 1; show(); },
    replaceState(state, _, hash = location.hash) { entries[at] = { state, hash }; show(); },
    go(steps) { queueMicrotask(() => { if (!entries[at + steps]) return; at += steps; show(); listeners.popstate?.({}); }); },
  };
}

// early: what is already in the writing box when the page starts.
export function harness(storage = new Map(), hash = "#shelf", search = "", early = "") {
  const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
  elements["ll-view-final"].value = early;
  const route = elements["ll-listen-route"];
  route.options = route.children;
  route.append = (o) => {
    Object.defineProperty(o,"selected",{set:() => {route.selectedOptions=[o];}});
    route.options.push(o);
    if (!route.selectedOptions) o.selected=true;
  };
  for (const [,url,path,tool,label] of html.matchAll(/<option value="([^"]+)" data-path="([^"]*)" data-tool="([^"]+)">([^<]+)/g)) {
    route.append({value:url.replaceAll("&amp;","&"),dataset:{path,tool},textContent:label});
  }
  const localStorage = {
    getItem: k => storage.get(k) ?? null, setItem: (k, v) => { storage.set(k, String(v)); }, removeItem: k => { storage.delete(k); },
    key: i => [...storage.keys()][i] ?? null, get length() { return storage.size; }
  };
  const listeners = {}, location = { hash, search };
  const context = vm.createContext({ console, crypto: webcrypto, Date, Intl, URL, URLSearchParams, Blob, clearTimeout,
    setTimeout: (fn, ms) => setTimeout(fn, ms).unref(), requestAnimationFrame: () => 1, cancelAnimationFrame() {},
    navigator: {}, localStorage, location, history: browserHistory(location, listeners),
    window: { addEventListener(name,fn) { listeners[name]=fn; }, scrollTo() {}, confirm: () => true },
    document: { getElementById: id => { assert.ok(elements[id], `missing #${id}`); return elements[id]; }, createElement: () => new Element(), querySelectorAll: () => [] }
  });
  vm.runInContext(source, context);
  return { elements, context, storage, listeners, run: code => vm.runInContext(code, context) };
}
