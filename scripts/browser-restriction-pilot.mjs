import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19487;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},1500000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async expression=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:false})).result?.value;
await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});

const origin=process.argv[2]||'http://localhost:8080';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function until(expr){for(let i=0;i<100;i++){if(await ev(expr))return;await sleep(250)}console.log(errors,await ev("[typeof fullMapSelectedWMU!=='undefined'?fullMapSelectedWMU:null,document.querySelector('#hsLehRestrictions')?.innerText,document.querySelector('#gosPrototype')?.innerText.slice(0,300)]"));throw Error('timeout '+expr)}





const cases=[
 ['1-1',{closure:1}],['2-11',{vehicle:1,'vehicle-seasonal':7,'route-closed':2,corridor:1}],
 ['3-17',{closure:1,vehicle:1,atv:1}],
 ['3-32',{species:1,vehicle:6,'vehicle-seasonal':1,corridor:5}],
 ['4-20',{vehicle:3,'vehicle-hunting':5,snowmobile:11,corridor:10}],
 ['5-3',{vehicle:2,atv:2,road:1,corridor:1}],
 ['6-24',{'vehicle-seasonal':1,'corridor-seasonal':7}],['7-18',{snowmobile:13,'route-closed':1}],
 ['7-43',{vehicle:2,corridor:2}],['8-8',{vehicle:2,corridor:1,'corridor-seasonal':1}]
];
const selector='#hsLehRestrictions';
for(const mobile of [false,true]){
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Emulation.setTouchEmulationEnabled',{enabled:mobile});
 await c('Page.navigate',{url:origin+'/interactive-map/?restriction-pilot='+String(mobile)+'#bcleh?region=3&species=Mountain%20Goat&wmu=3-32'});
 await until("typeof fullMapSelectWMU==='function'&&fullMapSelectedWMU==='3-32'&&!!fullMapInstance?.getLayer('fullmap-wmu-fill')||typeof fullMapSelectWMU==='function'&&fullMapSelectedWMU==='3-32'&&!!document.querySelector('#hsLehRestrictions [data-restriction-count]')&&!!fullMapInstance");
 for(const [u,expected] of cases){
  await ev('fullMapSelectWMU('+JSON.stringify(u)+',true)');
  const total=Object.values(expected).reduce((a,b)=>a+b,0);
  await until("fullMapSelectedWMU==="+JSON.stringify(u)+"&&document.querySelector('#hsLehRestrictions')?.dataset.wmu==="+JSON.stringify(u)+"&&document.querySelector('#hsLehRestrictions').innerText.includes('Geographic restrictions')&&document.querySelectorAll('#hsLehRestrictions [data-restriction-card]').length==="+total);
  assert(await ev("!!document.querySelector('#hsLehRestrictions [data-unit-review]')"),'missing references '+u);
  if(u==='1-1')assert(await ev("['A1 ','A2 ','A4 ','A7 '].every(k=>document.querySelector('#hsLehRestrictions [data-unit-review]').textContent.includes('Map '+k))"),'island references');
  if(!total){
   assert(await ev("document.querySelector('#hsLehRestrictions').innerText.includes('This does not mean there are no restrictions')"),'missing coverage warning '+u);
   console.log('PASS',mobile?'mobile':'desktop',u,'unmapped warning');continue;
  }
  const groups=await ev("[...document.querySelectorAll('#hsLehRestrictions [data-restriction-category]')].map(e=>[e.dataset.restrictionCategory,e.querySelectorAll('[data-restriction-card]').length])");
  assert(JSON.stringify(groups)===JSON.stringify(Object.entries(expected)),'category order/count '+u+' got '+JSON.stringify(groups));
  assert(await ev("document.querySelector('#hsLehRestrictions [data-restriction-count]').textContent==='0 of "+total+" visible'&&[...document.querySelectorAll('#hsLehRestrictions .pv-restriction-children')].every(e=>e.hidden)"),'default state '+u);
  await ev("document.querySelectorAll('#hsLehRestrictions [data-restriction-expand]').forEach(e=>e.click());document.querySelectorAll('#hsLehRestrictions [data-restriction-group-toggle]').forEach(e=>e.click())");
  await until("fullMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length==="+total);
  assert(await ev("fullMapInstance.getSource('hs-local-gos-restrictions')._data.features.every(f=>f.properties.wmu==="+JSON.stringify(u)+")"),'leaked WMU '+u);
  await ev("document.querySelector('#hsLehRestrictions [data-restriction-toggle]').click()");
  await until("fullMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length==="+(total-1));
  await ev("document.querySelector('#hsLehRestrictions [data-restriction-reset]').click()");
  await until("fullMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length===0");
  console.log('PASS',mobile?'mobile':'desktop',u,JSON.stringify(groups),'toggle, reset, default off');
 }
}
console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
