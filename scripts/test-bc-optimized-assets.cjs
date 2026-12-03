'use strict';
const fs=require('node:fs'), vm=require('node:vm'), assert=require('node:assert/strict');
const read=p=>JSON.parse(fs.readFileSync(p,'utf8'));
const original=read('leh_zones.json');
const parts=Array.from({length:8},(_,i)=>read('site/bc-leh-regions/region-'+(i+1)+'.json'));
const combined={zones:Object.assign({},...parts.map(x=>x.zones)),mu_index:Object.assign({},...parts.map(x=>x.mu_index))};
assert.deepEqual(combined,original);
const code=fs.readFileSync('maps.js','utf8');
const loader=code.slice(code.indexOf('let _lehZonesCache'),code.indexOf('function _lehNormalizeSpecies'));
async function run(){
 const requests=[];let fail=false;
 const ctx=vm.createContext({_lehCleanMU:x=>String(x).replace(/^(\d+)-0*(\d+)$/,'$1-$2'), fetch:async url=>{
  requests.push(url);
  const m=url.match(/region-(\d)/);
  if(m&&fail)throw Error('network failure');
  return {ok:true,json:async()=>m?parts[Number(m[1])-1]:original};
 }});
 vm.runInContext(loader,ctx);
 const a=await Promise.all([ctx._lehGetZones(['3-01']),ctx._lehGetZones(['3-02'])]);
 assert.equal(requests.length,1);
 assert.deepEqual(JSON.parse(JSON.stringify(a[0])),parts[2]);
 const both=await ctx._lehGetZones(['3-1','6-20']);
 assert.deepEqual(JSON.parse(JSON.stringify(both.mu_index['6-20'])),original.mu_index['6-20']);
 assert.equal(requests.length,2);
 fail=true;
 assert.deepEqual(JSON.parse(JSON.stringify(await ctx._lehGetZones(['8-1']))),original);
 assert.equal(requests.length,4);
 assert.deepEqual(JSON.parse(JSON.stringify(await ctx._lehGetZones(['1-1']))),original);
 assert.equal(requests.length,4);
 console.log('PASS: exact reconstruction, regional cache, multi-region selection and full fallback');
}
run().catch(e=>{console.error(e);process.exitCode=1});
