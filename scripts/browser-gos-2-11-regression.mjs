import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19489;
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





const active='[data-pilot-ref][aria-pressed=true]';
const area="(osMapInstance.getSource('hs-local-gos-zone')?._data.features.length||0)";
const excluded="(osMapInstance.getSource('hs-local-gos-zone-excluded')?._data.features.length||0)";
const labels="(osMapInstance.getSource('hs-local-gos-zone-label-point')?._data.features.length||0)";
async function click(sel){
 let xy;
 for(let i=0;i<12;i++){
   await ev("document.querySelector("+JSON.stringify(sel)+")?.scrollIntoView({block:'center',behavior:'instant'})");
   await sleep(180);
   xy=await ev("(()=>{const e=document.querySelector("+JSON.stringify(sel)+");if(!e)return null;const r=e.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+Math.min(r.height/2,20);return document.elementFromPoint(x,y)?.closest("+JSON.stringify(sel)+")?{x,y}:null})()");
   if(xy)break;
 }
 assert(xy,'not visible '+sel);
 await c('Input.dispatchMouseEvent',{type:'mousePressed',...xy,button:'left',clickCount:1});
 await c('Input.dispatchMouseEvent',{type:'mouseReleased',...xy,button:'left',clickCount:1});
}
for(const mobile of [false,true]){
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Emulation.setTouchEmulationEnabled',{enabled:mobile});
 await c('Page.navigate',{url:origin+'/bc-gos/?regions=2&species=Mule%20Deer%20(Black-tailed)&wmu=2-11&test='+mobile});
 await until("osSelectedWMU==='2-11'&&!!document.querySelector('#gosPrototype [data-pilot-ref]')&&!!osMapInstance?.getLayer('os-wmu-fill')");
 await until("document.querySelectorAll('#gosPrototype [data-restriction-card]').length===11");
 assert(await ev("(()=>{const r=document.querySelector('#gosPrototype');const items=[r.querySelector('.hs-selected-distribution'),[...r.querySelectorAll('.pv-section-title')].find(e=>e.textContent.includes('date range')),[...r.querySelectorAll('.pv-section-title')].find(e=>e.textContent.includes('Additional seasons')),r.querySelector('[data-next=timing]'),r.querySelector('#hsGosRestrictions')];return items.every(Boolean)&&items.slice(1).every((e,i)=>Boolean(items[i].compareDocumentPosition(e)&Node.DOCUMENT_POSITION_FOLLOWING))})()"),'sidebar order');
 console.log('PASS',mobile?'mobile':'desktop','sidebar section ordering');
 const ref=await ev("document.querySelector('#gosPrototype [data-pilot-ref]').dataset.pilotRef"),sel='[data-pilot-ref="'+ref+'"]';
 await click(sel);await until(area+'===1&&'+excluded+'===1&&'+labels+'===2');
 assert(await ev("!!document.querySelector("+JSON.stringify(active)+")"),'selected state');
 await click(sel);await until(area+'===0&&'+excluded+'===0&&'+labels+'===0');
 assert(await ev("!document.querySelector("+JSON.stringify(active)+")"),'still selected');
 await click(sel);await until(area+'===1&&'+excluded+'===1');
 await click('summary[data-pilot-full^="reference:"]');await until(area+'===0&&'+excluded+'===0');
 assert(await ev("document.querySelector('summary[data-pilot-full^=\"reference:\"]').parentElement.open"),'other reference details not opened');
 await click(sel);await until(area+'===1&&'+excluded+'===1');
 await click('summary[data-pilot-full]:not([data-pilot-full^="reference:"])');await until(area+'===0&&'+excluded+'===0');
 await click('[data-restriction-category=corridor] [data-restriction-expand]');
 assert(await ev("document.querySelector('[data-restriction-card=\"Route 196\"]').textContent.includes('187 m')"),'route length absent');
 await click('[data-restriction-category=corridor] [data-restriction-group-toggle]');
 await until("osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.some(f=>f.properties.id==='Route 196')");
 await click('[data-restriction-card="Route 196"] details summary');
 await click('[data-restriction-card="Route 196"] [data-restriction-zoom^="2-11|MVP"]');
 console.log('after related click',await ev("JSON.stringify({count:document.querySelector('#gosPrototype [data-restriction-count]')?.textContent,ids:osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.map(f=>f.properties.id),target:document.querySelector('[data-restriction-card=\"Route 196\"] [data-restriction-zoom^=\"2-11|MVP\"]')?.dataset.restrictionZoom})"));
 await until("osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.some(f=>f.properties.title==='Phelix Creek'&&f.properties.category==='access')");
 assert(await ev("document.querySelectorAll('#gosPrototype [data-restriction-card]').length===11"),'missing polygon inventory');
 assert(await ev("osMapInstance.getSource('hs-local-gos-restrictions')._data.features.some(f=>f.properties.id==='Route 196'&&Math.abs(f.properties.lengthM-186.9)<0.2)"),'geometry length changed');
 await click('[data-restriction-reset]');
 await until("osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length===0");
 console.log('PASS',mobile?'mobile':'desktop','same-card deselect, other season, full-unit season, route length, associated area, reset');
}
console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
