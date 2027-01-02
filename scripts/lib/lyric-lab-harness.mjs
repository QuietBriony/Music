// Runs the shipped Lyric Lab scripts, in page order, against a small fake page.
// Tabs of one browser are harnesses that share the same storage Map.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { webcrypto } from "node:crypto";

const html = readFileSync("lyric-lab.html", "utf8");
const ids = [...html.matchAll(/\sid="([^"]+)"/g)].map(m => m[1]);
const scripts = [...html.matchAll(/<script src="([^"?]+)[^"]*"><\/script>/g)].map(m => m[1]);
const source = scripts.map(name => readFileSync(name, "utf8")).join("\n");

class Element {
  style = {setProperty() {}}; value = ""; textContent = ""; children = []; hidden = false; dataset = {}; parentElement = {};
  append(...els) { this.children.push(...els); }
  replaceChildren(...els) { this.children = els; }
  addEventListener() {} focus() {} click() {} scrollIntoView() {} removeAttribute() {} setAttribute() {}
}

export function harness(storage = new Map(), hash = "#shelf", search = "") {
  const elements = Object.fromEntries(ids.map(id => [id, new Element()]));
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
  const listeners = {};
  const context = vm.createContext({ console, crypto: webcrypto, Date, Intl, URL, URLSearchParams, Blob, setTimeout,
    navigator: {}, localStorage, location: { hash, search }, history: { replaceState() {} },
    window: { addEventListener(name,fn) { listeners[name]=fn; }, scrollTo() {}, confirm: () => true },
    document: { getElementById: id => { assert.ok(elements[id], `missing #${id}`); return elements[id]; }, createElement: () => new Element(), querySelectorAll: () => [] }
  });
  vm.runInContext(source, context);
  return { elements, context, storage, listeners, run: code => vm.runInContext(code, context) };
}
