import assert from 'node:assert/strict';
import vm from 'node:vm';
import { readFileSync } from 'node:fs';
import { readFirstSong, FIRST_SONGS } from '../practice/first-song.mjs';

const source = readFileSync('practice/sw.js', 'utf8');
// An outdated legal page rejects installation of the entire offline shell.
// The worker fixture below mocks the network, so also check the shipped pages.
const version = source.match(/const VERSION = '(\d+)'/)?.[1];
assert.ok(version && source.includes(`const CACHE = 'music-practice:v${version}'`));
assert.ok(readFileSync('practice/app-update.mjs', 'utf8').includes(`PRACTICE_VERSION = '${version}'`));
for (const page of ['index', 'terms', 'privacy']) {
  const html = readFileSync(`practice/${page}.html`, 'utf8');
  assert.deepEqual([...html.matchAll(/<meta name="practice-version" content="(\d+)"/g)].map(m => m[1]), [version], page);
  if (page === 'index') {
    assert.ok(html.includes(`id="practice-info-version">使用中 v${version}</h3>`));
    assert.ok(html.includes('id="practice-offline-status" role="status"'));
  }
}
function fixture({ htmlVersion = '62', deployedVersion } = {}) {
  const listeners = {}, stores = new Map();
  let clients = [{ id: 'one', url: 'https://example.test/practice/' }], network = 0, skipped = 0;
  const key = request => typeof request === 'string' ? request : request.url;
  const cacheFor = name => {
    if (!stores.has(name)) stores.set(name, new Map());
    const entries = stores.get(name);
    return { async match(request) { const stored = entries.get(key(request)), copy = stored?.clone(); if (stored?.redirected) Object.defineProperty(copy, 'redirected', { value: true }); return copy; },
      async keys() { return [...entries.keys()].map(url => new Request(url)); },
      async addAll(requests) { for (const request of requests) { const response = new Response(new URL(request.url).pathname.match(/practice\/((index|terms|privacy).html)?$/) ? `<meta name="practice-version" content="${htmlVersion}">` : 'snapshot:' + request.url); if (/\/(index|terms|privacy)\.html$/.test(request.url)) Object.defineProperty(response, 'redirected', { value: true }); entries.set(key(request), response); } },
      async put(request, response) { entries.set(key(request), response); } };
  };
  const caches = { open: async name => cacheFor(name), keys: async () => [...stores.keys()], delete: async name => stores.delete(name) };
  vm.runInNewContext(source, { URL, Request, Response, caches, fetch: async request => {
    network++;
    if (!deployedVersion) return new Response('different-deployment');
    const path=new URL(request.url).pathname;
    return new Response(path.match(/practice\/((index|terms|privacy).html)?$/) ? `<meta name="practice-version" content="${deployedVersion}">` : 'restored:'+request.url);
  },
    self: { location: { href: 'https://example.test/practice/sw.js' }, clients: { claim: async () => {}, matchAll: async () => clients },
      skipWaiting: async () => { skipped++; }, addEventListener: (type, listener) => { listeners[type] = listener; } } });
  const fire = async (type, options = {}) => {
    let promise; listeners[type]({ ...options, waitUntil: p => { promise = p; }, respondWith: p => { promise = p; } }); return promise;
  };
  return { fire, caches, stores, network: () => network, skipped: () => skipped, setClients: value => { clients = value; } };
}

