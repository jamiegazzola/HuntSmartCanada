/* BC trophy ranking: comparable male WMU inspection records, never regional substitutes. */
(function(root){
'use strict';
const SPECIES={
 'Moose':[['tipSpreadIn','Antler spread','in'],['combinedAntlerPoints','Total antler points','pts'],['ageYears','Age','yr']],
 'Bighorn Sheep':[['ageYears','Ram age','yr']],
 'Thinhorn Sheep':[['ageYears','Ram age','yr']],
 'Mountain Goat':[['ageYears','Billy age','yr']],
 'Rocky Mountain Elk':[['combinedAntlerPoints','Total antler points','pts'],['ageYears','Bull age','yr']],
 'Roosevelt Elk':[['combinedAntlerPoints','Total antler points','pts'],['ageYears','Bull age','yr']],
 'Caribou':[['combinedAntlerPoints','Total antler points','pts'],['ageYears','Bull age','yr'],['tipSpreadIn','Antler spread','in']]
};
const METHODS=[['p90','Top 10%',50],['p75','Top 25%',20],['mean','Average',1],['max','Largest recorded',1]];
const finite=Number.isFinite;
const wmu=r=>{const m=String(r.MU||'').trim().match(/^([1-8])-0*(\d{1,2})$/);return m?m[1]+'-'+Number(m[2]):null};
function eligible(r){
 const c=String(r.Class||'');
 if(!SPECIES[r.Species]||!wmu(r))return false;
 if(r.Species==='Mountain Goat')return /\badult\b/i.test(c);
 if(/sheep/i.test(r.Species))return /\bram\b|\bcurl\b/i.test(c)&&!/ewe|lamb/i.test(c);
 return /\bbull\b/i.test(c)&&!/antlerless|calf|cow/i.test(c);
}
function score(index,row,key,method){
 if(!eligible(row))return null;
 const m=index?.species?.[row.Species]?.metrics?.[key]?.units?.[wmu(row)];
 const min=METHODS.find(x=>x[0]===method)?.[2];
 return m&&min&&m.n>=min&&finite(m[method])?m:null;
}
function counts(index,rows,key,method){return rows.reduce((n,r)=>n+(score(index,r,key,method)?1:0),0)}
function choices(index,species){
 const m=index?.species?.[species]?.metrics||{};
 return (SPECIES[species]||[]).filter(([key])=>m[key]?.coverage?.max>0)
}
function methods(index,species,key){
 const c=index?.species?.[species]?.metrics?.[key]?.coverage;
 return METHODS.filter(([id])=>c?.[id]>0)
}
function defaultMethod(index,species,key){
 const available=methods(index,species,key);
 return ['mean','max','p90','p75'].find(id=>available.some(m=>m[0]===id))||null
}
function compare(index,key,method,a,b){
 const x=score(index,a,key,method),y=score(index,b,key,method);
 if(!x||!y)return x?-1:y?1:0;
 return y[method]-x[method]||y.n-x.n||String(a.Code).localeCompare(String(b.Code))
}
const fmt=(v,unit)=>Number(v.toFixed(1)).toLocaleString('en-CA')+(unit==='in'?'″':' '+unit);
const api={SPECIES,METHODS,wmu,eligible,score,counts,choices,methods,defaultMethod,compare,fmt};
if(typeof module!=='undefined'&&module.exports){module.exports=api;return}
let index=null,loading=null,failed=false,species=null,key=null,method=null,enabled=false;
function load(){
 if(index||loading)return;
 loading=fetch('/trophy-rankings.json?v=2',{credentials:'omit'}).then(r=>{if(!r.ok)throw Error('Ranking index unavailable');return r.json()}).then(d=>{if(d.version!==2||!d.species)throw Error('Invalid ranking index');index=d;failed=false}).catch(()=>{failed=true}).finally(()=>{loading=null;if(typeof applyFilters==='function')applyFilters()});
}
function sync(selected,mode,rows){
 const button=document.getElementById('sortTrophyBtn'),panel=document.getElementById('bcTrophySortControls');
 if(!button||!panel)return mode==='trophy'?'odds':mode;
 const next=selected.size===1?[...selected][0]:null;
 if(next!==species){species=next;key=null;method=null;failed=false}
 const supported=!!SPECIES[species];
 if(supported&&!index&&!loading&&!failed)load();
 const options=choices(index,species);
 enabled=options.length>0;
 button.hidden=!supported||!!index&&!enabled;
 button.disabled=!enabled;
 button.title=failed?'Trophy rankings could not load. Change species to retry.':!enabled?'Loading available trophy rankings':'Rank comparable WMU inspection records';
 if(!enabled&&mode==='trophy')mode='odds';
 if(enabled&&!options.some(o=>o[0]===key)){key=options[0][0];method=null}
 const available=methods(index,species,key);
 if(!available.some(o=>o[0]===method))method=defaultMethod(index,species,key);
 panel.hidden=mode!=='trophy';
 if(mode==='trophy'){
  const m=index.species[species].metrics[key],measurement=document.getElementById('bcTrophyMeasure'),stat=document.getElementById('bcTrophyStatistic'),note=document.getElementById('bcTrophyCoverage');
  measurement.replaceChildren(...options.map(([k,label])=>new Option(label,k)));measurement.value=key;measurement.hidden=options.length<2;
  stat.replaceChildren(...available.map(([k,label])=>new Option(label+' · '+options.find(o=>o[0]===key)[1].toLowerCase(),k)));stat.value=method;
  const n=counts(index,rows,key,method);
  note.textContent=n+' of '+rows.length+' ranked · Highest to lowest · No data last · Historical male WMU inspections · '+m.start+'–'+m.end+(method==='max'?' · Observed maximum, not typical trophy size':'')+(key==='tipSpreadIn'?' · Provisional inch conversion':'');
 }
 for(const [id,value] of [['sortOddsBtn','odds'],['sortSuccessBtn','success'],['sortSeasonBtn','season'],['sortTrophyBtn','trophy']]){
  const b=document.getElementById(id);if(b){b.classList.toggle('active',mode===value);b.setAttribute('aria-pressed',String(mode===value))}
 }
 return mode
}
function setMetric(v){if(choices(index,species).some(o=>o[0]===v)){key=v;method=defaultMethod(index,species,key);applyFilters()}}
function setMethod(v){if(methods(index,species,key).some(o=>o[0]===v)){method=v;applyFilters()}}
function card(row){
 const m=score(index,row,key,method),def=choices(index,species).find(o=>o[0]===key),label=METHODS.find(o=>o[0]===method)?.[1];
 if(!m)return '<div class="hs-trophy-rank-row hs-trophy-rank-unavailable">Trophy ranking unavailable · '+(eligible(row)?(method==='p90'||method==='p75'?'Not enough records for percentile':'No recorded measurements'):'Hunt class not comparable')+'</div>';
 const period=m.first===m.last?m.first:m.first+'–'+m.last;
 return '<div class="hs-trophy-rank-row"><div><span>'+label+' · '+def[1]+'</span><strong>'+fmt(m[method],def[2])+'</strong></div><small>WMU '+wmu(row)+' · '+m.n.toLocaleString('en-CA')+' measured males · '+period+(m.n<20?' · Small sample':'')+(key==='tipSpreadIn'?' · Provisional units':'')+'</small></div>'
}
root.HSTrophySort={...api,sync,setMetric,setMethod,card,sort:rows=>rows.sort((a,b)=>compare(index,key,method,a,b))};
})(typeof window!=='undefined'?window:globalThis);
