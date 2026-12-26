const assert=require('node:assert/strict'),fs=require('node:fs');
module.exports=(census,coverage,byUnit,pdfs)=>{
 const resolvedPath='source-data/bc-harvest/gos-zone-pilot/unassigned-resolutions.json';
 const resolved=fs.existsSync(resolvedPath)?JSON.parse(fs.readFileSync(resolvedPath,'utf8')):{};
 const units={},pending=[],refs={},law='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/';
 for(const u of Object.keys(coverage.units))units[u]={maps:[],written:[],layers:coverage.units[u],checks:Object.fromEntries(['Hunting','Shooting','Weapons','Special areas','Protected areas'].map(k=>[k,[]]))};
 function add(id,title,url,us,cats,written=false){
  const valid=[...new Set(us)].filter(u=>units[u]);
  if(!valid.length){pending.push({id,title,url});return}
  refs[id]={title,url};
  for(const u of valid){const q=units[u];q[written?'written':'maps'].push(id);for(const k of cats)q.checks[k].push(id)}
 }
 for(const r of census.rows){
  if(r.group==='Synopsis maps'){
   const title=r.detail.split(' · PDF pages')[0].split(/\s+Map [A-J]\d/)[0];
   const cats=[];
   if(/no hunting|no shooting (or|and) hunting|hunting clos|(?:bear|goat|sheep|deer|elk|moose) closed area|closed to hunt|hunting prohib/i.test(title))cats.push('Hunting');
   if(/shooting|discharge/i.test(title))cats.push('Shooting');
   if(/rifle|shotgun|firearm|bow only|archery|shot only/i.test(title))cats.push('Weapons');
   if(/special|licence|license/i.test(title))cats.push('Special areas');
   if(/park|reserve|protected area|sanctuary/i.test(title))cats.push('Protected areas');
   if(!cats.length&&!['Closure','Screen'].includes(r.status)&&!/closed area|restriction|prohibition/i.test(title))continue;
   const us=Object.keys(byUnit).filter(u=>byUnit[u].includes(r.key));
   if(r.key==='A1'){us.push('1-1');cats.push('Hunting','Shooting')}
   if(r.status==='Reference only'&&/\bM\.?U\.?s?\s+[1-8]-/i.test(title)){
    for(const u of r.units.match(/\b[1-8]-\d{1,2}\b/g)||[])if(u.startsWith(r.region[0]+'-'))us.push(u);
   }
   add(r.key,title,r.status==='Reference only'?pdfs[r.region]:r.url,us,cats);
  }else if(r.group==='Legal text'&&['Written area','Park list'].includes(r.status)){
   const own=r.units.match(/\b[1-8]-\d{1,2}\b/g)||[];
   add(r.key,r.detail,r.url,own.length?own:(resolved[r.key]?.units||[]),/park|reserve/i.test(r.detail)?['Protected areas']:[],true)
  }
 }
 add('gulf','Gulf Islands special hunting area · check island boundaries, licensing and exceptions',law+'8_99',['1-1','1-6'],['Special areas']);
 add('gulfpark','Gulf Islands National Park Reserve · check park boundaries',pdfs['1'],['1-1'],['Protected areas']);
 assert.equal(Object.keys(units).length,225);
 for(const id of ['A1','A2','A4','A7'])assert(units['1-1'].maps.includes(id));
 const report={scope:'Source references only. Empty checks mean unverified. No category has been certified complete. Written clauses may be species-specific.',units,refs,pending};
 fs.writeFileSync('site/gos-zone-pilot/unit-review.json',JSON.stringify(report));
 console.log('Units with maps / written clauses, pending',Object.values(units).filter(q=>q.maps.length).length,Object.values(units).filter(q=>q.written.length).length,pending.length);
 return {refs,units:Object.fromEntries(Object.entries(units).map(([u,q])=>[u,q.maps]))}
}
