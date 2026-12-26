/* Shared BC hunting-map research filters. No regulation or geometry mutation. */
(function(root){
  'use strict';
  const cleanMU=v=>String(v??'').trim().replace(/[\s*+]+$/,'').replace(/^([1-8])-0*(\d+)$/,'$1-$2');
  const regionForMU=v=>{
    const m=cleanMU(v).match(/^([1-8])-(\d+)$/);
    if(!m)return '';
    if(m[1]!=='7')return m[1];
    const n=Number(m[2]);
    return n>=1&&n<=18||n>=23&&n<=30||n>=37&&n<=41?'7A':n>=19&&n<=22||n>=31&&n<=36||n>=42&&n<=58?'7B':'';
  };
  const matchesRegion=(mu,region)=>!region||regionForMU(mu)===region||(region==='7'&&regionForMU(mu).startsWith('7'));
  const unique=values=>[...new Set(values.filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true}));
  const seasonOptions=r=>typeof bcSeasonOptions==='function'?bcSeasonOptions(r):[r.Season];
  const matchesLEH=(r,s,ignore={})=>matchesRegion(r.MU,s.region)&&
    (ignore.species||!s.species||r.Species===s.species)&&
    (ignore.cls||!s.cls||r.Class===s.cls)&&
    (ignore.season||!s.season||seasonOptions(r).includes(s.season));
  const trophySpecies=v=>({'Bighorn Mountain Sheep':'Bighorn Sheep','Thinhorn Mountain Sheep':'Thinhorn Sheep','Elk':'All Elk','Mountain Sheep':'All Mountain Sheep','Mule Deer (Black-tailed)':'Mule Deer'}[v]||v);
  const labels={'1':'Vancouver Island','2':'Lower Mainland','3':'Thompson','4':'Kootenay','5':'Cariboo','6':'Skeena','7A':'Omineca','7B':'Peace','8':'Okanagan'};
  const regionOptions=Object.entries(labels).map(([v,n])=>[v,'Region '+v+' · '+n]);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  // Display categories only: preserve exact source species names and filter values.
  const bigGame=new Set(['Bighorn Mountain Sheep','Bighorn Sheep','Bison','Black Bear','Bobcat','Caribou','Cougar','Elk','Rocky Mountain Elk','Roosevelt Elk','Fallow Deer','Grizzly Bear','Lynx','Moose','Mountain Goat','Mountain Sheep','Mule Deer','Mule Deer (Black-tailed)','Thinhorn Mountain Sheep','Thinhorn Sheep','White-tailed Deer','Wolf','Wolverine']);
  function gosSpeciesCategory(name){
    if(bigGame.has(name))return 'Big Game';
    if(/\b(?:ducks?|goose|geese|grouse|ptarmigan|pheasants?|quail|partridges?|snipe|coots?|brant|pigeons?|doves?|turkeys?|ravens?)\b/i.test(name))return 'Birds';
    return 'Small Game';
  }
  function groupedGosSpecies(choices){
    return ['Big Game','Small Game','Birds'].map(label=>[label,choices.filter(([v])=>gosSpeciesCategory(v)===label).sort((a,b)=>a[1].localeCompare(b[1],undefined,{sensitivity:'base',numeric:true}))]).filter(([,rows])=>rows.length);
  }
  function dropdown(key,label,choices,value,empty,groupSpecies=false){
    const option=([v,t])=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(t)+'</option>';
    const options=option(['',empty])+(groupSpecies?groupedGosSpecies(choices).map(([group,rows])=>'<optgroup label="'+esc(group)+'">'+rows.map(option).join('')+'</optgroup>').join(''):choices.map(option).join(''));
    return '<label class="hs-map-research-field"><span>'+esc(label)+'</span><select data-research-field="'+key+'"'+(choices.length?'':' disabled')+'>'+options+'</select></label>';
  }
  const asChoices=v=>unique(v).map(x=>[x,x]);
  function shell(mode,fields,summary,research){
    return '<section class="hs-map-research" aria-label="Hunt research filters"><div class="hs-map-research-modes"><button type="button" data-research-mode="leh" aria-pressed="'+(mode==='leh')+'">LEH</button><button type="button" data-research-mode="gos" aria-pressed="'+(mode==='gos')+'">GOS</button></div><div class="hs-map-research-title">Explore opportunities <button type="button" data-research-collapse="'+mode+'" class="hs-map-research-collapse" aria-label="Collapse research panel">−</button></div>'+fields+'<p class="hs-map-research-summary" aria-live="polite">'+esc(summary)+'</p>'+(research||'')+'<button type="button" class="hs-map-research-share" data-research-share="'+mode+'">Copy research link</button><span role="status" data-share-status></span></section>';
  }
  function mount(container,html){
    if(container._hsResearchMarkup===html)return;
    const field=container.contains(document.activeElement)?document.activeElement.dataset.researchField:'';
    const opened=new Set([...container.querySelectorAll('details[open]')].map(d=>d.dataset.view||d.querySelector('summary')?.textContent));
    container.innerHTML=html;container._hsResearchMarkup=html;
    for(const d of container.querySelectorAll('details'))if(opened.has(d.dataset.view||d.querySelector('summary')?.textContent))d.open=true;
    if(field)container.querySelector('[data-research-field="'+field+'"]')?.focus({preventScroll:true});
  }
  const stateLEH=()=>({region:fullMapResearchRegion,species:fullMapSelectedSpecies,cls:fullMapResearchClass,season:fullMapResearchSeason});
  const stateGOS=()=>({regions:osSelectedRegionKeys(),species:osSelSpecies,cls:osSelClass,opportunity:osSelectedOpportunity,wmu:osSelectedWMU});
  function historyMarkup(species,region,wmu,zone,options={}){
    if(!species)return '';
    const api=root.HSPublicHarvest;
    let html=api?.mapMarkup?.(species,region,wmu,!!wmu&&!options.compact)||'';
    const reportArea=wmu||(/^(?:[1-6]|7[AB]?|8)$/.test(region)?'r'+region:options.province?'all':'');
    if(wmu&&region)html+=(api?.mapMarkup?.(species,region,'')||'');
    if(region||wmu)html+=(api?.mapMarkup?.(species,'all','')||'');
    if(wmu)html+=(api?.extraMarkup?.(species,wmu)||'');
    html+=(api?.populationMarkup?.(species,region,wmu)||'');
    if(species==='Mule Deer (Black-tailed)')html+='<p class="hs-map-research-note">Government harvest and trophy records use the broader Mule Deer category; black-tailed deer are not separately identified.</p>';
    if(reportArea&&!options.omitTrophy)html+=root.HSTrophyData?.markup('BC',trophySpecies(species),reportArea,zone||'')||'';
    return html?'<p class="hs-map-research-note">Historical research covers reported species and areas, not the selected season or animal class unless specified in the data.</p>'+html:'';
  }
  // Verified against BC Reg 190/84, Schedule 4 (current Dec 1 2026).
  // Do not promote a generic/ambiguous method to Any Weapon.
  const reviewedGeneralGOS=[["8.1","Elk","6 Point Bulls","Sept 10","Oct 20","4-1 to 4-7, 4-20 to 4-26, 4-34 to 4-36, 4-40**"],["8.2","Elk","6 Point Bulls","Sept 10","Oct 5","4-08, 4-09, 4-14 to 4-19, 4-27 to 4-33, 4-37, 4-38**"],["13.1","Moose","Spike-fork Bulls","Sept 20","Oct 31","4-7 to 4-9, 4-14 to 4-18, 4-27 to 4-33, 4-36 to 4-40"],["13.2","Moose","Spike-fork Bulls","Oct 15","Oct 31","4-1 to 4-6, 4-19 to 4-26, 4-34, 4-35"]];
  function gosSeasonBands(rows,wmu,species){
    const month={jan:1,feb:2,mar:3,apr:4,may:5,jun:6,jul:7,aug:8,sep:9,sept:9,oct:10,nov:11,dec:12};
    const parse=s=>{const m=String(s||'').trim().match(/^([A-Za-z]+)\.?\s+(\d{1,2})$/);if(!m)return null;const mo=month[m[1].toLowerCase()],d=Number(m[2]);return mo&&d>=1&&d<=new Date(Date.UTC(2026,mo,0)).getUTCDate()?[mo,d]:null};
    const fmt=(y,v)=>y+'-'+String(v[0]).padStart(2,'0')+'-'+String(v[1]).padStart(2,'0');
    const out=new Map();
    if(!wmu||!species)return [];
    for(const r of rows||[]){
      if(r.source_edition!=='2026-2028'||r.species!==species||!String(r.management_units||'').split(',').some(mu=>cleanMU(mu)===cleanMU(wmu)))continue;
      const method=String(r.weapon_type||'').trim(),cls=String(r.class||'Unspecified class');
      const reviewed=r.source_region==='4'&&reviewedGeneralGOS.some(a=>a.every((v,i)=>v===r[['source_item','species','class','season_open','season_close','source_units'][i]]));
      let kind=method==='Bow Only'?'bow':method==='Youth Bow Only'?'youthbow':method==='Youth Only'?'youth':method==='Shotgun'?'shotgun':reviewed&&method==='General · verify restrictions'?'any':method==='General · verify restrictions'?'general':'methodcheck';
      let a=parse(r.season_open),b=parse(r.season_close);
      if(/^no closed season$/i.test(String(r.season_open||'').trim())){a=[1,1];b=[12,31]}
      if(!a||!b)continue;
      const start=fmt(2026,a),end=fmt(2026+(b[0]<a[0]||b[0]===a[0]&&b[1]<a[1]?1:0),b);
      const band={start,end,kind,cls};
      out.set(JSON.stringify(band),band);
    }
    return [...out.values()].sort((a,b)=>a.cls.localeCompare(b.cls)||a.start.localeCompare(b.start)||a.end.localeCompare(b.end)||a.kind.localeCompare(b.kind));
  }
  function contextHistory(target,species,region,wmu,zone,legal='',seasonContext=null){
    if(!target)return;
    target.hidden=!wmu||!species;
    if(target.hidden){mount(target,'');return;}
    const scope=zone?'Hunt zone '+wmu+zone:'WMU '+wmu;
    const trophy=root.HSTrophyData;
    const name=trophySpecies(species);
    const more=historyMarkup(species,region,wmu,zone,{compact:true,omitTrophy:true});
    const html='<section class="hs-context-history-inner"><div class="hs-context-history-heading"><strong>Historical research</strong><small>'+esc(scope)+'</small></div><div class="hs-context-registration-summary" data-context-summary aria-live="polite"><small>Loading registration summary…</small></div>'+(trophy?.markup('BC',name,wmu,zone,seasonContext)||'')+(legal||'')+(more?'<details class="hs-context-more"><summary>Additional harvest research</summary>'+more+'</details>':'')+'<details class="hs-context-more"><summary>Source &amp; methodology</summary><p>Draw odds and success are reported for individual hunts. Registration data are not total harvest estimates. WMU-level resident history includes all applicable seasons and is not zone-specific. Current zone geometry is not a verified historical boundary; consult official regulations.</p></details><button type="button" class="hs-map-research-share" data-research-share="'+(target.id==='hsGosHistory'?'gos':'leh')+'">Copy research link</button><span role="status" data-share-status></span></section>';
    if(target._hsResearchMarkup===html)return;
    mount(target,html);
    const summary=target.querySelector('[data-context-summary]');
    if(!summary||!trophy)return;
    const payload={province:'BC',species:name,wmu,window:'all',sex:'all',...(zone?{zone:wmu+zone}:{})};
    trophy.getSummary(payload).then(data=>{
      if(!summary.isConnected)return;
      const key=v=>String(v||'').replace(/^([1-8])-0(\d)/,'$1-$2');
      if(key(data.wmu)!==key(wmu)||key(data.zone)!==key(payload.zone))throw Error('Reporting area mismatch');
      const metric=trophy.preferredMetric(data.species,'BC',data.metrics||[]);
      const range=data.dateRange?data.dateRange.map(x=>x.slice(0,4)).join('–'):'';
      const perSide=/elk/i.test(name)&&metric?.key==='combinedAntlerPoints';
      const title=perSide?'Average points per side':metric?({'ageYears':'Average age','age':'Average age','tipSpreadIn':'Average antler spread','combinedAntlerPoints':'Average antler points','hornLongest':'Average longest horn'}[metric.key]||metric.label):'Measured animals';
      summary.innerHTML='<div class="hs-context-stat"><strong>'+esc(Number.isFinite(data.registrations)?data.registrations.toLocaleString('en-CA'):'—')+'</strong><span>Registrations</span><small>'+esc(range||'Reported records')+'</small></div><div class="hs-context-stat"><strong>'+esc(metric?trophy.metricValue(perSide?metric.mean/2:metric.mean,metric.unit):'—')+'</strong><span>'+esc(title)+'</span><small>'+esc(metric?(perSide?trophy.metricValue(metric.mean,metric.unit)+' total · ':'')+metric.n+' measured animals':'No usable measurements')+'</small></div>'+ (data.inferredRegistrations>0?'<small>'+esc(data.inferredRegistrations)+' historical registrations with geographically inferred subspecies.</small>':'');
    }).catch(()=>{if(summary.isConnected)summary.innerHTML='<small>No verified registration summary for this area.</small>';});
  }
  function configureLEHContext(wmu,region,count){
    const drawer=document.getElementById('fullMapResultsDrawer');
    if(!drawer)return;
    drawer.classList.toggle('hs-leh-context',!!wmu);
    if(fullMapProvince==='BC')sheet(drawer,'leh');
    drawer.classList.toggle('hs-single',fullMapProvince==='BC'&&count<2);
    drawer.classList.toggle('hs-bc-view',fullMapProvince==='BC');
    const header=drawer.querySelector('.fullmap-results-header');
    const opportunity=document.getElementById('hsLehOpportunityHeading');
    const sort=drawer.querySelector('.fullmap-results-sort-row');
    if(opportunity){opportunity.hidden=!wmu;if(wmu&&sort?.parentElement!==opportunity)opportunity.append(sort);else if(!wmu&&sort?.parentElement!==header)header.append(sort);}
    const modes=document.getElementById('hsLehContextModes');if(modes)modes.hidden=!wmu;
    const label=document.getElementById('hsLehRegionLabel');if(label){label.hidden=!wmu;label.textContent=wmu?'Region '+region+' · '+(labels[region]||'British Columbia'):'';}
    const c=document.getElementById('hsLehOpportunityCount');if(c)c.textContent=count+' '+(count===1?'draw':'draws');
    if(!wmu){const h=document.getElementById('hsLehHistory');if(h){h.hidden=true;mount(h,'');}}
  }
  function renderLEH(container){
    if(!container)return;
    if(fullMapProvince!=='BC'){window.HSBCRestrictions?.mountLEH(container,'');return;}
    const s=stateLEH(),selection=[...fullMapSelRegions].map(cleanMU);
    const region=s.region||(selection.length===1?regionForMU(selection[0]):'');
    const scope=DATA.filter(r=>matchesRegion(r.MU,region)&&(!selection.length||selection.some(mu=>cleanMU(r.MU)===mu)));
    const species=scope.map(r=>r.Species);
    const sr=scope.filter(r=>!s.species||r.Species===s.species);
    const cls=sr.map(r=>r.Class);
    const cr=sr.filter(r=>!s.cls||r.Class===s.cls);
    const seasons=cr.flatMap(r=>seasonOptions(r));
    const rows=cr.filter(r=>(!s.season||seasonOptions(r).includes(s.season))&&(!selection.length||selection.includes(cleanMU(r.MU)))&&_fullMapDrawMatchesLEHZone(r));
    const wmu=selection.length===1?selection[0]:'';
    const zone=wmu&&_fullMapSelectedLEHZone?.mu===wmu?_fullMapSelectedLEHZone.zoneLetter:'';
    const mus=[...new Set(rows.map(r=>cleanMU(r.MU)))];
    const availableZones=wmu&&s.species&&typeof _contextLEHFeatures!=='undefined'?_contextLEHFeatures.filter(f=>cleanMU(f.properties.mu)===cleanMU(wmu)&&cr.some(r=>String(f.properties.huntCodes).split(',').includes(String(r.Code).padStart(4,'0'))&&(!s.season||seasonOptions(r).includes(s.season)))).sort((a,b)=>a.properties.areaLabel.localeCompare(b.properties.areaLabel)):[];
    const colors={A:'#6fae87',B:'#bca16d',C:'#8e9cc1',D:'#a78bb9',E:'#75aab5',F:'#bc8c72',G:'#b18ab0'};
    const areaTitle=availableZones.every(f=>f.properties.zoneLetter)?'Hunt zones':'Hunt areas';
    const buttons=availableZones.length?'<div class="hs-context-zones"><span>'+areaTitle+' · '+availableZones.length+'</span><div class="hs-context-zone-buttons"><button type="button" data-context-zone="" aria-pressed="'+(!_fullMapSelectedLEHZone)+'">All</button>'+availableZones.map(f=>'<button type="button" data-context-zone="'+esc(f.properties.zoneLetter||f.id)+'" aria-pressed="'+(_fullMapSelectedLEHZone?.id===f.id)+'"><i style="background:'+(colors[f.properties.zoneLetter]||'#87a88a')+'"></i>'+esc(f.properties.areaLabel)+'</button>').join('')+'</div></div>':wmu&&s.species?'<div class="hs-context-zone-note">'+(_fullMapLEHLoading?'Loading hunt areas…':'No verified hunt boundary for this selection.')+'</div>':'';
    const refine=dropdown('class','Animal class',s.species?asChoices(cls):[],s.cls,'All classes')+dropdown('season','Season dates',s.species?asChoices(seasons):[],s.season,'All dates');
    const fields=(wmu?'<button type="button" class="hs-map-research-back" data-research-back="leh">← Region '+esc(region)+' overview</button>':dropdown('region','Region',regionOptions,region,'All BC')+dropdown('species','Species',asChoices(species),s.species,'All species'))+buttons+
      (s.species?'<details class="hs-refine hs-region-refine"><summary>'+esc([s.cls,s.season].filter(Boolean).join(' · ')||'Filter class & dates')+'</summary>'+refine+'</details>':'');
    configureLEHContext(wmu,region,rows.length);
    window.HSBCRestrictions?.mountLEH(container,wmu,s.species,region);
    if(wmu){
      const controls=(availableZones.length>1||_fullMapSelectedLEHZone?buttons:'')+
        (s.cls||unique(cls).length>1?dropdown('class','Animal class',asChoices(cls),s.cls,'All classes'):'')+
        (s.season||unique(seasons).length>1?dropdown('season','Season dates',asChoices(seasons),s.season,'All dates'):'');
      const compact='<section class="hs-map-research hs-leh-context-filters" aria-label="Hunt research filters">'+
        (controls?'<details class="hs-refine"><summary>'+esc([s.cls,s.season,zone?'Zone '+zone:''].filter(Boolean).join(' · ')||'Filter draws'+(availableZones.length>1?' · '+availableZones.length+' areas':''))+'</summary>'+controls+'</details>':'')+'<button type="button" class="hs-map-research-back" data-research-back="leh">← Region '+esc(region)+' overview</button></section>';
      mount(container,compact);
      const history=document.getElementById('hsLehHistory');
      contextHistory(history,s.species,region,wmu,zone,'',rows.length===1?rows[0]:null);
      if(history&&s.species&&!history.querySelector('.hs-pair')){
        history.insertAdjacentHTML('afterbegin',compareUnits('leh',s.species,wmu,DATA.filter(r=>r.Species===s.species&&matchesRegion(r.MU,region)).map(r=>r.MU)));
      }
    }else mount(container,shell('leh',fields,rows.length+' matching LEH opportunities · '+new Set(rows.map(r=>cleanMU(r.MU))).size+' WMUs. Only exact matched zone geometry is shown.',rankingMarkup(s.species,region,mus,'leh',rows)+historyMarkup(s.species,region,wmu,zone,{province:!selection.length&&!region})));
  }
  const legalBase='https://www.bclaws.gov.bc.ca/civix/document/id/lc/statreg/190_84_00_multi';
  const synopsisBase='https://www2.gov.bc.ca/assets/gov/sports-recreation-arts-and-culture/outdoor-recreation/fishing-and-hunting/hunting/regulations/hunting-trapping-synopsis';
  const synopsisRegions={'1':'1-vancouver-island','2':'2-lower-mainland','3':'3-thompson','4':'4-kootenay','5':'5-cariboo','6':'6-skeena','7A':'7a-omineca','7B':'7b-peace','8':'8-okanagan'};
  // A simple, exact list or same-region range is the only shape that
  // supports filtering. Keep every footnote in the displayed source text.
  function legalUnits(text,region){
    const source=String(text).replace(/\*/g,'').replace(/\s+(?:and|&)\s+/gi,',').replace(/;/g,',').trim();
    const out=new Set();
    for(const part of source.split(/\s*,\s*/)){
      const m=part.match(/^(\d)-0*(\d+)(?:\s+to\s+(\d)-0*(\d+))?$/i);
      if(!m||Number(m[1])!==region||(m[3]&&Number(m[3])!==region))return null;
      const a=Number(m[2]),b=m[4]?Number(m[4]):a;
      if(a<1||b>98||a>b)return null;
      for(let i=a;i<=b;i++)out.add(region+'-'+i);
    }
    return [...out];
  }
  const legalTaxa={'Moose':'MOOSE','Elk':'ELK','Bison':'BISON','Mountain Goat':'MOUNTAIN GOAT','Bighorn Mountain Sheep':'MOUNTAIN SHEEP','Thinhorn Mountain Sheep':'MOUNTAIN SHEEP','Mountain Sheep':'MOUNTAIN SHEEP','Mule Deer (Black-tailed)':'MULE (Black-tailed) DEER','White-tailed Deer':'WHITE-TAILED DEER','Turkey':'TURKEY','Black Bear':'BLACK BEAR','Bobcat':'BOBCAT','Cougar':'COUGAR','Lynx':'LYNX','Wolf':'WOLF','Wolverine':'WOLVERINE','Fallow Deer':'FALLOW DEER','Coyote':'COYOTE','Raccoon':'RACCOON','Snowshoe Hare':'SNOWSHOE HARE','Ptarmigan':'PTARMIGAN','California Quail':'CALIFORNIA QUAIL','Quail':'QUAIL','Common Snipe':'COMMON SNIPE','Coots':'COOTS','Ducks':'DUCKS','Brant':'BRANT','Raven':'RAVEN','Chukar Partridge':'CHUKAR PARTRIDGE','Columbian Ground Squirrel':'COLUMBIAN GROUND SQUIRREL','Sharp-Tailed Grouse':'SHARP-TAILED GROUSE'};
  function legalRows(data,name,region,wmu){
    const taxon=legalTaxa[name];
    if(name&&!taxon)return [];
    return (data.rows||[]).filter(r=>{
      if(region&&Number(region[0])!==r.region)return false;
      if(taxon&&!(name==='Turkey'?/^(?:BEARDED )?TURKEY(?: |$)/i.test(r.animal):r.animal.toLowerCase().startsWith(taxon.toLowerCase())))return false;
      const mus=legalUnits(r.units,r.region);
      if(wmu)return (!region||matchesRegion(wmu,region))&&(mus?mus.includes(cleanMU(wmu)):true);
      if(region&&/^7[AB]$/.test(region))return !mus||mus.some(mu=>regionForMU(mu)===region);
      return true;
    });
  }
  function legalMarkup(name,region,wmu){
    const scope=region||regionForMU(wmu)||'';
    const suffix=synopsisRegions[scope];
    const pdf=synopsisBase+(suffix?'-region-'+suffix:'')+'.pdf';
    return '<details class="hs-resident-history hs-legal-reference" data-legal-species="'+esc(name||'')+'" data-legal-region="'+esc(scope)+'" data-legal-wmu="'+esc(wmu||'')+'"><summary>Current Regulations · 2026–2028</summary><div class="hs-map-research-note">The map uses 2026–2028 reporting-WMU references. Highlighting is not a legal boundary or eligibility determination. Partial zones and complex date rules may appear only in the original reference. Consult the current official synopsis, its corrections, and the law before hunting. This schedule reference is not a complete eligibility check.</div><p><a href="'+pdf+'" target="_blank" rel="noopener noreferrer">Official '+(suffix?'regional':'BC')+' synopsis</a> · <a href="'+legalBase+(scope?'#Schedule'+scope[0]:'')+'" target="_blank" rel="noopener noreferrer">Hunting Regulation</a></p><div data-legal-body></div></details>';
  }
  let legalPromise;
  async function loadLegal(node){
    if(!node.open||node.dataset.loaded||node.dataset.loading)return;
    node.dataset.loading='1';const target=node.querySelector('[data-legal-body]');
    target.textContent='Loading provincial schedule reference…';
    try{
      if(!legalPromise)legalPromise=fetch('/public-harvest-history/bc/current-regulation-reference.json?v=2026-11-17').then(r=>{if(!r.ok)throw Error('Source unavailable');return r.json()}).then(d=>{if(d.schema!==1||d.consolidation!=='2026-11-17'||d.rows?.length!==317)throw Error('Invalid reference');return d}).catch(e=>{legalPromise=null;throw e});
      const data=await legalPromise;if(!node.isConnected)return;
      const {legalSpecies:name,legalRegion:region,legalWmu:wmu}=node.dataset;
      const rows=legalRows(data,name,region,wmu);
      target.replaceChildren();
      const el=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
      target.append(el('p','Provincial schedule cells · consolidation Nov. 17, 2026','trophy-caption'));
      if(!rows.length)target.append(el('p','No simple matching table row in this reference. This does not establish that hunting is closed; check the complete official rules.'));
      for(const r of rows){
        const card=el('div',null,'hs-research-meta');
        card.append(el('strong',r.animal+(!legalUnits(r.units,r.region)?' · complex area reference (not necessarily this WMU)':'')),el('span',r.season),el('small','MUs '+r.units+' · bag limit '+r.bag+' · Schedule '+r.region+', item '+r.item));
        target.append(card);
      }
      target.append(el('p','Legal table references preserve the source animal class, units, dates and bag limit. Method restrictions, youth seasons, closures, footnotes, area maps, provincial limits, federal migratory-bird rules and later amendments may change eligibility. Mountain sheep rows do not identify subspecies. Read the original regulation and current synopsis.','trophy-caption'));
      node.dataset.loaded='1';
    }catch(e){target.textContent='Current reference unavailable. Use the official links above.'}
    finally{delete node.dataset.loading}
  }
  function renderGOS(container){
    if(!container)return;
    const s=stateGOS();
    // Use the current source references and quality guard, independent of
    // the currently selected class/season so controls can change selection.
    const scope=BC_OS_DATA.filter(r=>!root.osGOSRowQualityIssue?.(r)&&
      (!s.regions.length||osParseMUs(r.management_units).some(mu=>s.regions.includes(osWMURegion(mu))))&&
      (!osSelMethod||osMethodMatches(r,osSelMethod))&&(!osSelMonth||osRowInMonth(r,osSelMonth)));
    const sr=scope.filter(r=>!s.species||r.species===s.species);
    const cr=sr.filter(r=>!s.cls||r.class===s.cls);
    const opportunities=[...new Map(cr.map(r=>[osOpportunityKey(r),osSeasonText(r)+' · '+(osMethodDisplayName(r.weapon_type)||'Verify method')+' · '+(r.class||'Any')])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
    const fields=(s.wmu?'<button type="button" class="hs-map-research-back" data-research-back="gos">← Region overview</button>':'')+dropdown('region','Region',regionOptions,s.regions.length===1?s.regions[0]:'',s.regions.length>1?'Multiple regions':'All BC')+
      dropdown('species','Species',asChoices(scope.map(r=>r.species)),s.species,'All species',true)+
      dropdown('class','Animal class',s.species?asChoices(sr.map(r=>r.class)):[],s.cls,'All classes')+
      dropdown('season','Season / method',s.species?opportunities:[],s.opportunity,'All dates & methods');
    const rows=osPanelRows(),mus=s.wmu?(rows.length?[cleanMU(s.wmu)]:[]):osWMUsForRows(rows).map(cleanMU);
    const wmu=s.wmu?cleanMU(s.wmu):'',region=s.regions.length===1?s.regions[0]:'';
    container.closest('.os-panel')?.classList.toggle('hs-gos-context',!!wmu);
    if(wmu){
      const localScope=scope.filter(r=>osParseMUs(r.management_units).some(mu=>cleanMU(mu)===wmu));
      const speciesChoices=asChoices(localScope.map(r=>r.species));
      if(s.species&&!speciesChoices.some(([v])=>v===s.species))speciesChoices.unshift([s.species,s.species]);
      const localSpecies=localScope.filter(r=>!s.species||r.species===s.species);
      const localClasses=localSpecies.filter(r=>!s.cls||r.class===s.cls);
      const localOpp=[...new Map(localClasses.map(r=>[osOpportunityKey(r),osSeasonText(r)+' · '+(osMethodDisplayName(r.weapon_type)||'Verify method')+' · '+(r.class||'Any')])).entries()];
      const compact=dropdown('species','Species',speciesChoices,s.species,'All species',true)+dropdown('class','Animal class',s.species?asChoices(localSpecies.map(r=>r.class)):[],s.cls,'All classes')+dropdown('season','Season / method',s.species?localOpp:[],s.opportunity,'All dates & methods')+'<button type="button" class="hs-map-research-back" data-research-back="gos">← Region overview</button>';
      mount(container,'<section class="hs-map-research hs-gos-context-filters"><div class="hs-map-research-modes"><button type="button" data-research-mode="leh" aria-pressed="false">LEH</button><button type="button" data-research-mode="gos" aria-pressed="true">GOS</button></div>'+compact+'<div class="hs-gos-opportunity-label">Hunting opportunities <small>'+rows.length+' references</small></div></section>');
      const seasonRows=localClasses.filter(r=>!s.opportunity||osOpportunityKey(r)===s.opportunity);
      const seasonContext={mode:'gos',area:'WMU '+wmu,bands:gosSeasonBands(seasonRows,wmu,s.species)};
      contextHistory(document.getElementById('hsGosHistory'),s.species,region,wmu,'',legalMarkup(s.species,region,wmu),seasonContext);
    }else{
      contextHistory(document.getElementById('hsGosHistory'),'','','','');
      mount(container,shell('gos',fields,rows.length+' matching current season references · '+mus.length+' WMUs. 2026–2028 reference; verify all restrictions and current rules before hunting.',legalMarkup(s.species,region,'')+historyMarkup(s.species,region,'','')+rankingMarkup(s.species,region,mus,'gos',[])));
    }
  }
  // Compare like-for-like resident estimates, independently of selected class or zone.
  function compareUnits(mode,species,unit,candidates){
    const mu=cleanMU(unit),others=unique(candidates.map(cleanMU)).filter(m=>m!==mu&&regionForMU(m)===regionForMU(mu));
    if(!species||!mu||!others.length||!root.HSPublicHarvest?.bcKey({Species:species,MU:mu}))return '';
    const label=m=>m.replace(/-(\d)$/,'-0$1');
    const options=others.map(m=>'<option value="'+esc(m)+'">'+label(m)+'</option>').join('');
    return '<details class="hs-pair" data-species="'+esc(species)+'" data-unit="'+esc(mu)+'" data-system="'+mode+'"><summary>Compare WMUs</summary>'+
      '<label>Compare '+label(mu)+' with <select aria-label="Comparison WMU">'+options+'</select></label><div aria-live="polite"></div></details>';
  }
  async function compareData(d){
    const box=d.querySelector('div'),other=d.querySelector('select').value;
    const {species,unit,system}=d.dataset;
    const units=[unit,other],odds={};
    if(system==='leh'){
      for(const r of DATA){
        const m=cleanMU(r.MU);
        if(r.Species!==species||!units.includes(m)||bcHuntPresentation(r).state!=='established')continue;
        const pct=getBCDrawOdds(r)?.pct;
        if(Number.isFinite(pct))odds[m]=Math.max(odds[m]??0,pct);
      }
    }
    box.textContent='Loading WMU estimates…';
    try{
      const values=await root.HSPublicHarvest.mapComparison(species,units,odds);
      if(!d.isConnected||d.querySelector('select').value!==other)return;
      const category=root.HSPublicHarvest.bcKey({Species:species,MU:unit})[0];
      const group=({SHEE:'All sheep',ELK:'All elk',DEMU:'Mule and black-tailed deer'})[category]||species;
      const fields=[['harvest','Harvest'],['hunters','Hunters'],['days','Hunter days'],['ratio','Harvest / 100 hunters']];
      if(system==='leh')fields.push(['odds','Best draw odds']);
      const fmt=(n,k)=>Number.isFinite(n)?n.toLocaleString('en-CA',{maximumFractionDigits:['ratio','odds'].includes(k)?1:0})+(k==='odds'?'%':''):'—';
      box.innerHTML='<table><caption>'+esc(group)+' · 2024 resident estimates</caption><thead><tr><th>WMU</th>'+units.map(m=>'<th scope="col">'+esc(m.replace(/-(\d)$/,'-0$1'))+'</th>').join('')+'</tr></thead><tbody>'+
        fields.map(([k,t])=>'<tr><th scope="row">'+t+'</th>'+values.map(v=>'<td>'+fmt(v[k],k)+'</td>').join('')+'</tr>').join('')+
        '</tbody></table><p>Whole units, all classes and seasons. — means unavailable. Harvest per 100 hunters is a ratio.'+(system==='leh'?' Odds use the best established draw for this species across each unit on the current draw cards.':'')+'</p>';
    }catch{if(d.querySelector('select').value===other)box.textContent='Comparison unavailable. Reopen to retry.'}
  }
  // The handle owns vertical dragging. Leave content scrolling and map gestures native.
  function sheet(panel,mode){
    if(!panel||panel.querySelector(':scope > .hs-grip'))return;
    const grip=document.createElement('button');
    grip.type='button';grip.className='hs-grip';
    panel.prepend(grip);
    const levels=['peek','half','full'],names=['Collapsed','Half open','Expanded'];
    let index=1,start=null,skip=false;
    const mobile=matchMedia('(max-width:820px)');
    function set(i,fit=true){
      index=Math.max(0,Math.min(2,i));
      panel.dataset.snap=levels[index];panel.style.removeProperty('--hs-drag');
      grip.setAttribute('aria-label',names[index]+'. '+(index===2?'Collapse':'Expand')+' research panel');
      grip.title='Drag, tap or use arrow keys to resize';
      grip.textContent=index===0?'Open research':index===1?'Expand':'Collapse';
      if(index!==2)panel.scrollTop=0;
      if(!mobile.matches||!fit||index===2)return;
      requestAnimationFrame(()=>{
        if(!panel.offsetWidth)return;
        if(mode==='gos')root.GOSPreview?.refit?.();
        else if(fullMapSelectedWMU&&typeof bcWmuGeoJSON!=='undefined'){
          const f=bcWmuGeoJSON?.features.find(f=>cleanMU(f.properties.wmu_id)===cleanMU(fullMapSelectedWMU));
          if(f)_fullMapFitFeature(f,10,matchMedia('(prefers-reduced-motion:reduce)').matches?0:280);
        }
      });
    }
    set(1,false);
    grip.onpointerdown=e=>{
      if(!e.isPrimary||e.button!==0)return;
      skip=false;start={y:e.clientY,h:panel.offsetHeight};grip.setPointerCapture(e.pointerId);
    };
    grip.onpointermove=e=>{
      if(!start)return;
      const dy=start.y-e.clientY;
      if(Math.abs(dy)>5)skip=true;
      if(skip)panel.style.setProperty('--hs-drag',Math.min(innerHeight-128,Math.max(92,start.h+dy))+'px');
    };
    grip.onpointerup=e=>{
      if(!start)return;
      const delta=start.y-e.clientY;start=null;
      if(skip)set(Math.abs(delta)>innerHeight*.48?(delta>0?2:0):Math.abs(delta)>24?index+Math.sign(delta):index);
    };
    grip.onpointercancel=()=>{start=null;set(index,false)};
    grip.onclick=e=>{if(skip&&e.detail){skip=false;return}set(index===2?1:index+1)};
    grip.onkeydown=e=>{
      const to={ArrowUp:index+1,ArrowDown:index-1,Home:0,End:2}[e.key];
      if(to!=null){e.preventDefault();set(to)}
    };
    panel.addEventListener('click',e=>{
      if(!mobile.matches)return;
      if(e.target.closest('[data-schedule],[data-pv-tab="timing"],[data-pv-tab="harvest"],[data-next="timing"],.hs-pair summary,.hs-trophy summary,[data-pv-edit]'))set(2);
      else if(e.target.closest('[data-pv-wmu],[data-pv-back],[data-research-back]'))set(1);
    });
    panel.addEventListener('toggle',e=>{
      if(e.target.matches?.('.hs-pair[open]'))requestAnimationFrame(()=>{
        const y=e.target.getBoundingClientRect().top-panel.getBoundingClientRect().top;
        if(y>100)panel.scrollTop+=y-(mobile.matches?86:50);
      });
    },true);
    const active=()=>panel.classList.contains(mode==='gos'?'open':'hs-drawer-open');
    let was=active();
    new MutationObserver(()=>{const now=active();if(now&&!was)set(1,mode==='leh');was=now}).observe(panel,{attributes:true,attributeFilter:['class']});
    mobile.addEventListener('change',()=>{
      set(1,false);
      if(mode!=='leh'||fullMapProvince!=='BC'||!fullMapSelectedWMU)return;
      requestAnimationFrame(()=>{
        if(!document.getElementById('mapPage')?.offsetWidth||!fullMapInstance)return;
        if(mobile.matches)panel.classList.add('hs-drawer-open');
        fullMapInstance.resize();
        const geo=(typeof bcWmuGeoJSON!=='undefined'&&bcWmuGeoJSON)||(typeof BC_WMU_GEOJSON!=='undefined'&&BC_WMU_GEOJSON);
        const feature=geo?.features?.find(f=>cleanMU(f.properties.wmu_id)===cleanMU(fullMapSelectedWMU));
        if(feature)_fullMapFitFeature(feature,13,0);
      });
    });
  }

  function rankingMarkup(species,region,mus,mode,rows){
    if(!species||!region||!mus.length)return '';
    const odds=Object.create(null);
    if(mode==='leh')for(const r of rows){
      const n=cleanMU(r.MU),o=typeof getBCDrawOdds==='function'?getBCDrawOdds(r):null;
      if(o&&typeof o.pct==='number'&&Number.isFinite(o.pct)&&!(typeof isNewSynopsisHunt==='function'&&isNewSynopsisHunt(r)))odds[n]=Math.max(odds[n]??-1,o.pct);
    }
    return '<details class="hs-research-ranking" data-mode="'+mode+'" data-species="'+esc(species)+'" data-mus="'+esc(JSON.stringify(mus))+'" data-odds="'+esc(JSON.stringify(odds))+'"><summary>Compare matching WMUs</summary><div data-ranking-body></div></details>';
  }
  async function renderRanking(node){
    if(!node.open||node.dataset.loading||node.dataset.loaded)return;
    const body=node.querySelector('[data-ranking-body]');if(!body)return;
    node.dataset.loading='1';body.textContent='Loading reported WMU estimates…';
    try{
      const data=await root.HSPublicHarvest?.mapComparison?.(node.dataset.species,JSON.parse(node.dataset.mus),JSON.parse(node.dataset.odds));
      if(!node.isConnected)return;
      const values=data||[], mode=node.dataset.mode;
      const options=[['harvest','2024 harvest'],['hunters','2024 hunter estimates'],['ratio','Harvest per 100 hunters'],['days','Hunter days'],...(mode==='leh'?[['odds','Best matching draw odds']]:[])];
      const label=document.createElement('label');label.textContent='Sort by';
      const select=document.createElement('select');for(const [v,t] of options){const o=document.createElement('option');o.value=v;o.textContent=t;select.append(o)}label.append(select);
      const note=document.createElement('p');note.className='hs-map-research-note';note.textContent='Resident, species-wide 2024 estimates; LEH odds use the current draw-card basis. Missing data stays unavailable. Harvest ratio is not individual success probability.';
      const list=document.createElement('div');list.className='hs-map-research-rank-list';
      const fmt=v=>v==null?'—':v.toLocaleString('en-CA',{maximumFractionDigits:1});
      const update=()=>{const key=select.value;list.replaceChildren();const sorted=values.slice().sort((a,b)=>(b[key]??-1)-(a[key]??-1)||a.mu.localeCompare(b.mu,undefined,{numeric:true}));
        for(const r of sorted){const b=document.createElement('button');b.type='button';b.dataset.researchWmu=r.mu;b.dataset.mode=mode;const name=document.createElement('strong');name.textContent='WMU '+r.mu;const value=document.createElement('span');value.textContent=fmt(r[key])+((key==='odds'||key==='ratio')&&r[key]!=null?'%':'');b.append(name,value);list.append(b)}
      };
      select.addEventListener('change',update);body.replaceChildren(label,note,list);update();node.dataset.loaded='1';
    }catch(e){body.textContent='WMU comparison unavailable. Close and reopen to retry.'}finally{delete node.dataset.loading}
  }
  function focusWMU(mode,mu){
    if(mode==='leh'){fullMapSelectWMU(mu,true);if(fullMapMobileIsNarrow()&&(fullMapResearchRegion||fullMapSelRegions.size))document.getElementById('fullMapResultsDrawer')?.classList.add('hs-drawer-open');}
    else {osSelectWMU(mu);osSetPanelOpen(true,true);}
  }
  function fitLEHRegion(region){
    if(window.HSMapModeCamera?.get('leh'))return;
    if(!fullMapInstance){Promise.resolve(fullMapInit()).then(()=>{if(fullMapProvince==='BC'&&fullMapInstance&&fullMapResearchRegion===region){if(fullMapInstance.loaded())fitLEHRegion(region);else fullMapInstance.once('load',()=>{if(fullMapResearchRegion===region)fitLEHRegion(region);});}}).catch(()=>{});return;}
    if(!region){_fullMapFitProvinceOverview('BC');return;}
    const geo=bcWmuGeoJSON||(typeof BC_WMU_GEOJSON!=='undefined'?BC_WMU_GEOJSON:null);
    const boxes=(geo?.features||[]).filter(f=>matchesRegion(f.properties?.wmu_id,region)).map(f=>_lehGeometryBounds(f.geometry)).filter(b=>b&&b.flat().every(Number.isFinite));
    if(boxes.length)fullMapInstance.fitBounds([[Math.min(...boxes.map(x=>x[0][0])),Math.min(...boxes.map(x=>x[0][1]))],[Math.max(...boxes.map(x=>x[1][0])),Math.max(...boxes.map(x=>x[1][1]))]],{padding:44,duration:600,maxZoom:8});
  }
  function applyLEH(key,value){
    _fullMapClearLEHZoneFilter(false);
    if(key==='region'){fullMapResearchRegion=value;fullMapSelRegions.clear();fullMapSelectedWMU='';fullMapSelectedSpecies='';fullMapResearchClass='';fullMapResearchSeason='';}
    if(key!=='region'&&!fullMapResearchRegion&&fullMapSelectedWMU)fullMapResearchRegion=regionForMU(fullMapSelectedWMU);
    if(key==='species'){fullMapSelectedSpecies=value;fullMapResearchClass='';fullMapResearchSeason='';}
    if(key==='class'){fullMapResearchClass=value;fullMapResearchSeason='';}
    if(key==='season'){fullMapResearchSeason=value;}
    fullMapBuildSelectors();fullMapRefreshStyles();fullMapUpdateChips();fullMapShowResults();fullMapUpdateLEHSpeciesDropdown();
    if(key==='region')fitLEHRegion(value);
    if(fullMapMobileIsNarrow()&&(fullMapResearchRegion||fullMapSelRegions.size))document.getElementById('fullMapResultsDrawer')?.classList.add('hs-drawer-open');
  }
  function applyGOS(key,value){
    if(key==='region'){
      osSelectedRegions.clear();if(value)osSelectedRegions.add(value);osSyncSelectedRegionVar();
      osSelectedWMU=null;osSelSpecies='';osSelClass='';osSelectedOpportunity='';
    }
    if(key==='species'){osSelSpecies=value;osSelClass='';osSelectedOpportunity='';}
    if(key==='class'){osSelClass=value;osSelectedOpportunity='';}
    if(key==='season'){osSelectedOpportunity=value;if(value)osSelClass=osOpportunityLabel(value).cls==='Any'?'':osOpportunityLabel(value).cls;}
    osUserClosedPanel=false;osSyncFilterControls();osRefreshMapStates();osRenderPanel();
    osSetPanelOpen(osHasSelectedRegions()||!!osSelectedWMU,false);
    if(key==='region')osFitSelectionOrBC();
    else if(osHasSelectedRegions()&&osSelSpecies&&osPanelRows().length)osZoomToRows(osPanelRows());
  }
  function switchMode(mode){
    if(mode==='gos'){
      const old=stateLEH(), wmu=fullMapSelectedWMU&&cleanMU(fullMapSelectedWMU);
      const region=old.region||regionForMU(wmu);
      const aliases={'Rocky Mountain Elk':'Elk','Roosevelt Elk':'Elk','Bighorn Sheep':'Bighorn Mountain Sheep','Thinhorn Sheep':'Thinhorn Mountain Sheep'};
      const name=aliases[old.species]??old.species;
      showPage('bcOpenSeasons');
      osSelectedRegions.clear();if(region)osSelectedRegions.add(region);osSyncSelectedRegionVar();
      osSelSpecies=BC_OS_DATA.some(r=>r.species===name)?name:'';osSelClass='';osSelectedOpportunity='';osSelectedWMU=wmu?osNormalizeWMU(wmu):null;
      // Keep the selected reporting WMU even if there is no matching current season.
      osUserClosedPanel=false;osSyncFilterControls();osRefreshMapStates();osRenderPanel();osSetPanelOpen(true,false);
      if(region)osFitSelectionOrBC();
    } else {
      const old=stateGOS(),region=old.regions.length===1?old.regions[0]:'';
      const aliases={'Bighorn Mountain Sheep':'Bighorn Sheep','Thinhorn Mountain Sheep':'Thinhorn Sheep','Elk':region==='1'||region==='2'?'Roosevelt Elk':region?'Rocky Mountain Elk':''};
      const name=aliases[old.species]??old.species;
      showPage('map');if(fullMapProvince!=='BC')fullMapSetProvince('BC');
      _fullMapClearLEHZoneFilter(false);
      fullMapResearchRegion=region;fullMapResearchClass='';fullMapResearchSeason='';
      fullMapSelectedSpecies=DATA.some(r=>r.Species===name&&matchesRegion(r.MU,region))?name:'';
      fullMapSelRegions.clear();fullMapSelectedWMU='';
      if(old.wmu&&DATA.some(r=>cleanMU(r.MU)===cleanMU(old.wmu)&&matchesLEH(r,stateLEH()))) {
        const geo=bcWmuGeoJSON||(typeof BC_WMU_GEOJSON!=='undefined'?BC_WMU_GEOJSON:null);
        fullMapSelectedWMU=(geo?.features||[]).find(f=>cleanMU(f.properties?.wmu_id)===cleanMU(old.wmu))?.properties.wmu_id||cleanMU(old.wmu);
        fullMapSelRegions.add(fullMapSelectedWMU);
      }
      fullMapBuildSelectors();fullMapRefreshStyles();fullMapUpdateChips();fullMapShowResults();fullMapUpdateLEHSpeciesDropdown();if(fullMapSelectedWMU)fullMapSelectWMU(fullMapSelectedWMU,true);else fitLEHRegion(region);
      if(fullMapMobileIsNarrow()&&(fullMapResearchRegion||fullMapSelRegions.size))document.getElementById('fullMapResultsDrawer')?.classList.add('hs-drawer-open');
    }
  }
  function lehShareURL(){
    const url=new URL(location.href),s=stateLEH(),p=new URLSearchParams();
    for(const [k,v] of Object.entries(s))if(v)p.set(k,v);
    const mus=[...fullMapSelRegions].map(cleanMU);if(mus.length)p.set('wmu',mus.join(','));
    url.pathname='/interactive-map/';url.search='';url.hash='bcleh?'+p.toString();return url.toString();
  }
  function restoreLEH(){
    if(!location.hash.startsWith('#bcleh?')||!DATA.length)return false;
    return openLEH(new URLSearchParams(location.hash.slice(7)));
  }
  function openLEH(p,navigate=()=>showPage('map')){
    const region=p.get('region')||'',sp=p.get('species')||'',cls=p.get('cls')||'',season=p.get('season')||'';
    const r=regionOptions.some(([v])=>v===region)?region:'';
    const rows=DATA.filter(x=>matchesRegion(x.MU,r)),species=rows.some(x=>x.Species===sp)?sp:'';
    const sr=rows.filter(x=>!species||x.Species===species),c=species&&sr.some(x=>x.Class===cls)?cls:'';
    const cr=sr.filter(x=>!c||x.Class===c),d=species&&cr.some(x=>seasonOptions(x).includes(season))?season:'';
    const mus=(p.get('wmu')||'').split(',').map(cleanMU).filter(x=>cr.some(row=>cleanMU(row.MU)===x&&(!d||seasonOptions(row).includes(d))));
    if(fullMapProvince!=='BC')fullMapSetProvince('BC');
    _fullMapClearLEHZoneFilter(false);
    fullMapResearchRegion=r;fullMapSelectedSpecies=species;fullMapResearchClass=c;fullMapResearchSeason=d;fullMapSelRegions=new Set(mus);fullMapSelectedWMU=mus.length===1?mus[0]:'';
    navigate();
    const url=new URL(location.href);
    url.hash='bcleh?'+p.toString();
    if(location.href!==url.href)history.replaceState(history.state,'',url);
    if(fullMapSelectedWMU&&species)_lehGetZones(mus).catch(()=>{});
    fullMapBuildSelectors();fullMapRefreshStyles();fullMapUpdateChips();fullMapShowResults();fullMapUpdateLEHSpeciesDropdown();
    if(mus.length===1){
      if(fullMapInstance?.getLayer(_LYR_WMU_LINE))fullMapSelectWMU(mus[0],true);
    }else fitLEHRegion(r);
    return true;
  }
  async function share(mode,button){
    const url=mode==='gos'?root.osBuildShareURL?.():lehShareURL();if(!url)return;
    try{await navigator.clipboard.writeText(url);const status=button.parentElement.querySelector('[data-share-status]');if(status)status.textContent='Link copied.';}
    catch(e){window.prompt('Copy research link:',url);}
  }
  function open(mode){
    if(mode==='gos'){osSetPanelOpen(true,true);renderGOS(document.getElementById('hsGosResearch'));}
    else if(fullMapProvince==='BC'){fullMapShowResults();if(fullMapMobileIsNarrow()&&(fullMapResearchRegion||fullMapSelRegions.size))document.getElementById('fullMapResultsDrawer')?.classList.add('hs-drawer-open');}
  }
  const api={compareUnits,sheet,gosSpeciesCategory,groupedGosSpecies,gosSeasonBands,cleanMU,regionForMU,matchesRegion,matchesLEH,unique,trophySpecies,fitLEHRegion,openLEH,restoreLEH,renderLEH,renderGOS,configureLEHContext,open,switchMode,legalRows,legalUnits};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root&&root.document){
    root.HSMapResearch=api;
    // Desktop bundles omit the phone shell. Load it once when the viewport crosses the breakpoint.
    const phone=root.matchMedia?.('(max-width:768px)');
    const loadShell=()=>{
      if(!phone?.matches||root.__HUNTSMART_MOBILE_MAP_SHELL_FINALIZER__||document.getElementById('hsPhoneModule'))return;
      const script=document.createElement('script');
      script.id='hsPhoneModule';script.src='/mobile-map-shell-finalizer.js?v=20261213';
      script.onerror=()=>script.remove();
      document.head.append(script);
    };
    phone?.addEventListener?.('change',loadShell);
    if(phone?.matches)loadShell();
    document.addEventListener('toggle',e=>{if(e.target.matches?.('.hs-pair[open]'))compareData(e.target)},true);
    document.addEventListener('change',e=>{if(e.target.matches?.('.hs-pair select'))compareData(e.target.closest('.hs-pair'))});
    root.addEventListener('huntsmart:main-app-ready',restoreLEH);
    root.addEventListener('hashchange',restoreLEH);
    if(root.__HUNTSMART_MAIN_APP_READY__)restoreLEH();
    document.addEventListener('toggle',e=>{if(e.target.matches?.('.hs-research-ranking'))renderRanking(e.target);else if(e.target.matches?.('.hs-legal-reference'))loadLegal(e.target)},true);
    document.addEventListener('change',event=>{
      const field=event.target.closest('[data-research-field]');
      if(!field)return;
      if(field.closest('#hsLehResearch'))applyLEH(field.dataset.researchField,field.value);
      else if(field.closest('#hsGosResearch'))applyGOS(field.dataset.researchField,field.value);
    });
    document.addEventListener('click',event=>{
      const zone=event.target.closest('[data-context-zone]');
      if(zone){fullMapSelectContextZone(zone.dataset.contextZone);return;}
      const btn=event.target.closest('[data-research-mode],[data-research-open],[data-research-back],[data-research-collapse],[data-research-wmu],[data-research-share]');
      if(!btn)return;
      if(btn.dataset.researchShare)share(btn.dataset.researchShare,btn);
      else if(btn.dataset.researchWmu)focusWMU(btn.dataset.mode,btn.dataset.researchWmu);
      else if(btn.dataset.researchBack==='leh'){_fullMapClearLEHZoneFilter(false);fullMapResearchRegion=regionForMU(fullMapSelectedWMU);fullMapSelRegions.clear();fullMapSelectedWMU='';fullMapRefreshStyles();fullMapUpdateChips();fullMapShowResults();fullMapUpdateLEHSpeciesDropdown();fitLEHRegion(fullMapResearchRegion);}
      else if(btn.dataset.researchBack==='gos')osClearWMU();
      else if(btn.dataset.researchCollapse==='leh'){fullMapHideResults();document.getElementById('fullMapResultsDrawer')?.classList.remove('hs-drawer-open');}
      else if(btn.dataset.researchCollapse==='gos')osSetPanelOpen(false,true);
      else if(btn.dataset.researchOpen)open(btn.dataset.researchOpen);
      else if(btn.getAttribute('aria-pressed')!=='true')switchMode(btn.dataset.researchMode);
    });
  }
})(typeof window!=='undefined'?window:globalThis);
