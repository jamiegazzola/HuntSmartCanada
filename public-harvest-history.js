
/* Public resident WMU context. Separate from draw success, and lazily fetched per species. */
(function(){
'use strict';
const bcCodes={'black bear':'BEAB','grizzly bear':'BEAG','bobcat':'BOBC','caribou':'CARI','cougar':'COUG','mule deer':'DEMU','black-tailed deer':'DEMU','black tailed deer':'DEMU','white-tailed deer':'DEWT','white tailed deer':'DEWT','whitetail deer':'DEWT','elk':'ELK','roosevelt elk':'ELK','rocky mountain elk':'ELK','rocky elk':'ELK','mountain goat':'GOAT','goat':'GOAT','lynx':'LYNX','moose':'MOOS','mountain sheep':'SHEE','bighorn sheep':'SHEE','stone sheep':'SHEE',"stone's sheep":'SHEE','thinhorn sheep':'SHEE','dall sheep':'SHEE',"dall's sheep":'SHEE','sheep':'SHEE','wolf':'WOLF'};
const abCodes={'elk':'elk','moose':'moose','mule deer':'mule-deer','white-tailed deer':'white-tailed-deer','white tailed deer':'white-tailed-deer','whitetail deer':'white-tailed-deer','black bear':'black-bear','sheep':'bighorn-sheep','bighorn sheep':'bighorn-sheep','antelope':'pronghorn','pronghorn':'pronghorn'};
function species(v,map){return map[String(v??'').trim().toLowerCase()]??null}
function bcArea(v){const m=String(v??'').trim().match(/^([1-8])\s*-\s*(\d{1,2})[*+]*$/);return m&&Number(m[2])>0&&Number(m[2])<99?m[1]+m[2].padStart(2,'0'):null}
function abArea(v){const parts=String(v??'').trim().split(/\s*[/,]\s*/);return parts.every(p=>/^\d{3}[A-Z]?$/.test(p))?[...new Set(parts)].sort().join('/'):null}
function bcKey(r){const s=species(r.Species,bcCodes),a=bcArea(r.MU);return s&&a?[s,a]:null}
function abKey(c){const s=species(c.species,abCodes),a=abArea(c.wmu);return s&&a?[s,a]:null}
function markup(province,key){if(!key)return '';return '<details class="hs-resident-history" data-hs-province="'+province+'" data-hs-species="'+key[0]+'" data-hs-area="'+key[1]+'"><summary>Resident WMU harvest &amp; hunting effort</summary><div data-hs-resident-body></div></details>'}
function bcMarkup(r){return markup('BC',bcKey(r))}
function mountAB(panel,c){const key=abKey(c);if(!key||panel.querySelector('.hs-resident-history'))return;const wrapper=document.createElement('div');wrapper.innerHTML=markup('AB',key);panel.append(wrapper.firstElementChild)}
const finite=v=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
const fmt=v=>finite(v)?v.toLocaleString('en-CA',{maximumFractionDigits:1}):'—';
function metrics(rows,prov){
 const end=prov==='BC'?2024:2025, recent=rows.filter(r=>r[0]>=end-9&&r[0]<=end);
 function avg(i){const a=recent.filter(r=>finite(r[i]));return [a.length?a.reduce((s,r)=>s+r[i],0)/a.length:null,a.length]}
 function ratio(num,den,factor){const a=recent.filter(r=>finite(r[num])&&finite(r[den])),s=a.reduce((t,r)=>t+r[den],0);return [s>0?factor*a.reduce((t,r)=>t+r[num],0)/s:null,a.length]}
 return prov==='BC'?[['Avg resident hunters',...avg(1)],['Avg annual harvest',...avg(2)],['Animals / 100 hunters',...ratio(2,1,100)],['Hunter days / animal',...ratio(3,2,1)]]:[['Avg annual harvest',...avg(1)],['Mean annual reported success (%)',...avg(2)]];
}
function annual(rows,prov,metric){return rows.map(r=>[r[0],prov==='AB'?(metric===0?r[1]:r[2]):metric===0?r[2]:metric===1?r[1]:metric===2?(finite(r[1])&&r[1]>0&&finite(r[2])?100*r[2]/r[1]:null):finite(r[2])&&r[2]>0&&finite(r[3])?r[3]/r[2]:null])}
const cache=new Map();
function get(prov,s){
 const k=prov+'|'+s;
 if(!cache.has(k))cache.set(k,fetch('/public-harvest-history/'+prov.toLowerCase()+'/'+s+'.json').then(r=>{if(!r.ok)throw Error('History unavailable');return r.json()}).then(d=>{if(d.schema!==1||d.species!==s||!d.areas)throw Error('Invalid history');return d}).catch(e=>{cache.delete(k);throw e}));
 return cache.get(k);
}
function chart(series){
 const valid=series.filter(r=>finite(r[1]));if(!valid.length)return null;
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 360 138');svg.setAttribute('class','hs-research-chart');svg.setAttribute('role','img');svg.setAttribute('aria-label','Annual reported history; missing values are gaps');
 const first=series[0][0],last=series[series.length-1][0],max=Math.max(1,...valid.map(r=>r[1])),x=y=>35+315*(y-first)/Math.max(1,last-first),y=v=>108-90*v/max;
 function n(tag,attrs,txt){const a=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))a.setAttribute(k,String(v));if(txt!=null)a.textContent=txt;svg.append(a);return a}
 for(const v of [0,max/2,max]){n('line',{x1:35,x2:350,y1:y(v),y2:y(v),stroke:'currentColor','stroke-opacity':'.15'});n('text',{x:30,y:y(v)+3,'text-anchor':'end',fill:'currentColor','font-size':9},fmt(v))}
 for(const yr of [...new Set([first,Math.round(first+(last-first)/3),Math.round(first+2*(last-first)/3),last])])n('text',{x:x(yr),y:126,'text-anchor':yr===first?'start':yr===last?'end':'middle',fill:'currentColor','font-size':9},yr);
 const runs=[];let run=[];
 for(const row of series){if(!finite(row[1])||(run.length&&row[0]!==run.at(-1)[0]+1)){if(run.length)runs.push(run);run=[]}if(finite(row[1]))run.push(row)}
 if(run.length)runs.push(run);
 for(const r of runs){
   if(r.length>1){const line=r.map(([yr,v])=>x(yr)+','+y(v)).join(' ');n('polygon',{points:x(r[0][0])+',108 '+line+' '+x(r.at(-1)[0])+',108',fill:'#7bb28a','fill-opacity':'.15'});n('polyline',{points:line,fill:'none',stroke:'#86be99','stroke-width':1.8,'stroke-linejoin':'round','stroke-linecap':'round'})}
   for(const [yr,v] of r){const dot=n('circle',{cx:x(yr),cy:y(v),r:r.length===1?2.4:1.35,fill:'#86be99'});const title=document.createElementNS(ns,'title');title.textContent=yr+': '+fmt(v);dot.append(title)}
 }
 return svg;
}
function render(d,body,prov,area){
 const rows=d.areas[area];const el=(tag,t,cls)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;if(cls)n.className=cls;return n};
 body.replaceChildren();
 if(!rows?.length){body.append(el('p','No exact reported resident WMU match.'));return}
 const sheep=prov==='AB'&&d.species==='bighorn-sheep';
 const place=prov==='BC'?'WMU '+area[0]+'-'+Number(area.slice(1)):'WMU '+area.replaceAll('/',', ');
 const window=prov==='BC'?'2015–2024':'2016–2025';
 body.append(el('p',place+' · '+window+' averages','hs-research-meta'));
 const tiles=el('div',null,'hs-research-resident-tiles'),stats=metrics(rows,prov);
 if(prov==='BC')[stats[0],stats[1]]=[stats[1],stats[0]];
 for(const [label,val,n] of stats.filter(a=>a[1]!==null)){
   const name=({'Avg annual harvest':'Annual harvest','Avg resident hunters':'Resident hunters','Animals / 100 hunters':'Harvest per 100 hunters','Hunter days / animal':'Hunter days per animal'})[label]||label;
   const t=el('div',null,'hs-research-tile');t.append(el('span',name),el('strong',fmt(val)),el('small',n+'/10 reported years'));tiles.append(t)
 }body.append(tiles);
 const options=prov==='BC'?['Harvest','Hunters','Harvest rate','Effort']:sheep?['Registered harvest']:['Harvest','Success rate'];
 const header=el('div',null,'hs-research-chart-head');header.append(el('h4','Historical trend'),el('span',rows[0][0]+'–'+rows.at(-1)[0]));body.append(header);
 const switcher=el('div',null,'hs-research-segments');switcher.setAttribute('role','group');switcher.setAttribute('aria-label','History metric');
 const view=el('div');
 const full=prov==='BC'?['Estimated harvest','Estimated resident hunters','Animals / 100 hunters','Hunter days / animal']:sheep?['Registered harvest']:['Estimated harvest','Reported hunter success (%)'];
 const update=i=>{
   for(const [j,b] of [...switcher.children].entries())b.setAttribute('aria-pressed',String(j===i));
   const series=annual(rows,prov,i);view.replaceChildren();const svg=chart(series);if(svg){svg.setAttribute('aria-label',full[i]+' by year');view.append(svg);const tip=el('div',null,'hs-research-chart-tip');tip.setAttribute('aria-live','polite');view.append(tip);svg.setAttribute('tabindex','0');let cursor=series.length-1;const show=j=>{cursor=Math.max(0,Math.min(series.length-1,j));const [yr,v]=series[cursor];tip.textContent=yr+' · '+fmt(v)};svg.addEventListener('pointermove',e=>{const rect=svg.getBoundingClientRect();const year=series[0][0]+((e.clientX-rect.left)/rect.width*360-35)/315*(series.at(-1)[0]-series[0][0]);let j=0;for(let k=1;k<series.length;k++)if(Math.abs(series[k][0]-year)<Math.abs(series[j][0]-year))j=k;show(j)});svg.addEventListener('keydown',e=>{if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();show(cursor+(e.key==='ArrowLeft'?-1:1))}})}else view.append(el('p','No reported values for this metric.'));
   const table=el('details',null,'hs-research-more');table.append(el('summary','Annual values'));table.addEventListener('toggle',()=>{if(!table.open||table.dataset.built)return;
   const t=el('table');t.className='hs-research-exact-table';for(const [yr,v] of [...series].reverse()){const tr=el('tr');tr.append(el('td',String(yr)),el('td',fmt(v)));t.append(tr)}table.append(t);table.dataset.built='1'});view.append(table)
 };
 options.forEach((s,i)=>{const b=el('button',s);b.type='button';b.addEventListener('click',()=>update(i));switcher.append(b)});
 if(options.length>1)body.append(switcher);body.append(view);update(0);
 const footer=el('div',null,'hs-research-chart-head');footer.append(el('span',rows.length+' reported years'));body.append(footer);
 const details=el('details',null,'hs-research-more');details.append(el('summary','Data & methodology'));
 const scope=prov==='BC'?'Resident all-season WMU estimates (general open season and LEH combined). Species-wide totals may include other classes or subspecies. Harvest per 100 hunters is a pooled harvest-to-hunter ratio, not individual success probability. Effort is pooled hunter days divided by harvest.':sheep?'Resident bighorn compulsory registrations; no success denominator is provided.':'Resident government harvest estimates; general and special licences combined.';
 details.append(el('p',scope+' Missing years are not estimated.'));
 const source=el('a',prov==='BC'?'BC government · Big Game Harvest Statistics':'Alberta government · Hunter harvest reports');source.href=d.source;source.target='_blank';source.rel='noopener noreferrer';details.append(source);body.append(details);
}
async function onOpen(node){
 if(!node.open||node.dataset.hsLoaded==='1'||node.dataset.hsLoading==='1')return;
 const body=node.querySelector('[data-hs-resident-body]');if(!body)return;
 const {hsProvince:prov,hsSpecies:s,hsArea:a}=node.dataset;node.dataset.hsLoading='1';body.textContent='Loading government harvest history…';
 try{const d=await get(prov,s);if(!node.isConnected)return;render(d,body,prov,a);node.dataset.hsLoaded='1'}catch(e){body.textContent='Historical data unavailable. Close and reopen to retry.'}finally{delete node.dataset.hsLoading}
}
if(typeof document!=='undefined')document.addEventListener('toggle',e=>{if(e.target.matches?.('.hs-resident-history'))onOpen(e.target)},true);
const api={chart,bcArea,abArea,bcKey,abKey,metrics,annual,bcMarkup,mountAB};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof window!=='undefined')window.HSPublicHarvest=api;
})();
