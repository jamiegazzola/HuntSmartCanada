// BAP / Management Area filter state (kept for apply logic, UI removed)
let fpSelBap = new Set();

// Map-first BC landing page. All selections use the real draw inventory.
let fpBcMapOpen=true,fpBcMapInitialized=false,fpBcLeafletInstance=null,fpBcGeoLayer=null;
let fpBcSelWMU=new Set(),fpSelMUsFull=fpBcSelWMU;
const fpBcRegions=new Set(),fpBcZones=new Map(),fpBcRegionNames={'1':'Vancouver Island','2':'Lower Mainland','3':'Thompson','4':'Kootenay','5':'Cariboo','6':'Skeena','7A':'Omineca','7B':'Peace','8':'Okanagan'};
let fpBcFocus='',fpBcIndex=null,fpBcMapPending=null,fpBcZoneLayer=null,fpBcZoneOpen=false,fpBcZoneSerial=0,fpBcZoneFeatures=[],fpBcMatches=new Set(),fpBcHover=null,fpBcRegionLabels=null,fpBcRegionLayer=null,fpBcCounts=new Map(),fpBcRegionCounts=new Map();
const fpBcRegion=id=>window.HSMapResearch.regionForMU(id);
const fpBcId=f=>bcNormalizeMU(f.properties.wmu_id||f.properties.WMUNIT_NUM);
const fpBcSelected=id=>fpBcSelWMU.has(id)||fpBcRegions.has(fpBcRegion(id));
const fpBcRegionSelected=r=>fpBcRegions.has(r)||[...fpBcSelWMU].some(id=>fpBcRegion(id)===r);
const fpBcHasArea=()=>fpBcSelWMU.size>0||fpBcRegions.size>0;
const fpBcCode=r=>String(r.Code).padStart(4,'0');
function fpBcZoneCodes(){return new Set([...fpBcZones.values()].flatMap(f=>f.properties.huntCodes.split(',')));}
function fpBcMatchesRow(r,ignoreArea=false){
  if(fpSelSpecies.size&&!fpSelSpecies.has(r.Species))return false;
  if(fpSelMUs.size&&!fpSelMUs.has(bcDrawRegion(r)))return false;
  if(!ignoreArea&&fpBcHasArea()&&!fpBcSelected(bcNormalizeMU(r.MU)))return false;
  if(fpSelBap.size&&!fpSelBap.has(r.Area))return false;
  if(!bcMatchesMinOdds(r,fpMinOdds))return false;
  if(fpMinHarvest>0){const hr=computeHarvestAvg(r.yearly_fill_rates);if(hr===null||hr<fpMinHarvest)return false;}
  if(fpSelClass.size){const cls=(r.Class||'').toLowerCase();if(![...fpSelClass].some(c=>c==='Antlered'?(cls.includes('antlered')||cls.includes('bull'))&&!cls.includes('antlerless'):c==='Antlerless'?cls.includes('antlerless')||cls.includes('cow'):c==='Any'&&!/antlered|antlerless|bull|cow/.test(cls)))return false;}
  return true;
}
function fpBcOpenMap(){
  fpBcRefreshChips();if(fpBcLeafletInstance){requestAnimationFrame(()=>fpBcLeafletInstance.invalidateSize({animate:false}));return;}if(fpBcMapPending)return;
  const host=document.getElementById('fpBcLeafletMap');if(!host)return;
  const waitL=()=>new Promise((resolve,reject)=>{let tries=0;const check=()=>{if(window.L)return resolve();if(++tries>100)return reject(Error('Map library unavailable'));setTimeout(check,100);};check();});
  fpBcMapPending=Promise.all([waitL(),window.HSWMUHover.load('BC').then(({collection})=>{if(collection?.features?.length!==225)throw Error('Incomplete WMU boundaries');return collection;}),window.__HS_WMU_VECTOR_TILES__?.prepareGOSRegions()]).then(([,geo])=>{
    fpBcRenderMap(geo,typeof BC_REGION_GEOJSON!=='undefined'?BC_REGION_GEOJSON:null);fpBcMapInitialized=true;
  }).catch(err=>{console.error('[BC filter map]',err);if(fpBcLeafletInstance){fpBcLeafletInstance.remove();fpBcLeafletInstance=null;fpBcGeoLayer=null;}host.replaceChildren();const b=document.createElement('button');b.className='fp-map-loading';b.textContent='Map unavailable · Retry';b.onclick=fpBcOpenMap;host.append(b);}).finally(()=>{fpBcMapPending=null;});
}
function fpBcToggleMap(){fpBcOpenMap();}
function fpBcInitMap(){fpBcOpenMap();}
function fpBcRegionColor(region){return region==='7A'?'#a28c51':region==='7B'?'#7786aa':bcWmuFillColor(region+'-1');}
function fpBcRegionStyle(f){const r=f.properties.region_id,available=(fpBcRegionCounts.get(r)||0)>0,selected=fpBcRegionSelected(r);return{fillColor:available?fpBcRegionColor(r):'#48524a',fillOpacity:available?(selected?.66:.43):.13,color:selected&&available?'#e5f1df':'#829185',weight:selected&&available?2:1.1,opacity:available?.95:.5};}
function fpBcGetStyle(f){const id=fpBcId(f),available=fpBcMatches.has(id),explicit=fpBcSelWMU.has(id),region=fpBcRegion(id),inside=!fpBcFocus||region===fpBcFocus;
  if(!inside)return{fillColor:'#29342e',fillOpacity:.07,color:'#667268',weight:.6,opacity:.2};
  if(!available)return{fillColor:'#48524a',fillOpacity:.19,color:explicit?'#b3b7ad':'#788379',weight:explicit?1.5:.7,opacity:.65,dashArray:explicit?'4 3':null};
  return{fillColor:explicit?'#4ade80':fpBcRegionColor(region),fillOpacity:explicit?.68:!fpBcFocus&&fpBcRegions.has(region)?.60:.48,color:explicit?'#fff':'#b4c1b5',weight:explicit?2.5:fpBcFocus?1:.65,opacity:.95,dashArray:null};
}
function fpBcClearHover(){if(!fpBcHover)return;const layer=fpBcHover;fpBcHover=null;layer.closeTooltip();layer.setStyle(layer.feature.properties.region_id?fpBcRegionStyle(layer.feature):fpBcGetStyle(layer.feature));}
function fpBcHoverLayer(layer,text,point){if(fpBcHover===layer)return;fpBcClearHover();fpBcHover=layer;layer.setStyle({color:'#fff',weight:2.5,opacity:1});if(text)layer.bindTooltip(text,{direction:'center',className:'fp-centered-map-label',interactive:false,opacity:1}).openTooltip(point);}
function fpBcRenderMap(geo,regions){
 const host=document.getElementById('fpBcLeafletMap');if(fpBcLeafletInstance||!host)return;host.replaceChildren();fpBcIndex=window.HSWMUHover.index(geo);
 const m=fpBcLeafletInstance=L.map(host,{center:[54,-124],zoom:5,minZoom:3,maxZoom:13,zoomSnap:.25,zoomDelta:.5,zoomControl:true,scrollWheelZoom:true,touchZoom:true,attributionControl:true});
 hsAddDarkLeafletTiles(m);hsInstallLeafletExpandControl(host.id,m,'BC');
 for(const el of [document.querySelector('#fpBcMapPanel .fp-map-toolbar'),document.getElementById('fpBcMapHint')])if(el){host.append(el);L.DomEvent.disableClickPropagation(el);L.DomEvent.disableScrollPropagation(el);}
 m.createPane('fpLehZones');m.getPane('fpLehZones').style.zIndex=450;
 fpBcGeoLayer=L.geoJSON(geo,{style:fpBcGetStyle,onEachFeature:(f,layer)=>{
   const id=fpBcId(f);
   layer.on('mouseover',()=>{if(fpBcFocus&&fpBcRegion(id)!==fpBcFocus)return;const row=fpBcIndex.byId.get(id);if(!row)return;const [lng,lat]=HSWMUHover.center(row),n=fpBcCounts.get(id)||0;fpBcHoverLayer(layer,'WMU '+id+' · '+n+' '+(n===1?'draw':'draws'),[lat,lng]);});
   layer.on('mouseout',()=>{if(fpBcHover===layer)fpBcClearHover();});
   layer.on('click',()=>{if(!fpBcFocus)fpBcEnterRegion(fpBcRegion(id));else fpBcToggleUnit(id);});
 }});
 // Region geometry is used only for the province camera extent. The visible layer always shows WMUs.
 const fallback={type:'FeatureCollection',features:Object.keys(fpBcRegionNames).map(r=>({type:'Feature',properties:{region_id:r},geometry:{type:'MultiPolygon',coordinates:geo.features.filter(f=>fpBcRegion(fpBcId(f))===r).flatMap(f=>f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates)}}))};
 fpBcRegionLayer=L.geoJSON(regions||fallback,{style:fpBcRegionStyle,onEachFeature:(f,layer)=>{
   const r=f.properties.region_id;
   layer.on('mouseover',()=>fpBcHoverLayer(layer,null));
   layer.on('mouseout',()=>{if(fpBcHover===layer)fpBcClearHover();});
   layer.on('click',()=>fpBcEnterRegion(r));
 }});
 fpBcRegionLabels=L.layerGroup();
 for(const [region,name] of Object.entries(fpBcRegionNames)){const rows=[...fpBcIndex.byId.values()].filter(row=>fpBcRegion(row.id)===region);if(!rows.length)continue;const extent=L.featureGroup(fpBcGeoLayer.getLayers().filter(l=>fpBcRegion(fpBcId(l.feature))===region)).getBounds().getCenter();const center=rows.map(row=>HSWMUHover.center(row)).sort((a,b)=>Math.hypot((a[0]-extent.lng)*.6,a[1]-extent.lat)-Math.hypot((b[0]-extent.lng)*.6,b[1]-extent.lat))[0];L.marker([center[1],center[0]],{interactive:false,keyboard:false,icon:L.divIcon({className:'fp-region-map-label',html:region+'<small>'+name+'</small>',iconSize:[96,30],iconAnchor:[48,15]})}).addTo(fpBcRegionLabels);}
 m.on('mouseout',fpBcClearHover);m.on('zoomstart',fpBcClearHover);fpBcBackToProvince();
}
function fpBcEnterRegion(region){
 if(!(fpBcRegionCounts.get(region)>0)&&!fpBcRegionSelected(region))return;
 if(!fpBcRegionSelected(region)){fpBcClearZones();fpBcRegions.add(region);}
 fpBcFocusRegion(region);
}
function fpBcToggleUnit(id){
 if(!fpBcFocus||fpBcRegion(id)!==fpBcFocus)return;
 if(!fpBcMatches.has(id)&&!fpBcSelWMU.has(id))return;
 fpBcClearZones();
 if(fpBcRegions.delete(fpBcFocus))fpBcSelWMU.add(id);
 else if(fpBcSelWMU.has(id))fpBcSelWMU.delete(id);
 else fpBcSelWMU.add(id);
 // Removing the final specific WMU returns to the region scope, not all BC.
 if(!fpBcRegionSelected(fpBcFocus))fpBcRegions.add(fpBcFocus);
 fpBcRefreshChips();fpUpdateCta();
}
function fpBcSelectWholeRegion(){if(!fpBcFocus)return;fpBcClearZones();for(const id of fpBcSelWMU)if(fpBcRegion(id)===fpBcFocus)fpBcSelWMU.delete(id);fpBcRegions.add(fpBcFocus);fpBcRefreshChips();fpUpdateCta();}
function fpBcFit(bounds){const m=fpBcLeafletInstance;if(!m||!bounds?.isValid())return;m.invalidateSize({animate:false});const phone=matchMedia('(max-width:767px)').matches;m.fitBounds(bounds,{paddingTopLeft:phone?[12,40]:[20,60],paddingBottomRight:phone?[12,30]:[20,46],animate:false,maxZoom:9});}
function fpBcFocusRegion(region){fpBcClearHover();fpBcFocus=region;fpBcSyncMapUi();const layers=fpBcGeoLayer?.getLayers().filter(l=>fpBcRegion(fpBcId(l.feature))===region)||[];if(layers.length)fpBcFit(L.featureGroup(layers).getBounds());fpBcRefreshChips();fpUpdateCta();}
function fpBcBackToProvince(){fpBcClearHover();fpBcFocus='';fpBcSyncMapUi();if(fpBcRegionLayer)fpBcFit(fpBcRegionLayer.getBounds());fpBcRefreshChips();fpUpdateCta();}
function fpBcSyncMapUi(){
 const m=fpBcLeafletInstance;if(m&&fpBcGeoLayer){fpBcRegionLayer?.remove();if(!m.hasLayer(fpBcGeoLayer))fpBcGeoLayer.addTo(m);if(fpBcFocus){fpBcRegionLabels.remove();if(fpBcZoneLayer&&fpBcSelWMU.size===1&&fpBcRegion([...fpBcSelWMU][0])===fpBcFocus)fpBcZoneLayer.addTo(m);}else{fpBcZoneLayer?.remove();fpBcRegionLabels.addTo(m);}}
 const btn=document.getElementById('fpBcMapBtn'),scope=document.getElementById('fpBcMapScope');if(btn)btn.hidden=!fpBcFocus;if(scope)scope.textContent=fpBcFocus?'Region '+fpBcFocus+' · '+fpBcRegionNames[fpBcFocus]:'British Columbia';const whole=document.getElementById('fpBcAllRegion');if(whole){whole.hidden=!fpBcFocus;whole.textContent=fpBcFocus?'All Region '+fpBcFocus:'';}
}
function fpBcRefreshAllStyles(){fpBcClearHover();if(fpBcGeoLayer)fpBcGeoLayer.eachLayer(l=>l.setStyle(fpBcGetStyle(l.feature)));if(fpBcRegionLayer)fpBcRegionLayer.eachLayer(l=>l.setStyle(fpBcRegionStyle(l.feature)));}
function fpBcClearZones(){++fpBcZoneSerial;fpBcZoneOpen=false;fpBcZones.clear();fpBcZoneFeatures=[];if(fpBcZoneLayer){fpBcZoneLayer.remove();fpBcZoneLayer=null;}const btn=document.getElementById('fpBcZoneBtn');if(btn){btn.textContent='Show LEH zones';btn.disabled=false;}const c=document.getElementById('fpBcZoneChips');if(c)c.replaceChildren();}
function fpBcRefreshChips(){const chips=document.getElementById('fpBcMapChips');if(!chips)return;chips.replaceChildren();const add=(label,action)=>{const b=document.createElement('button');b.type='button';b.className='fp-chip active';b.textContent=label+' ×';b.onclick=action;chips.append(b);};if(!fpBcHasArea()){const t=document.createElement('span');t.className='fp-area-hint';t.textContent='All of British Columbia';chips.append(t);}for(const r of fpBcRegions)add('Region '+r,()=>{fpBcRegions.delete(r);fpBcClearZones();if(fpBcFocus===r&&!fpBcRegionSelected(r))fpBcBackToProvince();else{fpBcRefreshChips();fpUpdateCta();}});for(const id of [...fpBcSelWMU].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true})))add('WMU '+id,()=>{fpBcSelWMU.delete(id);fpBcClearZones();if(fpBcFocus&&!fpBcRegionSelected(fpBcFocus))fpBcBackToProvince();else{fpBcRefreshChips();fpUpdateCta();}});const z=document.getElementById('fpBcZoneOptions');if(z)z.hidden=!(fpBcSelWMU.size===1&&!fpBcRegions.size&&fpSelSpecies.size===1);}
function fpBcPaintZones(){if(!fpBcZoneLayer)return;fpBcZoneLayer.eachLayer(l=>l.setStyle({color:fpBcZones.has(l.feature.id)?'#fff':'#eac36b',weight:fpBcZones.has(l.feature.id)?3:1.8,fillColor:'#eac36b',fillOpacity:fpBcZones.has(l.feature.id)?.55:.15,dashArray:l.feature.properties.boundaryKind==='wmu-context'?'5 5':null}));const c=document.getElementById('fpBcZoneChips');c.replaceChildren();for(const f of fpBcZoneFeatures){const b=document.createElement('button');b.type='button';b.className='fp-chip'+(fpBcZones.has(f.id)?' active':'');b.textContent=f.properties.areaLabel+(bcMUMatchesPolygon(f.properties.mu,[...fpBcSelWMU][0])?'':' · '+f.properties.mu);b.title=f.properties.label;b.onclick=()=>fpBcSelectZone(f);c.append(b);}}
function fpBcSelectZone(f){fpBcZones.has(f.id)?fpBcZones.delete(f.id):fpBcZones.set(f.id,f);fpBcPaintZones();fpUpdateCta();}
async function fpBcToggleZones(){if(fpBcZoneOpen){fpBcClearZones();fpUpdateCta();return;}if(fpBcSelWMU.size!==1||fpBcRegions.size||fpSelSpecies.size!==1)return;const mu=[...fpBcSelWMU][0];if(fpBcFocus!==fpBcRegion(mu))fpBcFocusRegion(fpBcRegion(mu));const serial=++fpBcZoneSerial,sp=[...fpSelSpecies][0],btn=document.getElementById('fpBcZoneBtn');btn.disabled=true;btn.textContent='Loading zones…';try{const d=await _lehGetZones([mu]);if(serial!==fpBcZoneSerial)return;const ids=new Set(_lehZoneIdsForMU(d.mu_index,mu).filter(id=>_lehNormalizeSpecies(d.zones[id]?.zt)===_lehZoneTypeForSpecies(sp)));const adjacentCodes=new Set([...ids].flatMap(id=>d.zones[id]?.hunt_codes||[]));const rows=DATA.filter(r=>r.Species===sp&&(bcMUMatchesPolygon(r.MU,mu)||adjacentCodes.has(fpBcCode(r))));fpBcZoneFeatures=_lehFeaturesForDraws(d.zones,d.mu_index,rows,id=>fpBcIndex.byId.get(id)?.f).filter(f=>ids.has(f.id)||f.properties.boundaryKind==='wmu-context'&&bcMUMatchesPolygon(f.properties.mu,mu));fpBcZoneOpen=true;fpBcZoneLayer=L.geoJSON({type:'FeatureCollection',features:fpBcZoneFeatures},{pane:'fpLehZones',onEachFeature:(f,l)=>{l.bindTooltip(f.properties.label,{sticky:false});l.on('click',e=>{L.DomEvent.stopPropagation(e);fpBcSelectZone(f);});}}).addTo(fpBcLeafletInstance);fpBcPaintZones();btn.textContent=fpBcZoneFeatures.length?'Hide LEH zones':'No mapped zones · Close';if(fpBcZoneFeatures.length)fpBcFit(fpBcZoneLayer.getBounds());}catch(e){console.error(e);if(serial===fpBcZoneSerial)btn.textContent='Retry LEH zones';}finally{if(serial===fpBcZoneSerial)btn.disabled=false;}}

