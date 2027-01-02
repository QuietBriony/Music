// Runs the small start watcher from the page itself: a missing file or a very
// slow start is explained, and a normal start never shows anything.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../practice/index.html',import.meta.url),'utf8');
const source=html.match(/<script>([\s\S]*?)<\/script>/)?.[1];
assert.ok(source,'The page carries its start watcher');
assert.ok(html.indexOf(source)<html.indexOf('<script type="module"'),'It is listening before the app is requested');
assert.match(readFileSync(new URL('../practice/app.mjs',import.meta.url),'utf8'),/dispatchEvent\(new Event\('practice-started'\)\)/);
function page(){
 const text={textContent:''},box={hidden:true,querySelector:()=>text},handlers={};let timer=null;
 vm.runInNewContext(source,{
  document:{getElementById:id=>id==='practice-start'?box:null},
  addEventListener:(type,run)=>{handlers[type]=run;},
  setTimeout:(run,wait,...args)=>{timer={run:()=>run(...args),wait};return 1;},
  clearTimeout:()=>{timer=null;}
 });
 return{box,text,fire:(type,event={})=>handlers[type](event),late:()=>timer?.run(),wait:()=>timer?.wait};
}
const fast=page();assert.ok(fast.wait()>=8000,'A merely slow connection gets time');
fast.fire('practice-started');fast.late();fast.fire('error',{target:{type:'module'}});
assert.equal(fast.box.hidden,true,'A normal start shows nothing, then or later');
const broken=page();broken.fire('error',{target:{type:'image/png'}});assert.equal(broken.box.hidden,true,'A missing picture is not a failed start');
broken.fire('error',{target:{type:'module'}});assert.equal(broken.box.hidden,false);
const failed=broken.text.textContent;broken.late();assert.equal(broken.text.textContent,failed,'The failure message is not replaced by the slow one');
const slow=page();slow.late();assert.equal(slow.box.hidden,false);assert.notEqual(slow.text.textContent,failed,'Slow is not reported as failed');
slow.fire('practice-started');assert.equal(slow.box.hidden,true,'It disappears when the app starts after all');
console.log('Practice start: missing files and slow starts are explained, a normal start stays quiet PASS');
