'use strict';
// Refresh the local preview without dropping the production GOS toolbar bundle.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const path=require('node:path'),cp=require('node:child_process');
process.chdir(path.resolve(__dirname,'..'));
assert(fs.existsSync('site/index.html'),'Build the local site first');
// HS_GOS_PRODUCTION=1 (Netlify build, netlify.toml): add the BC restriction overlays to the built site and switch them on
// (window.HS_GOS_RESTRICTIONS_LIVE). The built files are kept as the build made them: only site/bc-gos-research.js gets the
// overlay URL. Local-only extras (synopsis check cards, tactile/motion trials, copy-state trial) are left out.
const PROD=process.env.HS_GOS_PRODUCTION==='1';
const modules=['bc-open-seasons.js','gos-premium-toolbar.js','gos-toolbar-row-final.js','map-ui-polish.js','gos-species-sync.js'];
assert(fs.readFileSync('netlify.toml','utf8').includes('cat '+modules.slice(1).join(' ')+' >> site/bc-open-seasons.js'),'Production bundle changed; update this refresh script');
// Local preview only: synopsis vs regulation warning cards (scripts/build-synopsis-check.py). Not in the production bundle.
const synopsisCheck=!PROD&&fs.existsSync('source-data/bc-harvest/synopsis-check-cards.json')?'\nwindow.HS_SYNOPSIS_CHECK='+fs.readFileSync('source-data/bc-harvest/synopsis-check-cards.json','utf8').trim()+';\n'+fs.readFileSync('gos-synopsis-check.js','utf8'):'';
// Alberta general seasons (local preview): data from scripts/build-ab-gos.py, module ab-open-seasons.js.
// Alberta general seasons: panel data and closed zones load only when that mode opens (keeps the BC bundle small).
const abAsset=(src,name)=>{
 if(!fs.existsSync(src))return '';
 const body=fs.readFileSync(src);
 const h=crypto.createHash('sha256').update(body).digest('hex').slice(0,12);
 fs.mkdirSync('site/ab-gos',{recursive:true});
 for(const f of fs.readdirSync('site/ab-gos'))if(new RegExp('^'+name+'\\.[0-9a-f]+\\.json$').test(f))fs.unlinkSync('site/ab-gos/'+f);
 fs.writeFileSync('site/ab-gos/'+name+'.'+h+'.json',body);return '/ab-gos/'+name+'.'+h+'.json';
};
const abPanelUrl=abAsset('source-data/alberta-harvest/ab-gos-panel.json','panel'),abClosuresUrl=abAsset('source-data/alberta-harvest/ab-closures.json','closures'),abRangeUrl=abAsset('source-data/alberta-harvest/ab-sheep-goat-range.json','range');
// Yukon general seasons (local preview): scripts/build-yt-gos.py -> source-data/yukon/, module yt-open-seasons.js. Loads only when Yukon opens.
const ytAsset=(src,name)=>{
 if(!fs.existsSync(src))return '';
 const body=fs.readFileSync(src);
 const h=crypto.createHash('sha256').update(body).digest('hex').slice(0,12);
 fs.mkdirSync('site/yt-gos',{recursive:true});
 for(const f of fs.readdirSync('site/yt-gos'))if(new RegExp('^'+name+'\\.[0-9a-f]+\\.json$').test(f))fs.unlinkSync('site/yt-gos/'+f);
 fs.writeFileSync('site/yt-gos/'+name+'.'+h+'.json',body);return '/yt-gos/'+name+'.'+h+'.json';
};
// Speed: the Alberta and Yukon panel modules are NOT bundled into BC's seasons file. Each is written to its own hashed file;
// BC's bundle keeps a tiny stand-in (same window.HSABGOS / HSYTGOS name, so the province switch still shows the button) that loads
// the real module on first use, and prefetches it once the page is idle so switching province stays quick.
const lazyModule=(src,dir,name,label)=>{
 const body=fs.readFileSync(src);
 const h=crypto.createHash('sha256').update(body).digest('hex').slice(0,12);
 fs.mkdirSync('site/'+dir,{recursive:true});
 for(const f of fs.readdirSync('site/'+dir))if(/^module\.[0-9a-f]+\.js$/.test(f))fs.unlinkSync('site/'+dir+'/'+f);
 fs.writeFileSync('site/'+dir+'/module.'+h+'.js',body);
 const url='/'+dir+'/module.'+h+'.js';
 return `
(function(){
 var url=${JSON.stringify(url)},p=null,want=false,stub;
 function load(){return p||(p=new Promise(function(res,rej){var s=document.createElement('script');s.src=url;s.async=true;s.onload=function(){window.${name}&&window.${name}!==stub?res(window.${name}):rej(Error('${label} seasons did not start'))};s.onerror=function(){p=null;rej(Error('${label} seasons could not load'))};document.head.appendChild(s)}))}
 function later(fn){return function(){var a=arguments;return load().then(function(m){return m[fn]&&m[fn].apply(m,a)})}}
 stub={stub:true,get data(){return null},state:{},isActive:function(){return false},
  setActive:function(on){want=!!on;if(!want)return;load().then(function(m){if(want)m.setActive(true)}).catch(function(e){console.warn(e)})},
  load:later('load'),select:later('select'),selectZone:later('selectZone'),openPanel:later('openPanel')};
 window.${name}=stub;
 function prefetch(){var l=document.createElement('link');l.rel='prefetch';l.as='script';l.href=url;document.head.appendChild(l)}
 if(document.readyState==='complete')setTimeout(prefetch,4000);else window.addEventListener('load',function(){setTimeout(prefetch,4000)},{once:true});
})();
`;
};
const ytPanelUrl=ytAsset('source-data/yukon/yt-gos-panel.json','panel'),ytGeoUrl=ytAsset('source-data/yukon/yt-subzones.json','subzones'),ytClosuresUrl=ytAsset('source-data/yukon/yt-closures.json','closures'),ytZonesUrl=ytAsset('source-data/yukon/yt-zones.json','zones'),ytHarvestUrl=ytAsset('source-data/yukon/yt-harvest.json','harvest');
const ytSpeciesIndexUrl=ytAsset('source-data/yukon/yt-species-index.json','species-index'),ytHerdsUrl=ytAsset('source-data/yukon/yt-caribou-herds.json','herds');
const ytCoverageUrl=fs.existsSync('source-data/yukon/yt-coverage.json')?ytAsset('source-data/yukon/yt-coverage.json','coverage'):'';
const ytSpeciesUrls={};for(const f of (fs.existsSync('source-data/yukon/yt-species')?fs.readdirSync('source-data/yukon/yt-species'):[]).filter(f=>/^[a-z]+\.json$/.test(f)).sort())ytSpeciesUrls[f.slice(0,-5)]=ytAsset('source-data/yukon/yt-species/'+f,'sp-'+f.slice(0,-5));
const ytGos=ytPanelUrl&&!fs.existsSync('site/yt-gos-loader.js')?'\nwindow.HS_YT_GOS_URL='+JSON.stringify(ytPanelUrl)+';\nwindow.HS_YT_GOS_GEO='+JSON.stringify(ytGeoUrl)+';\nwindow.HS_YT_GOS_CLOSURES='+JSON.stringify(ytClosuresUrl)+';\nwindow.HS_YT_GOS_ZONES='+JSON.stringify(ytZonesUrl)+';\nwindow.HS_YT_GOS_HARVEST='+JSON.stringify(ytHarvestUrl)+';\nwindow.HS_YT_GOS_SPECIES_INDEX='+JSON.stringify(ytSpeciesIndexUrl)+';\nwindow.HS_YT_GOS_HERDS='+JSON.stringify(ytHerdsUrl)+';\nwindow.HS_YT_GOS_SPECIES='+JSON.stringify(ytSpeciesUrls)+';\nwindow.HS_YT_GOS_COVERAGE='+JSON.stringify(ytCoverageUrl)+';\n'+lazyModule('yt-open-seasons.js','yt-gos','HSYTGOS','Yukon'):'';
const abGos=abPanelUrl&&!fs.existsSync('site/ab-gos-loader.js')?'\nwindow.HS_AB_GOS_URL='+JSON.stringify(abPanelUrl)+';\nwindow.HS_AB_GOS_CLOSURES='+JSON.stringify(abClosuresUrl)+';\nwindow.HS_AB_GOS_RANGE='+JSON.stringify(abRangeUrl)+';\n'+lazyModule('ab-open-seasons.js','ab-gos','HSABGOS','Alberta'):'';
const outputs={'bc-map-research.js':fs.readFileSync('bc-map-research.js','utf8'),'maps.js':fs.readFileSync('maps.js','utf8'),'bc-open-seasons.js':modules.map(f=>fs.readFileSync(f,'utf8')).join('\n')+synopsisCheck+abGos+ytGos,'imagery-lab.js':fs.readFileSync('imagery-lab.js','utf8'),'bc-gos-research.js':fs.readFileSync('bc-gos-research.js','utf8'),'bc-gos-research.css':fs.readFileSync('bc-gos-research.css','utf8')};
if(PROD){for(const k of Object.keys(outputs))delete outputs[k];outputs['bc-gos-research.js']=fs.readFileSync('site/bc-gos-research.js','utf8');}
const expansion=JSON.parse(fs.readFileSync('source-data/bc-harvest/gos-zone-pilot/expanded.json','utf8'));
const restrictionDir='source-data/bc-harvest/gos-zone-pilot/';
const coverage=JSON.parse(fs.readFileSync(restrictionDir+'restriction-coverage.json','utf8'));
const areas=JSON.parse(fs.readFileSync(restrictionDir+'restrictions-province.json','utf8')).features;
const routes=JSON.parse(fs.readFileSync(restrictionDir+'routes.json','utf8')).features;
// GEOS validates/partitions all preview pairs at build time; no fragile browser clipping.
// The Netlify build has no shapely: it uses render-areas.json, written by the last local refresh, if its inputs are unchanged.
{const P='source-data/bc-harvest/gos-zone-pilot/',cache=P+'render-areas.json';
 const key=crypto.createHash('sha256');for(const f of ['scripts/prepare-gos-render-areas.py',P+'zones.json',P+'expanded.json',P+'inventory.json',P+'restrictions.json','site/bc-wmu-geojson.js'])key.update(fs.readFileSync(f));
 const inputs=key.digest('hex');let areasOut=null;
 try{areasOut=JSON.parse(cp.execFileSync('python3',['scripts/prepare-gos-render-areas.py'],{encoding:'utf8',maxBuffer:32*1024*1024,stdio:['ignore','pipe',PROD?'ignore':'inherit']}));}
 catch(e){const c=fs.existsSync(cache)&&JSON.parse(fs.readFileSync(cache,'utf8'));assert(c&&c.inputs===inputs,'render-areas.json is missing or stale: run scripts/refresh-local-gos.cjs locally (needs shapely) and commit it');areasOut=c.areas;console.log('Render areas from render-areas.json (inputs unchanged)');}
 if(!PROD)fs.writeFileSync(cache,JSON.stringify({inputs,areas:areasOut}));
 expansion.renderAreas=areasOut;}