function fpBuildBapChips() {
  // BAP chip UI removed; kept so fpReset() doesn't error
}

function fpToggleBap(a) {
  if (fpSelBap.has(a)) fpSelBap.delete(a); else fpSelBap.add(a);
  fpUpdateCta();
}

function fpBuildClassChips() {
  const wrap = document.getElementById('fpClassChips');
  if (!wrap) return;
  wrap.innerHTML = ['Antlered','Antlerless','Any'].map(c =>
    `<div class="fp-chip${fpSelClass.has(c)?' active':''}" onclick="fpToggleClass('${c}')">${c}</div>`
  ).join('');
  const cl = document.getElementById('fpClearClass');
  if (cl) cl.classList.toggle('vis', fpSelClass.size > 0);
}
function fpToggleClass(c) {
  if (fpSelClass.has(c)) fpSelClass.delete(c); else fpSelClass.add(c);
  fpBuildClassChips(); fpUpdateCta();
}

function fpBuildChips() {
  const all = [...new Set(DATA.map(r=>r.Species))].sort();
  document.getElementById('fpSpeciesChips').innerHTML = all.map(s =>
    `<div class="fp-chip${fpSelSpecies.has(s)?' active':''}" onclick="fpToggleSpecies('${s}')">${s}</div>`
  ).join('');
  const cl = document.getElementById('fpClearSpecies');
  if (cl) cl.classList.toggle('vis', fpSelSpecies.size > 0);
}

