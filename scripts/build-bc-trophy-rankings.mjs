/* Build an aggregate-only browser index from the existing checksum-pinned data payload. */
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {fileURLToPath} from 'node:url';
import {dirname,resolve} from 'node:path';
import compressed from '../netlify/generated/trophy-payload.mjs';
import {quantile} from '../netlify/lib/trophy-summary.mjs';
const require=createRequire(import.meta.url),rank=require('../trophy-sort.js');
const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const data=JSON.parse(gunzipSync(Buffer.from(compressed,'base64')));
const draws=JSON.parse(readFileSync(resolve(root,'draws.json'),'utf8'));
const result={version:2,source:'BC compulsory inspection aggregate index',sourceHash:createHash('sha256').update(compressed).digest('hex'),species:{}};
for(const [species,defs] of Object.entries(rank.SPECIES)){
 const hunts=draws.filter(r=>r.Species===species&&rank.eligible(r));
 const all=data.observations['BC|'+species+'|all|']||[];
 const metrics={};result.species[species]={metrics};
 for(const [key,label,unit] of defs){
  const provincial=all.filter(r=>r[2]==='male'&&Number.isFinite(r[5][key]));
  if(!provincial.length)continue;
  const years=provincial.map(r=>r[0]),start=years.reduce((a,b)=>Math.min(a,b),Infinity),end=years.reduce((a,b)=>Math.max(a,b),-Infinity);
  const units={};
  for(const w of new Set(hunts.map(rank.wmu))){
   const rows=(data.observations['BC|'+species+'|'+w+'|']||[]).filter(r=>r[2]==='male'&&Number.isFinite(r[5][key]));
   if(!rows.length)continue;
   const values=rows.map(r=>r[5][key]).sort((a,b)=>a-b),n=values.length,yrs=rows.map(r=>r[0]);
   units[w]={n,mean:values.reduce((a,b)=>a+b,0)/n,p75:n>=20?quantile(values,.75):null,p90:n>=50?quantile(values,.9):null,max:values.at(-1),first:Math.min(...yrs),last:Math.max(...yrs),years:new Set(yrs).size};
  }
  const coverage={};metrics[key]={label,unit,start,end,units,coverage};
  for(const [method] of rank.METHODS)coverage[method]=rank.counts(result,hunts,key,method);
  console.log(species,key,start+'–'+end,JSON.stringify(coverage),'eligible',hunts.length);
 }
}
const output=resolve(root,process.argv[2]||'site/trophy-rankings.json');mkdirSync(dirname(output),{recursive:true});writeFileSync(output,JSON.stringify(result));console.log('Index bytes',readFileSync(output).length);
