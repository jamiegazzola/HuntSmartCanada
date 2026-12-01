const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const entries=JSON.parse(fs.readFileSync('ab_terrain.json','utf8'));
const raw=JSON.parse(fs.readFileSync('alberta_2024_huntcode_harvest_success_matched_only.json','utf8'));
const known=new Set(Object.keys(raw).map(k=>{const [species,draw,wmu]=k.split('||');return species+'||'+wmu}));
assert(Object.keys(entries).length>=112);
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
console.log('PASS: '+Object.keys(entries).length+' source-reviewed terrain entries, exact-key lookup and bundle parity');
