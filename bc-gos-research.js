(function(){
'use strict';
// Consume incoming GOS hashes once before the legacy delayed initializers repeat navigation.
const incoming=new URL(location.href);
if(incoming.pathname.startsWith('/bc-gos')&&incoming.hash.startsWith('#bcgos?')){
 const params=new URLSearchParams(incoming.hash.slice(7));
 for(const k of ['regions','species','wmu','class','month','opportunity','method'])if(params.has(k))incoming.searchParams.set(k,params.get(k));
 incoming.hash='';history.replaceState(history.state,'',incoming);
}
const A=window.HSMapResearch,P=window.HSPublicHarvest,T=window.HSTrophyData;
if(!A||!P||!T)throw Error('Shared research runtime unavailable');
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const regions={'1':'Vancouver Island','2':'Lower Mainland','3':'Thompson','4':'Kootenay','5':'Cariboo','6':'Skeena','7A':'Omineca','7B':'Peace','8':'Okanagan'};
const methods={bow:['Bow Only','bow'],any:['Any Weapon','any'],general:['General · Verify Method','unknown'],methodcheck:['Verify Method','unknown'],youth:['Youth Only','unknown'],youthbow:['Youth Bow Only','bow'],shotgun:['Shotgun','unknown']};
let elkSeries='',view='overview',lastKey='',root=null,advanced=false;
const clean=A.cleanMU;
const units=r=>r.management_units.split(',').map(clean);
const allUnits=["1-1","1-2","1-3","1-4","1-5","1-6","1-7","1-8","1-9","1-10","1-11","1-12","1-13","1-14","1-15","2-1","2-2","2-3","2-4","2-5","2-6","2-7","2-8","2-9","2-10","2-11","2-12","2-13","2-14","2-15","2-16","2-17","2-18","2-19","3-12","3-13","3-14","3-15","3-16","3-17","3-18","3-19","3-20","3-26","3-27","3-28","3-29","3-30","3-31","3-32","3-33","3-34","3-35","3-36","3-37","3-38","3-39","3-40","3-41","3-42","3-43","3-44","3-45","3-46","4-1","4-2","4-3","4-4","4-5","4-6","4-7","4-8","4-9","4-14","4-15","4-16","4-17","4-18","4-19","4-20","4-21","4-22","4-23","4-24","4-25","4-26","4-27","4-28","4-29","4-30","4-31","4-32","4-33","4-34","4-35","4-36","4-37","4-38","4-39","4-40","5-1","5-2","5-3","5-4","5-5","5-6","5-7","5-8","5-9","5-10","5-11","5-12","5-13","5-14","5-15","5-16","6-1","6-2","6-3","6-4","6-5","6-6","6-7","6-8","6-9","6-10","6-11","6-12","6-13","6-14","6-15","6-16","6-17","6-18","6-19","6-20","6-21","6-22","6-23","6-24","6-25","6-26","6-27","6-28","6-29","6-30","7-1","7-2","7-3","7-4","7-5","7-6","7-7","7-8","7-9","7-10","7-11","7-12","7-13","7-14","7-15","7-16","7-17","7-18","7-19","7-20","7-21","7-22","7-23","7-24","7-25","7-26","7-27","7-28","7-29","7-30","7-31","7-32","7-33","7-34","7-35","7-36","7-37","7-38","7-39","7-40","7-41","7-42","7-43","7-44","7-45","7-46","7-47","7-48","7-49","7-50","7-51","7-52","7-53","7-54","7-55","7-56","7-57","7-58","8-1","8-2","8-3","8-4","8-5","8-6","8-7","8-8","8-9","8-10","8-11","8-12","8-13","8-14","8-15","8-21","8-22","8-23","8-24","8-25","8-26"];
// Align the local runtime with the revised Skeena regional PDF, page 3.
// Expand the three restricted schedule items into their separate classes, without double counting.
for(const data of [BC_OS_DATA_RAW,BC_OS_DATA]){
 const revised=data.flatMap(r=>{
  if(r.source_region!=='6'||r.species!=='White-tailed Deer')return [r];
  if(!r.source_item)return [];
  if(!['8.1','8.2','8.4'].includes(r.source_item))return [r];
  return ['Youth Only','Bow Only'].map(weapon_type=>({...r,weapon_type,source_page:3,notes:'Schedule 6, item '+r.source_item+'. See the regional table and its age and area footnotes.'}));
 });
 data.splice(0,data.length,...revised);
}
const display=m=>m.replace(/-(\d)$/,'-0$1');
const appendix=HS_GOS_REFERENCE_ROWS;
const allSpecies=()=>choices([...BC_OS_DATA_RAW.map(r=>r.species),...appendix.map(r=>r.species)]);
const hasSpecies=sp=>allSpecies().includes(sp);
const official='https://www2.gov.bc.ca/gov/content/sports-culture/recreation/fishing-hunting/hunting/regulations-synopsis';
const law=region=>'https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/190_84_0'+(Number(region[0])+1);
const link=(href,label)=>'<a href="'+esc(href)+'" target="_blank" rel="noopener">'+esc(label)+' ↗</a>';
const regional=r=>{if(r.source_region==="6"&&[52,53].includes(r.source_page))r={...r,source_page:r.source_page-49};return link(r.source_synopsis+(r.source_page?'#page='+r.source_page:''),'Region '+r.source_region+' synopsis'+(r.source_page?' · PDF p. '+r.source_page:''));}
function bandsFor(rows,mu,sp){
 return A.gosSeasonBands(rows.map(r=>({...r,season_open:r.season_open.replace(/^June /,'Jun '),season_close:r.season_close.replace(/^June /,'Jun ')})),mu,sp)
}
// References are deliberately separate from whole-unit season bands and statistics.
function referenceMonth(r){
 if(!osSelMonth)return true;
 const m=r.season.match(/^([A-Za-z]+\.? \d{1,2})\s*(?:to|–|-)\s*([A-Za-z]+\.? \d{1,2})$/i);
 return !m||osRowInMonth({season_open:m[1],season_close:m[2]},osSelMonth);
}
function matchingReferences(s, ignoreClass=false){
 return appendix.filter(r=>(!s.sp||r.species===s.sp)&&(!s.wmu||r.units.includes(s.wmu))&&
 (!s.regs.length||r.units.some(mu=>s.regs.includes(A.regionForMU(mu))))&&
 (ignoreClass||!s.cls||r.cls===s.cls||r.cls==='Any')&&
 (!osSelMethod||r.method===osSelMethod||r.method==='Verify restrictions')&&
 referenceMonth(r)&&(!s.opp));
}
function referenceUnits(s){return choices(matchingReferences(s).flatMap(r=>r.units).filter(m=>!s.regs.length||s.regs.includes(A.regionForMU(m))))}
function exceptions(s){
 if(!s.wmu)return '';
 const special=s.wmu==='6-25'&&(!s.sp||s.sp==='Moose')?'<div class="pv-alert"><b>Teslin Lake · Moose exception</b><br>Part of 6-25 requires LEH. Check map F40 and the '+link(official+'/regulation-synopsis-corrections-and-updates','BC update')+' before using the schedule.</div>':'';
 const refs=matchingReferences(s);
 const cards=refs.map(r=>'<article class="pv-season pv-reference"><div class="pv-ref"><b>'+esc(r.animal)+'</b><span class="pv-ref-status">'+(r.kind==='partial'?'Partial / complex area':'Source review required')+'</span><p class="pv-season-date">'+esc(r.season)+'</p><p>'+esc(r.text)+'</p><p>'+esc(r.method)+' · '+(r.kind==='partial'?'Exact legal boundary not verified; dashed WMU outline is context only.':'Confirm dates, method and area in the official reference.')+'</p>'+(r.item?link(law(r.region),'Schedule '+r.region+' · item '+r.item):link(official,'Official synopsis · page '+r.page))+(r.mapUrl?' · '+link(r.mapUrl,r.mapUrl.includes('gos_s_3-17c')?'Government area map (marked DRAFT)':'Official area map'):'')+'</div></article>').join('');
 return special+(refs.length?'<div class="pv-section-title"><strong>Restricted / source references</strong><small>'+refs.length+'</small></div>'+cards+(osSelMonth?'<p class="pv-note">Reference dates shown as published; confirm applicability to the selected month.</p>':''):'');
}
const labelDate=s=>new Date(s+'T00:00:00Z').toLocaleDateString('en-CA',{month:'short',day:'numeric',timeZone:'UTC'});
const dates=b=>labelDate(b.start)+'–'+labelDate(b.end);
const days=b=>Math.round((Date.parse(b.end)-Date.parse(b.start))/86400000)+1;
const option=(v,t,selected)=>'<option value="'+esc(v)+'"'+(v===selected?' selected':'')+'>'+esc(t)+'</option>';
const choices=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
function select(key,name,values,selected,placeholder,groups=false){
 let opts=option('',placeholder,selected);
 if(groups)opts+=A.groupedGosSpecies(values.map(v=>[v,v])).map(([g,vs])=>'<optgroup label="'+esc(g)+'">'+vs.map(([v,t])=>option(v,t,selected)).join('')+'</optgroup>').join('');
 else opts+=values.map(v=>Array.isArray(v)?option(v[0],v[1],selected):option(v,v,selected)).join('');
 return '<label class="pv-field"><span>'+esc(name)+'</span><select data-pv-filter="'+key+'">'+opts+'</select></label>';
}
function state(){
 const wmu=clean(osSelectedWMU||''),regs=osSelectedRegionKeys(),region=wmu?A.regionForMU(wmu):regs.length===1?regs[0]:'';
 const scope=BC_OS_DATA.filter(r=>r.source_edition==='2026-2028'&&!window.osGOSRowQualityIssue?.(r)&&(!regs.length||osParseMUs(r.management_units).some(m=>regs.includes(osWMURegion(m))))&&(!wmu||osRowAppliesToWMU(r,wmu))&&(!osSelMethod||osMethodMatches(r,osSelMethod))&&(!osSelMonth||osRowInMonth(r,osSelMonth)));
 const sp=osSelSpecies||'',cls=osSelClass||'',opp=osSelectedOpportunity||'';
 const speciesRows=scope.filter(r=>!sp||r.species===sp),classRows=speciesRows.filter(r=>!cls||r.class===cls),rows=classRows.filter(r=>!opp||osOpportunityKey(r)===opp);
 return {wmu,regs,region,sp,cls,opp,scope,speciesRows,classRows,rows};
}
function ensureRoot(){
 if(root?.isConnected)return root;
 const panel=document.querySelector('#bcOpenSeasonsPage .os-panel');if(!panel)return null;
 root=document.createElement('section');root.id='gosPrototype';root.setAttribute('aria-label','General open season research');
 panel.insertBefore(root,document.getElementById('hsGosResearch'));panel.classList.add('pv-panel');A.sheet(panel,'gos');watchResearch();
 return root;
}
function sourceMarkup(s){
 const ref=s.rows[0]||BC_OS_DATA_RAW.find(r=>r.source_region===s.region);
 return '<div class="pv-source"><strong>BC 2026–28 · Schedule reference</strong><p>Checked against the Nov 17, 2026 extract. Solid shading covers whole-unit schedule references; dashed gold outlines identify restricted or source-review WMU context, not legal hunt boundaries. Confirm boundaries, footnotes, limits and closures before relying on a date.</p>'+(s.region&&ref?regional({...ref,source_page:null})+' · '+link(law(s.region),'Schedule '+s.region[0])+'<br>':link(official,'BC synopsis')+' · ')+link(official+'/regulation-synopsis-corrections-and-updates','In-season updates')+'</div>';
}
function seasonCards(s){
 if(!s.rows.length&&!matchingReferences(s).length)return '<div class="pv-empty">No matching reference. Check current official regulations.<br><button data-pv-reset>Clear filters</button></div>';
 if(s.wmu&&!s.rows.length)return '<p class="pv-note">No verified whole-WMU season. See the source references above.</p>';
 if(!s.sp)return A.groupedGosSpecies(choices([...s.rows.map(r=>r.species),...matchingReferences(s).map(r=>r.species)]).map(sp=>[sp,sp])).map(([g,v])=>'<div class="pv-section-title"><strong>'+g+'</strong><small>'+v.length+' species groups</small></div><div class="pv-choices">'+v.map(([sp])=>'<button class="pv-species-choice" data-pv-species="'+esc(sp)+'">'+esc(sp)+'<span>›</span></button>').join('')+'</div>').join('');
 if(!s.wmu){
  const whole=new Set(s.rows.flatMap(units));const context=new Set(referenceUnits(s));const mus=choices([...whole,...context].filter(m=>!s.regs.length||s.regs.includes(A.regionForMU(m))));
  return '<div class="pv-section-title"><strong>Matching WMUs</strong><small>'+mus.length+' units</small></div>'+(context.size?'<p class="pv-note">* Restricted or source-review reference. Dashed outline indicates WMU context, not an open hunting boundary.</p>':'')+'<input type="search" class="pv-search" data-pv-search placeholder="Find a unit, e.g. 3-17" aria-label="Filter matching WMUs"><p hidden class="pv-note" data-no-result>No matching units. Try another number.</p>'+Object.keys(regions).sort().map(k=>{
   const list=mus.filter(m=>A.regionForMU(m)===k);
   return list.length?'<div data-unit-group><div class="pv-group">'+k+' · '+regions[k]+'</div><div class="pv-wmu-grid">'+list.map(m=>'<button data-pv-wmu="'+m+'"'+(context.has(m)?' class="pv-reference-unit" title="Source reference; verify restrictions"':'')+'>'+display(m)+(context.has(m)?' · *':'')+'</button>').join('')+'</div></div>':'';
  }).join('');
 }
 const bands=bandsFor(s.rows,s.wmu,s.sp).sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
 const union=new Set(),seen=new Set();
 const cards=bands.map(b=>{
  for(let x=Date.parse(b.start);x<=Date.parse(b.end);x+=86400000)union.add(new Date(x).toISOString().slice(5,10));
  const refs=s.rows.filter(r=>bandsFor([r],s.wmu,s.sp).some(x=>JSON.stringify(x)===JSON.stringify(b)));
  refs.forEach(r=>seen.add(r));
  const [method,tone]=methods[b.kind]||methods.methodcheck;
  const caption=/no closed/i.test(refs[0]?.season_open)?'No closed season':dates(b);
  return '<details class="pv-season"><summary><span class="pv-season-title"><strong>'+esc(b.cls)+'</strong><span class="pv-method '+tone+'">'+esc(method)+'</span></span><span class="pv-season-date">'+esc(caption)+'</span><span class="pv-season-meta"><span>'+days(b)+' days</span><span>Limits &amp; source</span></span></summary>'+refs.map(r=>'<div class="pv-ref"><b>Listed limit · '+esc(r.bag_limit||'Check synopsis')+'</b><p>'+esc(r.notes)+'</p><p>Source area · '+esc(r.source_units||r.management_units)+'</p>'+regional(r)+(r.source_item?' · '+link(law(s.region),'Item '+r.source_item):'')+'</div>').join('')+(bands.length>1&&refs.length?'<button class="pv-specific" data-schedule="'+esc(osOpportunityKey(refs[0]))+'">View timing for '+esc(caption)+' →</button>':'')+'</details>';
 }).join('');
 return '<div class="pv-section-title"><strong>'+esc(s.sp)+'</strong><small>'+bands.length+(bands.length===1?' date range':' date ranges')+'</small></div>'+cards+
 (seen.size<s.rows.length?'<p class="pv-alert">Some dates need source review. '+regional(s.rows.find(r=>!seen.has(r)))+'</p>':'')+
 (bands.length?'<div class="pv-total"><span>Distinct calendar days across references</span><strong>'+union.size+'</strong></div>':'')+
 '<button class="pv-next" data-next="timing">Compare with historical timing →</button>';
}
function researchMarkup(s){
 if(!s.sp)return {harvest:'<div class="pv-empty">Choose a species to view historical research.</div>',timing:'<div class="pv-empty">Choose a species to view harvest timing.</div>'};
 const area=s.wmu||(s.region?'r'+s.region:'all');
 const name=A.trophySpecies(s.sp);
 if(s.regs.length>1&&!s.wmu){const msg='<p class="pv-empty">Select one region or WMU to view its records.</p>';return {harvest:msg,timing:msg}}
 const trophyName=s.sp==='Elk'&&elkSeries?elkSeries:name;
 const bands=s.wmu?bandsFor(s.rows,s.wmu,s.sp):[];
 const scratch=document.createElement('div');scratch.innerHTML=T.markup('BC',trophyName,area,'',s.wmu?{mode:'gos',area:'WMU '+s.wmu,bands}:null);
 const timing=scratch.querySelector('[data-view=timing]'),trophy=scratch.querySelector('[data-view=trophy]');
 if(timing)timing.setAttribute('open','');
 const scope=s.wmu?'WMU '+display(s.wmu):s.region?'Region '+s.region:'British Columbia';
 const note=(s.sp==='Elk'?select('series','Registration series',['Rocky Mountain Elk','Roosevelt Elk'],elkSeries,'All Elk (source category)'):'')+'<p class="pv-note">'+(s.sp==='Elk'&&!elkSeries?'Subspecies series are separate. ':'')+'Historical records include multiple classes and hunt types.</p>';
 const history=P.mapMarkup(s.sp,s.region||'all',s.wmu,true);
 const more=s.wmu?P.extraMarkup(s.sp,s.wmu):'';
 const population=P.populationMarkup(s.sp,s.region,s.wmu);
 const harvest='<div class="pv-section-title"><strong>Historical research</strong><small>'+esc(scope)+'</small></div>'+note+(history||'<div class="pv-empty">No resident harvest series available for this species.</div>')+(trophy?.outerHTML||'')+more+population;
 return {harvest,timing:'<div class="pv-section-title"><strong>Harvest timing</strong><small>'+esc(scope)+'</small></div>'+(s.sp==='Elk'?note.split('<p class="pv-note">')[0]:'')+(timing?.outerHTML||'<div class="pv-empty">No timing data available.</div>')+(!s.wmu?'<p class="pv-note">Select a WMU to compare the schedule with recorded dates.</p>':'')};
}
// Keep the chosen historical metric and time scale while comparing units.
const prefs=new Map();
function preference(button){
 const group=button.closest('[aria-label]')?.getAttribute('aria-label');
 const view=button.closest('[data-pv-view]')?.dataset.pvView;
 if(!view||!['timing','harvest'].includes(view))return '';
 if(/^(Period|Display)$/.test(group)&&button.closest('.hs-timing-hero'))return view+':'+group;
 return '';
}
document.addEventListener('click',e=>{
 const btn=e.target.closest('#gosPrototype button');if(!btn)return;
 const key=preference(btn);if(key)prefs.set(key,btn.textContent.trim());
},true);
function watchResearch(){
 const observer=new MutationObserver(()=>{
  const target=root.querySelector('[data-pv-view="timing"] .hs-timing-hero');if(!target)return;
  for(const btn of target.querySelectorAll('button[aria-pressed="false"]')){
   const key=preference(btn);
   if(key&&prefs.get(key)===btn.textContent.trim()){btn.click();break}
  }
 });
 observer.observe(root,{subtree:true,childList:true});
}
function tabUI(){
 if(!root)return;
 root.classList.toggle('is-research',view!=='overview'||!!(osSelectedWMU&&osSelSpecies));
 const edit=root.querySelector('[data-pv-edit]');
 if(edit)edit.setAttribute('aria-expanded',String(root.classList.contains('editing')));
 root.querySelectorAll('[data-pv-tab]').forEach(b=>{const on=b.dataset.pvTab===view;b.setAttribute('aria-selected',String(on));b.tabIndex=on?0:-1});
 root.querySelectorAll('[data-pv-view]').forEach(p=>p.hidden=p.dataset.pvView!==view);
 // Activate the shared lazy research components only in the selected tab.
 const active=root.querySelector('[data-pv-view="'+view+'"]');
 for(const d of active?.querySelectorAll('details[data-pv-open]')||[]){if(!d.open)d.open=true}
}
function render(){
 if(!ensureRoot())return;
 const s=state(),key=JSON.stringify([s.wmu,s.regs,s.sp,s.cls,s.opp,osSelMethod,osSelMonth,s.rows.length]);
 if(lastKey===key){tabUI();return}lastKey=key;
 const top=s.wmu?'WMU '+display(s.wmu):s.region?'Region '+s.region:s.regs.length?s.regs.length+' regions':'General open seasons';
 const subtitle=s.region?regions[s.region]:'British Columbia';
 const sp=allSpecies(),cl=choices([...s.speciesRows.map(r=>r.class),...matchingReferences(s,true).map(r=>r.cls),s.cls]);
 const ops=[...new Map(s.classRows.map(r=>[osOpportunityKey(r),osSeasonText(r)+' · '+r.class+' · '+r.weapon_type])).entries()];
 if(s.opp&&!ops.some(([key])=>key===s.opp))ops.push([s.opp,'Unavailable in this selection']);
 const filtered=!!(s.cls||s.opp||osSelMethod||osSelMonth);
 const research=researchMarkup(s);
 root.classList.remove('editing');
 const compare=s.wmu&&s.sp?A.compareUnits('gos',s.sp,s.wmu,BC_OS_DATA.filter(r=>r.species===s.sp&&r.source_edition==='2026-2028'&&!window.osGOSRowQualityIssue?.(r)).flatMap(units)):'';
 const summary=[s.sp,s.cls,s.opp?osOpportunityLabel(s.opp).season:'',osSelMonth?'Month '+osSelMonth:'',osSelMethod].filter(Boolean).join(' · ');
 const lazy=html=>html.replace(/<details\b([^>]*)>/g,(tag,attrs)=>/\sopen/.test(attrs)?'<details'+attrs.replace(/\sopen(?:="")?/,'')+' data-pv-open>':tag);
 const area=select('region','Region',Object.keys(regions).sort().map(k=>[k,k+' · '+regions[k]]),s.region,s.regs.length>1?'Multiple regions':'All BC');
 const pick=select('unit','WMU',allUnits.filter(m=>!s.regs.length||s.regs.includes(A.regionForMU(m))).map(m=>[m,display(m)]),s.wmu,'All units');
 const filters=select('species','Species',sp,s.sp,'All species',true)+
 '<details class="pv-advanced"'+(advanced?' open':'')+'><summary>'+(filtered?'Filters · '+esc([s.cls,s.opp?'Specific season':'',osSelMonth?'Month '+osSelMonth:'',osSelMethod].filter(Boolean).join(' · ')):'Filter by class, month or season')+'</summary><div class="pv-filter-pair">'+
 select('class','Animal class',s.sp?cl:[],s.cls,s.sp?'All classes':'Choose species')+
 select('month','Month',Array.from({length:12},(_,i)=>[String(i+1),new Date(2026,i,1).toLocaleString('en',{month:'long'})]),String(osSelMonth||''),'Any month')+'</div>'+
 select('season','Season',s.sp?ops:[],s.opp,s.sp?'All dates & methods':'Choose species')+
 '<button data-pv-reset>Clear filters</button></details>';
 root.innerHTML='<header class="pv-header"><div class="pv-heading"><div><small>'+esc(subtitle)+' · GOS</small><strong>'+esc(top)+'</strong></div>'+
 (s.wmu?'<button class="pv-back" data-pv-back>← Region '+esc(s.region)+'</button>':'')+
 '<button class="pv-icon" data-pv-close aria-label="Close sidebar">×</button></div>'+
 '<button data-pv-edit>'+esc(summary||'Choose species')+' · Change selection</button><div class="pv-filter-pair pv-location">'+area+pick+'</div><div class="pv-filters">'+filters+'</div></header>'+
 '<div class="pv-tabs" role="tablist" aria-label="Research">'+[['overview','Seasons'],['harvest','Harvest'],['timing','Timing']].map(([v,t])=>'<button role="tab" id="tab-'+v+'" aria-controls="view-'+v+'" data-pv-tab="'+v+'">'+t+'</button>').join('')+'</div>'+
 '<div class="pv-content">'+[['overview',exceptions(s)+seasonCards(s)+compare+sourceMarkup(s)],['harvest',compare+lazy(research.harvest)],['timing',lazy(research.timing)]].map(([v,html])=>'<section role="tabpanel" id="view-'+v+'" aria-labelledby="tab-'+v+'" data-pv-view="'+v+'" hidden>'+html+'</section>').join('')+'</div>';
 root.querySelectorAll('[data-pv-filter=class],[data-pv-filter=season]').forEach(el=>el.disabled=!s.sp);
 tabUI();
 root.parentElement.scrollTop=0;
}
function refresh(fit=false){
 osUserClosedPanel=false;osSyncFilterControls();osRefreshMapStates();osRenderPanel();osSetPanelOpen(osHasSelectedRegions()||!!osSelectedWMU,false);
 if(fit)osFitSelectionOrBC();
 render();
}
function change(key,value){
 if(key==='series')elkSeries=value;
 if(['unit','species','season','class','month'].includes(key))advanced=false;
 if(key==='unit'){if(value)return selectWMU(value);key='region';value=state().region}
 if(key==='reset'){osSelMonth='';osSelMethod='';osSelClass='';osSelectedOpportunity='';if(!state().rows.length&&!matchingReferences(state()).length)osSelSpecies='';advanced=false}
 if(key==='month'){osSelMonth=value;osSelectedOpportunity='';osSelClass=''}
 if(key==='species'&&!value)view='overview';
 if(key==='region'){osSelectedRegions.clear();if(value)osSelectedRegions.add(value);osSyncSelectedRegionVar();osSelectedWMU=null;osSelClass='';osSelectedOpportunity=''}
 if(key==='species'){elkSeries='';osSelSpecies=value;osSelClass='';osSelectedOpportunity=''}
 if(key==='class'){osSelClass=value;osSelectedOpportunity=''}
 if(key==='season'){osSelectedOpportunity=value;if(value)osSelClass=osOpportunityLabel(value).cls==='Any'?'':osOpportunityLabel(value).cls}
 lastKey='';refresh(key==='region');
}
function selectWMU(mu){
 const r=A.regionForMU(mu);if(!r)return;
 osSelectedRegions.clear();osSelectedRegions.add(r);osSyncSelectedRegionVar();osSelectedWMU=null;lastKey='';
 // Use the actual GOS map's WMU selection and camera behavior.
 nativeSelect(mu);refresh();fitWMU(mu);
}
A.renderGOS=function(){render();if(root&&!root.dataset.mapBound){root.dataset.mapBound="1";connectUnitLayer()}};
const nativeSelect=osSelectWMU;
osSelectWMU=function(mu){
 const out=nativeSelect(mu);
 if(clean(osSelectedWMU)===clean(mu)){render();fitWMU(mu)}
 return out;
};
const oldBuild=window.osBuildFilters;
if(typeof oldBuild==='function'){
 const fix=function(){oldBuild.apply(this,arguments);const el=document.getElementById('osSpeciesSel');if(!el)return;const v=osSelSpecies||el.value;el.innerHTML=option('','All species',v)+A.groupedGosSpecies(allSpecies().map(v=>[v,v])).map(([g,a])=>'<optgroup label="'+esc(g)+'">'+a.map(([x,t])=>option(x,t,v)).join('')+'</optgroup>').join('');el.value=v};
 window.osBuildFilters=fix;try{osBuildFilters=fix}catch{}
}
document.addEventListener('change',e=>{const f=e.target.closest('#gosPrototype [data-pv-filter]');if(f){let k=f.dataset.pvFilter;change(k,f.value);root.querySelector('[data-pv-filter='+k+']')?.focus({preventScroll:true})}});
document.addEventListener('input',e=>{if(!e.target.matches('#gosPrototype [data-pv-search]'))return;
 const q=e.target.value.trim().replace(/^wmu\s*/i,'');
 root.querySelectorAll('[data-pv-wmu]').forEach(b=>b.hidden=![b.dataset.pvWmu,b.textContent].some(m=>m.includes(q)));
 root.querySelectorAll('[data-unit-group]').forEach(g=>g.hidden=!g.querySelector('button:not([hidden])'));
 root.querySelector('[data-no-result]').hidden=!!root.querySelector('[data-pv-wmu]:not([hidden])');
});
document.addEventListener('click',e=>{
 const b=e.target.closest('#gosPrototype button');if(!b)return;
 if(b.dataset.schedule){view='timing';change('season',b.dataset.schedule);return}
 if(b.dataset.pvTab||b.dataset.next){root.classList.remove('editing');view=b.dataset.pvTab||b.dataset.next;tabUI();root.parentElement.scrollTop=0;}
 else if(b.hasAttribute('data-pv-edit')){root.classList.toggle('editing');tabUI();root.parentElement.scrollTop=0}
 else if(b.hasAttribute('data-pv-reset'))change('reset','');
 else if(b.hasAttribute('data-pv-back')){osSelectedWMU=null;view='overview';lastKey='';refresh(true)}
 else if(b.dataset.pvSpecies)change('species',b.dataset.pvSpecies);
 else if(b.dataset.pvWmu)selectWMU(b.dataset.pvWmu);

 else if(b.hasAttribute('data-pv-close'))osSetPanelOpen(false,true);
});
document.addEventListener('keydown',e=>{if(!e.target.matches('#gosPrototype [data-pv-tab]')||!['ArrowLeft','ArrowRight'].includes(e.key))return;e.preventDefault();const a=[...root.querySelectorAll('[data-pv-tab]')],i=a.indexOf(e.target),b=a[(i+(e.key==='ArrowRight'?1:a.length-1))%a.length];b.click();b.focus()});
let fitRequest=0;
function fitWMU(mu){
 const id=clean(mu),ticket=++fitRequest;if(!id)return;
 const attempt=(tries)=>{
  if(ticket!==fitRequest||clean(osSelectedWMU)!==id||location.pathname!=='/bc-gos/')return;
  const map=osMapInstance;
  if(!map||!map.getLayer('os-wmu-fill')){if(tries<100)setTimeout(()=>attempt(tries+1),200);return}
  try{
   const geo=osGetWMUGeoJSON(),f=geo?.features.find(f=>clean(f.properties.wmu_id||f.properties.MU||f.properties.mu||f.properties.WMU||f.properties.wmu||'')===id);
   if(!f||!window.turf){if(tries<100)setTimeout(()=>attempt(tries+1),200);return}
   frame(turf.bbox(f),10);
  }catch(e){console.warn('Preview WMU fit',e)}
 };
 attempt(0);
}
document.addEventListener('toggle',e=>{if(e.target.isConnected&&e.target.matches?.('#gosPrototype .pv-advanced'))advanced=e.target.open},true);
let resizeTimer;
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(root?.parentElement.classList.contains('open')&&osSelectedWMU)fitWMU(osSelectedWMU)},240)});

