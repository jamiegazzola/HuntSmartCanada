const ODDS_STEPS = [0,1,2,5,10,20,50,75];
const MU_NAMES = {1:"Vancouver Island",2:"Lower Mainland",3:"Thompson",4:"Kootenay",5:"Cariboo",6:"Skeena","7A":"Omineca","7B":"Peace",8:"Okanagan"};

// ── MAIN STATE ──
let selSpecies = new Set();
let selClass = new Set();
let selMUs = new Set();
let selFpZoneCodes = new Set();
let selMUsFull = new Set(); // full BC WMU IDs like '4-01' for map filter

// ── BC MAP STATE ──
let bcMapOpen = false;
let bcMapInitialized = false;
let bcLeafletMapInstance = null;
let bcWmuGeoLayer = null;
let bcWmuGeoJSON = null;
const BC_WMU_GEOJSON_URL = 'https://raw.githubusercontent.com/jamiegazzola/HuntSmartCanada/main/bc_wmu.geojson';
let selMinOdds = 0;
let selOddsBands = new Set(); // 'good' | 'fair' | 'tough', from the odds chips above the results
let selMinHarvest = 0;
let sortMode = 'odds';
let filtered = [];

let selSpecialTags = new Set();
let selSeasonFrom = '';
let selSeasonTo = '';

// Explicit flags in the published draw data; a restriction may apply to
// only a portion of a hunt. The official synopsis remains authoritative.
const BC_SPECIAL_TAGS = [
  {label:'Archery restriction',matches:r=>!!bcArcheryRestriction(r)},
  {label:'Age restricted',matches:r=>/\b(?:AGE RESTRICTED|UNDER 18 ONLY)\b/i.test(r.Notes||'')},
  {label:'Private-land only',matches:r=>/\bPRIVATE LAND ONLY\b/i.test(r.Notes||'')},
  {label:'New hunt',matches:r=>r.is_new===true}
];
const BC_SEASON_MONTHS = {jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12};

function bcSeasonIntervals(season, startYear) {
  const pieces=String(season||'').split(/\s*&\s*/);
  const result=[];
  for(const piece of pieces) {
    const m=piece.trim().match(/^([A-Za-z]+)\s+(\d{1,2})\s*[-–—]\s*([A-Za-z]+)\s+(\d{1,2})$/);
    if(!m)continue;
    const date=(month,day)=>{
      const n=BC_SEASON_MONTHS[month.toLowerCase()];
      if(!n)return '';
      const y=startYear+(n<8?1:0), d=Number(day);
      if(!d||d>new Date(Date.UTC(y,n,0)).getUTCDate())return '';
      return y+'-'+String(n).padStart(2,'0')+'-'+String(d).padStart(2,'0');
    };
    const a=date(m[1],m[2]),b=date(m[3],m[4]);
    if(a&&b&&a<=b)result.push([a,b]);
  }
  return result;
}
function bcMatchesSeasonDate(record,from,to,startYear) {
  if(!from&&!to)return true;
  return bcSeasonOptions(record).flatMap(season=>bcSeasonIntervals(season,startYear)).some(([start,end])=>(!from||end>=from)&&(!to||start<=to));
}
function bcSeasonYear() {
  return Number((document.getElementById('seasonDateFrom')?.min||'2026-08-01').slice(0,4));
}
function syncSeasonDateControls() {
  const from=document.getElementById('seasonDateFrom'),to=document.getElementById('seasonDateTo');
  if(from)from.value=selSeasonFrom;
  if(to)to.value=selSeasonTo;
  document.getElementById('clearSeasonDate')?.classList.toggle('visible',Boolean(selSeasonFrom||selSeasonTo));
}
function setSeasonDateFilter(which,value) {
  if(which==='from'){
    selSeasonFrom=value||'';
    if(selSeasonFrom&&selSeasonTo&&selSeasonFrom>selSeasonTo)selSeasonTo=selSeasonFrom;
  } else if(which==='to'){
    selSeasonTo=value||'';
    if(selSeasonFrom&&selSeasonTo&&selSeasonTo<selSeasonFrom)selSeasonFrom=selSeasonTo;
  } else return;
  syncSeasonDateControls();
  applyFilters();
}
function buildSpecialTagChips() {
  const wrap=document.getElementById('specialTagChips');
  if(!wrap)return;
  wrap.replaceChildren();
  for(const tag of BC_SPECIAL_TAGS) {
    const chip=document.createElement('button');
    chip.type='button';
    chip.className='chip'+(selSpecialTags.has(tag.label)?' active':'');
    chip.textContent=tag.label;
    chip.setAttribute('aria-pressed',String(selSpecialTags.has(tag.label)));
    chip.addEventListener('click',()=>{
      if(selSpecialTags.has(tag.label))selSpecialTags.delete(tag.label);
      else selSpecialTags.add(tag.label);
      buildSpecialTagChips();
      applyFilters();
    });
    wrap.append(chip);
  }
  document.getElementById('clearSpecialTags')?.classList.toggle('visible',selSpecialTags.size>0);
}


// ── FILTER PAGE STATE ──
let fpSelSpecies = new Set();
let fpSelClass = new Set();
let fpSelMUs = new Set();
let fpMinOdds = 0;
let fpMinHarvest = 0;
const FP_HARVEST_STEPS = [0,10,20,30,40,50,60,70];
let abFpMinHarvest = 0;

// ── BAP / MANAGEMENT AREA FILTER STATE ──
let selAreas = new Set(); // applied from filter page fpSelBap

// ── BC ACTUAL ODDS ────────────────────────────────────────────────────────────
// Use actual draw success % from data catalogue rather than synopsis odds ratio.
// BC Data Catalogue draw report is finalized through fall 2025.
const BC_ACTUAL_ODDS_YEAR = 2025;

