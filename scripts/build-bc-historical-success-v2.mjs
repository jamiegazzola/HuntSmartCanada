import fs from 'node:fs';
import {createHash} from 'node:crypto';
const SOURCE='https://catalogue.data.gov.bc.ca/dataset/0d34d609-bed6-4ac1-8fdc-0dcd8cc939e9/resource/67f9b4c7-b6d3-4473-9145-a711956f65c1/download/leh-survey-estimates-1984-to-2023.csv';
function parseCsv(text) {
  const rows=[]; let row=[], cell='', quoted=false;
  for(let i=0;i<text.length;i++){const ch=text[i];if(quoted){if(ch==='"'){if(text[i+1]==='"'){cell+='"';i++;}else quoted=false;}else cell+=ch;}else if(ch==='"'){if(cell)throw Error('Malformed CSV quote');quoted=true;}else if(ch===','){row.push(cell);cell='';}else if(ch==='\n'){row.push(cell.replace(/\r$/,''));rows.push(row);row=[];cell='';}else cell+=ch;}
  if(quoted)throw Error('Unterminated CSV quote');
  if(cell.length||row.length){row.push(cell.replace(/\r$/,''));rows.push(row);}
  if(!rows.length)throw Error('Empty CSV');
  rows[0][0]=rows[0][0].replace(/^\uFEFF/,'');
  const headers=rows.shift(); if(new Set(headers).size!==headers.length)throw Error('Duplicate CSV headers');
  const required=['Year','Hunt Code','Species','Region','LEH Hunt Area','WMU','Zone','Animal Class','Season 1 Start','Season 1 End','Season 2 Start','Season 2 End','Estimated Hunters','Estimated Kills'];
  for(const h of required)if(!headers.includes(h))throw Error('Missing CSV column: '+h);
  return rows.filter(r=>r.some(c=>c.trim())).map((r,i)=>{if(r.length!==headers.length)throw Error('CSV width mismatch at data row '+(i+1));return Object.fromEntries(headers.map((h,j)=>[h,r[j]]));});
}

function norm(v){return String(v??'').normalize('NFKC').trim().toUpperCase().replace(/[–—]/g,'-').replace(/\s+/g,' ');}

function code(v){const s=norm(v);return /^\d{1,4}$/.test(s)?s.padStart(4,'0'):null;}

function wmu(v){return norm(v).replace(/\b(\d+)\s*-\s*(\d{1,2})\b/g,(_,a,b)=>Number(a)+'-'+b.padStart(2,'0')).replace(/\s+/g,'');}

function region(v){const m=norm(v).match(/^(?:REGION\s*)?(\d+)(?:[A-Z])?(?:\s*[-:].*)?$/);return m?Number(m[1]):null;}

function date(v){
  const s=norm(v).replace(/,/g,'');if(!s)return null;
  const months=['JAN','FEB','MAR','APR','MAY','JUN','JUL','AUG','SEP','OCT','NOV','DEC'];
  let m,month,day;
  if((m=s.match(/^\d{4}[-/](\d{1,2})[-/](\d{1,2})(?:[ T]00:00:00)?$/))){month=+m[1];day=+m[2];}
  else if((m=s.match(/^(\d{1,2})[-/](\d{1,2})(?:[-/]\d{2,4})?$/))){month=+m[1];day=+m[2];}
  else if((m=s.match(/^([A-Z]{3,9})[- ](\d{1,2})(?:[- ]\d{2,4})?$/))){month=months.indexOf(m[1].slice(0,3))+1;day=+m[2];}
  else if((m=s.match(/^(\d{1,2})[- ]([A-Z]{3,9})(?:[- ]\d{2,4})?$/))){month=months.indexOf(m[2].slice(0,3))+1;day=+m[1];}
  else return null;
  if(month<1||month>12||day<1||day>new Date(Date.UTC(2000,month,0)).getUTCDate())return null;
  return String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
}

function currentSeason(v){
  const parts=norm(v).split(/\s*(?:;|,|&| AND )\s*/);
  if(parts.length>2)return null;
  const result=[];
  for(const p of parts){const m=p.match(/^([A-Z]{3,9}\s+\d{1,2})\s*-\s*([A-Z]{3,9}\s+\d{1,2})$/);if(!m)return null;const pair=[date(m[1]),date(m[2])];if(pair.some(x=>!x))return null;result.push(...pair);}
  return result.join('|');
}