function fpBuildMU() {
  const wrap = document.getElementById('fpMUGrid');
  if (!wrap) return;
  const relevant = fpSelSpecies.size===0 ? DATA : DATA.filter(r=>fpSelSpecies.has(r.Species));
  const nums = [...new Set(relevant.map(bcDrawRegion))].sort();
  wrap.innerHTML = nums.map(n =>
    `<div class="fp-mu-btn${fpSelMUs.has(n)?' active':''}" onclick="fpToggleMU('${n}')">
      <div class="fp-mu-num">${n}</div>
      <div class="fp-mu-name">${MU_NAMES[n]||''}</div>
    </div>`
  ).join('');
  const cl = document.getElementById('fpClearMU');
  if (cl) cl.classList.toggle('vis', fpSelMUs.size > 0);
}

function fpToggleSpecies(s) {
  if (fpSelSpecies.has(s)) fpSelSpecies.delete(s); else fpSelSpecies.add(s);
  fpBcClearZones();fpBcRefreshChips();
  const relevant = fpSelSpecies.size===0 ? DATA : DATA.filter(r=>fpSelSpecies.has(r.Species));
  const validMUs = new Set(relevant.map(bcDrawRegion));
  fpSelMUs.forEach(m => { if (!validMUs.has(m)) fpSelMUs.delete(m); });
  fpBuildChips(); fpBuildMU(); fpBcRefreshAllStyles(); fpUpdateCta();
}