const f = fixture();
assert.ok(!source.includes("const CACHE = 'music-practice-"),'Legacy workers remove all other caches with the old prefix');
await (await f.caches.open('music-practice-v30')).put('https://example.test/practice/app.mjs?v=30', new Response('old-module'));
await f.caches.open('unrelated-root-cache');
await f.fire('install'); assert.equal(f.skipped(), 0, 'Installing an update does not interrupt practice');
assert.equal((await (await f.caches.open('music-practice:v62')).match('https://example.test/practice/index.html')).redirected, false, 'Install repairs redirected HTML without changing its content');
await f.fire('activate'); assert.ok(f.stores.has('music-practice-v30'), 'Activation preserves modules used by other tabs');
for (const path of ['/?practice-update=40', '/index.html?from=home', '/index.html#reading-help']) {
  const response = await f.fire('fetch', { request: { url: 'https://example.test/practice' + path, method: 'GET', mode: 'navigate' } });
  assert.equal(response.redirected, false, 'Cached navigation never returns a followed redirect');
  assert.match(await response.text(), /content="62"/, 'Navigation gets the installed HTML, including queries and fragments');
}
const redirected = new Response('<meta name="practice-version" content="62">'); Object.defineProperty(redirected, 'redirected', { value: true });
await (await f.caches.open('music-practice:v62')).put('https://example.test/practice/index.html', redirected);
const repaired = await f.fire('fetch', { request: { url: 'https://example.test/practice/', method: 'GET', mode: 'navigate' } });
assert.equal(repaired.redirected, false); assert.match(await repaired.text(), /content="62"/, 'Fetch also repairs an existing redirected navigation response');
for(const name of ['terms','privacy']){
 const cache=await f.caches.open('music-practice:v62'),url=`https://example.test/practice/${name}.html`;
 assert.equal((await cache.match(url)).redirected,false,'Install normalizes Cloudflare policy redirects');
 const policy=new Response(`<h1>${name} policy</h1>`,{headers:{'Content-Type':'text/html; charset=utf-8'}});Object.defineProperty(policy,'redirected',{value:true});await cache.put(url,policy);
 for(const suffix of [`${name}.html`,name,`${name}.html?from=info#read`,`${name}?v=46`]){
  const response=await f.fire('fetch',{request:{url:'https://example.test/practice/'+suffix,method:'GET',mode:'navigate'}});
  assert.equal(response.redirected,false,'Policy navigation never returns a followed redirect');
  assert.equal(await response.text(),`<h1>${name} policy</h1>`,'HTML/canonical/query policy links return their own document, not the app shell');
  assert.match(response.headers.get('Content-Type'),/text\/html/);
 }
}
const asset = await f.fire('fetch', { request: { url: 'https://example.test/practice/app.mjs?v=62', method: 'GET', mode: 'cors' } });
assert.match(await asset.text(), /snapshot:/); assert.equal(f.network(), 0, 'A live deployment cannot mix new JS with installed HTML');
const previous = await f.fire('fetch', { request: { url: 'https://example.test/practice/app.mjs?v=30', method: 'GET', mode: 'cors' } });
assert.equal(await previous.text(), 'old-module', 'An older open tab gets its matching module');
for (const request of [{ url: 'https://example.test/private', method: 'GET', mode: 'cors' }, { url: 'https://example.test/practice/', method: 'POST', mode: 'cors' }]) assert.equal(await f.fire('fetch', { request }), undefined);
let reported; await f.fire('message', { data: { type: 'PRACTICE_VERSION' }, ports: [{ postMessage: value => { reported = value.version; } }] }); assert.equal(reported, '62');
await f.fire('message', { data: { type: 'PRACTICE_ACTIVATE' }, ports: [] }); assert.equal(f.skipped(), 1, 'Activation needs the explicit update command');
f.setClients([{ id: 'one', url: 'https://example.test/practice/' }, { id: 'two', url: 'https://example.test/practice/index.html' }]);
await f.fire('message', { data: { type: 'PRACTICE_CLEAN', version: '62' }, source: { id: 'one' }, ports: [] }); assert.ok(f.stores.has('music-practice-v30'));
f.setClients([{ id: 'one', url: 'https://example.test/practice/' }]);
for(const key of ['music-practice:v63','music-practice-v63','music-practice-other','music-practice:v58'])await f.caches.open(key);
await f.fire('message', { data: { type: 'PRACTICE_CLEAN', version: '30' }, source: { id: 'one' }, ports: [] }); assert.ok(f.stores.has('music-practice-v30'), 'An old document cannot clean newer caches');
await f.fire('message', { data: { type: 'PRACTICE_CLEAN', version: '62' }, source: { id: 'one' }, ports: [] });
assert.ok(!f.stores.has('music-practice-v30')); assert.ok(f.stores.has('music-practice:v62')); assert.ok(f.stores.has('unrelated-root-cache'));
assert.ok(!f.stores.has('music-practice:v58'));
for(const key of ['music-practice:v63','music-practice-v63','music-practice-other'])assert.ok(f.stores.has(key),'Preserve waiting or unrelated cache '+key);
async function snapshot(f,repair=false){
 let status;
 await f.fire('message',{data:{type:'PRACTICE_VERSION',version,repair},ports:[{postMessage:value=>{status=value;}}]});
 assert.equal(status.version,version);
 return status.ready;
}
for(const deployedVersion of [version,'63']){
 const worker=fixture({deployedVersion});
 await worker.fire('install');
 const bank=worker.stores.get('music-practice:v62'),count=bank.size;
 assert.equal(await snapshot(worker),true);
 const lost='https://example.test/practice/app.mjs?v=62';
 assert.ok(bank.delete(lost));
 assert.equal(await snapshot(worker),false);
 assert.equal(worker.network(),0,'Inspecting the installed snapshot is local');
 await worker.caches.open('music-practice-v59');
 await worker.fire('message',{data:{type:'PRACTICE_CLEAN',version},source:{id:'one'},ports:[]});
 assert.ok(worker.stores.has('music-practice-v59'),'An incomplete shell cannot discard the preceding release');
 const same=deployedVersion===version;
 assert.deepEqual(await Promise.all([snapshot(worker,true),snapshot(worker,true)]),[same,same]);
 assert.equal(worker.network(),same?2:1,'One version probe and only the missing file, shared across concurrent requests');
 assert.equal(bank.size,same?count:count-1);
 assert.equal(bank.has(lost),same,'Never fill a partial cache from a different release');
 if(same){
  bank.clear();
  assert.equal(await snapshot(worker),false);
  assert.equal(await snapshot(worker,true),true,'An empty cache is recoverable on a matching deployment');
  assert.equal(bank.size,count);
 }
}
const stale = fixture({ htmlVersion: '30' }); await stale.caches.open('music-practice-v30');
await assert.rejects(() => stale.fire('install'), /Incomplete practice release/);
assert.ok(!stale.stores.has('music-practice:v62')); assert.ok(stale.stores.has('music-practice-v30')); assert.equal(stale.skipped(), 0);
assert.deepEqual(readFirstSong(null), { guitar: { step: 0 }, sanshin: { step: 0 } });
assert.deepEqual(readFirstSong({ guitar: { step: 3 }, sanshin: { step: -1 }, injected: true }), { guitar: { step: 3 }, sanshin: { step: 0 } });
assert.equal(readFirstSong({ guitar: { step: '3' } }).guitar.step, 0);
assert.equal(FIRST_SONGS.guitar.song, 'twinkle'); assert.equal(FIRST_SONGS.sanshin.song, 'tinsagu');
// Asked for by name, the first-song card takes the top of a phone; otherwise the
// button would only scroll to a card that waits far below the tuner.
assert.match(readFileSync('practice/first-song.mjs', 'utf8'), /toggle\('first-song-picked'/);
assert.match(readFileSync('practice/play-view.css', 'utf8'), /first-song-picked[^{]*#first-song\{order:0\}/);
console.log('Practice updates: coherent snapshot, staged activation, old tabs, safe cleanup, stale HTML rejection and independent first-song progress PASS');

// A usable offline worker must not wait for WebKit's network registration.
const updateSource=readFileSync('practice/app-update.mjs','utf8').replace(/^export /gm,'');
async function offlineBoot({active=true,rejected=false,disappeared=false,ready=true}={}){
 const nodes=Object.fromEntries(['offline-state','practice-update','practice-update-now'].map(id=>[id,{textContent:'PWAを準備中',hidden:true}]));
 class Channel{constructor(){this.port1={close(){}};this.port2={reply:data=>this.port1.onmessage?.({data})};}}
 const controller=active?{postMessage(message,ports){if(disappeared)throw Error('Worker no longer active');if(message.type==='PRACTICE_VERSION')ports[0].reply({version:'62',ready});}}:null;
 const serviceWorker={controller,addEventListener(){},register(){return rejected?Promise.reject(Error('Offline')):new Promise(()=>{});}};
 vm.runInNewContext(updateSource+'\nmountPracticeUpdates({onPause(){}});',{document:{getElementById:id=>nodes[id]},navigator:{serviceWorker},window:{isSecureContext:true},MessageChannel:Channel,setTimeout,clearTimeout});
 await new Promise(resolve=>setImmediate(resolve));return nodes['offline-state'].textContent;
}
assert.equal(await offlineBoot(),'オフライン準備OK','Pending registration cannot hide an installed offline shell');
assert.match(await offlineBoot({ready:false}),/未完了/,'A controller alone is not proof of a complete snapshot');
assert.equal(await offlineBoot({rejected:true}),'オフライン準備OK','Registration failure cannot erase confirmed offline readiness');
assert.equal(await offlineBoot({active:false,rejected:true}),'オンラインで利用できます','No worker never claims offline readiness');
assert.equal(await offlineBoot({disappeared:true,rejected:true}),'オンラインで利用できます','A worker disappearing during startup is handled');
console.log('Practice offline boot: pending/rejected registration, ready controller and disappearing worker PASS');

// Exercise the application lifecycle, not just service-worker cache contents.
function appFixture({online=true,remote='62',status=200,ready=true}={}){
 const ids=['offline-state','practice-offline-status','practice-update','practice-update-now','practice-update-label','practice-app-version','practice-info-version','practice-info-dialog','practice-info-close','practice-update-check','practice-update-result','practice-reload'];
 const nodes=Object.fromEntries(ids.map(id=>[id,{textContent:'',hidden:true,disabled:false,open:false,click(){return this.onclick?.();},showModal(){this.open=true;},close(){this.open=false;}}]));
 const events={},docEvents={},strip={dataset:{}},trigger={};let pauses=0,reloads=0,updates=0,activated=0,registrations=0,current='62',requests=[];
 const worker=version=>({postMessage(message,ports){if(message.type==='PRACTICE_VERSION')ports[0].reply({version:typeof version==='function'?version():version,ready:typeof ready==='function'?ready(message):ready});else if(message.type==='PRACTICE_ACTIVATE')activated++;}});
 const reg={waiting:null,installing:null,addEventListener(){},update(){updates++;return Promise.resolve();}};
 const serviceWorker={controller:worker(()=>current),addEventListener(type,fn){events[type]=fn;},register:async()=>{registrations++;return reg;},getRegistration:async()=>reg};
 class Channel{constructor(){this.port1={close(){}};this.port2={reply:data=>this.port1.onmessage?.({data})};}}
 class Parser{parseFromString(text){return{querySelector(){const found=text.match(/content="(\d+)"/);return found?{content:found[1]}:null;}};}}
 const navigator={serviceWorker,onLine:online};
 const api=vm.runInNewContext(updateSource+'\nmountPracticeUpdates({onPause(){pause();}});',{
  document:{getElementById:id=>nodes[id],querySelector:()=>strip,querySelectorAll:()=>[trigger],visibilityState:'visible',addEventListener(type,fn){docEvents[type]=fn;}},navigator,
  window:{isSecureContext:true,addEventListener(type,fn){events[type]=fn;},setInterval(){}},location:{href:'https://example.test/practice/',reload(){reloads++;}},
  MessageChannel:Channel,URL,DOMParser:Parser,AbortController,setTimeout,clearTimeout,pause(){pauses++;},
  fetch:async(url,options)=>{requests.push({url:String(url),cache:options.cache});return new Response(`<meta name="practice-version" content="${remote}">`,{status});}
 });
 return{api,nodes,events,docEvents,reg,navigator,worker,requests,settle:()=>new Promise(resolve=>setImmediate(resolve)),stats:()=>({pauses,reloads,updates,activated,registrations}),setCurrent:v=>current=v};
}
const app=appFixture();await app.settle();await app.api.check({manual:true});
assert.equal(app.nodes['practice-app-version'].textContent,'v62');assert.match(app.nodes['practice-update-result'].textContent,/v62 は最新/);
assert.ok(app.requests.length>0&&app.requests.every(r=>r.cache==='no-store'&&new URL(r.url).searchParams.has('practice-release-check')),'Release checks bypass immutable offline navigation');
assert.equal(app.stats().pauses,0,'Read-only update checks do not interrupt practice');
assert.ok(app.stats().updates>0,'Existing registrations still check for updates');
app.reg.waiting=app.worker('63');await app.api.check({manual:true});
assert.equal(app.nodes['practice-update'].hidden,false);assert.match(app.nodes['practice-update-label'].textContent,/v63/);assert.equal(app.stats().activated,0,'A new release waits for the user');
app.nodes['practice-update-now'].click();assert.equal(app.stats().activated,1);app.setCurrent('63');await app.events.controllerchange();
assert.equal(app.stats().reloads,1,'Manual activation reloads after controller change');
const noNetwork=appFixture({online:false});await noNetwork.settle();await noNetwork.api.check({manual:true});
assert.equal(noNetwork.requests.length,0);assert.match(noNetwork.nodes['practice-update-result'].textContent,/オフライン/);assert.equal(noNetwork.nodes['offline-state'].textContent,'オフライン準備OK','Failed release checks preserve offline readiness');
assert.equal(noNetwork.stats().registrations,0,'Offline reopening uses the installed registration');assert.equal(noNetwork.stats().updates,0,'Offline checks never fetch sw.js');
assert.match(noNetwork.nodes['practice-offline-status'].textContent,/オフライン準備OK.*動画には通信/);
let repairedOnReconnect=false,repairs=0;
const partial=appFixture({online:false,ready:({repair})=>{
 if(repair){repairs++;repairedOnReconnect=true;}
 return repairedOnReconnect;
}});
await partial.settle();await partial.api.check({manual:true});
assert.equal(repairs,0);
assert.match(partial.nodes['practice-offline-status'].textContent,/ネット接続後/);
assert.doesNotMatch(partial.nodes['practice-update-result'].textContent,/使えます/);
partial.navigator.onLine=true;partial.events.online({type:'online'});await partial.settle();
assert.equal(repairs,1);assert.equal(partial.stats().pauses,0);
assert.match(partial.nodes['practice-offline-status'].textContent,/オフライン準備OK/);
const interrupted=appFixture({ready:false});await interrupted.settle();
assert.match(interrupted.nodes['practice-offline-status'].textContent,/未完了.*更新を確認/);
// If the very first cache.addAll fails, register() has already resolved, but
// the retained object can no longer be updated. Retry only on a new signal.
for(const trigger of ['manual','online']){
 const a=appFixture();a.navigator.serviceWorker.controller=null;
 const first={state:'installing',addEventListener(_,listener){this.changed=listener;}};
 a.reg.installing=first;
 await a.settle();
 assert.equal(a.stats().registrations,1);
 await a.api.check({manual:true});assert.equal(a.stats().registrations,1,'Do not restart an installation in progress');
 first.state='redundant';a.reg.installing=null;first.changed();
 await a.settle();
 assert.match(a.nodes['practice-offline-status'].textContent,/未完了.*更新を確認/);
 assert.equal(a.stats().registrations,1,'A failed install never spins');
 a.navigator.onLine=false;await a.api.check({manual:true});assert.equal(a.stats().registrations,1);
 assert.match(a.nodes['practice-offline-status'].textContent,/ネット接続後/);
 a.navigator.onLine=true;
 if(trigger==='manual')await Promise.all([a.api.check({manual:true}),a.api.check({manual:true})]);
 else a.events.online({type:'online'});
 await a.settle();await a.settle();
 assert.equal(a.stats().registrations,2,'One fresh registration on '+trigger);
 assert.equal(a.stats().updates,0,'Do not call update on an abandoned registration');
 assert.equal(a.stats().reloads+a.stats().pauses,0,'Recover without interrupting practice');
 a.navigator.serviceWorker.controller=a.worker(version);await a.events.controllerchange();
 assert.equal(a.nodes['offline-state'].textContent,'オフライン準備OK');
}
const empty=appFixture();empty.navigator.serviceWorker.controller=null;await empty.settle();await empty.settle();
assert.equal(empty.stats().registrations,1,'An empty registration never recursively registers');
assert.match(empty.nodes['practice-offline-status'].textContent,/未完了/);
await empty.api.check({manual:true});await empty.settle();assert.equal(empty.stats().registrations,2);
const vanished=appFixture();await vanished.settle();
assert.equal(vanished.nodes['offline-state'].textContent,'オフライン準備OK');
vanished.navigator.serviceWorker.controller=null;await vanished.api.check({manual:true});
assert.doesNotMatch(vanished.nodes['practice-offline-status'].textContent,/準備OK/);
const departing=appFixture();departing.navigator.serviceWorker.controller=null;await departing.settle();await departing.api.check({manual:true});
assert.notEqual(departing.nodes['offline-state'].textContent,'オフライン準備OK','A departing controller cannot confirm a different installed snapshot');
for(const options of [{remote:'39'},{remote:'63'},{remote:'not-a-version'},{status:503}]){
 const a=appFixture(options);await a.settle();await a.api.check({manual:true});assert.doesNotMatch(a.nodes['practice-update-result'].textContent,/は最新/);assert.equal(a.stats().activated,0,'Stale, invalid and installing responses cannot activate a release');
}
const foreground=appFixture();await foreground.settle();const count=foreground.requests.length;
foreground.events.online({type:'online'});await foreground.settle();assert.ok(foreground.requests.length>count,'Reconnection checks again without waiting for the focus throttle');
const beforeResume=foreground.requests.length;foreground.docEvents.visibilitychange({type:'visibilitychange'});await foreground.settle();assert.ok(foreground.requests.length>beforeResume,'Returning to the visible app checks the release');
console.log('Practice update UI: fresh network check, explicit activation, failed/stale/offline checks and foreground/reconnection PASS');

const permissionSource=readFileSync('practice/mic-permission.mjs','utf8').replace(/^export /gm,'');
function permissionFixture({queryState='prompt',unavailable=false}={}){
 const nodes={'mic-permission-state':{textContent:''},'mic-permission-previous':{textContent:''}},saved=new Map([['music-practice-mic-last-used-v1','1234']]);let active=false,streams=0;
 const permission={state:queryState};
 const info=vm.runInNewContext(permissionSource+'\nmountMicPermissionInfo({active:()=>isActive()});',{
  document:{getElementById:id=>nodes[id]},localStorage:{getItem:k=>saved.get(k),setItem:(k,v)=>saved.set(k,v)},isActive:()=>active,
  navigator:{permissions:{query:async()=>{if(unavailable)throw new TypeError('Unsupported permission');return permission;}},mediaDevices:{getUserMedia(){streams++;throw Error('Must never capture from settings');}}}
 });
 return{info,nodes,saved,permission,setActive:v=>active=v,streams:()=>streams};
}
const remembered=permissionFixture();await remembered.info.refresh();
assert.doesNotMatch(remembered.nodes['mic-permission-state'].textContent,/許可されています/,'Past successful capture is not current OS consent');
assert.match(remembered.nodes['mic-permission-previous'].textContent,/前回/);assert.equal(remembered.streams(),0);
remembered.setActive(true);remembered.info.used();assert.match(remembered.nodes['mic-permission-state'].textContent,/聴いています/);remembered.setActive(false);remembered.info.stopped();
assert.doesNotMatch(remembered.nodes['mic-permission-state'].textContent,/聴いています/);
remembered.permission.state='granted';remembered.permission.onchange();assert.match(remembered.nodes['mic-permission-state'].textContent,/この画面ではマイクが許可/);
remembered.permission.state='denied';remembered.permission.onchange();assert.match(remembered.nodes['mic-permission-state'].textContent,/端末の設定/);
const unsupported=permissionFixture({unavailable:true});await unsupported.info.refresh();assert.match(unsupported.nodes['mic-permission-state'].textContent,/始めるとき/);assert.equal(unsupported.streams(),0);
console.log('Practice microphone help: real permission versus past use, revocation, unsupported queries and no implicit capture PASS');
