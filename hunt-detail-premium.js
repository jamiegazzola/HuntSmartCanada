/* HuntSmart premium BC hunt-detail layer. Keeps existing data/save logic intact. */
(function(){
'use strict';
if(window.__HS_PREMIUM_DETAIL__)return;window.__HS_PREMIUM_DETAIL__=1;
const LEH='https://www2.gov.bc.ca/gov/content/sports-culture/recreation/fishing-hunting/hunting/limited-entry-hunting';
const ZONES=LEH+'/leh-zone-maps';
const REG='https://www.bclaws.gov.bc.ca/civix/document/id/complete/statreg/134_93_02';
function e(v){return typeof ddEscape==='function'?ddEscape(v):String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));}
function n(v){if(v==null||v==='')return null;v=Number(v);return Number.isFinite(v)?v:null}
function pct(v){v=n(v);if(v==null)return'—';if(v>0&&v<.1)return v.toFixed(2)+'%';return(v>=10?Math.round(v):+v.toFixed(1))+'%'}
function harvest(r){try{return computeHarvestSummary(r?.yearly_fill_rates)?.rate??null}catch(_){return null}}
function hist(r){let d={};try{d=bcOddsForChart(r)||{}}catch(_){d=r?.yearly_draw_odds||{}}return Object.entries(d).map(([y,v])=>[String(y),n(v)]).filter(x=>x[1]!=null&&x[1]>0&&x[1]<=100).sort((a,b)=>+a[0]-+b[0])}
function avg(a){return a.length?a.reduce((s,v)=>s+v,0)/a.length:null}
function trend(r,drawOdds){const h=hist(r),ten=avg(h.slice(-10).map(x=>x[1]));if(h.length<2)return{h,ten,msg:'Limited historical draw data'};const last=h[h.length-1],prev=avg(h.slice(-6,-1).map(x=>x[1]));if(prev!=null&&+last[0]===drawOdds.year){const d=last[1]-prev;return{h,ten,msg:Math.abs(d)<.05?'In line with prior 5-year average':(d>0?'+':'')+d.toFixed(1)+' pts vs prior 5-year average'}}return{h,ten,msg:'History through '+last[0]+' · '+h.length+' years'}}
function conf(y){y=+y||0;return y>=10?['Strong sample','good',y+' reporting years']:y>=4?['Moderate sample','mid',y+' reporting years']:y>0?['Limited sample','low',y+' reporting year'+(y===1?'':'s')]:['No harvest sample','muted','No reporting history']}
function drive(r){try{const d=getBCDriveTime(r.MU);if(d){let origin='';try{const id=getHomeCity(),c=Array.isArray(CITIES)&&CITIES.find(x=>x.id===id);origin=c?.name||id||''}catch(_){}return['~'+d.formatted,(d.km?Number(d.km).toLocaleString()+' km':'')+(origin?' · from '+origin:'')]}}catch(_){}return[r.Drive||'—','Drive estimate']}
function css(){if(document.getElementById('hsPremiumDetailCss'))return;const s=document.createElement('style');s.id='hsPremiumDetailCss';s.textContent=`
#drawDetailPage{top:56px!important;inset:56px 0 0!important;height:calc(100dvh - 56px)!important;background:#0d0f0e!important}
#drawDetailPage .hs-pd{width:min(1180px,calc(100% - 40px));max-width:1180px!important;margin:auto!important;padding:18px 0 72px!important}.hs-pd *{box-sizing:border-box}
.hs-pd-top{display:flex;justify-content:space-between;align-items:center;gap:12px;margin-bottom:14px}.hs-pd-actions{display:flex;gap:8px}.hs-pd-btn{min-height:38px;padding:0 13px;border:1px solid rgba(255,255,255,.11);border-radius:10px;background:rgba(255,255,255,.035);color:#dce2dd;font:650 12px 'DM Sans',sans-serif;cursor:pointer}.hs-pd-btn:hover{background:rgba(255,255,255,.07);border-color:rgba(255,255,255,.2)}.hs-pd-btn.green{background:rgba(79,184,94,.13);border-color:rgba(79,184,94,.38);color:#8ce497}
.hs-pd-hero{position:relative;display:grid;grid-template-columns:1fr auto;gap:28px;align-items:center;min-height:164px;padding:26px 30px;border:1px solid rgba(89,185,103,.18);border-radius:18px;background:radial-gradient(circle at 88% 32%,rgba(65,190,84,.15),transparent 34%),linear-gradient(135deg,rgba(255,255,255,.035),rgba(22,53,31,.2))}.hs-pd-hero:before{content:'';position:absolute;left:0;top:18px;bottom:18px;width:3px;background:#4dce61}.hs-pd-eye{color:#67d878;font-size:10px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}.hs-pd-title{margin:6px 0 0;color:#f3f6f3;font:800 38px/1.03 'Playfair Display',serif;letter-spacing:-.035em}.hs-pd-class{margin-top:8px;color:#c3cac4;font-size:13px;font-weight:650}.hs-pd-area{margin-top:6px;color:#6f7a72;font-size:11px}.hs-pd-odd{text-align:right}.hs-pd-odd b{display:block;color:#58df6b;font-size:54px;line-height:.95;letter-spacing:-.055em}.hs-pd-odd span{display:block;margin-top:7px;color:#7d8980;font-size:9px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}.hs-pd-odd small{color:#a7b0a9;font-size:10px}
.hs-pd-quick{display:grid;grid-template-columns:repeat(4,1fr);margin:12px 0 14px;border:1px solid rgba(255,255,255,.08);border-radius:14px;overflow:hidden}.hs-pd-q{padding:14px 16px;border-right:1px solid rgba(255,255,255,.075);min-width:0}.hs-pd-q:last-child{border:0}.hs-pd-l{color:#59645c;font-size:8px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}.hs-pd-v{margin-top:6px;color:#edf1ed;font-size:13px;font-weight:750;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.hs-pd-m{margin-top:3px;color:#68736b;font-size:9px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.hs-pd-main{display:grid;grid-template-columns:minmax(0,1.18fr) minmax(360px,.82fr);gap:14px}.hs-pd-panel{border:1px solid rgba(255,255,255,.08);border-radius:16px;background:rgba(255,255,255,.022);overflow:hidden;min-width:0}.hs-pd-pad{padding:18px}.hs-pd-ph{display:flex;justify-content:space-between;gap:14px}.hs-pd-k{color:#5ed071;font-size:9px;font-weight:800;letter-spacing:.12em;text-transform:uppercase}.hs-pd-h{margin-top:4px;color:#e9eeea;font-size:15px;font-weight:750}.hs-pd-sub{margin-top:5px;color:#6c776f;font-size:10px}.hs-pd-badge{height:max-content;padding:6px 9px;border:1px solid rgba(81,197,98,.18);border-radius:999px;background:rgba(81,197,98,.08);color:#79df86;font-size:9px;font-weight:750;white-space:nowrap}.hs-pd-chart{min-height:175px;padding-top:6px}.hs-pd-chart svg{max-width:100%}.hs-pd-chartfoot{display:flex;justify-content:space-between;gap:10px;color:#68736b;font-size:9px}
.hs-pd-map{position:relative;min-height:348px;background:#111}.hs-pd-mapstyles{position:absolute;z-index:8;top:12px;left:12px;display:flex;gap:6px}.hs-pd-mapstyles .leh-map-btn{background:rgba(13,16,14,.9)!important;backdrop-filter:blur(8px)}#ddPremiumMap.leh-card-map{height:348px!important;min-height:348px!important;aspect-ratio:auto!important;border-radius:16px!important}.hs-pd-mapstatus{position:absolute;z-index:8;left:12px;bottom:12px;max-width:58%;padding:6px 9px;border:1px solid rgba(255,255,255,.11);border-radius:8px;background:rgba(10,12,11,.86);color:#aab3ac;font-size:9px}.hs-pd-open{position:absolute;z-index:9;right:12px;bottom:12px}
.hs-pd-intel{display:grid;grid-template-columns:repeat(3,1fr);gap:10px;margin-top:14px}.hs-pd-i{padding:16px;border:1px solid rgba(255,255,255,.075);border-radius:14px;background:rgba(255,255,255,.02)}.hs-pd-i b{display:block;margin-top:7px;color:#eef2ef;font-size:22px;line-height:1}.hs-pd-i b.green,.hs-pd-i b.good{color:#60dc71}.hs-pd-i b.mid{color:#e3bc48}.hs-pd-i b.low{color:#ed7b70}.hs-pd-i b.muted{color:#7c8680}.hs-pd-i p{margin:7px 0 0;color:#747f77;font-size:10px;line-height:1.45}
.hs-pd-wide,.hs-pd-src{margin-top:14px;padding:18px;border:1px solid rgba(255,255,255,.075);border-radius:16px;background:rgba(255,255,255,.02)}.hs-pd-src{display:grid;grid-template-columns:1fr auto;gap:20px;align-items:center}.hs-pd-links{display:flex;gap:8px;flex-wrap:wrap;justify-content:flex-end}.hs-pd-links a{color:#82d98e;text-decoration:none;font-size:10px;font-weight:700;padding:7px 9px;border:1px solid rgba(78,183,94,.2);border-radius:8px;background:rgba(78,183,94,.055)}
@media(max-width:900px){#drawDetailPage .hs-pd{width:min(100% - 28px,760px);padding-top:14px!important}.hs-pd-main{grid-template-columns:1fr}#ddPremiumMap.leh-card-map{height:300px!important;min-height:300px!important}}
@media(max-width:640px){#drawDetailPage .hs-pd{width:100%;padding:10px 12px max(72px,env(safe-area-inset-bottom))!important}.hs-pd-top{margin-bottom:10px}.hs-pd-btn{min-height:40px;padding:0 11px}.hs-pd-hero{grid-template-columns:1fr;padding:20px 18px}.hs-pd-title{font-size:30px}.hs-pd-odd{text-align:left}.hs-pd-odd b{font-size:46px}.hs-pd-quick{grid-template-columns:repeat(2,1fr)}.hs-pd-q:nth-child(2){border-right:0}.hs-pd-q:nth-child(-n+2){border-bottom:1px solid rgba(255,255,255,.075)}.hs-pd-intel{grid-template-columns:1fr}.hs-pd-src{grid-template-columns:1fr}.hs-pd-links{justify-content:flex-start}#ddPremiumMap.leh-card-map{height:270px!important;min-height:270px!important}}

/* BC selected hunt: field context first; keep AB layout unchanged. */
.hs-pd-bc .hs-pd-field-grid { grid-template-columns:minmax(0,3fr) minmax(0,2fr); align-items:start; }
.hs-pd-bc .hs-pd-field { min-width:0; }
.hs-pd-bc .hs-pd-field .dd-wu-section { margin-top:14px; }
.hs-pd-bc .hs-pd-field .dd-wu-body { font-size:14px; line-height:1.65; color:#d3ded6; overflow-wrap:anywhere; }
.hs-pd-bc .hs-pd-notes { border-color:#6b5833; background:rgba(196,122,26,.07); }
.hs-pd-bc .hs-pd-notes .hs-pd-sub { color:#d7c8a8; font-size:13px; line-height:1.6; overflow-wrap:anywhere; }
.hs-pd-bc .hs-pd-history { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; margin-top:14px; align-items:start; }
.hs-pd-bc .hs-pd-history > :only-child { grid-column:1/-1; }
.hs-pd-bc .hs-pd-quick .hs-pd-v { white-space:normal; overflow-wrap:anywhere; }
@media(max-width:980px) {
  .hs-pd-bc .hs-pd-field-grid,.hs-pd-bc .hs-pd-history { grid-template-columns:minmax(0,1fr); }
  .hs-pd-bc .hs-pd-map { min-height:0; }
  .hs-pd-bc #ddPremiumMap.leh-card-map { height:290px!important; min-height:290px!important; }
}
/* Flat, utilitarian hunt detail. Keep the page focused on the hunt, not decoration. */
#drawDetailPage .hs-pd-bc .hs-pd-hero{min-height:0;gap:12px;padding:8px 0 13px;background:none;border:0;border-bottom:1px solid rgba(255,255,255,.12);border-radius:0;grid-template-columns:minmax(0,1fr) auto}
#drawDetailPage .hs-pd-bc .hs-pd-hero:before{display:none}
#drawDetailPage .hs-pd-bc .hs-pd-eye{font-size:10px;color:#a4b0a7;letter-spacing:.03em;text-transform:none}
#drawDetailPage .hs-pd-bc .hs-pd-title{font:700 24px/1.18 'DM Sans',sans-serif;letter-spacing:-.025em;margin-top:4px}
#drawDetailPage .hs-pd-bc .hs-pd-class{margin-top:4px;font-size:13px}
#drawDetailPage .hs-pd-bc .hs-pd-area{margin-top:3px;color:#a2aea5;font-size:11px}
#drawDetailPage .hs-pd-bc .hs-pd-odd{text-align:right;min-width:72px}
#drawDetailPage .hs-pd-bc .hs-pd-odd b{font-size:29px;letter-spacing:-.025em;color:#f1f4f1;font-variant-numeric:tabular-nums}
#drawDetailPage .hs-pd-bc .hs-pd-odd span{margin-top:4px;font-size:10px;letter-spacing:0;text-transform:none;color:#a4b0a7}
#drawDetailPage .hs-pd-bc .hs-pd-top{gap:6px;margin-bottom:4px}
#drawDetailPage .hs-pd-bc .hs-pd-actions{gap:6px}
#drawDetailPage .hs-pd-bc .hs-pd-btn{min-height:44px;font-size:12px;padding:0 10px;border-radius:8px}
#drawDetailPage .hs-pd-bc .hs-pd-quick{margin:0 0 12px;border:0;border-bottom:1px solid rgba(255,255,255,.12);border-radius:0}
#drawDetailPage .hs-pd-bc .hs-pd-q{padding:9px 8px;border:0}
#drawDetailPage .hs-pd-bc .hs-pd-l{font-size:10px;letter-spacing:0;text-transform:none;color:#a4b0a7}
#drawDetailPage .hs-pd-bc .hs-pd-v{font-size:13px;margin-top:3px}
#drawDetailPage .hs-pd-bc .hs-pd-m{font-size:10px;color:#9ba69e;white-space:normal}
#drawDetailPage .hs-pd-bc .hs-pd-map{min-height:0;background:#171e19;border-radius:10px}
#drawDetailPage .hs-pd-bc #ddPremiumMap{height:290px!important;min-height:290px!important;position:relative}
#drawDetailPage .hs-pd-bc .hs-pd-mapstyles{top:8px;left:8px}
#drawDetailPage .hs-pd-bc .hs-pd-mapstyles .leh-map-btn{min-height:40px;border-radius:6px}
#drawDetailPage .hs-pd-bc .hs-pd-open{right:8px;bottom:8px}
#drawDetailPage .hs-pd-bc .hs-pd-mapstatus{left:8px;bottom:8px;max-width:48%;font-size:10px}
#drawDetailPage .hs-pd-bc .hs-pd-mapstyles{position:static;display:flex;gap:5px;padding:8px;z-index:auto}
#drawDetailPage .hs-pd-bc .hs-pd-mapstyles button{flex:1}
#drawDetailPage .hs-pd-bc .hs-pd-mapstatus{position:static;max-width:none;margin:0 8px 8px}
#drawDetailPage .hs-pd-bc .hs-pd-open{position:static;margin:0 8px 8px}

#drawDetailPage .hs-pd-bc .hs-pd-boundary{width:100%;height:100%;display:flex;align-items:center;justify-content:center;background:#171e19}
#drawDetailPage .hs-pd-bc .hs-pd-boundary svg{display:block;width:100%;height:100%}
#drawDetailPage .hs-pd-bc .hs-pd-boundary-message{padding:20px;text-align:center;font-size:12px;color:#a4b0a7}
#drawDetailPage .hs-pd-bc .hs-pd-panel,#drawDetailPage .hs-pd-bc .hs-pd-wide,#drawDetailPage .hs-pd-bc .hs-pd-src,#drawDetailPage .hs-pd-bc .hs-pd-i{border-radius:8px;background:transparent}
#drawDetailPage .hs-pd-bc .hs-pd-pad,#drawDetailPage .hs-pd-bc .hs-pd-wide,#drawDetailPage .hs-pd-bc .hs-pd-src{padding:12px}
#drawDetailPage .hs-pd-bc .hs-pd-k{display:none}
#drawDetailPage .hs-pd-bc .hs-pd-h{font-size:16px;margin-top:0}
#drawDetailPage .hs-pd-bc .hs-pd-field .dd-wu-body{font-size:13px;line-height:1.5}
#drawDetailPage .hs-pd-bc .hs-pd-intel{grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}
#drawDetailPage .hs-pd-bc .hs-pd-i{padding:10px}
#drawDetailPage .hs-pd-bc .hs-pd-i b{font-size:18px}
#drawDetailPage .hs-pd-bc .hs-pd-i p{font-size:11px;color:#a4b0a7}
@media(max-width:640px){
 #drawDetailPage .hs-pd-bc{padding-top:8px!important}
 #drawDetailPage .hs-pd-bc .hs-pd-title{font-size:21px}
 #drawDetailPage .hs-pd-bc .hs-pd-odd b{font-size:27px}
 #drawDetailPage .hs-pd-bc .hs-pd-q{padding:7px 4px}
 #drawDetailPage .hs-pd-bc .hs-pd-q:nth-child(-n+2){border-bottom:0}
 #drawDetailPage .hs-pd-bc .hs-pd-m{display:none}
 #drawDetailPage .hs-pd-bc .hs-pd-map{min-height:0}
 #drawDetailPage .hs-pd-bc #ddPremiumMap{height:250px!important;min-height:250px!important}
}
`;document.head.appendChild(s)}
function key(d){try{return typeof bcDrawStableKey==='function'?bcDrawStableKey(d):d.Code+'_'+d.MU}catch(_){return d.Code+'_'+d.MU}}
window.ddPremiumCompare=function(){if(typeof _drawDetailData==='undefined'||!_drawDetailData)return;const t=_drawDetailData.type,d=_drawDetailData.data,k=t==='BC'?key(d):(d._key||(d.species+'_'+d.wmu).replace(/\s+/g,'_'));try{if(t==='BC'){const ok=savedDraws.some(x=>typeof bcSavedMatchesDraw==='function'?bcSavedMatchesDraw(x,d):String(x.Code)===String(d.Code)&&String(x.MU)===String(d.MU));if(!ok){const x={...d,_key:k};savedDraws.push(x);localStorage.setItem('huntodds_saved',JSON.stringify(savedDraws));import('./sync.js').then(m=>m.syncSaveBCDraw&&m.syncSaveBCDraw(x)).catch(()=>{})}savedProvince='BC'}else{const ok=abSavedDraws.some(x=>x._key===k);if(!ok){const x={...d,_key:k};abSavedDraws.push(x);localStorage.setItem('huntodds_ab_saved',JSON.stringify(abSavedDraws));import('./sync.js').then(m=>m.syncSaveABDraw&&m.syncSaveABDraw(x)).catch(()=>{})}savedProvince='AB'}updateSavedBadge?.();compareMode=true;compareSelected.clear();compareSelected.add(k);showPage('saved');renderSavedPage();_updateActionBar?.()}catch(err){console.warn('[detail compare]',err)}};
window.ddPremiumMap=function(){if(typeof _drawDetailData==='undefined'||!_drawDetailData)return;const t=_drawDetailData.type,d=_drawDetailData.data;showPage('map');if(t!=='BC')return;let i=0;function go(){if(++i>14)return;if(typeof fullMapInstance==='undefined'||!fullMapInstance){setTimeout(go,160);return}try{fullMapSetProvince?.('BC');if(d.Species)fullMapSetSpecies?.(d.Species);if(d.MU)fullMapSelectWMU?.(String(d.MU),false);const geo=(typeof bcWmuGeoJSON!=='undefined'&&bcWmuGeoJSON)||(typeof BC_WMU_GEOJSON!=='undefined'&&BC_WMU_GEOJSON),f=geo?.features?.find(x=>String(x.properties?.wmu_id||'').replace(/^0+/,'')===String(d.MU||'').replace(/^0+/,''));if(f) _fullMapFitFeature?.(f,13);if(d.Zone&&typeof _lehGetZones==='function')_lehGetZones([d.MU]).then(z=>{const zs=z.zones||z,idx=z.mu_index||{},id=_lehFindZoneId?.(zs,idx,String(d.MU||''),String(d.Zone||''),String(d.Species||''));if(id&&zs[id])setTimeout(()=>{try{_setLEHActiveFromFeature?.({id,properties:{id,label:zs[id].lb||'',mu:zs[id].mu||d.MU,zoneLetter:String(d.Zone).replace(/[^A-Za-z]/g,'')},geometry:zs[id].g})}catch(_){}},550)}).catch(()=>{})}catch(_){setTimeout(go,160)}}setTimeout(go,120)};

