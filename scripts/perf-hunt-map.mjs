// Hunt Map speed check on the REAL GPU: load, WMU clicks, LEH tabs, species changes, pan fps (BC + Alberta).
// Usage: node scripts/perf-hunt-map.mjs http://localhost:8082   (opens an off-screen Chrome window, closed at the end)
// Headless/SwiftShader runs make WebGL look 5-10x slower than it is; do not use them for map timings.
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19533;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--window-position=3000,3000','--window-size=1440,900','--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},1500000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async(expression,awaitPromise=false)=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise})).result?.value;
const origin=process.argv[2]||'http://localhost:8080';const assert=(ok,msg)=>{if(!ok)throw Error(msg)};const fs=await import('node:fs');
async function until(expr){for(let i=0;i<240;i++){if(await ev(expr))return true;await sleep(250)}return false}

await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});
const tab=async t=>{await ev(`document.querySelector('#hsYtGosPanel [data-ag-tab="${t}"]').click()`);await sleep(400)};
const setSp=async v=>{await ev(`(()=>{const s=document.getElementById('hsYtGosSp');s.value=${JSON.stringify(v)};s.dispatchEvent(new Event('change'))})()`);await sleep(600)};
const txt=async()=>ev(`document.getElementById('hsYtGosBody').innerText`);
const statusIs=async(u,v)=>{for(let i=0;i<40;i++){if(await status(u)===v)return true;await sleep(250)}return false};
const status=async u=>ev(`(fullMapInstance.getSource('hs-yt-gos-src')._data.features.find(f=>f.properties.wmu==='${u}')||{properties:{}}).properties.status`);
const mobile=process.env.MOBILE==='1';
await c('Network.enable');await c('Performance.enable');
const net={};let bytes=0,reqs=0;ws.addEventListener('message',e=>{const m=JSON.parse(e.data);if(m.method==='Network.responseReceived'){net[m.params.requestId]=m.params.response.url}if(m.method==='Network.loadingFinished'){bytes+=m.params.encodedDataLength;reqs++;const u=net[m.params.requestId]||'';if(m.params.encodedDataLength>150000)big.push([Math.round(m.params.encodedDataLength/1024)+'KB',u.replace(origin,'').slice(0,90)])}});
const big=[];
await c('Page.addScriptToEvaluateOnNewDocument',{source:`window.__lt=[];new PerformanceObserver(l=>{for(const e of l.getEntries())window.__lt.push([Math.round(e.startTime),Math.round(e.duration)])}).observe({type:'longtask',buffered:true});`});
await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1440,height:mobile?844:900,deviceScaleFactor:1,mobile});
if(mobile)await c('Emulation.setCPUThrottlingRate',{rate:4});
const t0=Date.now();
await c('Page.navigate',{url:origin+'/interactive-map'});
await until("document.readyState==='complete'");const tLoad=Date.now()-t0;
await until("typeof fullMapInstance!=='undefined'&&fullMapInstance&&fullMapInstance.isStyleLoaded()&&fullMapInstance.loaded()");const tMap=Date.now()-t0;
await until("typeof DATA!=='undefined'&&DATA.length>0&&!!window.HSLehTabs");const tData=Date.now()-t0;
await sleep(2500);
const lt=JSON.parse(await ev('JSON.stringify(__lt)'));
console.log(mobile?'MOBILE (4x CPU slowdown)':'DESKTOP');
console.log('load event',tLoad,'ms | map ready',tMap,'ms | data ready',tData,'ms | requests',reqs,'| transferred',Math.round(bytes/1024),'KB');
console.log('long tasks during load:',lt.length,'total',lt.reduce((a,b)=>a+b[1],0),'ms | worst',JSON.stringify(lt.sort((a,b)=>b[1]-a[1]).slice(0,6)));
console.log('big files',JSON.stringify(big.slice(0,12)));
// interaction timer: run action, wait 2 frames + idle, report wall time and long tasks
const act=async(name,code,settle=`true`)=>{await ev('__lt.length=0');const r=await ev(`new Promise(res=>{const s=performance.now();try{${code}}catch(e){res('ERR '+e.message)};const done=()=>requestAnimationFrame(()=>requestAnimationFrame(()=>res(Math.round(performance.now()-s))));const t=performance.now();(function w(){if((${settle})||performance.now()-t>8000)done();else setTimeout(w,16)})()})`,true);await sleep(1500);const l=JSON.parse(await ev('JSON.stringify(__lt)'));console.log(name.padEnd(28),String(r).padStart(6),'ms | long tasks',l.length,'sum',l.reduce((a,b)=>a+b[1],0),'ms max',Math.max(0,...l.map(x=>x[1])))};
await act('BC species → Bighorn',`fullMapSetSpecies('Bighorn Sheep')`);
await act('BC click WMU 5-4',`fullMapSelectWMU('5-4',true)`,`!!document.querySelector('#fullMapResultsGrid .fm-card')`);
await sleep(2000);
await act('tab Harvest',`HSLehTabs.select('harvest')`);
await act('tab Timing',`HSLehTabs.select('timing')`);
await act('tab Map',`HSLehTabs.select('map')`);
await act('tab Draws',`HSLehTabs.select('draws')`);
await act('BC click WMU 3-17',`fullMapSelectWMU('3-17',true)`);
await act('BC species → Moose',`fullMapSetSpecies('Moose')`);
// pan fps
const fps=await ev(`new Promise(res=>{let f=0,worst=0,last=performance.now();const s=last;const m=fullMapInstance;m.easeTo({center:[m.getCenter().lng+2,m.getCenter().lat+0.6],zoom:m.getZoom()-1,duration:1500});(function tick(){const n=performance.now();worst=Math.max(worst,n-last);last=n;f++;if(n-s<1600)requestAnimationFrame(tick);else res(JSON.stringify({fps:Math.round(f/((n-s)/1000)),worstFrame:Math.round(worst)}))})()})`,true);
console.log('BC pan/zoom 1.5s',fps);
await ev(`[...document.querySelectorAll('[data-hs-im-province="AB"]')].find(b=>b.offsetParent).click()`);
const tab0=Date.now();await until("fullMapProvince==='AB'&&fullMapInstance.isStyleLoaded()&&typeof AB_DATA!=='undefined'&&AB_DATA.length>0");console.log('switch to Alberta'.padEnd(28),String(Date.now()-tab0).padStart(6),'ms (incl. polling)');
await sleep(1500);
await act('AB species → Elk',`fullMapSetSpecies('Elk')`);
await act('AB click WMU 332',`fullMapSelectWMU('332',true)`,`!!document.querySelector('#fullMapResultsGrid .fm-card')`);
const fps2=await ev(`new Promise(res=>{let f=0,worst=0,last=performance.now();const s=last;const m=fullMapInstance;m.easeTo({center:[m.getCenter().lng+2,m.getCenter().lat+0.6],zoom:m.getZoom()-1,duration:1500});(function tick(){const n=performance.now();worst=Math.max(worst,n-last);last=n;f++;if(n-s<1600)requestAnimationFrame(tick);else res(JSON.stringify({fps:Math.round(f/((n-s)/1000)),worstFrame:Math.round(worst)}))})()})`,true);
console.log('AB pan/zoom 1.5s',fps2);
const pm=(await c('Performance.getMetrics')).metrics.filter(m=>['JSHeapUsedSize','Nodes','ScriptDuration','LayoutDuration','RecalcStyleDuration','TaskDuration'].includes(m.name)).map(m=>m.name+'='+(m.name.includes('Size')?Math.round(m.value/1048576)+'MB':m.name==='Nodes'?m.value:Math.round(m.value*1000)+'ms'));
console.log('totals',pm.join(' '));
console.log('errors',JSON.stringify(errors));
}finally{ws?.close();chrome.kill();clearTimeout(watchdog);setTimeout(async()=>{await new Promise(r=>setTimeout(r,800));try{(await import('node:fs')).rmSync(dir,{recursive:true,force:true})}catch{}},0)}