function fpToggleMU(n) {
  if (fpSelMUs.has(n)) fpSelMUs.delete(n); else fpSelMUs.add(n);
  fpBuildMU(); fpUpdateCta();
}

function fpClearFilter(type) {
  if (type==='species') { fpBcClearZones(); fpSelSpecies.clear();fpBcRefreshChips(); fpBuildChips(); fpBuildMU(); fpBcRefreshAllStyles(); }
  if (type==='class') { fpSelClass.clear(); fpBuildClassChips(); }
  if (type==='mu') { fpSelMUs.clear(); fpBuildMU(); }
  if (type==='bap') { fpSelBap.clear(); }
  if (type==='map') { fpBcRegions.clear();fpBcClearZones();fpBcSelWMU.clear(); fpBcRefreshAllStyles(); fpBcRefreshChips(); }
  fpUpdateCta();
}

function fpOnSlider(v) {
  fpMinOdds = ODDS_STEPS[parseInt(v)];
  const n=document.getElementById('fpOddsNum'), u=document.getElementById('fpOddsUnit'), h=document.getElementById('fpOddsHint');
  if (fpMinOdds===0) { n.textContent='Any'; u.textContent=''; h.textContent='Showing all draws'; }
  else { n.textContent=fpMinOdds; u.textContent='%+'; h.textContent='Min '+fpMinOdds+'% odds'; }
  fpUpdateCta();
}


