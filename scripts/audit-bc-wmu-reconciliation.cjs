'use strict';
// Read-only audit. Run from the repository root:
//   node scripts/audit-bc-wmu-reconciliation.cjs > /tmp/bc-wmu-audit.json
//   node scripts/audit-bc-wmu-reconciliation.cjs --strict
// Strict mode intentionally fails while known exceptions remain. Do not treat a
// successful inventory run as a certification of legal completeness.
const fs=require('node:fs'),path=require('node:path'),zlib=require('node:zlib'),vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const read=p=>fs.readFileSync(path.join(root,p),'utf8');
const json=p=>JSON.parse(read(p));
const gz=p=>JSON.parse(zlib.gunzipSync(fs.readFileSync(path.join(root,p))));
const geoSource=read('bc-wmu-geojson.js');
const geo=JSON.parse(geoSource.slice(geoSource.indexOf('{'),geoSource.lastIndexOf('}')+1));
const gos=json('source-data/bc-harvest/gos-current-2026-2028.json');
const statute=json('source-data/bc-harvest/current-regulation-reference.json');
const draws=json('draws.json'),zones=json('leh_zones.json');
const history=gz('source-data/bc-harvest/resident-wmu-1976-2024.json.gz');
const supplement=gz('source-data/bc-harvest/official-supplement-1976-2024.json.gz');
const trophyPath='netlify/generated/trophy.json.gz';
const trophy=fs.existsSync(path.join(root,trophyPath))?gz(trophyPath):null;
const source=read('maps.js');
const spans=[["function bcNormalizeMU","function bcRenderMap"],["function _lehZoneTypeForSpecies","function _titleCaseSpecies"],["function _lehNormalizeSpecies","function _lehFindWMUFeature"],["function _lehZoneIdsForMU","function _lehFormatZoneLabel"],["function _lehZoneLetterFromId","// ── Find the best matching zone ID"],["let _fullMapSelectedLEHZone","// ── LEH zone type colours"]];
const between=(s,a,b)=>{const i=s.indexOf(a),j=s.indexOf(b,i+a.length);if(i<0||j<0)throw Error("Runtime audit anchor missing: "+a);return s.slice(i,j)};
const ctx=vm.createContext({});
vm.runInContext(spans.map(([a,b])=>between(source,a,b)).join('\n'),ctx);
const exactZone=ctx._lehExactZoneIdForDraw;
const chehalis=draws.find(r=>r.Code==='2110');
const chehalisZone=chehalis&&exactZone(zones.zones,zones.mu_index,chehalis);
if(chehalisZone!=='E_2-19A'||zones.zones[chehalisZone]?.hunt_area_id!=='219A'||zones.zones[chehalisZone]?.g?.type!=='Polygon')throw Error('Chehalis 2110 must resolve to its official Zone A polygon');
if(!['2-18','2-19'].every(mu=>zones.zones[chehalisZone].mus.includes(mu)))throw Error('Chehalis polygon reporting-unit coverage changed');
const {bcKey}=require('../public-harvest-history.js');
function audit({geo,gos,statute,draws,zones,exactZone,history=null,supplement=null,trophy=null,bcKey}){
 const sort=(a,b)=>a.localeCompare(b,undefined,{numeric:true});
 const norm=x=>String(x??"").trim().replace(/[\s*+]+$/,"").replace(/^([1-8])-0*(\d+)$/,"$1-$2");
 const region=mu=>{const [r,n]=mu.split("-").map(Number);return r!==7?String(r):n<=18||n>=23&&n<=30||n>=37&&n<=41?"7A":"7B"};
 const official=[];for(const [r,start,end] of [[1,1,15],[2,1,19],[3,12,20],[3,26,46],[4,1,9],[4,14,40],[5,1,16],[6,1,30],[7,1,58],[8,1,15],[8,21,26]])for(let n=start;n<=end;n++)official.push(`${r}-${n}`);
 const mus=[...new Set(geo.features.map(f=>norm(f.properties.WMUNIT_NUM)))].sort(sort),mapSet=new Set(mus),legalSet=new Set(official);
 const simpleUnits=(str,r)=>{const out=new Set;for(const p of String(str).replace(/\*/g,"").replace(/\s+(?:and|&)\s+/gi,",").replace(/;/g,",").split(",")){const m=p.trim().match(/^([1-8])-0*(\d+)(?:\s+to\s+([1-8])-0*(\d+))?$/i);if(!m||+m[1]!==r||(m[3]&&+m[3]!==r)||+m[2]>+(m[4]||m[2]))return null;for(let n=+m[2];n<=+(m[4]||m[2]);n++)out.add(`${r}-${n}`)}return [...out].sort(sort)};
 const dateNorm=x=>String(x).toLowerCase().replace(/\./g,"").replace(/\b(january|february|march|april|june|july|august|september|october|november|december)\b/g,m=>({january:"jan",february:"feb",march:"mar",april:"apr",june:"june",july:"july",august:"aug",september:"sept",october:"oct",november:"nov",december:"dec"})[m]).replace(/\bsep\b/g,"sept").replace(/\bjun\b/g,"june").replace(/\bjul\b/g,"july").replace(/\s+/g," ").trim();
 const datePair=(a,b)=>dateNorm(a)==="no closed season"||dateNorm(a)==="apr 1"&&dateNorm(b)==="mar 31"?"annual":`${dateNorm(a)}|${dateNorm(b)}`;
 const periods=str=>{if(dateNorm(str)==="no closed season")return ["annual"];const m=[...String(str).matchAll(/(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s*(\d{1,2})\s*(?:to|[-–—])\s*(Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sept?(?:ember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\.?\s*(\d{1,2})/gi)];return m.map(x=>datePair(x[1]+" "+x[2],x[3]+" "+x[4]))};
 const canon=x=>String(x).replace(/Bighorn Mountain Sheep|Thinhorn Mountain Sheep|Bighorn Sheep|Thinhorn Sheep/g,"Mountain Sheep").replace(/Full Curl (?:Bighorn |Thinhorn )?Rams/g,"Full Curl Rams").replace(/Mature (?:Bighorn )?Rams/g,"Mature Rams");
 const pairs=gos.rows.flatMap(r=>r.management_units.split(", ").map(mu=>({mu:norm(mu),...r})));
 const keyed=new Map,byMU=new Map;for(const r of pairs){const k=`${r.region}|${r.source_item}|${r.mu}`;(keyed.get(k)||keyed.set(k,[]).get(k)).push(r);(byMU.get(r.mu)||byMU.set(r.mu,[]).get(r.mu)).push(r)}
 const missingSource=[],partialSource=[],wrongSourceScope=[],dateMismatches=[],bagMismatches=[],unmappedSourceUnits=[];
 for(const row of statute.rows){
  const units=simpleUnits(row.units,row.region);
  if(!units){partialSource.push({region:row.region,item:row.item,animal:row.animal,units:row.units,season:row.season});continue}
  const invalid=units.filter(mu=>!legalSet.has(mu));if(invalid.length)unmappedSourceUnits.push({region:row.region,item:row.item,units:invalid});
  const dt=periods(row.season);for(const mu of units.filter(mu=>legalSet.has(mu))){
   const matches=keyed.get(`${row.region}|${row.item}|${mu}`)||[];
   if(!matches.length){missingSource.push({region:row.region,item:row.item,mu,animal:row.animal,season:row.season,reason:dt.length?"unrepresented source reference":"complex calendar expression"});continue}
   for(const r of matches)if(String(r.bag_limit)!==String(row.bag))bagMismatches.push({region:row.region,item:row.item,mu,expected:row.bag,actual:r.bag_limit});
   if(dt.length)for(const p of dt)if(!matches.some(r=>datePair(r.season_open,r.season_close)===p)&&!(row.region===8&&row.item==='11'&&p==='sept 1|oct 20'&&matches.some(r=>r.weapon_type==='Bow Only'&&datePair(r.season_open,r.season_close)==='sept 1|sept 9')&&matches.some(r=>r.weapon_type==='General · verify restrictions'&&datePair(r.season_open,r.season_close)==='sept 10|oct 20')))dateMismatches.push({region:row.region,item:row.item,mu,animal:row.animal,expected:p});
  }
  for(const r of pairs.filter(r=>r.region===row.region&&r.source_item===row.item))if(!units.includes(r.mu))wrongSourceScope.push({region:row.region,item:row.item,mu:r.mu});
 }
 const synopsisReview=[];for(const [i,p] of gos.synopsis_candidates.entries()){const missing=p.units.filter(mu=>!(byMU.get(norm(mu))||[]).some(r=>canon(r.species)===canon(p.species)&&canon(r.class)===canon(p.class)&&datePair(r.season_open,r.season_close)===datePair(p.dates[0],p.dates[1])&&(p.method==="General · verify restrictions"||r.weapon_type===p.method)));if(missing.length)synopsisReview.push({candidate:i,region:p.region,species:p.species,class:p.class,method:p.method,dates:p.dates,units:missing,sourceLine:p.source_line,page:p.page})}
 const zoneStatus={exact:0,unlettered:0,footnoted:0,nonstandard:0,unmatched:0},unmatchedZones=[],noteReview=[],drawByMU=new Map;
 for(const r of draws){const mu=norm(r.MU);(drawByMU.get(mu)||drawByMU.set(mu,[]).get(mu)).push(r);const id=exactZone(zones.zones,zones.mu_index,r);if(id)zoneStatus.exact++;else if(/[*+]/.test(r.MU)||/[*+]/.test(r.Zone||""))zoneStatus.footnoted++;else if(!r.Zone)zoneStatus.unlettered++;else if(!/^[A-Z]$/.test(r.Zone))zoneStatus.nonstandard++;else{zoneStatus.unmatched++;unmatchedZones.push({code:r.Code,mu,species:r.Species,zone:r.Zone})}
  // A note is a review flag only. It is never an authorization to paint a WMU.
  if(/(?:includes|portions of|within)\b/i.test(r.Notes||"")){const other=[...new Set((r.Notes.split(/\b(?:ARCHERY ONLY|No hunting|New 20\d\d|AGE RESTRICTED)\b/i)[0].match(/\b[1-8]-0*\d{1,2}\b/g)||[]).map(norm))].filter(u=>u!==mu&&legalSet.has(u));if(other.length)noteReview.push({code:r.Code,anchor:mu,other,notes:r.Notes})}
 }
 const checks={missingMapUnits:official.filter(mu=>!mapSet.has(mu)),unexpectedMapUnits:mus.filter(mu=>!legalSet.has(mu)),duplicateMapUnits:geo.features.length-mus.length,orphanGOS:[...new Set(pairs.filter(r=>!mapSet.has(r.mu)).map(r=>r.mu))],orphanLEH:[...drawByMU.keys()].filter(mu=>!mapSet.has(mu)),duplicateLEHCodes:draws.length-new Set(draws.map(r=>r.Code)).size};
 const hGroups=history?.groups||{},nGroups=supplement?.nonresident||{},hArea=mu=>mu.replace(/-(\d+)$/,(s,n)=>n.padStart(2,"0")),hKey=(sp,mu)=>{const key=bcKey({Species:sp,MU:mu});return key?key.join("|"):null},usable=rows=>Array.isArray(rows)&&rows.some(r=>r.slice(1).some(x=>typeof x==="number"&&Number.isFinite(x)&&x>=0));
 const historyIssues={available:!!history,groups:Object.keys(hGroups).length,annualRows:0,duplicateYears:0,invalidValues:0,allMissingRows:0,legacyAreaGroups:[],positiveHarvestZeroHunters:0,positiveHarvestMissingHunters:0,missingCurrent:[]};
 const currentHistory=new Map;
 for(const r of pairs){const key=hKey(r.species,r.mu);if(key)currentHistory.set(key,{species:r.species,mu:r.mu})}
 for(const r of draws){const key=hKey(r.Species,norm(r.MU));if(key)currentHistory.set(key,{species:r.Species,mu:norm(r.MU)})}
 if(history)for(const [key,rows] of Object.entries(hGroups)){const a=key.split("|")[1],mu=a[0]+"-"+Number(a.slice(1));if(!mapSet.has(mu))historyIssues.legacyAreaGroups.push(key);historyIssues.annualRows+=rows.length;const years=new Set;for(const row of rows){if(years.has(row[0]))historyIssues.duplicateYears++;years.add(row[0]);if(row.length!==4||row[0]<1976||row[0]>2024||row.slice(1).some(v=>v!==null&&!(typeof v==="number"&&Number.isFinite(v)&&v>=0)))historyIssues.invalidValues++;if(row.slice(1).every(v=>v===null))historyIssues.allMissingRows++;if(row[2]>0&&row[1]===0)historyIssues.positiveHarvestZeroHunters++;if(row[2]>0&&row[1]===null)historyIssues.positiveHarvestMissingHunters++}}
 if(history)for(const [key,r] of currentHistory)if(!usable(hGroups[key]))historyIssues.missingCurrent.push({key,...r});
 const trophyIssues={available:!!trophy,groups:0,invalidMetrics:[],orphanAreas:[],catalog:trophy?.catalog?.BC?.map(x=>({name:x.name,wmus:x.wmus.length,zones:x.zones.length}))||[]};
 if(trophy)for(const [key,g] of Object.entries(trophy.groups)){const [province,species,mu]=key.split("|");if(province!=="BC")continue;trophyIssues.groups++;if(mu!=="all"&&!mu.startsWith("r")&&!mapSet.has(norm(mu)))trophyIssues.orphanAreas.push(key);for(const m of g.metrics){if(!(m.n>0&&m.n<=g.registrations)||m.n!==m.history.reduce((a,r)=>a+r[2],0)||m.n>=50&&!(m.p10<=m.p50&&m.p50<=m.p90)||m.n<50&&m.p90!==null)trophyIssues.invalidMetrics.push({key,metric:m.key})}}
 const wmus=mus.map(mu=>{
  const gs=byMU.get(mu)||[],ls=drawByMU.get(mu)||[],species=[...new Set([...gs.map(r=>r.species),...ls.map(r=>r.Species)])].sort();
  const histories=history?Object.entries(hGroups).filter(([key])=>key.split("|")[1]===hArea(mu)).map(([key,rows])=>({code:key.split("|")[0],years:rows.length,hasValues:usable(rows),first:rows[0]?.[0],last:rows.at(-1)?.[0]})):null;
  return {mu,region:region(mu),gosCount:gs.length,lehCount:ls.length,species:species.map(sp=>{const key=hKey(sp,mu);return {name:sp,gos:gs.filter(r=>r.species===sp).map(r=>({item:r.source_item,class:r.class,method:r.weapon_type,season:r.season_text,bag:r.bag_limit,partial:!!r.partial_area})),leh:ls.filter(r=>r.Species===sp).map(r=>({code:r.Code,class:r.Class,zone:r.Zone,season:r.Season})),residentHistory:history&&key?usable(hGroups[key]):null,nonresidentHistory:supplement&&key?usable(nGroups[key]):null}}),history:histories,trophySpecies:trophy?trophy.catalog.BC.filter(x=>x.wmus.includes(mu)).map(x=>x.name):null};
 });
 return {scope:"Inventory of the pinned source and runtime; not a legal completeness certification",sources:{gosEdition:gos.edition,consolidation:statute.consolidation,gosRows:gos.rows.length,statuteRows:statute.rows.length,draws:draws.length},checks,summary:{wmus:mus.length,gosAssociations:pairs.length,withGOS:wmus.filter(x=>x.gosCount).length,withLEH:wmus.filter(x=>x.lehCount).length,neither:wmus.filter(x=>!x.gosCount&&!x.lehCount).map(x=>x.mu),missingSourceAssociations:missingSource.length,complexSourceRows:partialSource.length,synopsisReviewRows:synopsisReview.length,zoneStatus,historyWMUs:history?wmus.filter(x=>x.history?.some(h=>h.hasValues)).length:null},missingSource,partialSource,wrongSourceScope,dateMismatches,bagMismatches,unmappedSourceUnits,synopsisReview,unmatchedZones,noteReview,historyIssues,trophyIssues,wmus};
}
const report=audit({geo,gos,statute,draws,zones,exactZone,history,supplement,trophy,bcKey});
console.log(JSON.stringify(report,null,2));
const structural=Object.values(report.checks).some(x=>Array.isArray(x)?x.length:x!==0)
 || report.wrongSourceScope.length||report.historyIssues.invalidValues||report.historyIssues.duplicateYears||report.trophyIssues.orphanAreas.length||report.trophyIssues.invalidMetrics.length;
const unresolved=report.missingSource.length||report.partialSource.length||report.dateMismatches.length||report.bagMismatches.length||report.synopsisReview.length||report.unmatchedZones.length||report.noteReview.length||report.historyIssues.missingCurrent.length||report.historyIssues.legacyAreaGroups.length||!report.trophyIssues.available;
const regressions=report.missingSource.length||report.unmatchedZones.length||report.dateMismatches.length||report.bagMismatches.length;
if(structural||regressions||process.argv.includes('--strict')&&unresolved)process.exitCode=1;
