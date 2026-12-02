/* Public hunt-level registration summaries; fetch only when expanded. */
(() => {
  'use strict';
  const active = new WeakMap();
  const number = value => Number.isFinite(value) ? value.toLocaleString('en-CA', { maximumFractionDigits: 2 }) : '—';
  const formatMonth = month => new Intl.DateTimeFormat('en-CA', {month:'short', timeZone:'UTC'}).format(Date.UTC(2000,month-1,1));
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  function units(province, value) {
    const pattern = province === 'BC' ? /^[1-8]-\d{1,2}$/ : /^\d{3}[A-Z]?$/;
    const parts = String(value ?? '').toUpperCase().split(/\s*(?:,|\/|&|\band\b)\s*/i).map(s => s.trim().replace(/[*+]+$/,''));
    return parts.every(s => pattern.test(s)) ? [...new Set(parts)] : [];
  }
  function markup(province, species, wmu, zone = '') {
    if (!species) return '';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const attrs=' data-province="'+esc(province)+'" data-species="'+esc(species)+'" data-wmu="'+esc(wmu)+'" data-zone="'+esc(zone)+'"';
    return ['Trophy Data','Harvest Timing'].map((title,i)=>'<details class="hs-trophy" data-view="'+(i?'timing':'trophy')+'"'+attrs+'><summary>'+title+'</summary><div class="hs-trophy-body"></div></details>').join('');
  }
  function bcMarkup(card) {
    const html=(window.HSPublicHarvest?.bcMarkup(card)||'')+markup('BC',card.Species,card.MU,card.Zone);
    return html?'<div class="hs-research-accordions">'+html+'</div>':'';
  }
  function mountAB(panel, card) {
    const html = markup('AB', card.species, card.wmu);
    const resident = panel.querySelector('.hs-resident-history');
    if (!html && !resident) return null;
    const stack=el('div',null,'hs-research-accordions');
    if(resident)stack.append(resident);
    if(html)stack.insertAdjacentHTML('beforeend',html);
    panel.append(stack);
    return stack.querySelector('details.hs-trophy[data-view="trophy"]');
  }
  // Legacy map callback remains compatible; the existing hunt map is authoritative.
  function setZone() {}
  const summaries=new Map(), ttl=5*60*1000;
  function getSummary(payload){
    const key=JSON.stringify(Object.keys(payload).sort().map(k=>[k,payload[k]]));
    const hit=summaries.get(key);
    if(hit&&hit.expires>Date.now())return hit.promise;
    const entry={expires:Date.now()+ttl};
    entry.promise=fetch('/.netlify/functions/trophy-data',{method:'POST',headers:{'Content-Type':'application/json'},credentials:'omit',body:JSON.stringify(payload),cache:'no-store',redirect:'error'}).then(async r=>{
      if(!r.ok){const error=new Error('Research request failed');error.status=r.status;throw error}
      return r.json()
    }).catch(error=>{if(summaries.get(key)===entry)summaries.delete(key);throw error});
    summaries.set(key,entry);
    while(summaries.size>80)summaries.delete(summaries.keys().next().value);
    return entry.promise;
  }
  function preferredMetric(species,province,metrics){
    const s=String(species).toLowerCase();
    let keys;
    if(s==='moose')keys=['tipSpreadIn','combinedAntlerPoints','ageYears','age'];
    else if(/elk|caribou/.test(s))keys=['combinedAntlerPoints','ageYears','age','tipSpreadIn'];
    else if(province==='AB'&&/sheep/.test(s))keys=['hornLongest','age','hornBaseAverage'];
    else if(/bear|cougar|wolf|bobcat|lynx|wolverine/.test(s))keys=['combinedSkullMm','ageYears','age','skullLengthMm','skullWidthMm'];
    else keys=['ageYears','age'];
    const valid=metrics.filter(m=>m.n>0&&Number.isFinite(m.mean));
    return keys.map(k=>valid.find(m=>m.key===k&&m.n>=20)).find(Boolean)
      ||keys.map(k=>valid.find(m=>m.key===k)).find(Boolean)
      ||valid.sort((a,b)=>b.n-a.n)[0]||null;
  }
  function unitValue(v,unit){
    if(!Number.isFinite(v))return null;
    return unit==='mm'?v/25.4:unit==='cm'?v/2.54:v;
  }
  const unitLabel=unit=>['mm','cm','in'].includes(unit)?'in':unit;
  function metricValue(v,unit){
    const x=unitValue(v,unit);
    if(x===null)return '—';
    const u=unitLabel(unit);
    return number(x)+(u==='in'?'″':u==='years'?' yr'+(x===1?'':'s'):u==='points'?' pts':u==='tines'?' tines':u?' '+u:'');
  }
  function metricName(m){return ({tipSpreadIn:'Antler spread',combinedAntlerPoints:'Total antler points',combinedBrowTines:'Brow tines',combinedSkullMm:'Combined skull size',hornLongest:'Longest horn',ageYears:'Age',age:'Age'})[m.key]||m.label}
  function meta(target,label,value,detail){
    const item=el('div',null,'hs-research-tile');item.append(el('span',label),el('strong',value));
    if(detail)item.append(el('small',detail));target.append(item);return item;
  }
  function group(className){return el('div',null,className)}
  function disclosure(label){const d=el('details',null,'hs-research-more');d.append(el('summary',label));return d}
  function lazyDisclosure(label,build){const d=disclosure(label);d.addEventListener('toggle',()=>{if(d.open&&!d.dataset.built){build(d);d.dataset.built='1'}});return d}
  function segmented(label,options,initial,onChange){
    const root=group('hs-research-segments');root.setAttribute('role','group');root.setAttribute('aria-label',label);
    for(const [value,title] of options){
      const b=el('button',title);b.type='button';b.setAttribute('aria-pressed',String(value===initial));
      b.addEventListener('click',()=>{for(const other of root.children)other.setAttribute('aria-pressed',String(other===b));onChange(value)});
      root.append(b);
    }return root;
  }
  function info(target,data){
    const d=disclosure('Data & methodology');
    d.append(el('p',data.source.scope,'trophy-caption'));
    const link=el('a',data.source.title);
    if(/^https:\/\//.test(data.source.url)){link.href=data.source.url;link.target='_blank';link.rel='noopener noreferrer'}
    d.append(link);target.append(d);
  }
  function selector(text, values, change) {
    const label=el('label',text), select=el('select');
    if(text==='Measurement')label.className='hs-research-measure-select';
    for (const [value,title] of values) {const opt=el('option',title);opt.value=value;select.append(opt)}
    select.addEventListener('change',()=>change(select.value));
    label.append(select);return label;
  }
  function history(target, rows, title, withN,unit='',firstLabel='Year') {
    if (!rows?.length) return;
    target.append(el('h4',title));
    const series=rows.map(([k,v])=>[k,unitValue(v,unit)]);
    const graph=window.HSPublicHarvest?.chart(series);
    if (graph) {graph.setAttribute('aria-label',title+'. Exact values follow.');target.append(graph)}
    const details=lazyDisclosure('Exact values',d=>{const table=el('table'), head=table.createTHead().insertRow(),body=table.createTBody();
    for (const label of [firstLabel,title,...(withN?['Sample size']:[])]) {const th=el('th',label);th.scope='col';head.append(th)}
    for (const [yr,value,n] of [...rows].reverse()) {
      const tr=body.insertRow();tr.insertCell().textContent=yr;tr.insertCell().textContent=metricValue(value,unit);
      if(withN)tr.insertCell().textContent=number(n);
    }
    d.append(table)});target.append(details);
  }
  function bars(target, title, rows, format, valueFormat=number, highlight=null) {
    if (!rows?.length) return;
    if(title)target.append(el('h4',title));const grid=el('div',null,'hs-trophy-bars'),max=Math.max(1,...rows.map(row=>row[1]));
    for(const [k,count] of rows) {
      const line=el('div'),track=el('div'),bar=el('i');bar.style.width=(100*count/max)+'%';
      if(highlight===k)line.classList.add('hs-research-highlight');
      track.append(bar);line.append(el('span',format(k)),track,el('strong',valueFormat(count)));grid.append(line);
    }target.append(grid);
  }
  function ageDistribution(target,rows,threshold){
    if(!rows?.length)return;
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');
    const last=Math.max(...rows.map(r=>r[0])),first=Math.min(...rows.map(r=>r[0])), count=last-first+1;
    if(!Number.isInteger(count)||count>80){bars(target,'Age distribution',rows,v=>number(v)+' yr');return}
    target.append(el('h4','Age distribution'));
    svg.setAttribute('viewBox','0 0 360 125');svg.setAttribute('class','hs-research-age-chart');svg.setAttribute('role','img');svg.setAttribute('aria-label','Age distribution in years');
    const max=Math.max(...rows.map(r=>r[1])),w=334/count;
    const counts=new Map(rows);
    for(let age=first;age<=last;age++){
      const n=counts.get(age)||0,rect=document.createElementNS(ns,'rect'),x=13+(age-first)*w;
      for(const [k,v] of Object.entries({x,y:96-82*n/max,width:Math.max(1,w-3),height:82*n/max,rx:2,fill:threshold!==null&&age>=threshold?'#a4d4b4':'#638a71'}))rect.setAttribute(k,v);
      const title=document.createElementNS(ns,'title');title.textContent=age+' years: '+n;rect.append(title);svg.append(rect);
      if(count<=18||age===first||age===last||age%5===0){const label=document.createElementNS(ns,'text');label.setAttribute('x',x+(w-3)/2);label.setAttribute('y','110');label.setAttribute('text-anchor','middle');label.setAttribute('fill','currentColor');label.setAttribute('font-size','9');label.textContent=age;svg.append(label)}
    }
    target.append(svg);
    target.append(lazyDisclosure('Age counts',d=>bars(d,'',rows,v=>number(v)+' yr')));
  }
  function measurement(target, metric, comparisons=[],place='Selected area') {
    const unit=metric.unit, name=metricName(metric), fmt=v=>metricValue(v,unit);
    const comparable=comparisons.map(c=>[c.label,c.metrics[metric.key]]).filter(([,v])=>v&&Number.isFinite(v.mean));
    const regional=comparable.find(([label])=>label.startsWith('Region'))||comparable[0];
    const hero=group('hs-research-hero'),lead=group('hs-research-hero-main');
    lead.append(el('span','Average '+name.toLowerCase()),el('strong',fmt(metric.mean),'hs-research-big'));
    const years=metric.history||[], span=years.length?(years[0][0]===years.at(-1)[0]?String(years[0][0]):years[0][0]+'–'+years.at(-1)[0]):'';
    lead.append(el('small',number(metric.n)+' measured animals'+(span?' · '+span:'')));
    hero.append(lead);
    if(regional&&regional[1].mean>0){
      const change=100*(metric.mean/regional[1].mean-1),delta=group('hs-research-delta');
      delta.append(el('strong',(change>=0?'+':'')+number(change)+'%'),el('small',(change>=0?'Above ':'Below ')+regional[0]+' average'));
      hero.append(delta)
    }
    target.append(hero);
    const tiles=group('hs-research-stats');
    meta(tiles,'Median',fmt(metric.p50));
    if(metric.maximum)meta(tiles,'Largest',fmt(metric.maximum.value));
    if(regional)meta(tiles,regional[0]+' average',fmt(regional[1].mean));
    target.append(tiles);
    const thresholdView=group('hs-research-threshold-view'),ageView=group('hs-research-distribution');
    const thresholds=metric.thresholds||[];
    function showTail(top){
      const v=thresholds.find(t=>t[0]===top)?.[1]??null;
      thresholdView.replaceChildren();
      if(v!==null){const tile=group('hs-research-threshold');tile.append(el('span','Top '+top+'% threshold'),el('strong',fmt(v)));thresholdView.append(tile)}
      ageView.replaceChildren();ageDistribution(ageView,metric.distribution,v);
    }
    if(thresholds.length){
      target.append(el('h4','Trophy potential'));
      const initial=thresholds.some(t=>t[0]===10)?10:thresholds[0][0];
      if(thresholds.length>1)target.append(segmented('Trophy percentile',thresholds.map(([t])=>[t,'Top '+t+'%']),initial,showTail));
      target.append(thresholdView);
      const unavailable=[10,5].filter(t=>!thresholds.some(r=>r[0]===t));
      if(unavailable.length)target.append(el('p','Top '+unavailable.map(t=>t+'%').join(' and ')+' require more observations.','trophy-caption'));
      showTail(initial);
    }else{
      target.append(el('p','Small sample · trophy percentiles require more measurements.','trophy-caption'));showTail(null);
    }
    if(comparable.length){
      const items=[[place,metric],...comparable];
      bars(target,'Regional comparison',items.map(([label,m])=>[label,m.mean]),v=>v,fmt,place);
      const n=disclosure('Comparison sample sizes');for(const [label,m] of items)n.append(el('p',label+' · n = '+number(m.n)));target.append(n)
    }
    if(metric.distribution?.length)target.append(ageView);
    if(metric.maximum){
      const m=metric.maximum,record=group('hs-research-record');
      record.append(el('span','Historical standout'),el('strong',fmt(m.value)),el('small',[m.date||m.year,m.wmu?'WMU '+m.wmu:'',m.ties>1?number(m.ties)+' tied records':''].filter(Boolean).join(' · ')),
        el('small','Recorded maximum · not independently certified'));
      target.append(record);
    }
    if(metric.history?.length||metric.byAge?.length){
      target.append(lazyDisclosure('Historical trends',d=>{
        history(d,metric.history,'Annual mean ('+unitLabel(unit)+')',true,unit);
        history(d,metric.byAge,'Mean by measured age ('+unitLabel(unit)+')',true,unit,'Age');
      }));
    }
  }
  function weekLabel(k){
    const fmt=new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',timeZone:'UTC'});
    const start=Date.UTC(2000,0,1+(k-1)*7),end=Math.min(Date.UTC(2000,11,31),start+6*86400000);
    return fmt.format(start)+'–'+fmt.format(end);
  }
  function renderTiming(target,data){
    if(!data.dated){target.append(el('p','No valid recorded harvest dates for these filters.'));return}
    let resolution='weekly', mode='percent', metric='count';
    const output=el('div'),controls=group('hs-research-timing-controls');
    const labels=new Map(data.metrics.map(m=>[m.key,m]));
    function draw(){
      output.replaceChildren();
      const records=data.timing[resolution]||[];
      const format=resolution==='weekly'?weekLabel:formatMonth;
      if(!records.length)return;
      if(metric==='count'){
        const peak=records.reduce((a,b)=>a.n>=b.n?a:b),share=n=>100*n/data.dated;
        const hero=group('hs-research-hero'),main=group('hs-research-hero-main');
        main.append(el('span','Peak historical harvest '+(resolution==='weekly'?'week':'month')),el('strong',format(peak.period),'hs-research-big hs-research-date'),el('small',number(share(peak.n))+'% of dated harvests'));
        hero.append(main);output.append(hero);
        const stats=group('hs-research-stats');
        if(resolution==='weekly'){
          const bins=new Map(records.map(r=>[r.period,r.n]));
          const periodCount=53;let best={n:-1,start:1};
          for(let k=1;k<=periodCount-2;k++){
            const n=(bins.get(k)||0)+(bins.get(k+1)||0)+(bins.get(k+2)||0);
            if(n>best.n)best={n,start:k};
          }
          meta(stats,'Peak 3-week period',number(share(best.n))+'%',weekLabel(best.start).split('–')[0]+'–'+weekLabel(best.start+2).split('–').at(-1))
        }
        meta(stats,'Dated records',number(data.dated),number(data.registrations)+' total registrations');output.append(stats);
        const choices=group('hs-research-inline-controls');
        choices.append(segmented('Period',[['weekly','Weekly'],['monthly','Monthly']],resolution,v=>{resolution=v;draw()}),
          segmented('Display',[['percent','Percentage'],['count','Count']],mode,v=>{mode=v;draw()}));output.append(choices);
        bars(output,'Harvest distribution',records.map(r=>[r.period,mode==='percent'?share(r.n):r.n]),format,v=>number(v)+(mode==='percent'?'%':''),peak.period);
      }else{
        const m=labels.get(metric);
        const choices=group('hs-research-inline-controls');choices.append(segmented('Period',[['weekly','Weekly'],['monthly','Monthly']],resolution,v=>{resolution=v;draw()}));output.append(choices);
        const table=el('table'),head=table.createTHead().insertRow(),body=table.createTBody();
        for(const label of ['Period','Mean '+metricName(m),'Sample size']){const th=el('th',label);th.scope='col';head.append(th)}
        for(const r of records){const stat=r.metrics[metric];if(!stat)continue;const row=body.insertRow();row.insertCell().textContent=format(r.period);row.insertCell().textContent=metricValue(stat.mean,m.unit);row.insertCell().textContent=number(stat.n)}
        output.append(table);
      }
    }
    if(data.metrics.length){
      const advanced=disclosure('Timing statistic');
      advanced.append(selector('Statistic',[['count','Harvest distribution'],...data.metrics.map(m=>[m.key,metricName(m)])],v=>{metric=v;draw()}));
      controls.append(advanced);
    }
    target.append(output,controls);draw();
    target.append(el('p','Recorded harvest distribution, not effort-adjusted success.','trophy-caption'));
  }
  function render(node,target,state,data,wmu,zone) {
    target.removeAttribute('aria-busy');target.replaceChildren();
    const place=wmu==='all' ? provinceLabel(node) : wmu.startsWith('r')?'Region '+wmu.slice(1):zone ? 'Hunt zone '+zone : 'WMU '+wmu;
    const head=group('hs-research-meta');
    const range=data.dateRange?data.dateRange[0].slice(0,4)+'–'+data.dateRange[1].slice(0,4):'';
    head.append(el('span',data.species+' · '+place+(range?' · '+range:'')),el('span',number(data.registrations)+' registrations'));target.append(head);
    if(!data.registrations){target.append(el('p','No records for the selected filters.'));info(target,data);return}
    if(node.dataset.view==='timing'){renderTiming(target,data);info(target,data);return}
    const measurements=data.metrics||[], preferred=preferredMetric(data.species,node.dataset.province,measurements);
    const views=[...measurements.map(m=>[m.key,metricName(m)+(unitLabel(m.unit)?' ('+unitLabel(m.unit)+')':'')]),['counts','Registration history']];
    if(/turkey/i.test(data.species)&&data.dated)views.unshift(['dates','Harvest timing']);
    const initial=/turkey/i.test(data.species)&&data.dated?'dates':preferred?.key||'counts';
    views.sort((a,b)=>a[0]===initial?-1:b[0]===initial?1:0);
    const view=el('section',null,'hs-research-measurement');
    function update(key) {
      view.replaceChildren();
      if(key==='counts')history(view,data.years,'Annual registrations',false);
      else if(key==='dates')renderTiming(view,data);
      else measurement(view,measurements.find(m=>m.key===key),data.comparisons||[],place);
    }
    if(views.length>1)target.append(selector('Measurement',views,update));
    target.append(view);update(initial);info(target,data);
  }
  function action(label,callback) {const b=el('button',label);b.type='button';b.addEventListener('click',callback);return b}
  function reset(node) {
    active.delete(node);
    node.querySelector('.hs-trophy-body')?.replaceChildren();
  }
  function provinceLabel(node){return node.dataset.province==='BC'?'All BC':'All Alberta'}
  function normalizeUnit(id) {
    return String(id).toUpperCase().replace(/^([1-8])-0(\d)/,'$1-$2');
  }
  function status(response,target,retry) {
    const message=el('p');message.setAttribute('role','status');target.removeAttribute('aria-busy');target.replaceChildren(message);
    if(response===400)message.textContent='Choose a valid calendar year range.';
    else if(response===404)message.textContent='No verified registrations for the selected species and reporting area.';
    else{message.textContent='Research data could not load.';target.append(action('Retry',retry))}
  }
  async function open(node) {
    if(!node.open||document.hidden||active.has(node))return;
    const body=node.querySelector('.hs-trophy-body');
    const controls=el('div'), target=el('div'), {province}=node.dataset;
    body.replaceChildren(target,controls);
    const state={sequence:0};active.set(node,state);
    const current=seq=>node.isConnected&&active.get(node)===state&&state.sequence===seq;
    async function request(payload,show,retry) {
      const seq=++state.sequence;
      const loading=group('hs-research-skeleton');loading.setAttribute('role','status');loading.setAttribute('aria-label','Loading research data');target.setAttribute('aria-busy','true');
      for(let i=0;i<3;i++)loading.append(el('span'));target.replaceChildren(loading);
      try {
        const data=await getSummary({province,...payload});
        if(current(seq)){target.removeAttribute('aria-busy');show(data)}
      }catch(error){if(current(seq))status(error.status||0,target,retry)}
    }
    let selectedArea=null, filters={window:'all',sex:'all'};
    const fetchValues=(species,wmu,zone)=>{
      selectedArea=[species,wmu,zone];
      const retry=()=>fetchValues(species,wmu,zone);
      return request({species,wmu,...filters,...(zone?{zone}:{})},data=>{
        if(normalizeUnit(data.wmu)!==normalizeUnit(wmu)||normalizeUnit(data.zone||'')!==normalizeUnit(zone||''))throw Error('Reporting area mismatch');
        render(node,target,state,data,wmu,zone);
      },retry);
    };
    const custom=el('div');custom.hidden=true;
    const from=el('input'),to=el('input');for(const field of [from,to]){field.type='number';field.min='1900';field.max='2100';field.step='1'}
    const fromLabel=el('label','From calendar year'),toLabel=el('label','To calendar year');fromLabel.append(from);toLabel.append(to);
    from.value='2000';to.value=String(new Date().getFullYear()-1);
    function refreshArea(){if(selectedArea)fetchValues(...selectedArea)}
    custom.append(fromLabel,toLabel,action('Apply range',()=>{
      const start=Number(from.value),end=Number(to.value);
      if(!from.checkValidity()||!to.checkValidity()||!from.value||!to.value||start>end){status(400,target,refreshArea);return}
      filters={...filters,window:'custom',from:start,to:end};refreshArea()
    }));
    const optional=el('details',null,'hs-research-filters hs-research-more');
    optional.append(el('summary','Optional filters'),selector('Years',[['all','All available years'],['30','Latest 30 years'],['20','Latest 20 years'],['10','Latest 10 years'],['5','Latest 5 years'],['custom','Custom calendar years']],v=>{
      custom.hidden=v!=='custom';if(v==='custom')return;
      filters={window:v,sex:filters.sex};refreshArea()
    }),custom,selector('Animal sex',[['all','All recorded classes'],['male','Male'],['female','Female'],['unknown','Unknown']],v=>{filters={...filters,sex:v};refreshArea()}));
    if(node.hasAttribute('data-explorer')){
      body.replaceChildren(controls,target);
      const retry=()=>{reset(node);open(node)};
      await request({catalog:true},catalog=>{
        const rows=catalog.species;
        if(!rows?.length){status(404,target);return}
        const unitBox=el('div');
        const chooseSpecies=name=>{
          const species=rows.find(s=>s.name===name);
          const choices=[['all',provinceLabel(node)],...(species.regions||[]).map(r=>['r'+r,'Region '+r]),...species.wmus.map(w=>[String(w),'WMU '+w])];
          for (const [wmu,zone] of species.zones || []) choices.push([wmu+'|'+zone,'Hunt zone '+zone]);
          unitBox.replaceChildren(selector('Reporting area',choices,v=>{
            const [wmu,zone]=v.split('|');fetchValues(name,wmu,zone);
          }));
          fetchValues(name,'all');
        };
        controls.append(selector('Species',rows.map(s=>[s.name,s.name]),chooseSpecies),unitBox,optional);
        chooseSpecies(rows[0].name);
      },retry);
      return;
    }
    const species=node.dataset.species, available=units(province,node.dataset.wmu);
    const areas=available.map(wmu=>({wmu,label:'WMU '+wmu}));
    // Footnoted/partial hunt descriptions do not establish an exact zone key.
    if(province==='BC'&&available.length===1&&!/[*+]/.test(node.dataset.wmu)&&/^[A-Z]$/.test(node.dataset.zone)){
      const wmu=available[0],zone=normalizeUnit(wmu)+node.dataset.zone;
      areas.push({wmu,zone,label:'Hunt zone '+zone});
    }
    if(province==='BC')for(const region of [...new Set(available.map(w=>w[0]))])areas.push({wmu:'r'+region,label:'Region '+region});
    areas.push({wmu:'all',label:provinceLabel(node)});
    function selectArea(i){const a=areas[i];fetchValues(species,a.wmu,a.zone)}
    if(areas.length>1)optional.append(selector('Reporting area',areas.map((area,i)=>[String(i),area.label]),selectArea));
    controls.append(optional);
    selectArea(0);
  }
  // Prefetch only a single explicitly opened hunt, never every result card.
  // Sharing the default request key prevents duplicate network work.
  function prefetch(province,species,wmu){
    if(navigator.connection?.saveData||/^(slow-2g|2g)$/.test(navigator.connection?.effectiveType||''))return;
    const area=units(province,wmu)[0];if(!species||!area)return;
    const task=()=>getSummary({province,species,wmu:area,window:'all',sex:'all'}).catch(()=>{});
    if(typeof requestIdleCallback==='function')requestIdleCallback(task,{timeout:1000});else setTimeout(task,100);
  }
  function refresh(){document.querySelectorAll('details.hs-trophy[open]').forEach(node=>open(node))}
  document.addEventListener('toggle',e=>{if(e.target.matches?.('details.hs-trophy'))open(e.target)},true);
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('pagehide',e=>{if(!e.persisted){document.querySelectorAll('details.hs-trophy').forEach(reset);summaries.clear()}});
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
  window.HSTrophyData={markup,bcMarkup,mountAB,setZone,preferredMetric,metricValue,getSummary,prefetch};
})();