function officialSeason(r){const raw=[r['Season 1 Start'],r['Season 1 End'],r['Season 2 Start'],r['Season 2 End']];const n=raw.map(date);if(!n[0]||!n[1])return null;if(raw.slice(2).some(v=>norm(v))&&(!n[2]||!n[3]))return null;return n.filter(Boolean).join('|');}

function number(v){const s=String(v??'').trim();return /^\d+(?:\.\d+)?$/.test(s)&&Number.isFinite(Number(s))?Number(s):null;}

function official(r,i){
  const year=Number(r.Year),c=code(r['Hunt Code']);if(!/^\d{4}$/.test(String(r.Year).trim())||year<1984||year>2100||!c)return null;
  const o={row:i+2,year,code:c,species:norm(r.Species),regionRaw:norm(r.Region),region:region(r.Region),area:norm(r['LEH Hunt Area']),wmu:wmu(r.WMU),zone:norm(r.Zone),animalClass:norm(r['Animal Class']),season:officialSeason(r),estimatedHunters:number(r['Estimated Hunters']),estimatedKills:number(r['Estimated Kills'])};
  o.identity=o.species&&o.region!==null&&o.area&&o.wmu&&o.animalClass&&o.season?JSON.stringify([o.species,o.regionRaw,o.area,o.wmu,o.zone,o.animalClass,o.season]):null;return o;
}

