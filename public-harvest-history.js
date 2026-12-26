
/* Public resident WMU context. Separate from draw success, and lazily fetched per species. */
(function(){
'use strict';
const bcCodes={'black bear':'BEAB','grizzly bear':'BEAG','bobcat':'BOBC','caribou':'CARI','cougar':'COUG','mule deer (black-tailed)':'DEMU','bighorn mountain sheep':'SHEE','thinhorn mountain sheep':'SHEE','mule deer':'DEMU','black-tailed deer':'DEMU','black tailed deer':'DEMU','white-tailed deer':'DEWT','white tailed deer':'DEWT','whitetail deer':'DEWT','elk':'ELK','roosevelt elk':'ELK','rocky mountain elk':'ELK','rocky elk':'ELK','mountain goat':'GOAT','goat':'GOAT','lynx':'LYNX','moose':'MOOS','mountain sheep':'SHEE','bighorn sheep':'SHEE','stone sheep':'SHEE',"stone's sheep":'SHEE','thinhorn sheep':'SHEE','dall sheep':'SHEE',"dall's sheep":'SHEE','sheep':'SHEE','wolf':'WOLF'};
const abCodes={'elk':'elk','moose':'moose','mule deer':'mule-deer','white-tailed deer':'white-tailed-deer','white tailed deer':'white-tailed-deer','whitetail deer':'white-tailed-deer','black bear':'black-bear','sheep':'bighorn-sheep','bighorn sheep':'bighorn-sheep','antelope':'pronghorn','pronghorn':'pronghorn'};
function species(v,map){return map[String(v??'').trim().toLowerCase()]??null}
function bcArea(v){const m=String(v??'').trim().replace(/[\s*+]+$/,'').match(/^([1-8])\s*-\s*(\d{1,2})$/);return m&&Number(m[2])>0&&Number(m[2])<99?m[1]+m[2].padStart(2,'0'):null}
function abArea(v){const parts=String(v??'').trim().split(/\s*[/,]\s*/);return parts.every(p=>/^\d{3}[A-Z]?$/.test(p))?[...new Set(parts)].sort().join('/'):null}
function bcKey(r){const s=species(r.Species,bcCodes),a=bcArea(r.MU);return s&&a?[s,a]:null}
function abKey(c){const s=species(c.species,abCodes),a=abArea(c.wmu);return s&&a?[s,a]:null}
function markup(province,key){if(!key)return '';return '<details class="hs-resident-history" data-hs-province="'+province+'" data-hs-species="'+key[0]+'" data-hs-area="'+key[1]+'"><summary>Resident WMU harvest &amp; hunting effort</summary><div data-hs-resident-body></div></details>'}
function bcMarkup(r){return markup('BC',bcKey(r))}
function mapMarkup(name,region,wmu,expanded=false){
 const s=species(name,bcCodes),a=wmu?bcArea(wmu):region==='all'?'all':/^(?:[1-6]|7[AB]?|8)$/.test(region)?'r'+region:null;
 return s&&a?markup('BC',[s,a]).replace('Resident WMU harvest &amp; hunting effort',wmu?'WMU harvest &amp; hunting effort':region==='all'?'Provincial harvest &amp; hunting effort':'Regional harvest &amp; hunting effort').replace('<details ',expanded?' <details open ': '<details '):'';
}
function mountAB(panel,c){const key=abKey(c);if(!key||panel.querySelector('.hs-resident-history'))return;const wrapper=document.createElement('div');wrapper.innerHTML=markup('AB',key);panel.append(wrapper.firstElementChild)}
const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const fmt=v=>finite(v)?v.toLocaleString('en-CA',{maximumFractionDigits:1}):'—';
// Sum reported WMU values, not absent WMUs or missing fields. Ratios use
// exactly matched observations for both numerator and denominator.
function aggregateBCRegion(areas,region,regionForMU){
 const scoped=Object.entries(areas).filter(([area])=>{
  if(!/^[1-8][0-9]{2}$/.test(area)||area.endsWith('00'))return false;
  if(region==='all')return true;
  if(region==='7A'||region==='7B')return regionForMU?.(area[0]+'-'+Number(area.slice(1)))===region;
  return area[0]===region;
 });
 const by=new Map();
 for(const [,rows] of scoped)for(const row of rows){
  if(!by.has(row[0]))by.set(row[0],[]);
  by.get(row[0]).push(row);
 }
 const sum=(rows,i)=>{const a=rows.filter(r=>finite(r[i]));return a.length?a.reduce((v,r)=>v+r[i],0):null};
 const rows=[],harvestPairs=[],effortPairs=[],coverage=[];
 for(const [year,observations] of [...by.entries()].sort((a,b)=>a[0]-b[0])){
  rows.push([year,sum(observations,1),sum(observations,2),sum(observations,3)]);
  const h=observations.filter(r=>finite(r[1])&&finite(r[2]));
  const e=observations.filter(r=>finite(r[2])&&finite(r[3]));
  harvestPairs.push([year,sum(h,1),sum(h,2),null]);
  effortPairs.push([year,null,sum(e,2),sum(e,3)]);
  coverage.push({year,reportedWMUs:observations.length,harvestWMUs:observations.filter(r=>finite(r[2])).length,hunterWMUs:observations.filter(r=>finite(r[1])).length,pairedHarvestWMUs:h.length,pairedEffortWMUs:e.length});
 }
 return {rows,harvestPairs,effortPairs,coverage};
}
// Calendar windows end at the latest reported observation for the selected
// series. Only offer meaningful subsets; never count absent years as zero.
function historyRanges(series){
 const years=[...new Set(series.filter(r=>finite(r[1])&&Number.isInteger(r[0])).map(r=>r[0]))].sort((a,b)=>a-b);
 const first=years[0],end=years.at(-1),count=years.length;
 const options=[];
 for(const size of [5,10,20]){
  if(count<=size)continue;
  const start=end-size+1,n=years.filter(y=>y>=start).length;
  if(n>0&&n<count&&!options.some(o=>o.count===n))options.push({id:String(size),label:size+' YR',start,end,count:n});
 }
 if(count)options.push({id:'all',label:'ALL',start:first,end,count});
 return {first,end,count,options,defaultId:options.some(o=>o.id==='10')?'10':'all'};
}
function metrics(rows,prov,regional,start,end){
 const latest=rows.filter(r=>r.slice(1,prov==='BC'?4:3).some(finite)).at(-1)?.[0];
 end=end??latest;start=start??(end-9);
 const within=r=>r[0]>=start&&r[0]<=end;
 const recent=rows.filter(within);
 function avg(i){const a=recent.filter(r=>finite(r[i]));return [a.length?a.reduce((s,r)=>s+r[i],0)/a.length:null,a.length]}
 function ratio(num,den,factor){const base=regional?(num===2?regional.harvestPairs:regional.effortPairs).filter(within):recent;const a=base.filter(r=>finite(r[num])&&finite(r[den])),s=a.reduce((t,r)=>t+r[den],0);return [s>0?factor*a.reduce((t,r)=>t+r[num],0)/s:null,a.length]}
 return prov==='BC'?[['Avg resident hunters',...avg(1)],['Avg annual harvest',...avg(2)],['Animals / 100 hunters',...ratio(2,1,100)],['Hunter days / animal',...ratio(3,2,1)]]:[['Avg annual harvest',...avg(1)],['Mean annual reported success (%)',...avg(2)]];
}
function annual(rows,prov,metric,regional){if(regional&&metric===2)rows=regional.harvestPairs;if(regional&&metric===3)rows=regional.effortPairs;return rows.map(r=>[r[0],prov==='AB'?(metric===0?r[1]:r[2]):metric===0?r[2]:metric===1?r[1]:metric===2?(finite(r[1])&&r[1]>0&&finite(r[2])?100*r[2]/r[1]:null):finite(r[2])&&r[2]>0&&finite(r[3])?r[3]/r[2]:null])}
const cache=new Map();
function get(prov,s){
 const k=prov+'|'+s;
 if(!cache.has(k))cache.set(k,fetch('/public-harvest-history/'+prov.toLowerCase()+'/'+s+'.json'+(prov==='BC'?'?v=20261202-bc-research':'')).then(r=>{if(!r.ok)throw Error('History unavailable');return r.json()}).then(d=>{if(d.schema!==1||d.species!==s||!d.areas)throw Error('Invalid history');return d}).catch(e=>{cache.delete(k);throw e}));
 return cache.get(k);
}
async function mapComparison(name,mus,odds={}){
 const code=species(name,bcCodes), d=code?await get('BC',code):null;
 return [...new Set(mus)].map(mu=>{
  const r=d?.areas?.[bcArea(mu)]?.find(x=>x[0]===2024);
  return {mu,harvest:finite(r?.[2])?r[2]:null,hunters:finite(r?.[1])?r[1]:null,ratio:finite(r?.[1])&&r[1]>0&&finite(r?.[2])?100*r[2]/r[1]:null,days:finite(r?.[3])?r[3]:null,odds:finite(odds[mu])?odds[mu]:null};
 });
}
function chart(series){
 const valid=series.filter(r=>finite(r[1]));if(!valid.length)return null;
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 360 138');svg.setAttribute('class','hs-research-chart');svg.setAttribute('role','img');svg.setAttribute('aria-label','Annual reported history; missing values are gaps');
 const first=series[0][0],last=series[series.length-1][0],max=Math.max(1,...valid.map(r=>r[1])),x=y=>first===last?192.5:35+315*(y-first)/(last-first),y=v=>108-90*v/max;
 function n(tag,attrs,txt){const a=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))a.setAttribute(k,String(v));if(txt!=null)a.textContent=txt;svg.append(a);return a}
 for(const v of [0,max/2,max]){n('line',{x1:35,x2:350,y1:y(v),y2:y(v),stroke:'currentColor','stroke-opacity':'.15'});n('text',{x:30,y:y(v)+3,'text-anchor':'end',fill:'currentColor','font-size':9},fmt(v))}
 for(const yr of [...new Set([first,Math.round(first+(last-first)/3),Math.round(first+2*(last-first)/3),last])])n('text',{x:x(yr),y:126,'text-anchor':yr===first?'start':yr===last?'end':'middle',fill:'currentColor','font-size':9},yr);
 const runs=[];let run=[];
 for(const row of series){if(!finite(row[1])||(run.length&&row[0]!==run.at(-1)[0]+1)){if(run.length)runs.push(run);run=[]}if(finite(row[1]))run.push(row)}
 if(run.length)runs.push(run);
 for(const r of runs){
   if(r.length>1){const line=r.map(([yr,v])=>x(yr)+','+y(v)).join(' ');n('polygon',{points:x(r[0][0])+',108 '+line+' '+x(r.at(-1)[0])+',108',fill:'#7bb28a','fill-opacity':'.12'});n('polyline',{points:line,fill:'none',stroke:'#86be99','stroke-width':1.8,'stroke-linejoin':'round','stroke-linecap':'round'})}
   for(const [yr,v] of r){const dot=n('circle',{cx:x(yr),cy:y(v),r:r.length===1?2.4:1.35,fill:'#86be99'});const title=document.createElementNS(ns,'title');title.textContent=yr+': '+fmt(v);dot.append(title)}
 }
 return svg;
}
function resolveSeries(d,area,residency='resident'){
 const region=area==='all'?'all':area.startsWith('r')?area.slice(1):'';
 if(residency==='nonresident')return {rows:d.nonresident?.[area]||[],regional:null,official:!!region};
 const official=region&&d.official?.[area];
 if(official?.length)return {rows:official,regional:null,official:true};
 const regional=region?aggregateBCRegion(d.areas,region,globalThis.HSMapResearch?.regionForMU):null;
 return {rows:regional?regional.rows:d.areas[area]||[],regional,official:false};
}
function totals(rows){
 const valid=rows.filter(r=>finite(r[2]));
 return {harvest:valid.length?valid.reduce((n,r)=>n+r[2],0):null,years:valid.length,first:valid[0]?.[0],last:valid.at(-1)?.[0]};
}
function render(d,body,prov,area,residency='resident',preferredMetric=0,preferredRange=null){
 const compact=prov==='BC'&&!!body.closest('#gosPrototype #view-harvest');
 const region=prov==='BC'&&area.startsWith('r')?area.slice(1):'';
 const scoped=prov==='BC'?resolveSeries(d,area,residency):{rows:d.areas[area]||[],regional:null,official:false};
 const {rows,regional,official}=scoped;
 const el=(tag,t,cls)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;if(cls)n.className=cls;return n};
 body.replaceChildren();body.classList.add('hs-adaptive-history');
 const place=area==='all'?'All BC':region?'Region '+region:prov==='BC'?'WMU '+area[0]+'-'+Number(area.slice(1)):'WMU '+area.replaceAll('/',', ');
 const head=el('div',null,'hs-history-heading');
 const heading=el('div');heading.append(el('h4',place+' · Harvest & hunting effort'),el('p',prov==='BC'?'All-season reporting · GOS and LEH combined':'Government harvest reporting','hs-research-meta'));head.append(heading);
 let currentMetric=preferredMetric,currentRange=preferredRange??(compact?'all':null);
 if(prov==='BC'&&!compact){
  const scope=el('div',null,'hs-research-segments hs-history-residency');scope.setAttribute('role','group');scope.setAttribute('aria-label','Residency');
  for(const [key,label] of [['resident','Resident'],['nonresident','Non-resident']]){
   const btn=el('button',label);btn.type='button';btn.setAttribute('aria-pressed',String(key===residency));btn.disabled=key==='nonresident'&&!d.nonresident?.[area]?.some(r=>r.slice(1).some(finite));btn.addEventListener('click',()=>render(d,body,prov,area,key,currentMetric,null));scope.append(btn);
  }
  head.append(scope);
 }
 if(!compact)body.append(head);
 if(!rows.some(r=>r.slice(1,prov==='BC'?4:3).some(finite))){body.append(el('p','No exact reported '+(residency==='resident'?'resident':'non-resident')+' harvest records for '+place+'.','hs-history-empty'));return}
 const sheep=prov==='AB'&&d.species==='bighorn-sheep';
 if(prov==='BC'&&['ELK','SHEE','DEMU'].includes(d.species))body.append(el('p','Source category: '+({ELK:'Elk (all subspecies)',SHEE:'Mountain sheep (all subspecies)',DEMU:'Mule deer, including black-tailed deer'})[d.species]+'. Not specific to an animal class or subspecies.','hs-map-research-note'));
 const options=prov==='BC'?['Harvest','Hunters','Harvest rate','Effort']:sheep?['Registered harvest']:['Harvest','Success rate'];
 const full=prov==='BC'?['Estimated harvest','Estimated '+(residency==='resident'?'resident':'non-resident')+' hunters','Animals / 100 hunters','Hunter days / animal']:sheep?['Registered harvest']:['Estimated harvest','Reported hunter success (%)'];
 currentMetric=Math.max(0,Math.min(options.length-1,currentMetric));
 const hero=el('section',null,'hs-history-hero');
 const switcher=el('div',null,'hs-research-segments hs-history-metrics');switcher.setAttribute('role','group');switcher.setAttribute('aria-label','History metric');
 const controls=el('div',null,'hs-history-controls'),headline=el('div',null,'hs-history-headline'),ranges=el('div',null,'hs-research-segments hs-history-ranges');ranges.setAttribute('role','group');ranges.setAttribute('aria-label','Date range');controls.append(headline,ranges);
 const view=el('div',null,'hs-history-plot'),coverage=el('p',null,'hs-research-meta hs-history-coverage');
 if(options.length>1)hero.append(switcher);hero.append(controls,view,coverage);body.append(hero);
 const summary=el('div',null,'hs-history-summary');
 const statsSection=el(compact?'details':'section',null,'hs-history-selected'+(compact?' hs-research-more hs-history-disclosure':''));
 const table=el('details',null,'hs-research-more hs-history-disclosure');table.append(el('summary','Annual values'));const tableBody=el('div',null,'hs-history-table-scroll');table.append(tableBody);
 body.append(summary,statsSection,table);
 function tile(container,label,value,detail,decimals=false){const t=el('div',null,'hs-research-tile');const displayed=finite(value)&&!decimals?Math.round(value).toLocaleString('en-CA'):fmt(value);t.append(el('span',label),el('strong',displayed),el('small',detail));container.append(t)}
 const totalsRow=el('div',null,'hs-research-resident-tiles hs-history-overview-tiles');
 const total=prov==='BC'?totals(rows):{harvest:rows.some(r=>finite(r[1]))?rows.filter(r=>finite(r[1])).reduce((n,r)=>n+r[1],0):null,years:rows.filter(r=>finite(r[1])).length,first:rows.find(r=>finite(r[1]))?.[0],last:rows.filter(r=>finite(r[1])).at(-1)?.[0]};
 if(!compact)summary.append(el('h4','Reporting overview','hs-history-subheading'));
 if(!compact&&total.harvest!==null)tile(totalsRow,'Total harvest',total.harvest,total.first+'–'+total.last+' · '+total.years+' reported years');
 const lastHarvest=rows.filter(r=>finite(r[prov==='BC'?2:1])).at(-1);
 const lastHunters=prov==='BC'?rows.filter(r=>finite(r[1])).at(-1):null;
 if(!compact&&lastHarvest)tile(totalsRow,lastHarvest[0]+' harvest',lastHarvest[prov==='BC'?2:1],prov==='BC'?(residency==='resident'?'Resident harvest':'Non-resident harvest'):sheep?'Registered harvest':'Estimated harvest');
 if(lastHunters)tile(totalsRow,lastHunters[0]+' hunters',lastHunters[1],regional?'Summed WMU estimates':'Reported hunter estimates');
 if(compact){
  const rate=annual(rows,prov,2,regional).filter(r=>finite(r[1])).at(-1);
  if(rate)tile(totalsRow,rate[0]+' per 100',rate[1],'Animals per 100 hunters',true);
  if(total.harvest!==null)tile(totalsRow,total.first+'–'+total.last+' total',total.harvest,total.years+' reported harvest years');
  for(const t of totalsRow.children){t.title=t.lastElementChild.textContent;t.lastElementChild.remove()}
 }
 summary.append(totalsRow);
 if(compact){
  const compare=body.closest('#view-harvest').querySelector(':scope > .hs-pair');
  if(compare)summary.after(compare);
 }
 function update(i,requested){
   currentMetric=i;
   const series=annual(rows,prov,i,regional).sort((a,b)=>a[0]-b[0]),config=historyRanges(series);
   const choice=config.options.find(o=>o.id===requested)||config.options.find(o=>o.id===config.defaultId);
   currentRange=choice?.id??null;
   for(const [j,b] of [...switcher.children].entries())b.setAttribute('aria-pressed',String(j===i));
   ranges.replaceChildren();ranges.hidden=config.options.length<2;
   for(const option of config.options){if(config.options.length<2)break;const b=el('button',option.label);b.type='button';b.setAttribute('aria-pressed',String(option.id===currentRange));b.addEventListener('click',()=>update(i,option.id));ranges.append(b)}
   headline.replaceChildren();view.replaceChildren();statsSection.replaceChildren();tableBody.replaceChildren();
   const latest=series.filter(r=>finite(r[1])).at(-1);
   if(compact&&latest)headline.append(el('span',latest[0]+' '+['estimated harvest','hunters','per 100 hunters','days per animal'][i]),el('strong',fmt(latest[1]),'hs-research-big'));
   else headline.append(el('span',full[i]),el('strong',latest?fmt(latest[1]):'Not reported','hs-research-big'),el('small',latest?latest[0]+' reported value':'No recorded values'));
   if(!choice){view.append(el('p','No reported values for this metric.','hs-history-empty'));coverage.textContent='No historical coverage';tableBody.append(el('p','No annual values.'));return}
   const selected=series.filter(r=>r[0]>=choice.start&&r[0]<=choice.end);
   const n=choice.count,span=choice.end-choice.start+1,dates=choice.start===choice.end?String(choice.end):choice.start+'–'+choice.end;
   if(n===1)view.append(el('p','One reported year. No historical trend can be inferred.','hs-history-empty'));
   else{const svg=chart(selected);if(svg){svg.setAttribute('aria-label',full[i]+' · '+dates+' · '+n+' reported years');view.append(svg)}}
   coverage.textContent=compact?dates+' · '+n+'/'+span+' years · Residents · GOS + LEH':dates+' · '+n+' / '+span+' calendar years reported';
   const stats=metrics(rows,prov,regional,choice.start,choice.end);
   if(prov==='BC')[stats[0],stats[1]]=[stats[1],stats[0]];
   statsSection.append(el(compact?'summary':'h4','Selected period · '+dates,'hs-history-subheading'));
   const tiles=el('div',null,'hs-research-resident-tiles hs-history-period-tiles');
   for(const [label,val,num] of stats){
    const name=({'Avg annual harvest':'Avg. annual harvest','Avg resident hunters':regional?'Avg. summed WMU hunters':'Avg. hunters','Animals / 100 hunters':'Harvest per 100 hunters','Hunter days / animal':'Hunter days per animal'})[label]||label;
    tile(tiles,name,val,num+'/'+span+' reported years',true);
   }
   statsSection.append(tiles);
   const t=el('table',null,'hs-research-exact-table');const th=el('thead'),tr=el('tr');tr.append(el('th','Year'),el('th',options[i]));th.append(tr);t.append(th);
   const tbody=el('tbody');const byYear=new Map(selected);for(let y=choice.end;y>=choice.start;y--){const row=el('tr');row.append(el('td',String(y)),el('td',fmt(byYear.get(y))));tbody.append(row)}t.append(tbody);tableBody.append(t);
 }
 options.forEach((s,i)=>{const b=el('button',s);b.type='button';b.addEventListener('click',()=>update(i,compact?currentRange:null));switcher.append(b)});
 update(currentMetric,currentRange);
 const details=el('details',null,'hs-research-more hs-history-disclosure');details.append(el('summary','Data & methodology'));
 if(compact){const note=body.querySelector(':scope > .hs-map-research-note');if(note)details.append(note)}
 const scope=prov==='BC'?(residency==='resident'?'Resident':'Non-resident')+' all-season '+(region||area==='all'?'reporting area':'WMU')+' estimates (general open season and LEH combined). Species-wide totals may include other classes or subspecies. Harvest per 100 hunters is a pooled harvest-to-hunter ratio, not individual success probability. Effort is pooled hunter days divided by harvest.':sheep?'Resident bighorn compulsory registrations; no success denominator is provided.':'Resident government harvest estimates; general and special licences combined.';
 details.append(el('p',scope+' Date ranges end at the latest reported year for the selected metric. Averages and ratios use reported observations only. Zero is a reported value; missing values are not estimated. Historical boundaries and reporting methods may differ.'));
 if(official)details.append(el('p','Official published '+(region?'regional':'provincial')+' figures; participation is recalculated at this reporting level.'));
 if(regional){const latest=regional.coverage.at(-1);details.append(el('p','Reported WMU totals, not a complete official region estimate. '+latest.year+': '+latest.harvestWMUs+' WMUs reported harvest; '+latest.hunterWMUs+' reported hunters. Hunters may be counted in multiple WMUs.'))}
 if(prov==='BC'&&rows.some(r=>finite(r[1])&&finite(r[2])&&(r[2]>r[1]||r[1]<10)))details.append(el('p','Some annual hunter estimates are small or harvest exceeds estimated hunters. Harvest per 100 hunters is not an individual success probability.'));
 const source=el('a',prov==='BC'?'BC government · Big Game Harvest Statistics':'Alberta government · Hunter harvest reports');source.href=d.source;source.target='_blank';source.rel='noopener noreferrer';details.append(source);body.append(details);
}
async function onOpen(node){
 if(!node.open||node.dataset.hsLoaded==='1'||node.dataset.hsLoading==='1')return;
 const body=node.querySelector('[data-hs-resident-body]');if(!body)return;
 const {hsProvince:prov,hsSpecies:s,hsArea:a}=node.dataset;node.dataset.hsLoading='1';body.textContent='Loading government harvest history…';
 try{const d=await get(prov,s);if(!node.isConnected)return;render(d,body,prov,a);node.dataset.hsLoaded='1'}catch(e){body.textContent='Historical data unavailable. Close and reopen to retry.'}finally{delete node.dataset.hsLoading}
}
if(typeof document!=='undefined')document.addEventListener('toggle',e=>{if(e.target.matches?.('.hs-resident-history:not(.hs-bc-extra-history)'))onOpen(e.target)},true);
// Secondary official datasets are loaded only when requested.
const extraCache=new Map();
function extraGet(url,check){
 if(!extraCache.has(url))extraCache.set(url,fetch(url).then(r=>{if(!r.ok)throw Error('Source unavailable');return r.json()}).then(d=>{if(!check(d))throw Error('Invalid source');return d}).catch(e=>{extraCache.delete(url);throw e}));
 return extraCache.get(url);
}
const LEH_URL='/species-map/data/bc-leh-single-wmu-1984-2023.json?v=bison-20261123a';
const CI_URL='/species-map/data/bc-recorded-harvests.json?v=roosevelt-audit-20261119b';
const subtypeCode={'Rocky Mountain Elk':['ELK',['Rocky Mountain']],'Roosevelt Elk':['ELK',['Roosevelt']],'Bighorn Sheep':['SHEE',['California Bighorn','Rocky Mtn Bighorn']],'Bighorn Mountain Sheep':['SHEE',['California Bighorn','Rocky Mtn Bighorn']],'Thinhorn Sheep':['SHEE',['Dall Sheep','Stone Sheep']],'Thinhorn Mountain Sheep':['SHEE',['Dall Sheep','Stone Sheep']],'Stone Sheep':['SHEE',['Stone Sheep']],'Dall Sheep':['SHEE',['Dall Sheep']]};
const ciCodes={...bcCodes,bison:'BISO',turkey:'TURK',wolverine:'WOLV'};
function extraMarkup(name,wmu){
 const area=bcArea(wmu);if(!area)return '';
 const label=String(name||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const code=species(name,bcCodes),ci=species(name,ciCodes);
 const panel=(type,title)=>'<details class="hs-resident-history hs-bc-extra-history" data-extra-type="'+type+'" data-extra-area="'+area+'" data-extra-species="'+label+'"><summary>'+title+'</summary><div data-hs-extra-body></div></details>';
 let html='';
 if(['MOOS','ELK','GOAT','CARI','SHEE','DEMU','DEWT'].includes(code))html+=panel('leh','LEH Harvest History');
 if(ci)html+=panel('ci','Recorded Harvests · LEH / GOS');
 if(code==='MOOS'&&area==='724')html+=panel('survey','Population Survey');
 if(code==='MOOS'&&['438','439'].includes(area))html+=panel('revelstoke','Revelstoke Population Survey · 2025');
 return html;
}
// Published population ranges and research-area means are deliberately
// independent of WMU harvest and compulsory-inspection records.
const inches=v=>finite(v)?v/25.4:null;
function inchClass(value){return String(value).replace(/\d+(?:\.\d+)?/g,n=>(Number(n)/25.4).toFixed(1)).replace(/_/g,'–');}
function populationNames(name){
 const n=String(name||'').toLowerCase().trim();
 if(n==='mule deer (black-tailed)'||n==='mule deer')return ['Mule Deer','Black-tailed Deer'];
 if(n==='black-tailed deer'||n==='black tailed deer')return ['Black-tailed Deer'];
 if(n.includes('elk'))return ['Elk'];
 if(n.includes('bighorn'))return ['Bighorn Sheep'];
 if(/thinhorn|stone|dall/.test(n))return ['Thinhorn Sheep'];
 if(n==='mountain sheep'||n==='sheep')return ['Bighorn Sheep','Thinhorn Sheep'];
 return ({moose:['Moose'],'mountain goat':['Mountain Goat'],goat:['Mountain Goat'],'white-tailed deer':['White-tailed Deer'],bison:['Bison']})[n]||[];
}
function populationMarkup(name,region,wmu){
 const names=populationNames(name);
 if(!names.length)return '';
 const scope=/^(?:[1-6]|7[AB]|8)$/.test(region||'')?region:'all';
 const label=String(name||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const panel=(kind,title)=>'<details class="hs-resident-history hs-bc-extra-history" data-extra-type="'+kind+'" data-extra-area="'+scope+'" data-extra-species="'+label+'"><summary>'+title+'</summary><div data-hs-extra-body></div></details>';
 let html=panel('population','Population Estimates · '+(scope==='all'?'BC':'Region '+scope)+' (2022)');
 if(/thinhorn|stone/i.test(name)&&['6','7B','all'].includes(scope))html+=panel('stone','Historical Stone Sheep Horn Research');
 return html;
}
function lehRows(data,name,wmu){
 const code=species(name,bcCodes),key=bcArea(wmu);if(!code||!key)return [];
 const mu=key[0]+'-'+Number(key.slice(1));
 return Object.entries(data.species?.[code]?.[mu]||{}).map(([year,row])=>[Number(year),row[0],row[1],null]).filter(r=>Number.isInteger(r[0])&&r[0]>=1984&&r[0]<=2024&&finite(r[1])&&r[1]>0&&finite(r[2])&&r[2]<=r[1]).sort((a,b)=>a[0]-b[0]);
}
function inspectionRows(data,name,wmu){
 const key=bcArea(wmu);if(!key)return [];
 const mu=key[0]+'-'+Number(key.slice(1)),mapped=subtypeCode[name],code=mapped?.[0]||species(name,ciCodes);
 const result=new Map();
 for(const [sp,sub,unit,year,mode,n] of data.rows||[]){
  if(sp!==code||unit!==mu||(mapped&&!mapped[1].includes(sub))||!['leh','gos'].includes(mode)||!Number.isInteger(n)||n<=0||!/^20\d{2}\/\d{2}$/.test(year))continue;
  if(!result.has(year))result.set(year,{leh:null,gos:null});
  const r=result.get(year);r[mode]=(r[mode]??0)+n;
 }
 return [...result].sort((a,b)=>a[0].localeCompare(b[0])).map(([year,v])=>[year,v.leh,v.gos]);
}
async function openExtra(node){
 if(!node.open||node.dataset.hsLoaded==='1'||node.dataset.hsLoading==='1')return;
 node.dataset.hsLoading='1';
 const target=node.querySelector('[data-hs-extra-body]'),{extraType:type,extraArea:a,extraSpecies:name}=node.dataset;
 const mu=a[0]+'-'+Number(a.slice(1));
 const el=(tag,t,cls)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;if(cls)n.className=cls;return n};
 const text=t=>target.append(el('p',t,'trophy-caption'));
 const link=(title,url)=>{const a=el('a',title);a.href=url;a.target='_blank';a.rel='noopener noreferrer';target.append(a)};
 const tiles=el('div',null,'hs-research-resident-tiles');
 const tile=(label,v,detail,digits=1)=>{const t=el('div',null,'hs-research-tile');t.append(el('span',label),el('strong',finite(v)?v.toLocaleString('en-CA',{maximumFractionDigits:digits}):'—'),el('small',detail));tiles.append(t)};
 target.textContent='Loading government records…';
 try{
 if(type==='leh'){
  const d=await extraGet(LEH_URL,d=>d?.meta?.publisher==='Government of British Columbia'&&d?.meta?.first_year===1984&&d?.species?.MOOS);
  const rows=lehRows(d,name,mu);if(!node.isConnected)return;target.replaceChildren();
  if(!rows.length){text('No verified LEH survey estimates for this reported WMU and species category.');}
  else{
   const recent=rows.filter(r=>r[0]>=2015&&r[0]<=2024),all=totals(rows);
   target.append(el('p','WMU '+mu+' · '+all.first+'–'+all.last,'hs-research-meta'));
   tile('Total Harvest',all.harvest,all.years+' reported years');
   if(recent.length){const kill=recent.reduce((n,r)=>n+r[2],0),hunters=recent.reduce((n,r)=>n+r[1],0);
    tile('10-Year Avg. Harvest',kill/recent.length,recent.length+'/10 reported years');
    tile('Harvest per 100 Hunters',100*kill/hunters,'Estimated hunt-code participation');
    tile('10-Year Avg. Hunters',hunters/recent.length,recent.length+'/10 reported years');}
   target.append(tiles);
   if(['ELK','SHEE','DEMU'].includes(species(name,bcCodes)))text('Source species category combines subspecies; this is not a subspecies-specific series.');
   const c=chart(rows.map(r=>[r[0],r[2]]));if(c){c.setAttribute('aria-label','Estimated LEH harvest by reported hunt year');target.append(c)}
   const table=el('details',null,'hs-research-more');table.append(el('summary','Annual values'));const t=el('table',null,'hs-research-exact-table');const head=el('tr');for(const label of ['Year','Hunters','Harvest'])head.append(el('th',label));t.append(head);
   for(const r of [...rows].reverse()){const tr=el('tr');tr.append(el('td',String(r[0])),el('td',fmt(r[1])),el('td',fmt(r[2])));t.append(tr)}table.append(t);target.append(table);
  }
  text('Published LEH survey estimates grouped by reported WMU and hunt code. Hunter participation may count an individual more than once. Historical hunt areas may differ; multi-WMU attribution is not guaranteed. Do not subtract these estimates from combined harvest to infer GOS.');
  link('BC government · LEH Survey Estimates','https://catalogue.data.gov.bc.ca/dataset/limited-entry-hunting-survey-estimates-1984-to-2023');
 }else if(type==='ci'){
  const d=await extraGet(CI_URL,d=>d?.meta?.sha256==='7b2c0eda9da6ac11baeda2989852d4746703ca85893fd320f2e07b9ddbc20514'&&Array.isArray(d.rows));
  const rows=inspectionRows(d,name,mu);if(!node.isConnected)return;target.replaceChildren();
  if(!rows.length)text('No matching hunt-type inspection records for this WMU. This does not establish zero harvest.');
  else{
   const t=el('table',null,'hs-research-exact-table');const header=el('tr');for(const label of ['Licence year','LEH','GOS'])header.append(el('th',label));t.append(header);
   for(const [year,leh,gos] of rows){const tr=el('tr');tr.append(el('td',year),el('td',fmt(leh)),el('td',fmt(gos)));t.append(tr)}target.append(t);
  }
  text('Recorded WILD compulsory inspections with an explicit hunt-type flag; all residencies. Missing counts are not zeros. These records overlap the trophy archive and are not added to total harvest. No hunter-success denominator is available.');
  if(name==='Mule Deer (Black-tailed)')text('The source does not distinguish black-tailed deer within mule deer.');
  link('BC government · Compulsory Inspection','https://catalogue.data.gov.bc.ca/dataset/compulsory-inspection-data-1900-to-2023-24');
 }else if(type==='population'){
  const d=await extraGet('/public-harvest-history/bc/population-2022.json',d=>d?.schema===1&&d.year===2022&&d.series?.Moose);
  if(!node.isConnected)return;target.replaceChildren();
  const scopes=a==='all'?['all']:[a,'all'];
  for(const n of populationNames(name)){
   for(const scope of scopes){
    const r=d.series[n]?.[scope];if(!r)continue;
    const box=el('div',null,'hs-research-tile');
    box.append(el('span',n+' · '+(scope==='all'?'British Columbia':'Region '+scope)),el('strong',fmt(r[0])+(r[0]===r[1]?'':'–'+fmt(r[1]))),el('small','2022 estimate'+(r[2]?' · '+r[2]+' vs. 2017':'')));
    tiles.append(box);
   }
   text(d.method?.[n]||'Published population estimate.');
  }
  target.append(tiles);
  text('Regional and provincial estimates, not the selected WMU population. Published ranges are independent, not additive. Elk includes both subspecies; thinhorn includes Stone and Dall sheep; estimates retain the original species categories and coverage. This is a dated 2022 snapshot, not a current census.');
  link('BC government · 2022 Large Ungulate Abundance',d.source);
 }else if(type==='stone'){
  const d=await extraGet('/public-harvest-history/bc/stone-sheep-study.json',d=>d?.schema===1&&d.age?.Skeena&&d.age?.Peace);
  if(!node.isConnected)return;target.replaceChildren();
  text(d.study);
  const regions=a==='6'?['Skeena']:a==='7B'?['Peace']:['Skeena','Peace'];
  const table=(title,labels,rows)=>{
   const details=el('details',null,'hs-research-more');details.append(el('summary',title));
   const t=el('table',null,'hs-research-exact-table'),h=el('tr');for(const l of labels)h.append(el('th',l));t.append(h);
   for(const row of rows){const tr=el('tr');for(const v of row)tr.append(el('td',typeof v==='number'?fmt(v):v==null?'—':String(v)));t.append(tr)}
   details.append(t);target.append(details);
  };
  for(const r of regions){
   target.append(el('p',r+' historical study area','hs-research-meta'));
   const rows=d.age[r]||[];
   const c=chart(rows.map(x=>[x[0],inches(x[1])]));if(c){c.setAttribute('aria-label','Historical mean horn length in inches by ram age');target.append(c)}
   text('Mean horn length by ram age (inches; converted from mm).');
   table('Age, horn length and circumference',['Age','Length (in)','SE (in)','Circ. (in)','SE (in)'],rows.map(x=>[x[0],...x.slice(1).map(inches)]));
   table('Birth cohort and age-class horn length',['Cohort','Age class','Mean (in)','SE (in)'],(d.cohort[r]||[]).map(x=>[x[0],x[1],...x.slice(2).map(inches)]));
   table('Early horn growth by birth cohort',['Cohort','Mean (in)','SE (in)'],(d.growth[r]||[]).map(x=>[x[0],...x.slice(1).map(inches)]));
   table('Historical hunters and study area',['Year','Hunters','Area (km²)'],d.hunters[r]||[]);
   table('Early growth class and harvest age',['Growth class (in)','Mean age','SE'],(d.earlyAge[r]||[]).map(x=>[inchClass(x[0]),...x.slice(1)]));
  }
  text('These are figure-level averages with standard errors, not individual trophies. No WMU-specific sample size or contemporary prediction is inferred.');
  link('Dryad · original research figures',d.source);link('Research paper',d.paper);
 }else if(type==='revelstoke'){
  const d=await extraGet('/species-map/data/moose-revelstoke-2025-context.geojson',d=>d?.features?.length===1&&d.features[0].properties?.wmu==='4-38 and 4-39');
  const p=d.features[0].properties;if(!node.isConnected)return;target.replaceChildren();
  tile('Survey-area population estimate',p.estimate,'2025 · 4-38 and 4-39 reference');target.append(tiles);
  text(p.method+'. '+p.boundary+'. Not an estimate for either individual WMU.');link('BC government · Revelstoke survey project',d.source);
 }else{
  const d=await extraGet('/species-map/data/moose-724-survey-context.geojson',d=>d?.features?.length===1&&d.features[0].properties?.wmu==='7-24');
  const p=d.features[0].properties;if(!node.isConnected)return;target.replaceChildren();
  tile('Estimated Population',p.estimate,'Standard error ±'+fmt(p.estimate_standard_error));
  tile('Estimated Density',p.estimated_density_per_km2,'Animals/km² · SE ±'+p.density_standard_error,2);
  tile('Survey Area',p.survey_area_km2,'km²');target.append(tiles);
  text('Survey '+p.survey_year+'; estimates apply to the surveyed area only, not to other WMUs or current population.');
  link('Population survey report',d.source);
 }
 node.dataset.hsLoaded='1';
 }catch(e){if(node.isConnected)target.textContent='Research source unavailable. Close and reopen to retry.'}
 finally{delete node.dataset.hsLoading}
}
if(typeof document!=='undefined')document.addEventListener('toggle',e=>{if(e.target.matches?.('.hs-bc-extra-history'))openExtra(e.target)},true);
const api={historyRanges,chart,bcArea,abArea,bcKey,abKey,metrics,annual,bcMarkup,mountAB,mapMarkup,aggregateBCRegion,mapComparison,resolveSeries,totals,extraMarkup,inches,inchClass,populationNames,populationMarkup,lehRows,inspectionRows};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof window!=='undefined')window.HSPublicHarvest=api;
})();
