import {spawn} from 'node:child_process';
import {mkdtempSync,writeFileSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19557;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},1500000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async expression=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:false})).result?.value;
await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});

const origin=process.argv[2]||'http://localhost:8080';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function until(expr){for(let i=0;i<160;i++){if(await ev(expr))return;await sleep(250)}console.log(errors,await ev("[typeof fullMapSelectedWMU!=='undefined'?fullMapSelectedWMU:null,document.querySelector('#hsLehRestrictions')?.innerText,document.querySelector('#gosPrototype')?.innerText.slice(0,300)]"));throw Error('timeout '+expr)}






await c('Emulation.setDeviceMetricsOverride',{width:1440,height:900,deviceScaleFactor:1,mobile:false});
await c('Page.navigate',{url:origin+'/bc-gos/?regions=8&species=Mule+Deer+%28Black-tailed%29&wmu=8-12'});
await until("!!document.querySelector('#hsMultiGOS [data-area-on=\"1\"]')&&!!osMapInstance?.getLayer('os-wmu-fill')");
await ev("document.querySelector('#hsMultiGOS [data-area-on=\"1\"]').click()");
await ev("(()=>{const f=osGetWMUGeoJSON().features.find(x=>x.properties.wmu_id==='4-15'),c=turf.centerOfMass(f),p=turf.booleanPointInPolygon(c,f)?c:turf.pointOnFeature(f),[lng,lat]=p.geometry.coordinates;HSMultiWMU.pick('gos',osMapInstance,{point:osMapInstance.project([lng,lat]),lngLat:{lng,lat},originalEvent:{}})})()");
await until("osMapInstance.getSource('hs-area-selection-source')?._data.features.length===2&&!!osMapInstance.getLayer('hs-area-selection-fill')");
await ev("document.querySelector('#hsMultiGOS [data-area-fit]').click()");
await until("!osMapInstance.isMoving()");
await sleep(1400);
const outcome=await ev("(()=>{const m=osMapInstance,r=m.getCanvas().getBoundingClientRect(),panel=document.querySelector('#gosPrototype').getBoundingClientRect();const fs=m.queryRenderedFeatures({layers:['hs-area-selection-fill']});return {units:[...new Set(fs.map(f=>f.properties.wmu_id))],all:m.getSource('hs-area-selection-source')._data.features.map(f=>{const b=turf.bbox(f);let p1=m.project([b[0],b[3]]),p2=m.project([b[2],b[1]]);return {unit:f.properties.wmu_id,left:p1.x,right:p2.x,top:p1.y,bottom:p2.y}}),map:r.toJSON(),panel:panel.toJSON(),fill:m.getPaintProperty('hs-area-selection-fill','fill-opacity'),base:m.getPaintProperty('os-wmu-fill','fill-opacity')}})()");
console.log('Exact screenshot pair',JSON.stringify(outcome));
assert(outcome.units.includes('8-12')&&outcome.units.includes('4-15'),'both selected polygons not rendered');
assert(outcome.all.every(f=>f.right<outcome.panel.left&&f.left>0),'fit did not expose both units');
const shot=await c('Page.captureScreenshot',{format:'png',captureBeyondViewport:false});writeFileSync('/tmp/hs-multi-selected-8-12-4-15.png',Buffer.from(shot.data,'base64'));
await ev("document.querySelector('#hsMultiGOS [data-distribution-toggle]').click()");
await until("!!osMapInstance.getLayer('hs-selected-species-distribution-fill')");
assert(await ev("osMapInstance.getSource('hs-area-selection-source')._data.features.length===2&&!!osMapInstance.getLayer('hs-area-selection-fill')"),'distribution removed group selection');
console.log('PASS group selection and distribution coexist');
console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