// Keep trophy measurements local. Season timing can use the labelled comparison area.
document.addEventListener('toggle',e=>{
 const d=e.target;
 if(!d.open||!d.matches?.('#gosPrototype details.hs-trophy'))return;
 if(d.dataset.fixedArea)return;
 const area=d.querySelector('select:has(option[value="best"])');
 if(!area||!area.querySelector('option[value="0"]'))return;
 d.dataset.fixedArea='1';
 area.parentElement.hidden=true;
 if(d.dataset.view==='timing'&&d.dataset.seasonBands)return;
 area.value='0';area.dispatchEvent(new Event('change'));
},true);
// Fit to the exposed map viewport instead of reserving a desktop drawer on a phone.
function frame(bounds,zoom){
 const map=osMapInstance;if(!map||!root)return;
 const rect=map.getContainer().getBoundingClientRect(),panel=root.parentElement.getBoundingClientRect();
 const side=innerWidth>820,open=root.parentElement.classList.contains('open'),overlap=open?Math.max(0,side?rect.right-panel.left:rect.bottom-panel.top):0;
 const padding={top:side?85:55,bottom:side?48:Math.min(rect.height-100,Math.min(overlap,rect.height*.56)+16),left:22,right:side?Math.min(rect.width*.58,overlap+70):46};
 if(rect.width>0&&rect.height>150)map.fitBounds(bounds,{padding,maxZoom:zoom,duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:380,retainPadding:false});
}
A.returnGOSProvince=function(){
 ++fitRequest;
 osSelectedRegions.clear();osSyncSelectedRegionVar();osSelectedWMU=null;
 view='overview';lastKey='';
 const url=new URL(osBuildShareURL());
 url.search=url.hash.slice(7);url.hash='';
 url.searchParams.delete('map');
 history.replaceState(history.state,'',url);
 refresh();
 osSetPanelOpen(false,false);
 osMapInstance.stop();
 osMapInstance.setPadding({top:0,left:0,bottom:0,right:0});
 frame([[-139.3,48.1],[-113.8,60.2]],5);
};
const baseFit=osFitRegions;
osFitRegions=function(keys){
 if(!root||!osMapInstance||!osGetRegionGeoJSON())return baseFit(keys);
 const selected=(keys||osSelectedRegionKeys()).map(String);
 const features=osGetRegionGeoJSON().features.filter(f=>selected.includes(String(f.properties.region_id)));
 if(features.length&&window.turf)frame(turf.bbox({type:'FeatureCollection',features}),8.8);else if(selected.length)baseFit(keys);else originalFitBC(true);
};
// Use the existing route restorers, with only compatible draw filters.
const originalFitBC=osFitBC;
osFitBC=function(animated=false){
 if(!animated&&root&&osMapInstance&&osSelectedRegionKeys().length){
  if(osSelectedWMU)return fitWMU(osSelectedWMU);
  if(osGetRegionGeoJSON()?.features?.length&&window.turf)return osFitRegions();
 }
 return originalFitBC(animated);
};
async function switchResearch(mode){
 if(mode==='leh'&&location.pathname.startsWith('/bc-gos')){
  if(!DATA.length){
   try{await loadAppData()}catch(e){console.warn('[HuntSmart draw data]',e);return}
   if(!location.pathname.startsWith('/bc-gos'))return;
  }
  const s=state(),available=choices(DATA.filter(r=>s.wmu?clean(r.MU)===s.wmu:A.matchesRegion(r.MU,s.region)).map(r=>r.Species));
  const alias={'Bighorn Mountain Sheep':'Bighorn Sheep','Thinhorn Mountain Sheep':'Thinhorn Sheep','Mule Deer (Black-tailed)':'Mule Deer'};
  const names=s.sp==='Elk'?available.filter(n=>/ Elk$/.test(n)):available.filter(n=>n===(alias[s.sp]||s.sp));
  const species=names.length===1?names[0]:'';
  const params=new URLSearchParams({region:s.region,wmu:s.wmu,species,origin:s.sp});
  history.replaceState(history.state,'',osBuildShareURL());
  location.assign('/interactive-map/#bcleh?'+params);
 }else if(mode==='gos'&&location.pathname.startsWith('/interactive-map')){
  const p=new URLSearchParams(location.hash.slice(7)),wmu=clean(fullMapSelectedWMU),region=A.regionForMU(wmu)||fullMapResearchRegion||'';
  const sp=fullMapSelectedSpecies||((p.get('wmu')||'')===wmu?p.get('origin'):'')||'';
  const species=({'Bighorn Sheep':'Bighorn Mountain Sheep','Thinhorn Sheep':'Thinhorn Mountain Sheep','Mule Deer':'Mule Deer (Black-tailed)','Rocky Mountain Elk':'Elk','Roosevelt Elk':'Elk'})[sp]||sp;
  location.assign('/bc-gos/#bcgos?'+new URLSearchParams({gos:1,regions:region,wmu,species:hasSpecies(species)?species:''}));
 }
}
window.addEventListener('click',event=>{
 const btn=event.target.closest?.('[data-hs-im-mode],[data-research-mode]');if(!btn)return;
 const mode=btn.dataset.hsImMode||btn.dataset.researchMode;
 if(mode==='leh'&&location.pathname.startsWith('/bc-gos')||mode==='gos'&&location.pathname.startsWith('/interactive-map')&&fullMapProvince==='BC'){
  event.preventDefault();event.stopImmediatePropagation();switchResearch(mode);
 }
},true);
// The shared handler can consume a click without updating the selection.
const contextLayer='hs-gos-source-context',contextSource=contextLayer+'-src';
let contextGeo=null,contextLoading=null,contextTicket=0;
function updateContextMap(){
 const ticket=++contextTicket,map=osMapInstance;
 if(!map)return;
 const s=state(),wanted=new Set(s.sp?referenceUnits({...s,wmu:''}):[]);
 const apply=geo=>{
  if(ticket!==contextTicket||map!==osMapInstance||!map.getLayer('os-wmu-fill'))return;
  const data={type:'FeatureCollection',features:(geo?.features||[]).filter(f=>wanted.has(clean(f.properties?.wmu_id||f.properties?.MU||f.properties?.WMUNIT_NUM)))};
  try{
   if(map.getSource(contextSource))map.getSource(contextSource).setData(data);
   else if(data.features.length)map.addSource(contextSource,{type:'geojson',data});
   if(data.features.length&&!map.getLayer(contextLayer))map.addLayer({id:contextLayer,type:'line',source:contextSource,paint:{'line-color':'#e3b65f','line-width':3,'line-dasharray':[2,2],'line-opacity':.95}});
  }catch(e){console.warn('GOS source context',e)}
 };
 if(!wanted.size){apply({features:[]});return}
 const existing=osGetWMUGeoJSON();
 if(existing?.features?.length){apply(existing);return}
 if(contextGeo){apply(contextGeo);return}
 if(!contextLoading)contextLoading=fetch('/map-tiles/bc-success-boundaries.json').then(r=>{if(!r.ok)throw Error('Context geometry unavailable');return r.json()}).then(d=>contextGeo=d.bc.index).catch(e=>{console.warn(e);return null}).finally(()=>contextLoading=null);
 contextLoading.then(apply);
}
const originalRefresh=osRefreshMapStates;
osRefreshMapStates=function(...args){const result=originalRefresh.apply(this,args);updateContextMap();return result};
window.osRefreshMapStates=osRefreshMapStates;
function connectUnitLayer(attempt=0){
 const map=osMapInstance;
 if(!map?.getLayer('os-wmu-fill')){
  if(attempt<150)setTimeout(()=>connectUnitLayer(attempt+1),200);
  return;
 }
 if(map.__pvConnected)return;
 map.__pvConnected=true;
 map.on('style.load',()=>setTimeout(updateContextMap,150));updateContextMap();
 map.on('click',event=>{
  if(!osWMUInteractionActive()||!map.getLayer('os-wmu-fill'))return;
  const hit=map.queryRenderedFeatures(event.point,{layers:['os-wmu-fill']})[0]?.properties;
  const mu=clean(hit?.wmu_id||hit?.WMUNIT_NUM);
  if(!mu||!osSelectedRegionKeys().includes(A.regionForMU(mu)))return;
  const s=state();
  if(!s.sp||s.wmu===mu)return;
  const match=BC_OS_DATA.some(r=>r.species===s.sp&&units(r).includes(mu)&&
   !window.osGOSRowQualityIssue?.(r)&&(!s.cls||r.class===s.cls)&&(!s.opp||osOpportunityKey(r)===s.opp)&&
   (!osSelMonth||osRowInMonth(r,osSelMonth))&&(!osSelMethod||osMethodMatches(r,osSelMethod)));
  if(match||referenceUnits({...s,wmu:''}).includes(mu))selectWMU(mu);
 });
}
function boot(){
 if(location.hash.startsWith('#bcleh?')){
  const p=new URLSearchParams(location.hash.slice(7)),sp=p.get('origin');
  if(sp&&!p.get('species')&&BC_OS_DATA.some(r=>r.species===sp)){
   const n=document.createElement('button');n.className='pv-message';n.textContent='No single LEH match for '+sp+' · Showing all species  ×';n.onclick=()=>n.remove();document.getElementById('mapPage').append(n);setTimeout(()=>n.remove(),9000)
  }
 }
 if(/^\/bc-gos\/?$/.test(location.pathname)){
  if(document.getElementById('bcOpenSeasonsPage').style.display!=='block')showPage('bcOpenSeasons');
  const p=incoming.searchParams;
  if(p.has('regions')||p.has('wmu')||p.has('species')){
   const m=clean(p.get('wmu')),sp=p.get('species');
   osSelectedWMU=allUnits.includes(m)?m:null;
   osSelectedRegions.clear();
   if(osSelectedWMU)osSelectedRegions.add(A.regionForMU(m));
   else for(const k of (p.get('regions')||'').split(','))if(Object.hasOwn(regions,k))osSelectedRegions.add(k);
   osSyncSelectedRegionVar();
   osSelSpecies=hasSpecies(sp)?sp:'';
   osSelMonth=/^([1-9]|1[012])$/.test(p.get('month'))?p.get('month'):'';
   osSelClass=(BC_OS_DATA.some(r=>r.species===sp&&r.class===p.get('class'))||appendix.some(r=>r.species===sp&&r.cls===p.get('class')))?p.get('class'):'';
   osSelectedOpportunity=BC_OS_DATA.some(r=>r.species===sp&&osOpportunityKey(r)===p.get('opportunity'))?p.get('opportunity'):'';
  }
  refresh();
  if(root&&!root.dataset.mapBound){root.dataset.mapBound="1";connectUnitLayer()}
  fitWMU(osSelectedWMU);
  if(!osSelectedWMU&&osSelectedRegionKeys().length){
   const key=osSelectedRegionKeys().join();
   const fit=(tries=0)=>{
    if(osSelectedWMU||key!==osSelectedRegionKeys().join())return;
    if(osMapInstance?.getLayer('os-wmu-fill'))osFitRegions();
    else if(tries<100)setTimeout(()=>fit(tries+1),200);
   };fit();
  }
 }
}
window.addEventListener('huntsmart:main-app-ready',boot,{once:true});if(window.__HUNTSMART_MAIN_APP_READY__)boot();
window.GOSPreview={refit:()=>fitWMU(osSelectedWMU),render,state,selectWMU,bandsFor,get view(){return view}};
})();
