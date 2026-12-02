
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
function markup(province,key){if(!key)return '';return '<details class="hs-resident-history" data-hs-province="'+province+'" data-hs-species="'+key[0]+'" data-hs-area="'+key[1]+'" style="margin:12px 0;padding:12px;border:1px solid var(--border);border-radius:10px;background:var(--bg-secondary)"><summary style="font-weight:650;cursor:pointer;color:var(--text-primary);font-size:14px">Resident WMU harvest &amp; hunting effort</summary><div data-hs-resident-body style="font-size:13px;color:var(--text-secondary);line-height:1.5"></div></details>'}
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
 const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 360 135');svg.setAttribute('role','img');svg.setAttribute('aria-label','Annual reported history; missing values are gaps');svg.style.cssText='width:100%;height:auto;display:block';
 const first=series[0][0],last=series[series.length-1][0],max=Math.max(1,...valid.map(r=>r[1])),x=y=>35+315*(y-first)/Math.max(1,last-first),y=v=>107-90*v/max;
 function n(tag,attrs,txt){const a=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))a.setAttribute(k,String(v));if(txt!=null)a.textContent=txt;svg.append(a);return a}
 for(const v of [0,max/2,max]){n('line',{x1:35,x2:350,y1:y(v),y2:y(v),stroke:'currentColor','stroke-opacity':'.18'});n('text',{x:31,y:y(v)+3,'text-anchor':'end',fill:'currentColor','font-size':9},fmt(v))}
 for(const yr of [...new Set([first,Math.round((first+last)/2),last])])n('text',{x:x(yr),y:124,'text-anchor':yr===first?'start':yr===last?'end':'middle',fill:'currentColor','font-size':10},yr);
 let prev=null;
 for(const [yr,v] of series){if(!finite(v)){prev=null;continue}if(prev&&yr===prev[0]+1)n('line',{x1:x(prev[0]),y1:y(prev[1]),x2:x(yr),y2:y(v),stroke:'#7bb28a','stroke-width':2});const dot=n('circle',{cx:x(yr),cy:y(v),r:2.2,fill:'#7bb28a'});const title=document.createElementNS(ns,'title');title.textContent=yr+': '+fmt(v);dot.append(title);prev=[yr,v]}
 return svg;
}
function render(d,body,prov,area){
 const rows=d.areas[area];const el=(tag,t)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;return n};
 body.replaceChildren();
 if(!rows?.length){body.append(el('p','No exact reported resident WMU match. Missing data is not zero.'));return}
 const sheep=prov==='AB'&&d.species==='bighorn-sheep';
 const scope=prov==='BC'?'Resident all-season WMU totals (general open season and LEH combined). Species-wide totals may include other classes or subspecies.':sheep?'Resident bighorn sheep compulsory registrations; all resident harvest in the reported WMU. No success denominator is provided.':'Resident harvest estimates from government annual reports; general and special licences combined.';
 body.append(el('p',(prov==='BC'?'WMU '+area[0]+'-'+Number(area.slice(1)):'Reported WMU '+area.replaceAll('/',', '))+' · '+rows[0][0]+'–'+rows.at(-1)[0]+'. '+scope+' This is not a draw-zone success probability.'));
 const tiles=el('div');tiles.style.cssText='display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px;margin:8px 0';
 for(const [label,val,n] of metrics(rows,prov).filter(a=>a[1]!==null)){const t=el('div');t.style.cssText='border:1px solid var(--border);padding:9px;border-radius:7px;font-size:12px';const strong=el('strong',fmt(val));strong.style.cssText='display:block;font-size:18px;color:var(--text-primary);font-variant-numeric:tabular-nums';t.append(el('span',label),strong,el('span',n+'/10 reported years'));tiles.append(t)}body.append(el('p','10-year reporting window · '+(prov==='BC'?'2015–2024':'2016–2025')),tiles);
 const options=prov==='BC'?['Estimated harvest','Estimated resident hunters','Animals / 100 hunters','Hunter days / animal']:sheep?['Registered harvest']:['Estimated harvest','Reported hunter success (%)'];
 const select=el('select');select.setAttribute('aria-label','History metric');select.style.cssText='display:block;min-height:40px;width:100%;max-width:280px;margin:8px 0;background:var(--bg-primary);color:var(--text-primary);border:1px solid var(--border);border-radius:6px';
 options.forEach((s,i)=>{const o=el('option',s);o.value=String(i);select.append(o)});body.append(select);
 const view=el('div');body.append(view);
 const update=()=>{const series=annual(rows,prov,Number(select.value));view.replaceChildren();const svg=chart(series);if(svg)view.append(svg);else view.append(el('p','No reported values for this metric.'));
  const table=el('details');table.append(el('summary','Annual values · '+options[Number(select.value)]));const t=el('table');t.style.cssText='width:100%;font-size:12px';for(const [yr,v] of [...series].reverse()){const tr=el('tr');tr.append(el('td',String(yr)),el('td',fmt(v)));t.append(tr)}table.append(t);view.append(table)};
 select.addEventListener('change',update);update();
 const source=el('a',prov==='BC'?'Government of British Columbia · Big Game Harvest Statistics':'Government of Alberta · Hunter harvest reports');source.href=d.source;source.target='_blank';source.rel='noopener noreferrer';body.append(source);
 body.append(el('p',prov==='BC'?'Animals per 100 hunters is a pooled harvest-to-hunter ratio, not the percentage of individual successful hunters. Effort is pooled hunter days divided by harvest. Missing values remain missing.':'Estimates and registration counts are kept distinct. Historical reporting coverage varies; no missing years are estimated.'));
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
