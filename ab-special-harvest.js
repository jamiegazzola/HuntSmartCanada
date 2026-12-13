
/* Public government special-licence survey estimates. Never mix with resident-wide data. */
(function(){
'use strict';
const supported=new Set([10,11,12,13,14,15,16,18,19,27,28,29,32,33]);
function areaKey(v){
 const a=String(v??'').trim().split(/\s*[/,]\s*/);
 return a.length&&a.every(x=>/^\d{3}[A-Z]?$/.test(x))?[...new Set(a)].sort().join('/'):null;
}
function choiceArea(card,choice){
 const label=String(choice?.label??'');
 const m=label.match(/^\d{3}\s*-\s*WMU\s+(\d{3}[A-Z]?(?:\s*[/,]\s*\d{3}[A-Z]?)*)(.*)$/i);
 if(m){
  if(/^\s*(?:[/,&]|\band\b|\bto\b|\d)/i.test(m[2]))return null;
  return areaKey(m[1].toUpperCase());
 }
 if(/\bWMU\b/i.test(label))return null;
 return areaKey(card.wmu);
}
function match(rows,card,choice,code){
 if(!supported.has(code))return [];
 const area=choiceArea(card,choice);
 if(!area)return [];
 return rows.filter(r=>r[1]===code&&r[2]===area&&(
   r[3]===null||Boolean(choice&&String(choice.choice)===r[3]&&choice.years?.some(y=>Number(y.year)===r[0]))
 )).sort((a,b)=>a[0]-b[0]);
}
let pending=null;
function load(){
 if(!pending)pending=fetch('/ab-special-harvest.json').then(r=>{if(!r.ok)throw Error('Survey data unavailable');return r.json()}).then(d=>{if(d.schema!==1||!Array.isArray(d.rows))throw Error('Invalid survey data');return d}).catch(e=>{pending=null;throw e});
 return pending;
}
const fmt=n=>typeof n==='number'&&Number.isFinite(n)?n.toLocaleString('en-CA',{maximumFractionDigits:1}):'—';
function mount(panel,card,choices,code){
 if(!supported.has(code)||panel.querySelector('.hs-ab-special-survey'))return;
 const el=(tag,txt,cls)=>{const n=document.createElement(tag);if(txt!=null)n.textContent=txt;if(cls)n.className=cls;return n};
 const section=el('details',null,'hs-ab-pane hs-ab-special-survey');section.open=!matchMedia('(max-width:767px)').matches;
 section.append(el('summary','Special licence harvest & hunting effort'));
 section.append(el('p','Official 2024–2025 survey estimates · resident and non-resident participants. Separate from resident WMU-wide harvest history.'));
 let selected=choices[0]??null,selection=null;
 if(choices.length>1){
  const label=el('label','Historical report choice');selection=el('select');selection.setAttribute('aria-label','Special licence report choice');
  for(const [i,ch] of choices.entries()){const op=el('option',ch.label||ch.choice);op.value=String(i);selection.append(op)}
  label.append(selection);section.append(label);
 }
 const body=el('div');body.setAttribute('aria-live','polite');section.append(body);panel.append(section);
 let request=0;
 async function render(){
  const id=++request;body.replaceChildren(el('p','Loading historical survey results…'));
  try{
   const d=await load();if(id!==request||!section.isConnected)return;
   const rows=match(d.rows,card,selected,code);body.replaceChildren();
   if(!rows.length){body.append(el('p','No exact reported area and licence match in the imported 2024–2025 survey rows. Missing results are not zero.'));return}
   const note=rows.every(r=>r[3]===null)?'Reported at WMU and licence level; not specific to an individual draw choice.':'Reported draw choice and area; historical seasons and boundaries may differ from 2026.';
   body.append(el('p','Reported area: '+rows[0][2].replaceAll('/',', ')+'. '+note));
   for(const r of rows){
    const [year,,,,pct,harvest,days,per,page]=r;
    const title=el('p');title.append(el('strong',year+' participant success · '+fmt(pct)+'%'));
    const bar=el('div',null,'hs-ab-bar');bar.append(el('span',String(year)));const track=el('div',null,'hs-ab-track'),fill=el('i');fill.style.width=pct+'%';track.append(fill);bar.append(track,el('span',fmt(pct)+'%'));
    const tiles=el('div',null,'hs-ab-tiles');
    for(const [name,v] of [['Estimated harvest',harvest],['Avg days hunted',days],['Hunter days / animal',per]]){const tile=el('div',name,'hs-ab-tile');tile.append(el('strong',fmt(v)));tiles.append(tile)}
    const link=el('a','Government of Alberta report · PDF page '+page);link.href=d.sources[String(year)];link.target='_blank';link.rel='noopener noreferrer';
    body.append(title,bar,tiles,link);
   }
   body.append(el('p','Participant success applies to drawn licence purchasers who actively hunted. Estimated harvest may include landowner licences where applicable. Effort is reported by survey respondents; a published zero days per animal with zero harvest does not imply instant success.'));
  }catch(e){if(id===request){body.replaceChildren(el('p','Historical survey data could not be loaded.'));const retry=el('button','Retry');retry.type='button';retry.addEventListener('click',render);body.append(retry)}}
 }
 if(selection)selection.addEventListener('change',()=>{selected=choices[Number(selection.value)]??null;render()});
 render();
}
const api={areaKey,choiceArea,match,mount};
if(typeof module!=='undefined'&&module.exports)module.exports=api;
if(typeof window!=='undefined')window.HSABSpecialHarvest=api;
})();
