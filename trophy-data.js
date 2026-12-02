/* Hunt-level registration summaries. Only the signed-in request returns statistics. */
(() => {
  'use strict';
  const active = new WeakMap();
  const zones = new WeakMap();
  const number = value => Number.isFinite(value) ? value.toLocaleString('en-CA', { maximumFractionDigits: 2 }) : '—';
  const formatMonth = month => new Intl.DateTimeFormat('en-CA', {month:'short', timeZone:'UTC'}).format(Date.UTC(2000,month-1,1));
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  function units(province, value) {
    const pattern = province === 'BC' ? /^[1-8]-\d{1,2}$/ : /^[1-5]\d{2}[A-Z]?$/;
    const parts = String(value ?? '').toUpperCase().split(/\s*(?:,|\/|&|\band\b)\s*/i).map(s => s.trim().replace(/[*+]+$/,''));
    return parts.every(s => pattern.test(s)) ? [...new Set(parts)] : [];
  }
  function markup(province, species, wmu, zone = '') {
    if (!species) return '';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    return '<details class="hs-trophy" data-province="'+esc(province)+'" data-species="'+esc(species)+'" data-wmu="'+esc(wmu)+'" data-zone="'+esc(zone)+'"><summary>Trophy Data <small>Premium</small></summary><div class="hs-trophy-body"></div></details>';
  }
  function mountAB(panel, card) {
    const html = markup('AB', card.species, card.wmu);
    if (!html) return null;
    panel.insertAdjacentHTML('beforeend',html);
    return panel.lastElementChild;
  }
  function setZone(node, shapes, label) {
    zones.set(node,{shapes,label});
    active.get(node)?.updateMap?.();
  }
  function rings(geometry) {
    if (geometry?.type === 'Polygon') return geometry.coordinates;
    if (geometry?.type === 'MultiPolygon') return geometry.coordinates.flat();
    return [];
  }
  const svgNS = 'http://www.w3.org/2000/svg';
  function outline(target, wmu, feature, zone) {
    const series = [{paths:rings(feature?.geometry), color:'#83b491'}, {paths:(zone?.shapes||[]).flatMap(rings), color:'#dfba68'}];
    let left=Infinity, bottom=Infinity, right=-Infinity, top=-Infinity;
    for (const item of series) for (const ring of item.paths) for (const [x,y] of ring) {
      left=Math.min(left,x);right=Math.max(right,x);bottom=Math.min(bottom,y);top=Math.max(top,y);
    }
    target.replaceChildren();
    if (!Number.isFinite(left)) {target.append(el('figcaption','No matching boundary geometry for WMU '+wmu+'.'));return}
    const svg=document.createElementNS(svgNS,'svg'),cos=Math.cos((top+bottom)*Math.PI/360);
    const scale=Math.min(338/Math.max(.00001,(right-left)*cos),148/Math.max(.00001,top-bottom));
    svg.setAttribute('viewBox','0 0 360 170');svg.setAttribute('class','hs-trophy-map');svg.setAttribute('role','img');
    const caption=[feature && 'Green · WMU '+wmu,series[1].paths.length && 'Gold · '+zone.label+' (current hunt boundary)'].filter(Boolean).join('   /   ');
    svg.setAttribute('aria-label',caption);
    for (const {paths,color} of series) {
      if (!paths.length) continue;
      const path=document.createElementNS(svgNS,'path');
      path.setAttribute('d',paths.map(r=>r.map(([x,y],i)=>(i?'L':'M')+(180+(x-(right+left)/2)*scale*cos).toFixed(1)+' '+(85-(y-(top+bottom)/2)*scale).toFixed(1)).join(' ')+'Z').join(' '));
      path.setAttribute('stroke',color);path.setAttribute('fill',color);path.setAttribute('fill-opacity','.16');path.setAttribute('fill-rule','evenodd');path.setAttribute('stroke-width','1.5');svg.append(path);
    }
    target.append(svg,el('figcaption',caption));
  }
  async function renderMap(node, target, state, wmu, selectedZone, species) {
    const bc=node.dataset.province==='BC';
    try {
      const runtime = window.__HS_MAP_PERFORMANCE__;
      if (bc) await runtime?.ensureBCGeometry(); else await runtime?.ensureABGeometry();
    } catch { /* The boundary message below covers unavailable geometry. */ }
    if (!target.isConnected || active.get(node)!==state) return;
    const feature=bc ? (typeof _lehFindWMUFeature==='function' && _lehFindWMUFeature(wmu)) :
      (typeof AB_WMU_GEOJSON!=='undefined' && AB_WMU_GEOJSON.features.find(f=>String(f.properties.WMUNIT_NUM)===wmu));
    if (bc) zones.delete(node);
    state.updateMap=()=>outline(target,wmu,feature,zones.get(node));
    state.updateMap();
    const letter=selectedZone?.slice(-1) || node.dataset.zone;
    if (!bc || !/^[A-Z]$/.test(letter) || typeof _lehGetZones!=='function') return;
    const prefix=_LEH_SPECIES_PREFIX[_lehZoneTypeForSpecies(species)];
    if (!prefix) return;
    _lehGetZones().then(data=>{
      if (active.get(node)!==state || !target.isConnected) return;
      const hit=_lehMUVariants(wmu).map(mu=>data.zones[prefix+'_'+mu+letter]).find(z=>z?.g);
      if (hit) setZone(node,[hit.g],hit.lb);
    }).catch(()=>{});
  }
  function selector(text, values, change) {
    const label=el('label',text), select=el('select');
    for (const [value,title] of values) {const opt=el('option',title);opt.value=value;select.append(opt)}
    select.addEventListener('change',()=>change(select.value));
    label.append(select);return label;
  }
  function history(target, rows, title, withN) {
    if (!rows?.length) return;
    target.append(el('h4',title));
    const graph=window.HSPublicHarvest?.chart(rows);
    if (graph) {graph.setAttribute('aria-label',title+'. Exact values follow.');target.append(graph)}
    const details=el('details'), table=el('table'), head=table.createTHead().insertRow(),body=table.createTBody();
    for (const label of ['Year',title,...(withN?['Sample size']:[])]) {const th=el('th',label);th.scope='col';head.append(th)}
    for (const [yr,value,n] of [...rows].reverse()) {
      const tr=body.insertRow();tr.insertCell().textContent=yr;tr.insertCell().textContent=number(value);
      if(withN)tr.insertCell().textContent=number(n);
    }
    details.append(el('summary','Annual values'),table);target.append(details);
  }
  function bars(target, title, rows, format) {
    if (!rows?.length) return;
    target.append(el('h4',title));const grid=el('div',null,'hs-trophy-bars'),max=Math.max(1,...rows.map(row=>row[1]));
    for(const [k,count] of rows) {
      const line=el('div'),track=el('div'),bar=el('i');bar.style.width=(100*count/max)+'%';track.append(bar);
      line.append(el('span',format(k)),track,el('span',number(count)));grid.append(line);
    }target.append(grid);
  }
  function measurement(target, metric) {
    const list=el('dl');
    const unit=metric.unit ? ' '+metric.unit : '';
    for(const [label,v] of [['Mean',metric.mean],['10th percentile',metric.p10],['Median',metric.p50],['90th percentile',metric.p90],['95th percentile',metric.p95]]) {
      if(!Number.isFinite(v))continue;
      const item=el('div'); item.append(el('dt',label),el('dd',number(v)+unit));list.append(item);
    }
    target.append(el('p',number(metric.n)+' measured observations'),list);
    if (metric.n < 50) target.append(el('p','Small sample. Tail percentiles appear from 50 observations.','trophy-caption'));
    history(target,metric.history,'Annual mean'+(metric.unit?' ('+metric.unit+')':''),true);
    bars(target,'Age distribution · registrations',metric.distribution,age=>age+' yr');
  }
  function render(node,target,state,data,wmu,zone) {
    target.replaceChildren();
    const place=wmu==='all' ? provinceLabel(node) : zone ? 'Hunt zone '+zone : 'WMU '+wmu;
    target.append(el('h4',data.species+' · '+place),el('p',number(data.registrations)+' registrations'),el('p',data.source.scope,'trophy-caption'));
    if(wmu!=='all'){const figure=el('figure');target.append(figure);renderMap(node,figure,state,wmu,zone,data.species)}
    const measurements=data.metrics||[];
    const views=[['counts','Registration history'],...measurements.map((m,i)=>['m'+i,m.label+(m.unit?' ('+m.unit+')':'')])];
    if(data.months?.length||data.dateRange) views.push(['dates','Harvest timing']);
    const view=el('section');
    function update(key) {
      view.replaceChildren();
      if(key==='counts')history(view,data.years,'Annual registrations',false);
      else if(key==='dates'){
        if(data.dateRange)view.append(el('p','Recorded harvest dates · '+data.dateRange.join(' to ')));
        const dated=(data.months||[]).reduce((total,row)=>total+row[1],0);
        bars(view,'Harvest month · '+number(dated)+' dated records',data.months,formatMonth);
      }else measurement(view,measurements[Number(key.slice(1))]);
    }
    target.append(selector('Statistic',views,update),view);update('counts');
    const source=el('a',data.source.title);
    if(/^https:\/\//.test(data.source.url)){source.href=data.source.url;source.target='_blank';source.rel='noopener noreferrer'}
    target.append(el('h4','Source'),source);
  }
  function action(label,callback) {const b=el('button',label);b.type='button';b.addEventListener('click',callback);return b}
  function reset(node) {
    active.get(node)?.controller.abort();active.delete(node);
    if(node.dataset.province==='BC')zones.delete(node);
    node.querySelector('.hs-trophy-body')?.replaceChildren();
  }
  function provinceLabel(node){return node.dataset.province==='BC'?'All BC':'All Alberta'}
  function normalizeUnit(id) {
    return String(id).toUpperCase().replace(/^([1-8])-0(\d)/,'$1-$2');
  }
  function status(response,target,retry) {
    const message=el('p');message.setAttribute('role','status');target.replaceChildren(message);
    if(response===401){
      message.textContent='Sign in to view Trophy Data with your premium membership.';
      target.append(action('Sign in',()=>window.openAuthModal?.()));
    }else if(response===403)message.textContent='Trophy Data requires an active premium membership.';
    else if(response===404)message.textContent='No verified registrations for the selected species and reporting area.';
    else{message.textContent='Trophy Data could not load.';target.append(action('Retry',retry))}
  }
  async function open(node) {
    reset(node);if(!node.open||document.hidden)return;
    const body=node.querySelector('.hs-trophy-body'), user=window._authUser;
    const controls=el('div'), target=el('div'), {province}=node.dataset;
    body.append(controls,target);
    if(!user){status(401,target);return}
    const state={controller:new AbortController(),sequence:0};active.set(node,state);
    const current=seq=>node.open&&node.isConnected&&active.get(node)===state&&window._authUser?.uid===user.uid&&state.sequence===seq;
    async function request(payload,show,retry) {
      const seq=++state.sequence;
      state.updateMap=null;
      const loading=el('p','Loading registration data…');loading.setAttribute('role','status');target.replaceChildren(loading);
      try {
        const token=await user.getIdToken();
        if(!current(seq))return;
        const response=await fetch('/.netlify/functions/trophy-data',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({province,...payload}),signal:state.controller.signal,cache:'no-store',redirect:'error'});
        if(!current(seq))return;
        if(!response.ok){status(response.status,target,retry);return}
        const data=await response.json();
        if(current(seq))show(data);
      }catch(error){if(current(seq))status(0,target,retry)}
    }
    const fetchValues=(species,wmu,zone)=>{
      const retry=()=>fetchValues(species,wmu,zone);
      return request({species,wmu,...(zone?{zone}:{})},data=>{
        if(normalizeUnit(data.wmu)!==normalizeUnit(wmu)||normalizeUnit(data.zone||'')!==normalizeUnit(zone||''))throw Error('Reporting area mismatch');
        render(node,target,state,data,wmu,zone);
      },retry);
    };
    if(node.hasAttribute('data-explorer')){
      const retry=()=>open(node);
      await request({catalog:true},catalog=>{
        const rows=catalog.species;
        if(!rows?.length){status(404,target);return}
        const unitBox=el('div');
        const chooseSpecies=name=>{
          const species=rows.find(s=>s.name===name);
          const choices=[['all',provinceLabel(node)],...species.wmus.map(w=>[String(w),'WMU '+w])];
          for (const [wmu,zone] of species.zones || []) choices.push([wmu+'|'+zone,'Hunt zone '+zone]);
          unitBox.replaceChildren(selector('Reporting area',choices,v=>{
            const [wmu,zone]=v.split('|');fetchValues(name,wmu,zone);
          }));
          fetchValues(name,'all');
        };
        controls.append(selector('Species',rows.map(s=>[s.name,s.name]),chooseSpecies),unitBox);
        chooseSpecies(rows[0].name);
      },retry);
      return;
    }
    const species=node.dataset.species, available=units(province,node.dataset.wmu);
    const areas=available.map(wmu=>({wmu,label:'WMU '+wmu}));
    // Footnoted/partial hunt descriptions do not establish an exact zone key.
    if(province==='BC'&&available.length===1&&/^[A-Z]$/.test(node.dataset.zone)){
      const wmu=available[0],zone=normalizeUnit(wmu)+node.dataset.zone;
      areas.push({wmu,zone,label:'Hunt zone '+zone});
    }
    areas.push({wmu:'all',label:provinceLabel(node)});
    function selectArea(i){const a=areas[i];fetchValues(species,a.wmu,a.zone)}
    controls.append(selector('Reporting area',areas.map((area,i)=>[String(i),area.label]),selectArea));
    selectArea(0);
  }
  function refresh(){document.querySelectorAll('details.hs-trophy[open]').forEach(node=>open(node))}
  document.addEventListener('toggle',e=>{if(e.target.matches?.('details.hs-trophy'))open(e.target)},true);
  document.addEventListener('visibilitychange',refresh);window.addEventListener('hs-account-changed',refresh);
  window.addEventListener('pagehide',()=>document.querySelectorAll('details.hs-trophy[open]').forEach(reset));
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
  window.HSTrophyData={markup,mountAB,setZone};
})();
