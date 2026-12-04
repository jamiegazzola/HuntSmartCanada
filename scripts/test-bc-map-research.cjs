'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),zlib=require('node:zlib');
const research=require('../bc-map-research.js'),history=require('../public-harvest-history.js');
const data=require('../draws.json'),zones=require('../leh_zones.json');
assert.equal(data.length,1176);
assert.equal(data.filter(r=>!research.regionForMU(r.MU)).length,0);
assert.equal(research.cleanMU('5-04 *'),'5-4');
assert.equal(research.regionForMU('7-18'),'7A');
assert.equal(research.regionForMU('7-19'),'7B');
assert.equal(research.regionForMU('7-58'),'7B');
const groups=JSON.parse(zlib.gunzipSync(fs.readFileSync('source-data/bc-harvest/resident-wmu-1976-2024.json.gz'))).groups;
const moose=Object.fromEntries(Object.entries(groups).filter(([k])=>k.startsWith('MOOS|')).map(([k,v])=>[k.split('|')[1],v]));
const r=history.aggregateBCRegion(moose,'6',research.regionForMU);
assert.deepEqual(r.rows.at(-1),[2024,2220,640,15651]);
assert.equal(r.coverage.at(-1).harvestWMUs,25);
const partial=history.aggregateBCRegion({'601':[[2024,20,5,50]],'602':[[2024,null,7,null]],'603':[[2024,10,null,30]],'701':[[2024,999,999,999]]},'6',research.regionForMU);
assert.deepEqual(partial.rows,[[2024,30,12,80]]);
assert.deepEqual(partial.harvestPairs,[[2024,20,5,null]]);
assert.deepEqual(partial.effortPairs,[[2024,null,5,50]]);
assert.equal(history.annual(partial.rows,'BC',2,partial)[0][1],25);
assert.equal(history.annual(partial.rows,'BC',3,partial)[0][1],10);
const source=fs.readFileSync('maps.js','utf8');
const between=(a,b)=>source.slice(source.indexOf(a),source.indexOf(b,source.indexOf(a)+a.length));
let refresh=0;
const ctx=vm.createContext({DATA:data,window:{HSMapResearch:research},document:{getElementById:()=>null},fullMapProvince:'BC',fullMapResearchRegion:'6',fullMapResearchClass:'Bull',fullMapResearchSeason:'Sept 15-Sept 30',fullMapSelectedSpecies:'Moose',fullMapSelectedWMU:'',fullMapSelRegions:new Set(),_activeLEH:null,_setLEHFeatureState(){},_setLEHHoverFilter(){},_setLEHActiveFromFeature(){},_lehFormatZoneLabel:()=> 'Zone A',fullMapBuildSelectors(){},fullMapRefreshStyles(){},fullMapUpdateChips(){},fullMapShowResults(){refresh++}});
vm.runInContext(between('function bcNormalizeMU','function bcRenderMap')+between('function _fullMapNormSpecies','function _fullMapUnitMatchesSpecies')+between('function _lehZoneTypeForSpecies','function _titleCaseSpecies')+between('function _lehNormalizeSpecies','function _lehFindWMUFeature')+between('function _lehZoneIdsForMU','function _lehFormatZoneLabel')+between('function _lehZoneLetterFromId','// ── Find the best matching zone ID')+between('let _fullMapSelectedLEHZone','// ── LEH zone type colours'),ctx);
const exact=(row,z=zones)=>ctx._lehExactZoneIdForDraw(z.zones,z.mu_index,row);
const chehalis=data.find(row=>row.Code==='2110');
assert(chehalis&&chehalis.Species==='Roosevelt Elk'&&chehalis.MU==='2-19'&&chehalis.Zone==='A','Chehalis hunt identity changed; review official edition');
assert.equal(exact(chehalis),'E_2-19A');
assert.equal(zones.zones['E_2-19A'].hunt_area_id,'219A');
assert.equal(zones.zones['E_2-19A'].g.type,'Polygon');
assert.deepEqual([...zones.zones['E_2-19A'].mus].sort(),['2-18','2-19']);
const example=data.find(row=>row.Code==='4257');
assert.equal(exact(example),'M_6-19A','overlapping multi-WMU zone must not match');
assert.equal(exact(data.find(row=>row.Code==='4260')),null,'footnoted zone is not an exact boundary');
assert.equal(exact({...example,Zone:''}),null);
assert.equal(exact({...example,Zone:'A+'}),null);
assert.equal(exact({...example,MU:'6-19*'}),null);
assert.equal(exact(example,{zones:{'M_6-22A':zones.zones['M_6-22A']},mu_index:{'6-19':['M_6-22A']}}),null);
const duplicate={'M_6-19A':zones.zones['M_6-19A'],'M_OTHER_A':zones.zones['M_6-19A']};
assert.equal(exact(example,{zones:duplicate,mu_index:{'6-19':Object.keys(duplicate)}}),null,'ambiguous matches must not be guessed');
let verified=0, unresolved=0;
for(const row of data){
 const id=exact(row);
 if(id){verified++;assert.equal(research.cleanMU(zones.zones[id].mu),research.cleanMU(row.MU));assert.equal(zones.zones[id].hunt_area_id,history.bcArea(row.MU)+row.Zone.trim());assert.equal(ctx._lehNormalizeSpecies(zones.zones[id].zt),ctx._lehZoneTypeForSpecies(row.Species));}
 else unresolved++;
}
assert.equal(data.filter(row=>/^[1-8]-\d+$/.test(row.MU)&&/^[A-Z]$/.test(row.Zone||'')&&!exact(row)).length,0,'every plain lettered draw needs an official polygon');
const anomalous=history.aggregateBCRegion({'601':[[2024,20,5,50]],'602':[[2024,0,7,10]]},'6',research.regionForMU);
assert.deepEqual(anomalous.harvestPairs,[[2024,20,5,null]]);
assert.equal(history.metrics([[2023,0,7,10],[2024,20,5,50]],'BC')[2][1],25);
console.log('Exact geometry audit:',verified,'verified draw rows;',unresolved,'whole-unit/footnoted/missing rows without exact zone overlay');
const f=zones.zones['M_6-19A'];
assert(f,'6-19A geometry must exist');
ctx._fullMapSelectLEHZoneFeature({id:'M_6-19A',properties:{id:'M_6-19A',mu:f.mu,zt:f.zt,zoneLetter:'A',label:f.lb}});
assert.equal(ctx.fullMapSelectedWMU,'6-19');
assert.equal(refresh,1);
const matching=data.filter(row=>ctx._fullMapRowMatchesBC(row)&&ctx._fullMapDrawMatchesLEHZone(row));
assert.equal(matching.length,1);
assert.equal(matching[0].Code,'4257');
ctx._fullMapClearLEHZoneFilter(true);
assert.equal(refresh,2);
ctx._fullMapClearLEHZoneFilter(true);
assert.equal(refresh,2,'closing an empty selection must not reopen the drawer');
assert.equal(data.filter(row=>ctx._fullMapRowMatchesBC(row)&&ctx._fullMapDrawMatchesLEHZone(row)).length,2);
async function main(){
 const originalFetch=global.fetch;
 try{
  global.fetch=async()=>({ok:true,json:async()=>({schema:1,species:'MOOS',areas:moose})});
  const rows=await history.mapComparison('Moose',['6-20','6-99'],{'6-20':4});
  const expected=moose['620'].find(row=>row[0]===2024);
  assert.equal(rows[0].harvest,expected[2]);assert.equal(rows[0].odds,4);assert.equal(rows[1].harvest,null);assert.equal(rows[1].odds,null);
 }finally{global.fetch=originalFetch}
 const {default:handler}=await import('../netlify/functions/trophy-data.mjs');
 for(const [sp,area] of [['Bighorn Mountain Sheep','r4'],['Thinhorn Mountain Sheep','r6'],['Moose','r7A'],['Moose','r7B']]){
  const response=await handler(new Request('http://localhost/trophy',{method:'POST',body:JSON.stringify({province:'BC',species:research.trophySpecies(sp),wmu:area})}));
  assert.equal(response.status,200,sp+' '+area);
 }
 console.log('PASS: real regional records, missing values, exact LEH zone selection/clearing, ranking data and GOS trophy aliases/7A/7B');
}
main().catch(e=>{console.error(e);process.exitCode=1});
