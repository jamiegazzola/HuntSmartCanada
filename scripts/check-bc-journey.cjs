const fs = require('node:fs');
const assert = require('node:assert/strict');
const {regionForMU} = require('../bc-map-research.js');
const rows = require('../draws.json');
const codes = new Set(), species = new Set(), regions = new Map();
for (const row of rows) {
  const code = String(row.Code ?? '').trim();
  assert(code && !codes.has(code), 'Missing or duplicate BC code '+code);
  codes.add(code);
  assert(row.Species?.trim(), 'Missing species '+code);
  species.add(row.Species);
  const key = regionForMU(row.MU);
  assert(key && Number(key[0])===Number(row.MU_General), 'Invalid region '+code);
  regions.set(key,(regions.get(key)||0)+1);
  for(const [field,max] of [['%',100],['fill_rate_3yr',1],['fill_rate_alltime',1]]) {
    const value = row[field];
    if(value!=null)assert(Number.isFinite(value)&&value>=0&&value<=max,code+' '+field);
  }
}
assert(regions.has('7A') && regions.has('7B'));
assert.equal(regionForMU('7-27'),'7A');
assert.equal(regionForMU('7-42*'),'7B');
if(process.argv.includes('--render')){
  const path='site/index.html';
  const html=fs.readFileSync(path,'utf8');
  assert(html.includes('__BC_COUNT__') && html.includes('__BC_SPECIES__'));
  fs.writeFileSync(path,html.replaceAll('__BC_COUNT__',codes.size.toLocaleString('en-CA')).replaceAll('__BC_SPECIES__',String(species.size)));
}
console.log('BC draws',codes.size,'species',species.size,Object.fromEntries(regions));