function fpOnHarvestSlider(v) {
  fpMinHarvest = FP_HARVEST_STEPS[parseInt(v)];
  const n=document.getElementById('fpHarvestNum'), u=document.getElementById('fpHarvestUnit'), h=document.getElementById('fpHarvestHint');
  if (!n) return;
  if (fpMinHarvest===0) { n.textContent='Any'; u.textContent=''; h.textContent='Showing all draws'; }
  else { n.textContent=fpMinHarvest; u.textContent='%+'; h.textContent='Min '+fpMinHarvest+'% success'; }
  fpUpdateCta();
}

function fpReset() {
  fpBcRegions.clear();fpBcClearZones();
  fpSelSpecies.clear(); fpSelClass.clear(); fpSelMUs.clear(); fpSelBap.clear(); fpBcSelWMU.clear(); fpMinOdds=0; fpMinHarvest=0;
  const sl = document.getElementById('fpOddsSlider');
  if (sl) { sl.value=0; fpOnSlider(0); }
  const hs = document.getElementById('fpHarvestSlider');
  if (hs) { hs.value=0; fpOnHarvestSlider(0); }
  fpBuildChips();fpBcBackToProvince();
}

function fpUpdateCta() {
  const candidates=DATA.filter(r=>fpBcMatchesRow(r,true));
  fpBcCounts=new Map();fpBcRegionCounts=new Map();for(const r of candidates){const id=bcNormalizeMU(r.MU),region=fpBcRegion(id);fpBcCounts.set(id,(fpBcCounts.get(id)||0)+1);fpBcRegionCounts.set(region,(fpBcRegionCounts.get(region)||0)+1);}fpBcMatches=new Set(fpBcCounts.keys());
  const codes=fpBcZoneCodes();
  const count=candidates.filter(r=>codes.size?codes.has(fpBcCode(r)):!fpBcHasArea()||fpBcSelected(bcNormalizeMU(r.MU))).length;
  fpBcRefreshAllStyles();
  const hint=document.getElementById('fpBcMapHint'),areaHint=document.getElementById('fpBcAreaHint'),whole=document.getElementById('fpBcAllRegion');
  if(hint){const units=[...fpBcMatches].filter(id=>fpBcRegion(id)===fpBcFocus).length;hint.textContent=fpBcFocus?units+' matching WMU'+(units===1?'':'s')+' · select to narrow':'Click a WMU to open its region';}
  if(areaHint)areaHint.textContent=fpBcFocus?(fpBcRegions.has(fpBcFocus)?'All matching draws in Region '+fpBcFocus+'. Click an available WMU to narrow.':'Selected WMUs only. Add more or choose All Region '+fpBcFocus+'.'):'Select a region on the map, then narrow down to individual WMUs.';
  if(whole)whole.disabled=fpBcRegions.has(fpBcFocus);
  const cta=document.querySelector('#filterPage .fp-cta');if(cta)cta.disabled=count===0;
  const num = document.getElementById('fpMatchNum');
  if (num) num.textContent = count.toLocaleString();
  const lbl = document.getElementById('fpCtaLabel');
  if (lbl) lbl.textContent = `Show ${count.toLocaleString()} ${count===1?'Draw':'Draws'}`;
  const mobileLabel = document.getElementById('fpMobileCtaLabel');
  if (mobileLabel) mobileLabel.textContent = `Show ${count.toLocaleString()} ${count === 1 ? 'Draw' : 'Draws'}`;
}

