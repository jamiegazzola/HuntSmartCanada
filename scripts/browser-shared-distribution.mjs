import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19487;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},1500000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async expression=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:false})).result?.value;
const promise=async expression=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})).result?.value;
await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});

const origin=process.argv[2]||'http://localhost:8080';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function until(expr){for(let i=0;i<100;i++){if(await ev(expr))return;await sleep(250)}console.log(errors,await ev("[typeof fullMapSelectedWMU!=='undefined'?fullMapSelectedWMU:null,document.querySelector('#hsLehRestrictions')?.innerText,document.querySelector('#gosPrototype')?.innerText.slice(0,300)]"));throw Error('timeout '+expr)}





for(const mobile of [false,true]){
 await c('Emulation.setDeviceMetricsOverride',{width:mobile?390:1280,height:mobile?844:900,deviceScaleFactor:1,mobile});
 await c('Emulation.setTouchEmulationEnabled',{enabled:mobile});
 await c('Page.navigate',{url:origin+'/bc-gos/?regions=8&species=Mule%20Deer%20(Black-tailed)&wmu=8-3'});
 await until("HSMapResearch.cleanMU(osSelectedWMU)==='8-3'&&!!document.querySelector('#gosPrototype [data-distribution-toggle]')");
 await ev("document.querySelector('#gosPrototype [data-distribution-toggle]').click()");
 await until("osMapInstance.getSource('hs-selected-species-distribution')?._data.features.length>0");
 const full=await promise("(async()=>{const raw=await(await fetch('/species-map/data/historical-2005/mule_deer.geojson')).json(),f=osMapInstance.getSource('hs-selected-species-distribution')._data.features;return f.length===raw.features.length&&f.every((x,i)=>JSON.stringify(x.geometry)===JSON.stringify(raw.features[i].geometry));})()");
 assert(full,'mule deer source polygons must remain unclipped');
 assert(await ev("JSON.stringify(osMapInstance.getPaintProperty('hs-selected-species-distribution-fill','fill-color')).includes('#d73027')&&JSON.stringify(osMapInstance.getPaintProperty('os-wmu-fill','fill-opacity')).includes('0.1')&&JSON.stringify(osMapInstance.getPaintProperty('os-wmu-line','line-opacity')).includes('0.1')"),'palette/context');
 console.log('PASS',mobile?'mobile':'desktop','8-3 full source geometry, original colours, selected outline and 10% context');
 await ev("document.querySelector('#gosPrototype [data-distribution-toggle]').click()");
 await until("!osMapInstance.getSource('hs-selected-species-distribution')");
 await c('Page.navigate',{url:origin+'/bc-gos/?regions=3&species=Moose&wmu=3-30'});
 await until("osSelectedWMU==='3-30'&&!!document.querySelector('#gosPrototype [data-distribution-toggle]')");
 assert(await ev("!document.querySelector('#gosPrototype [data-distribution-toggle]').checked&&!osMapInstance.getSource('hs-selected-species-distribution')"),'distribution default off');
 await ev("document.querySelector('#gosPrototype [data-distribution-toggle]').click()");
 await until("osMapInstance.getSource('hs-selected-species-distribution')?._data.features.length>0&&osMapInstance.getSource('hs-selected-species-distribution')._data.features.every(f=>f.properties.distributionSpecies==='Moose')");
 assert(await promise("(async()=>{const raw=await(await fetch('/species-map/data/historical-2005/moose.geojson')).json(),f=osMapInstance.getSource('hs-selected-species-distribution')._data.features;return f.length===raw.features.length&&f.every((x,i)=>JSON.stringify(x.geometry)===JSON.stringify(raw.features[i].geometry));})()"),'moose geometry unclipped');
 assert(await ev("!!osMapInstance.getLayer('hs-selected-species-distribution-fill')&&document.querySelector('#gosPrototype [data-distribution-info]').innerText.includes('not current population density')"),'moose distribution');
 await ev("document.querySelector('#gosPrototype [data-restriction-group-toggle]').click()");
 await until("osMapInstance.getSource('hs-local-gos-restrictions')?._data.features.length===1");
 assert(await ev("osMapInstance.getSource('hs-selected-species-distribution')._data.features.length>0&&osMapInstance.getSource('hs-selected-species-distribution')._data.features.every(f=>f.properties.distributionSpecies==='Moose')"),'restriction interrupted distribution');
 await ev("(()=>{let e=document.querySelector('[data-pv-filter=species]');e.value='Bighorn Mountain Sheep';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
 await until("!!osMapInstance.getSource('hs-selected-species-distribution')&&osMapInstance.getSource('hs-selected-species-distribution')._data.features.every(f=>f.properties.distributionSpecies==='Bighorn sheep')&&osMapInstance.getSource('hs-selected-species-distribution')._data.features.length>0");
 assert(await ev("osMapInstance.getSource('hs-selected-species-distribution')._data.features.every(f=>f.properties.subspecies.toLowerCase().includes('bighorn'))"),'wrong sheep subspecies');
 await ev("document.querySelector('#gosPrototype [data-distribution-toggle]').click()");
 await until("!osMapInstance.getSource('hs-selected-species-distribution')");
 console.log('PASS',mobile?'mobile':'desktop','GOS distribution default off, moose→bighorn, restriction coexistence, toggle off');
 await c('Page.navigate',{url:origin+'/interactive-map/#bcleh?region=3&species=Mountain%20Goat&wmu=3-32'});
 await until("fullMapSelectedWMU==='3-32'&&!!document.querySelector('#hsLehDistribution [data-distribution-toggle]')&&!!fullMapInstance");
 assert(await ev("!document.querySelector('#hsLehDistribution [data-distribution-toggle]').checked"),'LEH default off');
 await ev("document.querySelector('#hsLehDistribution [data-distribution-toggle]').click()");
 await until("!!fullMapInstance.getSource('hs-selected-species-distribution')&&fullMapInstance.getSource('hs-selected-species-distribution')._data.features.every(f=>f.properties.distributionSpecies==='Mountain goat')");
 assert(await promise("(async()=>{const raw=await(await fetch('/species-map/data/historical-2005/mountain_goat.geojson')).json(),f=fullMapInstance.getSource('hs-selected-species-distribution')._data.features;return f.length===raw.features.length&&f.every((x,i)=>JSON.stringify(x.geometry)===JSON.stringify(raw.features[i].geometry));})()"),'LEH full mountain goat geometry');
 await ev("HSMapResearch.switchMode('gos')");
 await until("osSelectedWMU==='3-32'&&!!osMapInstance.getSource('hs-selected-species-distribution')&&osMapInstance.getSource('hs-selected-species-distribution')._data.features.every(f=>f.properties.distributionSpecies==='Mountain goat')");
 assert(await ev("document.querySelector('#gosPrototype [data-distribution-toggle]').checked"),'shared toggle state');
 await ev("document.querySelector('#gosPrototype [data-distribution-toggle]').click()");
 await until("!osMapInstance.getSource('hs-selected-species-distribution')");
 await ev("HSMapResearch.switchMode('leh')");
 await until("fullMapSelectedWMU==='3-32'&&!fullMapInstance.getSource('hs-selected-species-distribution')&&!document.querySelector('#hsLehDistribution [data-distribution-toggle]').checked");
 console.log('PASS',mobile?'mobile':'desktop','LEH/GOS shared distribution visibility');
}
console.log('Runtime errors',JSON.stringify(errors));if(errors.length)throw Error('Runtime errors');
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
