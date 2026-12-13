'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),rank=require('../trophy-sort.js');
const index=JSON.parse(fs.readFileSync('site/trophy-rankings.json')),draws=JSON.parse(fs.readFileSync('draws.json'));
assert.equal(index.version,2);
assert.equal(rank.defaultMethod(index,'Bighorn Sheep','ageYears'),'mean');
assert.equal(rank.defaultMethod(index,'Moose','tipSpreadIn'),'mean');
assert.deepEqual(rank.choices(index,'Turkey'),[]);
assert.deepEqual(rank.choices(index,'Mule Deer'),[]);
const all=draws.filter(r=>r.Species==='Moose'),bull=all.find(r=>r.Code==='4279');
assert(bull);assert(rank.eligible(bull));
const m=rank.score(index,bull,'tipSpreadIn','p90');
assert(m&&m.n>=50&&m.p90>0);
assert(!rank.score(index,{...bull,Class:'Antlerless'},'tipSpreadIn','max'));
assert(!rank.score(index,{...bull,MU:'6-25, 6-26'},'tipSpreadIn','max'));
assert(!rank.score(index,{...bull,MU:'8-99'},'tipSpreadIn','max'));
assert.equal(rank.wmu({...bull,MU:'6-025'}),'6-25');assert.equal(rank.wmu({...bull,MU:'6-05'}),'6-5');
for(const [species,info] of Object.entries(index.species)){
 const rows=draws.filter(r=>r.Species===species);
 for(const [key,metric] of Object.entries(info.metrics)){
  for(const [method,label,min] of rank.METHODS){
   assert.equal(rank.counts(index,rows,key,method),metric.coverage[method],species+' '+key+' '+method);
   const sorted=rows.slice().sort((a,b)=>rank.compare(index,key,method,a,b));let previous=Infinity,unranked=false;
   for(const row of sorted){const x=rank.score(index,row,key,method);if(!x){unranked=true;continue}assert(!unranked);assert(x.n>=min);assert(x[method]<=previous);previous=x[method]}
  }
  for(const [w,m] of Object.entries(metric.units)){assert(/^\d-\d+$/.test(w));assert(m.n>=1&&m.first<=m.last);assert(m.p90===null||m.n>=50);assert(m.p75===null||m.n>=20);assert(Number.isFinite(m.mean));assert(m.mean<=m.max+1e-9);assert.deepEqual(Object.keys(m).sort(),['first','last','max','mean','n','p75','p90','years']);}
 }
}
console.log('PASS every BC species/metric/method, source scope, class exclusions, sample thresholds, null-last ordering and aggregate-only schema');
const tiny={species:{Moose:{metrics:{tipSpreadIn:{units:{'6-25':{n:1,mean:42,max:42,p90:null,p75:null}}}}}}};assert.equal(rank.score(tiny,bull,'tipSpreadIn','mean').mean,42);assert.equal(rank.score(tiny,bull,'tipSpreadIn','max').max,42);assert.equal(rank.score(tiny,bull,'tipSpreadIn','p90'),null);console.log('4279 male-only spread',m);