function applyFiltersAndGoToDraws() {
  if(document.querySelector('#filterPage .fp-cta')?.disabled)return;
  // ── AUTH GATE ─────────────────────────────────────────────────
  if (!window._authUser) {
    window._pendingShowResults = 'bc';
    window.openAuthModal && window.openAuthModal();
    return;
  }
  selFpZoneCodes=fpBcZoneCodes();
  selSpecialTags.clear();selSeasonFrom='';selSeasonTo='';syncSeasonDateControls();
  const search=document.getElementById('search');if(search)search.value='';
  selSpecies = new Set(fpSelSpecies);
  selClass = new Set(fpSelClass);
  selMUs = new Set(fpSelMUs);
  selMinOdds = fpMinOdds;
  selMinHarvest = fpMinHarvest;
  // Apply BAP filter to the draws page (store in global selAreas)
  if (typeof selAreas !== 'undefined') selAreas = new Set(fpSelBap);
  // Apply WMU full IDs from filter page map
  if (typeof selMUsFull !== 'undefined') {
    selMUsFull.clear();
    if(fpBcHasArea())DATA.forEach(r=>{const id=bcNormalizeMU(r.MU);if(fpBcSelected(id))selMUsFull.add(id);});
  }
  // Sync the draws-page slider before showPage so applyFilters picks it up
  const idx = ODDS_STEPS.indexOf(fpMinOdds);
  const sl = document.getElementById('oddsSlider');
  if (sl && idx >= 0) sl.value = idx;
  // showPage('draws') already calls buildMUList, buildSpeciesChips, buildClassChips, applyFilters
  showPage('draws');
}