// Explicit semantic crosswalk, not learned from coincidental hunt-code matches.
// Geographic area is accepted only when the source encodes the exact unqualified WMU + zone.
// Multi-WMU hunts, footnotes and restrictions remain REVIEW.
const SPECIES_CODES=Object.freeze({'BISON':'BISO','BLACK BEAR':'BEAB','CARIBOU':'CARI','MOOSE':'MOOS','MOUNTAIN GOAT':'GOAT','MULE DEER':'DEMU','ROCKY MOUNTAIN ELK':'ELK','ROOSEVELT ELK':'ELK','BIGHORN SHEEP':'SHEE','THINHORN SHEEP':'SHEE'});
const CLASS_CODES=Object.freeze({'EITHER SEX':'EITHER SEX, ANY AGE','5 PT BULL':'AT LEAST 5 POINTS','ADULT':'ADULT ONLY','ANTLERLESS':'ANTLERLESS ONLY','BULL':'BULL ONLY','CALF ONLY':'CALF ONLY','AT LEAST 3/4 CURL':'AT LEAST 3/4 CURL','AT LEAST FULL CURL':'AT LEAST FULL CURL','EWE OR LAMB':'EWE OR LAMB ONLY','RAM':'RAM ONLY'});
function currentIdentity(d){
 const mu=wmu(d.MU),z=norm(d.Zone),m=mu.match(/^([1-8])-(\d{2})$/);
 const r=region(d.MU_General),species=SPECIES_CODES[norm(d.Species)],animalClass=CLASS_CODES[norm(d.Class)],season=currentSeason(d.Season);
 if(!m||!species||!animalClass||!season||r!==Number(m[1])||!norm(d.Area)||!/^([A-Z])?$/.test(z))return null;
 const encoded=m[1]+m[2];
 return {species,region:r,area:encoded+z,wmu:encoded,zone:z,animalClass,season};
}
function build(draws,raw){
  if(!Array.isArray(draws)||!draws.length)throw Error('Invalid draws input');
  const currentCodes=draws.map(r=>code(r.Code));if(currentCodes.some(c=>!c)||new Set(currentCodes).size!==draws.length)throw Error('Invalid or duplicate current hunt codes');
  const rows=raw.map(official).filter(Boolean);if(!rows.length)throw Error('No valid official hunt rows');
  const maxYear=Math.max(...rows.map(r=>r.year)),minYear=Math.min(...rows.map(r=>r.year));
  const byCode=new Map(),byIdentity=new Map(),byYearCode=new Map(),byYearIdentity=new Map();
  function add(map,k,r){if(!map.has(k))map.set(k,[]);map.get(k).push(r);}
  for(const r of rows){add(byCode,r.code,r);add(byYearCode,r.year+'|'+r.code,r);if(r.identity){add(byIdentity,r.identity,r);add(byYearIdentity,r.year+'|'+r.identity,r);}}
  const records=[];const candidates=[];const used=new Set();
  for(const d of draws){
    const c=code(d.Code),legacy=Object.keys(d.yearly_fill_rates||{}).filter(y=>/^\d{4}$/.test(y)).map(Number).sort((a,b)=>a-b);
    const out={code:c,legacyYears:legacy,anchor:null,classification:'REVIEW',reason:null,observations:[],reviewYears:[]};records.push(out);
    const meta=currentIdentity(d);
    if(!meta){out.reason='unmapped_or_qualified_current_identity';continue;}
    const possible=(byCode.get(c)||[]).filter(r=>r.year===maxYear);
    const matches=possible.filter(r=>r.identity&&['species','region','area','wmu','zone','animalClass','season'].every(k=>r[k]===meta[k]));
    if(possible.length!==1||matches.length!==1){out.reason=possible.length?'ambiguous_or_mismatched_latest_identity':'no_latest_year_code';continue;}
    const anchor=matches[0];
    if((byYearIdentity.get(maxYear+'|'+anchor.identity)||[]).length!==1){out.reason='non_unique_latest_identity';continue;}
    out.anchor={year:anchor.year,sourceRow:anchor.row,identity:JSON.parse(anchor.identity)};out.classification='EXACT';out.reason='strict_latest_code_and_encoded_geography_class_season';
    // Build a strictly consecutive official identity chain. Each year must have
    // exactly one row for the entire identity and exactly one row for its code.
    // A code transition needs two consecutive identity-matched years on each side;
    // single-year codes, gaps, duplicates and competing identities remain REVIEW.
    const lineage=byIdentity.get(anchor.identity)||[];
    function rowAt(y){
      const identities=byYearIdentity.get(y+'|'+anchor.identity)||[];
      if(identities.length!==1)return null;
      const r=identities[0],codes=byYearCode.get(y+'|'+r.code)||[];
      return codes.length===1&&codes[0]===r?r:null;
    }
    let activeCode=c,segmentYears=0,transitions=[],seenCodes=new Set([c]);
    for(let y=maxYear;y>=minYear;y--){
      const r=rowAt(y);
      if(!r)break;
      if(r.code!==activeCode){
        const prior=rowAt(y-1);
        if(segmentYears<2||!prior||prior.code!==r.code||seenCodes.has(r.code))break;
        transitions.push({fromCode:r.code,toCode:activeCode,oldLastYear:y,newFirstYear:y+1,evidenceYears:[y-1,y,y+1,y+2],method:'unique consecutive official full identity, two years each side'});
        activeCode=r.code;seenCodes.add(r.code);segmentYears=0;
      }
      segmentYears++;
      if(used.has(r.row))throw Error('Official observation reused by two current records');
      used.add(r.row);
      if(r.estimatedHunters===null||r.estimatedKills===null||r.estimatedHunters<=0){out.reviewYears.push({year:y,sourceCode:r.code,sourceRow:r.row,classification:'REJECTED',reason:'missing_or_zero_denominator'});continue;}
      const classification=transitions.length?'VERIFIED_LINEAGE':'EXACT';
      out.observations.push({year:y,sourceCode:r.code,sourceRow:r.row,classification,estimatedHunters:r.estimatedHunters,estimatedKills:r.estimatedKills,harvestPerEstimatedHunter:r.estimatedKills/r.estimatedHunters,...(transitions.length?{lineageEvidence:transitions.map(t=>({...t}))}:{})});
    }
    out.lineageTransitions=transitions;
    const accepted=new Set(out.observations.map(r=>r.year));
    const rejected=new Set(out.reviewYears.map(r=>r.year));
    for(const r of lineage){if(accepted.has(r.year)||rejected.has(r.year))continue;
      const unique=(byYearIdentity.get(r.year+'|'+anchor.identity)||[]).length===1&&(byYearCode.get(r.year+'|'+r.code)||[]).length===1;
      const entry={year:r.year,sourceCode:r.code,sourceRow:r.row,classification:unique?'REVIEW':'REJECTED',reason:!unique?'ambiguous_official_identity':r.code===c?'discontinuous_exact_code':'predecessor_transition_not_verified'};
      out.reviewYears.push(entry);
      if(entry.classification==='REVIEW'&&r.code!==c)candidates.push({currentCode:c,...entry});
    }
    out.observations.sort((a,b)=>a.year-b.year);out.reviewYears.sort((a,b)=>a.year-b.year||a.sourceRow-b.sourceRow);
  }
  const short=records.filter(r=>r.legacyYears.length===2||r.legacyYears.length===3);
  const improved=short.filter(r=>r.observations.length>r.legacyYears.length);
  const stats={currentRecords:draws.length,officialRows:rows.length,invalidOfficialRows:raw.length-rows.length,officialYearRange:[minYear,maxYear],exactAnchors:records.filter(r=>r.anchor).length,reviewRecords:records.filter(r=>!r.anchor).length,acceptedObservations:records.reduce((n,r)=>n+r.observations.length,0),predecessorCandidateRows:candidates.length,predecessorCandidateRecords:new Set(candidates.map(r=>r.currentCode)).size,verifiedLineageObservations:records.reduce((n,r)=>n+r.observations.filter(o=>o.classification==='VERIFIED_LINEAGE').length,0),verifiedLineageRecords:records.filter(r=>r.observations.some(o=>o.classification==='VERIFIED_LINEAGE')).length,shortHistoryLineageRecords:short.filter(r=>r.observations.some(o=>o.classification==='VERIFIED_LINEAGE')).length,shortHistoryRecords:short.length,shortHistoryExactAnchors:short.filter(r=>r.anchor).length,shortHistoryMoreAcceptedSurveyYears:improved.length,shortHistoryMaxAdditionalSurveyYears:Math.max(0,...improved.map(r=>r.observations.length-r.legacyYears.length))};
  return {schemaVersion:2,metric:'estimated kills / estimated hunters (harvest per estimated hunter, not draw odds, fill rate, or probability of a successful hunter; can exceed 1)',policy:'Exact latest code, explicit species/class crosswalk, unqualified encoded WMU and zone, exact season; unique consecutive full official identity; code transitions require two same-identity years on each side and unique code/identity in each year. VERIFIED_LINEAGE denotes verified survey-record continuity under this rule, not an official regulatory crosswalk or proof of unchanged legal boundaries. Other predecessors remain REVIEW. Official elk/sheep codes do not independently establish subspecies. No legacy values merged.',stats,records,predecessorCandidates:candidates};
}

