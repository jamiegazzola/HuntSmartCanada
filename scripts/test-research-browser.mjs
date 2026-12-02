import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { readFile, mkdir, writeFile } from 'node:fs/promises'
import { resolve, extname } from 'node:path'
import { execFileSync } from 'node:child_process'
import handler from '../netlify/functions/trophy-data.mjs'

const baseline='056a4dc20f1cfa75eccb7d03d4021c9e6fdfc057'
const candidate=process.env.GITHUB_SHA||execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim()
const out=resolve('research-qa')
await mkdir(out,{recursive:true})
const names=['trophy-data.js','trophy-data.css','public-harvest-history.js']
const original=Object.fromEntries(names.map(name=>[name,execFileSync('git',['show',baseline+':'+name])]))
const upgraded=Object.fromEntries(await Promise.all(names.map(async name=>[name,await readFile(name==='public-harvest-history.js'?name:'site/'+name)])))
const report=[],failures=[]
const check=(ok,msg)=>{if(!ok)failures.push(msg)}
const mime={'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.webp':'image/webp'}
let calls=0
const server=createServer(async(req,res)=>{
 try{
  const url=new URL(req.url,'http://localhost')
  if(url.pathname==='/.netlify/functions/trophy-data'){
   calls++;let body='';for await(const chunk of req)body+=chunk
   const response=await handler(new Request('http://localhost'+url.pathname,{method:'POST',headers:{'Content-Type':'application/json'},body}))
   res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());return
  }
  const match=url.pathname.match(/^\/(before|after)\/([^/]+)$/)
  if(match){
   const [,v,name]=match,assets=v==='before'?original:upgraded
   if(name==='index.html'){
    res.setHeader('Content-Type','text/html; charset=utf-8')
    res.end('<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/style.css"><link rel="stylesheet" href="/homepage-polish.css"><link rel="stylesheet" href="/'+v+'/trophy-data.css"><script defer src="/'+v+'/public-harvest-history.js"></script><script defer src="/'+v+'/trophy-data.js"></script><style>:root{--bg-primary:#111714;--bg-secondary:#1a211d;--text-primary:#e5eee5;--text-secondary:#aabcb0;--border:#33423b}body{margin:0;padding:16px;background:#101613;color:#e5eee5;font-family:DM Sans,Arial,sans-serif}main{max-width:760px;margin:0 auto}</style></head><body><main></main><script>window.addEventListener("DOMContentLoaded",()=>{document.querySelector("main").innerHTML=HSTrophyData.bcMarkup({Species:"Moose",MU:"6-23",Zone:"B"});})</script></body></html>');return
   }
   if(assets[name]){res.setHeader('Content-Type',mime[extname(name)]);res.end(assets[name]);return}
  }
  const path=resolve('site','.'+(url.pathname==='/'?'/index.html':url.pathname))
  if(!path.startsWith(resolve('site')+'/')){res.writeHead(403);res.end();return}
  const bytes=await readFile(path);res.setHeader('Content-Type',mime[extname(path)]||'application/octet-stream');res.end(bytes)
 }catch(error){res.writeHead(404);res.end('Unavailable')}
})
await new Promise(r=>server.listen(0,'127.0.0.1',r))
const origin='http://127.0.0.1:'+server.address().port
const browser=await chromium.launch({headless:true})
const p90=a=>Math.round([...a].sort((a,b)=>a-b)[Math.ceil(a.length*.9)-1]*10)/10
const frame=page=>page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
async function run(version,device){
 const mobile=device==='mobile',context=await browser.newContext({viewport:mobile?{width:390,height:844}:{width:1440,height:900},hasTouch:mobile,isMobile:mobile,serviceWorkers:'block',colorScheme:'dark'})
 const page=await context.newPage(),errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 const cdp=await context.newCDPSession(page);await cdp.send('Network.enable')
 if(mobile){
  await cdp.send('Emulation.setCPUThrottlingRate',{rate:4})
  await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:100,downloadThroughput:500000,uploadThroughput:150000})
 }
 await page.goto(origin+'/'+version+'/index.html',{waitUntil:'domcontentloaded'})
 await page.waitForSelector('.hs-trophy')
 const trophy=page.locator('details.hs-trophy[data-view=trophy]'),timing=page.locator('details.hs-trophy[data-view=timing]'),resident=page.locator('details.hs-resident-history')
 const requestCount=calls,start=performance.now()
 await trophy.locator(':scope > summary').click()
 await trophy.locator('.hs-research-big').first().waitFor()
 await frame(page)
 const cold=Math.round(performance.now()-start)
 assert.match(await trophy.locator('.hs-research-big').first().innerText(),/″/)
 await timing.locator(':scope > summary').click()
 await timing.locator('.hs-research-big').first().waitFor()
 const requests=calls-requestCount
 check(requests===1,version+' '+device+' shared requests '+requests)
 await timing.locator(':scope > summary').click()
 const measurements=await trophy.evaluate(async el=>{
  const frame=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))
  const warm=[],switches=[],percentiles=[],summary=el.querySelector('summary'),select=el.querySelector('select')
  for(let i=0;i<8;i++){
   summary.click();await frame()
   let start=performance.now();summary.click();await frame();warm.push(performance.now()-start)
   select.value=i%2?'tipSpreadIn':'ageYears';start=performance.now();select.dispatchEvent(new Event('change',{bubbles:true}));await frame();switches.push(performance.now()-start)
   const button=el.querySelector('.hs-research-segments button')
   if(button){start=performance.now();button.click();await frame();percentiles.push(performance.now()-start)}
  }
  select.value='tipSpreadIn';select.dispatchEvent(new Event('change',{bubbles:true}));await frame()
  return {warm,switches,percentiles}
 })
 await trophy.screenshot({path:out+'/'+version+'-'+device+'-trophy.png',animations:'disabled'})
 if(version==='after'){
  check(await trophy.locator('.hs-research-measurement svg.hs-research-chart').count()===0,'historical chart should be deferred')
  await trophy.getByText('Historical trends',{exact:true}).click()
  await trophy.locator('.hs-research-measurement svg.hs-research-chart').first().waitFor()
  check(await trophy.locator('.hs-research-measurement table').count()===0,'exact table should be deferred')
  await trophy.getByText('Exact values',{exact:true}).first().click()
  await trophy.locator('.hs-research-measurement table').first().waitFor()
 }
 await trophy.locator(':scope > summary').click()
 await resident.locator(':scope > summary').click()
 await resident.locator('.hs-research-tile').first().waitFor()
 await resident.screenshot({path:out+'/'+version+'-'+device+'-resident.png',animations:'disabled'})
 await resident.locator(':scope > summary').click()
 await timing.locator(':scope > summary').click()
 await timing.locator('.hs-research-big').first().waitFor()
 await timing.screenshot({path:out+'/'+version+'-'+device+'-timing.png',animations:'disabled'})
 const overflow=await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1)
 check(!overflow,version+' '+device+' horizontal overflow')
 check(!errors.length,version+' '+device+' page errors: '+errors.join('; '))
 const result={version,device,coldMs:cold,warmP90Ms:p90(measurements.warm),switchP90Ms:p90(measurements.switches),percentileP90Ms:measurements.percentiles.length?p90(measurements.percentiles):null,sharedRequests:requests,overflow}
 if(version==='after'){
  check(cold<=(mobile?3000:800),device+' cold threshold '+cold)
  check(result.warmP90Ms<=100,device+' warm threshold '+result.warmP90Ms)
  check(result.switchP90Ms<=100,device+' switch threshold '+result.switchP90Ms)
 }
 report.push(result);console.log('BENCHMARK',JSON.stringify(result));await context.close()
}
try{
 for(const device of ['desktop','mobile'])for(const version of ['before','after'])await run(version,device)
}finally{
 await writeFile(out+'/results.json',JSON.stringify({baseline,candidate,report,failures},null,2))
 await browser.close();await new Promise(r=>server.close(r))
}
assert.equal(failures.length,0,failures.join('\n'))
