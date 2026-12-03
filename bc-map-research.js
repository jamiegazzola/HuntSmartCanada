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
  const matchesLEH=(r,s,ignore={})=>matchesRegion(r.MU,s.region)&&
    (ignore.species||!s.species||r.Species===s.species)&&
    (ignore.cls||!s.cls||r.Class===s.cls)&&
    (ignore.season||!s.season||r.Season===s.season);
  const trophySpecies=v=>({'Bighorn Mountain Sheep':'Bighorn Sheep','Thinhorn Mountain Sheep':'Thinhorn Sheep'}[v]||v);
  const labels={'1':'Vancouver Island','2':'Lower Mainland','3':'Thompson','4':'Kootenay','5':'Cariboo','6':'Skeena','7A':'Omineca','7B':'Peace','8':'Okanagan'};
  const regionOptions=Object.entries(labels).map(([v,n])=>[v,'Region '+v+' · '+n]);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function dropdown(key,label,choices,value,empty){
    const options=[['',empty],...choices];
    return '<label class="hs-map-research-field"><span>'+esc(label)+'</span><select data-research-field="'+key+'"'+(choices.length?'':' disabled')+'>'+options.map(([v,t])=>'<option value="'+esc(v)+'"'+(v===value?' selected':'')+'>'+esc(t)+'</option>').join('')+'</select></label>';
  }
  const asChoices=v=>unique(v).map(x=>[x,x]);
  function shell(mode,fields,summary,research){
    return '<section class="hs-map-research" aria-label="Hunt research filters"><div class="hs-map-research-modes"><button type="button" data-research-mode="leh" aria-pressed="'+(mode==='leh')+'">LEH</button><button type="button" data-research-mode="gos" aria-pressed="'+(mode==='gos')+'">GOS</button></div><div class="hs-map-research-title">Explore opportunities <button type="button" data-research-collapse="'+mode+'" class="hs-map-research-collapse" aria-label="Collapse research panel">−</button></div>'+fields+'<p class="hs-map-research-summary" aria-live="polite">'+esc(summary)+'</p>'+(research||'')+'<button type="button" class="hs-map-research-share" data-research-share="'+mode+'">Copy research link</button><span role="status" data-share-status></span></section>';
  }
  function mount(container,html){
    if(container._hsResearchMarkup===html)return;
    const field=container.contains(document.activeElement)?document.activeElement.dataset.researchField:'';
    container.innerHTML=html;container._hsResearchMarkup=html;
    if(field)container.querySelector('[data-research-field="'+field+'"]')?.focus({preventScroll:true});
  }
  const stateLEH=()=>({region:fullMapResearchRegion,species:fullMapSelectedSpecies,cls:fullMapResearchClass,season:fullMapResearchSeason});
  const stateGOS=()=>({regions:osSelectedRegionKeys(),species:osSelSpecies,cls:osSelClass,opportunity:osSelectedOpportunity,wmu:osSelectedWMU});
  function historyMarkup(species,region,wmu,zone){
    if(!species)return '';
    const api=root.HSPublicHarvest;
    let html=api?.mapMarkup?.(species,region,wmu)||'';
    const reportArea=wmu||(/^(?:[1-6]|7[AB]?|8)$/.test(region)?'r'+region:'');
    if(wmu&&region)html+=(api?.mapMarkup?.(species,region,'')||'');
    if(reportArea)html+=root.HSTrophyData?.markup('BC',trophySpecies(species),reportArea,zone||'')||'';
    return html?'<p class="hs-map-research-note">Historical research covers reported species and areas, not the selected season or animal class unless specified in the data.</p>'+html:'';
  }
  function renderLEH(container){
    if(!container||fullMapProvince!=='BC')return;
    const s=stateLEH(),selection=[...fullMapSelRegions].map(cleanMU);
    const region=s.region||(selection.length===1?regionForMU(selection[0]):'');
    const scope=DATA.filter(r=>matchesRegion(r.MU,region));
    const species=scope.map(r=>r.Species);
    const sr=scope.filter(r=>!s.species||r.Species===s.species);
    const cls=sr.map(r=>r.Class);
    const cr=sr.filter(r=>!s.cls||r.Class===s.cls);
    const seasons=cr.map(r=>r.Season);
    const rows=cr.filter(r=>(!s.season||r.Season===s.season)&&(!selection.length||selection.includes(cleanMU(r.MU)))&&_fullMapDrawMatchesLEHZone(r));
    const wmu=selection.length===1?selection[0]:'';
    const zone=wmu&&rows.length&&rows.every(r=>/^[A-Z]$/.test(r.Zone||'')&&r.Zone===rows[0].Zone)?rows[0].Zone:'';
    const mus=[...new Set(rows.map(r=>cleanMU(r.MU)))];
    const fields=(wmu?'<button type="button" class="hs-map-research-back" data-research-back="leh">← Region '+esc(region)+' overview</button>':'')+dropdown('region','Region',regionOptions,region,'All BC')+
      dropdown('species','Species',asChoices(species),s.species,'All species')+
      dropdown('class','Animal class',s.species?asChoices(cls):[],s.cls,'All classes')+
      dropdown('season','Season dates',s.species?asChoices(seasons):[],s.season,'All dates');
    mount(container,shell('leh',fields,rows.length+' matching LEH opportunities · '+new Set(rows.map(r=>cleanMU(r.MU))).size+' WMUs. Highlighted WMUs contain matching opportunities; only exact matched zone geometry is shown. Footnoted or unavailable zones require official verification.',historyMarkup(s.species,region,wmu,zone)+rankingMarkup(s.species,region,mus,'leh',rows)));
  }
  function renderGOS(container){
    if(!container)return;
    const s=stateGOS();
    // Use the existing corrected archive and quality guard, independent of
    // the currently selected class/season so controls can change selection.
    const scope=BC_OS_DATA.filter(r=>!root.osGOSRowQualityIssue?.(r)&&
      (!s.regions.length||osParseMUs(r.management_units).some(mu=>s.regions.includes(osWMURegion(mu))))&&
      (!osSelMethod||osMethodMatches(r,osSelMethod))&&(!osSelMonth||osRowInMonth(r,osSelMonth)));
    const sr=scope.filter(r=>!s.species||r.species===s.species);
    const cr=sr.filter(r=>!s.cls||r.class===s.cls);
    const opportunities=[...new Map(cr.map(r=>[osOpportunityKey(r),osSeasonText(r)+' · '+(osMethodDisplayName(r.weapon_type)||'Rifle')+' · '+(r.class||'Any')])).entries()].sort((a,b)=>a[1].localeCompare(b[1]));
    const fields=(s.wmu?'<button type="button" class="hs-map-research-back" data-research-back="gos">← Region overview</button>':'')+dropdown('region','Region',regionOptions,s.regions.length===1?s.regions[0]:'',s.regions.length>1?'Multiple regions':'All BC')+
      dropdown('species','Species',asChoices(scope.map(r=>r.species)),s.species,'All species')+
      dropdown('class','Animal class',s.species?asChoices(sr.map(r=>r.class)):[],s.cls,'All classes')+
      dropdown('season','Season / method',s.species?opportunities:[],s.opportunity,'All dates & methods');
    const rows=osPanelRows(),mus=s.wmu?(rows.length?[cleanMU(s.wmu)]:[]):osWMUsForRows(rows).map(cleanMU);
    mount(container,shell('gos',fields,rows.length+' matching archived season rows · '+mus.length+' WMUs. 2024–2026 archive; verify current regulations before hunting.',historyMarkup(s.species,s.regions.length===1?s.regions[0]:'',s.wmu?cleanMU(s.wmu):'', '')+rankingMarkup(s.species,s.regions.length===1?s.regions[0]:'',mus,'gos',[])));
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
    if(mode==='leh'){fullMapSelectWMU(mu,true);if(fullMapMobileIsNarrow())document.getElementById('fullMapResultsDrawer')?.classList.add('hs-drawer-open');}
    else {osSelectWMU(mu);osSetPanelOpen(true,true);}
  }
  function fitLEHRegion(region){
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
    if(key==='species'){fullMapSelectedSpecies=value;fullMapResearchClass='';fullMapResearchSeason='';fullMapSelRegions.clear();fullMapSelectedWMU='';}
    if(key==='class'){fullMapResearchClass=value;fullMapResearchSeason='';fullMapSelRegions.clear();fullMapSelectedWMU='';}
    if(key==='season'){fullMapResearchSeason=value;fullMapSelRegions.clear();fullMapSelectedWMU='';}
    fullMapBuildSelectors();fullMapRefreshStyles();fullMapUpdateChips();fullMapShowResults();fullMapUpdateLEHSpeciesDropdown();
    if(key==='region')fitLEHRegion(value);
    if(fullMapMobileIsNarrow())document.getElementById('fullMapResultsDrawer')?.classList.add('hs-drawer-open');
  }
  function applyGOS(key,value){
    if(key==='region'){
      osSelectedRegions.clear();if(value)osSelectedRegions.add(value);osSyncSelectedRegionVar();
      osSelectedWMU=null;osSelSpecies='';osSelClass='';osSelectedOpportunity='';
    }
    if(key==='species'){osSelSpecies=value;osSelClass='';osSelectedOpportunity='';osSelectedWMU=null;}
    if(key==='class'){osSelClass=value;osSelectedOpportunity='';osSelectedWMU=null;}
    if(key==='season'){osSelectedOpportunity=value;osSelectedWMU=null;if(value)osSelClass=osOpportunityLabel(value).cls==='Any'?'':osOpportunityLabel(value).cls;}
    osUserClosedPanel=false;osSyncFilterControls();osRefreshMapStates();osRenderPanel();
    osSetPanelOpen(true,true);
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
      if(osSelectedWMU&&!osPanelRows().length)osSelectedWMU=null;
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
      fullMapBuildSelectors();fullMapRefreshStyles();fullMapUpdateChips();fullMapShowResults();fullMapUpdateLEHSpeciesDropdown();fitLEHRegion(region);
      if(fullMapMobileIsNarrow())document.getElementById('fullMapResultsDrawer')?.classList.add('hs-drawer-open');
    }
  }
  function lehShareURL(){
    const url=new URL(location.href),s=stateLEH(),p=new URLSearchParams();
    for(const [k,v] of Object.entries(s))if(v)p.set(k,v);
    const mus=[...fullMapSelRegions].map(cleanMU);if(mus.length)p.set('wmu',mus.join(','));
    url.search='';url.hash='bcleh?'+p.toString();return url.toString();
  }
  function restoreLEH(){
    if(!location.hash.startsWith('#bcleh?')||!DATA.length)return false;
    const p=new URLSearchParams(location.hash.slice(7)),region=p.get('region')||'',sp=p.get('species')||'',cls=p.get('cls')||'',season=p.get('season')||'';
    const r=regionOptions.some(([v])=>v===region)?region:'';
    const rows=DATA.filter(x=>matchesRegion(x.MU,r)),species=rows.some(x=>x.Species===sp)?sp:'';
    const sr=rows.filter(x=>!species||x.Species===species),c=species&&sr.some(x=>x.Class===cls)?cls:'';
    const cr=sr.filter(x=>!c||x.Class===c),d=species&&cr.some(x=>x.Season===season)?season:'';
    const mus=(p.get('wmu')||'').split(',').map(cleanMU).filter(x=>cr.some(row=>cleanMU(row.MU)===x&&(!d||row.Season===d)));
    showPage('map');if(fullMapProvince!=='BC')fullMapSetProvince('BC');
    _fullMapClearLEHZoneFilter(false);
    fullMapResearchRegion=r;fullMapSelectedSpecies=species;fullMapResearchClass=c;fullMapResearchSeason=d;fullMapSelRegions=new Set(mus);fullMapSelectedWMU=mus.length===1?mus[0]:'';
    fullMapBuildSelectors();fullMapRefreshStyles();fullMapUpdateChips();fullMapShowResults();fullMapUpdateLEHSpeciesDropdown();fitLEHRegion(r);
    return true;
  }
  async function share(mode,button){
    const url=mode==='gos'?root.osBuildShareURL?.():lehShareURL();if(!url)return;
    try{await navigator.clipboard.writeText(url);const status=button.parentElement.querySelector('[data-share-status]');if(status)status.textContent='Link copied.';}
    catch(e){window.prompt('Copy research link:',url);}
  }
  function open(mode){
    if(mode==='gos'){osSetPanelOpen(true,true);renderGOS(document.getElementById('hsGosResearch'));}
    else if(fullMapProvince==='BC'){fullMapShowResults();if(fullMapMobileIsNarrow())document.getElementById('fullMapResultsDrawer')?.classList.add('hs-drawer-open');}
  }
  const api={cleanMU,regionForMU,matchesRegion,matchesLEH,unique,trophySpecies,fitLEHRegion,restoreLEH,renderLEH,renderGOS,open,switchMode};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  if(root&&root.document){
    root.HSMapResearch=api;
    root.addEventListener('huntsmart:main-app-ready',restoreLEH);
    root.addEventListener('hashchange',restoreLEH);
    if(root.__HUNTSMART_MAIN_APP_READY__)restoreLEH();
    document.addEventListener('toggle',e=>{if(e.target.matches?.('.hs-research-ranking'))renderRanking(e.target)},true);
    document.addEventListener('change',event=>{
      const field=event.target.closest('[data-research-field]');
      if(!field)return;
      if(field.closest('#hsLehResearch'))applyLEH(field.dataset.researchField,field.value);
      else if(field.closest('#hsGosResearch'))applyGOS(field.dataset.researchField,field.value);
    });
    document.addEventListener('click',event=>{
      const btn=event.target.closest('[data-research-mode],[data-research-open],[data-research-back],[data-research-collapse],[data-research-wmu],[data-research-share]');
      if(!btn)return;
      if(btn.dataset.researchShare)share(btn.dataset.researchShare,btn);
      else if(btn.dataset.researchWmu)focusWMU(btn.dataset.mode,btn.dataset.researchWmu);
      else if(btn.dataset.researchBack==='leh'){_fullMapClearLEHZoneFilter(false);fullMapResearchRegion=regionForMU(fullMapSelectedWMU);fullMapSelRegions.clear();fullMapSelectedWMU='';fullMapRefreshStyles();fullMapUpdateChips();fullMapShowResults();fullMapUpdateLEHSpeciesDropdown();}
      else if(btn.dataset.researchBack==='gos')osClearWMU();
      else if(btn.dataset.researchCollapse==='leh'){fullMapHideResults();document.getElementById('fullMapResultsDrawer')?.classList.remove('hs-drawer-open');}
      else if(btn.dataset.researchCollapse==='gos')osSetPanelOpen(false,true);
      else if(btn.dataset.researchOpen)open(btn.dataset.researchOpen);
      else if(btn.getAttribute('aria-pressed')!=='true')switchMode(btn.dataset.researchMode);
    });
  }
})(typeof window!=='undefined'?window:globalThis);
