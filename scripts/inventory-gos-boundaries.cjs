'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const dir='source-data/bc-harvest/gos-zone-pilot/';
const data=require('../source-data/bc-harvest/gos-current-2026-2028.json');
const refs=JSON.parse(fs.readFileSync('bc-open-seasons.js','utf8').match(/const HS_GOS_REFERENCE_ROWS = (.*);/)[1]);
const report=require('../'+dir+'registration.json');
const extra=require('../'+dir+'expanded.json');
const entries=[];
const geometry=[];
for(const [key,c] of Object.entries(report.cases))for(const {properties:p} of c.variants){
 const id=p.boundaryId||key+(p.referenceIds.includes('24')?'-outside':'');
 const units=({'deer-4-3':['4-3','4-4','4-5','4-20'],'bison-7-57':['7-57','7-58']})[key]||[p.wmu];
 geometry.push({id,units,species:p.species,refs:p.referenceIds,status:p.status,source:p.source,verified:false});
 if(p.closure)entries.push({kind:'exclusion',species:p.species,units,boundary:id,source:'Schedule 3 Part 2 s. 2(4)',scope:'Mountain sheep',status:p.status});
}
for(const r of data.rows){
 const units=r.management_units.split(/,\s*/);
 entries.push({kind:'schedule-units',region:r.source_region,item:r.source_item,species:r.species,cls:r.class,method:r.weapon_type,season:r.season_text,units,source:r.source_units,restrictions:r.notes});
}
for(const r of refs)for(const u of r.units){
 const matches=geometry.filter(g=>g.species===r.species&&g.units.includes(u)&&g.refs.includes(r.id));
 assert(matches.length<=1);
 const b=matches[0];
 entries.push({kind:r.kind,ref:r.id,units:[u],species:r.species,cls:r.cls,method:r.method,season:r.season,region:r.region,item:r.item,source:r.text,boundary:b?.id||null,status:b?.status||'review-required'});
}
for(const [id,f] of Object.entries(extra.features)){
 const matches=extra.links.filter(l=>l.key===id);
 geometry.push({id,units:[f.properties.wmu],species:'Elk',refs:matches.map(x=>x.ref),status:f.properties.status,source:f.properties.source,verified:false});
}
for(const e of entries.filter(e=>e.kind==='partial')){
 const unit=e.units[0];
 if(extra.whole[e.ref]?.includes(unit)){e.status='unit-context';continue}
 const binding=extra.links.find(l=>l.wmu===unit&&l.ref===e.ref&&l.species===e.species);
 if(!binding)continue;
 if(binding.key==='F2'){e.sourceMap=extra.goatSource;continue}
 const key=({cranbrook:'deer-4-3',F:'bison-7-57',peace:'elk-7-20'})[binding.key]||binding.key;
 const record=geometry.find(g=>g.id===key);
 assert(record&&record.units.includes(unit),key);
 e.boundary=key;e.status=record.status;
 if(!record.refs.includes(e.ref))record.refs.push(e.ref);
}
assert.equal(new Set(geometry.map(x=>x.id)).size,geometry.length);
const result={edition:data.edition,consolidation:data.consolidation,statute:data.statute,scope:'Schedule extract and app references only. Schedule units are context. Mixed clauses, closures, methods and footnotes require review before use.',geometry,entries,unresolved:data.unmapped};
fs.writeFileSync(dir+'inventory.json',JSON.stringify(result,null,2)+'\n');
console.log(entries.length,'entries,',geometry.length,'preview geometries,',entries.filter(e=>e.kind==='partial'&&e.status==='review-required').length,'unmatched partial reference/unit pairs,',data.unmapped.length,'source exceptions');
