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



const requireFile=(await import('node:fs')).readFileSync;
// Province inventory: every area and route served for each WMU (scripts/refresh-local-gos.cjs).
const coverage=JSON.parse(requireFile('site/gos-zone-pilot/restriction-coverage.json','utf8'));
const counts=Object.fromEntries(Object.entries(coverage.units).map(([u,c])=>[u,c.areas+c.routes]));
const tests=[['3-32','Bighorn Mountain Sheep'],['3-28','Mule Deer'],['3-29','Mule Deer'],['4-22','Elk'],['4-23','Elk'],['4-20','Elk'],['7-43','Elk'],['7-21','Elk'],['5-3','Mule Deer'],['3-17','Bighorn Mountain Sheep']];
async function choose(field,value){const ok=await ev(`(()=>{let e=document.querySelector('[data-pv-filter="${field}"]');if(!e)return false;const option=[...e.options].find(o=>o.value===${JSON.stringify(value)}||o.value.startsWith(${JSON.stringify(value)}));if(!option)return false;e.value=option.value;e.dispatchEvent(new Event('change',{bubbles:true}));return true})()`);assert(ok,'choose '+field+' '+value);}
for(const mobile of [false,true]){
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Emulation.setTouchEmulationEnabled',{enabled:mobile});
 await c('Page.navigate',{url:origin+'/bc-gos/?regions=3&species=Bighorn%20Mountain%20Sheep&wmu=3-32'});
 await until("osSelectedWMU==='3-32'&&!!osMapInstance?.getLayer('os-wmu-fill')");
 for(const [u,sp] of (mobile?[tests[0],tests[6],tests[9]]:tests)){
  if(await ev('osSelectedWMU')!==u){await ev('HSMapResearch.returnGOSProvince()');await choose('species',sp);await choose('region',u.startsWith('7-')?'7B':u[0]);await choose('unit',u);}
  const n=counts[u];
  await until('osSelectedWMU==='+JSON.stringify(u)+'&&document.querySelectorAll("[data-restriction-card]").length==='+n);
  const initial=await ev("({shown:osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length||0,checked:document.querySelectorAll('[data-restriction-toggle]:checked,[data-restriction-group-toggle]:checked').length,collapsed:[...document.querySelectorAll('.pv-restriction-children')].every(e=>e.hidden),count:document.querySelector('[data-restriction-count]').textContent})");
  assert(initial.shown===0&&initial.checked===0&&initial.collapsed&&initial.count==='0 of '+n+' visible','not default off '+u+JSON.stringify(initial));
  const groups=await ev("[...document.querySelectorAll('[data-restriction-category]')].map(e=>({id:e.dataset.restrictionCategory,n:e.querySelectorAll('[data-restriction-card]').length}))");
  assert(groups.reduce((sum,g)=>sum+g.n,0)===n,'group partition '+u);
  const g=groups.find(g=>g.n>1)||groups[0],sel='[data-restriction-category="'+g.id+'"]';
  await ev("document.querySelector("+JSON.stringify(sel+" [data-restriction-expand]")+").click()");
  assert(await ev("!document.querySelector("+JSON.stringify(sel+" .pv-restriction-children")+").hidden"),'group expand failed');
  await ev("document.querySelector("+JSON.stringify(sel+" [data-restriction-group-toggle]")+").click()");
  await until("osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length==="+g.n);
  const f=await ev("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.map(f=>({w:f.properties.wmu,group:f.properties.overlayGroup,id:f.properties.id,area:turf.area(f)}))");
  assert(f.every(x=>x.w===u&&x.area>0&&x.group===g.id),'wrong geometry or category '+u);
  if(u==='3-32'){assert(await ev("document.querySelector('[data-restriction-card=\"C20\"]').textContent.includes('Spruce Lake')"),'C20 missing');// The Camelsfoot sheep closure (Map C21) is a species restriction card once the province inventory is loaded.
assert(await ev("/Camelsfoot/.test(document.querySelector('[data-restriction-card=\"C21\"]')?.textContent||'')&&/sheep/i.test(document.querySelector('[data-restriction-card=\"C21\"]')?.textContent||'')"),'Camelsfoot C21 sheep card missing');}
  const individual=sel+' [data-restriction-toggle]';
  await ev("document.querySelector("+JSON.stringify(individual)+").click()");
  await until("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.length==="+(g.n-1));
  assert(await ev("document.querySelector("+JSON.stringify(sel+" [data-restriction-group-toggle]")+").indeterminate")===(g.n>1),'mixed state '+u);
  await ev("document.querySelector("+JSON.stringify(individual)+").click()");
  await until("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.length==="+g.n);
  assert(await ev("document.querySelector("+JSON.stringify(sel+" [data-restriction-group-toggle]")+").checked"),'checked state '+u);
  await ev("document.querySelector('[data-restriction-reset]').click()");
  await until("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.length===0");
  assert(await ev("document.querySelector('[data-restriction-reset]').disabled&&document.querySelectorAll('[data-restriction-toggle]:checked,[data-restriction-group-toggle]:checked').length===0"),'reset failed');
  console.log('PASS',mobile?'mobile':'desktop',u,n,'layers default off, grouped, toggle, reset');
 }
 await ev('HSMapResearch.returnGOSProvince()');await until("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.length===0");
}
console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
