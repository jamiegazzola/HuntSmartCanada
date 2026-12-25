// Headless Chrome check of the Saskatchewan seasons panel (local preview at localhost:8080 by default).
import {spawn} from 'node:child_process';
import {mkdtempSync,rmSync} from 'node:fs';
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
const P='#hsSkGosPanel';
const tab=async t=>{await ev(`document.querySelector('${P} [data-ag-tab="${t}"]').click()`);await sleep(400)};
const setSel=async(id,v)=>{await ev(`(()=>{const s=document.getElementById('${id}');s.value=${JSON.stringify(v)};s.dispatchEvent(new Event('change'))})()`);await sleep(500)};
const setSp=v=>setSel('hsSkGosSp',v),setWho=v=>setSel('hsSkGosWho',v);
const txt=async()=>ev(`document.getElementById('hsSkGosBody').innerText`);
const status=async u=>ev(`(fullMapInstance.getSource('hs-sk-gos-src')._data.features.find(f=>f.properties.wmu==='${u}')||{properties:{}}).properties.status`);
const statusIs=async(u,v)=>{for(let i=0;i<40;i++){if(await status(u)===v)return true;await sleep(250)}return false};
const clickAt=ll=>ev(`(()=>{const m=fullMapInstance,ll=new mapboxgl.LngLat(${ll[0]},${ll[1]});m.fire('click',{point:m.project(ll),lngLat:ll,originalEvent:{}});return 1})()`);
for(const mobile of [false,true]){
 const label=mobile?'mobile':'desktop';errors.length=0;
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Page.navigate',{url:origin+'/interactive-map'});await sleep(3000);
 assert(await until(`[...document.querySelectorAll('[data-hs-im-province="SK"]')].some(b=>b.offsetParent)`),label+': Sask button in the province switch');
 await ev(`[...document.querySelectorAll('[data-hs-im-province="SK"]')].find(b=>b.offsetParent).click()`);
 assert(await until("typeof fullMapInstance!=='undefined'&&fullMapInstance&&fullMapProvince==='SK'&&fullMapInstance.isStyleLoaded()"),label+': Saskatchewan map');
 assert(await until("HSSKGOS.isActive()&&!!HSSKGOS.data&&!!fullMapInstance.getLayer('hs-sk-gos-fill')&&fullMapInstance.getSource('hs-sk-gos-src')._data.features.length===84"),label+': 83 zones + Fort à la Corne drawn');
 assert(await until("!!fullMapInstance.getLayer('hs-sk-closed-fill')&&!!fullMapInstance.getLayer('hs-sk-park-open')"),label+': closed-area and open-park layers');
 assert(await ev(`(()=>{const f=fullMapInstance.getSource('hs-sk-closed-src')._data.features,k=x=>f.filter(y=>y.properties.kind===x);return k('road-corridor').length===32&&f.filter(y=>y.properties.open).length===18&&k('national-park').length>=2&&k('regional-park').length>=100&&f.every(y=>y.properties.source.startsWith('https://gis.saskatchewan.ca/arcgis/rest/services/'))})()`),label+': 32 road corridors, 18 open parks, national + regional parks, every area sourced to the provincial GIS');
 assert(await ev(`fullMapInstance.getLayoutProperty('hs-sk-closed-fill','visibility')!=='none'`),label+': game preserves shown by default');
 assert(await ev(`![...document.querySelectorAll('[data-hs-im-mode]')].some(b=>b.offsetParent)`),label+': no draw/GOS switch for Saskatchewan');
 assert(await until(`document.getElementById('fullMapLoading').hidden&&!document.documentElement.dataset.hsMapSplash`),label+': loading overlay and splash cleared');
 assert(await until(`[...document.getElementById('fullMapSpeciesSelect').options].some(o=>o.value==='Pronghorn')`),label+': toolbar lists Saskatchewan species');
 assert(/Big Game/.test(await txt())&&/Closed areas and parks on the map/.test(await txt())&&/Private land/.test(await ev(`document.getElementById('hsSkGosBody').textContent`)),label+': overview with species, preserves and land rules');
 // statuses straight from the 2026-27 guide tables (pp. 14-20)
 const want={Moose:[['70','open'],['30','draw'],['37','draw'],['FLC','draw'],['SWMZ','draw'],['3','none'],['7W','none']],
  Elk:[['48','open'],['57','open'],['1','draw'],['3','none'],['70','none']],Pronghorn:[['1','draw'],['70','none']],
  'White-tailed Deer':[['1','open'],['17','open'],['FLC','open'],['74','none']],'Black Bear':[['17','open'],['1','none']],Wolf:[['1','open'],['76','open']]};
 for(const [sp,list] of Object.entries(want)){await setSp(sp);for(const [u,s] of list)assert(await statusIs(u,s),label+`: ${sp} ${u} is ${s} (got ${await status(u)})`);}
 // hunter filter: a Canadian resident has only the draw for white-tailed deer in zone 1, and the guided (all hunters) moose season in 70
 await setWho('CA');await setSp('White-tailed Deer');
 assert(await statusIs('1','draw'),label+': Canadian resident WTD zone 1 is draw only (got '+await status('1')+')');
 assert(await statusIs('44','draw'),label+': Canadian resident WTD 44 is draw (list continues after a bracket)');
 await setSp('Moose');assert(await statusIs('70','open')&&await statusIs('30','none'),label+': Canadian resident moose: 70 guided open, 30 none');
 await setWho('');
 // zone selection by map click, Fort à la Corne wins over the zone around it
 for(const u of ['37','FLC']){
  await ev(`HSSKGOS.select('',false)`);
  const b=await ev(`JSON.stringify(HSSKGOS.data.bounds[${JSON.stringify(u)}])`);const bb=JSON.parse(b);
  await ev(`fullMapInstance.fitBounds([[${bb[0]},${bb[1]}],[${bb[2]},${bb[3]}]],{duration:0,padding:20});1`);await sleep(900);
  const lp=await ev(`JSON.stringify((()=>{const zs=${JSON.stringify(u)};const f=fullMapInstance.getSource('hs-sk-gos-label-src')._data.features.find(x=>x.properties.label===(zs==='FLC'?'Fort à la Corne':zs));return f&&f.geometry.coordinates})())`);
  await clickAt(JSON.parse(lp));await sleep(900);
  assert(await until(`HSSKGOS.state.wmu===${JSON.stringify(u)}`),label+`: click picks ${u} (got ${await ev('HSSKGOS.state.wmu')})`);
 }
 await setSp('Elk');await ev(`HSSKGOS.select('37',false)`);await sleep(600);
 const t37=await txt();
 assert(/Sep 15–30/.test(t37)&&/Dec 10–19/.test(t37)&&/Oct 1–Nov 30/.test(t37)&&/Dec 30–Jan 14/.test(t37)&&/Draw/.test(t37),label+': zone 37 elk draw seasons');
 assert(await ev(`document.getElementById('hsSkGosTitle').textContent==='WMZ 37'`),label+': zone title');
 assert(await ev(`[...document.querySelectorAll('#hsSkGosBody .ag-ref a')].every(a=>/publications\\.saskatchewan\\.ca.*#page=1[4-9]|#page=20/.test(a.href)||/gis\\.saskatchewan\\.ca|publications\\.saskatchewan\\.ca/.test(a.href))`),label+': every source link is official');
 await setSp('');await ev(`HSSKGOS.select('64',false)`);await sleep(700);
 assert(/Meeyomoot Lake Road Corridor Game Preserve/.test(await ev(`document.getElementById('hsSkGosBody').textContent`)),label+': game preserve listed in zone 64');
// Draws tab (2022-2026 official results): zone 37 elk, Super A pool, odds map colours, official links
 await setSp('Elk');await ev(`HSSKGOS.select('37',false)`);await sleep(400);
 await tab('draws');
 assert(await until(`!!HSSKGOS.draws&&document.querySelectorAll('#hsSkGosBody .ag-draw').length>=2`),label+': zone 37 elk draw hunts listed');
 await ev(`(()=>{const s=document.querySelector('#hsSkGosBody [data-ag-pool]');s.value='1';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(500);
 await ev(`document.querySelectorAll('#hsSkGosBody .ag-draw').forEach(d=>d.open=true)`);await sleep(200);
 const d37=await txt();
 assert(/Hunt 37\b/.test(d37)&&/Hunt 37A/.test(d37)&&/2026 · 175 licences · 2090 applied/.test(d37)&&/28% in Super A/.test(d37),label+': zone 37 elk 2026 draw numbers (175 licences, 2090 applied, 28% in Super A)');
 assert(/Hunter success 2025: 46%/.test(d37)&&await ev(`[...document.querySelectorAll('#hsSkGosBody .ag-draw .ag-ref a')].some(a=>/publications\\.saskatchewan\\.ca\\/api\\/v1\\/products\\/128485\\//.test(a.href))`),label+': zone 37 elk hunter success 46% (2025 Hunter Harvest Survey)');
 assert(await ev(`[...document.querySelectorAll('#hsSkGosBody .ag-draw .ag-ref a')].every(a=>/^https:\\/\\/www\\.saskatchewanhal\\.ca\\/cr\\/[^#]+\\.pdf#page=\\d/.test(a.href)||/^https:\\/\\/publications\\.saskatchewan\\.ca\\/api\\/v1\\/products\\/(128485|126864)\\//.test(a.href))`),label+': every draw card links an official results PDF page');
 assert(await until(`(()=>{const f=fullMapInstance.getSource('hs-sk-gos-src')._data.features;const g=u=>f.find(x=>x.properties.wmu===u)?.properties.odds;return g('37')>=.99&&g('3')===-1})()`),label+': odds map (37 has a sure antlerless hunt; 3 has no elk draw)');
 await setSp('Moose');await ev(`HSSKGOS.select('',false)`);await sleep(500);
 assert(/Moose hunts by 2026 odds in Super A/.test(await txt()),label+': moose hunts ranked by pool odds');
 await ev(`(()=>{const s=document.getElementById('hsSkGosWho');s.value='NR';s.dispatchEvent(new Event('change'))})()`);await sleep(400);
 assert(/Non-residents cannot enter/.test(await txt()),label+': non-resident draw note');
 await ev(`(()=>{const s=document.getElementById('hsSkGosWho');s.value='';s.dispatchEvent(new Event('change'))})()`);await sleep(300);
 await tab('seasons');
 await ev(`HSSKGOS.select('37',false)`);await sleep(700);
 const z37=await ev(`document.getElementById('hsSkGosBody').textContent`);
 assert(/Parks open for listed seasons \(1\)/.test(z37)&&/Duck Mountain Provincial Park/.test(z37),label+': Duck Mountain Provincial Park open for listed seasons in 37');
 await ev(`HSSKGOS.select('39',false)`);await sleep(700);
 assert(/Good Spirit Lake Provincial Park/.test(await ev(`document.getElementById('hsSkGosBody').textContent`))&&/Provincial parks · no hunting/.test(await ev(`document.getElementById('hsSkGosBody').textContent`)),label+': Good Spirit Lake Provincial Park closed in 39');
 await ev(`HSSKGOS.select('64',false)`);await sleep(700);
 assert(/Prince Albert National Park/.test(await ev(`document.getElementById('hsSkGosBody').textContent`)),label+': Prince Albert National Park closed in 64');
 await setSp('Moose');await ev(`HSSKGOS.select('70',false)`);await sleep(500);
 await tab('timing');
 assert(await until(`document.querySelectorAll('#hsSkGosBody .ag-tl-bar').length>=1`),label+': timing calendar');
 await tab('seasons');
 assert(await ev(`(()=>{const r=document.getElementById('hsSkGosPanel').getBoundingClientRect();return ${mobile}?r.bottom<innerHeight-60&&r.height<innerHeight*.6:Math.abs(r.right-innerWidth)<2&&r.width>=379})()`),label+': panel docked like BC');
 await ev(`(()=>{const i=document.querySelector('${P} [data-ag-layer="closed"]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(400);
 assert(await until(`fullMapInstance.getLayoutProperty('hs-sk-closed-fill','visibility')==='none'`),label+': game preserve layer toggles off');
 await ev(`[...document.querySelectorAll('[data-hs-im-province="BC"]')].find(b=>b.offsetParent).click()`);
 assert(await until("!HSSKGOS.isActive()&&document.getElementById('hsSkGosPanel').hidden&&fullMapProvince==='BC'"),label+': back to BC');
 assert(await until(`!document.getElementById('fullMapSpeciesSelect').dataset.skGos&&[...document.getElementById('fullMapSpeciesSelect').options].some(o=>o.value==='Roosevelt Elk')`),label+': toolbar species restored to the BC draw list');
 assert(!errors.length,label+': runtime errors '+JSON.stringify(errors));
 if(process.env.SHOT){const r=await c('Page.captureScreenshot',{format:'png'});fs.writeFileSync(process.env.SHOT+'-'+label+'.png',Buffer.from(r.data,'base64'));}
 console.log('PASS',label,'Saskatchewan: province button, 84 zone shapes, 32 road corridors + parks/refuges/preserves (18 open parks), moose/elk/pronghorn/deer/bear/wolf status, hunter filter, click incl. Fort à la Corne, zone 37 elk dates, official sources, draw odds by pool + odds map, timing, back to BC');
}
}finally{ws?.close();chrome.kill();await sleep(1000);rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:500});clearTimeout(watchdog);setTimeout(async()=>{await new Promise(r=>setTimeout(r,800));try{(await import('node:fs')).rmSync(dir,{recursive:true,force:true})}catch{}},0)}
