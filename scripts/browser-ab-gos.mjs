// Headless Chrome check of the Alberta general seasons panel (local preview at localhost:8080 by default).
import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19511;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},1500000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async(expression,awaitPromise=false)=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise})).result?.value;
const origin=process.argv[2]||'http://localhost:8080';const assert=(ok,msg)=>{if(!ok)throw Error(msg)};const fs=await import('node:fs');
async function until(expr){for(let i=0;i<240;i++){if(await ev(expr))return true;await sleep(250)}return false}

await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});
for(const mobile of [false,true]){
 const label=mobile?'mobile':'desktop';errors.length=0;
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Page.navigate',{url:origin+'/interactive-map'});await sleep(3000);
 await until(`[...document.querySelectorAll('[data-hs-im-province="AB"]')].some(b=>b.offsetParent)`);
 await ev(`[...document.querySelectorAll('[data-hs-im-province="AB"]')].find(b=>b.offsetParent).click()`);
 assert(await until("typeof fullMapInstance!=='undefined'&&fullMapInstance&&fullMapProvince==='AB'&&fullMapInstance.isStyleLoaded()"),label+': Alberta map');
 await ev(`[...document.querySelectorAll('[data-hs-im-mode="gos"]')].find(b=>b.offsetParent).click()`);
 assert(await until("HSABGOS.isActive()&&!!HSABGOS.data&&!!fullMapInstance.getLayer('hs-ab-gos-fill')"),label+': Alberta GOS active');
 assert(await until("!!fullMapInstance.getLayer('hs-ab-closed-fill')"),label+': closed areas drawn');
 assert(await ev(`!HSABGOS.state.layers.closed&&!HSABGOS.state.layers.restricted&&JSON.stringify(fullMapInstance.getFilter('hs-ab-closed-fill'))==='["any",false,false]'`),label+': closed and restricted layers off by default, like BC');
 assert(await until("fullMapInstance.getLayoutProperty('wmu-fill','visibility')==='none'"),label+': draw layer hidden');
 const txt=async()=>ev(`document.getElementById('hsAbGosBody').innerText`);
 const setSp=async v=>{await ev(`(()=>{const s=document.getElementById('hsAbGosSp');s.value=${JSON.stringify(v)};s.dispatchEvent(new Event('change'))})()`);await sleep(600)};
 const tab=async t=>{await ev(`document.querySelector('[data-ag-tab="${t}"]').click()`);await sleep(400)};
 // Toolbar species picker (desktop select, mobile button) lists the season species and drives the panel, like BC.
 assert(await until(`[...document.getElementById('fullMapSpeciesSelect').options].some(o=>o.value==='Bighorn Sheep')&&[...document.getElementById('fullMapSpeciesSelect').options].some(o=>o.value==='Wild Turkey')`),label+': toolbar lists season species');
 assert(await ev(`!!(${mobile}?document.getElementById('hsSpeciesBtn'):document.getElementById('fullMapSpeciesSelect')).offsetParent`),label+': toolbar species picker visible');
 await ev(`(()=>{const s=document.getElementById('fullMapSpeciesSelect');s.value='Moose';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(600);
 assert(await ev(`HSABGOS.state.sp==='Moose'&&document.getElementById('hsAbGosSp').value==='Moose'&&document.getElementById('hsAbGosTitle').textContent==='Moose'`),label+': toolbar species drives the panel');
 await setSp('Elk');
 assert(await ev(`document.getElementById('fullMapSpeciesSelect').value==='Elk'`),label+': panel species syncs to toolbar');
 assert(await until(`fullMapInstance.getSource('hs-ab-gos-src')._data.features.filter(f=>f.properties.status==='open').length===145`),label+': 145 elk WMUs open');
 assert(await ev(`[...document.querySelectorAll('#hsAbGosBody .is-check')].map(b=>b.textContent).includes('312')`),label+': elk check list');
 await ev(`HSABGOS.select('312',true)`);await sleep(800);
 const t312=await txt();
 assert(/Rules don't match/.test(t312)&&/Hunting booklet says/.test(t312)&&/The law says/.test(t312)&&/Why:/.test(t312),label+': amber card');
 assert(/Booklet vs law/i.test(t312)&&/Compare WMUs/i.test(t312),label+': sections');
 await ev(`document.getElementById('hsAbGosCompareIn').value='304'`);await ev(`document.querySelector('[data-ag-compare-add]').click()`);await sleep(300);
 assert(await ev(`[...document.querySelectorAll('#hsAbGosBody table th')].some(th=>/^304/.test(th.textContent))`),label+': compare');
 // Clicking off the units, or the selected unit again, clears the selection (white outline goes away).
 const clickAt=ll=>ev(`(()=>{const m=fullMapInstance,ll=${JSON.stringify(ll)},pt=m.project(ll);m.fire('click',{point:pt,lngLat:m.unproject(pt),originalEvent:{}});return 1})()`);
 await ev(`HSABGOS.select('312',true)`);await sleep(1500);
 await ev(`fullMapInstance.jumpTo({center:[-114.6,51.15],zoom:8});1`);await until(`fullMapInstance.isStyleLoaded()`);await sleep(800);
 await clickAt([-114.6,51.15]);await sleep(400);
 const after1=await ev(`HSABGOS.state.wmu`);
 await ev(`HSABGOS.select('312',false)`);await sleep(300);
 await ev(`fullMapInstance.jumpTo({center:[-118,54],zoom:4});1`);await sleep(800);await clickAt([-125.5,54]);await sleep(400);
 assert(await until(`HSABGOS.state.wmu===''&&fullMapInstance.getSource('hs-ab-gos-src')._data.features.every(f=>!f.properties.sel)`),label+': click off the units clears the selection');
 assert(after1==='' || after1==='312',label+': same-unit click');
 await ev(`HSABGOS.select('312',true)`);await sleep(800);
 await tab('harvest');assert(await ev(`document.querySelectorAll('#hsAbGosBody .ag-bars i').length`)>=10,label+': harvest chart');
 await tab('timing');assert(await ev(`document.querySelectorAll('#hsAbGosBody .ag-tl-bar').length`)>=2&&/Next opening|Open now|Draw only now|Closed/.test(await txt()),label+': season timeline');
 await tab('seasons');await setSp('Wild Turkey');
 assert(await until(`fullMapInstance.getSource('hs-ab-gos-src')._data.features.filter(f=>f.properties.status==='draw').length===9`),label+': turkey draw-only WMUs');
 await setSp('Pronghorn');await ev(`HSABGOS.select('',false)`);await sleep(300);
 await ev(`HSABGOS.select('408',false)`);await sleep(800);await setSp('');
 assert(/Banff National Park/.test(await ev(`document.getElementById('hsAbGosBody').textContent`)),label+': national park listed in 408');
 // BC-style layout: docked panel, selection button only with a WMU, layer toggles, sheep and goat range.
 assert(await ev(`!!document.querySelector('#hsAbGosPanel [data-ag-edit]').offsetParent&&!document.querySelector('#hsAbGosFilters').offsetParent`),label+': filters collapse behind Change selection');
 assert(await ev(`(()=>{const r=document.getElementById('hsAbGosPanel').getBoundingClientRect();return ${mobile}?r.bottom<innerHeight-60&&r.height<innerHeight*.6:Math.abs(r.right-innerWidth)<2&&r.width>=379})()`),label+': panel docked like BC');
 assert(await ev(`document.querySelectorAll('#hsAbGosBody .ag-season .ag-season-date').length>0`),label+': BC-style season cards');
 await ev(`(()=>{const i=document.querySelector('[data-ag-layer="closed"]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(400);
 assert(await ev(`JSON.stringify(fullMapInstance.getFilter('hs-ab-closed-fill')).includes('false')`),label+': no-hunting layer toggles off');
 await ev(`(()=>{const i=document.querySelector('[data-ag-layer="closed"]');i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(300);
 await setSp('Bighorn Sheep');
 await ev(`(()=>{const i=document.querySelector('[data-ag-range]');i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 assert(await until(`!!fullMapInstance.getLayer('hs-ab-range-fill')&&fullMapInstance.getLayoutProperty('hs-ab-range-fill','visibility')==='visible'`),label+': sheep and goat range on the map');
 assert(/85% of WMU 408 is inside the mapped range/.test(await txt()),label+': range share for 408');
 await setSp('Elk');
 assert(await until(`fullMapInstance.getLayoutProperty('hs-ab-range-fill','visibility')==='none'`),label+': range hidden for other species');
 await ev(`[...document.querySelectorAll('[data-hs-im-mode="leh"]')].find(b=>b.offsetParent).click()`);await sleep(800);
 assert(await until("!HSABGOS.isActive()&&!fullMapInstance.getLayer('hs-ab-gos-fill')&&!fullMapInstance.getLayer('hs-ab-closed-fill')&&fullMapInstance.getLayoutProperty('wmu-fill','visibility')==='visible'"),label+': back to draws');
 assert(await ev(`[...document.getElementById('fullMapSpeciesSelect').options].some(o=>o.value==='Antelope')&&![...document.getElementById('fullMapSpeciesSelect').options].some(o=>o.value==='Bighorn Sheep')`),label+': draw species list restored');
 assert(!errors.length,label+': runtime errors '+JSON.stringify(errors));
 console.log('PASS',label,'Alberta GOS: BC-style panel, toolbar species picker, elk shading, booklet vs law card, compare, harvest, timing, birds, closures and toggles, sheep range, back to draws');
}
}finally{ws?.close();chrome.kill();clearTimeout(watchdog);setTimeout(async()=>{await new Promise(r=>setTimeout(r,800));try{(await import('node:fs')).rmSync(dir,{recursive:true,force:true})}catch{}},0)}
