import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19492;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},1500000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async(expression,awaitPromise=false)=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise})).result?.value;
await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});

const origin=process.argv[2]||'http://localhost:8080';
const assert=(ok,msg)=>{if(!ok)throw Error(msg)};
async function until(expr){for(let i=0;i<100;i++){if(await ev(expr))return;await sleep(250)}console.log(errors,await ev("[typeof fullMapSelectedWMU!=='undefined'?fullMapSelectedWMU:null,document.querySelector('#hsLehRestrictions')?.innerText,document.querySelector('#gosPrototype')?.innerText.slice(0,300)]"));throw Error('timeout '+expr)}






// Expected card counts come from the served province inventory, not fixed numbers.
const coverage=JSON.parse((await import('node:fs')).readFileSync('site/gos-zone-pilot/restriction-coverage.json','utf8'));
const cards=u=>coverage.units[u].areas+coverage.units[u].routes;
await c('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false});
await c('Page.navigate',{url:origin+'/interactive-map/?restriction-ambiguity=1#bcleh?region=4&species=Elk&wmu=4-20'});
await until("fullMapSelectedWMU==='4-20'&&document.querySelectorAll('#hsLehRestrictions [data-restriction-card]').length==="+cards('4-20'));
const result=await ev("(()=>{const cards=[...document.querySelectorAll('#hsLehRestrictions [data-restriction-card]')].filter(e=>e.textContent.includes('Angus Access Trail'));return cards.length>0&&cards.every(e=>e.textContent.includes('no unique associated closure confirmed')&&e.querySelectorAll('[data-restriction-zoom]').length===1)})()");
assert(result,'ambiguous association displayed misleading closure');
await ev("fullMapSelectWMU('2-11',true)");
await until("fullMapSelectedWMU==='2-11'&&document.querySelectorAll('#hsLehRestrictions [data-restriction-card]').length==="+cards('2-11'));
assert(await ev("document.querySelector('#hsLehRestrictions [data-restriction-card=\"Route 196\"]').textContent.includes('Associated area: Phelix Creek')"),'unique link absent');
console.log('PASS ambiguous route warnings and unique Phelix closure association');
if(errors.length)throw Error(JSON.stringify(errors));
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