// [saved vars moved to top]

function saveToStorage() {
  try { localStorage.setItem('huntodds_saved', JSON.stringify(savedDraws)); } catch(e) {}
  updateSavedBadge();
}

function updateSavedBadge() {
  const badge = document.getElementById('savedBadge');
  const badgeMobile = document.getElementById('savedBadgeMobile');
  const total = savedDraws.length + abSavedDraws.length;
  [badge, badgeMobile].forEach(b => {
    if (!b) return;
    if (total > 0) { b.textContent = total; b.style.display = 'inline-flex'; }
    else { b.style.display = 'none'; }
  });
}

function abSaveToStorage() {
  try { localStorage.setItem('huntodds_ab_saved', JSON.stringify(abSavedDraws)); } catch(e) {}
  updateSavedBadge();
}

function abIsStarred(c) {
  const key = 'AB|' + c.species + '|' + c.wmu + '|' + c.draw;
  return abSavedDraws.some(s => s._key === key);
}

function abToggleStar(i) {
  const c = abLastFilteredCards[i];
  if (!c) return;
  const key = 'AB|' + c.species + '|' + c.wmu + '|' + c.draw;
  const idx = abSavedDraws.findIndex(s => s._key === key);
  if (idx >= 0) {
    abSavedDraws.splice(idx, 1);
  } else {
    abSavedDraws.push({...c, _key: key, _province: 'AB'});
  }
  abSaveToStorage();
  const btn = document.querySelector('button.star-btn[data-abidx="' + i + '"]');
  if (btn) {
    const starred = abIsStarred(c);
    btn.classList.toggle('starred', starred);
    btn.style.opacity = starred ? '1' : '';
  }
}

