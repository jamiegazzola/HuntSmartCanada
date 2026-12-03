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
    const pattern = province === 'BC' ? /^[1-8]-\d{1,2}$/ : /^[1-5]\d{2}[A-Z]?$/;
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
    const details=disclosure('Exact values'), table=el('table'), head=table.createTHead().insertRow(),body=table.createTBody();
    for (const label of [firstLabel,title,...(withN?['Sample size']:[])]) {const th=el('th',label);th.scope='col';head.append(th)}
    for (const [yr,value,n] of [...rows].reverse()) {
      const tr=body.insertRow();tr.insertCell().textContent=yr;tr.insertCell().textContent=metricValue(value,unit);
      if(withN)tr.insertCell().textContent=number(n);
    }
    details.append(table);target.append(details);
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
    const exact=disclosure('Age counts');bars(exact,'',rows,v=>number(v)+' yr');target.append(exact);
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
    if(regional&&regional[1].mean>0&&metric.n>=20&&regional[1].n>=20&&metric.key!=='tipSpreadIn'){
      const change=100*(metric.mean/regional[1].mean-1),delta=group('hs-research-delta');
      delta.append(el('strong',(change>=0?'+':'')+number(change)+'%'),el('small',(change>=0?'Above ':'Below ')+regional[0]+' average'));
      hero.append(delta)
    }
    target.append(hero);
    if(metric.key==='tipSpreadIn')target.append(el('p','Provisional units: source tip-spread values are assumed to be millimetres and converted to inches. The source does not specify units.','trophy-caption'));
    if(metric.n<20)target.append(el('p','Small sample (n = '+number(metric.n)+'). Not a reliable estimate of trophy potential.','trophy-caption'));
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
      const details=disclosure('Historical trends');
      history(details,metric.history,'Annual mean ('+unitLabel(unit)+')',true,unit);
      history(details,metric.byAge,'Mean by measured age ('+unitLabel(unit)+')',true,unit,'Age');
      target.append(details);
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
    target.replaceChildren();
    const place=wmu==='all' ? provinceLabel(node) : wmu.startsWith('r')?'Region '+wmu.slice(1):zone ? 'Hunt zone '+zone : 'WMU '+wmu;
    const head=group('hs-research-meta');
    const range=data.dateRange?data.dateRange[0].slice(0,4)+'–'+data.dateRange[1].slice(0,4):'';
    head.append(el('span',data.species+' · '+place+(range?' · '+range:'')),el('span',number(data.registrations)+' registrations'));target.append(head);
    if(!data.registrations){target.append(el('p','No records for the selected filters.'));info(target,data);return}
    if(node.dataset.view==='timing'){renderTiming(target,data);info(target,data);return}
    const measurements=data.metrics||[], preferred=preferredMetric(data.species,node.dataset.province,measurements);
    const views=[...measurements.map(m=>[m.key,metricName(m)+(unitLabel(m.unit)?' ('+unitLabel(m.unit)+')':'')]),['counts','Registration history']];
    if(!measurements.length&&data.dated)views.unshift(['dates','Harvest timing']);
    const initial=!measurements.length&&data.dated?'dates':preferred?.key||'counts';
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
  // Region 7 is divided into distinct reporting areas. Never infer 7B
  // from a leading 7, or describe a regional observation as a local one.
  function bcReportingRegion(wmu) {
    const m=normalizeUnit(wmu).match(/^([1-8])-(\d{1,2})$/);
    if(!m)return '';
    if(m[1]!=='7')return m[1];
    const n=Number(m[2]);
    return n>=1&&n<=18||n>=23&&n<=30||n>=37&&n<=41?'7A':n>=19&&n<=22||n>=31&&n<=36||n>=42&&n<=58?'7B':'';
  }
  function reportingAreas(province,wmu,zone) {
    const available=units(province,wmu);
    const explicitRegion=province==='BC'&&/^(?:r[1-6]|r7[AB]?|r8)$/.test(wmu)?wmu:'';
    const areas=explicitRegion?[{wmu:explicitRegion,label:'Region '+explicitRegion.slice(1)}]:available.map(w=>({wmu:normalizeUnit(w),label:'WMU '+normalizeUnit(w)}));
    if(province==='BC'&&available.length===1&&/^[A-Z]$/.test(zone||'')){
      const unit=normalizeUnit(available[0]),id=unit+zone;
      areas.unshift({wmu:unit,zone:id,label:'Hunt zone '+id});
    }
    if(province==='BC'){
      const regions=[...new Set(available.map(bcReportingRegion).filter(Boolean))];
      for(const r of regions)areas.push({wmu:'r'+r,label:'Region '+r});
      if(regions.some(r=>r==='7A'||r==='7B')||/^r7[AB]$/.test(explicitRegion))areas.push({wmu:'r7',label:'Combined Region 7 (Omineca and Peace)'});
    }
    areas.push({wmu:'all',label:province==='BC'?'All BC':'All Alberta'});
    return areas;
  }
  function usableReport(data,view) {
    return data.registrations>0&&(view==='timing'?data.dated>0:(data.metrics||[]).some(m=>m.n>0&&Number.isFinite(m.mean)));
  }
  // Only broaden a confirmed absent/empty series, never an API/network failure.
  // Preserve the user's filters and return the actual reporting-area identity.
  async function bestReport(province,species,areas,filters,view,fetchSummary=getSummary) {
    let firstRecord=null,missing=[];
    for(const area of areas){
      try{
        const data=await fetchSummary({province,species,wmu:area.wmu,...filters,...(area.zone?{zone:area.zone}:{})});
        if(normalizeUnit(data.wmu)!==normalizeUnit(area.wmu)||normalizeUnit(data.zone||'')!==normalizeUnit(area.zone||''))throw Error('Reporting area mismatch');
        const result={area,data,missing:[...missing]};
        if(usableReport(data,view)||(/turkey/i.test(species)&&data.dated>0))return result;
        if(data.registrations>0&&!firstRecord)firstRecord=result;
        missing.push({area,registrations:data.registrations||0});
      }catch(error){
        if(error.status!==404)throw error;
        missing.push({area,registrations:0});
      }
    }
    return firstRecord||{area:null,data:null,missing};
  }
  function status(response,target,retry) {
    const message=el('p');message.setAttribute('role','status');target.replaceChildren(message);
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
      const loading=el('p','Loading research…','trophy-caption');loading.setAttribute('role','status');target.replaceChildren(loading);
      try {
        const data=await getSummary({province,...payload});
        if(current(seq))show(data);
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
    let refreshArea=()=>{if(selectedArea)fetchValues(...selectedArea)};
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
      const retry=()=>open(node);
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
    const species=node.dataset.species, areas=reportingAreas(province,node.dataset.wmu,node.dataset.zone);
    if(province!=='BC'){
      const chooseAB=i=>{const a=areas[i];fetchValues(species,a.wmu,a.zone)};
      if(areas.length>1)optional.append(selector('Reporting area',areas.map((area,i)=>[String(i),area.label]),chooseAB));
      controls.append(optional);chooseAB(0);return;
    }
    const areaControl=selector('Reporting area',[['best','Best available data'],...areas.map((area,i)=>[String(i),area.label])],selectArea);
    const areaSelect=areaControl.querySelector('select');
    controls.append(areaControl,optional);
    async function chooseBest(){
      selectedArea=null;
      const seq=++state.sequence;
      target.replaceChildren(el('p','Finding the best available records…','trophy-caption'));
      try{
        const result=await bestReport(province,species,areas,filters,node.dataset.view);
        if(!current(seq))return;
        if(!result.data){target.replaceChildren(el('p',species+' · '+areas[0].label+': no verified registration measurements are available for these filters. See the separate resident harvest and hunting effort section where available.','trophy-caption'));return}
        const {area,data,missing}=result;
        render(node,target,state,data,area.wmu,area.zone);
        if(!usableReport(data,node.dataset.view))target.prepend(el('p','Registration records exist, but no usable '+(node.dataset.view==='timing'?'harvest dates':'individual measurements')+' are available for these filters.','trophy-caption'));
        if(area!==areas[0]){
          const local=missing.find(x=>x.area===areas[0]);
          const note=local?.registrations>0?number(local.registrations)+' local registrations, but no usable '+(node.dataset.view==='timing'?'dated records':'measurements')+' for these filters.':'No matching local registration records for these filters.';
          const banner=el('div',null,'hs-research-meta');
          banner.append(el('strong','Selected area: '+areas[0].label),el('p',note+' Showing '+area.label+' for comparison only; these are not records specific to '+areas[0].label+'.','trophy-caption'));
          target.prepend(banner);
        }
      }catch(error){if(current(seq))status(error.status||0,target,chooseBest)}
    }
    function selectArea(i){if(i==='best')return chooseBest();const a=areas[i];if(a)fetchValues(species,a.wmu,a.zone)}
    refreshArea=()=>selectArea(areaSelect.value);
    chooseBest();
  }
  function refresh(){document.querySelectorAll('details.hs-trophy[open]').forEach(node=>open(node))}
  document.addEventListener('toggle',e=>{if(e.target.matches?.('details.hs-trophy'))open(e.target)},true);
  document.addEventListener('visibilitychange',refresh);
  window.addEventListener('pagehide',e=>{if(!e.persisted){document.querySelectorAll('details.hs-trophy').forEach(reset);summaries.clear()}});
  window.addEventListener('pageshow',e=>{if(e.persisted)refresh()});
  window.HSTrophyData={markup,bcMarkup,mountAB,setZone,preferredMetric,metricValue,getSummary,reportingAreas,bestReport};
})();
