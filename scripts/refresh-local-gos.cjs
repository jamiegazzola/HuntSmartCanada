'use strict';
// Refresh the local preview without dropping the production GOS toolbar bundle.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const path=require('node:path'),cp=require('node:child_process');
process.chdir(path.resolve(__dirname,'..'));
assert(fs.existsSync('site/index.html'),'Build the local site first');
const modules=['bc-open-seasons.js','gos-premium-toolbar.js','gos-toolbar-row-final.js','map-ui-polish.js','gos-species-sync.js'];
assert(fs.readFileSync('netlify.toml','utf8').includes('cat '+modules.slice(1).join(' ')+' >> site/bc-open-seasons.js'),'Production bundle changed; update this refresh script');
const outputs={'bc-open-seasons.js':modules.map(f=>fs.readFileSync(f,'utf8')).join('\n'),'bc-gos-research.js':fs.readFileSync('bc-gos-research.js','utf8'),'bc-gos-research.css':fs.readFileSync('bc-gos-research.css','utf8')};
const expansion=JSON.parse(fs.readFileSync('source-data/bc-harvest/gos-zone-pilot/expanded.json','utf8'));
// Index explicit unit citations only. Dates and incidental map numbers are not units.
const census=JSON.parse(fs.readFileSync('source-data/bc-harvest/gos-zone-pilot/census.json','utf8'));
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
expansion.index={byUnit,pdfs,maps};
console.log('Local source index',Object.keys(maps).length,'maps',Object.keys(byUnit).length,'WMUs');
assert(outputs['bc-gos-research.js'].includes('const extraBoundaries=null;'));
outputs['bc-gos-research.js']=outputs['bc-gos-research.js'].replace('const extraBoundaries=null;',()=> 'const extraBoundaries='+JSON.stringify(expansion)+';');
let html=fs.readFileSync('site/index.html','utf8');
for(const [name,data] of Object.entries(outputs)){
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
fs.writeFileSync('site/index.html.tmp',html);fs.renameSync('site/index.html.tmp','site/index.html');
assert(outputs['bc-open-seasons.js'].includes('__HS_GOS_PREMIUM_TOOLBAR__'));
assert(outputs['bc-open-seasons.js'].includes('hsGosPrimaryRow'));
console.log('PASS complete GOS bundle, toolbar modules and refreshed asset versions');