function fieldMarkup(parts,loading) {
  const fields=[['Terrain &amp; conditions',parts[0]],['Access &amp; what to expect',parts[1]]];
  return fields.filter(([,value])=>value).map(([label,value])=>' <div class="dd-wu-section"><div class="dd-wu-label">'+label+'</div><div class="dd-wu-body">'+e(value)+'</div></div>').join('') || '<p class="hs-pd-sub">'+(loading?'Loading terrain and access information…':'Terrain and access information is not available for this hunt.')+'</p>';
}


function boundaryPreview(container,r){
  if(!container||!container.isConnected)return;
  const status=document.getElementById('ddPremiumMap_status');
  const preview=container.querySelector('.hs-pd-boundary');
  if(!preview)return;
  const current=()=>container.isConnected&&preview.isConnected&&document.getElementById('ddPremiumMap')===container;
  function draw(zoneGeom,unitGeom){
    if(!current())return;
    const polys=g=>!g?[]:g.type==='Polygon'?[g.coordinates]:g.type==='MultiPolygon'?g.coordinates:[];
    const rings=[...polys(unitGeom),...polys(zoneGeom)].flat();
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for(const ring of rings)for(const p of ring){if(!Number.isFinite(p[0])||!Number.isFinite(p[1]))continue;minX=Math.min(minX,p[0]);maxX=Math.max(maxX,p[0]);minY=Math.min(minY,p[1]);maxY=Math.max(maxY,p[1])}
    if(!Number.isFinite(minX)||maxX===minX||maxY===minY)return;
    const cos=Math.max(.2,Math.cos((minY+maxY)*Math.PI/360));
    const scale=Math.min(276/((maxX-minX)*cos),164/(maxY-minY));
    const width=(maxX-minX)*cos*scale,height=(maxY-minY)*scale;
    function path(g){return polys(g).flat().map(ring=>{const step=Math.max(1,Math.ceil(ring.length/900));return ring.filter((_,i)=>i%step===0||i===ring.length-1).map((p,i)=>(i?'L':'M')+((320-width)/2+(p[0]-minX)*cos*scale).toFixed(1)+' '+((250-height)/2+(maxY-p[1])*scale).toFixed(1)).join(' ')+'Z'}).join(' ')}
    preview.innerHTML='<svg viewBox="0 0 320 250" role="img" aria-label="Simplified hunt boundary preview" xmlns="http://www.w3.org/2000/svg"><path d="'+path(unitGeom)+'" fill="#253c2c" stroke="#9bac9e" stroke-width="1.2" fill-rule="evenodd"/><path d="'+path(zoneGeom)+'" fill="#346b50" stroke="#e3f5e9" stroke-width="1.6" fill-rule="evenodd"/><text x="12" y="238" fill="#a4b0a7" font-size="9">Boundary preview · not for navigation</text></svg>';
    if(status)status.textContent=zoneGeom?(r.Zone?'Zone '+r.Zone:'Hunt Area '+r.MU)+' · boundary preview · Select Satellite or Topo to retry':'WMU '+r.MU+' · boundary preview · Select Satellite or Topo to retry';
  }
  let unit=null;
  try{unit=_lehFindWMUFeature(String(r.MU||''))?.geometry||null}catch(_){}
  draw(null,unit);
  if(typeof _lehGetZones==='function'){
    Promise.all([_lehGetZones([r.MU]),_lehEnsureWMUFeature(r.MU)]).then(([data,wmuFeature])=>{
      if(!current())return;
      const zones=data.zones||data,idx=data.mu_index||{};
      unit=wmuFeature?.geometry||unit;
      const features=_lehFeaturesForDraws(zones,idx,[r],()=>wmuFeature);
      if(features.length){const polygons=features.flatMap(f=>f.geometry.type==='Polygon'?[f.geometry.coordinates]:f.geometry.coordinates);draw({type:'MultiPolygon',coordinates:polygons},unit);}
      else if(!unit&&status)status.textContent='Boundary unavailable · open full map';
    }).catch(()=>{if(current()&&!unit&&status)status.textContent='Boundary unavailable · open full map'});
  }else if(!unit&&status)status.textContent='Boundary unavailable · open full map';
}
window.ddLoadInteractiveMap=async function(tile){
  const container=document.getElementById('ddPremiumMap'),r=_drawDetailData?.data;
  if(!container||!r||_drawDetailData.type!=='BC'||!['satellite','topo'].includes(tile))return;
  if(typeof _lehCardMaps!=='undefined'&&_lehCardMaps.ddPremiumMap){bcCardMapSetLayer('ddPremiumMap',tile);return}
  const current=()=>container.isConnected&&container===document.getElementById('ddPremiumMap')&&_drawDetailData?.data===r;
  const buttons=container.parentElement.querySelectorAll('.hs-pd-mapstyles .leh-map-btn');
  function highlight(value){
    for(const btn of buttons){
      const on=btn.dataset.tile===value;
      btn.classList.toggle('active',on);btn.setAttribute('aria-pressed',String(on));
    }
  }
  highlight(tile);
  container.dataset.tile=tile;
  if(container.dataset.pending)return;
  container.dataset.pending='1';
  function fallback(){
    if(!current())return;
    disposeDetailMap();
    highlight('');
    container.classList.remove('mapboxgl-map','hs-hunt-card-map');
    container.innerHTML='<div class="hs-pd-boundary"><div class="hs-pd-boundary-message">Imagery unavailable. Choose a map below to retry.</div></div>';
    const status=document.getElementById('ddPremiumMap_status');
    if(status)status.textContent='Imagery unavailable';
    boundaryPreview(container,r);
    const note=document.createElement('div');
    note.className='hs-pd-boundary-message';note.textContent='Imagery unavailable · Select Satellite or Topo to retry';
    if(status)status.prepend(note);
  }
  container.onDetailFallback&&container.removeEventListener('hs-map-unavailable',container.onDetailFallback);
  container.onDetailFallback=fallback;
  container.addEventListener('hs-map-unavailable',fallback,{once:true});
  try{
    await ensureHuntMapLibrary();
    if(!current())return;
    container.replaceChildren();
    bcCardMapInit('ddPremiumMap',String(r.MU),String(r.Zone||''),String(r.Species||''),String(r.Code||''));
  }catch(err){console.warn('[detail map]',err);fallback()}
  finally{delete container.dataset.pending}
};
function disposeDetailMap(){
  if(typeof _lehCardMaps==='undefined'||!_lehCardMaps.ddPremiumMap)return;
  try{_lehCardMaps.ddPremiumMap.remove()}catch(_){}
  delete _lehCardMaps.ddPremiumMap;
}

