'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const d=require('../source-data/bc-harvest/gos-current-2026-2028.json');
const statutory=require('../source-data/bc-harvest/current-regulation-reference.json');
const source=fs.readFileSync('bc-open-seasons.js','utf8');
const raw=JSON.parse(source.match(/const BC_OS_DATA_RAW = (\[[\s\S]*?\]);/)[1]);
assert.deepEqual(raw,d.rows,'Runtime source must match pinned reviewed reference');
assert.equal(d.edition,'2026-2028');assert.equal(d.consolidation,statutory.consolidation);
assert.equal(raw.length,475);assert.equal(Object.keys(d.pdfs).length,9);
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
assert(raw.some(r=>r.species==='Bison')&&raw.filter(r=>r.species==='Bison').every(r=>r.partial_area),'Partial bison zones must not be promoted to full WMUs');
assert.deepEqual(find('Bighorn Mountain Sheep','3-17','Mature Bighorn Rams').map(r=>[r.partial_area,r.season_text,r.source_item]),[[true,'Sept 10 - Oct 20','13']]);
assert(raw.filter(r=>r.region===4&&['4.1','7.1'].includes(r.source_item)).every(r=>r.partial_area),'Cranbrook partial WMU zone must not be promoted');
assert(raw.filter(r=>r.region===2&&r.source_item==='6.1').every(r=>r.partial_area&&r.weapon_type==='Youth/Senior Only'),'2-11 partial zone must not be promoted');
assert(d.unmapped.some(r=>r.item==='13.1'&&r.region===7),'Unmapped bison law must remain in source appendix');
for(const r of raw.filter(r=>r.partial_area)){assert.match(r.notes,/PARTIAL AREA ONLY/);assert.match(r.notes,/not the open zone/);}
assert.equal(find('Moose','3-17','Bulls').length,0);
assert(find('Moose','3-17','Spike-fork Bulls').some(r=>r.season_text==='Oct 15 - Nov 15'));
assert(find('Mule Deer (Black-tailed)','3-17','Bucks').some(r=>r.weapon_type==='Bow Only'&&r.season_text==='Sept 1 - Sept 9'));
assert(find('White-tailed Deer','3-17','Bucks').filter(r=>r.season_text==='Sept 1 - Sept 9').every(r=>['Bow Only','Youth Only'].includes(r.weapon_type)));
assert(find('Black Bear','3-17').some(r=>r.season_text==='Apr 1 - June 20'&&r.notes.includes('synopsis prints June 30')));
assert(find('Columbian Ground Squirrel','3-17').every(r=>r.notes.includes('Private land only')));
assert.equal(raw.filter(r=>r.management_units.split(', ').includes('3-17')).length,40);
const expectedPartial={'2|6.1':'2-11','3|13':'3-17','4|4.1':'4-3, 4-4, 4-5, 4-20','4|7.1':'4-3, 4-4, 4-5, 4-20','6|15':'6-20, 6-21, 6-22, 6-23, 6-24, 6-25, 6-26, 6-27, 6-28, 6-29','6|17':'6-9','7|12':'7-20','7|12.1':'7-20','7|13.1':'7-42, 7-57, 7-58','7|22':'7-42','7|23':'7-20, 7-21, 7-43, 7-46','7|24':'7-20, 7-43','7|25':'7-42','7|26':'7-42','7|27.11':'7-20, 7-43'};
for(const [key,units] of Object.entries(expectedPartial)){
 const actual=[...new Set(raw.filter(r=>r.partial_area&&r.region+'|'+r.source_item===key).flatMap(r=>r.management_units.split(', ')))].sort((a,b)=>Number(a.split('-')[1])-Number(b.split('-')[1])).join(', ');
 assert.equal(actual,units,key);
}
for(const mu of [...Array.from({length:15},(_,i)=>'8-'+(i+1)),...Array.from({length:6},(_,i)=>'8-'+(i+21))]){
 assert.deepEqual(find('Moose',mu).map(r=>r.class),['Spike-fork Bulls'],mu);
 assert.deepEqual(find('Elk',mu).map(r=>[r.weapon_type,r.season_text]),[['Bow Only','Sept 1 - Sept 9'],['General · verify restrictions','Sept 10 - Oct 20']],mu);
}
assert(find('Elk','7-50','3 Point Bulls').some(r=>r.weapon_type==='Bow Only'&&r.season_text==='Sept 10 - Oct 31'));
for(const r of raw.filter(r=>r.region===7&&['2.3','2.5','7','7.1','12.1'].includes(r.source_item)))assert(['Youth Only','Youth Bow Only'].includes(r.weapon_type),r.source_item);
for(let i=20;i<=29;i++)assert(find('Mountain Goat','6-'+i).some(r=>r.partial_area&&r.season_text==='Aug 1 - Oct 15'));
assert.equal(raw.filter(r=>r.partial_area&&r.species==='Black Bear'&&r.season_text==='Aug 1 - Aug 31').length,2);
assert(find('Moose','7-55').filter(r=>r.source_item==='20.1').every(r=>r.class==='Spike-fork / 3-brow / 10-point Bulls'));
const calendar=raw.filter(r=>r.season_start_date);
assert.equal(calendar.length,28);
assert(calendar.every(r=>r.season_end_date>=r.season_start_date&&r.notes.includes('Year-specific')));
assert.deepEqual(find('Ducks','1-1').filter(r=>r.season_start_date).map(r=>[r.season_start_date,r.season_end_date]),[['2026-10-10','2027-01-24'],['2027-10-09','2028-01-23']]);
assert.deepEqual(calendar.filter(r=>r.region===1&&r.source_item==='23').map(r=>[r.season_start_date,r.season_end_date]),[['2026-10-10','2026-11-22'],['2026-11-23','2026-12-18'],['2026-12-19','2027-01-10'],['2027-01-11','2027-01-24'],['2027-10-09','2027-11-21'],['2027-11-22','2027-12-17'],['2027-12-18','2028-01-09'],['2028-01-10','2028-01-23']]);
const reviewedYouth=new Set(['4|4','4|7','5|4.1','5|4.3','5|20.1','5|20.3','6|8.1','6|8.2','6|8.4','7|10']);
for(const r of raw.filter(r=>reviewedYouth.has(r.region+'|'+r.source_item)))assert(['Youth Only','Bow Only','Youth Bow Only'].includes(r.weapon_type),r.source_item);
for(const [region,item,name] of [[2,'20','Grouse: Sooty/Dusky (Blue), Ruffed & Spruce'],[6,'29','Grouse: Sooty/Dusky (Blue), Ruffed & Spruce'],[5,'20','Blue (Sooty & Dusky) Grouse'],[5,'20.1','Blue (Sooty & Dusky) Grouse']]){
 const rows=raw.filter(r=>r.region===region&&r.source_item===item);
 assert(rows.length&&rows.every(r=>r.species===name));
}
for(const [rg,item,mu] of [[3,'10','3-17'],[4,'7','4-23']]){
 const row=raw.find(r=>r.region===rg&&r.source_item===item);
 assert.equal(row.class,'Antlerless');assert.equal(row.weapon_type,'Youth Only');
 assert(find('White-tailed Deer',mu,'Bucks').some(r=>!r.weapon_type.includes('Youth')&&r.season_open==='Sept 10'));
}
const vm=require('node:vm');
const ctx=vm.createContext({});
vm.runInContext(source.slice(0,source.indexOf('function osRowAppliesToWMU'))+'\n globalThis.reviewedRows=BC_OS_DATA;',ctx);
assert.equal(ctx.reviewedRows.length,raw.length,'Reviewed rows must survive actual runtime sanitizer');
console.log('PASS current GOS source, all regions, class and exact full-unit constraints');
