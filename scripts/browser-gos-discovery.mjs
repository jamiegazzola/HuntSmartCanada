import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19428;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},480000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},75000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async expression=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:false})).result?.value;
await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setCacheDisabled',{cacheDisabled:true});await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});

const origin=process.argv[2]||'http://localhost:8080';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function until(expr){for(let i=0;i<180;i++){if(await ev(expr))return;await sleep(250)}throw Error('timeout '+expr)}
for(const [label,width,height,mobile] of [['desktop',1280,900,false],['mobile',390,844,true]]){
 await c('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile});await c('Emulation.setTouchEmulationEnabled',{enabled:mobile});
 await c('Page.navigate',{url:origin+'/bc-gos/?regions=&species=Thinhorn+Mountain+Sheep&wmu='});
 await until("window.__HUNTSMART_MAIN_APP_READY__===true&&!!document.querySelector('#gosPrototype')");
if(!mobile){
await until("!!document.querySelector('#hsGosPrimaryRow')&&!!document.querySelector('#osUnifiedSettingsBtn')&&!!osMapInstance?.getLayer('os-region-fill')");
await sleep(600);
const toolbar=await ev(`(()=>{const row=document.querySelector('#hsGosPrimaryRow'),items=[...row.children].filter(e=>e.getBoundingClientRect().width>0&&getComputedStyle(e).visibility!=='hidden').map(e=>({text:e.innerText||e.querySelector('input')?.placeholder||'',x:e.getBoundingClientRect().x,y:e.getBoundingClientRect().y,right:e.getBoundingClientRect().right,w:e.getBoundingClientRect().width}));return {items,settings:document.querySelector('#osUnifiedSettingsBtn').innerText,open:document.querySelector('.os-panel').classList.contains('open'),width:row.getBoundingClientRect().width}})()`);
console.log('toolbar',JSON.stringify(toolbar));assert(toolbar.items.length===3&&toolbar.settings.includes('Settings')&&!toolbar.open,'toolbar layout not restored');assert(toolbar.items.every((v,i)=>i===0||v.x>=toolbar.items[i-1].right-1),'toolbar overlap');console.log('PASS Province toolbar Search / Species / Settings');
}
 const gosOpen="document.querySelector('.os-panel').classList.contains('open')";
 await sleep(900);assert(!await ev(gosOpen),label+' GOS species deep link opened panel');assert(await ev("osSelSpecies==='Thinhorn Mountain Sheep'"),'species not preserved');
 await ev("osToggleRegionSelection('6')");await sleep(900);assert(await ev(gosOpen),label+' GOS region failed to open');
 await ev("window.HSMapResearch.returnGOSProvince()");await sleep(900);assert(!await ev(gosOpen),label+' GOS province return failed');
 await ev("osSelectSpecies('Bighorn Mountain Sheep')");await sleep(900);assert(!await ev(gosOpen),label+' GOS species select failed');
 console.log('PASS '+label+' GOS deep link, region open, return and species select');
 await ev("osToggleRegionSelection('3')");await until("!!osMapInstance?.getLayer('os-wmu-fill')&&osActiveWMUs().has('3-17')");
 const featureState=await ev(`(()=>{const geo=osGetWMUGeoJSON();return ['3-17','3-31','3-32'].map(mu=>{const id=geo.features.findIndex(f=>osNormalizeWMU(f.properties.wmu_id||f.properties.WMUNIT_NUM)===mu);return {mu,id,state:osMapInstance.getFeatureState({source:'os-wmu-src',id})}})})()`);
 console.log(label,'paint state',JSON.stringify(featureState));
 assert(featureState?.every(f=>f.id>=0&&f.state.activeMatch===true),label+' matching map fill not applied');
 assert(await ev("!osMapInstance.getLayer('hs-gos-source-context')&&!document.querySelector('.pv-reference-unit')"),label+' old dashed treatment remains');
 // Find a visible point inside the actual rendered polygon, avoiding overlay controls.
 await ev("osSetPanelOpen(false,true)");
 await sleep(1200);
 async function clickUnit(mu){
  const expression=`(()=>{const m=osMapInstance,c=m.getCanvas(),r=c.getBoundingClientRect();for(let y=45;y<r.height-40;y+=7){for(let x=25;x<r.width-25;x+=7){const xx=x+r.left,yy=y+r.top;if(document.elementFromPoint(xx,yy)!==c)continue;const hits=m.queryRenderedFeatures([x,y],{layers:['os-wmu-fill']});if(hits.some(f=>osNormalizeWMU(f.properties.wmu_id||f.properties.WMUNIT_NUM||f.properties.MU)===${JSON.stringify(mu)}))return {x:xx,y:yy};}}return null})()`;
  let p;for(let i=0;i<35;i++){p=await ev(expression);if(p)break;await sleep(200)}
  assert(p,label+' no visible point for '+mu);
  console.log(label,'physical map click',mu,JSON.stringify(p));
  if(mobile){await c('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[p]});await c('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
  else {await c('Input.dispatchMouseEvent',{type:'mousePressed',x:p.x,y:p.y,button:'left',clickCount:1});await c('Input.dispatchMouseEvent',{type:'mouseReleased',x:p.x,y:p.y,button:'left',clickCount:1});}
  await until("osSelectedWMU==="+JSON.stringify(mu)+"&&document.querySelector('.os-panel').classList.contains('open')");
 }
 await clickUnit('3-17');
 await until("document.querySelector('#gosPrototype')?.textContent.includes('Zone C of 3-17')");
 assert(await ev("!!document.querySelector('#gosPrototype a[href*=gos_s_3-17c]')"),label+' 3-17 card missing');
 assert(await ev("!BC_OS_DATA_RAW.some(r=>r.species==='Bighorn Mountain Sheep'&&r.management_units.split(', ').includes('3-17'))"),'3-17 must not become a whole-unit legal season');
 await ev("window.HSMapResearch.returnGOSProvince()");await ev("osToggleRegionSelection('3')");await sleep(1300);await ev("osSetPanelOpen(false,true)");await sleep(500);
 await clickUnit('3-31');
 console.log('PASS '+label+' physical map click 3-17 and normal 3-31 with sidebar reopening');



}
console.log('runtime errors',JSON.stringify(errors.slice(0,10)));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
