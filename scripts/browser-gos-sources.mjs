import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19489;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},1500000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async expression=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:false})).result?.value;
await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});

const origin=process.argv[2]||'http://localhost:8080';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function until(expr){for(let i=0;i<100;i++){if(await ev(expr))return;await sleep(250)}console.log(errors,await ev("[osSelectedWMU,osSelSpecies,osMapInstance.getSource('hs-local-gos-zone')?._data.features[0]?.properties,document.querySelector('.os-map-legend')?.innerText,document.querySelector('.pv-content')?.innerText.slice(0,220)]"));throw Error('timeout '+expr)}



for(const mobile of [false,true]){
 const label=mobile?'mobile':'desktop';
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Emulation.setTouchEmulationEnabled',{enabled:mobile});
 async function click(selector){
 await ev("document.querySelector("+JSON.stringify(selector)+").scrollIntoView({block:'center',behavior:'instant'})");
 await sleep(450);
 const p=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await sleep(250);
 if(mobile){await c('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await c('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
 else {await c('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});await c('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1});}
 }
await c('Page.navigate',{url:origin+'/bc-gos/?regions=6&species=Mountain+Goat&wmu=6-20'});
await sleep(900);
await until("!!document.querySelector('.pv-unit-maps')&&!!osMapInstance?.getLayer('os-wmu-fill')");
await sleep(700);
await click('.pv-unit-maps summary');
await until("document.querySelector('.pv-unit-maps').open");
assert(await ev("[...document.querySelectorAll('.pv-unit-maps a')].some(x=>x.innerText.includes('F29')&&x.href.endsWith('#page=6'))"),'F29 missing');
console.log('PASS',label,'regional sources');
await ev("HSMapResearch.returnGOSProvince()");
async function choose(field,value){
 const ok=await ev(`(()=>{let e=document.querySelector('[data-pv-filter="${field}"]');if(!e)return false;e.value=${JSON.stringify(value)};if(e.value!==${JSON.stringify(value)})return false;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
 assert(ok,field+' '+value);
}
await choose('species','Elk');await choose('region','7B');
for(const u of ['7-19','7-49','7-43']){
 await choose('unit',u);
 await sleep(900);
 if(u!=='7-43'){
 assert(await ev("!document.querySelector('.pv-zone-card')&&!osMapInstance.getSource('hs-local-gos-zone')?._data.features.length&&document.querySelector('.pv-content').innerText.includes('Oct')"),'mixed scope '+u);
 }else{
 await until("!!document.querySelector('[data-pilot-ref=\"24\"]')");
 await click('[data-pilot-ref="24"]');
 await until("osMapInstance.getSource('hs-local-gos-zone')?._data.features[0]?.properties.zone==='A'");
 await choose('class','3 Point Bulls');
 await until("!document.querySelector('[data-pilot-ref=\"24\"]')&&!!document.querySelector('[data-pilot-ref=\"25\"]')&&!osMapInstance.getSource('hs-local-gos-zone')?._data.features.some(f=>f.properties.zone==='A')");
 }
 console.log('PASS',label,u);
}
}
console.log(errors);assert(!errors.length,'runtime');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
