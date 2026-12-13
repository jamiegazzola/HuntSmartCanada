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
const audit=require('../docs/bc-leh-boundary-audit.json');
const parts=Array.from({length:8},(_,i)=>require('../site/bc-leh-regions/region-'+(i+1)+'.json'));
const wmus=require('../site/map-tiles/bc-success-boundaries.json').bc.index.features;
const lookup=mu=>wmus.find(f=>research.cleanMU(f.properties.wmu_id)===research.cleanMU(mu));
const ids=(row,z=zones)=>Array.from(ctx._lehZoneIdsForDraw(z.zones,z.mu_index,row));
const features=rows=>Array.from(ctx._lehFeaturesForDraws(zones.zones,zones.mu_index,rows,lookup));
let verified=0,whole=0,multi=0;
const bySpecies={};
for(const row of data){
 const expected=audit.rows[row.Code];
 assert(expected,row.Code);
 assert.deepEqual([row.MU,row.Zone,row.Species],[expected.mu,expected.zone,expected.species]);
 const part=parts[Number(row.MU[0])-1];
 assert.deepEqual(ids(row).sort(),expected.ids.slice().sort(),row.Code);
 assert.deepEqual(ids(row,part).sort(),expected.ids.slice().sort(),row.Code+' regional asset');
 const f=features([row]);
 assert(f.length,row.Code+' no boundary');
 assert.equal(f.length,expected.ids.length||1);
 assert(f.every(x=>x.properties.huntCodes===row.Code&&x.geometry&&x.properties.mu===research.cleanMU(row.MU)));
 if(expected.ids.length){verified++;if(expected.ids.length>1)multi++;}
 else {whole++;assert.equal(f[0].properties.boundaryKind,'wmu-context');}
 bySpecies[row.Species]=(bySpecies[row.Species]||0)+1;
}
assert.deepEqual([verified,whole,multi],[1163,13,8]);
assert.deepEqual(ids(data.find(r=>r.Code==='2110')),['E_2-19A']);
const example=data.find(row=>row.Code==='4257');
assert.deepEqual(ids(example),['M_6-19A']);
assert.deepEqual(ids({...example,Zone:''}),[]);
assert.deepEqual(ids({...example,Code:'9999'}),[]);
assert.deepEqual(ids({...example,Species:'Caribou'}),[]);
const duplicate={'M_6-19A':zones.zones['M_6-19A'],'M_OTHER_A':zones.zones['M_6-19A']};
assert.deepEqual(ids(example,{zones:duplicate,mu_index:{'6-19':Object.keys(duplicate)}}),[]);
const scoped=(mu,sp)=>data.filter(r=>research.cleanMU(r.MU)===mu&&r.Species===sp);
for(const [mu,sp,expected] of [['3-17','Moose',1],['3-17','Mule Deer',1],['3-17','Bighorn Sheep',4],['6-25','Caribou',3],['2-19','Roosevelt Elk',1],['3-31','Bighorn Sheep',4],['6-19','Moose',1],['7-50','Caribou',1],['6-20','Caribou',1]]){
 const f=features(scoped(mu,sp));
 assert.equal(f.length,expected,mu+' '+sp);
 assert(f.every(x=>x.properties.mu===mu));
}
const moose317=features(scoped('3-17','Moose'))[0];
assert.equal(moose317.properties.huntCodes,'4023,4054');
assert.equal(moose317.properties.areaLabel,'Hunt Area 3-17');
assert.equal(features(scoped('3-17','Mule Deer'))[0].properties.huntCodes,'7009');
assert.equal(features(scoped('6-20','Caribou'))[0].properties.huntCodes,'1004,1005,1006,1007');
assert(!features(scoped('2-18','Roosevelt Elk')).some(f=>f.id==='E_2-19A'));
console.log('PASS province-wide hunt-code audit:',verified,'official polygon draws;',whole,'whole-WMU context draws;',multi,'multi-polygon draws;',JSON.stringify(bySpecies));
ctx._contextLEHFeatures=features([example]);
ctx._fullMapSelectLEHZoneFeature(ctx._contextLEHFeatures[0]);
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
