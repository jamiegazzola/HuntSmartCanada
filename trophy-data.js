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
    return '<details class="hs-trophy" data-province="'+esc(province)+'" data-species="'+esc(species)+'" data-wmu="'+esc(wmu)+'" data-zone="'+esc(zone)+'"><summary>Trophy Data</summary><div class="hs-trophy-body"></div></details>';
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
  function displayMetric(metric) {
    const factor = metric.unit === 'mm' ? 1/25.4 : metric.unit === 'cm' ? 1/2.54 : 1;
    const scale = v => Number.isFinite(v) ? v * factor : v;
    const result = {...metric, unit:factor === 1 ? metric.unit : 'in'};
    for (const key of ['mean','p10','p50','p75','p90','p95','p99','maximum','histogramStep']) result[key]=scale(metric[key]);
    result.history=(metric.history||[]).map(([y,v,n])=>[y,scale(v),n]);
    result.distribution=(metric.distribution||[]).map(([v,n])=>[scale(v),n]);
    return result;
  }
  function measurement(target, original) {
    const metric=displayMetric(original);
    const list=el('dl');
    const unit=metric.unit ? ' '+metric.unit : '';
    for(const [label,v] of [['Average',metric.mean],['Median',metric.p50],['Largest recorded',metric.maximum],['Measured animals',metric.n]]) {
      if(!Number.isFinite(v))continue;
      const item=el('div'); item.append(el('dt',label),el('dd',number(v)+(label==='Measured animals'?'':unit)));list.append(item);
    }
    target.append(el('p',number(metric.n)+' measured observations'),list);
    const choices=[['50',metric.p50],['25',metric.p75],['10',metric.p90],['5',metric.p95],['1',metric.p99]].filter(([,v])=>Number.isFinite(v));
    if(choices.length){
      const threshold=el('p',null,'hs-trophy-threshold');
      const update=v=>{const match=choices.find(([p])=>p===v);threshold.textContent='Top '+v+'% threshold: '+number(match[1])+unit};
      const control=selector('Top percentage of measured harvests',choices.map(([p])=>[p,'Top '+p+'%']),update);
      const initial=choices.some(([p])=>p==='10')?'10':choices[0][0];
      control.querySelector('select').value=initial;update(initial);target.append(control,threshold);
    }
    if (metric.n < 500) target.append(el('p','Extreme percentiles require larger samples. Top 25%: 20; top 10%: 50; top 5%: 100; top 1%: 500 measured animals.','trophy-caption'));
    if (metric.key==='tipSpreadMm') target.append(el('p','Source tip spread interpreted as millimetres (inferred, not documented); values outside 250–2,000 mm excluded. This is tip spread, not necessarily maximum outside spread.','trophy-caption'));
    if(metric.unit==='years' && Number.isFinite(metric.atLeast10)) target.append(el('p','Age 10+: '+number(100*metric.atLeast10/metric.n)+'% · Age 12+: '+number(100*metric.atLeast12/metric.n)+'% of measured animals'));
    history(target,metric.history,'Annual mean'+(metric.unit?' ('+metric.unit+')':''),true);
    bars(target,'Measurement distribution · registrations',metric.distribution,v=>number(v)+(metric.histogramStep?'–'+number(v+metric.histogramStep):'')+unit);
  }
  // Dryad Figure 4, Douhard et al. (2015), doi:10.5061/dryad.df81n.
  // Means in mm; regional references, never assigned to individual WMUs.
  const stoneReference={
    Skeena:[[4,673.5556,316.1111],[5,794.6491,332.3036],[6,841.4410,333.8333],[7,874.5112,341.4752],[8,889.6562,339.0320],[9,911.4057,338.7373],[10,924.4205,341.0105],[11,919.5108,337.1978],[12,933.8812,340.7959],[13,939.3125,334.9787]],
    Peace:[[4,739.8421,324.5263],[5,822.2414,341.0208],[6,860.4693,345.5886],[7,882.2427,345.2415],[8,897.5097,345.6836],[9,909.0520,346.1431],[10,912.2259,345.3193],[11,911.1149,347.4415],[12,919.1169,343.0197],[13,903.6349,343.4576]]
  };
  function stoneHornReference(target) {
    const section=el('section',null,'hs-trophy-regional');
    section.append(el('h4','Stone sheep · historical regional horn reference'),el('p','1975–2012 study harvests. Regional mean measurements by age; not local WMU statistics or individual trophy percentiles.','trophy-caption'));
    const view=el('div');
    const update=region=>{
      view.replaceChildren();
      const table=el('table'),head=table.createTHead().insertRow(),body=table.createTBody();
      for(const label of ['Age (yr)','Mean horn length (in)','Mean circumference (in)']){const th=el('th',label);th.scope='col';head.append(th)}
      for(const [age,length,circ] of stoneReference[region]){const tr=body.insertRow();for(const v of [age,length/25.4,circ/25.4])tr.insertCell().textContent=number(v)}
      view.append(table);
    };
    section.append(selector('Study region',[['Skeena','Skeena'],['Peace','Peace']],update),view);update('Skeena');
    const source=el('a','Douhard et al. · Dryad dataset (Figure 4)');source.href='https://doi.org/10.5061/dryad.df81n';source.target='_blank';source.rel='noopener noreferrer';section.append(source);target.append(section);
  }
  function render(node,target,state,data,wmu,zone) {
    target.replaceChildren();
    const place=wmu==='all' ? provinceLabel(node) : zone ? 'Hunt zone '+zone : 'WMU '+wmu;
    target.append(el('h4',data.species+' · '+place),el('p',number(data.registrations)+' registrations'),el('p',data.source.scope,'trophy-caption'));
    const measurements=data.metrics||[];
    const views=[...measurements.map((m,i)=>['m'+i,m.label+(m.unit?' ('+displayMetric(m).unit+')':'')]),['counts','Registration history']];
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
    const preferred=['tipSpreadMm','hornLongest','ageYears','age'];
    const first=preferred.map(k=>measurements.findIndex(m=>m.key===k)).find(i=>i>=0);
    const initial=first===undefined?views[0][0]:'m'+first;
    const statistic=selector('Statistic',views,update);statistic.querySelector('select').value=initial;
    target.append(statistic,view);update(initial);
    const source=el('a',data.source.title);
    if(/^https:\/\//.test(data.source.url)){source.href=data.source.url;source.target='_blank';source.rel='noopener noreferrer'}
    if(node.dataset.province==='BC' && data.species==='Stone Sheep') stoneHornReference(target);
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
      message.textContent='Sign in to view free Trophy Data.';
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