function bcDetailEnhance(page,r,presentation,drawOdds){
  const root=page.querySelector('.hs-pd-bc');if(!root)return;
  const pct=drawOdds&&drawOdds.pct!=null?+drawOdds.pct:null;
  const odd=root.querySelector('.hs-pd-odd');
  if(odd&&presentation.state==='established'&&pct!=null&&isFinite(pct)){
    const band=pct>=5?'good':pct>=1?'fair':'tough';
    const label={good:'Good odds',fair:'Fair odds',tough:'Tough draw'}[band];
    odd.classList.add('hs-tone-'+band);
    const v=document.createElement('div');v.className='hs-pd-verdict';
    const ratio=pct>0?Math.max(1,Math.round(100/pct)):null;
    v.innerHTML='<span class="hs-pd-chip">'+label+'</span>'+(ratio?'<span class="hs-pd-ratio">About 1 in '+ratio.toLocaleString()+' drawn</span>':'');
    odd.appendChild(v);
  }
  const kids=[...root.children];
  const find=fn=>kids.find(fn)||null;
  const has=(el,c)=>el.classList&&el.classList.contains(c);
  const history=find(el=>has(el,'hs-pd-history'));
  const results=find(el=>/Actual draw results/.test(el.querySelector(':scope > .hs-pd-h')?.textContent||''));
  let records=null;
  if(history&&results){for(let el=history.nextElementSibling;el&&el!==results;el=el.nextElementSibling){if(el.textContent.trim()){records=el;break;}}}
  const odds=find(el=>has(el,'hs-pd-intel'))||find(el=>/Historical harvest success/.test(el.textContent)&&has(el,'hs-pd-panel'))||history;
  const sections=[
    ['map','Map & terrain',find(el=>has(el,'hs-pd-field-grid'))],
    ['notes','Restrictions',find(el=>has(el,'hs-pd-notes'))],
    ['odds','Odds & harvest',odds],
    ['records','Records',records],
    ['results','Draw results',results],
    ['sources','Sources',find(el=>has(el,'hs-pd-src'))]
  ].filter(s=>s[2]);
  if(sections.length<3)return;
  const nav=document.createElement('nav');nav.className='hs-pd-jump';nav.setAttribute('aria-label','Jump to section');
  sections.forEach(([id,label,el])=>{el.id='hs-pd-sec-'+id;el.setAttribute('data-hs-section',id);const a=document.createElement('a');a.href='#hs-pd-sec-'+id;a.textContent=label;a.dataset.target=id;nav.appendChild(a);});
  const quick=find(el=>has(el,'hs-pd-quick'));
  (quick||root.querySelector('.hs-pd-hero'))?.after(nav);
  const scroller=document.getElementById('drawDetailPage');
  const reduce=()=>window.matchMedia&&matchMedia('(prefers-reduced-motion: reduce)').matches;
  const links=[...nav.querySelectorAll('a')];
  const setActive=id=>links.forEach(a=>{const on=a.dataset.target===id;a.classList.toggle('active',on);if(on){a.setAttribute('aria-current','true');const nr=nav.getBoundingClientRect(),ar=a.getBoundingClientRect();if(ar.left<nr.left||ar.right>nr.right)nav.scrollTo({left:a.offsetLeft-16,behavior:reduce()?'auto':'smooth'});}else a.removeAttribute('aria-current');});
  let lock=0,picked='';
  nav.addEventListener('click',ev=>{const a=ev.target.closest('a');if(!a)return;ev.preventDefault();const el=document.getElementById('hs-pd-sec-'+a.dataset.target);if(!el)return;picked=a.dataset.target;setActive(picked);lock=Date.now()+700;el.scrollIntoView({behavior:reduce()?'auto':'smooth',block:'start'});});
  const spy=()=>{if(!nav.isConnected){(scroller||window).removeEventListener('scroll',onScroll);return;}if(Date.now()<lock)return;const line=nav.getBoundingClientRect().bottom+24;let cur=sections[0][0];for(const [id,,el] of sections){if(el.getBoundingClientRect().top<=line)cur=id;}const sc=scroller||document.scrollingElement;if(sc&&sc.scrollTop+sc.clientHeight>=sc.scrollHeight-4)cur=picked||sections[sections.length-1][0];setActive(cur);};
  let raf=0;const onScroll=()=>{if(!raf)raf=requestAnimationFrame(()=>{raf=0;spy();});};
  (scroller||window).addEventListener('scroll',onScroll,{passive:true});
  ['wheel','touchmove','keydown'].forEach(t=>(scroller||window).addEventListener(t,()=>{picked='';},{passive:true}));
  requestAnimationFrame(spy);
}
function renderBC(page,r){css();disposeDetailMap();const previewLocked=window.HSResearchPreview?.locked('BC',r)||false;const presentation=bcHuntPresentation(r),drawOdds=getBCDrawOdds(r),tr=trend(r,drawOdds),hv=harvest(r),yrs=+(r.fill_rate_years||Object.keys(r.yearly_fill_rates||{}).length||0),cf=conf(yrs),dr=drive(r),saved=ddDetailIsSaved?.()||false,ratio=r.Synopsis_Odds||'—',map='ddPremiumMap';let chart='';if(tr.h.length>=2&&typeof buildOddsLineChart==='function'){const d={};tr.h.forEach(x=>d[x[0]]=x[1]);try{chart=buildOddsLineChart(d,'ddPremiumOdds',tr.ten==null?undefined:+tr.ten.toFixed(1))}catch(_){}}let hchart='';const fills=Object.entries(r.yearly_fill_rates||{}).map(([y,v])=>{v=n(v);return[y,v!=null&&v<=1?v*100:v]}).filter(x=>x[1]!=null);if(fills.length>=3&&typeof buildGreenBarChart==='function'){const d={};fills.forEach(x=>d[x[0]]=x[1]);try{hchart=buildGreenBarChart(d,'ddPremiumHarvest')}catch(_){}}
const area=['MU '+(r.MU||'—'),r.Zone?'Zone '+r.Zone:'',r.MU_Name||r.Area||''].filter(Boolean).join(' · '),note=String(r.Notes||'').replace(/^📝\s*/,'')||'BC Limited Entry Hunting data and current provincial regulations.',wu=String(r.writeup||(typeof getWriteup==='function'?getWriteup(r):'')||'').split('|||');
page.innerHTML=`<div class="draw-detail-wrap hs-dd-v80-wrap hs-pd hs-pd-bc"><div class="hs-pd-top"><button class="hs-pd-btn" onclick="ddReturnToPreviousPage('draws')">${window.__drawDetailReturnPage==='map'?'← Back to map':'← Back to draws'}</button><div class="hs-pd-actions"><button class="hs-pd-btn ${saved?'green':''}" onclick="ddToggleDetailSave()">${saved?'★ Saved':'☆ Save hunt'}</button><button class="hs-pd-btn" onclick="ddPremiumCompare()">⇄ Compare</button></div></div>
<section class="hs-pd-hero"><div><div class="hs-pd-eye">BC · Limited Entry</div><h1 class="hs-pd-title">${e(r.Species||'Hunt')}</h1><div class="hs-pd-class">${e(r.Class||'Limited Entry Hunt')}</div>${bcRestrictionLabels(r)}${bcBowSeasonNote(r)}<div class="hs-pd-area">${e(area)}</div></div><div class="hs-pd-odd hs-bc-detail-status hs-bc-state-${presentation.state}"><b>${e(presentation.title)}</b><span>${e(presentation.sub)}</span></div></section>
<section class="hs-pd-quick"><div class="hs-pd-q"><div class="hs-pd-l">Draw code</div><div class="hs-pd-v">${e(r.Code||'—')}</div><div class="hs-pd-m">Limited Entry Hunt</div></div><div class="hs-pd-q"><div class="hs-pd-l">Season</div><div class="hs-pd-v">${e(bcSeasonDisplay(r))}</div><div class="hs-pd-m">LEH season</div></div><div class="hs-pd-q"><div class="hs-pd-l">${e(presentation.quotaLabel)}</div><div class="hs-pd-v">${e(presentation.quota??'—')}</div><div class="hs-pd-m">${e(presentation.quotaBasis)}</div></div><div class="hs-pd-q"><div class="hs-pd-l">Drive estimate</div><div class="hs-pd-v">${e(dr[0])}</div><div class="hs-pd-m">${e(dr[1])}</div></div></section>
${bcHuntStatusNote(r)}
${window.HSResearchPreview?.panel("BC",r)||""}
<section class="hs-pd-main hs-pd-field-grid">${previewLocked?'<div class="hs-pd-panel hs-pd-pad"><div class="hs-pd-h">Detailed hunt zone map</div><div class="hs-pd-sub">Unlock hunt research to view the interactive map.</div></div>':`<div class="hs-pd-panel hs-pd-map leh-card-map-wrap"><div id="${map}" data-mu="${e(r.MU||'')}" data-zone="${e(r.Zone||'')}" data-species-type="${e(r.Species||'')}" data-hunt-code="${e(r.Code||'')}"><div class="hs-pd-boundary"><div class="hs-pd-boundary-message">Loading satellite imagery…</div></div></div><div class="hs-pd-mapstyles"><button id="${map}_btn_satellite" class="leh-map-btn" data-tile="satellite" onclick="ddLoadInteractiveMap('satellite')">Satellite</button><button id="${map}_btn_topo" class="leh-map-btn" data-tile="topo" onclick="ddLoadInteractiveMap('topo')">Topo</button></div><div id="${map}_status" class="hs-pd-mapstatus">${e(r.Zone?'Zone '+r.Zone:'MU '+(r.MU||''))}</div><button class="hs-pd-btn green hs-pd-open" onclick="ddPremiumMap()">Open full map ↗</button></div>`}<section class="hs-pd-panel hs-pd-pad hs-pd-field"><div class="hs-pd-k">Field context</div><div class="hs-pd-h">Terrain &amp; access</div><div class="hs-pd-field-content">${fieldMarkup(previewLocked?[wu[0]]:wu,typeof WRITEUPS!=='undefined'&&!WRITEUPS)}</div></section></section>
${r.Notes?`<section class="hs-pd-wide hs-pd-notes"><div class="hs-pd-h">Hunt notes &amp; restrictions</div><div class="hs-pd-sub">${e(r.Notes)}</div></section>`:''}
${previewLocked?'<section class="hs-pd-panel hs-pd-pad"><div class="hs-pd-h">Historical harvest success</div><div class="hs-pd-sub">Unlock hunt research to view success rates and data confidence.</div></section>':`<section class="hs-pd-intel"><div class="hs-pd-i"><div class="hs-pd-l">Harvest success</div><b class="green">${e(hv==null?presentation.missingHarvest:pct(hv))}</b><p>${yrs?'All-time result across '+yrs+' reporting year'+(yrs===1?'':'s')+'.':'No harvest series matched this hunt.'}</p></div><div class="hs-pd-i"><div class="hs-pd-l">Harvest data confidence</div><b class="${e(cf[1])}">${e(cf[0])}</b><p>${e(cf[2])} · sample size matters when judging success.</p></div></section>`}
<section class="hs-pd-history"><div class="hs-pd-panel hs-pd-pad"><div class="hs-pd-ph"><div><div class="hs-pd-k">Draw history</div><div class="hs-pd-h">Draw odds trend</div><div class="hs-pd-sub">Historical draw odds</div></div><div class="hs-pd-badge">${e(tr.msg)}</div></div><div class="hs-pd-chart">${chart||'<div class="hs-pd-sub" style="padding:36px 0">Not enough historical draw data to chart this hunt yet.</div>'}</div><div class="hs-pd-chartfoot"><span>${tr.h.length?tr.h.length+' years of draw results':'No draw history'}</span><span>${tr.ten==null?'':'Historical avg '+pct(tr.ten)}</span></div></div>${!previewLocked&&hchart?`<section class="hs-pd-panel hs-pd-pad hs-pd-harvest"><div class="hs-pd-k">Historical data</div><div class="hs-pd-h">Harvest success history</div><div class="hs-pd-sub">Year-by-year hunter success where provincial reporting is available.</div>${hchart}</section>`:''}</section>
${window.HSTrophyData?.bcMarkup(r)||window.HSPublicHarvest?.bcMarkup(r)||''}
<section class="hs-pd-panel hs-pd-pad"><div class="hs-pd-h">Actual draw results &amp; allocation</div><div class="hs-pd-quick">${bcActualResultFields(r).map(([label,value])=>`<div class="hs-pd-q"><div class="hs-pd-l">${e(label)}</div><div class="hs-pd-v">${e(value)}</div></div>`).join('')}</div><div class="hs-pd-sub">${e(bcActualResultNote(r))}</div></section><section class="hs-pd-src"><div><div class="hs-pd-h">Official sources</div><div class="hs-pd-sub">HuntSmart should be used alongside current provincial regulations and official zone maps.</div></div><div class="hs-pd-links"><a href="${LEH}" target="_blank" rel="noopener">BC LEH ↗</a><a href="${ZONES}" target="_blank" rel="noopener">Zone maps ↗</a><a href="${REG}" target="_blank" rel="noopener">Regulation ↗</a></div></section></div>`;
// When opened from a map before descriptions finish loading, hydrate just
// the field section. Do not rebuild the map or reset the user's camera.
if(!previewLocked&&!wu[0]&&!wu[1]&&typeof loadWriteups==='function') {
  const field=page.querySelector('.hs-pd-field-content');
  loadWriteups().then(()=>{
    if(field?.isConnected)field.innerHTML=fieldMarkup(String((typeof getWriteup==='function'?getWriteup(r):'')||'').split('|||'),false);
  }).catch(()=>{if(field?.isConnected)field.innerHTML=fieldMarkup([],false);});
}
try{bcDetailEnhance(page,r,presentation,drawOdds)}catch(_){}
const container=page.querySelector('#ddPremiumMap');
if(container)requestAnimationFrame(()=>{
  if(container.isConnected&&_drawDetailData?.data===r&&!container.dataset.tile)window.ddLoadInteractiveMap('satellite');
});
}
const base=typeof renderDrawDetailPage==='function'?renderDrawDetailPage:null;if(!base)return;
renderDrawDetailPage=function(){
  const p=document.getElementById('drawDetailPage');
  if(p&&typeof _drawDetailData!=='undefined'&&_drawDetailData?.type==='BC'){
    try{
      const existing=p.querySelector('.hs-pd-bc');
      const identity=key(_drawDetailData.data);
      if(existing&&existing.dataset.huntKey===identity&&getComputedStyle(p).display!=='none'){
        const button=existing.querySelector('.hs-pd-actions button');
        const saved=ddDetailIsSaved();
        if(button){button.classList.toggle('green',saved);button.textContent=saved?'★ Saved':'☆ Save hunt'}
        return;
      }
      renderBC(p,_drawDetailData.data);
      p.querySelector('.hs-pd-bc').dataset.huntKey=identity;
      p.scrollTop=0;
      return;
    }catch(err){console.warn('[hunt detail]',err)}
  }
  disposeDetailMap();
  const out=base.apply(this,arguments);
  css();p?.querySelector('.draw-detail-wrap')?.classList.add('hs-pd');
  return out;
};
window.__HS_FAST_DETAIL__=true;
const page=document.getElementById('drawDetailPage');
if(page)new MutationObserver(()=>{if(getComputedStyle(page).display==='none')disposeDetailMap()}).observe(page,{attributes:true,attributeFilter:['style','class']});
})();
