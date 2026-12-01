'use strict';
const fs=require('node:fs');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');
const source=fs.readFileSync('ab-cards.js','utf8');
const css=source.match(/const css=node\('style'\);css.textContent=`([\s\S]*?)`;/)?.[1];
assert(css&&css.includes('button:not(.mapboxgl-ctrl button)'));
assert(css.includes('aspect-ratio:1.62 / 1'));
assert(source.includes("className:'leh-card-tip'"));
assert(source.includes("'ab-context-line'"));
assert(source.includes("'line-color':'#9a5f08'"));
assert(source.includes('MANAGEMENT UNIT · CONTEXT ONLY'));
assert(source.includes("syncStyle('satellite')"));
const mapCSS=fs.readFileSync(process.argv[2]||'/tmp/ab-mapbox-gl.css','utf8');
const mobileCSS=fs.readFileSync('mobile-responsive-system.css','utf8');
const baseCSS=fs.readFileSync('style.css','utf8');
(async()=>{
 const browser=await chromium.launch({headless:true});
 try{
  for(const width of [390,1280]){
   const page=await browser.newPage({viewport:{width,height:800}});
   await page.setContent('<style>'+mapCSS+'\n'+baseCSS+'\n'+mobileCSS+'\n'+css+'</style><div id="drawDetailPage" class="card"><section class="hs-ab-research"><div class="hs-ab-map-frame"><div class="hs-ab-live mapboxgl-map"><div class="mapboxgl-ctrl-top-right"><div class="mapboxgl-ctrl mapboxgl-ctrl-group"><button class="mapboxgl-ctrl-zoom-in" aria-label="Zoom in"><span class="mapboxgl-ctrl-icon"></span></button><button class="mapboxgl-ctrl-zoom-out" aria-label="Zoom out"><span class="mapboxgl-ctrl-icon"></span></button><button class="mapboxgl-ctrl-compass" aria-label="Reset bearing"><span class="mapboxgl-ctrl-icon"></span></button></div></div><div class="mapboxgl-ctrl-bottom-right"><div class="mapboxgl-ctrl mapboxgl-ctrl-attrib mapboxgl-compact"><button class="mapboxgl-ctrl-attrib-button" aria-label="Attribution"></button></div></div></div></div><div class="hs-ab-map-tools"><button>Satellite</button></div></section></div>');
   const data=await page.evaluate(()=>{const group=document.querySelector('.mapboxgl-ctrl-group');const controls=[...group.querySelectorAll('button')].map(b=>{const s=getComputedStyle(b),r=b.getBoundingClientRect(),icon=getComputedStyle(b.firstElementChild);return {width:r.width,height:r.height,y:r.y,padding:s.padding,background:s.backgroundColor,icon:icon.backgroundImage,iconFilter:icon.filter}});return {group:getComputedStyle(group).backgroundColor,controls,toolbar:getComputedStyle(document.querySelector('.hs-ab-map-tools button')).minHeight,attrib:document.querySelector('.mapboxgl-ctrl-attrib-button').getBoundingClientRect().height}});
   assert.equal(data.group,'rgb(255, 255, 255)');
   for(const b of data.controls){assert.equal(b.width,width===390?44:36);assert.equal(b.height,b.width);assert.equal(b.padding,'0px');assert.notEqual(b.icon,'none');assert.equal(b.iconFilter,'none');}
   assert(data.controls[1].y>=data.controls[0].y+data.controls[0].height-1);
   assert.equal(data.toolbar,'44px');assert.equal(data.attrib,24);
   // Fullscreen is the same panel relocated under body; the scoped CSS must persist.
   await page.evaluate(()=>{const p=document.querySelector('.hs-ab-research');document.body.append(p);p.classList.add('hs-ab-map-full');});
   assert.equal(await page.locator('.mapboxgl-ctrl-zoom-in').evaluate(el=>el.getBoundingClientRect().height),width===390?44:36);
   console.log('PASS Alberta Mapbox control styling at '+width+'px, including fullscreen and attribution');
   await page.close();
  }
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
