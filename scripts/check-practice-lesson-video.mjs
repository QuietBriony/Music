// Runs the real embedded-player guard against a stand-in YouTube player: a
// lesson only plays while it is in view, and a stop always says why.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CONSENT_KEY,POLICY_VERSION} from '../practice/privacy.mjs';
const version=readFileSync(new URL('../practice/sw.js',import.meta.url),'utf8').match(/const VERSION = '(\d+)'/)?.[1];
assert.ok(version,'The practice release number is readable');
const {lessonPlayer,canPlayLesson,LESSON_BLOCKED}=await import(`../practice/youtube.mjs?v=${version}`);
let ticks=[],rect=null,covered=false,raw=null;
globalThis.innerWidth=390;globalThis.innerHeight=664;
globalThis.location={origin:'https://practice.test'};
globalThis.localStorage={getItem:key=>key===CONSENT_KEY?JSON.stringify({version:POLICY_VERSION,accepted:true}):null};
globalThis.setInterval=fn=>{ticks.push(fn);return ticks.length;};
globalThis.clearInterval=()=>{};
const frame={isConnected:true,getClientRects:()=>[rect],getBoundingClientRect:()=>rect};
globalThis.document={hidden:false,createElement:()=>frame,elementFromPoint:()=>covered?{}:frame};
globalThis.window={YT:{Player:class{
 constructor(_,options){raw=this;this.state=2;this.plays=0;this.options=options;}
 getPlayerState(){return this.state;}
 playVideo(){this.plays++;this.state=1;}
 pauseVideo(){this.state=2;}
 destroy(){}
}}};
const place=(top,width=390,height=219)=>{rect={left:0,top,width,height,right:width,bottom:top+height};};
const container=Object.assign(new EventTarget(),{querySelector:()=>frame,replaceChildren(){}});
let told=0;container.addEventListener(LESSON_BLOCKED,()=>told++);
place(0);
const player=await lessonPlayer(container,'KgKycz0uHbM',{});
const tick=()=>ticks.forEach(run=>run());

player.playVideo();assert.equal(raw.state,1,'A video in view plays');
tick();assert.equal(raw.state,1);assert.equal(told,0);
place(-150);assert.equal(canPlayLesson(container),false);
tick();assert.equal(raw.state,2,'Scrolled mostly away, it stops');assert.equal(told,1,'and the reason is announced once');
tick();assert.equal(told,1,'An idle video out of view has nothing to announce');
player.playVideo();assert.equal(raw.plays,1,'It cannot be started out of view');
place(0);tick();assert.equal(raw.state,2,'Coming back into view never restarts it');
player.playVideo();assert.equal(raw.plays,2);
covered=true;tick();assert.equal(raw.state,2,'A covered video stops');assert.equal(told,2);covered=false;
place(0,390,199);player.playVideo();assert.equal(raw.plays,2,'Under 200px it does not play');
console.log('Practice lesson video: plays only in view at 200px or more, never restarts by itself, and explains a stop PASS');
