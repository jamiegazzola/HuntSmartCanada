import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19556;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},1500000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(JSON.stringify(m.params.exceptionDetails));if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async expression=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:false})).result?.value;
await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});

const origin=process.argv[2]||'http://localhost:8080';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function until(expr){for(let i=0;i<160;i++){if(await ev(expr))return;await sleep(250)}console.log(errors,await ev("[typeof fullMapSelectedWMU!=='undefined'?fullMapSelectedWMU:null,document.querySelector('#hsLehRestrictions')?.innerText,document.querySelector('#gosPrototype')?.innerText.slice(0,300)]"));throw Error('timeout '+expr)}





for(const mobile of [false,true]){
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1440,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Emulation.setTouchEmulationEnabled',{enabled:mobile});
 for(const mode of ['gos','leh']){
  const id=mode==='gos'?'hsMultiGOS':'hsMultiLEH',map=mode==='gos'?'osMapInstance':'fullMapInstance';
  const url=mode==='gos'?'/bc-gos/?regions=3&species=Moose&wmu=3-30':'/interactive-map/#bcleh?region=3&species=Mountain%20Goat&wmu=3-32';
  await c('Page.navigate',{url:origin+url});
  await until("!!document.querySelector('#"+id+" [data-area-on=\"1\"]')&&!!"+map+"?.getLayer('"+(mode==='gos'?'os-wmu-fill':'wmu-fill')+"')");
  await ev("document.querySelector('#"+id+" [data-area-on=\"1\"]').click()");
  await until("document.querySelector('#"+id+" .pv-multi-body')&&"+map+".getSource('hs-area-selection-source')?._data.features.length===1");
  const original=mode==='gos'?'3-30':'3-32',second=mode==='gos'?'3-32':'3-30';
  await ev("(()=>{const m="+map+",g="+(mode==='gos'?"osGetWMUGeoJSON()":"(bcWmuGeoJSON||BC_WMU_GEOJSON)")+",f=g.features.find(x=>x.properties.wmu_id==='"+second+"');const c=turf.centerOfMass(f),p=turf.booleanPointInPolygon(c,f)?c:turf.pointOnFeature(f),[lng,lat]=p.geometry.coordinates;HSMultiWMU.pick('"+mode+"',m,{point:m.project([lng,lat]),lngLat:{lng,lat},originalEvent:{}})})()");
  await until(map+".getSource('hs-area-selection-source')?._data.features.length===2&&!!document.querySelector('#"+id+" [data-restriction-group-toggle]')");
  await ev("document.querySelectorAll('#"+id+" [data-restriction-group-toggle]').forEach(x=>{if(!x.checked)x.click()})");
  await until(map+".getSource('hs-local-gos-restrictions')?._data.features.some(f=>f.properties.wmu==='"+original+"')&&"+map+".getSource('hs-local-gos-restrictions')?._data.features.some(f=>f.properties.wmu==='"+second+"')");
  await until(map+".getLayer('hs-area-selection-fill')&&"+map+".getLayer('hs-area-selection-labels')&&"+map+".getPaintProperty('hs-area-selection-fill','fill-opacity')===0.34");
  assert(await ev(map+".getPaintProperty('hs-area-selection-fill','fill-color')==='#54b978'"),'fill color mismatch');
  assert(await ev(map+".getPaintProperty('"+(mode==='gos'?'os-wmu-fill':'wmu-fill')+"','fill-color')==='#808080'"),'native selection fill not muted');
  const result=await ev("({units:"+map+".getSource('hs-area-selection-source')._data.features.map(f=>f.properties.wmu_id),layers:"+map+".getSource('hs-local-gos-restrictions')._data.features.map(f=>f.properties.wmu),width:document.querySelector('#"+id+"').getBoundingClientRect().width})");
  console.log('PASS',mobile?'mobile':'desktop',mode,result);
  await ev("document.querySelector('#"+id+" [data-area-unit=\""+second+"\"]').click()");
  await until(map+".getSource('hs-area-selection-source')?._data.features.length===1");
  await ev("document.querySelector('#"+id+" [data-area-on=\"0\"]').click()");
  await until(map+".getSource('hs-area-selection-source')?._data.features.length===0&&!document.querySelector('#"+id+" .pv-multi-body')");
 }
}
console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