const sheep=JSON.parse(outputs['bc-gos-research.js'].split('const pilotGeo=')[1].split(';\n')[0]).features.find(f=>f.properties.wmu==='3-32'&&f.properties.closure);
assert.equal(sheep.properties.map,'Map C21');
areas.push({type:'Feature',geometry:expansion.renderAreas['3-32|Bighorn Mountain Sheep|closure'].area,properties:{...sheep.properties,id:'C21',synopsisId:'C21',category:'species',title:'Camelsfoot · Mountain sheep only',label:'Mountain sheep closure · estimated',dates:'Year-round',description:'Mountain sheep only. Approximate boundary from Map C21. Checkpoint discrepancy up to 1.25 km. Verify the written boundary before use.',source:sheep.properties.source+'#page=4',synopsis:sheep.properties.source+'#page=4',regulation:'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/190_84_04',reference:'Schedule 3, Part 2, section 2(4) · Map C21',lawKey:'cc2786f12433acad'}});
coverage.units['3-32'].areas++;coverage.areaFeatures++;
fs.writeFileSync(restrictionDir+'species-closures.json',JSON.stringify(areas.slice(-1)));
const parkAreas=JSON.parse(fs.readFileSync(restrictionDir+'national-context.json'));
for(const f of parkAreas){
 const u=f.properties.wmu;
 f.properties.synopsis=JSON.parse(fs.readFileSync(restrictionDir+'census.json')).rows.find(r=>r.group==='Regional PDFs'&&r.region===u[0]).url;
 areas.push(f);coverage.units[u].areas++;coverage.areaFeatures++;
}
// s.19 seasonal park hunting closures, official TANTALIS boundaries (scripts/build-park-closures.py).
const seasonalParks=fs.existsSync(restrictionDir+'park-closures.json')?JSON.parse(fs.readFileSync(restrictionDir+'park-closures.json','utf8')):[];
for(const f of seasonalParks){areas.push(f);coverage.units[f.properties.wmu].areas++;coverage.areaFeatures++;}
// Official georeferenced closed-area maps (scripts/extract-closed-area-geopdfs.py) and synopsis-map estimates
// (scripts/georeference-synopsis-maps.py). An official geoPDF supersedes an estimate of the same synopsis map.
const closedGeo=fs.existsSync(restrictionDir+'closed-area-geopdfs.json')?JSON.parse(fs.readFileSync(restrictionDir+'closed-area-geopdfs.json','utf8')):[];
const geoKeys=new Set(closedGeo.map(f=>f.properties.synopsisId).filter(Boolean));
const synEstimates=(fs.existsSync(restrictionDir+'synopsis-georef.json')?JSON.parse(fs.readFileSync(restrictionDir+'synopsis-georef.json','utf8')):[]).filter(f=>!geoKeys.has(f.properties.synopsisId));
const readLayer=n=>fs.existsSync(restrictionDir+n)?JSON.parse(fs.readFileSync(restrictionDir+n,'utf8')):[];
// Park weapon-discharge closures (B.C. Reg. 180/90 s.29) and Closed Areas Regulation (B.C. Reg. 76/84) sections rebuilt from official GIS.
const parkWeapon=readLayer('park-weapon-closures.json'),closedRebuilt=readLayer('closed-areas-rebuilt.json'),ospika=readLayer('ospika-goat-closure.json');
// Not drawn (user decision 2026-12-21): road and highway strips ("no hunting/shooting within 400 m of the highway/road").
// Only real closed zones are shown. Chehalis-Fleetwood (roads and streams) stays.
const roadStrip=f=>{const p=f.properties,t=p.title||'',l=p.label||'';return /within 400 m of highlighted roads?$|within 400 m of highlighted roads? \(shot only\)$/i.test(l)||(/^CAR /.test(p.id)&&/highway|forest service road/i.test(t))};
for(const f of [...closedGeo,...synEstimates,...parkWeapon,...closedRebuilt,...ospika].filter(f=>!roadStrip(f))){areas.push(f);coverage.units[f.properties.wmu].areas++;coverage.areaFeatures++;}
const byRestrictionUnit={};
for(const f of [...areas,...routes]) (byRestrictionUnit[f.properties.wmu]??=[]).push(f);
// Speed: GIS output carries float noise (56.433343169999986). 7 decimals is ~1 cm, far finer than any source.
const roundCoords=v=>typeof v==='number'?Math.round(v*1e7)/1e7:Array.isArray(v)?v.map(roundCoords):v;
const geoJSON=v=>JSON.stringify(v,(k,x)=>k==='coordinates'?roundCoords(x):x);
const restrictionOutput='site/gos-zone-pilot/restrictions-by-unit/';
fs.mkdirSync(restrictionOutput,{recursive:true});
expansion.restrictionIndex={};
for(const [u,counts] of Object.entries(coverage.units)){
 const features=byRestrictionUnit[u]||[];
 assert.equal(features.length,counts.areas+counts.routes,u);
 const issues=coverage.review.filter(r=>r.units.includes(u));
 for(const f of features){
  const p=f.properties;
  const matches=issues.filter(r=>r.kind===(p.category==='route'?'route':'area')&&String(r.id)===p.featureId?.split('.').at(-1));
  if(matches.length)p.reviewNote=[...new Set(matches.map(r=>r.reason))].join('; ');
 }
 let url=null;
 if(features.length){
  const data=geoJSON({type:'FeatureCollection',features});
  const name=u+'-'+crypto.createHash('sha256').update(data).digest('hex').slice(0,12)+'.json';
  fs.writeFileSync(restrictionOutput+name,data);
  url='/gos-zone-pilot/restrictions-by-unit/'+name;
 }
 expansion.restrictionIndex[u]={...counts,count:features.length,url};
}
// Drop per-unit files from earlier refreshes that the new index no longer references.
{const keep=new Set(Object.values(expansion.restrictionIndex).map(x=>x.url&&x.url.split('/').at(-1)).filter(Boolean));
 for(const n of fs.readdirSync(restrictionOutput))if(n.endsWith('.json')&&!keep.has(n))fs.unlinkSync(restrictionOutput+n);}