function abRemoveSaved(key) {
  abSavedDraws = abSavedDraws.filter(s => s._key !== key);
  abSaveToStorage();
  renderComparePage();
}

function isStarred(r) {
  const key = r.Species + '|' + r.MU + '|' + r.Code;
  return savedDraws.some(s => s._key === key);
}

function toggleStar(i) {
  const r = filtered[i];
  if (!r) return;
  const key = r.Species + '|' + r.MU + '|' + r.Code;
  const idx = savedDraws.findIndex(s => s._key === key);
  if (idx >= 0) {
    savedDraws.splice(idx, 1);
  } else {
    savedDraws.push({...r, _key: key});
  }
  saveToStorage();
  // Update just this card's star without full re-render
  const btn = document.querySelector(`button.star-btn[onclick*="toggleStar(${i})"]`);
  if (btn) btn.classList.toggle('starred', isStarred(r));
}

function removeSaved(key) {
  savedDraws = savedDraws.filter(s => s._key !== key);
  saveToStorage();
  renderSavedPage();
}

function clearAllSaved() {
  if (!confirm('Remove all saved draws?')) return;
  savedDraws = [];
  abSavedDraws = [];
  compareSelected.clear();
  saveToStorage();
  abSaveToStorage();
  renderSavedPage();
  updateSavedBadge();
}

function toggleCompare() {
  compareMode = !compareMode;
  compareSelected.clear();
  document.getElementById('comparePanel').style.display = 'none';
  renderSavedPage();
}

function closeCompare() {
  compareMode = false;
  compareSelected.clear();
  document.getElementById('comparePanel').style.display = 'none';
  renderSavedPage();
}

function toggleCompareSelect(key) {
  if (compareSelected.has(key)) {
    compareSelected.delete(key);
  } else {
    if (compareSelected.size >= 4) {
      alert('Compare up to 4 draws at a time.');
      return;
    }
    compareSelected.add(key);
  }
  renderSavedPage();
}

function launchCompare() {
  if (compareSelected.size >= 2) buildComparePanel();
}

