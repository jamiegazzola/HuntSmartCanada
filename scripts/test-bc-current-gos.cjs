'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const d=require('../source-data/bc-harvest/gos-current-2026-2028.json');
const statutory=require('../source-data/bc-harvest/current-regulation-reference.json');
const source=fs.readFileSync('bc-open-seasons.js','utf8');
const raw=JSON.parse(source.match(/const BC_OS_DATA_RAW = (\[[\s\S]*?\]);/)[1]);
assert.deepEqual(raw,d.rows,'Runtime source must match pinned reviewed reference');
assert.equal(d.edition,'2026-2028');assert.equal(d.consolidation,statutory.consolidation);
assert.equal(raw.length,432);assert.equal(Object.keys(d.pdfs).length,9);
const region=require('../bc-map-research.js').regionForMU;
const lookup=new Map(statutory.rows.map(r=>[r.region+'|'+r.item,r]));
const seen=new Set();
for(const r of raw){
 assert.equal(r.source_edition,d.edition);
 assert.match(r.management_units,/^[1-8]-\d+(?:, [1-8]-\d+)*$/);
 assert(r.management_units.split(', ').every(mu=>region(mu)===r.source_region));
 assert(r.season_open&&r.season_text&&r.species&&r.class);
 assert(['General · verify restrictions','Verify method','Bow Only','Youth Only','Youth Bow Only','Youth/Senior Only','Shotgun Only'].includes(r.weapon_type));
 assert.match(r.notes,/verify all restrictions/i);
 assert.equal(r.source_synopsis,d.pdfs[r.source_region].url);
 const key=JSON.stringify([r.species,r.class,r.weapon_type,r.management_units,r.season_text]);assert(!seen.has(key));seen.add(key);
 if(r.source_item!=null)assert(lookup.has(r.region+'|'+r.source_item));else assert(Number.isInteger(r.source_page));
}
const find=(species,mu,cls)=>raw.filter(r=>r.species===species&&r.management_units.split(', ').includes(mu)&&(!cls||r.class===cls));
assert(find('Moose','7-41','Spike-fork Bulls').some(r=>r.season_text==='Aug 15 - Nov 5'));
assert(find('Elk','7-41','6 Point Bulls').some(r=>r.season_text==='Aug 15 - Oct 31'));
assert(find('Thinhorn Mountain Sheep','7-41','Full Curl Thinhorn Rams').length);
assert(!raw.some(r=>r.species==='Bison'),'Partial bison zones must not be promoted to full WMUs');
assert(!raw.some(r=>r.region===3&&r.source_item==='13'),'Partial 3-17 sheep zone must not be promoted to full WMU');
assert(!raw.some(r=>r.region===4&&['4.1','7.1'].includes(r.source_item)),'Cranbrook partial WMU zone must not be promoted');
assert(!raw.some(r=>r.region===2&&r.source_item==='6.1'),'2-11 partial zone must not be promoted');
assert(d.unmapped.some(r=>r.item==='13.1'&&r.region===7),'Unmapped bison law must remain in source appendix');
console.log('PASS current GOS source, all regions, class and exact full-unit constraints');

// Every excluded schedule/candidate must remain discoverable independently of whole-WMU data.
const refs=JSON.parse(source.match(/const HS_GOS_REFERENCE_ROWS = (\[[\s\S]*?\]);/)[1]);
assert.equal(refs.length,d.unmapped.length);
for(let i=0;i<refs.length;i++){
 const r=refs[i],u=d.unmapped[i],v=u.source;
 assert(r.species&&r.cls&&r.units.length&&r.season&&r.text&&r.kind);
 assert.equal(r.id,String(i+1));assert.equal(r.item,u.item??null);
 assert.equal(r.text,v.source_units||v.units);assert.equal(r.season,v.season||v.dates.join(' – '));
 assert(r.units.every(m=>region(m)&&String(region(m)).startsWith(String(u.region))));
}
const sheepRef=refs.find(r=>r.region==='3'&&r.item==='13');assert.deepEqual(sheepRef.units,['3-17']);assert.equal(sheepRef.species,'Bighorn Mountain Sheep');assert.equal(sheepRef.kind,'partial');assert(sheepRef.mapUrl.includes('gos_s_3-17c.pdf'));
assert.deepEqual(refs.find(r=>r.species==='Bison').units,['7-42','7-57','7-58']);
const browser=fs.readFileSync('bc-gos-research.js','utf8');
assert(browser.includes('...appendix.map(r=>r.species)'));assert(browser.includes('...referenceUnits(s)'));assert(!browser.includes('hs-gos-source-context'));assert(!browser.includes('pv-reference-unit'));assert(browser.includes('The WMU shading is not the legal hunt boundary'));assert(source.includes('window.HSGOSMatchingReferenceUnits?.(osSelectedRegionKeys())'));
const referenceStart=browser.indexOf('function referenceMonth'),referenceEnd=browser.indexOf('function exceptions');
const {referenceUnits,matchingReferences}=new Function('appendix','A','choices','osSelMethod','osSelMonth','osRowInMonth',browser.slice(referenceStart,referenceEnd)+';return {referenceUnits,matchingReferences}')(refs,{regionForMU:region},x=>[...new Set(x)],'', '',()=>true);
const state={sp:'Bighorn Mountain Sheep',regs:['3'],wmu:'',cls:'',opp:''};assert.deepEqual(referenceUnits(state),['3-17']);assert.equal(matchingReferences({...state,wmu:'3-17'}).length,1);assert.equal(matchingReferences({...state,wmu:'3-31'}).length,0);
assert.deepEqual(referenceUnits({...state,sp:'Bison',regs:[]}),['7-42','7-57','7-58']);
console.log('PASS all 32 omitted GOS records retained, partial 3-17 and Bison discovery, source provenance and normal WMU discovery without fabricated boundaries');
const vm=require('node:vm');
const a=source.indexOf('function osActiveRegions()',source.indexOf('function osSelectedRegionsRows'));
const b=source.indexOf('function osWMUsForRows',a);
const selected=['3'];const ctx=vm.createContext({BC_OS_DATA:raw.filter(r=>r.species==='Bighorn Mountain Sheep'),osRowPassesGlobalFilters:()=>true,osSelectedOpportunity:'',osParseMUs:v=>v.split(', '),osWMURegion:region,OS_REGION_LABELS:{'3':true,'4':true,'5':true,'7A':true,'7B':true},osHasSelectedRegions:()=>selected.length>0,osSelectedRegionsRows:()=>raw.filter(r=>r.species==='Bighorn Mountain Sheep'),osNormalizeWMU:x=>x,osSelectedRegionContainsWMU:x=>selected.includes(region(x)),osSelectedRegionKeys:()=>selected,window:{HSGOSMatchingReferenceUnits:regs=>referenceUnits({...state,regs})}});
vm.runInContext(source.slice(a,b),ctx);
assert.deepEqual([...ctx.osActiveWMUs()].sort(),['3-17','3-31','3-32']);
assert(ctx.osActiveRegions().has('3'));
console.log('PASS standard map matching includes 3-17 alongside 3-31 and 3-32 without changing legal rows');
