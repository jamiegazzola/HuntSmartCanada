// Headless Chrome check of the Yukon Species Map: mapped key-area coverage grid (Model B) and key-area view. Google Maps needs an allowed origin, so default 8080.
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19517;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},1500000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async(expression,awaitPromise=false)=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise})).result?.value;
const origin=process.argv[2]||'http://localhost:8080';const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function until(expr){for(let i=0;i<160;i++){if(await ev(expr))return true;await sleep(250)}return false}
await c('Page.enable');await c('Runtime.enable');
const leg=`(document.getElementById('yt-species-legend')?.textContent||'')`;
const pick=v=>ev(`(()=>{const s=document.getElementById('species');s.value='${v}';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
for(const mobile of [false,true]){
 const label=mobile?'mobile':'desktop';errors.length=0;
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Page.navigate',{url:origin+'/species-map/'});
 assert(await until(`!!document.getElementById('province-yukon')&&!!window.google?.maps?.Data`),label+': species map with Google Maps');
 await ev(`document.getElementById('province-yukon').click()`);
 assert(await until(`document.body.classList.contains('province-yukon')`),label+': Yukon');
 await pick('moose');await sleep(300);await pick('sheep');
 // counts are the precomputed grid's (scripts/build-yt-coverage.py): sheep all seasons 807 / 164 / 69 cells
 assert(await until(`/thinhorn sheep · mapped key-area coverage · 1,040 cells/.test(${leg})&&/60–100% mapped 69/.test(${leg})&&/Under 25% mapped 807/.test(${leg})&&/Blank: no mapped key area/.test(${leg})&&/Not animal numbers/.test(${leg})`),label+': sheep coverage legend (1040 cells)');
 assert(await ev(`/Contains information licensed under the Open Government Licence – Yukon/.test(document.getElementById('layer-note-text').textContent)&&/not produced or endorsed/.test(document.getElementById('layer-note-text').textContent)`),label+': licence attribution and non-endorsement');
 await ev(`document.querySelector('[data-yt-season="winter"]').click()`);
 assert(await until(`/1,040|947 cells · winter/.test(${leg})&&/947 cells · winter/.test(${leg})`),label+': winter coverage (947 cells)');
 await ev(`document.querySelector('[data-yt-view="areas"]').click()`);
 assert(await until(`/thinhorn sheep key areas · 967 · winter/.test(${leg})&&/Winter range 830/.test(${leg})`),label+': key-area view, winter (967 areas)');
 await ev(`document.querySelector('[data-yt-view="cov"]').click()`);await ev(`document.querySelector('[data-yt-season=""]').click()`);
 await pick('moose');
 assert(await until(`/moose · mapped key-area coverage · 1,665 cells/.test(${leg})`),label+': moose coverage (1665 cells)');
 await pick('goat');
 assert(await until(`/mountain goat key areas/.test(${leg})&&!document.querySelector('[data-yt-view]')`),label+': goat has key areas only (no grid)');
 assert(await ev(`document.documentElement.scrollWidth<=innerWidth`),label+': no horizontal overflow');
 assert(!errors.length,label+': page errors '+errors.join(' | '));
 console.log('PASS',label,'Yukon Species Map coverage grid + key areas');
}
}finally{ws?.close();chrome.kill();clearTimeout(watchdog);setTimeout(async()=>{await new Promise(r=>setTimeout(r,800));try{(await import('node:fs')).rmSync(dir,{recursive:true,force:true})}catch{}},0)}
