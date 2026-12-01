const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const entries=JSON.parse(fs.readFileSync('ab_terrain.json','utf8'));
const raw=JSON.parse(fs.readFileSync('alberta_2024_huntcode_harvest_success_matched_only.json','utf8'));
const known=new Set(Object.keys(raw).map(k=>{const [species,draw,wmu]=k.split('||');return species+'||'+wmu}));
const provenance=JSON.parse(fs.readFileSync('ab_terrain_provenance.json','utf8'));
assert.equal(Object.keys(entries).length,known.size);
assert.equal(provenance.detailed.length,112);
assert.equal(provenance.regional.length,406);
assert.equal(new Set([...provenance.detailed,...provenance.regional]).size,known.size);
assert.equal(provenance.unmatched.length,0);
for(const k of known)assert(Object.hasOwn(entries,k),k);
for(const [key,value] of Object.entries(entries)){
 assert(known.has(key),key);
 const parts=value.split('|||');assert.equal(parts.length,2,key);
 assert(parts.every(p=>p.trim().length>80),key);
 assert(!/[<>]/.test(value),key);
}
assert(entries['Sheep||438'].includes('Cadomin'));
assert(entries['Elk||509'].includes('boreal'));
assert.notEqual(entries['Elk||438'],entries['Sheep||438']);
const source=fs.readFileSync('data.js','utf8');new vm.Script(source);
const get=source.slice(source.indexOf('function getABTerrain('),source.indexOf('async function startApp()'));
const lookup=new Function('AB_TERRAIN',get+';return getABTerrain;')(entries);
assert.equal(lookup('Sheep','438'),entries['Sheep||438']);
assert.equal(lookup('Sheep','000'),null);
assert(source.includes("const AB_TERRAIN_URL = './ab_terrain.json';"));
if(fs.existsSync('site/ab_terrain.json'))assert.deepEqual(JSON.parse(fs.readFileSync('site/ab_terrain.json','utf8')),entries);
console.log('PASS: '+Object.keys(entries).length+' terrain entries (detailed and regional), exact-key lookup and bundle parity');

async function testLoad(){
 let attempts=0;const env={fetch:async()=>{attempts++;return attempts===1?{ok:false,status:503}:{ok:true,json:async()=>entries}}};
 const loadStart=source.indexOf('async function loadABTerrain()');
 const loadEnd=source.indexOf('async function startApp()');
 const api=new Function('fetch','let AB_TERRAIN=null,AB_TERRAIN_LOADING=null;const AB_TERRAIN_URL="./ab_terrain.json";'+source.slice(loadStart,loadEnd)+';return {loadABTerrain,getABTerrain}')(env.fetch);
 await assert.rejects(api.loadABTerrain(),/503/);
 await Promise.all([api.loadABTerrain(),api.loadABTerrain()]);
 assert.equal(attempts,2);
 assert.equal(api.getABTerrain('Sheep','438'),entries['Sheep||438']);
 assert(source.includes('const descriptions = loadABTerrain().catch(() => null);'));
 const cards=fs.readFileSync('ab-cards.js','utf8');new vm.Script(cards);
 assert(cards.includes('loadABTerrain().then(()=>{if(description.isConnected)showTerrain()}'));
 console.log('PASS: terrain loader retries, deduplicates requests, AB entry and saved/detail hydration paths present');
}
testLoad().catch(e=>{console.error(e);process.exitCode=1});
