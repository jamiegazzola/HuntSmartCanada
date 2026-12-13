(() => {
  'use strict';
  const colors=['#468f58','#a3b950','#dfcb58','#e28d42','#c45145'];
  // Hue encodes the measured average. Opacity indicates sample size, not
  // statistical confidence or probability of harvesting a trophy.
  const sampleOpacity=n=>n>=20?.76:n>=5?.50:n>0?.30:.045;
  const availableKeys=new Set(['bc-moose','bc-stone_sheep','bc-bighorn_sheep','bc-thinhorn_sheep','bc-wild_sheep','bc-california_bighorn_boundary','bc-rocky_bighorn_kootenay','bc-mountain_goat','bc-caribou','bc-elk','bc-roosevelt_elk','ab-bighorn_sheep']);
  const $=id=>document.getElementById(id);
  const root=$('hs-trophy-tools'),btn=$('hs-trophy-toggle'),metric=$('hs-trophy-metric'),periods=$('hs-trophy-periods'),yearSelect=$('hs-trophy-year-select'),legend=$('hs-trophy-legend'),card=$('hs-trophy-map-card');
  const status=$('hs-trophy-status');
  const cache=new Map(),boundCache=new Map(),choices=new Map(),ranges=new Map();
  let context,enabled=false,layer=null,data=null,loadedKey=null,serial=0,selected=null,range='all';
  const key=()=>context.getProvince()+'-'+(context.getProvince()==='bc'&&context.getSpecies()==='wild_sheep'?$('hs-trophy-sheep').value:context.getSpecies());
  const supported=()=>availableKeys.has(key());
  const m=()=>data?.metrics?.[metric.value];
  const preferredMetrics=Object.freeze({
    'bc-moose':'tipSpreadIn',
    'bc-elk':'combinedAntlerPoints',
    'bc-roosevelt_elk':'combinedAntlerPoints'
  });
  const preferredMetric=(k,d)=>d.metrics[preferredMetrics[k]]?preferredMetrics[k]:Object.keys(d.metrics)[0];

  const format=(v,unit)=>Number.isFinite(v)?v.toFixed(1)+(unit==='in'?'″':''):'—';
  const set=(id,v)=>{$(id).textContent=v;};
  function years(){
    const ys=m()?.years||[],last=ys.at(-1);
    if(range==='all')return ys;
    if(range==='5'||range==='10')return ys.filter(y=>y>=last-Number(range)+1);
    return ys.filter(y=>String(y)===range);
  }
  function summarize(id){
    const byYear=m()?.units[id]||{},selectedYears=years(),rows=selectedYears.map(y=>[y,byYear[y]]).filter(r=>r[1]);
    const n=rows.reduce((s,r)=>s+r[1][0],0),sum=rows.reduce((s,r)=>s+r[1][1],0);
    return {n,mean:n?sum/n:null,rows};
  }
  function style(){
    if(!layer||!m())return;
    const opacity=Math.max(0,Math.min(1,context.getOpacity()));
    layer.setStyle(feature=>{
      const id=String(feature.getProperty('wmu_id')||feature.getProperty('WMUNIT_NUM')||'');
      if(window.HUNTSMART_WMU_INSPECTOR?.zoneFocusActive())return {fillColor:'#26342b',fillOpacity:.08*opacity,strokeColor:id===selected?'#e5e7da':'#a9aeae',strokeOpacity:(id===selected?.65:.20)*opacity,strokeWeight:id===selected?1.5:.65,zIndex:25,clickable:true};

      const v=summarize(id),measured=v.n>0&&Number.isFinite(v.mean),active=id===selected;
      const i=measured?m().bounds.filter(b=>v.mean>=b).length:0;
      return {fillColor:measured?colors[i]:'#88928c',fillOpacity:sampleOpacity(measured?v.n:0)*opacity,strokeColor:active?'#fff':measured?'#e5e7da':'#a9aeae',strokeOpacity:(active?1:v.n>=20?.85:v.n>=5?.65:v.n>0?.45:.22)*opacity,strokeWeight:active?2.5:v.n>=20?1.05:.65,zIndex:active?27:25,clickable:true};
    });
  }
  function legendItem(text,color){
    const el=document.createElement('span'),sw=document.createElement('i');sw.style.backgroundColor=color;el.append(sw,document.createTextNode(text));legend.append(el);
  }
  function coverage(){
    const counts={measured:0,qualified:0,moderate:0,small:0};
    for(const id of Object.keys(m()?.units||{})){
      const n=summarize(id).n;if(!n)continue;
      counts.measured++;
      if(n>=20)counts.qualified++;else if(n>=5)counts.moderate++;else counts.small++;
    }
    return counts;
  }
  function refresh(){
    if(!m())return;
    const ys=years(),unit=m().unit, suffix=unit==='in'?'″':unit==='years'?' yr':'';
    const b=m().bounds;
    legend.replaceChildren();
    const head=document.createElement('strong');head.textContent=m().label+' · '+(ys.length?(ys[0]===ys.at(-1)?ys[0]:ys[0]+'–'+ys.at(-1)):'No measurements');legend.append(head);
    if((data.species==='Roosevelt Elk'||(data.province==='BC'&&/sheep/i.test(data.species)))&&metric.value==='ageYears'){const note=document.createElement('small');note.textContent='Some records may be classified by geography; see methodology.';legend.append(note);}
    for(let i=0;i<=b.length;i++)legendItem(i===0?'<'+b[0]+suffix:i===b.length?b.at(-1)+suffix+'+':b[i-1]+'–<'+b[i]+suffix,colors[i]);
    const samples=document.createElement('div');samples.className='hs-trophy-sample-key';
    for(const [label,n] of [['20+',20],['5–19',5],['1–4',1]]){
      const el=document.createElement('span'),sw=document.createElement('i');
      sw.style.backgroundColor='#e5e7da';sw.style.opacity=String(sampleOpacity(n));
      el.append(sw,document.createTextNode(label));samples.append(el);
    }
    const title=document.createElement('span');title.textContent='Sample size:';samples.prepend(title);legend.append(samples);
    legendItem('Grey · no measurements','#88928c');
    const counts=coverage();
    if(counts.qualified<3){const note=document.createElement('small');note.textContent='Limited coverage: fewer than 3 WMUs have 20 measurements. Not a reliable province-wide ranking.';legend.append(note);}
    status.textContent=counts.measured+' measured WMUs · '+counts.qualified+' with 20+ · '+(ys.length?(ys[0]===ys.at(-1)?String(ys[0]):ys[0]+'–'+ys.at(-1)):'No data');
    yearSelect.value=/^\d{4}$/.test(range)&&range!==String(m().years.at(-1))?range:'';
    yearSelect.classList.toggle('is-selected',Boolean(yearSelect.value)&&range!==String(m().years.at(-1)));
    periods.querySelectorAll('button').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.range===range||(b.dataset.range==='latest'&&range===String(m().years.at(-1))))));
    style();if(selected)renderCard();
  }
  function renderCard(){
    if(!selected||!m())return;
    const v=summarize(selected),ys=years();
    set('hs-trophy-title','WMU '+selected);
    set('hs-trophy-meta',data.species+' · Measured males');
    $('hs-trophy-source').href=data.province==='AB'?'https://www.alberta.ca/bighorn-sheep-management':'https://catalogue.data.gov.bc.ca/dataset/compulsory-inspection-data-1900-to-2023-24';
    set('hs-trophy-value',format(v.mean,m().unit)+(v.n&&m().unit==='years'?' yrs':''));
    set('hs-trophy-label',m().label);
    set('hs-trophy-n',String(v.n));
    set('hs-trophy-coverage',v.rows.length?(v.rows[0][0]===v.rows.at(-1)[0]?String(v.rows[0][0]):v.rows[0][0]+'–'+v.rows.at(-1)[0])+' · '+v.rows.length+' measured year'+(v.rows.length===1?'':'s'):'No measurements in selected period');
    set('hs-trophy-note',v.n===0?'No recorded measurements for this metric and period.':v.n<5?'Very small sample — muted colour; not representative of the population.':v.n<20?'Small sample — lighter colour; interpret with caution.':'Inspected harvest sample, not the living population or trophy odds.');
    const graph=$('hs-trophy-chart');graph.replaceChildren();
    if(v.rows.length){
      const ns='http://www.w3.org/2000/svg',node=(tag,attrs,txt)=>{const e=document.createElementNS(ns,tag);for(const [k,z] of Object.entries(attrs))e.setAttribute(k,z);if(txt!==undefined)e.textContent=txt;return e;};
      const vals=v.rows.map(([y,[n,s]])=>[y,s/n,n]),max=Math.max(...vals.map(r=>r[1]),1)*1.12;
      const svg=node('svg',{viewBox:'0 0 290 100',role:'img','aria-label':'Annual measured means'});
      const x=y=>32+(ys[0]===ys.at(-1)?.5:(y-ys[0])/(ys.at(-1)-ys[0]))*246;
      const yy=v=>78-65*v/max;
      for(let i=0;i<=2;i++){const z=i*max/2;svg.append(node('line',{x1:32,x2:278,y1:yy(z),y2:yy(z),class:'hs-trend-grid'}),node('text',{x:27,y:yy(z)+3,'text-anchor':'end',class:'hs-trend-axis'},z.toFixed(1)));}
      for(let i=0;i<vals.length;i++){const [y,a,n]=vals[i];if(i&&vals[i-1][0]===y-1)svg.append(node('line',{x1:x(y-1),y1:yy(vals[i-1][1]),x2:x(y),y2:yy(a),class:'hs-trend-success-line'}));const dot=node('circle',{cx:x(y),cy:yy(a),r:3,fill:'#8dc59e'});dot.append(node('title',{},y+': '+a.toFixed(1)+' (n='+n+')'));svg.append(dot);}
      for(const y of [...new Set([ys[0],ys.at(-1)])])svg.append(node('text',{x:x(y),y:94,'text-anchor':'middle',class:'hs-trend-axis'},y));
      graph.append(svg);
    }
    card.hidden=false;
    window.HUNTSMART_WMU_INSPECTOR?.open('trophy',selected,context.getSpecies(),context.getProvince());
  }
  function selectMetric(){
    choices.set(key(),metric.value);
    const ys=m()?.years||[];
    range=ranges.get(key())||'all';
    if(!['all','5','10'].includes(range)&&!ys.includes(Number(range)))range='all';
    yearSelect.replaceChildren(new Option('Years',''),...[...ys].reverse().map(y=>new Option(String(y),String(y))));
    yearSelect.options[0].disabled=true;
    periods.querySelector('[data-range="latest"]').textContent=ys.at(-1)||'Latest';
    refresh();
  }
  function setRange(v){range=v==='latest'?String(m().years.at(-1)):v;ranges.set(key(),range);refresh();}
  async function load(k){
    const response=await fetch('/species-map/data/trophy-map/'+k+'.json?v=20261206-ungulate-history');if(!response.ok)throw Error('Trophy data unavailable');
    const d=await response.json();if(d.version!==1||!d.metrics||!Object.keys(d.metrics).length)throw Error('Trophy dataset is incomplete');
    if(/elk/i.test(d.species)&&d.metrics.combinedAntlerPoints){
      const m=d.metrics.combinedAntlerPoints;
      m.label='Average antler points per side';m.bounds=m.bounds.map(v=>v/2);
      for(const rows of Object.values(m.units))for(const row of Object.values(rows))row[1]/=2;
    }
    cache.set(k,d);return d;
  }
  async function bounds(p){
    if(boundCache.has(p))return boundCache.get(p);
    const r=await fetch('/map-tiles/'+(p==='bc'?'bc-success-boundaries.json':'ab-trophy-boundaries.json'));if(!r.ok)throw Error('WMU boundaries unavailable');
    const d=await r.json(),fc=p==='bc'?d.bc?.index:d;
    if(fc?.type!=='FeatureCollection'||!fc.features?.length)throw Error('WMU boundaries incomplete');
    boundCache.set(p,fc);return fc;
  }
  function clear(){serial++;if(layer){layer.setMap(null);layer=null;}data=null;loadedKey=null;selected=null;window.HUNTSMART_WMU_INSPECTOR?.clear('trophy');card.hidden=true;legend.hidden=true;}
  function exit(silent=false){if(!enabled)return;enabled=false;clear();root.hidden=true;btn.setAttribute('aria-pressed','false');document.body.classList.remove('hs-trophy-mode');if(!silent)context.onModeChange();}
  async function draw(){
    const k=key(),p=context.getProvince(),g=++serial;
    status.textContent='Loading trophy measurements…';
    try{
      const [d,fc]=await Promise.all([cache.get(k)||load(k),bounds(p)]);
      if(!enabled||key()!==k||g!==serial)return;
      data=d;loadedKey=k;metric.replaceChildren(...Object.entries(d.metrics).map(([id,def])=>new Option(def.label,id)));
      const defaultMetric=preferredMetric(k,d);
      metric.value=choices.get(k)||defaultMetric;if(!metric.value)metric.value=defaultMetric;
      layer=new google.maps.Data({map:context.getMap()});layer.addGeoJson(fc);
      layer.addListener('click',e=>{selected=String(e.feature.getProperty('wmu_id')||e.feature.getProperty('WMUNIT_NUM')||'');renderCard();style();});
      selectMetric();legend.hidden=false;
    }catch(e){if(g===serial){status.textContent=e.message;legend.hidden=true;}}
  }
  function sync(){
    const eligible=supported(),ab=context.getProvince()==='ab';
    btn.hidden=!eligible;
    $('hs-trophy-sheep').hidden=!(context.getProvince()==='bc'&&context.getSpecies()==='wild_sheep');
    if(!eligible){exit(true);return false;}
    if(ab){enabled=true;const era=$('era-control');era.hidden=false;era.style.display='';for(const id of ['era-modern','era-historical','hs-harvest-toggle'])$(id).hidden=true;}
    if(!enabled)return false;
    root.hidden=false;btn.setAttribute('aria-pressed','true');document.body.classList.add('hs-trophy-mode');
    if(loadedKey!==key()||!layer){clear();void draw();}
    return true;
  }
  metric.addEventListener('change',selectMetric);
  $('hs-trophy-sheep').addEventListener('change',()=>{if(enabled){clear();void draw();}});
  periods.addEventListener('click',e=>{const b=e.target.closest('button[data-range]');if(!b||!m())return;setRange(b.dataset.range);});
  yearSelect.addEventListener('change',()=>{if(m()?.years.includes(Number(yearSelect.value)))setRange(yearSelect.value);});
  $('hs-trophy-close').addEventListener('click',()=>{card.hidden=true;selected=null;window.HUNTSMART_WMU_INSPECTOR?.clear('trophy');style();});
  $('layer-opacity').addEventListener('input',style);
  btn.addEventListener('click',()=>{if(!supported()||enabled)return;context.exitHarvest();enabled=true;context.onModeChange();});
  $('hs-harvest-toggle').addEventListener('click',()=>exit(true),true);
  window.HUNTSMART_TROPHY_RESEARCH={
    getMap:()=>context?.getMap(),
    refreshMapStyle:style,
    async get(expectedKey,province){
      if(context.getSpecies()!==expectedKey||context.getProvince()!==province||!supported())return null;
      const k=key(),d=cache.get(k)||await load(k);
      if(key()!==k)return null;
      const preferred=preferredMetric(k,d);
      const field=choices.get(k)||preferred;
      const actualField=d.metrics[field]?field:preferred;
      const requestedRange=ranges.get(k)||'all';
      const actualRange=['all','5','10'].includes(requestedRange)||d.metrics[actualField].years.includes(Number(requestedRange))?requestedRange:'all';
      return {key:k,species:d.species,province:d.province,metrics:d.metrics,field:actualField,range:actualRange};
    },
    setMetric(field){
      const k=key();choices.set(k,field);
      if(enabled&&data?.metrics?.[field]){metric.value=field;selectMetric();}
    }
  };
  window.HUNTSMART_TROPHY_MAP={attach(args){context=args;return {sync,exit,isEnabled:()=>enabled&&supported()};},state:()=>({enabled,loadedKey,metric:metric.value,range,selected,ready:!!layer,...coverage()})};
})();
