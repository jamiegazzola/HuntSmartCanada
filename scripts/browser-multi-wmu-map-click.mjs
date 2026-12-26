import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19562;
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






async function choosePoint(map,layer,avoid=[]){
 const geom=map==='osMapInstance'?'osGetWMUGeoJSON()':'(bcWmuGeoJSON||BC_WMU_GEOJSON)';
 const code="(()=>{let m="+map+",r=m.getCanvas().getBoundingClientRect(),w=m.getCanvas(),g="+geom+";const avoid="+JSON.stringify(avoid)+";const index=g?.features.map(f=>({f,b:turf.bbox(f),mu:f.properties.wmu_id}))||[];for(let y=95;y<r.height-40;y+=20)for(let x=35;x<r.width-35;x+=20){const el=document.elementFromPoint(r.x+x,r.y+y);if(el!==w)continue;let f=m.queryRenderedFeatures([x,y],{layers:['"+layer+"']})[0];let mu;{let q=m.unproject([x,y]);const hit=index.find(({f,b})=>q.lng>=b[0]&&q.lng<=b[2]&&q.lat>=b[1]&&q.lat<=b[3]&&turf.booleanPointInPolygon([q.lng,q.lat],f));mu=hit?.mu}if(mu&&!avoid.includes(mu))return {x:r.x+x,y:r.y+y,mu}}})()";
 for(let i=0;i<30;i++){let p=await ev(code);if(p)return p;await sleep(500)}return null
}
async function click(target,mobile){
 if(mobile){await c('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:target.x,y:target.y}]});await sleep(120);await c('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
 else for(const type of ['mouseMoved','mousePressed','mouseReleased']){await c('Input.dispatchMouseEvent',{type,x:target.x,y:target.y,button:type==='mouseMoved'?'none':'left',buttons:type==='mousePressed'?1:0,clickCount:1});await sleep(120);if(type==='mouseMoved')console.log('Hover target',await ev('document.elementFromPoint('+target.x+','+target.y+')?.className'))}
 await sleep(250)
}
for(const mobile of [false,true]){
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1440,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Emulation.setTouchEmulationEnabled',{enabled:mobile});
 for(const mode of ['gos','leh']){
  const id=mode==='gos'?'hsMultiGOS':'hsMultiLEH',map=mode==='gos'?'osMapInstance':'fullMapInstance',layer=mode==='gos'?'os-wmu-fill':'wmu-fill';
  const url=mode==='gos'?'/bc-gos/?regions=8&species=Mule+Deer+%28Black-tailed%29&wmu=8-12':'/interactive-map/#bcleh?region=3&species=Mountain%20Goat&wmu=3-32';
  await c('Page.navigate',{url:origin+url});
  await until("!!document.querySelector('#"+id+" [data-area-on=\"1\"]')&&!!"+map+"?.getLayer('"+layer+"')");
  await ev("document.querySelector('#"+id+" [data-area-on=\"1\"]').click()");
  await until("!!document.querySelector('#"+id+" [data-area-clear]')");
  await ev("document.querySelector('#"+id+" [data-area-clear]').click()");
  await until("!"+map+".isMoving()");
  await sleep(1800);
  // Put the camera at a stable, representative viewport after legacy startup fit.
  await ev(map+".jumpTo({center:"+(mode==='gos'?'[-119.5,49.5]':'[-121.1,50.75]')+",zoom:8});true");
  await sleep(1200);
  assert(await ev("!document.querySelector('#"+id+" [data-area-add]')"),'dropdown still present');
  const first=await choosePoint(map,layer);
  assert(first,'No visible WMU point on '+mode);
  console.log('First target',mode,mobile,first);await click(first,mobile);
  await until(map+".getSource('hs-area-selection-source')?._data.features.length===1");
  const next=await choosePoint(map,layer,[first.mu]);
  assert(next,'No second WMU point on '+mode);
  console.log('Second target',mode,mobile,next);await click(next,mobile);
  await until(map+".getSource('hs-area-selection-source')?._data.features.length===2");
  const ids=await ev(map+".getSource('hs-area-selection-source')._data.features.map(f=>f.properties.wmu_id)");
  assert(ids.includes(first.mu)&&ids.includes(next.mu),'wrong WMUs: '+JSON.stringify(ids));
  assert(await ev(map+".getLayer('hs-area-selection-fill')&&"+map+".getPaintProperty('hs-area-selection-fill','fill-opacity')===0.34"),'fill missing');
  console.log('First target',mode,mobile,first);await click(first,mobile);
  await until(map+".getSource('hs-area-selection-source')?._data.features.length===1");
  assert(await ev(map+".getSource('hs-area-selection-source')._data.features[0].properties.wmu_id")===(next.mu),'incorrect unit removed');
  console.log('PASS actual '+(mobile?'touch':'mouse')+' '+mode+' selection/deselection',first.mu,next.mu);
 }
}
console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
