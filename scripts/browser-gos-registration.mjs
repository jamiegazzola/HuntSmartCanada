import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19464;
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
const cases=JSON.parse((await import('node:fs')).readFileSync('bc-gos-research.js','utf8').match(/const pilotCases=(.*);/)[1]);
const refs=['13','7','16','25','22','22','14','23','closure'];
for(const i of [3,8,7,4,5,6,2,0,1]){const a=cases[i];
 if(process.env.ONLY&&!process.env.ONLY.split(',').includes(a.wmu))continue;
 const query=new URLSearchParams({regions:a.wmu.startsWith('7-')?'7B':a.wmu[0],species:a.species,wmu:a.wmu});
 console.log('START',label,a.wmu,a.species);
 await c('Page.navigate',{url:origin+'/bc-gos/?'+query});
 await sleep(500);
 await until("!!document.querySelector('.pv-zone-card')&&!!osMapInstance?.getLayer('os-wmu-fill')");
 await sleep(850);
 for(const id of a.wmu==='7-20'?['25','24','28']:refs[i]==='23'?['23','26','27']:[refs[i]]){
 if(id!=='closure'){
 const sel='[data-pilot-ref="'+id+'"]';
 await until('!!document.querySelector('+JSON.stringify(sel)+')');
 await click(sel);
 await sleep(500);
 if(!await ev('document.querySelector('+JSON.stringify(sel)+')?.getAttribute("aria-pressed")==="true"')){
 console.log('retry',id,await ev("document.querySelector('.pv-content')?.innerText.slice(0,230)"));await click(sel);
 }
 }
 await sleep(650);
 if(id==='26'){await until("!osMapInstance.getSource('hs-local-gos-zone')?._data.features.length");continue}
 await until("osMapInstance.getSource('hs-local-gos-zone')?._data.features[0]?.properties.referenceIds.includes('"+id+"')&&osMapInstance.queryRenderedFeatures({layers:['hs-local-gos-zone']}).length>0");
 const result=await ev("({legend:document.querySelector('.os-map-legend').innerText,color:osMapInstance.getPaintProperty('hs-local-gos-zone','fill-color'),src:document.querySelector('.pv-pilot-source-map').href})");
 assert(result.src.endsWith(a.previewImage.split('/').pop().slice(0,-4))&&result.legend.includes('WMU context'),JSON.stringify(result));
 if(id==='closure')assert(result.color==='#b63d38'&&result.legend.includes('closed'),'closure');
 console.log('PASS',label,a.wmu,id,result.color);
 }
 await ev('HSMapResearch.returnGOSProvince()');
 await until("!osMapInstance.getSource('hs-local-gos-zone')?._data.features.length");
}
}

console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