fs.writeFileSync('site/gos-zone-pilot/restriction-coverage.json',JSON.stringify(coverage));
console.log('Restriction inventory',Object.keys(expansion.restrictionIndex).length,'units',areas.length,'areas',routes.length,'routes');
// Index explicit unit citations only. Dates and incidental map numbers are not units.
const census=JSON.parse(fs.readFileSync('source-data/bc-harvest/gos-zone-pilot/census.json','utf8'));
// Read across columns where text extraction split the captions.
const recovered={D21:['Columbia Wetlands Wildlife Management Area','4-25'],E10:['Chilko-Newton Road · 400 m hunting restriction on the specified section','5-4, 5-5'],J22:['Crater Mountain · vehicle access reference','8-3']};
for(const r of census.rows.filter(r=>r.group==='Synopsis maps'&&recovered[r.key])){
 const [name,us]=recovered[r.key];
 r.detail='Map '+r.key+' '+name+' (MUs '+us+')';r.units=us;r.status='Screen';
}
for(const region of ['4','6','7B']){
 assert.equal(expansion.hashes['current-'+region+'.pdf'],census.sources[region],'Boundary source changed in '+region);
}
const byUnit={},pdfs={},maps={};
const validUnits=new Set(JSON.parse(fs.readFileSync('site/map-tiles/bc-success-boundaries.json','utf8')).bc.index.features.map(f=>f.properties.wmu_id));
for(const r of census.rows.filter(r=>r.group==='Regional PDFs'))pdfs[r.region]=r.url;
for(const r of census.rows.filter(r=>r.group==='Synopsis maps'&&r.status!=='Reference only')){
 const caption=r.detail.split(' · PDF pages')[0].split(/\s+Map\s+[A-J]\d/i)[0].replace(/[–‑−]/g,'-');
 const ids=new Set();
 for(const m of caption.matchAll(/\bM\.?\s*U\.?s?\s*([1-8]-\d{1,2}(?:(?:\s*,\s*(?:and\s+)?|\s+(?:and|to|through|&)\s+)[1-8]-\d{1,2})*)/gi)){
  for(const x of m[1].matchAll(/([1-8])-(\d{1,2})(?:\s+(?:to|through)\s+\1-(\d{1,2}))?/gi)){
   for(let n=+x[2];n<=+(x[3]||x[2]);n++){
    const id=x[1]+'-'+n;
    if(validUnits.has(id)&&r.region[0]===x[1])ids.add(id);
   }
  }
 }
 if(!ids.size)continue;
 maps[r.key]={title:caption.split(/\s*\(M\.?\s*U/i)[0].slice(0,110),url:r.url};
 for(const id of ids)(byUnit[id]??=[]).push(r.key);
}
expansion.index={byUnit,pdfs,maps,review:require('./unit-restriction-references.cjs')(census,coverage,byUnit,pdfs)};
expansion.index.written=require('./reconcile-area-rules.cjs')(census,expansion.index,coverage,byRestrictionUnit);
// Province-wide source ledger: per-WMU status counts for the inspector, full ledger served locally.
const ledgerPath=restrictionDir+'restriction-ledger.json';
if(fs.existsSync(ledgerPath)){
 const ledger=JSON.parse(fs.readFileSync(ledgerPath,'utf8'));
 assert.equal(Object.keys(ledger.units).length,225);
 expansion.index.ledger={url:'/gos-zone-pilot/restriction-ledger.json',units:ledger.units};
 fs.copyFileSync(ledgerPath,'site/gos-zone-pilot/restriction-ledger.json');
}
console.log('Local source index',Object.keys(maps).length,'maps',Object.keys(byUnit).length,'WMUs');
assert(outputs['bc-gos-research.js'].includes('const extraBoundaries=null;'));
// Speed: the overlay data goes to its own hashed JSON file, fetched after startup (see bc-gos-research.js), not inlined (~1.7 MB of JS).
{const body=geoJSON(expansion),h=crypto.createHash('sha256').update(body).digest('hex').slice(0,12);fs.mkdirSync('site/bc-gos-expansion',{recursive:true});
 for(const f of fs.readdirSync('site/bc-gos-expansion'))if(/^overlays\.[0-9a-f]+\.json$/.test(f))fs.unlinkSync('site/bc-gos-expansion/'+f);
 fs.writeFileSync('site/bc-gos-expansion/overlays.'+h+'.json',body);
 outputs['bc-gos-research.js']=outputs['bc-gos-research.js'].replace('const extraBoundaries=null;',()=>'const extraBoundaries=null;\nwindow.HS_GOS_EXPANSION_URL='+JSON.stringify('/bc-gos-expansion/overlays.'+h+'.json')+';'+(PROD?'\nwindow.HS_GOS_RESTRICTIONS_LIVE=true;':''));}
// Local motion trial: real copy lifecycle without modifying production sources.
const originalCopy="try{await navigator.clipboard.writeText(url);const status=button.parentElement.querySelector('[data-share-status]');if(status)status.textContent='Link copied.';}\n    catch(e){window.prompt('Copy research link:',url);}";
if(!PROD){assert(outputs['bc-map-research.js'].includes(originalCopy),'Copy handler changed');
outputs['bc-map-research.js']=outputs['bc-map-research.js'].replace(originalCopy,"root.hsLocalCopyState?.(button,'pending');\n    try{await navigator.clipboard.writeText(url);const status=button.parentElement?.querySelector('[data-share-status]');if(status)status.textContent='Link copied.';root.hsLocalCopyState?.(button,'success');}\n    catch(e){root.hsLocalCopyState?.(button,'idle');window.prompt('Copy research link:',url);}");}
let html=fs.readFileSync('site/index.html','utf8');
// HS_REFRESH_ONLY=bc-gos-research.js,bc-gos-research.css writes only those assets and leaves other sessions' files alone.
const only=process.env.HS_REFRESH_ONLY?new Set(process.env.HS_REFRESH_ONLY.split(',')):null;
const htmlBefore=html;
for(const [name,data] of Object.entries(outputs)){
 if(only&&!only.has(name))continue;
 const hash=crypto.createHash('sha256').update(data).digest('hex').slice(0,16);
 const pattern=new RegExp('('+name.replaceAll('.','\\.')+')(?:\\?[^"\\s<]*)?','g');
 assert(pattern.test(html),'Asset not referenced: '+name);
 html=html.replace(pattern,'$1?v='+hash);
 const tmp='site/'+name+'.tmp';fs.writeFileSync(tmp,data);
 if(name.endsWith('.js')){ // Check JavaScript before swapping in the new asset.
   const check='site/'+name+'.check.js';fs.writeFileSync(check,data);
   try{cp.execFileSync(process.execPath,['--check',check]);}finally{fs.unlinkSync(check);}
 }
 fs.renameSync(tmp,'site/'+name);
}
// Preserve the local tactile design trial during future preview refreshes.
for(const name of only||PROD?[]:['local-tactile.css','local-tactile.js','local-motion.css','local-motion.js']){
 if(!fs.existsSync(name))continue;
 const data=fs.readFileSync(name);
 const hash=crypto.createHash('sha256').update(data).digest('hex').slice(0,16);
 fs.writeFileSync('site/'+name,data);
 const pattern=new RegExp('/'+name.replaceAll('.','\\.')+'(?:\\?[^"\\s<]*)?','g');
 if(pattern.test(html))html=html.replace(pattern,'/'+name+'?v='+hash);
 else html=html.replace('</head>',(name.endsWith('.css')?'<link rel="stylesheet" href="/'+name+'?v='+hash+'">':'<script defer src="/'+name+'?v='+hash+'"></script>')+'\n</head>');
}
if(only){ // only the version query of the named assets may differ
 const strip=h=>h.replace(new RegExp('('+[...only].map(n=>n.replaceAll('.','\\.')).join('|')+')\\?v=[0-9a-f]{16}','g'),'$1');
 assert.equal(strip(html),strip(htmlBefore),'restricted refresh would change other parts of site/index.html');
 const now=fs.readFileSync('site/index.html','utf8');assert.equal(now,htmlBefore,'site/index.html changed during refresh');
}
if(html!==htmlBefore){fs.writeFileSync('site/index.html.tmp',html);fs.renameSync('site/index.html.tmp','site/index.html');}
if(!PROD){assert(outputs['bc-open-seasons.js'].includes('__HS_GOS_PREMIUM_TOOLBAR__'));
assert(outputs['bc-open-seasons.js'].includes('hsGosPrimaryRow'));}
// The production build patches site/maps.js for the startup splash (scripts/install-map-startup-splash.cjs); re-apply it after a refresh rewrites maps.js, or the splash never clears.
if(!PROD)cp.execFileSync('node',['scripts/install-map-startup-splash.cjs'],{stdio:'inherit'});
console.log('PASS complete GOS bundle, toolbar modules and refreshed asset versions');
