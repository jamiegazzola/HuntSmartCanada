import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19484;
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



for(const mobile of process.env.GOS_DESKTOP_ONLY?[false]:[false,true]){
 const label=mobile?'mobile':'desktop';
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Emulation.setTouchEmulationEnabled',{enabled:mobile});
 async function click(selector){
 await ev("document.querySelector("+JSON.stringify(selector)+").scrollIntoView({block:'center',behavior:'instant'})");
 await sleep(450);
 const p=await ev(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2}})()`);
 await sleep(250);
 if(mobile&&process.env.GOS_LABEL_SMOKE){await ev('document.querySelector('+JSON.stringify(selector)+').click()');}
 else if(mobile){await c('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await c('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
 else {await c('Input.dispatchMouseEvent',{type:'mousePressed',...p,button:'left',clickCount:1});await c('Input.dispatchMouseEvent',{type:'mouseReleased',...p,button:'left',clickCount:1});}
 }
const checks=process.env.GOS_LABEL_SMOKE?[['7-21','Elk','24'],['7-43','Elk','24','25','28'],['6-9','Mountain Goat','17']]:[
 ['7-43','Elk','24','25','28'],['7-43','Mule Deer (Black-tailed)','west','east'],['7-42','Elk','23','26','27'],
 ['6-9','Mountain Goat','17'],['7-20','White-tailed Deer','20','21'],['7-21','Elk','24'],['7-46','Elk','24'],
 ['7-58','Bison','22'],...['4-3','4-4','4-5','4-20'].flatMap(u=>[[u,'White-tailed Deer','15'],[u,'Mule Deer (Black-tailed)','14']])
];
await c('Page.navigate',{url:origin+'/bc-gos/?regions=7B&species=Elk&wmu=7-43'});
await sleep(800);
await until("!!document.querySelector('.pv-zone-card')&&!!osMapInstance?.getLayer('os-wmu-fill')");
async function choose(field,value){
 const ok=await ev(`(()=>{let e=document.querySelector('[data-pv-filter="${field}"]');if(!e)return false;e.value=${JSON.stringify(value)};if(e.value!==${JSON.stringify(value)})return false;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);
 assert(ok,field+' '+value);
}
for(const [u,sp,...ids] of checks){
 console.log('START',label,u,sp);
 await ev("HSMapResearch.returnGOSProvince()");
 await until("!osMapInstance.getSource('hs-local-gos-zone')?._data.features.length");
 await choose('species',sp);await choose('region',u.startsWith('7-')?'7B':u[0]);await choose('unit',u);
 await until("osSelectedWMU==='"+u+"'&&!!document.querySelector('.pv-zone-card')");
 await sleep(600);
 for(const id of ids){
 const sel='[data-pilot-ref="'+id+'"]';
 await until('!!document.querySelector('+JSON.stringify(sel)+')');
 if(u==='7-43'&&sp==='Elk'){
  const title=await ev('document.querySelector('+JSON.stringify(sel)+')?.querySelector(".pv-season-title strong")?.textContent');
  assert(title===({'24':'6 point Bull Elk','25':'3 point Bull Elk','28':'Antlerless Elk'}[id]),'incorrect Elk season title '+title);
 }
 await click(sel);await sleep(350);
 if(!await ev('document.querySelector('+JSON.stringify(sel)+')?.getAttribute("aria-pressed")==="true"'))await click(sel);
 if(id==='17'){
 await until("!osMapInstance.getSource('hs-local-gos-zone')?._data.features.length&&document.querySelector('.pv-pilot-source-map').href.endsWith('#page=4')");console.log('PASS source only',label,u);continue;
 }
 await until("osMapInstance.getSource('hs-local-gos-zone')?._data.features[0]?.properties.referenceIds.includes('"+id+"')&&osMapInstance.queryRenderedFeatures({layers:['hs-local-gos-zone']}).some(f=>f.properties.wmu==='"+u+"'&&f.properties.species===osSelSpecies)");
 if(u==='7-43'&&sp==='Elk'){
  const zone=await ev("osMapInstance.getSource('hs-local-gos-zone')._data.features[0].properties.zone");
  assert(zone===(id==='24'?'A':'B'),'incorrect Elk zone '+zone);
 }
 await until("osMapInstance.getLayer('hs-local-gos-zone-label')&&osMapInstance.getPaintProperty('hs-local-gos-zone','fill-color')==='#32b66b'&&document.querySelector('.os-map-legend').innerText.includes('Open for this season')&&document.querySelector('.os-map-legend').innerText.includes('Not open for this season')");
 await until("osMapInstance.queryRenderedFeatures({layers:['hs-local-gos-zone-label']}).some(f=>f.properties.displayLabel.startsWith('Open for this season'))");
 const labelText=await ev("osMapInstance.getSource('hs-local-gos-zone-label-point')._data.features[0].properties.displayLabel");
 const anchor=await ev("(()=>{const labels=osMapInstance.getSource('hs-local-gos-zone-label-point')._data.features;const area=osMapInstance.getSource('hs-local-gos-zone')._data.features[0];return labels.length>=1&&labels[0].geometry.type==='Point'&&turf.booleanPointInPolygon(labels[0],area)})()");
 assert(anchor,'expected open-area label anchored inside the selected polygon');
 const visibleLabels=await ev("osMapInstance.queryRenderedFeatures({layers:['hs-local-gos-zone-label']}).length");
 assert(visibleLabels>=1&&visibleLabels<=2,'expected one label per open/closed area, got '+visibleLabels);
 const isolated=await ev("osMapInstance.getPaintProperty('os-wmu-fill','fill-opacity')===0&&osMapInstance.getSource('hs-local-gos-zone')._data.features.length===1");assert(isolated,'surrounding WMUs must have no fill');
 if(u==='7-21'){const complement=await ev("(()=>{const a=osMapInstance.getSource('hs-local-gos-zone')._data.features[0];const b=osMapInstance.getSource('hs-local-gos-zone-excluded')._data.features[0];const unit=osGetWMUGeoJSON().features.find(f=>HSMapResearch.cleanMU(f.properties.wmu_id||f.properties.MU||f.properties.WMUNIT_NUM||f.properties.mu)==='7-21');return !!b&&Math.abs(turf.area(a)+turf.area(b)-turf.area(unit))/turf.area(unit)<.001})()");assert(complement,'open and red excluded areas must partition the selected WMU');}
 assert(labelText.startsWith('Open for this season')&&labelText.includes('(estimated)'),'map label incorrect '+labelText);
 const txt=await ev("document.querySelector('.pv-content').innerText");
 assert(txt.includes('Green = open for this season (estimated); red = not open for this season.'),'missing card key');
 assert(!txt.includes('NaN')&&!txt.includes('undefined'),'label error');
 console.log('PASS',label,u,id);
 }
}
}
console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
