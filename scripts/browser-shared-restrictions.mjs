import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19486;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},1500000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async(expression,awaitPromise=false)=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise})).result?.value;
await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});

const origin=process.argv[2]||'http://localhost:8080';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function until(expr){for(let i=0;i<100;i++){if(await ev(expr))return;await sleep(250)}console.log(errors,await ev("[typeof fullMapSelectedWMU!=='undefined'?fullMapSelectedWMU:null,document.querySelector('#hsLehRestrictions')?.innerText,document.querySelector('#gosPrototype')?.innerText.slice(0,300)]"));throw Error('timeout '+expr)}




for(const mobile of [false,true]){
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Emulation.setTouchEmulationEnabled',{enabled:mobile});
 await c('Page.navigate',{url:origin+'/bc-gos/?regions=3&species=Moose&wmu=3-30'});
 await until("osSelectedWMU==='3-30'&&!!document.querySelector('#gosPrototype [data-restriction-group-toggle]')");
 // 3-30 also holds park closures since the province inventory; test the Elephant Hills access group.
 const eh="[...document.querySelectorAll('#gosPrototype [data-restriction-category]')].find(g=>[...g.querySelectorAll('[data-restriction-card]')].some(c=>c.textContent.includes('Elephant Hills')))";
 const ehCount=await ev("("+eh+")?.querySelectorAll('[data-restriction-card]').length||0");
 assert(ehCount>0,'3-30 missing');
 assert(await ev("("+eh+").querySelector('[data-category-count]').textContent==='0 of "+ehCount+" visible'&&!document.querySelector('#gosPrototype [data-restriction-toggle]:checked')"),'3-30 default off');
 await ev("("+eh+").querySelector('[data-restriction-group-toggle]').click()");
 await until("osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length==="+ehCount+"&&osMapInstance.getSource('hs-local-gos-restrictions')._data.features.some(f=>f.properties.title==='Elephant Hills')");
 console.log('PASS',mobile?'mobile':'desktop','3-30 Elephant Hills');
 await c('Page.navigate',{url:origin+'/bc-gos/?regions=7B&species=Elk&wmu=7-43'});
 await until("osSelectedWMU==='7-43'&&!!document.querySelector('#gosPrototype [data-restriction-category=corridor]')");
 assert(await ev("document.querySelector('#gosPrototype [data-restriction-category=corridor]').textContent.includes('400 m from road')"),'width missing');
 await ev("document.querySelector('#gosPrototype [data-restriction-category=corridor] [data-restriction-group-toggle]').click()");
 await until("osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.filter(f=>f.properties.category==='route').length===2");
 assert(await ev("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.every(f=>f.properties.wmu==='7-43'&&f.geometry.type.includes('LineString'))"),'wrong routes');
 console.log('PASS',mobile?'mobile':'desktop','7-43 route centerlines 10m/400m');
 await c('Page.navigate',{url:origin+'/interactive-map/#bcleh?region=3&species=Mountain%20Goat&wmu=3-32'});
 await until("typeof fullMapSelectedWMU!=='undefined'&&fullMapSelectedWMU==='3-32'&&!!document.querySelector('#hsLehRestrictions [data-restriction-group-toggle]')&&!!fullMapInstance");
 assert(await ev("document.querySelector('#hsLehRestrictions [data-restriction-count]').textContent.startsWith('0 of ')"),'LEH default off');
 await ev("document.querySelector('#hsLehRestrictions [data-restriction-group-toggle]').click()");
 await until("fullMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length>0");
 const ids=await ev("fullMapInstance.getSource('hs-local-gos-restrictions')._data.features.map(f=>f.properties.id).sort().join(',')");
 await ev("HSMapResearch.switchMode('gos')");
 await until("osSelectedWMU==='3-32'&&osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length>0");
 assert(await ev("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.map(f=>f.properties.id).sort().join(',')")===ids,'shared state mismatch');
 await ev("document.querySelector('#gosPrototype [data-restriction-reset]').click()");
 await until("osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length===0");
 await ev("HSMapResearch.switchMode('leh')");
 await until("fullMapSelectedWMU==='3-32'&&document.querySelector('#hsLehRestrictions [data-restriction-count]')?.textContent.startsWith('0 of ')&&fullMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length===0");
 console.log('PASS',mobile?'mobile':'desktop','LEH/GOS shared visibility + reset');
}
console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
