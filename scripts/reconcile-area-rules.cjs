const fs=require('node:fs'),assert=require('node:assert/strict');
module.exports=(census,index,coverage,features)=>{
 const units=Object.fromEntries(Object.keys(coverage.units).map(u=>[u,[]])),unassigned=[],records=[];
 const nonSpatial=new Set(["7136b44847ca78b6", "1ed04ac2fdd33592", "e2cde823ba1b1c7b", "051da95c5a558c69", "2e9b0924db981d67", "8eef85ff77116e05", "5fcd13d2da6131fa", "fa625736d956c07c", "0a04f559bbaeac8a", "99846d630f2e0bf7", "cffced326ea042f7", "a6f82cf4e25ab268", "bf3d8509bf7bc549"]);
 const other=[];
 // Clauses that cite no M.U. themselves: units resolved from the regulation's structure, cross-references,
 // the regional synopsis or BC spatial data (scripts/reconcile-province-restrictions.py).
 const resolvedPath='source-data/bc-harvest/gos-zone-pilot/unassigned-resolutions.json';
 const resolved=fs.existsSync(resolvedPath)?JSON.parse(fs.readFileSync(resolvedPath,'utf8')):{};
 for(const r of census.rows.filter(r=>['Synopsis maps','Legal text'].includes(r.group))){
  const map=r.group==='Synopsis maps',title=r.detail.split(' · ')[0],id=r.key;
  const targets=map?Object.keys(units).filter(u=>index.byUnit[u]?.includes(id)||index.review.units[u]?.includes(id)):[...new Set(r.units.match(/\b[1-8]-\d{1,2}\b/g)||[])].filter(u=>units[u]);
  if(map){
   const explicit=title.match(/\bM\.?U\.?s?\s+([1-8]-\d{1,2}(?:(?:,\s*(?:and )?| and )[1-8]-\d{1,2})*)/i);
   for(const u of (explicit?.[1].match(/[1-8]-\d{1,2}/g)||[]))if(units[u]&&u.startsWith(r.region[0]+'-')&&!targets.includes(u))targets.push(u);
   if(id==='B20'&&title.includes('2-11')&&!targets.includes('2-11'))targets.push('2-11');
  }
  const fix=!map&&!targets.length&&resolved[id];
  if(fix)for(const u of fix.units||[])if(units[u])targets.push(u);
  const region=!map&&!targets.length&&title.match(/no open season for .+? in Region ([1-8])\b/i);
  if(region)targets.push(...Object.keys(units).filter(u=>u.startsWith(region[1]+'-')));
  const wide=fix&&fix.how==='province-wide';
  const row={id,title,url:r.url,group:r.group,targets,scope:nonSpatial.has(id)||wide?'Non-geographic':region?'Regional rule':fix&&targets.length?'Resolved reference':targets.length?'Unit reference':'Review',...(fix?{resolution:fix.how+(fix.provision?' · '+fix.provision:'')}:{})};
  records.push(row);
  if(nonSpatial.has(id)||wide)other.push(row);else if(!targets.length)unassigned.push(row);
  for(const u of targets){
   const matches=(features[u]||[]).filter(f=>map?(f.properties.synopsisId===id||f.properties.id===id):f.properties.lawKey===id);
   units[u].push({id,layerIds:matches.map(f=>f.properties.id),status:matches.length?'Linked layer · verify extent':'No confirmed restriction-layer match'});
  }
 }
 assert.equal(Object.keys(units).length,225);
 assert(units['3-32'].some(r=>r.id==='C21'&&r.layerIds.length));
 fs.writeFileSync('site/gos-zone-pilot/reconciliation.json',JSON.stringify({records,units,unassigned,other,vehicleReview:coverage.review,scope:'Candidate links from the regional synopsis and hunting regulation inventory. A reference or a partial geometry does not establish complete coverage.'}));
 const written={};
 for(const [u,rows] of Object.entries(units)){
  written[u]=rows.filter(r=>!r.layerIds.length).map(r=>records.find(x=>x.id===r.id&&x.group==='Legal text')).filter(r=>r&&/no open season|closed to hunting|no hunting|no shooting|prohibited|must not hunt/i.test(r.title));
 }
 console.log('Source rows, unassigned, units with written alerts',records.length,unassigned.length,Object.values(written).filter(x=>x.length).length);
 return written;
}