function selfTest(){
 const assert=(v,m)=>{if(!v)throw Error('Self-test: '+m);};
 const d={Code:'0001',Species:'Bison',MU:'1-01',MU_General:1,Area:'Test area',Zone:'A',Class:'Either sex',Season:'Oct 1-Oct 15',yearly_fill_rates:{2023:.5,2024:.2}};
 const row=(year,c='0001',extra={})=>({'Year':String(year),'Hunt Code':c,'Species':'BISO','Region':'1','LEH Hunt Area':'101A','WMU':'101','Zone':'A','Animal Class':'EITHER SEX, ANY AGE','Season 1 Start':'2024-10-01','Season 1 End':'2024-10-15','Season 2 Start':'','Season 2 End':'','Estimated Hunters':'2.5','Estimated Kills':'3',...extra});
 const r=build([d],[row(2022,'0002'),row(2023),row(2024)]);
 assert(r.records[0].observations.length===2,'same-code history');assert(r.records[0].observations[0].harvestPerEstimatedHunter===1.2,'ratio above one preserved');assert(r.predecessorCandidates.length===1,'predecessor is review only');
 assert(build([d],[row(2024),row(2024)]).stats.exactAnchors===0,'duplicate anchor');
 assert(build([d],[row(2024,'0001',{'Season 1 End':'2024-10-16'})]).stats.exactAnchors===0,'season mismatch');
 assert(build([d],[row(2024,'0001',{'Zone':'B'})]).stats.exactAnchors===0,'zone mismatch');
 assert(build([d],[row(2024),row(2022)]).records[0].observations.length===1,'gap stops accepted history');
 assert(build([d],[row(2024,'0001',{'Estimated Hunters':'0'})]).stats.acceptedObservations===0,'zero denominator');
 assert(build([d],[row(2024,'0001',{'Estimated Kills':''})]).stats.acceptedObservations===0,'missing is not zero');
 assert(build([d],[row(2024,'0001',{'Estimated Kills':'0'})]).records[0].observations[0].harvestPerEstimatedHunter===0,'valid zero preserved');
 assert(build([d],[row(2024),row(2024,'0002')]).stats.exactAnchors===0,'concurrent equivalent codes');
 assert(date('2024-02-30')===null&&date('2024-02-29')==='02-29','calendar validation');
 assert(JSON.stringify(d.yearly_fill_rates)==='{"2023":0.5,"2024":0.2}','legacy untouched');
 assert(build([{...d,MU:'1-01*'}],[row(2024)]).stats.exactAnchors===0,'qualified geography stays review');
 assert(build([d],[row(2024,'0001',{'LEH Hunt Area':'102A'})]).stats.exactAnchors===0,'encoded hunt area mismatch');
 assert(build([d],[row(2024,'0001',{'Animal Class':'ANTLERLESS ONLY'})]).stats.exactAnchors===0,'class mismatch');
 const linked=build([d],[row(2021,'0002'),row(2022,'0002'),row(2023),row(2024)]);
 assert(linked.stats.verifiedLineageObservations===2&&linked.records[0].observations.length===4,'two years each side confirms survey lineage');
 assert(linked.records[0].observations[0].lineageEvidence[0].newFirstYear===2023,'transition provenance');
 assert(build([d],[row(2021,'0002'),row(2022,'0002'),row(2024)]).stats.verifiedLineageObservations===0,'gap blocks lineage');
 assert(build([d],[row(2021,'0002'),row(2022,'0002'),row(2022,'0003'),row(2023),row(2024)]).stats.verifiedLineageObservations===0,'ambiguous transition blocks lineage');
 assert(build([d],[row(2021,'0002'),row(2022,'0002',{'Zone':'B'}),row(2023),row(2024)]).stats.verifiedLineageObservations===0,'changed identity blocks lineage');
 return 20;
}
const passed=selfTest();
console.log('Passed '+passed+' identity and metric self-tests');
if(!process.argv.includes('--self-test')) {
 const drawsPath=process.argv[2]||'draws.json';
 const outDir=process.argv[3]||'bc-history-v2-artifacts';
 const drawsBytes=fs.readFileSync(drawsPath);
 const response=await fetch(SOURCE,{headers:{'user-agent':'HuntSmart-history-v2/1.0'},signal:AbortSignal.timeout(90000)});
 if(!response.ok)throw Error('Official CSV HTTP '+response.status);
 const bytes=Buffer.from(await response.arrayBuffer());
 const result=build(JSON.parse(drawsBytes),parseCsv(bytes.toString('utf8')));
 if(result.stats.officialYearRange[1]<2024)throw Error('Official data regressed below previously verified 2024');
 if(!result.stats.exactAnchors||!result.stats.acceptedObservations){
   const raw=parseCsv(bytes.toString('utf8')), current=JSON.parse(drawsBytes), officialRows=raw.map(official).filter(Boolean);
   const latest=officialRows.filter(r=>r.year===result.stats.officialYearRange[1]);
   const counts={}; for(const r of result.records) counts[r.reason]=(counts[r.reason]||0)+1;
   const pairs=current.flatMap(d=>latest.filter(o=>o.code===code(d.Code)).slice(0,1).map(o=>({current:{species:norm(d.Species),region:region(d.MU_General),area:norm(d.Area),wmu:wmu(d.MU),zone:norm(d.Zone),animalClass:norm(d.Class),season:currentSeason(d.Season)},official:o,rawDates: ['Season 1 Start','Season 1 End','Season 2 Start','Season 2 End'].map(k=>raw[o.row-2][k]),rawRegion:raw[o.row-2].Region})));
   const fields=['species','region','area','wmu','zone','animalClass','season'];
   console.log(JSON.stringify({stats:result.stats,counts,latestRows:latest.length,parseableIdentities:latest.filter(o=>o.identity).length,fieldMatches:Object.fromEntries(fields.map(k=>[k,pairs.filter(p=>p.current[k]===p.official[k]).length])),pairCount:pairs.length,speciesPairs:[...new Set(pairs.map(p=>p.current.species+' => '+p.official.species))].sort(),classPairs:[...new Set(pairs.map(p=>p.current.animalClass+' => '+p.official.animalClass))].sort(),geographyExamples:[...new Map(pairs.map(p=>[p.current.species,p])).values()].map(p=>({species:p.current.species,currentArea:p.current.area,officialArea:p.official.area,currentWMU:p.current.wmu,officialWMU:p.official.wmu,currentZone:p.current.zone,officialZone:p.official.zone,region:p.official.regionRaw})),sample:pairs.slice(0,1)},null,2));
   throw Error('No validated history; inspect source schema or identity bridge');
 }
 const hash=b=>createHash('sha256').update(b).digest('hex');
 result.source={url:SOURCE,retrievedAt:new Date().toISOString(),sha256:hash(bytes),drawsSha256:hash(drawsBytes)};
 fs.mkdirSync(outDir,{recursive:true});
 fs.writeFileSync(outDir+'/official-survey.csv',bytes);
 fs.writeFileSync(outDir+'/bc_historical_success_v2.json',JSON.stringify(result,null,2)+'\n');
 fs.writeFileSync(outDir+'/coverage.json',JSON.stringify({source:result.source,stats:result.stats,metric:result.metric,policy:result.policy},null,2)+'\n');
 if(hash(fs.readFileSync(drawsPath))!==result.source.drawsSha256)throw Error('Legacy input changed');
 console.log(JSON.stringify(result.stats,null,2));
}