function getBCActualResult(r) {
  const year=Number(r?.actual_draw_source_year);
  const result=r?.actual_draw_results?.[String(year)];
  return r?.actual_results_match && Number.isInteger(year) && year<=BC_ACTUAL_ODDS_YEAR && result ? {...result,year} : null;
}
function getBCDrawOdds(r) {
  const actual=getBCActualResult(r),pct=actual?.first_choice_success_pct;
  if(typeof pct==='number' && Number.isFinite(pct) && pct>=0 && pct<=100)
    return {pct,year:actual.year,basis:actual.year+(r.actual_results_match_reason==='season_changed_same_area_class'?' prior season':' actual odds'),seasonChanged:r.actual_results_match_reason==='season_changed_same_area_class'};
  return {pct:null,year:actual?.year??null,basis:actual?.first_choice_applicants===0?actual.year+' no applicants':r?.is_new?'New hunt':'No actual odds',seasonChanged:false};
}
function bcFormatDrawOdds(p) {return typeof p==='number'&&Number.isFinite(p)?(p>0&&p<.1?p.toFixed(2):p.toFixed(1))+'%':'—';}
function bcOddsBand(p) {return typeof p!=='number'||!Number.isFinite(p)?'':p>=5?'good':p>=1?'fair':'tough';}
const BC_ODDS_VERDICT = {good:'Good odds',fair:'Fair odds',tough:'Tough draw'};
function bcOddsMeterPos(p) {return p<1?Math.max(2,p*10):p<5?10+(p-1)/4*20:Math.min(97,30+(p-5)/45*67);}
function bcDriveText(mu) {try{const d=typeof getBCDriveTime==='function'?getBCDriveTime(mu):null;return d?'~'+d.formatted:'';}catch(_){return '';}}
function bcSyncSaveBtn(btn) {const on=btn.classList.contains('starred');btn.setAttribute('aria-pressed',String(on));const l=btn.querySelector('.hs-dc-save-label');if(l)l.textContent=on?'Saved':'Save';}
function toggleOddsBand(band) {
  if (selOddsBands.has(band)) selOddsBands.delete(band); else selOddsBands.add(band);
  applyFilters();
}
function bcSyncOddsBandChips() {
  document.querySelectorAll('#bcOddsBands [data-band]').forEach(b=>{const on=selOddsBands.has(b.dataset.band);b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
}
let _bcActiveChipActions = [];
function bcRemoveActiveFilter(i) {const fn=_bcActiveChipActions[i];if(fn)fn();}
function bcRenderActiveFilters() {
  const box=document.getElementById('bcActiveFilters');
  if (!box) return;
  const chips=[];
  const add=(label,fn)=>chips.push([label,fn]);
  selSpecies.forEach(s=>add(s,()=>toggleSpecies(s)));
  selMUs.forEach(m=>add('Region '+m+' '+(MU_NAMES[m]||''),()=>toggleMU(m)));
  if (!selFpZoneCodes.size && selMUsFull.size) add(selMUsFull.size+' WMU'+(selMUsFull.size===1?'':'s'),()=>{selMUsFull.clear();if(typeof bcUpdateMapChips==='function')bcUpdateMapChips();if(typeof bcUpdateMapStyles==='function')bcUpdateMapStyles();applyFilters();});
  if (selAreas.size) add(selAreas.size===1?[...selAreas][0]:selAreas.size+' areas',()=>{selAreas.clear();applyFilters();});
  selClass.forEach(c=>add(c,()=>toggleClass(c)));
  if (selMinOdds>0) add('Odds ≥ '+selMinOdds+'%',()=>{const sl=document.getElementById('oddsSlider');if(sl)sl.value=0;onSlider(0);});
  if (selMinHarvest>0) add('Harvest ≥ '+selMinHarvest+'%',()=>{selMinHarvest=0;applyFilters();});
  selSpecialTags.forEach(t=>add(t,()=>{selSpecialTags.delete(t);buildSpecialTagChips();applyFilters();}));
  if (selSeasonFrom||selSeasonTo) add('Season dates',()=>clearFilter('seasonDate'));
  _bcActiveChipActions=chips.map(c=>c[1]);
  const esc=v=>String(v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  box.innerHTML=chips.map(([label],i)=>`<button type="button" class="hs-active-chip" onclick="bcRemoveActiveFilter(${i})" aria-label="Remove filter: ${esc(label)}">${esc(label)}<svg width="11" height="11" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg></button>`).join('')+(chips.length>1?'<button type="button" class="hs-active-clear" onclick="resetAll()">Clear all</button>':'');
  box.hidden=!chips.length;
}
function bcSetCardView(mode) {
  const list=mode==='list';
  try{localStorage.setItem('hsDrawsView',list?'list':'cards');}catch(_){}
  document.getElementById('cardsGrid')?.classList.toggle('hs-list-view',list);
  document.querySelectorAll('#bcViewToggle [data-view]').forEach(b=>{const on=(b.dataset.view==='list')===list;b.classList.toggle('active',on);b.setAttribute('aria-pressed',String(on));});
}
function bcOpenHunt(i) {window.__drawDetailReturnPage='draws';openDrawDetail(i);}
function bcMatchesMinOdds(r,min) {const p=getBCDrawOdds(r).pct;return min<=0||(p!==null&&p>=min);}
function bcBestObservedOdds(rows){const values=rows.map(r=>getBCDrawOdds(r).pct).filter(v=>v!==null);return values.length?Math.max(...values):null;}
// Presentation only: never feed status strings or tentative quotas into odds calculations.
function bcHuntPresentation(r) {
  const odds=getBCDrawOdds(r),actual=getBCActualResult(r);
  const state=r.is_new?'new':(r.prior_changed_class_result||odds.seasonChanged)?'revised':odds.pct===null?'unreported':'established';
  const ref=r.prior_changed_class_result;
  const prior=ref?.first_choice_success_pct;
  const valid=ref&&Number.isInteger(ref.year)&&ref.year<=BC_ACTUAL_ODDS_YEAR&&ref.first_choice_applicants>0&&Number.isFinite(prior)&&prior>=0&&prior<=100;
  let title=bcFormatDrawOdds(odds.pct),sub=odds.basis,note='';
  if(state==='new'){
    title='NEW HUNT';sub='2026–27 season';note='New hunt. No prior results are available.';
  }else if(ref){
    title=valid?bcFormatDrawOdds(prior)+'*':'—';
    sub=valid?ref.year+' prior class':ref.first_choice_applicants===0?'No first-choice applicants':'No matching data';
    const clean=v=>String(v??'').replace(/[<>&"']/g,'');
    note=(valid?'* ':'')+'Animal class changed from '+clean(ref.licence_description)+' ('+ref.year+' #'+clean(ref.source_code)+') to '+clean(r.Class)+'. '+(valid?'The prior rate is for context only and is excluded from rankings and filters.':'No prior first-choice rate is available.');
  }else if(odds.seasonChanged){
    sub=odds.year+' prior dates';note='Season dates changed. The rate is from the previous season.';
  }else if(odds.pct===null){
    sub=actual?.first_choice_applicants===0?'No first-choice applicants':'No matching data';
    note=actual?.first_choice_applicants===0?(r.actual_results_match_reason==='season_changed_same_area_class'?'Dates changed. The previous draw had no first-choice applicants.':'No first-choice applicants in the latest draw.'):'No matching historical draw result.';
  }
  return {state,title,sub,note,priorClass:!!valid,missingHarvest:state==='new'?'Not yet recorded':'No matching data',quotaLabel:actual?bcActualTagsLabel(r):'Tentative tags',quota:actual?bcActualIssued(r):r.Tags,quotaBasis:actual?'Actual authorizations':'2026 tentative allocation'};
}
// Reviewed 2026–27 Schedule I starred items; see docs/bc-youth-eligibility-audit.json.
const BC_YOUTH_HUNTS = {"2151":["Rocky Mountain Elk","Grasmere Y","4-02","C","Aug 15-Aug 31","Antlerless"],"2152":["Rocky Mountain Elk","Creston Y","4-06*","B","Aug 15-Aug 31","Antlerless"],"2153":["Rocky Mountain Elk","Fort Steele Y","4-22**","E","Aug 15-Aug 31","Antlerless"],"7048":["Mule Deer","Cariboo Y","5-01","","Oct 1-Nov 30","Antlerless"],"7049":["Mule Deer","Cariboo Y","5-02","","Oct 1-Nov 30","Antlerless"],"7050":["Mule Deer","Cariboo Y","5-03","","Oct 1-Nov 30","Antlerless"],"7051":["Mule Deer","Cariboo Y","5-13","","Oct 1-Nov 30","Antlerless"],"7052":["Mule Deer","Cariboo Y","5-14","","Oct 1-Nov 30","Antlerless"],"2205":["Rocky Mountain Elk","Prince George Y","7-07*","","Oct 15-Nov 14","Antlerless"],"2206":["Rocky Mountain Elk","Prince George Y","7-12**","","Oct 15-Nov 14","Antlerless"],"2217":["Rocky Mountain Elk","Peace River Y","7-20","A*","Dec 1-Feb 28","Either Sex"],"7074":["Mule Deer","Okanagan Y","8-01","","Oct 20-Oct 31","Antlerless"],"7075":["Mule Deer","Okanagan Y","8-02","","Oct 20-Oct 31","Antlerless"],"7076":["Mule Deer","Okanagan Y","8-03","","Oct 20-Oct 31","Antlerless"],"7077":["Mule Deer","Okanagan Y","8-04","","Oct 20-Oct 31","Antlerless"],"7078":["Mule Deer","Okanagan Y","8-05","A","Oct 20-Oct 31","Antlerless"],"7079":["Mule Deer","Okanagan Y","8-05","B","Oct 20-Oct 31","Antlerless"],"7080":["Mule Deer","Okanagan Y","8-06","","Oct 20-Oct 31","Antlerless"],"7081":["Mule Deer","Okanagan Y","8-07","","Oct 20-Oct 31","Antlerless"],"7082":["Mule Deer","Okanagan Y","8-08","","Oct 20-Oct 31","Antlerless"],"7083":["Mule Deer","Okanagan Y","8-09","","Oct 20-Oct 31","Antlerless"],"7084":["Mule Deer","Okanagan Y","8-10","","Oct 20-Oct 31","Antlerless"],"7085":["Mule Deer","Okanagan Y","8-11","","Oct 20-Oct 31","Antlerless"],"7086":["Mule Deer","Okanagan Y","8-12","","Oct 20-Oct 31","Antlerless"],"7087":["Mule Deer","Okanagan Y","8-14","","Oct 20-Oct 31","Antlerless"],"7088":["Mule Deer","Okanagan Y","8-15","","Oct 20-Oct 31","Antlerless"],"7089":["Mule Deer","Okanagan Y","8-22","","Oct 20-Oct 31","Antlerless"],"7090":["Mule Deer","Okanagan Y","8-23","","Oct 20-Oct 31","Antlerless"],"7091":["Mule Deer","Okanagan Y","8-24","","Oct 20-Oct 31","Antlerless"],"7092":["Mule Deer","Okanagan Y","8-25","","Oct 20-Oct 31","Antlerless"]};
function bcIsYouthOnly(r) {
  const expected=BC_YOUTH_HUNTS[String(r?.Code??'').padStart(4,'0')];
  return !!expected&&[r.Species,r.Area,r.MU,r.Zone||'',r.Season,r.Class].every((v,i)=>v===expected[i]);
}
function bcYouthLabel(r) {return bcIsYouthOnly(r)?'<span class="hs-youth-only" title="Youth-only LEH: 18th birthday must fall on or after August 1 of the hunt year.">Youth Only</span>':'';}
// Reviewed 2026–27 season scope; docs/bc-archery-eligibility-audit.json.
const BC_ARCHERY_HUNTS = {"2001":["full","Roosevelt Elk","Vancouver Island","1-04","A***","Sept 1-Oct 10","Antlerless","","Synopsis lists archery-only; section 21 refers to either-sex elk. Check authorization and official rules."],"2002":["full","Roosevelt Elk","Vancouver Island","1-04","A***","Sept 1-Oct 10","Either sex","",""],"2003":["full","Roosevelt Elk","Vancouver Island","1-04","A***","Oct 15-Nov 10","Either sex","",""],"2004":["full","Roosevelt Elk","Vancouver Island","1-04","A***","Nov 15-Dec 10","Either sex","",""],"2005":["full","Roosevelt Elk","Vancouver Island","1-04","A***","Dec 15-Jan 10","Either sex","",""],"2006":["full","Roosevelt Elk","Vancouver Island","1-05","D***","Oct 10-Dec 15","Either sex","",""],"2007":["full","Roosevelt Elk","Vancouver Island","1-06","A***","Sept 10-Sept 30","Either sex","",""],"2008":["full","Roosevelt Elk","Vancouver Island","1-06","A***","Oct 10-Dec 24","Either sex","",""],"2009":["full","Roosevelt Elk","Vancouver Island","1-06","B***","Sept 10-Dec 15","Either sex","",""],"2010":["full","Roosevelt Elk","Vancouver Island","1-12","C","Sept 10-Dec 15","Either sex","",""],"2012":["check","Roosevelt Elk","Vancouver Island","1-04","B***","Dec 1-Dec 15","Antlerless","",""],"2013":["check","Roosevelt Elk","Vancouver Island","1-04","C***","Dec 1-Dec 15","Antlerless","",""],"2014":["check","Roosevelt Elk","Vancouver Island","1-05","C***","Dec 1-Dec 15","Antlerless","",""],"2031":["check","Roosevelt Elk","Vancouver Island","1-04","B***","Oct 10-Nov 20","Bull","",""],"2032":["check","Roosevelt Elk","Vancouver Island","1-04","C***","Oct 10-Nov 20","Bull","",""],"2033":["check","Roosevelt Elk","Vancouver Island","1-05","A***","Oct 10-Nov 29","Bull","",""],"2034":["check","Roosevelt Elk","Vancouver Island","1-05","B***","Oct 10-Nov 29","Bull","",""],"2035":["check","Roosevelt Elk","Vancouver Island","1-05","C***","Oct 10-Nov 20","Bull","",""],"2036":["check","Roosevelt Elk","Vancouver Island","1-06","D***","Oct 10-Nov 20","Bull","",""],"2062":["partial","Roosevelt Elk","Sechelt","2-05*","A***","Oct 1-Oct 9","Bull","",""],"2064":["full","Roosevelt Elk","Sechelt","2-05","C***","Oct 1-Oct 31","Bull","",""],"2065":["full","Roosevelt Elk","Sechelt","2-05","C***","Nov 1-Nov 30","Bull","",""],"2078":["full","Roosevelt Elk","Rainy-Grey","2-05","J***","Oct 1-Oct 31","Bull","",""],"2079":["full","Roosevelt Elk","Rainy-Grey","2-05","J***","Nov 1-Nov 30","Bull","",""],"2093":["full","Roosevelt Elk","Powell River","2-12","B***","Oct 1-Oct 31","Bull","",""],"2094":["full","Roosevelt Elk","Powell River","2-12","B***","Nov 1-Nov 30","Bull","",""],"2113":["check","Roosevelt Elk","Sechelt","2-05","C***","Oct 15-Nov 15","Antlerless","",""],"2114":["check","Roosevelt Elk","Sechelt","2-05","C***","Nov 16-Dec 15","Antlerless","",""],"2121":["check","Roosevelt Elk","Rainy-Grey","2-05","J***","Oct 1-Oct 31","Antlerless","",""],"2122":["check","Roosevelt Elk","Rainy-Grey","2-05","J***","Nov 1-Nov 30","Antlerless","",""],"2143":["full","Rocky Mountain Elk","Grasmere","4-02","C","Sept 1-Sept 9","Antlerless","",""],"2144":["full","Rocky Mountain Elk","Cranbrook","4-03*","I","Sept 1-Sept 9","Antlerless","",""],"2145":["full","Rocky Mountain Elk","Creston","4-06**","B","Sept 1-Sept 9","Antlerless","",""],"2146":["full","Rocky Mountain Elk","Fort Steele","4-22***","E","Sept 1-Sept 9","Antlerless","",""],"2151":["check","Rocky Mountain Elk","Grasmere Y","4-02","C","Aug 15-Aug 31","Antlerless","",""],"2152":["check","Rocky Mountain Elk","Creston Y","4-06*","B","Aug 15-Aug 31","Antlerless","",""],"2153":["check","Rocky Mountain Elk","Fort Steele Y","4-22**","E","Aug 15-Aug 31","Antlerless","",""],"2160":["full","Rocky Mountain Elk","Skeena","6-04","A*","Dec 1-Dec 15","Bull","",""],"2161":["full","Rocky Mountain Elk","Skeena","6-04","A*","Dec 16-Dec 31","Bull","",""],"2162":["full","Rocky Mountain Elk","Skeena","6-08","A*","Dec 1-Dec 15","Bull","",""],"2163":["full","Rocky Mountain Elk","Skeena","6-08","A*","Dec 16-Dec 31","Bull","",""],"2164":["full","Rocky Mountain Elk","Skeena","6-09","A*","Dec 1-Dec 15","Bull","",""],"2165":["full","Rocky Mountain Elk","Skeena","6-09","A*","Dec 16-Dec 31","Bull","",""],"2166":["full","Rocky Mountain Elk","Skeena","6-04","A*","Dec 1-Dec 15","Antlerless","",""],"2167":["full","Rocky Mountain Elk","Skeena","6-04","A*","Dec 16-Dec 31","Antlerless","",""],"2168":["full","Rocky Mountain Elk","Skeena","6-08","A*","Dec 1-Dec 15","Antlerless","",""],"2169":["full","Rocky Mountain Elk","Skeena","6-08","A*","Dec 16-Dec 31","Antlerless","",""],"2170":["full","Rocky Mountain Elk","Skeena","6-09","A*","Dec 1-Dec 15","Antlerless","",""],"2171":["full","Rocky Mountain Elk","Skeena","6-09","A*","Dec 16-Dec 31","Antlerless","",""],"4219":["full","Moose","Smithers","6-01","","Oct 1-Oct 19","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4220":["full","Moose","Smithers","6-02","","Oct 1-Oct 19","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4221":["full","Moose","Smithers","6-04","","Oct 1-Oct 19","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4222":["full","Moose","Smithers","6-04***","","Sept 1-Sept 9 & Nov 16-Nov 20","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4223":["full","Moose","Smithers","6-05","","Oct 1-Oct 19","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4224":["full","Moose","Smithers","6-06","","Oct 1-Oct 19","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4225":["full","Moose","Smithers","6-07","","Oct 1-Oct 19","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4226":["full","Moose","Smithers","6-08","","Oct 1-Oct 19","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4227":["full","Moose","Smithers","6-08**","","Sept 1-Sept 9 & Nov 16-Nov 20","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4228":["full","Moose","Smithers","6-09","","Oct 1-Oct 19","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4229":["full","Moose","Smithers","6-10*","A","Oct 1-Oct 19","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4230":["full","Moose","Smithers","6-10+","B","Sept 1-Sept 9 & Nov 16-Nov 20","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4231":["full","Moose","Smithers","6-15","A","Oct 1-Oct 19","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4232":["full","Moose","Smithers","6-30","A","Sept 1-Sept 9 & Nov 16-Nov 20","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"4233":["full","Moose","Smithers","6-30","A","Oct 1-Oct 19","Bull","","Schedule item numbering in s.27.3 differs from current Schedule I. Synopsis and named hunt dates support archery-only; verify authorization."],"2063":["partial","Roosevelt Elk","Sechelt","2-05*","A***","Oct 10-Nov 20","Bull","",""],"2092":["partial","Roosevelt Elk","Powell River","2-12**","A***","Oct 10-Nov 20","Bull","",""],"4089":["early","Moose","Kootenay","4-01","A","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4090":["early","Moose","Kootenay","4-01","B","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4091":["early","Moose","Kootenay","4-02","A","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4092":["early","Moose","Kootenay","4-02","B","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4093":["early","Moose","Kootenay","4-03","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4094":["early","Moose","Kootenay","4-04","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4095":["early","Moose","Kootenay","4-05","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4096":["early","Moose","Kootenay","4-06","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4097":["early","Moose","Kootenay","4-07","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4098":["early","Moose","Kootenay","4-08","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4099":["early","Moose","Kootenay","4-09","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4100":["early","Moose","Kootenay","4-14","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4101":["early","Moose","Kootenay","4-15","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4102":["early","Moose","Kootenay","4-16","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4103":["early","Moose","Kootenay","4-17","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4104":["early","Moose","Kootenay","4-18","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4105":["early","Moose","Kootenay","4-19","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4106":["early","Moose","Kootenay","4-20","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4107":["early","Moose","Kootenay","4-21","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4108":["early","Moose","Kootenay","4-22","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4109":["early","Moose","Kootenay","4-23","A","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4110":["early","Moose","Kootenay","4-23","B","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4111":["early","Moose","Kootenay","4-24","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4112":["early","Moose","Kootenay","4-25","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4113":["early","Moose","Kootenay","4-26","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4114":["early","Moose","Kootenay","4-27","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4115":["early","Moose","Kootenay","4-28","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4116":["early","Moose","Kootenay","4-29","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4117":["early","Moose","Kootenay","4-30","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4118":["early","Moose","Kootenay","4-31","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4119":["early","Moose","Kootenay","4-32","A","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4120":["early","Moose","Kootenay","4-32","B","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4121":["early","Moose","Kootenay","4-33","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4122":["early","Moose","Kootenay","4-34","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4123":["early","Moose","Kootenay","4-35","","Oct 15-Nov 15","Bull*","Sept 1-Oct 14",""],"4124":["early","Moose","Kootenay","4-36","","Sept 20-Nov 15","Bull**","Sept 1-Sept 19",""],"4125":["early","Moose","Kootenay","4-37","","Sept 20-Nov 15","Bull**","Sept 1-Sept 19",""],"4126":["early","Moose","Kootenay","4-38","D","Sept 20-Nov 15","Bull**","Sept 1-Sept 19",""],"4127":["early","Moose","Kootenay","4-38","E","Sept 20-Nov 15","Bull**","Sept 1-Sept 19",""],"4128":["early","Moose","Kootenay","4-38","F","Sept 20-Nov 15","Bull**","Sept 1-Sept 19",""],"4129":["early","Moose","Kootenay","4-39","D","Sept 20-Nov 15","Bull**","Sept 1-Sept 19",""],"4130":["early","Moose","Kootenay","4-39","E","Sept 20-Nov 15","Bull**","Sept 1-Sept 19",""],"4131":["early","Moose","Kootenay","4-39","F","Sept 20-Nov 15","Bull**","Sept 1-Sept 19",""],"4132":["early","Moose","Kootenay","4-40","","Sept 20-Nov 15","Bull**","Sept 1-Sept 19",""],"4345":["early","Moose","Prince George","7-02","","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4346":["early","Moose","Prince George","7-03","","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4347":["early","Moose","Prince George","7-04","","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4348":["early","Moose","Prince George","7-05","","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4349":["early","Moose","Prince George","7-06","","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4350":["early","Moose","Prince George","7-07","","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4351":["early","Moose","Prince George","7-08","","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4352":["early","Moose","Prince George","7-09","","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4353":["early","Moose","Prince George","7-10","","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4354":["early","Moose","Prince George","7-11","","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4355":["early","Moose","Prince George","7-12","A","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4356":["early","Moose","Prince George","7-12","B","Sept 10-Nov 5","Bull*","Sept 1-Sept 9",""],"4357":["early","Moose","Prince George","7-13","A","Sept 10-Oct 5","Bull*","Sept 1-Sept 9",""],"4359":["early","Moose","Prince George","7-13","B","Sept 10-Oct 5","Bull*","Sept 1-Sept 9",""],"4361":["early","Moose","Prince George","7-14","","Sept 10-Oct 5","Bull*","Sept 1-Sept 9",""],"4363":["early","Moose","Prince George","7-15","","Sept 10-Oct 5","Bull*","Sept 1-Sept 9",""],"5021":["early","Mountain Goat","Kootenay","4-01","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5022":["early","Mountain Goat","Kootenay","4-01","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5023":["early","Mountain Goat","Kootenay","4-01","C","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5024":["early","Mountain Goat","Kootenay","4-01","D","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5025":["early","Mountain Goat","Kootenay","4-01","E","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5026":["early","Mountain Goat","Kootenay","4-01","F","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5027":["early","Mountain Goat","Kootenay","4-02","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5028":["early","Mountain Goat","Kootenay","4-06","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5029":["early","Mountain Goat","Kootenay","4-16","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5030":["early","Mountain Goat","Kootenay","4-16","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5031":["early","Mountain Goat","Kootenay","4-16","C","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5032":["early","Mountain Goat","Kootenay","4-17","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5033":["early","Mountain Goat","Kootenay","4-17","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5034":["early","Mountain Goat","Kootenay","4-18","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5035":["early","Mountain Goat","Kootenay","4-19","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5036":["early","Mountain Goat","Kootenay","4-19","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5037":["early","Mountain Goat","Kootenay","4-20","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5038":["early","Mountain Goat","Kootenay","4-20","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5039":["early","Mountain Goat","Kootenay","4-20","C","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5040":["early","Mountain Goat","Kootenay","4-20","D","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5041":["early","Mountain Goat","Kootenay","4-21","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5042":["early","Mountain Goat","Kootenay","4-21","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5043":["early","Mountain Goat","Kootenay","4-22","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5044":["early","Mountain Goat","Kootenay","4-22","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5045":["early","Mountain Goat","Kootenay","4-22","C","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5046":["early","Mountain Goat","Kootenay","4-22","D","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5047":["early","Mountain Goat","Kootenay","4-22","E","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5048":["early","Mountain Goat","Kootenay","4-22","F","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5049":["early","Mountain Goat","Kootenay","4-22","G","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5050":["early","Mountain Goat","Kootenay","4-23","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5051":["early","Mountain Goat","Kootenay","4-23","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5052":["early","Mountain Goat","Kootenay","4-23","C","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5053":["early","Mountain Goat","Kootenay","4-23","E","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5054":["early","Mountain Goat","Kootenay","4-23","F","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5055":["early","Mountain Goat","Kootenay","4-23","G","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5056":["early","Mountain Goat","Kootenay","4-23","J","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5058":["early","Mountain Goat","Kootenay","4-24","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5059":["early","Mountain Goat","Kootenay","4-24","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5060":["early","Mountain Goat","Kootenay","4-24","C","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5061":["early","Mountain Goat","Kootenay","4-24","D","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5062":["early","Mountain Goat","Kootenay","4-24","E","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5063":["early","Mountain Goat","Kootenay","4-24","F","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5064":["early","Mountain Goat","Kootenay","4-25","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5065":["early","Mountain Goat","Kootenay","4-25","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5066":["early","Mountain Goat","Kootenay","4-25","C","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5067":["early","Mountain Goat","Kootenay","4-25","D","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5068":["early","Mountain Goat","Kootenay","4-25","E","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5069":["early","Mountain Goat","Kootenay","4-26","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5070":["early","Mountain Goat","Kootenay","4-26","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5071":["early","Mountain Goat","Kootenay","4-26","C","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5072":["early","Mountain Goat","Kootenay","4-26","D","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5073":["early","Mountain Goat","Kootenay","4-27","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5074":["early","Mountain Goat","Kootenay","4-27","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5075":["early","Mountain Goat","Kootenay","4-27","C","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5076":["early","Mountain Goat","Kootenay","4-31","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5077":["early","Mountain Goat","Kootenay","4-31","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5078":["early","Mountain Goat","Kootenay","4-32","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5079":["early","Mountain Goat","Kootenay","4-33","","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5080":["early","Mountain Goat","Kootenay","4-34","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5081":["early","Mountain Goat","Kootenay","4-34","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5082":["early","Mountain Goat","Kootenay","4-34","C","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5083":["early","Mountain Goat","Kootenay","4-35","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5084":["early","Mountain Goat","Kootenay","4-35","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5085":["early","Mountain Goat","Kootenay","4-36","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5086":["early","Mountain Goat","Kootenay","4-36","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5087":["early","Mountain Goat","Kootenay","4-37","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5088":["early","Mountain Goat","Kootenay","4-38","A","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5089":["early","Mountain Goat","Kootenay","4-38","B","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"5090":["early","Mountain Goat","Kootenay","4-38","C","Sept 10-Nov 30","Adult","Sept 1-Sept 9",""],"9001":["bowshot","Turkey","Kootenay","4-02","","Dec 1-Dec 31","Any turkey","",""],"9002":["bowshot","Turkey","Kootenay","4-03","","Dec 1-Dec 31","Any turkey","",""],"9003":["bowshot","Turkey","Kootenay","4-04","","Dec 1-Dec 31","Any turkey","",""],"9004":["bowshot","Turkey","Kootenay","4-05","","Dec 1-Dec 31","Any turkey","",""],"9005":["bowshot","Turkey","Kootenay","4-06","","Dec 1-Dec 31","Any turkey","",""],"9006":["bowshot","Turkey","Kootenay","4-07","","Dec 1-Dec 31","Any turkey","",""],"9007":["bowshot","Turkey","Kootenay","4-08","","Dec 1-Dec 31","Any turkey","",""],"9008":["bowshot","Turkey","Kootenay","4-09","","Dec 1-Dec 31","Any turkey","",""],"9009":["bowshot","Turkey","Kootenay","4-14","","Dec 1-Dec 31","Any turkey","",""],"9010":["bowshot","Turkey","Kootenay","4-15","","Dec 1-Dec 31","Any turkey","",""],"9011":["bowshot","Turkey","Kootenay","4-16","","Dec 1-Dec 31","Any turkey","",""],"9012":["bowshot","Turkey","Kootenay","4-17","","Dec 1-Dec 31","Any turkey","",""],"9013":["bowshot","Turkey","Kootenay","4-18","","Dec 1-Dec 31","Any turkey","",""],"9014":["bowshot","Turkey","Kootenay","4-19","","Dec 1-Dec 31","Any turkey","",""],"9015":["bowshot","Turkey","Kootenay","4-20","","Dec 1-Dec 31","Any turkey","",""],"9016":["bowshot","Turkey","Kootenay","4-21","","Dec 1-Dec 31","Any turkey","",""],"9017":["bowshot","Turkey","Kootenay","4-22","","Dec 1-Dec 31","Any turkey","",""],"9018":["bowshot","Turkey","Kootenay","4-23","","Dec 1-Dec 31","Any turkey","",""],"9019":["bowshot","Turkey","Kootenay","4-24","","Dec 1-Dec 31","Any turkey","",""],"9020":["bowshot","Turkey","Kootenay","4-25","","Dec 1-Dec 31","Any turkey","",""],"9021":["bowshot","Turkey","Kootenay","4-26","","Dec 1-Dec 31","Any turkey","",""],"9022":["bowshot","Turkey","Kootenay","4-27","","Dec 1-Dec 31","Any turkey","",""],"9023":["bowshot","Turkey","Kootenay","4-34","","Dec 1-Dec 31","Any turkey","",""],"9024":["bowshot","Turkey","Kootenay","4-35","","Dec 1-Dec 31","Any turkey","",""]};
function bcArcheryRecord(r) {
  const expected=BC_ARCHERY_HUNTS[String(r?.Code??'').padStart(4,'0')];
  return expected&&[r.Species,r.Area,r.MU,r.Zone||'',r.Season,r.Class].every((v,i)=>v===expected[i+1])?expected:null;
}
function bcArcheryRestriction(r) {return bcArcheryRecord(r)?.[0]||'';}
function bcAdditionalBowSeason(r) {return bcArcheryRecord(r)?.[7]||'';}
function bcSeasonOptions(r) {return [r.Season,bcAdditionalBowSeason(r)].filter(Boolean);}
function bcSeasonDisplay(r) {
  const extra=bcAdditionalBowSeason(r);
  return extra?'Bow: '+extra.replace(/-/g,'–')+' · Any Weapon: '+r.Season.replace(/-/g,'–'):r.Season||'—';
}
// Season bands carry the current hunt identity, not the historical reporting scope.
function bcHarvestSeasonBands(r) {
  const restriction=bcArcheryRestriction(r),extra=bcAdditionalBowSeason(r);
  const method=restriction==='full'?'bow':restriction==='partial'?'partial':restriction==='check'?'check':restriction==='bowshot'?'bowshot':'any';
  const ranges=(season,kind)=>bcSeasonIntervals(season,2026).map(([start,end])=>({start,end,kind}));
  return [...(extra?ranges(extra,'bow'):[]),...ranges(r.Season,method)];
}
function bcArcheryLabel(r) {
  const kind=bcArcheryRestriction(r);
  const labels={full:'Bow Only',partial:'Partial Bow Only',check:'Check Archery Rules',early:'Additional Bow Season',bowshot:'Bow or Shot Only'};
  const notes={full:'Listed as archery-only in the 2026–27 synopsis; check current rules.',partial:'Only portions of the area are archery-restricted. Check regulations.',check:'Archery restriction scope requires confirmation.',early:'Additional archery-only dates with this LEH authorization. Not a GOS privilege.',bowshot:'Bow or shot only under section 26.1.'};
  if(!labels[kind])return '';
  const note=bcArcheryRecord(r)?.[8]||notes[kind];
  return '<span class="hs-archery-only'+(kind==='early'?' hs-archery-extra':'')+'" title="'+note.replace(/&/g,'&amp;').replace(/"/g,'&quot;')+'">'+labels[kind]+'</span>';
}
function bcBowSeasonNote(r) {
  const extra=bcAdditionalBowSeason(r),note=bcArcheryRecord(r)?.[8];
  return extra?'<div class="hs-bow-season-dates"><strong>Archery</strong> '+extra.replace(/-/g,'–')+'<small>Included with this LEH authorization; verify current rules.</small></div>':note?'<p class="hs-bow-season-caution">'+note+'</p>':'';
}
function bcRestrictionLabels(r) {
  const labels=bcYouthLabel(r)+bcArcheryLabel(r);
  return labels?'<div class="hs-restriction-labels">'+labels+'</div>':'';
}
function bcHuntStatusNote(r) {const p=bcHuntPresentation(r);return p.note?'<div class="hs-bc-status-note"><span aria-hidden="true">ⓘ</span> '+p.note+'</div>':'';}
function bcActualIssued(r){return getBCActualResult(r)?.issued??null;}
function bcActualTagsLabel(r){const a=getBCActualResult(r);return a?a.year+' issued':'Actual issued';}
function bcActualResultFields(r){
  const a=getBCActualResult(r),ref=r?.prior_changed_class_result;
  const fields=[['2026 tentative quota',r.Tags??'—']];
  if(a){fields.unshift([a.year+' issued authorizations',a.issued??'—'],[a.year+' available authorizations',a.available??'—'],[a.year+' first-choice applicants',a.first_choice_applicants??'—'],[a.year+' first-choice winners',a.first_choice_winners??'—'],[a.year+' authorized animals',a.authorized_animals??'—']);}
  if(ref){fields.push([ref.year+' prior class (changed)',ref.licence_description],[ref.year+' prior-class issued',ref.issued??'—'],[ref.year+' prior-class first-choice success',bcFormatDrawOdds(ref.first_choice_success_pct)]);}
  return fields;
}
function bcActualResultNote(r) {
  if(r?.is_new)return 'New 2026–27 hunting opportunity. Draw and harvest statistics are not yet available; quota is tentative.';
  if(getBCActualResult(r)?.first_choice_applicants===0)return 'No first-choice applicants in the latest reported draw. Its first-choice success rate is undefined; issued authorizations may include second-choice winners.';
  if(r?.prior_changed_class_result)return 'Previous animal class differs. Prior-class results are context only and excluded from draw odds, rankings and filters.';
  if(r?.actual_results_match_reason==='season_changed_same_area_class')return 'Season dates changed since the latest actual results; historical rates are not a forecast for the current season.';
  if(!getBCActualResult(r))return 'No reliable actual draw result matched. Tentative quota is not a count of issued authorizations.';
  return 'Observed first-choice success = (first-pass + second-pass winners) / first-choice applicants. Reduced-odds rules and shared hunts can affect individual chances. Tentative quota is separate.';
}
function bcOddsForChart(r) {
  if(!getBCActualResult(r))return {};
  return Object.fromEntries(Object.entries(r.actual_draw_results||{}).filter(([y,x])=>+y<=BC_ACTUAL_ODDS_YEAR&&typeof x.first_choice_success_pct==='number'&&Number.isFinite(x.first_choice_success_pct)).map(([y,x])=>[y,x.first_choice_success_pct]));
}

// ── CHART VIEW STATE (10yr vs all-time toggle) ──
const _chartViewState = new Map(); // chartId → 'ten' | 'all'
(function injectChartToggleCSS() {
  if (document.getElementById('chart-toggle-css')) return;
  const s = document.createElement('style');
  s.id = 'chart-toggle-css';
  s.textContent = `
    .chart-toggle-wrap { position: relative; }
    .chart-toggle-pills {
      position: absolute; top: 2px; right: 0;
      display: flex; gap: 2px; z-index: 2;
    }
    .chart-toggle-btn {
      font-size: 10px; font-weight: 700; letter-spacing: 0.04em;
      padding: 2px 7px; border-radius: 20px; border: 1px solid var(--border);
      background: transparent; color: var(--text-muted);
      cursor: pointer; transition: background 0.15s, color 0.15s, border-color 0.15s;
      font-family: 'DM Sans', sans-serif;
    }
    .chart-toggle-btn:hover { border-color: var(--text-secondary); color: var(--text-secondary); }
    .chart-toggle-btn.active {
      background: var(--accent, #c47a1a); border-color: var(--accent, #c47a1a);
      color: #fff;
    }
  `;
  (document.head || document.documentElement).appendChild(s);
})();

// ── SAVED DRAWS STATE ──
let savedDraws = JSON.parse(localStorage.getItem('huntodds_saved') || '[]');
let abSavedDraws = JSON.parse(localStorage.getItem('huntodds_ab_saved') || '[]');
let compareMode = false;
let compareSelected = new Set();

// ── STAR / SAVE — BC ─────────────────────────────────────────
function isStarred(r) {
  if (!r) return false;
  const key = r._key || (r.Species + '_' + r.Class + '_' + (r.MU || '')).replace(/[\s\/\\'"]/g, '_');
  return savedDraws.some(s => s._key === key);
}

function toggleStar(i) {
  const r = filtered[i];
  if (!r) return;
  const key = r._key || (r.Species + '_' + r.Class + '_' + (r.MU || '')).replace(/[\s\/\\'"]/g, '_');
  const idx = savedDraws.findIndex(s => s._key === key);
  if (idx >= 0) {
    savedDraws.splice(idx, 1);
    import('./sync.js').then(m => m.syncRemoveBCDraw(key));
  } else {
    const entry = { ...r, _key: key };
    savedDraws.push(entry);
    import('./sync.js').then(m => m.syncSaveBCDraw(entry));
  }
  localStorage.setItem('huntodds_saved', JSON.stringify(savedDraws));
  updateSavedBadge();
  const btn = document.querySelector(`.star-btn[onclick*="toggleStar(${i})"]`);
  if (btn) {
    btn.classList.toggle('starred', idx < 0);
    btn.setAttribute('aria-pressed', String(idx < 0));
    const label = btn.querySelector('.hs-dc-save-label');
    if (label) label.textContent = idx < 0 ? 'Saved' : 'Save';
  }
}


// ── PAGE NAV ──

// The main tabs share one application shell and in-memory state. Paths identify
// major destinations, not transient detail views or individual filter settings.
window.HSAppRoutes = (() => {
  const paths = Object.freeze({home:'/',filter:'/bc-leh/',draws:'/bc-leh/',abProfile:'/alberta-draws/',abFilter:'/alberta-draws/',abDraws:'/alberta-draws/',map:'/interactive-map/',bcOpenSeasons:'/bc-gos/',saved:'/saved/'});
  const pages = Object.freeze({'/':'home','/bc-leh/':'filter','/alberta-draws/':'alberta','/interactive-map/':'map','/bc-gos/':'bcOpenSeasons','/saved/':'saved'});
  const legacy = {home:'home',draws:'filter',seasons:'bcOpenSeasons',maps:'map',saved:'saved'};
  let restoring = false;
  function resolve() {
    const url = new URL(location.href);
    if(url.hash.startsWith('#bcleh?'))return 'map';
    if(/^#bcgos\?/i.test(url.hash))return 'bcOpenSeasons';
    if(url.searchParams.get('map')==='interactive')return 'map';
    const tab=url.searchParams.get('hsTab');
    if(Object.hasOwn(legacy,tab))return legacy[tab];
    const path=url.pathname.replace(/\/+$/,'')+'/';
    return Object.hasOwn(pages,path)?pages[path]:'home';
  }
  function sync(page) {
    if(!Object.hasOwn(paths,page))return;
    const url=new URL(location.href),target=paths[page];
    const oldRoute=resolve();
    const legacyRoute=url.searchParams.get('map')==='interactive'||Object.hasOwn(legacy,url.searchParams.get('hsTab'));
    const matchingHash=(page==='map'&&url.hash.startsWith('#bcleh?'))||(page==='bcOpenSeasons'&&/^#bcgos\?/i.test(url.hash));
    const legacyHash=matchingHash&&url.pathname!==target;
    const canonicalize=restoring||legacyHash||(legacyRoute&&(oldRoute===page||(oldRoute==='alberta'&&target===paths.abProfile)))||url.pathname.replace(/\/+$/,'')+'/'===target;
    const changed=url.pathname!==target;
    url.pathname=target;
    if(legacyRoute){url.searchParams.delete('map');url.searchParams.delete('hsTab');}
    if(changed&&!canonicalize)url.search='';
    if(changed&&!matchingHash)url.hash='';
    if(url.href!==location.href){
      const state={...(history.state||{}),hsAppPage:page};
      if(canonicalize)history.replaceState(state,'',url.href);
      else history.pushState(state,'',url.href);
    }
    document.documentElement.classList.remove('hs-map-route-pending');
  }
  function restore(){
    restoring=true;
    try{
      const page=resolve();
      if(page==='map'&&location.hash.startsWith('#bcleh?')&&window.HSMapResearch?.restoreLEH())return;
      if(page==='bcOpenSeasons'&&/^#bcgos\?/i.test(location.hash)&&window.osApplySharedGOSView?.())return;
      // The Alberta profile is still required for personalized draw odds.
      showPage(page==='alberta'?(abProfile?'abFilter':'abProfile'):page);
    }finally{restoring=false;}
  }
  window.addEventListener('popstate',()=>{if(window.__HUNTSMART_MAIN_APP_READY__)restore();});
  return {resolve,sync,restore,paths};
})();

let pendingBCPageSerial = 0;
function showPage(page) {
  window.HSMapModeCamera?.navigation(page);
  const mapSplashKey=page==='map'?'fullMapLoading':page==='bcOpenSeasons'?'osMapLoading':null;
  const status=mapSplashKey&&document.getElementById(mapSplashKey)?.dataset.state;
  window.HSMapSplash?.enter(mapSplashKey,status==='ready');
  if(mapSplashKey&&(status==='ready'||status==='error'))window.HSMapSplash?.status(mapSplashKey,status);
  const navigationSerial = ++pendingBCPageSerial;
  if (window.__HS_GOS_EARLY_START__ && !DATA.length &&
      ['filter','draws','saved','map','drawDetail','compare'].includes(page)) {
    loadAppData().then(() => {
      if (navigationSerial === pendingBCPageSerial) window.showPage(page);
    }).catch(error => console.error('[HuntSmart draw navigation]',error));
    return;
  }
  window.HSAppRoutes.sync(page);
  const pages = ['homePage','filterPage','drawsPage','savedPage','mapPage',
                 'abProfilePage','abFilterPage','abDrawsPage','drawDetailPage',
                 'bcOpenSeasonsPage'];
  pages.forEach(id => {
    const el = document.getElementById(id);
    if (el) el.style.display = 'none';
  });
  const map = {
    home:'homePage', filter:'filterPage', draws:'drawsPage',
    saved:'savedPage', map:'mapPage',
    abProfile:'abProfilePage', abFilter:'abFilterPage', abDraws:'abDrawsPage',
    drawDetail:'drawDetailPage',
    bcOpenSeasons:'bcOpenSeasonsPage'
  };
  if (map[page]) { const el = document.getElementById(map[page]); if(el) el.style.display='block'; }

  // Desktop nav active states
  document.getElementById('navHome').classList.toggle('active', page==='home');
  const navBC = document.getElementById('navBC');
  if(navBC) navBC.classList.toggle('active', page==='filter'||page==='draws');
  const navBCOS = document.getElementById('navBCOS');
  if(navBCOS) navBCOS.classList.toggle('active', page==='bcOpenSeasons');
  const navMap = document.getElementById('navMap');
  if(navMap) navMap.classList.toggle('active', page==='map');
  const navAB = document.getElementById('navAlberta');
  if(navAB) navAB.classList.toggle('active', page==='abProfile'||page==='abFilter'||page==='abDraws');
  document.getElementById('navSaved').classList.toggle('active', page==='saved');

  // Mobile nav active states
  const mNavHome = document.getElementById('mNavHome');
  const mNavBC = document.getElementById('mNavBC');
  const mNavAB = document.getElementById('mNavAlberta');
  const mNavSaved = document.getElementById('mNavSaved');
  if(mNavHome) mNavHome.classList.toggle('active', page==='home');
  if(mNavBC) mNavBC.classList.toggle('active', page==='filter'||page==='draws');
  const mNavBCOS = document.getElementById('mNavBCOS');
  if(mNavBCOS) mNavBCOS.classList.toggle('active', page==='bcOpenSeasons');
  const mNavMap = document.getElementById('mNavMap');
  if(mNavMap) mNavMap.classList.toggle('active', page==='map');
  if(mNavAB) mNavAB.classList.toggle('active', page==='abProfile'||page==='abFilter'||page==='abDraws');
  if(mNavSaved) mNavSaved.classList.toggle('active', page==='saved');

  // Close hamburger menu
  closeNavMenu();

  if (page==='filter') { fpBuildChips(); fpBuildClassChips(); fpBuildMU(); fpBuildBapChips(); fpUpdateCta(); fpBcOpenMap(); }
  if (page==='draws') { buildMUList(); buildSpeciesChips(); buildClassChips(); loadWriteups().then(()=>applyFilters()); applyFilters(); _trackBCSearch('filter_bc'); }
  if (page==='saved') renderSavedPage();
  if (page==='map') { fullMapInit(); setTimeout(() => checkMobile(), 50); _trackBCSearch('map_main'); }
  if (page==='abProfile') renderAbProfilePage();
  if (page==='abFilter') {
    Promise.all([loadABTerrain(),loadABData(),loadABHarvest(),loadABElkHistory(),loadABMooseHistory(),loadABMuleDeerHistory(),loadABAntelopeHistory(),loadABWTDeerHistory(),loadABBisonHistory()]).then(()=>{
      abFpBuildChips(); abFpBuildClassChips(); abFpBuildWMU(); abFpUpdateCount();
    });
  }
  if (page==='abDraws') {
    Promise.all([loadABTerrain(),loadABData(),loadABHarvest(),loadABElkHistory(),loadABMooseHistory(),loadABMuleDeerHistory(),loadABAntelopeHistory(),loadABWTDeerHistory(),loadABBisonHistory()]).then(()=>{
      abApplyFilters();
      const _s = typeof abSelSpecies !== 'undefined' && abSelSpecies.size === 1 ? [...abSelSpecies][0] : 'All';
      if (window.HS && window.HS.trackSearch) window.HS.trackSearch('AB', _s, 'map_ab');
    });
    setTimeout(() => checkMobile(), 50);
  }
  if (page==='compare') renderComparePage();
  if (page==='bcOpenSeasons') { if (typeof initOpenSeasonsPage === 'function' && !(window.HSMapModeCamera?.get('gos')&&osMapInstance?.getLayer('os-wmu-fill'))) initOpenSeasonsPage(); }
  window.scrollTo(0,0);
}

function goToAlberta() {
  Promise.all([loadABTerrain(),loadABData(),loadABHarvest(),loadABElkHistory(),loadABMooseHistory(),loadABMuleDeerHistory(),loadABAntelopeHistory(),loadABWTDeerHistory(),loadABBisonHistory()]).then(() => {
    showPage(abProfile ? 'abFilter' : 'abProfile');
  });
}


function filterBySpecies(s) {
  selFpZoneCodes.clear();
  selSpecies.clear();
  selSpecies.add(s);
  showPage('draws');
  buildSpeciesChips();
  buildMUList();
  buildClassChips();
  applyFilters();
}


// ── FILTERS ──
function oddsClass(p) { return p >= 20 ? 'green' : p >= 5 ? 'yellow' : 'red'; }
function fmt(p) {
  if (isNaN(p)||p==null) return '?%';
  return (p>=10 ? Math.round(p) : p.toFixed(1)) + '%';
}
function fmtFill(f) {
  if (f==null||isNaN(f)) return null;
  return Math.round(f*100) + '%';
}
function fillClass(f) {
  if (f==null) return 'fill-none';
  if (f >= 0.70) return 'fill-high';
  if (f >= 0.40) return 'fill-mid';
  return 'fill-low';
}
function fillLabel(f) {
  if (f==null) return null;
  if (f >= 0.70) return 'High success';
  if (f >= 0.40) return 'Moderate';
  return 'Low success';
}
function buildMiniChart(yearlyData) {
  if (!yearlyData || Object.keys(yearlyData).length === 0) return '';
  const entries = Object.entries(yearlyData).sort((a,b)=>a[0]-b[0]).slice(-10);
  if (entries.length < 2) return '';
  const vals = entries.map(e => parseFloat(e[1]));
  const max = Math.max(...vals, 0.01);
  const bars = entries.map(([yr, val]) => {
    const h = Math.round((parseFloat(val)/max)*28);
    const pct = Math.round(parseFloat(val)*100);
    return `<div class="mc-bar" style="height:${h}px;background:#4ade80" title="${yr}: ${pct}%"></div>`;
  }).join('');
  return `<div class="mini-chart">${bars}</div>`;
}

function buildGreenBarChart(yearlyOdds, cardIndex, chartTitle, viewMode, abSpecies, abWmu) {
  if (!yearlyOdds || Object.keys(yearlyOdds).length === 0) return '';
  const allSorted = Object.entries(yearlyOdds)
    .filter(([y]) => String(y).slice(0,4) < '2025')  // exclude incomplete current year
    .sort((a,b) => String(a[0]).slice(0,4).localeCompare(String(b[0]).slice(0,4)));
  const hasExtra = allSorted.length > 10;
  const chartId = 'gbc_' + String(cardIndex).replace(/[^a-zA-Z0-9]/g, '_');
  const activeMode = viewMode || _chartViewState.get(chartId) || 'ten';
  const entries = activeMode === 'all' ? allSorted : allSorted.slice(-10);
  if (entries.length < 2) return '';

  const TITLE_H = 32;
  const W = 560, H = 170 + TITLE_H;
  const PAD_L = 46, PAD_R = 14, PAD_T = 22 + TITLE_H, PAD_B = 30;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const baseY = PAD_T + plotH;
  const TIP_H = 34, TIP_W = 64;

  const vals = entries.map(e => parseFloat(e[1]));
  const maxV = Math.max(...vals, 0.01);
  const n = entries.length;
  const slotW = plotW / n;

  // Compute avg + colour for title
  const rawAvg = vals.reduce((a, b) => a + b, 0) / vals.length;
  const avgPct = (rawAvg % 1 < 0.05 ? Math.round(rawAvg) : rawAvg.toFixed(1)) + '%';
  const avgCol = rawAvg >= 50 ? '#4ade80' : rawAvg >= 25 ? '#facc15' : '#f87171';
  const nYrsLP = n;

  // Y scale snapped to clean increments, strictly bounded to data
  const lpTickStep = maxV <= 15 ? 5 : maxV <= 30 ? 10 : maxV <= 60 ? 25 : 25;
  const lpMaxTick = Math.ceil(maxV / lpTickStep) * lpTickStep;
  const lpTicks = [];
  for (let t = 0; t <= lpMaxTick; t += lpTickStep) lpTicks.push(t);

  const gridLines = lpTicks.map(tick => {
    const ty = baseY - (tick / lpMaxTick) * plotH;
    if (tick === 0) return '<line x1="' + PAD_L + '" y1="' + ty.toFixed(1) + '" x2="' + (W - PAD_R) + '" y2="' + ty.toFixed(1) + '" stroke="#2a2e32" stroke-width="0.8"/>';
    return '<line x1="' + PAD_L + '" y1="' + ty.toFixed(1) + '" x2="' + (W - PAD_R) + '" y2="' + ty.toFixed(1) + '" stroke="#2a2e32" stroke-width="0.8"/>' +
      '<text x="' + (PAD_L - 8) + '" y="' + (ty + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" fill="#404850" font-family="DM Sans,sans-serif">' + tick + '%</text>';
  }).join('');

  const xAxisLine = '<line x1="' + PAD_L + '" y1="' + baseY + '" x2="' + (W - PAD_R) + '" y2="' + baseY + '" stroke="#2a2e32" stroke-width="1"/>';
  const yAxisLine = '<line x1="' + PAD_L + '" y1="' + PAD_T + '" x2="' + PAD_L + '" y2="' + baseY + '" stroke="#2a2e32" stroke-width="1"/>';

  const lollipops = entries.map(([yr, v], i) => {
    const fv = parseFloat(v);
    const cx = PAD_L + (i + 0.5) * slotW;
    const cy = baseY - Math.max(0, (fv / lpMaxTick) * plotH);
    const pct = fv % 1 < 0.05 ? Math.round(fv) + '' : fv.toFixed(1);
    const col = fv >= 50 ? '#4ade80' : fv >= 25 ? '#facc15' : '#f87171';
    const stemTop = Math.min(cy, baseY - 2);
    const tipX = Math.min(Math.max(cx - TIP_W / 2, PAD_L), W - PAD_R - TIP_W);
    const tipY = Math.max(cy - TIP_H - 10, PAD_T);
    return '<g onmouseenter="var t=this.querySelector(\'.lptip\');t.style.display=\'block\'" onmouseleave="var t=this.querySelector(\'.lptip\');t.style.display=\'none\'" style="cursor:default">' +
      '<line x1="' + cx.toFixed(1) + '" y1="' + baseY + '" x2="' + cx.toFixed(1) + '" y2="' + stemTop.toFixed(1) + '" stroke="' + col + '" stroke-width="2.5" stroke-linecap="round" opacity="0.5"/>' +
      '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="7" fill="' + col + '" opacity="0.95"/>' +
      '<circle cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) + '" r="2.8" fill="#111214"/>' +
      '<rect x="' + (cx - slotW/2).toFixed(1) + '" y="' + PAD_T + '" width="' + slotW.toFixed(1) + '" height="' + (plotH + PAD_B) + '" fill="transparent"/>' +
      '<g class="lptip" style="display:none;pointer-events:none">' +
      '<rect x="' + tipX.toFixed(1) + '" y="' + tipY.toFixed(1) + '" width="' + TIP_W + '" height="' + TIP_H + '" rx="4" fill="#1e293b" stroke="' + col + '" stroke-width="1.2"/>' +
      '<text x="' + (tipX + TIP_W/2).toFixed(1) + '" y="' + (tipY + 13).toFixed(1) + '" text-anchor="middle" font-size="9" font-weight="600" fill="#94a3b8" font-family="DM Sans,sans-serif">' + yr + '</text>' +
      '<text x="' + (tipX + TIP_W/2).toFixed(1) + '" y="' + (tipY + 27).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="' + col + '" font-family="DM Sans,sans-serif">' + pct + '%</text>' +
      '</g></g>';
  }).join('');

  const labelIdxs = new Set([0, n - 1]);
  if (n >= 5) labelIdxs.add(Math.floor(n / 2));
  const yearLabels = entries.map(([yr], idx) => {
    if (!labelIdxs.has(idx)) return '';
    const cx = PAD_L + (idx + 0.5) * slotW;
    return '<text x="' + cx.toFixed(1) + '" y="' + (H - 6) + '" text-anchor="middle" fill="#6b7a8d" font-size="11" font-family="DM Sans,sans-serif">' + String(yr).slice(0, 7) + '</text>';
  }).join('');

  // Title: left-aligned, plain part + coloured avg inline using tspan
  const gbcModeLabel = activeMode === 'all' ? 'ALL TIME' : 'LAST ' + nYrsLP + ' YRS';
  const titlePrefix = abWmu ? ('WMU ' + abWmu + ' HARVEST SUCCESS %') : 'HARVEST SUCCESS %';
  const basePart = titlePrefix + '  \u00b7  ' + gbcModeLabel + '  \u00b7  AVG ';
  const titleEl =
    '<text x="' + PAD_L + '" y="' + (TITLE_H - 6) + '" text-anchor="start" font-size="11" font-weight="700" fill="#6b7a8d" font-family="DM Sans,sans-serif" letter-spacing="0.03em">' +
    basePart +
    '<tspan fill="' + avgCol + '">' + avgPct + '</tspan>' +
    '</text>';

  const svgHtml = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" style="display:block;overflow:visible">' +
    titleEl + gridLines + xAxisLine + yAxisLine + lollipops + yearLabels + '</svg>';

  const btnTen = '<button onclick="event.stopPropagation();toggleChartView(\'' + chartId + '\',\'ten\',this)" class="chart-toggle-btn' + (activeMode==='ten'?' active':'') + '" data-mode="ten">10 YR</button>';
  const btnAll = '<button onclick="event.stopPropagation();toggleChartView(\'' + chartId + '\',\'all\',this)" class="chart-toggle-btn' + (activeMode==='all'?' active':'') + '" data-mode="all">ALL</button>';
  const speciesAttr = abSpecies ? ' data-ab-species="' + abSpecies + '"' : '';
  const wmuAttr = abWmu ? ' data-ab-wmu="' + abWmu + '"' : '';
  // Always wrap in toggle div (needed for data-* attrs and toggle to work);
  // only show pills when there are more than 10 years of data
  const pillsHTML = hasExtra ? '<div class="chart-toggle-pills">' + btnTen + btnAll + '</div>' : '';
  return '<div class="chart-toggle-wrap" data-chart-id="' + chartId + '" data-chart-type="harvest" data-card-index="' + cardIndex + '"' + speciesAttr + wmuAttr + '>' +
    pillsHTML +
    svgHtml + '</div>';
}
// ── CHART TOGGLE (10yr ↔ all-time) ──────────────────────────────────────────
function toggleChartView(chartId, mode, btn) {
  _chartViewState.set(chartId, mode);
  const wrap = document.querySelector('[data-chart-id="' + chartId + '"]');
  if (!wrap) return;

  // Update pill button states
  wrap.querySelectorAll('.chart-toggle-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });

  const chartType = wrap.dataset.chartType;
  const cardIndex = wrap.dataset.cardIndex;

  if (chartType === 'odds') {
    // Rebuild odds line chart
    const weightedAvg = wrap.dataset.weightedAvg ? parseFloat(wrap.dataset.weightedAvg) : null;
    // Find the source data from the draw record
    let yearlyData = null;
    // Try BC filtered draws first
    if (typeof filtered !== 'undefined') {
      const idx = parseInt(cardIndex);
      if (!isNaN(idx) && filtered[idx]) yearlyData = bcOddsForChart(filtered[idx]);
    }
    // Try detail page data
    if (!yearlyData && typeof _drawDetailData !== 'undefined' && _drawDetailData) {
      yearlyData = _drawDetailData.type === 'BC' ? bcOddsForChart(_drawDetailData.data)
                 : _drawDetailData.type === 'AB' ? _drawDetailData.data.yearlyOddsObj : null;
    }
    if (!yearlyData) return;
    const newSvg = buildOddsLineChart(yearlyData, cardIndex, weightedAvg, null, mode);
    wrap.outerHTML = newSvg;
  } else if (chartType === 'harvest') {
    // Rebuild harvest bar chart
    let yearlyData = null;
    const abSpecies = wrap.dataset.abSpecies || null;
    const abWmu = wrap.dataset.abWmu || null;

    // Try AB history lookup first (if this is an AB harvest chart)
    if (abSpecies && abWmu) {
      const s = abSpecies.toLowerCase();
      let histObj = null;
      if (s === 'elk' && typeof AB_ELK_HISTORY !== 'undefined') histObj = AB_ELK_HISTORY?.[abWmu];
      else if (s === 'moose' && typeof AB_MOOSE_HISTORY !== 'undefined') histObj = AB_MOOSE_HISTORY?.[abWmu];
      else if (['mule deer','muledeer','mule_deer'].includes(s) && typeof AB_MULEDEER_HISTORY !== 'undefined') histObj = AB_MULEDEER_HISTORY?.[abWmu];
      else if (['antelope','pronghorn','pronghorn antelope'].includes(s) && typeof AB_ANTELOPE_HISTORY !== 'undefined') histObj = AB_ANTELOPE_HISTORY?.[abWmu];
      else if (['white-tailed deer','white tailed deer','whitetail','whitetailed deer','white-tail'].includes(s) && typeof AB_WTDEER_HISTORY !== 'undefined') histObj = AB_WTDEER_HISTORY?.[abWmu];
      else if (s.includes('bison') && typeof AB_BISON_HISTORY !== 'undefined' && AB_BISON_HISTORY) {
        histObj = Object.fromEntries(AB_BISON_HISTORY.map(r => [r.season, r.pct]));
      }
      if (histObj) yearlyData = Object.fromEntries(Object.entries(histObj).sort((a,b) => +a[0] - +b[0]));
    }

    // Try BC filtered draws
    if (!yearlyData && typeof filtered !== 'undefined') {
      const numIdx = parseInt(cardIndex.replace(/\D/g,''));
      if (!isNaN(numIdx) && filtered[numIdx]) {
        const raw = filtered[numIdx].yearly_fill_rates || {};
        yearlyData = Object.fromEntries(Object.entries(raw).map(([y,v])=>[y,parseFloat(v)*100]));
      }
    }
    // Try detail page BC harvest
    if (!yearlyData && typeof _drawDetailData !== 'undefined' && _drawDetailData && _drawDetailData.type === 'BC') {
      const raw = _drawDetailData.data.yearly_fill_rates || {};
      yearlyData = Object.fromEntries(Object.entries(raw).map(([y,v])=>[y,parseFloat(v)*100]));
    }
    if (!yearlyData) return;
    const newSvg = buildGreenBarChart(yearlyData, cardIndex, null, mode, abSpecies, abWmu);
    wrap.outerHTML = newSvg;
  }
}

// ── Compute 10yr harvest avg from bar chart data (single source of truth for badge) ──
function computeHarvestSummary(yearlyData) {
  if (!yearlyData) return null;
  const values = Object.entries(yearlyData)
    .filter(([year]) => String(year).slice(0,4) < '2025') // exclude incomplete current year
    .sort((a,b) => String(a[0]).slice(0,4).localeCompare(String(b[0]).slice(0,4)))
    .slice(-10)
    .map(([, value]) => parseFloat(value))
    .filter(value => Number.isFinite(value) && value >= 0);
  if (!values.length) return null;
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  // BC stores fractions and AB historical files store percentages.
  const scale = values.every(value => value <= 1) ? 100 : 1;
  return { rate: Math.round(mean * scale), years: values.length };
}

function computeHarvestAvg(yearlyData) {
  return computeHarvestSummary(yearlyData)?.rate ?? null;
}

function computeABHarvestAvg(species, wmu) {
  const s=abHarvestSummary(abHarvestHistoryForChoice({species,wmu},null).data);
  return s.rate===null?null:Math.round(s.rate*10)/10;
}

// Cached version — reset when AB data reloads
const _abHarvestAvgCache = new Map();
function computeABHarvestAvgCached(species, wmu) {
  const key = species + '||' + wmu;
  if (_abHarvestAvgCache.has(key)) return _abHarvestAvgCache.get(key);
  const v = computeABHarvestAvg(species, wmu);
  _abHarvestAvgCache.set(key, v);
  return v;
}


function buildOddsLineChart(yearlyOdds, cardIndex, weightedAvg, chartTitle, viewMode) {
  if (!yearlyOdds || Object.keys(yearlyOdds).length === 0) return '';
  const allSorted = Object.entries(yearlyOdds).sort((a,b) => +a[0] - +b[0])
    .filter(e => isFinite(parseFloat(e[1])) && parseFloat(e[1]) >= 0 && parseFloat(e[1]) <= 100);
  const hasExtra = allSorted.length > 10;
  const chartId = 'olc_' + String(cardIndex).replace(/[^a-zA-Z0-9]/g, '_');
  const activeMode = viewMode || _chartViewState.get(chartId) || 'ten';
  const entries = activeMode === 'all' ? allSorted : allSorted.slice(-10);
  if (entries.length < 2) return '';

  const TITLE_H = 32;
  const W = 560, H = 140 + TITLE_H, PAD_L = 46, PAD_R = 14, PAD_T = 22 + TITLE_H, PAD_B = 24;
  const plotW = W - PAD_L - PAD_R;
  const plotH = H - PAD_T - PAD_B;
  const baseY = PAD_T + plotH;
  const TIP_H = 34, TIP_W = 64;

  const vals = entries.map(e => parseFloat(e[1]));
  const maxV = Math.max(...vals, 0.01);
  const minYr = +entries[0][0];
  const maxYr = +entries[entries.length - 1][0];
  const yrSpan = maxYr - minYr || 1;
  const nYrsOL = entries.length;

  // Y scale snapped to clean increments, strictly bounded to data
  const olTickStep = maxV <= 15 ? 5 : maxV <= 30 ? 10 : maxV <= 60 ? 25 : 25;
  const olMaxTick = Math.ceil(maxV / olTickStep) * olTickStep;
  const olTicks = [];
  for (let t = 0; t <= olMaxTick; t += olTickStep) olTicks.push(t);

  const pts = entries.map(([yr, v]) => ({
    x: PAD_L + ((+yr - minYr) / yrSpan) * plotW,
    y: PAD_T + plotH - (parseFloat(v) / olMaxTick) * plotH,
    yr: yr, v: parseFloat(v)
  }));

  const segments = [];
  let seg = [pts[0]];
  for (let i = 1; i < pts.length; i++) {
    if (+pts[i].yr - +pts[i-1].yr > 2) { segments.push(seg); seg = [pts[i]]; }
    else seg.push(pts[i]);
  }
  segments.push(seg);

  const linePath = segments.map(s =>
    'M' + s[0].x.toFixed(1) + ',' + s[0].y.toFixed(1) +
    s.slice(1).map(p => ' L' + p.x.toFixed(1) + ',' + p.y.toFixed(1)).join('')
  ).join(' ');

  const fillPath = segments.filter(s => s.length > 1).map(s =>
    'M' + s[0].x.toFixed(1) + ',' + baseY.toFixed(1) +
    ' L' + s[0].x.toFixed(1) + ',' + s[0].y.toFixed(1) +
    s.slice(1).map(p => ' L' + p.x.toFixed(1) + ',' + p.y.toFixed(1)).join('') +
    ' L' + s[s.length-1].x.toFixed(1) + ',' + baseY.toFixed(1) + ' Z'
  ).join(' ');

  const labelIdxs = new Set([0, pts.length - 1]);
  if (pts.length >= 5) labelIdxs.add(Math.floor(pts.length / 2));
  if (pts.length >= 9) { labelIdxs.add(Math.floor(pts.length / 4)); labelIdxs.add(Math.floor(3 * pts.length / 4)); }
  const yearLabels = pts.filter((_, i) => labelIdxs.has(i))
    .map(p => '<text x="' + p.x.toFixed(1) + '" y="' + (H - 2) + '" text-anchor="middle" fill="#6b7a8d" font-size="11" font-family="DM Sans,sans-serif">' + p.yr + '</text>')
    .join('');

  const gridLinesY = olTicks.map(tick => {
    const ty = baseY - (tick / olMaxTick) * plotH;
    if (tick === 0) return '<line x1="' + PAD_L + '" y1="' + ty.toFixed(1) + '" x2="' + (W - PAD_R) + '" y2="' + ty.toFixed(1) + '" stroke="#2a2e32" stroke-width="0.8"/>';
    return '<line x1="' + PAD_L + '" y1="' + ty.toFixed(1) + '" x2="' + (W - PAD_R) + '" y2="' + ty.toFixed(1) + '" stroke="#2a2e32" stroke-width="0.8"/>' +
      '<text x="' + (PAD_L - 8) + '" y="' + (ty + 3.5).toFixed(1) + '" text-anchor="end" font-size="10" fill="#404850" font-family="DM Sans,sans-serif">' + tick + '%</text>';
  }).join('');

  const xAxisLineOL = '<line x1="' + PAD_L + '" y1="' + baseY + '" x2="' + (W - PAD_R) + '" y2="' + baseY + '" stroke="#2a2e32" stroke-width="1"/>';
  const yAxisLineOL = '<line x1="' + PAD_L + '" y1="' + PAD_T + '" x2="' + PAD_L + '" y2="' + baseY + '" stroke="#2a2e32" stroke-width="1"/>';

  const olAvgCol = weightedAvg != null ? (weightedAvg >= 50 ? '#4ade80' : weightedAvg >= 25 ? '#facc15' : '#f87171') : '#4a7fd4';
  const olAvgFmt = weightedAvg != null ? (weightedAvg % 1 < 0.05 ? Math.round(weightedAvg) : weightedAvg.toFixed(1)) + '%' : null;
  const olModeLabel = activeMode === 'all' ? 'ALL TIME' : 'LAST ' + nYrsOL + ' YRS';
  const olBasePart = 'DRAW ODDS %  \u00b7  ' + olModeLabel + (olAvgFmt ? '  \u00b7  AVG ' : '');
  const titleElOL =
    '<text x="' + PAD_L + '" y="' + (TITLE_H - 6) + '" text-anchor="start" font-size="11" font-weight="700" fill="#6b7a8d" font-family="DM Sans,sans-serif" letter-spacing="0.03em">' +
    olBasePart +
    (olAvgFmt ? '<tspan fill="' + olAvgCol + '">' + olAvgFmt + '</tspan>' : '') +
    '</text>';

  let avgLine = '';
  if (weightedAvg != null && weightedAvg > 0) {
    const avgY = Math.max(PAD_T + 1, Math.min(baseY - 1, PAD_T + plotH - (weightedAvg / olMaxTick) * plotH));
    avgLine = '<line x1="' + PAD_L + '" y1="' + avgY.toFixed(1) + '" x2="' + (W - PAD_R) + '" y2="' + avgY.toFixed(1) + '" stroke="#4a7fd4" stroke-width="1.5" stroke-dasharray="4,3" opacity="0.8"/>';
  }

  const dots = pts.map(p => {
    const pct = p.v % 1 < 0.05 ? Math.round(p.v) + '' : p.v.toFixed(1);
    const tipX = Math.min(Math.max(p.x - TIP_W / 2, PAD_L), W - PAD_R - TIP_W);
    const tipY = Math.max(p.y - TIP_H - 8, PAD_T);
    return '<g onmouseenter="var t=this.querySelector(\'.odtip\');t.style.display=\'block\'" onmouseleave="var t=this.querySelector(\'.odtip\');t.style.display=\'none\'" style="cursor:default">' +
      '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="5" fill="#1a3a6e" stroke="#4a7fd4" stroke-width="2"/>' +
      '<circle cx="' + p.x.toFixed(1) + '" cy="' + p.y.toFixed(1) + '" r="12" fill="transparent"/>' +
      '<g class="odtip" style="display:none;pointer-events:none">' +
      '<rect x="' + tipX.toFixed(1) + '" y="' + tipY.toFixed(1) + '" width="' + TIP_W + '" height="' + TIP_H + '" rx="4" fill="#1e293b" stroke="#4a7fd4" stroke-width="1.2"/>' +
      '<text x="' + (tipX + TIP_W/2).toFixed(1) + '" y="' + (tipY + 13).toFixed(1) + '" text-anchor="middle" font-size="9" font-weight="600" fill="#94a3b8" font-family="DM Sans,sans-serif">' + p.yr + '</text>' +
      '<text x="' + (tipX + TIP_W/2).toFixed(1) + '" y="' + (tipY + 27).toFixed(1) + '" text-anchor="middle" font-size="12" font-weight="700" fill="#4a7fd4" font-family="DM Sans,sans-serif">' + pct + '%</text>' +
      '</g></g>';
  }).join('');

  const gradId = 'og' + String(cardIndex).replace(/[^a-zA-Z0-9]/g, '_');
  const svgHtml = '<svg viewBox="0 0 ' + W + ' ' + H + '" width="100%" preserveAspectRatio="xMidYMid meet" xmlns="http://www.w3.org/2000/svg" style="display:block;overflow:visible">' +
    '<defs><linearGradient id="' + gradId + '" x1="0" y1="0" x2="0" y2="1">' +
    '<stop offset="0%" stop-color="#1e4fa0" stop-opacity="0.3"/>' +
    '<stop offset="100%" stop-color="#1e4fa0" stop-opacity="0.02"/>' +
    '</linearGradient></defs>' +
    titleElOL + gridLinesY + xAxisLineOL + yAxisLineOL +
    '<path d="' + fillPath + '" fill="url(#' + gradId + ')"/>' +
    avgLine +
    '<path d="' + linePath + '" fill="none" stroke="#2563c7" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>' +
    dots + yearLabels + '</svg>';

  if (!hasExtra) return svgHtml;

  const btnTen = '<button onclick="event.stopPropagation();toggleChartView(\'' + chartId + '\',\'ten\',this)" class="chart-toggle-btn' + (activeMode==='ten'?' active':'') + '" data-mode="ten">10 YR</button>';
  const btnAll = '<button onclick="event.stopPropagation();toggleChartView(\'' + chartId + '\',\'all\',this)" class="chart-toggle-btn' + (activeMode==='all'?' active':'') + '" data-mode="all">ALL</button>';
  return '<div class="chart-toggle-wrap" data-chart-id="' + chartId + '" data-chart-type="odds" data-card-index="' + cardIndex + '" data-weighted-avg="' + (weightedAvg||'') + '">' +
    '<div class="chart-toggle-pills">' + btnTen + btnAll + '</div>' +
    svgHtml + '</div>';
}
function onSlider(v) {
  selMinOdds = ODDS_STEPS[parseInt(v)];
  const d=document.getElementById('oddsDisplay'), u=document.getElementById('oddsUnit'), s=document.getElementById('oddsSubLabel');
  if (selMinOdds===0) { d.textContent='Any'; u.textContent=''; s.textContent='All draws'; }
  else { d.textContent=selMinOdds; u.textContent='%+'; s.textContent='Min '+selMinOdds+'% odds'; }
  applyFilters();
}

function buildSpeciesChips() {
  buildSpecialTagChips();
  syncSeasonDateControls();
  const all = [...new Set(DATA.map(r=>r.Species))].sort();
  document.getElementById('speciesChips').innerHTML = all.map(s =>
    `<div class="chip${selSpecies.has(s)?' active':''}" onclick="toggleSpecies('${s}')">${s}</div>`
  ).join('');
  document.getElementById('clearSpecies').classList.toggle('visible', selSpecies.size>0);
}

function bcDrawRegion(row) {
  return window.HSMapResearch.regionForMU(row.MU);
}

function openHuntMap() {
  const results = document.getElementById('drawsPage');
  if (!results?.getClientRects().length) return showPage('map');
  const units = [...selMUsFull].filter(mu=>!selMUs.size || selMUs.has(window.HSMapResearch.regionForMU(mu)));
  const region = selMUs.size===1 ? [...selMUs][0] : '';
  const species = selSpecies.size===1 ? [...selSpecies][0] : '';
  if (!units.length && selMUs.size>1) {
    for (const row of DATA) if (selMUs.has(bcDrawRegion(row))) units.push(bcNormalizeMU(row.MU));
  }
  const params = new URLSearchParams({region, species, wmu:[...new Set(units)].join(',')});
  window.HSMapResearch.openLEH(params);
}

function buildMUList() {
  const relevant = selSpecies.size===0 ? DATA : DATA.filter(r=>selSpecies.has(r.Species));
  const nums = [...new Set(relevant.map(bcDrawRegion))].sort();
  document.getElementById('muList').innerHTML = nums.map(n =>
    `<div class="mu-item${selMUs.has(n)?' active':''}" onclick="toggleMU('${n}')">
      <span class="mu-num">${n}</span>
      <span class="mu-name">${MU_NAMES[n]||''}</span>
    </div>`
  ).join('');
  document.getElementById('clearMU').classList.toggle('visible', selMUs.size>0);
}

function toggleSpecies(s) {
  if (selSpecies.has(s)) selSpecies.delete(s); else selSpecies.add(s);
  // Clear region filter when species changes — different species live in different
  // regions so a stale selMUs silently excludes valid draws (e.g. Thinhorn Sheep
  // are only in region 6 but Bighorn are in 3/4/8 — keeping region 4 selected
  // when adding Thinhorn hides all 6 Thinhorn draws)
  selMUs.clear();
  buildSpeciesChips(); buildMUList(); applyFilters();
}

function toggleMU(n) {
  if (selMUs.has(n)) selMUs.delete(n); else selMUs.add(n);
  buildMUList(); applyFilters();
}

function buildClassChips() {
  const wrap = document.getElementById('classChips');
  if (!wrap) return;
  ['Antlered','Antlerless','Any'].forEach(c => {
    // chips are static in HTML, just toggle active class
  });
  wrap.innerHTML = ['Antlered','Antlerless','Any'].map(c =>
    `<div class="chip${selClass.has(c)?' active':''}" onclick="toggleClass('${c}')">${c}</div>`
  ).join('');
  const cl = document.getElementById('clearClass');
  if (cl) cl.classList.toggle('visible', selClass.size > 0);
}
function toggleClass(c) {
  if (selClass.has(c)) selClass.delete(c); else selClass.add(c);
  buildClassChips(); applyFilters();
}

function clearFilter(type) {
  if (type==='species') { selSpecies.clear(); buildSpeciesChips(); buildMUList(); }
  if (type==='mu') { selFpZoneCodes.clear(); selMUs.clear(); selMUsFull.clear(); bcUpdateMapChips(); bcUpdateMapStyles(); buildMUList(); }
  if (type==='class') { selClass.clear(); buildClassChips(); }
  if (type==='special') { selSpecialTags.clear(); buildSpecialTagChips(); }
  if (type==='seasonDate') { selSeasonFrom=''; selSeasonTo=''; syncSeasonDateControls(); }
  applyFilters();
}

function setSort(mode) {
  sortMode = mode;
  document.getElementById('sortOddsBtn').classList.toggle('active', mode==='odds');
  const ssBtn = document.getElementById('sortSuccessBtn');
  if (ssBtn) ssBtn.classList.toggle('active', mode==='success');
  document.getElementById('sortSeasonBtn')?.classList.toggle('active', mode==='season');
  applyFilters();
}

function resetAll() {
  selFpZoneCodes.clear();
  selSpecialTags.clear(); selSeasonFrom=''; selSeasonTo=''; syncSeasonDateControls();
  selSpecies.clear(); selMUs.clear(); selMUsFull.clear(); selMinOdds=0; selMinHarvest=0; selClass.clear(); selOddsBands.clear();
    document.getElementById('oddsSlider').value=0;
  onSlider(0);
  bcUpdateMapChips(); bcUpdateMapStyles();
  buildSpeciesChips(); buildMUList(); buildClassChips(); applyFilters();
}

function applyFilters() {
  const q = (document.getElementById('search') ? document.getElementById('search').value : '').toLowerCase();
  const seasonYear=bcSeasonYear();
  filtered = DATA.filter(r => {
    if (selFpZoneCodes.size && !selFpZoneCodes.has(String(r.Code).padStart(4,'0'))) return false;
    if (selSpecialTags.size && !BC_SPECIAL_TAGS.some(tag=>selSpecialTags.has(tag.label)&&tag.matches(r))) return false;
    if (!bcMatchesSeasonDate(r,selSeasonFrom,selSeasonTo,seasonYear)) return false;
    if (selSpecies.size>0 && !selSpecies.has(r.Species)) return false;
    if (selMUs.size>0 && !selMUs.has(bcDrawRegion(r))) return false;
    if (!selFpZoneCodes.size && selMUsFull.size>0 && !selMUsFull.has(bcNormalizeMU(r.MU))) return false;
    if (selAreas.size>0 && !selAreas.has(r.Area)) return false;
    if (!bcMatchesMinOdds(r,selMinOdds)) return false;
    if (selOddsBands.size && !selOddsBands.has(bcHuntPresentation(r).state==='established' ? bcOddsBand(getBCDrawOdds(r).pct) : '')) return false;
    if (selMinHarvest > 0) {
      const hr = computeHarvestAvg(r.yearly_fill_rates);
      if (hr === null || hr < selMinHarvest) return false;
    }
    if (selClass.size > 0) {
      const cls = (r.Class || '').toLowerCase();
      const match = [...selClass].some(c => {
        if (c === 'Antlered') return (cls.includes('antlered') || cls.includes('bull')) && !cls.includes('antlerless');
        if (c === 'Antlerless') return cls.includes('antlerless') || cls.includes('cow');
        if (c === 'Any') return !cls.includes('antlered') && !cls.includes('antlerless') && !cls.includes('bull') && !cls.includes('cow');
        return false;
      });
      if (!match) return false;
    }
    if (q) {
      const hay = [r.Species,r.MU,r.Area,r.Zone,r.Class,r.Season,r.Notes,r.MU_Name].join(' ').toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  sortMode=window.HSTrophySort?.sync(selSpecies,sortMode,filtered)??sortMode;
  // Season sort: Aug=earliest; pre-Aug months wrap to end
  if (sortMode==='trophy' && window.HSTrophySort) {
    window.HSTrophySort.sort(filtered);
  } else if (sortMode==='odds') {
    const odds = new Map(filtered.map(row => [row, getBCDrawOdds(row).pct ?? -1]));
    filtered.sort((a,b)=>odds.get(b)-odds.get(a));
  } else if (sortMode==='success') {
    filtered.sort((a,b) => {
      const fa = computeHarvestAvg(a.yearly_fill_rates);
      const fb = computeHarvestAvg(b.yearly_fill_rates);
      if (fb === null && fa === null) return 0;
      if (fb === null) return -1;
      if (fa === null) return 1;
      return fb - fa;
    });
  } else {
    filtered.sort((a,b)=>{
      const adj = v => { const n = v||9999; return n < 800 ? n + 1200 : n; };
      return adj(a.Season_Sort) - adj(b.Season_Sort);
    });
  }

  const tags=[];
  selSpecies.forEach(s=>tags.push(s));
  selMUs.forEach(m=>tags.push(m+' — '+(MU_NAMES[m]||'')));
  if (selMinOdds>0) tags.push('≥ '+selMinOdds+'%');


  let title='All Draws';
  if (selSpecies.size===1) title=[...selSpecies][0];
  else if (selSpecies.size>1) title=[...selSpecies].join(', ');
  document.getElementById('resultsTitle').textContent=title;
  document.getElementById('countDisplay').textContent=filtered.length.toLocaleString();
  const zoneFilter=document.getElementById('fpResultZoneFilter');if(zoneFilter){zoneFilter.hidden=!selFpZoneCodes.size;zoneFilter.textContent='LEH zone filter ×';}
  bcSyncOddsBandChips(); bcRenderActiveFilters();
  bcSetCardView((()=>{try{return localStorage.getItem('hsDrawsView');}catch(_){return '';}})()==='list'?'list':'cards');

  renderCards();
}

function toggleWriteup(btn) {
  const body = btn.nextElementSibling;
  const arrow = btn.querySelector('span');
  const open = body.style.display !== 'none';
  body.style.display = open ? 'none' : 'block';
  arrow.textContent = open ? '▾' : '▴';
}

function toggleCard(i) {
  const el=document.getElementById('exp-'+i);
  const btn=document.getElementById('expbtn-'+i);
  if (!el) return;
  const open=el.classList.contains('open');
  const viewLabel=btn&&btn.querySelector('.hs-dc-view-label');
  if (open) { el.classList.remove('open'); btn.setAttribute('aria-expanded','false'); btn.classList.remove('open'); if(viewLabel)viewLabel.textContent='View details'; }
  else {
    el.classList.add('open');
    btn.setAttribute('aria-expanded','true'); btn.classList.add('open'); if(viewLabel)viewLabel.textContent='Hide details';
    // Init the LEH zone map for this card if not already done
    const r = filtered[i];
    if (r && typeof bcCardMapInit === 'function') {
      const mapContainerId = 'lehMap_' + i + '_' + r.Code;
      const mapEl = document.getElementById(mapContainerId);
      if (mapEl && !mapEl._lehInited) {
        mapEl._lehInited = true;
        const s = (r.Species || '').toUpperCase();
        let speciesType = 'MOUNTAIN SHEEP';
        if (s.includes('GOAT'))                                        speciesType = 'MOUNTAIN GOAT';
        else if (s.includes('MOOSE'))                                  speciesType = 'MOOSE';
        else if (s.includes('ELK'))                                    speciesType = 'ELK';
        else if (s.includes('CARIBOU'))                                speciesType = 'CARIBOU';
        else if (s.includes('BEAR'))                                   speciesType = 'BLACK BEAR';
        else if (s.includes('MULE') || s.includes('BLACK-TAILED'))    speciesType = 'MULE DEER';
        else if (s.includes('WHITE-TAILED') || s.includes('WHITETAIL')) speciesType = 'WHITE-TAILED DEER';
        else if (s.includes('BISON'))                                  speciesType = 'BISON';
        else if (s.includes('TURKEY'))                                 speciesType = 'TURKEY';
        else if (s.includes('SHEEP') || s.includes('THINHORN') || s.includes('BIGHORN')) speciesType = 'MOUNTAIN SHEEP';
        bcCardMapInit(mapContainerId, r.MU, r.Zone || '', speciesType, r.Code);
      } else if (mapEl && mapEl._lehInited) {
        bcCardMapInvalidate(mapContainerId);
      }
    }
  }
}

function toggleSavedCard(key) {
  const el  = document.getElementById('saved-exp-' + key);
  const btn = document.getElementById('saved-expbtn-' + key);
  if (!el) return;
  const open = el.classList.contains('open');
  if (open) { el.classList.remove('open'); if (btn) btn.textContent = '▾ Show details'; }
  else {
    el.classList.add('open'); if (btn) btn.textContent = '▴ Hide details';
    const mapEl=el.querySelector('.hs-bc-zone-map');
    if (mapEl && typeof bcCardMapInit==='function') {
      if (!mapEl._lehInited) {
        mapEl._lehInited=true;
        bcCardMapInit(mapEl.id,mapEl.dataset.mu,mapEl.dataset.zone,mapEl.dataset.speciesType,mapEl.dataset.huntCode);
      } else if (typeof bcCardMapInvalidate==='function') bcCardMapInvalidate(mapEl.id);
    }
  }
}

// Builds expand HTML for a BC draw — used by both draw cards and saved cards
function buildBCExpandHTML(r, idPrefix) {
  const previewLocked=window.HSResearchPreview?.locked('BC',r)||false;
  const displayOdds=bcHuntPresentation(r),pct=displayOdds.title;
  const fr  = computeHarvestAvg(r.yearly_fill_rates);
  const frFmt = fr !== null ? fr + '%' : null;
  const frCls = fr !== null ? (fr >= 50 ? 'fill-high' : fr >= 25 ? 'fill-mid' : 'fill-low') : 'fill-none';

  const chartData = bcOddsForChart(r);
  const allEntries = Object.entries(chartData);
  const last10 = allEntries.sort((a,b)=>+a[0]-+b[0])
    .filter(e=>isFinite(parseFloat(e[1])) && parseFloat(e[1]) >= 0 && parseFloat(e[1]) <= 100);
  const nYrs = Math.min(last10.length, 10);
  // Explicit chart identity and layout: short odds histories return a bare SVG,
  // so inferring chart type from a toggle wrapper or sibling order is unsafe.
  const chartPanel=(kind,title,body)=>`<section class="hs-v4-chart-card hs-bc-history-card" data-bc-chart="${kind}"><h3 class="hs-v4-chart-title">${title}</h3>${body}</section>`;
  const oneYear=(year,value)=>`<div class="hs-v4-single-year"><strong>${bcFormatDrawOdds(value)}</strong><span>${year}</span><small>Only one recorded year. No historical trend can be inferred.</small></div>`;
  const oddsChartHTML=chartPanel('odds','Draw odds by year',last10.length===0
    ? '<div class="chart-label">No verified historical draw results.</div>'
    : last10.length===1 ? oneYear(last10[0][0],Number(last10[0][1]))
    : buildOddsLineChart(Object.fromEntries(last10),idPrefix,+(last10.slice(-10).reduce((sum,e)=>sum+Number(e[1]),0)/nYrs).toFixed(1),'Draw odds % by year'));
  const harvestEntries=Object.entries(r.yearly_fill_rates||{}).filter(([year,value])=>value!==null&&value!==''&&Number.isFinite(Number(value))&&Number(value)>=0&&Number(value)<=1).sort((a,b)=>+a[0]-+b[0]);
  const harvestChartHTML=previewLocked?'':chartPanel('harvest','Harvest success by year',harvestEntries.length===0
    ? '<div class="chart-label">No matching harvest data.</div>'
    : harvestEntries.length===1 ? oneYear(harvestEntries[0][0],Number(harvestEntries[0][1])*100)
    : buildGreenBarChart(Object.fromEntries(harvestEntries.map(([y,v])=>[y,Number(v)*100])),'bc'+idPrefix,'Harvest success % by year'));
  const historyHTML=`<div class="hs-bc-history-grid">${oddsChartHTML}${harvestChartHTML}</div>`;

  // Field information and restrictions are immediately visible, with all
  // existing source text preserved; never infer missing access conditions.
  const escapeField = value => String(value || '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const [terrain, access] = String(r.writeup || (typeof getWriteup==='function'?getWriteup(r):'') || '').split('|||').map(s=>s.trim());
  const writeupHTML = `<section class="hs-bc-terrain-panel" aria-label="Terrain and access">
    <h3 class="hs-bc-section-title">Terrain &amp; Access</h3>
    <div class="writeup-body tc-card">
      ${terrain ? `<div class="tc-section"><div class="tc-section-label">Terrain &amp; conditions</div><div class="tc-body">${escapeField(terrain)}</div></div>` : ''}
      ${!previewLocked && access ? `<div class="tc-section"><div class="tc-section-label">Access &amp; what to expect</div><div class="tc-body">${escapeField(access)}</div></div>` : ''}
      ${previewLocked?'<div class="tc-section"><p class="tc-body">Additional access and harvest context unlocks with hunt research.</p></div>':""}
      ${!terrain && !access ? '<div class="tc-section"><p class="tc-body">Terrain and access information is not available for this hunt.</p></div>' : ''}
    </div>
  </section>`;
  const notesHTML = r.Notes ? `<section class="hs-bc-hunt-notes" aria-label="Hunt notes and restrictions"><h3 class="hs-bc-section-title">Hunt notes &amp; restrictions</h3><div class="tc-warn"><span>${escapeField(r.Notes)}</span></div></section>` : '';

  // ── LEH Zone Map ──
  const mapContainerId = `lehMap_${idPrefix}_${r.Code}`;
  const mapSpeciesType = (() => {
    const s = (r.Species || '').toUpperCase();
    if (s.includes('SHEEP') || s.includes('THINHORN') || s.includes('BIGHORN')) return 'MOUNTAIN SHEEP';
    if (s.includes('GOAT'))    return 'MOUNTAIN GOAT';
    if (s.includes('MOOSE'))   return 'MOOSE';
    if (s.includes('ELK'))     return 'ELK';
    if (s.includes('CARIBOU')) return 'CARIBOU';
    if (s.includes('BEAR'))    return 'BLACK BEAR';
    if (s.includes('MULE') || s.includes('BLACK-TAILED')) return 'MULE DEER';
    if (s.includes('WHITE-TAILED') || s.includes('WHITETAIL')) return 'WHITE-TAILED DEER';
    if (s.includes('BISON'))   return 'BISON';
    if (s.includes('TURKEY'))  return 'TURKEY';
    return 'MOUNTAIN SHEEP';
  })();
  const hasZoneModifier = r.Zone && /[\*\+]/.test(r.Zone);
  const zoneLabel = r.Zone ? `Zone ${r.Zone} · MU ${r.MU}` : `MU ${r.MU}`;
  const mapHTML = `
    <div class="hs-bc-zone-panel" style="margin-top:12px;padding-top:12px;border-top:1px solid var(--border)">
      <div class="hs-leh-map-toolbar" style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px">
        <div class="hs-leh-map-zone" style="display:flex;align-items:center;gap:8px">
          <span style="font-size:10px;font-weight:700;text-transform:uppercase;letter-spacing:.08em;color:var(--text-muted)">Zone Map</span>
          <span style="display:inline-flex;align-items:center;gap:4px;background:rgba(240,180,41,.12);border:1px solid rgba(240,180,41,.4);color:#f0b429;font-size:10px;font-weight:700;padding:2px 8px;border-radius:20px">${zoneLabel}</span>${hasZoneModifier ? '<span style="font-size:9px;color:var(--text-muted,#666)">Partial area — see regs</span>' : ''}
        </div>
      </div>
      <div id="${mapContainerId}" class="hs-bc-zone-map" data-mu="${escapeField(r.MU)}" data-zone="${escapeField(r.Zone)}" data-species-type="${escapeField(mapSpeciesType)}" data-hunt-code="${escapeField(r.Code)}" style="height:280px;width:100%;border-radius:8px;overflow:hidden;background:#1a1a1a"></div>
        <div class="hs-leh-map-controls" style="display:flex;gap:5px;align-items:center;margin-top:8px">
          <button id="${mapContainerId}_btn_satellite" class="leh-map-btn active" onclick="event.stopPropagation();bcCardMapSetLayer('${mapContainerId}','satellite')">Satellite</button>
          <button id="${mapContainerId}_btn_topo" class="leh-map-btn" onclick="event.stopPropagation();bcCardMapSetLayer('${mapContainerId}','topo')">Topo</button>
        </div>
      <div id="${mapContainerId}_status" style="font-size:10px;color:var(--text-muted);padding:4px 2px;font-family:monospace"></div>
    </div>`;

    return `
    ${window.HSResearchPreview?.panel("BC",r)||""}
    ${previewLocked?'<div class="hs-bc-zone-panel" style="padding:20px;border:1px solid var(--border);border-radius:8px"><strong>Zone map locked</strong><p>Unlock hunt research to view this zone map and harvest history.</p></div>':mapHTML}${writeupHTML}${notesHTML}
    <div class="expand-grid">
      <div class="ei"><div class="ei-label">Full MU</div><div class="ei-val">${r.MU}</div></div>
      <div class="ei"><div class="ei-label">Draw Code</div><div class="ei-val">${r.Code}</div></div>
      <div class="ei"><div class="ei-label">Zone</div><div class="ei-val">${r.Zone||'—'}</div></div>
      <div class="ei"><div class="ei-label">Season</div><div class="ei-val">${bcSeasonDisplay(r)}</div></div>
      <div class="ei"><div class="ei-label">${displayOdds.sub}</div><div class="ei-val">${pct}</div></div>
      ${bcActualResultFields(r).map(([label,value])=>`<div class="ei"><div class="ei-label">${escapeField(label)}</div><div class="ei-val">${escapeField(String(value))}</div></div>`).join('')}<div class="ei ei-note">${bcActualResultNote(r)}</div>
      ${!previewLocked&&r.fill_rate_alltime!=null?`<div class="ei"><div class="ei-label">Harvest Success (all-time)</div><div class="ei-val">${fmtFill(r.fill_rate_alltime)} <span style="font-size:10px;color:${(r.fill_rate_years||0)>=10?'#4ade80':(r.fill_rate_years||0)>=4?'#facc15':'#f87171'}">(${r.fill_rate_years} yrs)</span></div></div>`:''}
    </div>
    ${historyHTML}${window.HSTrophyData?.bcMarkup(r)||window.HSPublicHarvest?.bcMarkup(r)||''}`;
}

function renderCards() {
  const grid=document.getElementById('cardsGrid');
  if (!filtered.length) {
    grid.dataset.renderToken=String((Number(grid.dataset.renderToken)||0)+1);
    grid.innerHTML=`<div class="empty"><div class="empty-title">No draws found</div><p>Try adjusting your filters.</p></div>`;
    return;
  }
  const show=filtered.slice(0,300);
  if (WRITEUPS) show.forEach(r=>{ if(!r.writeup){const k=`${r.Species}_${r.MU}_${r.Code}`;if(WRITEUPS[k])r.writeup=WRITEUPS[k];}});

  function buildBCCard(r,i) {
    const drawOdds = getBCDrawOdds(r);
    const presentation = bcHuntPresentation(r);
    const pct = presentation.title;
    const cls = drawOdds.pct===null?'':oddsClass(drawOdds.pct);
    const fr = computeHarvestAvg(r.yearly_fill_rates);
    const frFmt = fr !== null ? fr + '%' : null;
    const frCls = fr !== null ? (fr >= 50 ? 'fill-high' : fr >= 25 ? 'fill-mid' : 'fill-low') : 'fill-none';

    const expandHTML = buildBCExpandHTML(r, i);

    const band = presentation.state==='established' ? bcOddsBand(drawOdds.pct) : '';
    const verdict = band ? BC_ODDS_VERDICT[band] : presentation.state==='new' ? 'New hunt' : presentation.state==='revised' ? 'Changed hunt' : 'No recent result';
    const harvestText = fr!=null ? frFmt : presentation.missingHarvest;
    const harvestStat = `<span class="hs-dc-stat-v${fr!=null?' fill-pct':''}">${harvestText}</span>`;
    const drive = bcDriveText(r.MU);
    const regionNum = bcDrawRegion(r);
    const meter = band ? `<div class="hs-dc-meter" aria-hidden="true"><span style="left:${bcOddsMeterPos(drawOdds.pct).toFixed(1)}%"></span></div>` : '';
    const chevron = '<svg class="hs-dc-chev" width="14" height="14" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 9l6 6 6-6"/></svg>';

    return `<article class="card hs-bc-hunt-card hs-dcard hs-bc-state-${presentation.state} ${cls} hs-tone-${band||'none'}" style="position:relative">
      <div class="hs-dc-head">
        <div class="hs-dc-id">
          <div class="hs-dc-eyebrow">${r.Species}<span class="hs-dc-code"> · #${r.Code}</span></div>
          <h3 class="hs-dc-title">${r.Area||r.Species}</h3>
          <div class="hs-dc-sub">${r.Class}${r.Zone?' · Zone '+r.Zone:''}</div>
          ${bcRestrictionLabels(r)}
        </div>
        <div class="hs-dc-odds">
          <div class="hs-dc-pct">${pct}</div>
          <div class="hs-dc-verdict">${verdict}</div>
          <div class="hs-dc-basis">${presentation.sub}</div>
        </div>
      </div>
      ${meter}
      <div class="hs-dc-stats">
        <div class="hs-dc-stat"><span class="hs-dc-stat-l">${presentation.quotaLabel}</span><span class="hs-dc-stat-v">${presentation.quota??'—'}</span></div>
        <div class="hs-dc-stat" data-tooltip="Harvest Success Rate: % of drawn hunters who reported harvesting an animal, averaged over available years."><span class="hs-dc-stat-l">Harvest success</span>${window.HSResearchPreview?.badge("BC",r,harvestStat)??harvestStat}</div>
        ${drive?`<div class="hs-dc-stat hs-dc-stat-drive"><span class="hs-dc-stat-l">Drive</span><span class="hs-dc-stat-v">${drive}</span></div>`:''}
      </div>
      <div class="hs-dc-meta"><span>Region ${regionNum} ${MU_NAMES[regionNum]||''}</span><span>MU ${r.MU}</span><span>${bcAdditionalBowSeason(r)?'Any weapon: ':''}${r.Season}</span></div>
      ${sortMode==='trophy'?window.HSTrophySort?.card(r)||'':''}
      ${bcHuntStatusNote(r)}
      ${bcBowSeasonNote(r)}
      <div class="hs-dc-actions">
        <button type="button" class="expand-toggle hs-dc-view" id="expbtn-${i}" aria-expanded="false" aria-controls="exp-${i}" onclick="toggleCard(${i})"><span class="hs-dc-view-label">View details</span>${chevron}</button>
        <button type="button" class="star-btn hs-dc-save ${isStarred(r) ? 'starred' : ''}" aria-pressed="${isStarred(r)}" onclick="event.stopPropagation();toggleStar(${i});bcSyncSaveBtn(this)"><svg width="15" height="15" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor"><path d="m12 3 2.7 5.5 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.8 1-6.1-4.4-4.3 6.1-.9L12 3Z"/></svg><span class="hs-dc-save-label">${isStarred(r) ? 'Saved' : 'Save'}</span></button>
      </div>
      <div class="card-expand" id="exp-${i}">${expandHTML}</div>
    </article>`;
  }

  // Chunked render — paint first 30 cards immediately
  const CHUNK = 30;
  grid.dataset.renderToken=String((Number(grid.dataset.renderToken)||0)+1);
  grid.innerHTML = show.slice(0, CHUNK).map((r,i) => buildBCCard(r,i)).join('');
  if (filtered.length>300) {
    grid.innerHTML+=`<div class="overflow-note">Showing 300 of ${filtered.length.toLocaleString()} — refine filters for more specific results</div>`;
  }

  if (show.length > CHUNK) {
    let offset = CHUNK;
    const renderToken = grid.dataset.renderToken;
    const overflowNote = grid.lastElementChild && grid.lastElementChild.classList.contains('overflow-note') ? grid.lastElementChild : null;
    function renderNextBCChunk() {
      // Abort if a newer render has started
      if (String(grid.dataset.renderToken) !== String(renderToken)) return;
      if (offset >= show.length) return;
      if (!grid.isConnected) return;
      const batch = show.slice(offset, offset + CHUNK);
      const tmp = document.createElement('div');
      tmp.innerHTML = batch.map((r,j) => buildBCCard(r, offset+j)).join('');
      while (tmp.firstChild) {
        try {
          if (overflowNote && grid.contains(overflowNote)) grid.insertBefore(tmp.firstChild, overflowNote);
          else grid.appendChild(tmp.firstChild);
        } catch(e) { break; }
      }
      offset += CHUNK;
      if (offset < show.length) requestAnimationFrame(renderNextBCChunk);
    }
    requestAnimationFrame(renderNextBCChunk);
  }
}

// Startup handled in startApp()

// ── SEARCH TRACKING HELPER ───────────────────────────────────
function _trackBCSearch(method) {
  const species = selSpecies.size === 1 ? [...selSpecies][0] : (selSpecies.size === 0 ? 'All' : 'Multiple');
  if (window.HS && window.HS.trackSearch) window.HS.trackSearch('BC', species, method || 'filter_bc');
}

