// Headless Chrome check of the Yukon general seasons panel (local preview at localhost:8080 by default).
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
const tab=async t=>{await ev(`document.querySelector('#hsYtGosPanel [data-ag-tab="${t}"]').click()`);await sleep(400)};
const setSp=async v=>{await ev(`(()=>{const s=document.getElementById('hsYtGosSp');s.value=${JSON.stringify(v)};s.dispatchEvent(new Event('change'))})()`);await sleep(600)};
const txt=async()=>ev(`document.getElementById('hsYtGosBody').innerText`);
const statusIs=async(u,v)=>{for(let i=0;i<40;i++){if(await status(u)===v)return true;await sleep(250)}return false};
const status=async u=>ev(`(fullMapInstance.getSource('hs-yt-gos-src')._data.features.find(f=>f.properties.wmu==='${u}')||{properties:{}}).properties.status`);
for(const mobile of [false,true]){
 const label=mobile?'mobile':'desktop';errors.length=0;
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Page.navigate',{url:origin+'/interactive-map'});await sleep(3000);
 assert(await until(`[...document.querySelectorAll('[data-hs-im-province="YT"]')].some(b=>b.offsetParent)`),label+': Yukon button in the province switch');
 await ev(`[...document.querySelectorAll('[data-hs-im-province="YT"]')].find(b=>b.offsetParent).click()`);
 assert(await until("typeof fullMapInstance!=='undefined'&&fullMapInstance&&fullMapProvince==='YT'&&fullMapInstance.isStyleLoaded()"),label+': Yukon map');
 assert(await until("HSYTGOS.isActive()&&!!HSYTGOS.data&&!!fullMapInstance.getLayer('hs-yt-gos-fill')&&fullMapInstance.getSource('hs-yt-gos-src')._data.features.length===445"),label+': 445 subzones drawn');
 assert(await until("!!fullMapInstance.getLayer('hs-yt-closed-fill')"),label+': closed areas loaded');
 assert(await ev(`JSON.stringify(fullMapInstance.getFilter('hs-yt-closed-fill'))==='["any",false,false]'`),label+': closed layers off by default');
 assert(await ev(`![...document.querySelectorAll('[data-hs-im-mode]')].some(b=>b.offsetParent)`),label+': no draw/GOS switch for Yukon');
 assert(await ev(`document.getElementById('fullMapLoading').hidden`),label+': loading overlay cleared');
 assert(await until(`!document.documentElement.dataset.hsMapSplash`),label+': startup splash cleared');
 assert(await ev(`[...document.getElementById('fullMapSpeciesSelect').options].some(o=>o.value==='Thinhorn Sheep')`),label+': toolbar lists Yukon species');
 // Game Management Zones: 11 outlines + labels, zone colours with no species, click zoomed out picks a zone, then a subzone inside it
 assert(await until(`!!fullMapInstance.getLayer('hs-yt-zone-line')&&HSYTGOS.zones.features.length===11&&HSYTGOS.zones.labels.length===11`),label+': 11 zone outlines');
 assert(await ev(`fullMapInstance.getPaintProperty('hs-yt-zone-line','line-width')===2.2&&fullMapInstance.getLayoutProperty('hs-yt-zone-fill','visibility')!=='none'`),label+': zone lines and colours with no species');
 assert(await ev(`(()=>{const ids=fullMapInstance.getStyle().layers.map(l=>l.id),i=x=>ids.indexOf(x);return i('hs-yt-gos-fill')<i('hs-yt-zone-line')&&i('hs-yt-zone-line')<i('hs-yt-gos-sel')})()`),label+': zone lines above shading, below the selected outline');
 assert(await ev(`HSYTGOS.zones.labels.find(f=>f.properties.zone===6).properties.label==='Zone 6 · Closed'&&HSYTGOS.data.zones.find(z=>z.zone===6).name==='Kluane Game Sanctuary (closed)'`),label+': Zone 6 closed label');
 assert(await ev(`HSYTGOS.data.zones.reduce((n,z)=>n+z.units.length,0)===445&&HSYTGOS.data.zones.every(z=>Object.values(z.counts.Moose).reduce((a,b)=>a+b,0)===z.units.length)`),label+': zone counts cover all 445 subzones');
 assert(/Game Management Zones/.test(await txt())&&await ev(`document.querySelectorAll('#hsYtGosBody [data-ag-zone]').length===11`),label+': zone list in the panel');
 await ev(`fullMapInstance.jumpTo({center:[-135.5,64.2],zoom:4.6});1`);await sleep(600);
 const clickAt=ll=>ev(`(()=>{const m=fullMapInstance,ll=new mapboxgl.LngLat(${ll[0]},${ll[1]});m.fire('click',{point:m.project(ll),lngLat:ll,originalEvent:{}});return 1})()`);
 const z9=await ev(`JSON.stringify(HSYTGOS.data.zones.find(z=>z.zone===9).label)`);
 await clickAt(JSON.parse(z9));await sleep(1200);
 assert(await until(`HSYTGOS.state.zone==='9'&&HSYTGOS.state.wmu===''&&document.getElementById('hsYtGosTitle').textContent==='Zone 9'&&fullMapInstance.getZoom()>5`),label+': click zoomed out picks Zone 9 and zooms to it (zoom '+await ev('fullMapInstance.getZoom()')+')');
 assert(/Seasons in Zone 9/.test(await txt())&&await ev(`document.querySelectorAll('#hsYtGosBody .ag-units [data-ag-wmu]').length>=11`),label+': zone 9 summary and subzones');
 await ev(`fullMapInstance.jumpTo({center:fullMapInstance.getCenter(),zoom:Math.max(fullMapInstance.getZoom(),6.5)});1`);await sleep(600);
 await clickAt(JSON.parse(z9));await sleep(900);
 assert(await ev(`/^9-/.test(HSYTGOS.state.wmu)&&HSYTGOS.state.zone==='9'`),label+': click inside the zone picks a subzone ('+await ev('HSYTGOS.state.wmu')+')');
 assert(await ev(`document.querySelector('#hsYtGosPanel [data-ag-back]').textContent==='← Zone 9'`),label+': back goes to the zone');
 await ev(`document.querySelector('#hsYtGosPanel [data-ag-back]').click()`);await sleep(500);
 assert(await ev(`HSYTGOS.state.zone==='9'&&HSYTGOS.state.wmu===''`),label+': back to Zone 9');
 await setSp('Moose');
 assert(await until(`fullMapInstance.getLayoutProperty('hs-yt-zone-fill','visibility')==='none'&&fullMapInstance.getLayoutProperty('hs-yt-zone-line','visibility')!=='none'`),label+': species turns zone colours off, outlines stay');
 assert(await ev(`[...document.querySelectorAll('#hsYtGosBody .ag-units [data-ag-wmu]')].every(b=>/^9-/.test(b.dataset.agWmu))`),label+': species view limited to Zone 9');
 await ev(`HSYTGOS.selectZone('6',false)`);await setSp('');await sleep(400);
 assert(/Kluane Game Sanctuary: closed/.test(await txt()),label+': Zone 6 closed notice');
 await ev(`HSYTGOS.selectZone('',false)`);
 await setSp('Thinhorn Sheep');
 assert(await until(`fullMapInstance.getSource('hs-yt-gos-src')._data.features.some(f=>f.properties.status==='open')`),label+': sheep shading');
 assert(/By zone/.test(await txt()),label+': species by-zone table');
 for(const [u,s] of [['7-01','open'],['7-13','draw'],['6-01','none'],['5-50','draw'],['4-46','none'],['11-10','open']])assert(await statusIs(u,s),label+`: sheep ${u} is ${s} (got ${await status(u)})`);
 await setSp('Elk');
 for(const [u,s] of [['1-04','permit'],['5-47','draw'],['10-05','none']])assert(await statusIs(u,s),label+`: elk ${u} is ${s} (got ${await status(u)})`);
 await setSp('Caribou');await ev(`HSYTGOS.select('2-16',false)`);await sleep(700);
 const t216=await txt();
 assert(/Hart River/.test(t216)&&/Porcupine/.test(t216)&&/Nov 1–Jan 31/.test(t216),label+': 2-16 caribou herds and dates');
 assert(await ev(`(()=>{const r=document.getElementById('hsYtGosPanel').getBoundingClientRect();return ${mobile}?r.bottom<innerHeight-60&&r.height<innerHeight*.6:Math.abs(r.right-innerWidth)<2&&r.width>=379})()`),label+': panel docked like BC');
 assert(await ev(`document.getElementById('hsYtGosTitle').textContent==='GMS 2–16'`),label+': subzone title');
 await setSp('');await ev(`HSYTGOS.select('4-03',false)`);await sleep(700);
 assert(/Ddhaw Ghro/.test(await ev(`document.getElementById('hsYtGosBody').textContent`)),label+': Ddhaw Ghro closure in 4-03');
 await setSp('Moose');await ev(`HSYTGOS.select('4-45',false)`);await sleep(600);
 assert(/threshold/i.test(await txt()),label+': Faro threshold hunt note');
 // booklet vs law: 4-05 moose opens Sept 1 in the booklet, Aug 1 in Schedule B; sheep 5-17 is law-only -> shaded open with a warning
 await setSp('Moose');await ev(`HSYTGOS.select('4-05',false)`);await sleep(600);
 assert(await ev(`document.querySelectorAll('#hsYtGosBody .ag-chk').length===0&&/M\\.O\\. 2026\\/39/.test(document.getElementById('hsYtGosBody').textContent)&&/Closed early Sept 16, 2026/.test(document.getElementById('hsYtGosBody').textContent)`),label+': Mayo closure order M.O. 2026/39 on moose 4-05 (date card explained)');
 // law consolidated to O.I.C. 2023/41: 5-49 moose is PHA in both; the 2026 PHA hunt MO 312 shows permits and applications
 await ev(`HSYTGOS.select('5-49',false)`);await sleep(600);
 assert(await ev(`document.querySelectorAll('#hsYtGosBody .ag-chk').length===0`),label+': no law card for moose 5-49 (PHA in both)');
 const t549=await txt();
 assert(/MO 312/.test(t549)&&/375/.test(t549)&&/1 in 16/.test(t549)&&/by years applied/.test(t549),label+': PHA hunt MO 312 with 24 permits, 375 applications');
 await setSp('Caribou');await ev(`HSYTGOS.select('2-46',false)`);await sleep(600);
 assert(await ev(`document.querySelectorAll('#hsYtGosBody .ag-chk').length===1&&/Hart River|PHA/.test(document.querySelector('#hsYtGosBody .ag-chk').textContent)`),label+': Hart River caribou law card in 2-46');
 await setSp('Thinhorn Sheep');await ev(`HSYTGOS.selectZone('',false)`);await sleep(500);
 assert(/SH 102/.test(await txt())&&/PHA lottery hunts/.test(await txt()),label+': sheep PHA hunt table');
 await setSp('Thinhorn Sheep');
 assert(await statusIs('5-17','open'),label+': law-only sheep season in 5-17 shaded open');
 await ev(`HSYTGOS.selectZone('',false)`);await setSp('');
 assert(/Booklet vs law/.test(await txt())&&/O\.I\.C\. 2023\/41/.test(await txt())&&/M\.O\. 2025\/10/.test(await txt()),label+': booklet vs law summary');
 await setSp('Moose');await ev(`HSYTGOS.select('4-45',false)`);await sleep(600);
 await tab('timing');
 assert(await until(`document.querySelectorAll('#hsYtGosBody .ag-tl-bar').length>=1&&/Next opening|Open now|Closed|holders/.test(document.getElementById('hsYtGosBody').textContent)`),label+': timing calendar');
 // species distribution: Yukon Wildlife Key Areas for the picked species, season chips, subzone counts, caribou herd ranges
 await tab('seasons');await ev(`HSYTGOS.selectZone('',false)`);await setSp('Thinhorn Sheep');
 const tot=()=>ev(`document.querySelector('#hsYtGosBody .ag-dist-total')?.textContent||''`);
 const legendTxt=()=>ev(`document.getElementById('hsYtGosLegend').textContent`);
 assert(await until(`/1543 key areas · 1990–2024/.test(document.getElementById('hsYtGosBody').textContent)`),label+': sheep distribution card with record dates');
 await ev(`(()=>{const i=document.querySelector('#hsYtGosBody [data-ag-dist]');i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 // coverage grid (Model B) is the default view for sheep / moose / caribou: BC palette, counts from the precomputed grid
 assert(await until(`/^1,040 cells with mapped key areas · all seasons · Yukon/.test(document.querySelector('#hsYtGosBody .ag-dist-total')?.textContent||'')&&/60–100% of the cell mapped69/.test(document.querySelector('#hsYtGosBody .ag-dist-uses').textContent)&&/Under 25% of the cell mapped807/.test(document.querySelector('#hsYtGosBody .ag-dist-uses').textContent)`),label+': sheep coverage grid counted (1040 cells: 807 / 164 / 69)');
 assert(await until(`fullMapInstance.getLayoutProperty('hs-yt-cov-fill','visibility')==='visible'&&JSON.stringify(fullMapInstance.getPaintProperty('hs-yt-cov-fill','fill-color'))==='["step",["coalesce",["get","s0"],0],"#3f9646",25,"#f4d03f",60,"#d73027"]'&&/Under 25% mapped/.test(document.getElementById('hsYtGosLegend').textContent)&&/Blank: no mapped key area/.test(document.getElementById('hsYtGosLegend').textContent)&&/not animal numbers/.test(document.getElementById('hsYtGosBody').textContent)`),label+': coverage drawn in BC green/yellow/red, legend says mapped coverage');
 assert(await until(`JSON.stringify(fullMapInstance.getPaintProperty('hs-yt-gos-fill','fill-opacity'))==='0'`),label+': season shading suppressed under coverage');
 await ev(`document.querySelector('#hsYtGosBody [data-ag-dist-season="winter"]').click()`);
 assert(await until(`/^947 cells with mapped key areas · winter · Yukon/.test(document.querySelector('#hsYtGosBody .ag-dist-total')?.textContent||'')&&JSON.stringify(fullMapInstance.getFilter('hs-yt-cov-fill')).includes('"s1"')`),label+': coverage follows the season (winter 947 cells)');
 await ev(`HSYTGOS.select('5-45',false)`);
 assert(await until(`/^10 cells with mapped key areas · winter · GMS 5–45/.test(document.querySelector('#hsYtGosBody .ag-dist-total')?.textContent||'')&&JSON.stringify(fullMapInstance.getPaintProperty('hs-yt-cov-fill','fill-opacity')).includes('["in",",5-45,"')`),label+': coverage follows the selected GMS (10 cells, rest faded)');
 await ev(`HSYTGOS.selectZone('',false)`);await ev(`document.querySelector('#hsYtGosBody [data-ag-dist-season=""]').click()`);
 // key-area view: the original Government of Yukon polygons, coloured by use
 await ev(`document.querySelector('#hsYtGosBody [data-ag-dist-view="areas"]').click()`);
 assert(await until(`fullMapInstance.getLayoutProperty('hs-yt-cov-fill','visibility')==='none'`),label+': key-area view hides the grid');
 assert(await until(`/^1416 areas · all seasons · Yukon/.test(document.querySelector('#hsYtGosBody .ag-dist-total')?.textContent||'')&&/Lambing/.test(document.getElementById('hsYtGosLegend').textContent)`),label+': sheep key areas drawn, counted, legend');
 // distribution is the primary layer: season shading suppressed, season key hidden, card above the seasons
 assert(await until(`JSON.stringify(fullMapInstance.getPaintProperty('hs-yt-gos-fill','fill-opacity'))==='0'&&!/zone colour/.test(document.getElementById('hsYtGosLegend').textContent)`),label+': season shading suppressed under distribution');
 // mineral licks: hidden by default (map filter), own checkbox, warning note
 assert(await ev(`!/Mineral lick/.test(document.getElementById('hsYtGosLegend').textContent)&&!!document.querySelector('#hsYtGosBody [data-ag-licks]')&&!document.querySelector('#hsYtGosBody [data-ag-licks]').checked&&JSON.stringify(fullMapInstance.getFilter('hs-yt-species-fill')).includes('"lick"')`),label+': licks hidden by default');
 await ev(`(()=>{const i=document.querySelector('#hsYtGosBody [data-ag-licks]');i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 assert(await until(`/Mineral lick/.test(document.getElementById('hsYtGosLegend').textContent)&&/General area only, not the exact lick/.test(document.getElementById('hsYtGosBody').textContent)&&/^1543 areas/.test(document.querySelector('#hsYtGosBody .ag-dist-total').textContent)`),label+': licks on with note (1543 areas)');
 await ev(`(()=>{const i=document.querySelector('#hsYtGosBody [data-ag-licks]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(400);
 // regression: All -> Winter recounts the areas and the legend drops uses not in winter (was stuck at the all-season numbers)
 const srcBefore=await ev(`fullMapInstance.getSource('hs-yt-species-src')._data`);
 await ev(`document.querySelector('#hsYtGosBody [data-ag-dist-season="winter"]').click()`);
 assert(await until(`document.querySelector('#hsYtGosBody [data-ag-dist-season="winter"]').getAttribute('aria-pressed')==='true'&&/^967 areas · winter · Yukon/.test(document.querySelector('#hsYtGosBody .ag-dist-total').textContent)&&!/Lambing/.test(document.getElementById('hsYtGosLegend').textContent)`),label+': winter recounts (1416 -> 967) and legend drops lambing');
 assert(await until(`JSON.stringify(fullMapInstance.getFilter('hs-yt-species-fill')).includes('u_winter')`),label+': season is a map filter (no data reload)');
 await ev(`HSYTGOS.select('5-45',false)`);
 assert(await until(`/^22 areas · winter · GMS 5–45/.test(document.querySelector('#hsYtGosBody .ag-dist-total')?.textContent||'')&&/Winterrange20/.test(document.querySelector('#hsYtGosBody .ag-dist-uses').textContent.replace(/\\s/g,''))`),label+': winter key areas counted in 5-45');
 assert(await until(`JSON.stringify(fullMapInstance.getPaintProperty('hs-yt-species-fill','fill-opacity')).startsWith('["case",["in",",5-45,"')&&document.querySelector('#hsYtGosBody .ag-dist').compareDocumentPosition(document.querySelector('#hsYtGosBody .ag-section-title'))&Node.DOCUMENT_POSITION_FOLLOWING`),label+': selected GMS full, rest faded; card above seasons');
 await ev(`document.querySelector('#hsYtGosBody [data-ag-dist-season=""]').click()`);await sleep(300);
 await ev(`HSYTGOS.selectZone('',false)`);await setSp('Caribou');
 await ev(`document.querySelector('#hsYtGosBody [data-ag-dist-view="cov"]').click()`);
 assert(await until(`/^1,530 cells with mapped key areas · all seasons · Yukon/.test(document.querySelector('#hsYtGosBody .ag-dist-total')?.textContent||'')&&JSON.stringify(fullMapInstance.getPaintProperty('hs-yt-cov-fill','fill-color')).includes('"c0"')`),label+': caribou coverage (1530 cells) from the same loaded grid');
 await ev(`(()=>{const i=document.querySelector('#hsYtGosBody [data-ag-herds]');i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 assert(await until(`!!fullMapInstance.getLayer('hs-yt-herd-line')&&fullMapInstance.getLayoutProperty('hs-yt-herd-line','visibility')==='visible'&&/Herd range/.test(document.getElementById('hsYtGosLegend').textContent)`),label+': caribou herd ranges');
 await ev(`(()=>{const i=document.querySelector('#hsYtGosBody [data-ag-dist]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 assert(await until(`fullMapInstance.getLayoutProperty('hs-yt-herd-line','visibility')==='none'&&fullMapInstance.querySourceFeatures('hs-yt-species-src').length===0`),label+': distribution off clears the map');
 assert(await until(`JSON.stringify(fullMapInstance.getPaintProperty('hs-yt-gos-fill','fill-opacity'))!=='0'`),label+': season shading restored when distribution is off');
 await setSp('Elk');
 await ev(`(()=>{const i=document.querySelector('#hsYtGosBody [data-ag-dist]');i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 assert(await until(`/13 key areas · 2012/.test(document.getElementById('hsYtGosBody').textContent)&&!document.querySelector('#hsYtGosBody [data-ag-licks]')&&!document.querySelector('#hsYtGosBody [data-ag-dist-view]')&&fullMapInstance.getLayoutProperty('hs-yt-cov-fill','visibility')==='none'&&!/several hoofed/.test(document.getElementById('hsYtGosBody').textContent)`),label+': elk has no lick switch or shared-lick note');
 await ev(`(()=>{const i=document.querySelector('#hsYtGosBody [data-ag-dist]');i.checked=false;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(400);
 await setSp('Moose');await ev(`HSYTGOS.select('4-45',false)`);await sleep(600);
 // harvest tab: report maps read per subzone (moose 4-45 history; species ranking; road-covered and unmapped species notes)
 await tab('harvest');
 assert(await until(`!!document.querySelector('[data-ag-hv-period]')&&fullMapInstance.getSource('hs-yt-gos-src')._data.features.some(f=>f.properties.harvestClass>0)`),label+': harvest heatmap active');
 const hclass=u=>ev(`fullMapInstance.getSource('hs-yt-gos-src')._data.features.find(f=>f.properties.wmu==='${u}').properties.harvestClass`);
 assert(await hclass('4-45')>=1,label+': moose mapped harvest class');
 assert(await hclass('2-27')===-1,label+': unclear subzone distinct from zero');
 await ev(`(()=>{const e=document.querySelector('[data-ag-hv-period]');e.value='0';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);
 assert(await until(`document.querySelector('[data-ag-hv-period]').value==='0'&&document.querySelector('.ag-hv-legend').textContent.includes('1995–99')`),label+': period control and legend');
 await ev(`(()=>{const e=document.querySelector('[data-ag-hv-period]');e.value='6';e.dispatchEvent(new Event('change',{bubbles:true}))})()`);

 assert(await until(`/15 to 24 a year/.test(document.getElementById('hsYtGosBody').textContent)&&/10 to 15/.test(document.getElementById('hsYtGosBody').textContent)&&document.querySelectorAll('#hsYtGosBody .ag-hv-bars i').length===7`),label+': moose 4-45 harvest history');
 await ev(`HSYTGOS.select('2-27',false)`);await sleep(500);
 assert(/highway is drawn over/.test(await txt()),label+': road-covered subzone explained, not guessed');
 await ev(`HSYTGOS.selectZone('',false)`);await setSp('Caribou');await sleep(400);
 assert(/Northern Mountain caribou/.test(await txt())&&/Migratory caribou/.test(await txt())&&/Top 15 of/.test(await txt()),label+': caribou harvest ranking, both herd types');
 await setSp('Mountain Goat');assert(/Liard and Southern Lakes/.test(await txt()),label+': goat harvest note');
 await setSp('Moose');await ev(`HSYTGOS.select('4-45',false)`);await sleep(500);
 await tab('seasons');
 await ev(`(()=>{const i=document.querySelector('#hsYtGosPanel [data-ag-layer="closed"]');i.checked=true;i.dispatchEvent(new Event('change',{bubbles:true}))})()`);await sleep(400);
 assert(await until(`JSON.stringify(fullMapInstance.getFilter('hs-yt-closed-fill')).includes('No hunting')`),label+': no-hunting layer toggles on');
 // click off the subzones (far outside Yukon) clears the selection
 await ev(`fullMapInstance.jumpTo({center:[-170,40],zoom:4});1`);await sleep(500);
 await ev(`(()=>{const m=fullMapInstance,ll=m.unproject([20,300]);m.fire('click',{point:m.project(ll),lngLat:ll,originalEvent:{}});return 1})()`);await sleep(500);
 assert(await ev(`HSYTGOS.state.wmu===''&&HSYTGOS.state.zone===''`),label+': click off clears the selection');
 await ev(`[...document.querySelectorAll('[data-hs-im-province="BC"]')].find(b=>b.offsetParent).click()`);
 assert(await until("!HSYTGOS.isActive()&&document.getElementById('hsYtGosPanel').hidden&&fullMapProvince==='BC'"),label+': back to BC');
 assert(await until(`!document.getElementById('fullMapSpeciesSelect').dataset.ytGos&&[...document.getElementById('fullMapSpeciesSelect').options].some(o=>o.value==='Roosevelt Elk')`),label+': toolbar species restored to the BC draw list');
 assert(!errors.length,label+': runtime errors '+JSON.stringify(errors));
 console.log('PASS',label,'Yukon GOS: province button, 445 subzones, sheep/elk/caribou shading, herds, closures, threshold note, timing, harvest, species distribution, layers, click-off, back to BC');
}
}finally{ws?.close();chrome.kill();await sleep(1000);rmSync(dir,{recursive:true,force:true,maxRetries:3,retryDelay:500});clearTimeout(watchdog);setTimeout(async()=>{await new Promise(r=>setTimeout(r,800));try{(await import('node:fs')).rmSync(dir,{recursive:true,force:true})}catch{}},0)}
