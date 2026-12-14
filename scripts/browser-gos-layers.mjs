import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19451;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},450000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},75000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async expression=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:false})).result?.value;
await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setCacheDisabled',{cacheDisabled:true});await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});

const origin=process.argv[2]||'http://localhost:8080';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function until(expr){for(let i=0;i<180;i++){if(await ev(expr))return;await sleep(250)}throw Error('timeout '+expr)}


await c('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
await c('Page.navigate',{url:origin+'/bc-gos/?regions=3&species=Bighorn+Mountain+Sheep&wmu=3-17'});
await until("!!document.querySelector('.pv-zone-card')&&!!osMapInstance?.getLayer('hs-local-gos-zone')");
await sleep(800);
const card=await ev("(()=>{let c=document.querySelector('.pv-zone-card');return {text:c.innerText,collapsed:!c.querySelector('details').open,noImage:!c.querySelector('img'),count:document.querySelectorAll('#gosPrototype .pv-season').length}})()");
console.log('card',JSON.stringify(card));assert(card.text.includes('Zone C')&&card.text.includes('Oct. 20')&&card.collapsed&&card.noImage&&card.count===1,'compact card failed');
await ev("document.querySelector('.pv-zone-source summary').click()");
assert(await ev("document.querySelector('.pv-zone-source').open&&document.querySelector('.pv-zone-source').innerText.includes('DRAFT')"),'source transparency missing');
await ev("document.querySelector('.pv-zone-source summary').click()");
const paint=await ev("(()=>{const m=osMapInstance;return {base:m.getPaintProperty('os-wmu-fill','fill-opacity'),color:m.getPaintProperty('os-wmu-fill','fill-color'),zone:m.getPaintProperty('hs-local-gos-zone','fill-color'),border:m.getPaintProperty('hs-local-gos-zone-line','line-color'),legend:document.querySelector('.os-map-legend').innerText,opacity:osOverlayVisibility}})()");
console.log('paint',JSON.stringify(paint));assert(paint.base[2]===.23*paint.opacity&&paint.color[2]==='#8cbd91'&&paint.zone==='#236641'&&paint.border==='#c9ae68'&&paint.legend.includes('WMU context (not open area)')&&paint.legend.includes('GOS area preview'),'two-layer paint incorrect');
const points=await ev(`(()=>{let m=osMapInstance,c=m.getCanvas(),r=c.getBoundingClientRect(),inside,outside;for(let y=60;y<r.height-40;y+=9){for(let x=35;x<r.width-35;x+=9){let px=x+r.left,py=y+r.top;if(document.elementFromPoint(px,py)!==c)continue;let z=m.queryRenderedFeatures([x,y],{layers:['hs-local-gos-zone']}).length;let w=m.queryRenderedFeatures([x,y],{layers:['os-wmu-fill']}).some(f=>f.properties.wmu_id==='3-17');if(z&&!inside)inside={x:px,y:py};if(w&&!z&&!outside)outside={x:px,y:py};if(inside&&outside)return {inside,outside}}}return {inside,outside}})()`);
console.log('points',JSON.stringify(points));assert(points.inside&&points.outside,'missing points');
await c('Input.dispatchMouseEvent',{type:'mouseMoved',...points.inside});
await until("document.querySelector('.os-hover-fixed-label')?.innerText.includes('Zone C — GOS zone')");
assert(await ev("osMapInstance.getPaintProperty('hs-local-gos-zone-line','line-color')==='#e1ca88'"),'hover gold not bright');
console.log('PASS actual hover inside',await ev("document.querySelector('.os-hover-fixed-label')?.innerText"));
await c('Input.dispatchMouseEvent',{type:'mouseMoved',...points.outside});
await until("document.querySelector('.os-hover-fixed-label')?.innerText.includes('WMU 3-17')");
assert(await ev("osMapInstance.getPaintProperty('hs-local-gos-zone-line','line-color')==='#c9ae68'"),'gold not restored');
console.log('PASS actual hover outside',await ev("document.querySelector('.os-hover-fixed-label')?.innerText"));
await ev("osOverlayVisibility=.5;osApplyOverlayOpacity(.5)");
await until("osMapInstance.getPaintProperty('hs-local-gos-zone','fill-opacity')===.275&&osMapInstance.getPaintProperty('os-wmu-fill','fill-opacity')[2]===.115");
await ev("osOverlayVisibility=0;osApplyOverlayOpacity(0)");
await until("osMapInstance.getPaintProperty('hs-local-gos-zone','fill-opacity')===0&&osMapInstance.getPaintProperty('hs-local-gos-zone-line','line-opacity')===0");
await ev("osOverlayVisibility=1;osApplyOverlayOpacity(1)");
await until("osMapInstance.getPaintProperty('hs-local-gos-zone','fill-opacity')===.55");
console.log('PASS overlay opacity controls both layers');
const mapReady="osMapInstance?.getLayer('hs-local-gos-zone')&&osMapInstance.queryRenderedFeatures({layers:['hs-local-gos-zone']}).length>0";
for(const style of ['satellite','streets']){
 await ev("window.__styleDone=false;osMapInstance.once('style.load',()=>window.__styleDone=true);gosSetTile('"+style+"')");
 await until("window.__styleDone&&"+mapReady);
 console.log('PASS style',style);
}
const zoom=await ev('osMapInstance.getZoom()');
await ev("void osMapInstance.zoomTo(osMapInstance.getZoom()+0.4,{duration:100})");
await until("osMapInstance.getZoom()>"+(zoom+.2));
const lng=await ev('osMapInstance.getCenter().lng');
await ev("void osMapInstance.panBy([35,12],{duration:100})");
await until("Math.abs(osMapInstance.getCenter().lng-("+lng+"))>.0001&&"+mapReady);
console.log('PASS zoom/pan');
await ev("document.querySelector('#navBC').click()");
await until("location.pathname.includes('bc-leh')");
await ev("document.querySelector('#navBCOS').click()");
await until("location.pathname.includes('bc-gos')&&!!osMapInstance?.getLayer('os-wmu-fill')");
console.log('PASS LEH and GOS navigation');

await ev("HSMapResearch.returnGOSProvince()");
await until("!osMapInstance.getSource('hs-local-gos-zone')?._data.features.length&&document.querySelector('.os-map-legend').innerText.includes('WMUs with matching GOS opportunities')");
console.log('PASS province resets legend and polygon');
console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
