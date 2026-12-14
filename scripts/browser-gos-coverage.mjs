import {spawn} from 'node:child_process';
import {mkdtempSync} from 'node:fs';
const dir=mkdtempSync('/tmp/hs-live-vector-probe-'),port=19476;
const chrome=spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',['--headless','--use-angle=swiftshader','--enable-unsafe-swiftshader','--no-first-run','--no-default-browser-check','--remote-debugging-port='+port,'--user-data-dir='+dir,'about:blank'],{stdio:'ignore'});
const sleep=ms=>new Promise(r=>setTimeout(r,ms));let ws;const watchdog=setTimeout(()=>{chrome.kill();process.exit(2)},120000);
try{let tabs;for(let i=0;i<60;i++){try{tabs=await(await fetch('http://127.0.0.1:'+port+'/json/list',{signal:AbortSignal.timeout(1000)})).json();if(tabs.some(t=>t.type==='page'))break}catch{}await sleep(250)}
ws=new WebSocket(tabs.find(t=>t.type==='page').webSocketDebuggerUrl);await new Promise((r,j)=>{ws.onopen=r;ws.onerror=j});let n=0;const pending=new Map(),errors=[];ws.onmessage=e=>{const m=JSON.parse(e.data);if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);if(m.id&&pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id)}};
const c=(method,params={})=>new Promise((r,j)=>{const id=++n;const t=setTimeout(()=>{pending.delete(id);j(Error('CDP timeout '+method))},60000);pending.set(id,m=>{clearTimeout(t);m.error?j(Error(m.error.message)):r(m.result)});ws.send(JSON.stringify({id,method,params}))});
const ev=async expression=>(await c('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:false})).result?.value;
await c('Page.enable');await c('Runtime.enable');await c('Network.enable');await c('Network.setBlockedURLs',{urls:['*posthog*','*google-analytics.com*','*googletagmanager.com*']});
const assert=(await import('node:assert/strict')).default;
for(const width of [1280,390]){
 await c('Emulation.setDeviceMetricsOverride',{width,height:850,deviceScaleFactor:1,mobile:width<600});
 await c('Page.navigate',{url:'http://localhost:8080/gos-coverage/'});
 await sleep(500);
 for(let i=0;i<100&&!await ev("document.querySelector('article')!=null");i++)await sleep(200);
 assert.equal(await ev("document.querySelectorAll('article').length"),25);
 assert(await ev("document.documentElement.scrollWidth<=innerWidth"));
 assert.equal(await ev("Array.from(el('metrics').querySelectorAll('b'),n=>n.textContent).join(',')"),'339,11,23,538');
 assert(await ev("group.value==='Boundary work'&&el('sub').textContent.includes('328 review items')"));
 for(const [id,n] of [['H12',4],['H25',2]]){
  assert.equal(await ev(`rows.find(r=>r.group==='Boundary work'&&r.key==='${id}').detail.split('Preview IDs • ')[1].split(' · ')[0].split(', ').length`),n);
 }
 assert(await ev("el('metrics').children[3].click();group.value==='Protected lands'&&document.documentElement.scrollWidth<=innerWidth"));
 assert.equal(await ev("selectGroup('Schedule 9');el('next').click();document.querySelectorAll('article').length"),6);
 assert.equal(await ev("selectGroup('Season links');status.value='Review';render(0);document.querySelectorAll('article').length"),1);
 assert.equal(await ev("selectGroup('Synopsis maps');q.value='F29';render(0);document.querySelector('summary').innerText.includes('F29')"),true);
 assert(await ev("document.querySelector('summary').click();document.querySelector('details').open&&document.querySelector('article a').href.includes('skeena')"));
 assert(await ev("el('reset').click();selectGroup('WMU context');q.value='3-17';render(0);document.querySelectorAll('article').length>0&&document.documentElement.scrollWidth<=innerWidth"));
 console.log('PASS',width);
}
assert.deepEqual(errors,[]);
}finally{clearTimeout(watchdog);ws?.close();chrome.kill()}
