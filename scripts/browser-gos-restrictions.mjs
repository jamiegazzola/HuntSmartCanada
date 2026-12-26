import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19485;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},1500000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async(expression,awaitPromise=false)=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise})).result?.value;
await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});

const origin=process.argv[2]||'http://localhost:8080';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function until(expr){for(let i=0;i<100;i++){if(await ev(expr))return;await sleep(250)}console.log(errors,await ev("[osSelectedWMU,osSelSpecies,osMapInstance.getSource('hs-local-gos-zone')?._data.features[0]?.properties,document.querySelector('.os-map-legend')?.innerText,document.querySelector('.pv-content')?.innerText.slice(0,220)]"));throw Error('timeout '+expr)}



for(const mobile of [false,true]){
 const label=mobile?'mobile':'desktop';
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Emulation.setTouchEmulationEnabled',{enabled:mobile});
 await c('Page.navigate',{url:origin+'/bc-gos/?regions=3&species=Bighorn%20Mountain%20Sheep&wmu=3-17'});
 await sleep(800);
 await until("osSelectedWMU==='3-17'&&!!document.querySelector('[data-pilot-ref=\"13\"]')&&!!osMapInstance?.getLayer('os-wmu-fill')");
 // A unit with one season shows its area without a click (the card reads "Hide season area").
 const expected=await ev("fetch('/gos-zone-pilot/restriction-coverage.json').then(r=>r.json()).then(c=>c.units['3-17'].areas+c.units['3-17'].routes)",true);
 assert(expected>=3,'3-17 restriction inventory missing');
 await until("osMapInstance.getSource('hs-local-gos-zone')?._data.features[0]?.properties.wmu==='3-17'&&document.querySelector('[data-pilot-ref=\"13\"]').getAttribute('aria-pressed')==='true'&&document.querySelectorAll('[data-restriction-card]').length==="+expected);
 assert(await ev("!(osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length||0)&&document.querySelectorAll('[data-restriction-toggle]:checked').length===0"),'restrictions not default off');
 await ev("document.querySelectorAll('[data-restriction-expand]').forEach(e=>e.click());document.querySelectorAll('[data-restriction-group-toggle]').forEach(e=>e.click())");
 await until("osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length==="+expected);
 const data=await ev("(()=>{const layers=osMapInstance.getSource('hs-local-gos-restrictions')._data.features;const w=osGetWMUGeoJSON().features.find(f=>HSMapResearch.cleanMU(f.properties.wmu_id)==='3-17');return layers.map(f=>({id:f.properties.id,type:f.properties.category,area:turf.area(f),bounded:f.properties.wmu==='3-17'}))})()");
 assert(data.length===expected&&data.every(x=>x.area>0&&x.bounded)&&data.find(x=>x.id==='C3').type==='access'&&data.find(x=>x.id==='C14').type==='closure','invalid restriction data');
 await until("osMapInstance.queryRenderedFeatures({layers:['hs-local-gos-restrictions-fill']}).some(f=>f.properties.id==='C3')&&osMapInstance.queryRenderedFeatures({layers:['hs-local-gos-restrictions-fill']}).some(f=>f.properties.id==='C14')");
 const text=await ev("document.querySelector('.pv-content').innerText");
 assert(text.includes('Geographic restrictions')&&text.includes('ATV/e-bike hunting restriction')&&text.includes('No shooting or hunting')&&text.includes('Sept. 1 – Dec. 10'),'restriction sidebar missing text');
 const legend=await ev("document.querySelector('.os-map-legend').innerText");
 assert(legend.includes('ATV, e-bike & mixed vehicle restrictions')&&legend.includes('Hunting & shooting closures'),'legend missing restrictions');
 // Toggling access restriction never changes the season geometry.
 const before=await ev("JSON.stringify(osMapInstance.getSource('hs-local-gos-zone')._data)");
 await ev("document.querySelector('[data-restriction-toggle=\"3-17|C3\"]').click()");
 await until("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.length==="+(expected-1));
 assert(await ev("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.some(f=>f.properties.id==='C14')&&!osMapInstance.getSource('hs-local-gos-restrictions')._data.features.some(f=>f.properties.id==='C3')"),'wrong restriction toggled');
 assert(await ev("JSON.stringify(osMapInstance.getSource('hs-local-gos-zone')._data)")==before,'access toggle changed the hunting season');
 await ev("document.querySelector('[data-restriction-toggle=\"3-17|C3\"]').click()");
 await until("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.length==="+expected);
 // Closure source zoom must leave the selected WMU unchanged.
 await ev("document.querySelector('[data-restriction-card=\"C14\"] details').open=true;document.querySelector('[data-restriction-zoom=\"3-17|C14\"]').click()");
 await sleep(600);
 assert(await ev("osSelectedWMU==='3-17'"),'zoom changed selected unit');
 // Restrictions are local to selected unit, not the full region.
 await ev("HSMapResearch.returnGOSProvince()");
 await until("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.length===0");
 console.log('PASS',label,'C2 sheep, C3 access, C14 closure, toggle, zoom, clearing');
}
console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}

