/* Public hunt-level registration summaries; fetch only when expanded. */
(() => {
  'use strict';
  const active = new WeakMap(), contextMetrics=new Map();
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
  function markup(province, species, wmu, zone = '', hunt = null) {
    if (!species) return '';
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    const attrs=' data-province="'+esc(province)+'" data-species="'+esc(species)+'" data-wmu="'+esc(wmu)+'" data-zone="'+esc(zone)+'"';
    const gos=province==='BC'&&hunt?.mode==='gos';
    const bands=gos?(hunt.bands||[]):province==='BC'&&hunt&&typeof bcHarvestSeasonBands==='function'?bcHarvestSeasonBands(hunt):[];
    const huntAttrs=bands.length?' data-season-mode="'+(gos?'gos':'leh')+'" data-hunt-code="'+esc(hunt.Code||'')+'" data-hunt-area="'+esc(gos?hunt.area:'WMU '+hunt.MU+(hunt.Zone?' · Zone '+hunt.Zone:''))+'" data-season-bands="'+esc(JSON.stringify(bands))+'"':'';
    return ['Trophy Data','Harvest Timing'].map((title,i)=>'<details class="hs-trophy" data-view="'+(i?'timing':'trophy')+'"'+attrs+(i?huntAttrs:'')+'><summary>'+title+'</summary><div class="hs-trophy-body"></div></details>').join('');
  }
  function bcMarkup(card) {
    const html=(window.HSPublicHarvest?.bcMarkup(card)||'')+markup('BC',card.Species,card.MU,card.Zone,card);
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
  function measurement(target, metric, comparisons=[],place='Selected area',perSide=false) {
    const unit=metric.unit,name=perSide?'Antler points per side':metricName(metric),fmt=v=>metricValue(perSide&&Number.isFinite(v)?v/2:v,unit);
    const years=metric.history||[],span=years.length?years[0][0]+(years.length>1?'–'+years.at(-1)[0]:''):'';
    const thresholds=metric.thresholds||[],top10=thresholds.find(t=>t[0]===10);
    const layout=group('hs-compact-trophy'),chartSide=group('hs-compact-trophy-chart'),stats=group('hs-compact-trophy-stats');
    const lead=group('hs-research-hero-main');lead.append(el('span','Average '+name.toLowerCase()),el('strong',fmt(metric.mean),'hs-research-big'),el('small',number(metric.n)+' measured animals'+(span?' · '+span+' · '+years.length+' reporting years':'')));
    if(perSide)lead.append(el('small',metricValue(metric.mean,unit)+' total points · both antlers combined'));
    chartSide.append(lead);
    if(years.length>1){const graph=window.HSPublicHarvest?.chart(years.map(([y,v])=>[y,unitValue(perSide?v/2:v,unit)]));if(graph){graph.setAttribute('aria-label','Annual mean '+name+'; missing years are gaps');chartSide.append(graph)}}
    else if(years.length===1)chartSide.append(el('p','One reported year · no historical trend','trophy-caption'));
    meta(stats,'Median',fmt(metric.p50));
    if(top10)meta(stats,'Top 10%',fmt(top10[1]),'Recorded threshold');
    else if(metric.n)meta(stats,'Sample',number(metric.n),'Measured animals');
    if(metric.maximum)meta(stats,'Largest',fmt(metric.maximum.value),[metric.maximum.date||metric.maximum.year,metric.maximum.wmu?'WMU '+metric.maximum.wmu:''].filter(Boolean).join(' · '));
    layout.append(chartSide,stats);target.append(layout);
    const chart=chartSide.querySelector('svg.hs-research-chart');
    if(chart&&target.closest('.hs-view-layout')){
      const readout=el('output',null,'hs-year-value');
      readout.textContent='Select a year';
      chartSide.append(readout);
      const points=Array.from(chart.querySelectorAll('circle'));
      const valid=years.filter(row=>Number.isFinite(row[1]));
      if(points.length===valid.length)points.forEach((dot,i)=>{
        const [year,value,count]=valid[i];
        const label=year+' · '+fmt(value)+(Number.isFinite(count)?' · n = '+number(count):'');
        const select=()=>{points.forEach(p=>p.classList.toggle('hs-active-point',p===dot));readout.textContent=label};
        dot.setAttribute('tabindex','0');dot.setAttribute('aria-label',label);dot.setAttribute('role','button');
        dot.addEventListener('pointerenter',select);dot.addEventListener('click',select);dot.addEventListener('focus',select);
        dot.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();select()}});
      });
    }
    if(metric.key==='tipSpreadIn')target.append(el('p','Provisional units: source tip-spread values are assumed to be millimetres and converted to inches. The source does not specify units.','trophy-caption'));
    if(metric.n<20)target.append(el('p','Small sample (n = '+number(metric.n)+'). Not a reliable estimate of trophy potential.','trophy-caption'));
    if(thresholds.length||metric.distribution?.length){
      const detail=disclosure('Trophy percentiles & distribution'),output=group('hs-research-threshold-view');
      function show(top){
        output.replaceChildren();const v=thresholds.find(t=>t[0]===top)?.[1]??null;
        if(v!==null){const card=group('hs-research-threshold');card.append(el('span','Top '+top+'% threshold'),el('strong',fmt(v)));output.append(card)}
        if(perSide)bars(output,'Points per side distribution',metric.distribution?.map(([k,n])=>[k/2,n]),number,number,v===null?null:v/2);
        else if(metric.key==='age'||metric.key==='ageYears')ageDistribution(output,metric.distribution,v);
        else bars(output,'Recorded distribution',metric.distribution,v=>fmt(v),number,v);
      }
      const initial=top10?10:thresholds[0]?.[0];
      if(thresholds.length>1)detail.append(segmented('Trophy percentile',thresholds.map(([t])=>[t,'Top '+t+'%']),initial,show));
      detail.append(output);show(initial);target.append(detail);
    }
    const comparable=comparisons.map(c=>[c.label,c.metrics[metric.key]]).filter(([,v])=>v&&Number.isFinite(v.mean));
    if(comparable.length){const d=disclosure('Regional comparison');const items=[[place,metric],...comparable];bars(d,'Average '+name,items.map(([label,m])=>[label,m.mean]),v=>v,fmt,place);for(const [label,m] of items)d.append(el('p',label+' · n = '+number(m.n),'trophy-caption'));target.append(d)}
    if(years.length||metric.byAge?.length){const d=disclosure('Annual measurements & age');const scale=rows=>perSide?rows?.map(([x,v,n])=>[x,Number.isFinite(v)?v/2:v,n]):rows;history(d,scale(years),'Annual mean',true,unit);history(d,scale(metric.byAge),'Mean by measured age',true,unit,'Age');target.append(d)}
  }
  function weekLabel(k){
    const fmt=new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',timeZone:'UTC'});
    const start=Date.UTC(2000,0,1+(k-1)*7),end=Math.min(Date.UTC(2000,11,31),start+6*86400000);
    return fmt.format(start)+'–'+fmt.format(end);
  }
  // The API bins every record onto the same leap-year calendar. Rotate the
  // axis at a whole bin boundary so fall and winter records stay chronological.
  function seasonTimingLayout(raw,resolution,bands,full=false){
    const year=2000,day=86400000,base=Date.UTC(year,0,1),ordinal=(m,d)=>(Date.UTC(year,m-1,d)-base)/day;
    const origin=full?0:resolution==='weekly'?210:ordinal(8,1);
    const bounds=k=>resolution==='weekly'?[(k-1)*7,Math.min(k*7,366)]:[ordinal(k,1),k===12?366:ordinal(k+1,1)];
    const rotate=(a,b)=>a>=origin?[a-origin,b-origin]:[a+366-origin,b+366-origin];
    const pieces=[];
    for(const band of bands||[]){
      const a=String(band.start).match(/^\d{4}-(\d{2})-(\d{2})$/),b=String(band.end).match(/^\d{4}-(\d{2})-(\d{2})$/);
      if(!a||!b)continue;
      const lo=ordinal(+a[1],+a[2]),hi=ordinal(+b[1],+b[2])+1;
      const spans=hi>lo&&band.start.slice(0,4)===band.end.slice(0,4)?[[lo,hi]]:[[lo,366],[0,hi]];
      for(const [s,e] of spans){
        if(s>=e)continue;
        for(const [l,r] of [[Math.max(s,origin),e],[s,Math.min(e,origin)]])if(l<r){
          const [start,end]=rotate(l,r);pieces.push({...band,x0:start,x1:end});
        }
      }
    }
    const counts=new Map(raw.map(r=>[r.period,r]));
    const all=Array.from({length:resolution==='weekly'?53:12},(_,i)=>{
      const period=i+1,[a,b]=bounds(period),[x0,x1]=rotate(a,b);
      return {...(counts.get(period)||{period,n:0,metrics:{}}),x0,x1};
    }).sort((a,b)=>a.x0-b.x0);
    if(full)return {rows:all,pieces,min:0,max:366,origin};
    const occupied=all.filter(r=>counts.has(r.period)||pieces.some(p=>p.x0<r.x1&&p.x1>r.x0));
    if(!occupied.length)return {rows:[],pieces:[],min:0,max:1,origin};
    const min=occupied[0].x0,max=occupied.at(-1).x1;
    return {rows:all.filter(r=>r.x0>=min&&r.x1<=max),pieces,min,max,origin};
  }
  function seasonLanes(pieces){
    const lanes=[];
    for(const p of pieces){
      const cls=p.cls||'';
      let lane=lanes.find(l=>l.cls===cls&&l.pieces.every(q=>q.x1<=p.x0||q.x0>=p.x1));
      if(!lane){lane={cls,pieces:[]};lanes.push(lane)}
      lane.pieces.push(p);
    }
    return lanes;
  }
  const SEASON_METHODS={disputed:['Booklet only · disputed','#c98a42'],reference:['Area / method reference','#858d85'],bow:['Bow Only','#b99a5d'],any:['Any Weapon','#59976b'],partial:['Partial Bow Only','#b99a5d'],check:['Check Archery Rules','#858d85'],bowshot:['Bow or Shot Only','#b99a5d'],general:['General · Verify Method','#858d85'],methodcheck:['Verify Method','#858d85'],youth:['Youth Only','#8c9cb3'],youthbow:['Youth Bow Only','#b99a5d'],shotgun:['Shotgun','#8c9cb3']};
  function seasonBandDate(stamp){const m=String(stamp).match(/^\d{4}-(\d{2})-(\d{2})$/);return m?new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',timeZone:'UTC'}).format(Date.UTC(2000,+m[1]-1,+m[2])):stamp}
  function monthRangeLabel(k){
    const fmt=new Intl.DateTimeFormat('en-CA',{month:'short',day:'numeric',timeZone:'UTC'});
    return fmt.format(Date.UTC(2000,k-1,1))+'–'+fmt.format(Date.UTC(2000,k,0));
  }
  function timingChart(target,rows,format,mode,denominator,peak,layout=null,onPeriod=null,compact=false,host=null,pinned=null){
    const scroller=host||group('hs-chart-scroll');
    const expanded=!!target.closest('.hs-research-viewer')||(!host&&!!onPeriod?.expanded);
    const dense=rows.length>12;
    const narrow=expanded?window.innerWidth<=760&&!dense:compact;
    scroller.style.setProperty('--timing-width',dense?Math.min(1280,Math.max(600,rows.length*24))+'px':'100%');
    scroller.toggleAttribute('data-dense',dense);
    const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg'),hasBands=!!layout?.pieces.length;
    const lanes=hasBands?seasonLanes(layout.pieces):[],laneHeight=22,extraHeight=hasBands?Math.max(0,lanes.length-1)*laneHeight:0;
    const W=narrow?320:600,L=narrow?48:50,R=narrow?14:18,T=14,B=30,H=185;
    svg.setAttribute('viewBox','0 0 '+W+' '+(hasBands?207+extraHeight:185));svg.setAttribute('class','hs-timing-chart');svg.setAttribute('role','img');svg.setAttribute('aria-label','Recorded harvest distribution with '+(hasBands?'current hunt season dates':'calendar periods'));
    const values=rows.map(r=>mode==='percent'?100*r.n/denominator:r.n),max=Math.max(...values,1),step=(W-L-R)/rows.length;
    const pos=v=>L+(v-layout.min)/(layout.max-layout.min)*(W-L-R),left=(r,i)=>hasBands?pos(r.x0):L+i*step,right=(r,i)=>hasBands?pos(r.x1):L+(i+1)*step;
    function n(tag,attrs,text){const a=document.createElementNS(ns,tag);Object.entries(attrs).forEach(([k,v])=>a.setAttribute(k,String(v)));if(text!=null)a.textContent=text;svg.append(a);return a}
    for(const f of [0,.5,1]){const y=H-B-f*(H-T-B);n('line',{x1:L,x2:W-R,y1:y,y2:y,stroke:'currentColor','stroke-opacity':'.16'});n('text',{x:L-6,y:y+3,'text-anchor':'end','font-size':10,fill:'currentColor'},number(max*f)+(mode==='percent'?'%':''))}
    let selected=null,locked=null;
    const targets=[],paint=r=>{
      selected=r;
      for(const {hit,bar,row} of targets){
        const active=row===r;
        bar.setAttribute('opacity',r&&!active?'.55':'1');
        hit.setAttribute('aria-pressed',String(row===locked));
        hit.setAttribute('fill-opacity',active?'.07':'0');
      }
      if(onPeriod)onPeriod(r);
    };
    rows.forEach((r,i)=>{
      const a=left(r,i),b=right(r,i),w=b-a,height=values[i]/max*(H-T-B),bar=n('rect',{x:a+w*.12,y:H-B-height,width:w*.76,height,rx:2,fill:r.period===peak?'#cfb57a':'#86be99'});
      const label=format(r.period)+': '+number(r.n)+(r.n===1?' record · ':' records · ')+number(100*r.n/denominator)+'%';
      // Cover the complete period, including the space above short or zero bars.
      const hit=n('rect',{x:a,y:T,width:w,height:H-B-T,fill:'currentColor','fill-opacity':0,'data-timing-period':r.period,tabindex:0,role:'button','aria-label':label,'aria-pressed':'false',class:'hs-timing-hit'});
      const title=document.createElementNS(ns,'title');title.textContent=label;hit.append(title);
      targets.push({hit,bar,row:r});
      hit.addEventListener('pointerenter',e=>{if(e.pointerType!=='touch')paint(r)});
      hit.addEventListener('pointerleave',e=>{if(e.pointerType!=='touch')paint(locked)});
      hit.addEventListener('focus',()=>paint(r));
      hit.addEventListener('blur',()=>paint(locked));
      const toggle=()=>{locked=locked===r?null:r;paint(locked)};
      hit.addEventListener('click',toggle);
      hit.addEventListener('keydown',e=>{
        if(e.key==='Enter'||e.key===' '){e.preventDefault();toggle()}
        else if(e.key==='Escape'){e.preventDefault();locked=null;paint(null)}
        else if(e.key==='ArrowRight'||e.key==='ArrowLeft'){e.preventDefault();targets[(i+(e.key==='ArrowRight'?1:targets.length-1))%targets.length]?.hit.focus()}
      });
      const stride=Math.max(1,Math.ceil(rows.length/(narrow?4:7)));
      if(i%stride===0){const label=hasBands?seasonBandDate('2000-'+String(new Date(Date.UTC(2000,0,1)+((r.x0+layout.origin)%366)*86400000).getUTCMonth()+1).padStart(2,'0')+'-'+String(new Date(Date.UTC(2000,0,1)+((r.x0+layout.origin)%366)*86400000).getUTCDate()).padStart(2,'0')):format(r.period).split('–')[0];n('text',{x:(a+b)/2,y:hasBands?198+extraHeight:H-12,'font-size':10,'text-anchor':'middle',fill:'currentColor'},label)}
    });
    if(hasBands){
      lanes.forEach((lane,i)=>{
        const y=163+i*laneHeight;
        n('rect',{x:L,y,width:W-L-R,height:18,rx:3,fill:'currentColor','fill-opacity':'.08'});
        for(const p of lane.pieces){
          const [label,color]=SEASON_METHODS[p.kind]||SEASON_METHODS.check,a=pos(p.x0),b=pos(p.x1);
          const band=n('rect',{x:a,y,width:Math.max(0,b-a),height:18,rx:2,fill:color,'fill-opacity':['partial','check','general','methodcheck'].includes(p.kind)?'.65':'1','data-season-kind':p.kind,'data-season-class':p.cls||'','data-season-lane':i});
          const detail=(p.cls?p.cls+' · ':'')+label+': '+seasonBandDate(p.start)+'–'+seasonBandDate(p.end);
          const title=document.createElementNS(ns,'title');title.textContent=detail;band.append(title);
          const short=p.cls?p.cls:label;
          if(b-a>short.length*5.7+10)n('text',{x:(a+b)/2,y:y+12.5,'text-anchor':'middle','font-size':10,'font-weight':600,fill:'#fff','pointer-events':'none'},short);
        }
      });
    }
    svg.setAttribute('role','group');
    svg.addEventListener('pointerleave',()=>paint(locked));
    svg.resizeTiming=()=>timingChart(target,rows,format,mode,denominator,peak,layout,onPeriod,compact,scroller,locked);
    scroller.replaceChildren(svg);
    if(!host)target.append(scroller);
    if(expanded&&dense)requestAnimationFrame(()=>{
      if(!svg.isConnected||scroller.scrollWidth<=scroller.clientWidth)return;
      const chosen=targets.find(t=>t.row.period===(pinned?.period??peak));
      if(chosen)scroller.scrollLeft=chosen.hit.getBoundingClientRect().left-scroller.getBoundingClientRect().left+scroller.scrollLeft-scroller.clientWidth/2;
    });
    if(pinned){locked=pinned;paint(locked)}
  }
  // Rotate at the longest excluded gap. Never count overlapping class bands twice.
  function seasonCalendar(calendar,bands){
    const base=Date.UTC(2000,0,1),day=86400000;
    const ordinal=stamp=>(Date.parse('2000-'+stamp.slice(5)+'T00:00:00Z')-base)/day;
    const date=i=>new Date(base+((i+366)%366)*day);
    const label=i=>seasonBandDate(date(i).toISOString().slice(0,10));
    const range=(a,b)=>a===b?label(a):label(a)+'–'+label(b);
    const spans=bands.map(b=>({...b,a:ordinal(b.start),b:ordinal(b.end)})).filter(p=>Number.isInteger(p.a)&&Number.isInteger(p.b));
    if(!spans.length)return null;
    const mask=Array.from({length:366},(_,i)=>spans.some(p=>p.a<=p.b?i>=p.a&&i<=p.b:i>=p.a||i<=p.b));
    let gap=0,longest=0,origin=0;
    for(let i=0;i<732;i++){
      if(!mask[i%366]){gap++;continue}
      if(gap>longest){longest=gap;origin=i%366}gap=0;
    }
    const pieces=[];
    for(const p of spans){
      const x0=(p.a-origin+366)%366,x1=x0+(p.b-p.a+366)%366+1;
      pieces.push({...p,x0,x1:Math.min(366,x1)});
      if(x1>366)pieces.push({...p,x0:0,x1:x1-366});
    }
    const max=Math.max(...pieces.map(p=>p.x1));
    const weekly=[],monthly=[],daily=[];
    let best={n:-1,length:0},dated=0;
    for(let i=0;i<max;i++){
      const k=(origin+i)%366;
      if(!mask[k])continue;
      const n=calendar[k]||0,month=date(k).getUTCMonth()+1;
      dated+=n;daily.push({i,n});
      for(const list of [weekly,monthly]){
        let bin=list.at(-1);
        if(!bin||bin.x1!==i||(list===weekly?i-bin.x0===7:bin.month!==month)){
          bin={period:list.length+1,month,n:0,x0:i,x1:i,metrics:{}};list.push(bin);
        }
        bin.n+=n;bin.x1=i+1;bin.label=range(origin+bin.x0,origin+i);
      }
    }
    for(let j=0;j<daily.length;j++){
      const start=daily[j].i;let length=0,n=0;
      while(length<21&&daily[j+length]?.i===start+length){n+=daily[j+length].n;length++}
      if(n>best.n)best={n,length,label:range(origin+start,origin+start+length-1)};
    }
    return {mask,dated,best,timing:{weekly,monthly},layout:{origin,min:0,max,pieces}};
  }
  function timingAreas(wmu,zone){
    const areas=reportingAreas('BC',wmu,zone);
    if(wmu==='all')return areas;
    return areas.filter(a=>a.wmu!=='all'&&(a.wmu!=='r7'||wmu==='r7'));
  }
  function timingDefault(list){
    const first=list.findIndex(x=>x.n>=50&&x.years.length>=3);
    if(first>=0)return first;
    return list.reduce((best,x,i)=>x.n>list[best].n?i:best,0);
  }
  async function timingComparison(node,target,state,species,areas,filters){
    const {seasonBands,seasonMode:mode,huntArea:area,huntCode:code}=node.dataset;
    const bands=JSON.parse(seasonBands||'[]');
    const hunt=bands.length?{mode,area,code,bands}:null;
    const mask=seasonCalendar(Array(366).fill(0),bands)?.mask;
    const seasonOnly=node.classList.contains('hs-gos-timing-layout');
    if(seasonOnly&&!mask){target.replaceChildren(el('p','No fixed season dates available for this selection.','trophy-caption'));return}
    const prefs=state.timing??={scope:mask?'season':'year',manual:null,range:'all',resolution:'weekly',mode:'count'};
    if(seasonOnly)prefs.scope='season';
    const seq=++state.sequence;
    const current=()=>active.get(node)===state&&state.sequence===seq&&node.isConnected;
    target.replaceChildren(el('p','Checking historical coverage…','trophy-caption'));
    try{
      if(!areas.length){target.replaceChildren(el('p','Select one WMU or region to view timing.'));return}
      async function fetchArea(a,period){
        try{
          const d=await getSummary({province:'BC',species,wmu:a.wmu,...filters,...period,...(a.zone?{zone:a.zone}:{}),...(mask?{seasonMask:mask.map(Number).join('')}:{})});
          if(normalizeUnit(d.wmu)!==normalizeUnit(a.wmu)||normalizeUnit(d.zone||'')!==normalizeUnit(a.zone||'')||d.species.toLowerCase()!==species.toLowerCase())throw Error('Timing scope mismatch');
          if(mask&&(!d.timing.calendar||!d.timing.seasonYears))throw Error('Missing calendar');
          return d;
        }catch(e){if(e.status===404)return null;throw e}
      }
      const full=await Promise.all(areas.map(a=>fetchArea(a,{})));
      if(!current())return;
      if(!full.some(Boolean)){status(404,target);return}
      const options=window.HSPublicHarvest?.historyRanges(full.flatMap(d=>d?.datedYears||[])).options||[];
      let revision=0;
      async function loadRange(id){
        const ticket=++revision;
        const opt=options.find(o=>o.id===id);
        prefs.range=opt?id:'all';
        try{
          let reports=full;
          if(opt&&id!=='all'){
            target.replaceChildren(el('p','Updating dates…','trophy-caption'));
            reports=await Promise.all(areas.map(a=>fetchArea(a,{window:'custom',from:opt.start,to:opt.end})));
          }
          if(!current()||ticket!==revision)return;
          draw(reports,opt);
        }catch(e){if(current()&&ticket===revision)status(e.status,target,()=>loadRange(id))}
      }
      function draw(reports,opt){
        const filtered=prefs.scope==='season';
        const list=reports.map((d,i)=>{
          const years=(filtered?d?.timing.seasonYears:d?.datedYears)||[];
          const n=years.reduce((sum,row)=>sum+row[1],0);
          if(d&&n!==(filtered?seasonCalendar(d.timing.calendar,bands).dated:d.dated))throw Error('Timing total mismatch');
          return {d,n,years,label:areas[i].label};
        });
        const auto=timingDefault(list),index=prefs.manual??auto,item=list[index],{d,n,years,label}=item;
        target.replaceChildren();
        const compact=node.classList.contains('hs-gos-timing-layout');
        const range=group('hs-trophy-smart-range'),buttons=group('hs-trophy-range-controls');
        range.append(el('span',species+(opt?' · '+opt.start+'–'+opt.end:''),'trophy-caption'),buttons);
        if(options.length>1)for(const o of options){
          const b=action(o.label,()=>loadRange(o.id));b.dataset.range=o.id;b.setAttribute('aria-pressed',String(o.id===prefs.range));buttons.append(b);
        }
        target.append(range);
        if(mask&&!seasonOnly)target.append(segmented('Date range',[['season','Selected season'],['year','Full year']],prefs.scope,v=>{prefs.scope=v;draw(reports,opt)}));
        if(list.length>1){
          const tabs=segmented('Timing area',list.map((x,i)=>[String(i),x.label]),String(index),v=>{prefs.manual=Number(v);draw(reports,opt)});
          if(!compact)Array.from(tabs.children).forEach((b,i)=>b.append(el('small',number(list[i].n)+' records')));
          if(compact)target.prepend(tabs);else target.append(tabs);
        }
        if(seasonOnly){
          const disputed=bands.some(b=>b.kind==='disputed');
          const referenced=bands.some(b=>b.kind==='reference');
          const description=disputed?'Booklet dates only · disputed by regulation. Check Seasons before hunting.':referenced?'Season dates include area-specific references. Check Seasons for restrictions.':'Selected WMU season dates only';
          target.append(el('p',description,'trophy-caption hs-timing-season-context'+(disputed?' hs-timing-disputed':'')));
        }
        const meta=group('hs-timing-scope');
        meta.setAttribute('aria-live','polite');
        meta.append(el('strong',label+' · '+number(n)+' records · '+(years.length===1?years[0][0]+' only':years.length+' reported years')));
        if(prefs.manual!==null)meta.append(action('Use auto',()=>{prefs.manual=null;draw(reports,opt)}));
        const reason=n<50||years.length<3?(index!==0&&prefs.manual===null?'Local and regional samples are limited. ':'Limited sample. '):
          index!==0&&prefs.manual===null?'Showing '+label+' because local coverage is limited. ':'';
        const scopeNote=el('p',reason+(filtered?'Calendar dates only. ':'')+'Historical records combine hunt types and animal classes'+(filters.sex!=='all'?' within the sex filter':'')+'.','trophy-caption');
        if(!compact)target.append(meta,scopeNote);
        else if(reason)target.append(el('p',reason.trim(),'trophy-caption hs-timing-warning'));
        const controls=group('hs-view-options'),plot=group('hs-view-plot');
        controls.append(...target.childNodes);
        target.classList.add('hs-view-layout');
        target.append(controls,plot);
        if(!n)plot.append(el('p',filtered?(seasonOnly?'No historical records within these season dates.':'No records within these dates. Try Full year.'):'No dated records for this selection.','trophy-caption'));
        else renderTiming(plot,d,hunt,prefs,compact?{years:years.length}:null);
        if(compact){
          const coverage=disclosure('Data coverage');
          coverage.append(meta,scopeNote);
          if(d)info(coverage,d);
          controls.append(coverage);
        }
        const method=disclosure('How the area is chosen');
        method.append(el('p','Auto uses the smallest available area with 50 dated records across at least 3 reporting years after filters. If none qualifies, it shows the largest available sample. Regional totals include local records. The cutoff is a guide, not a confidence rating.','trophy-caption'));
        controls.append(method);
        if(d&&!compact)info(controls,d);
      }
      await loadRange(prefs.range);
    }catch(e){if(current())status(e.status,target,()=>timingComparison(node,target,state,species,areas,filters))}
  }

  function renderTiming(target,report,hunt=null,prefs=null,compact=null){
    let data=report;
    if(!data.dated){target.append(el('p','No valid recorded harvest dates for these filters.'));return}
    const smallPanel=!!target.closest('#hsLehHistory,#gosPrototype,.hs-map-research,#fullMapResultsDrawer')||window.innerWidth<=760;
    let resolution=prefs?.resolution||'weekly',mode=prefs?.mode||'count',metric='count';
    const output=group('hs-timing-output'),controls=group('hs-research-timing-controls'),labels=new Map(data.metrics.map(m=>[m.key,m]));
    const season=hunt?.bands?.length&&report.timing.calendar?seasonCalendar(report.timing.calendar,hunt.bands):null;
    let scope=prefs?.scope||(season?'season':'year');
    function draw(){
      output.replaceChildren();
      const filtered=season&&scope==='season';
      data=filtered?season:report;
      if(season&&!prefs){
        output.append(segmented('Date range',[['season','Selected season'],['year','Full historical year']],scope,v=>{scope=v;metric='count';draw()}));
        output.append(el('p',filtered?number(season.dated)+' of '+number(report.dated)+' dated records · All classes and hunt types combined.':'All '+number(report.dated)+' dated records, including '+number(report.dated-season.dated)+' outside the displayed dates.','trophy-caption'));
      }
      controls.hidden=!!filtered;
      if(!data.dated){output.append(el('p','No dated records within these dates. Try the full historical year.'));return}
      const raw=data.timing[resolution]||[];
      const format=filtered?k=>raw[k-1].label:resolution==='weekly'?weekLabel:formatMonth;
      if(!raw.length)return;
      const byPeriod=new Map(raw.map(r=>[r.period,r])),first=Math.min(...raw.map(r=>r.period)),last=Math.max(...raw.map(r=>r.period));
      const layout=filtered?{...season.layout,rows:raw}:hunt?.bands?.length?seasonTimingLayout(raw,resolution,hunt.bands,!!season):null;
      const records=layout?.pieces.length?layout.rows:Array.from({length:last-first+1},(_,i)=>byPeriod.get(first+i)||{period:first+i,n:0,metrics:{}});

      const box=group('hs-timing-hero'+(hunt?.mode==='gos'?' hs-timing-compact':''));
      const choices=group('hs-research-inline-controls');
      choices.append(segmented('Period',[['weekly','Weekly'],['monthly','Monthly']],resolution,v=>{resolution=v;if(prefs)prefs.resolution=v;draw()}));
      if(metric==='count')choices.append(segmented('Display',[['count','Count'],['percent',compact?'Share %':'Percentage']],mode,v=>{mode=v;if(prefs)prefs.mode=v;draw()}));
      box.append(choices);
      if(metric==='count'){
        const peak=raw.reduce((a,b)=>a.n>=b.n?a:b),share=n=>100*n/data.dated;
        const head=group('hs-timing-head'),main=group('hs-research-hero-main'),heading=el('span'),date=el('strong',null,'hs-research-big hs-research-date'),right=group('hs-timing-head-right'),pct=el('strong',null,'hs-timing-peak-share'),count=el('span',null,'hs-timing-count');
        main.append(heading,date);right.append(pct,count);head.append(main,right);box.append(head);
        function showPeriod(row){
          const r=row||peak;heading.textContent=(row?'Selected ':'Peak recorded ')+(resolution==='weekly'?'week':'month');
          const full=filtered?format(r.period):resolution==='weekly'?weekLabel(r.period):monthRangeLabel(r.period);
          date.textContent=hunt?.mode==='gos'?full.replace(/^([A-Za-z]+) (\d+)–\1 (\d+)$/,'$1 $2–$3'):full;
          pct.textContent=number(share(r.n))+'%';count.textContent=number(r.n)+' harvest record'+(r.n===1?'':'s');
        }
        showPeriod.expanded=!!target.closest('.hs-research-viewer');
        showPeriod(null);
        timingChart(box,records,filtered?format:resolution==='weekly'?weekLabel:monthRangeLabel,mode,data.dated,peak.period,layout,showPeriod,smallPanel||hunt?.mode==='gos');
        if(layout?.pieces.length){
          const legend=group('hs-season-ribbon-legend');
          for(const band of hunt.bands){const [label,color]=SEASON_METHODS[band.kind]||SEASON_METHODS.check;const row=group('hs-season-ribbon-entry'),dot=el('span');dot.style.background=color;dot.setAttribute('aria-hidden','true');row.append(dot,el('span',(band.cls?band.cls+' · ':'')+label+' · '+seasonBandDate(band.start)+'–'+seasonBandDate(band.end)));legend.append(row)}
          const context=hunt.mode==='gos'?'2026–28 GOS references · '+hunt.area:'Current 2026–27 LEH #'+hunt.code+' · '+hunt.area;
          box.append(legend);
          if(hunt.mode==='gos'){
            const note=disclosure('Season references & methodology');
            note.append(el('p',context+'. Any Weapon means any otherwise lawful method. Grey bands require method verification. Historical dates do not identify weapon, draw type or legal eligibility. Verify current rules, area restrictions and closures.','trophy-caption'));
            box.append(note);
          }else box.append(el('p',context+'. Any Weapon means any otherwise lawful method. Grey bands require method verification. Historical dates do not identify weapon, draw type or legal eligibility. Verify current rules, area restrictions and closures.','trophy-caption'));
        }
        box.append(el('p',hunt?.mode==='gos'?'Hover or tap to explore':'Gold bar = peak period · Hover or tap a week/month to explore','trophy-caption'));output.append(box);
        const stats=group('hs-research-stats hs-timing-stats');
        const months=filtered?Array.from({length:12},(_,i)=>({month:i+1,n:data.timing.monthly.filter(r=>r.month===i+1).reduce((n,r)=>n+r.n,0)})):data.timing.monthly||[];if(months.length){const month=months.reduce((a,b)=>a.n>=b.n?a:b);meta(stats,'Peak month',formatMonth(month.month||month.period),number(share(month.n))+(filtered?'% within dates':'% of dated records'))}
        if(filtered){
          const best=season.best;
          meta(stats,'Peak '+best.length+' days',number(share(best.n))+'%',best.label);
        }else{
        const bins=new Map((data.timing.weekly||[]).map(r=>[r.period,r.n]));let best={n:-1,start:1};for(let k=1;k<=51;k++){const n=(bins.get(k)||0)+(bins.get(k+1)||0)+(bins.get(k+2)||0);if(n>best.n)best={n,start:k}}
        if(best.n>=0)meta(stats,'Peak 3 weeks',number(share(best.n))+'%',weekLabel(best.start).split('–')[0]+'–'+weekLabel(best.start+2).split('–').at(-1));
        }
        meta(stats,'Dated records',number(data.dated),filtered?'Within dates':number(report.registrations)+' total registrations');
        if(compact){
          const overview=group('hs-research-stats hs-gos-timing-summary');
          meta(overview,'Records',number(data.dated));
          meta(overview,'Years reported',number(compact.years));
          meta(overview,'Outside peak',number(data.dated-peak.n));
          output.append(overview);
          const detail=disclosure('More timing statistics');detail.append(stats);output.append(detail);
        }else output.append(stats);
        const d=disclosure('Exact period values');bars(d,'',records.map(r=>[r.period,mode==='percent'?share(r.n):r.n]),format,v=>number(v)+(mode==='percent'?'%':''),peak.period);output.append(d);
      }else{
        const m=labels.get(metric);box.append(el('h4','Mean '+metricName(m)));
        const table=el('table'),head=table.createTHead().insertRow(),body=table.createTBody();
        for(const label of ['Period','Mean '+metricName(m),'Sample size']){const th=el('th',label);th.scope='col';head.append(th)}
        for(const r of raw){const stat=r.metrics?.[metric];if(!stat)continue;const row=body.insertRow();row.insertCell().textContent=format(r.period);row.insertCell().textContent=metricValue(stat.mean,m.unit);row.insertCell().textContent=number(stat.n)}box.append(table);output.append(box)
      }
    }
    if(data.metrics.length){const advanced=disclosure('Timing statistic');advanced.append(selector('Statistic',[['count','Harvest distribution'],...data.metrics.map(m=>[m.key,metricName(m)])],v=>{metric=v;draw()}));controls.append(advanced)}
    target.append(output,controls);draw();target.append(el('p','Recorded harvest distribution, not effort-adjusted success.','trophy-caption'));
  }
  function render(node,target,state,data,wmu,zone) {
    target.classList.remove('hs-view-layout');target.replaceChildren();
    const place=wmu==='all' ? provinceLabel(node) : wmu.startsWith('r')?'Region '+wmu.slice(1):zone ? 'Hunt zone '+zone : 'WMU '+wmu;
    const head=group('hs-research-meta');
    head.append(el('span',data.species+' · '+place),el('span',number(data.registrations)+' available registrations'));target.append(head);
    if(data.inferredRegistrations>0){
      const provenance=el('p',number(data.inferredRegistrations)+' registrations include geographically inferred species or subspecies; not independently confirmed.','trophy-caption');
      if(node.dataset.view==='timing')head.append(el('small',number(data.inferredRegistrations)+' inferred by area'));
      else target.append(provenance);
    }
    if(!data.registrations){target.append(el('p','No records for the selected filters.'));info(target,data);return}
    const timing=node.dataset.view==='timing',measurements=data.metrics||[],preferred=preferredMetric(data.species,node.dataset.province,measurements),elk=/elk/i.test(data.species);
    const views=[...measurements.map(m=>[m.key,elk&&m.key==='combinedAntlerPoints'?'Antler points per side':metricName(m)+(unitLabel(m.unit)?' ('+unitLabel(m.unit)+')':'')]),['counts','Registration history']];
    if(!measurements.length&&data.dated)views.unshift(['dates','Harvest timing']);
    const contextKey=node.closest('.hs-context-history')?provinceLabel(node)+'|'+data.species:'';
    const remembered=contextMetrics.get(contextKey);
    const initial=timing?'dates':remembered&&views.some(([key])=>key===remembered)?remembered:!measurements.length&&data.dated?'dates':preferred?.key||'counts';
    views.sort((a,b)=>a[0]===initial?-1:b[0]===initial?1:0);
    const rangeBar=group('hs-trophy-smart-range'),coverage=el('span',null,'trophy-caption'),rangeControls=group('hs-trophy-range-controls'),view=el('section',null,'hs-research-measurement');
    rangeBar.append(coverage,rangeControls);
    let revision=0;
    function update(key){
      const historyRows=key==='dates'?(data.datedYears||(data.dated===data.registrations?data.years:[])):key==='counts'?data.years:measurements.find(m=>m.key===key)?.history||[];
      const config=window.HSPublicHarvest?.historyRanges(historyRows.map(([y,v])=>[y,v]))||{options:[]};
      function draw(report){
        view.replaceChildren();
        if(key==='counts')history(view,report.years,'Annual registrations',false);
        else if(key==='dates'){
          let hunt=null;
          if(node.dataset.seasonBands)try{hunt={mode:node.dataset.seasonMode,code:node.dataset.huntCode,area:node.dataset.huntArea,bands:JSON.parse(node.dataset.seasonBands)}}catch{}
          renderTiming(view,report,hunt);
        }
        else {const m=report.metrics.find(m=>m.key===key);if(m)measurement(view,m,report.comparisons||[],place,elk&&key==='combinedAntlerPoints');else view.append(el('p','No measurements in the selected period.','trophy-caption'))}
      }
      async function select(id){
        const ticket=++revision;const seq=state.sequence,option=config.options.find(o=>o.id===id);
        for(const b of rangeControls.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.range===id));
        coverage.textContent=option?(option.start===option.end?String(option.end):option.start+'–'+option.end)+' · '+option.count+' reported years':data.dateRange?data.dateRange[0].slice(0,4)+'–'+data.dateRange[1].slice(0,4):'Available records';
        if(!option||id==='all'){draw(data);return}
        view.replaceChildren(el('p','Loading selected period…','trophy-caption'));
        try{
          const report=await getSummary({province:node.dataset.province,species:data.species,wmu,sex:data.filters?.sex||'all',window:'custom',from:option.start,to:option.end,...(zone?{zone}:{})});
          if(ticket!==revision||seq!==state.sequence||!view.isConnected)return;
          if(normalizeUnit(report.wmu)!==normalizeUnit(wmu)||normalizeUnit(report.zone||'')!==normalizeUnit(zone||''))throw Error('Reporting area mismatch');
          draw(report)
        }catch(error){if(ticket===revision&&seq===state.sequence&&view.isConnected)status(error.status||0,view,()=>select(id))}
      }
      rangeControls.replaceChildren();
      if(config.options.length>1)for(const option of config.options){const b=action(option.label,()=>select(option.id));b.dataset.range=option.id;b.setAttribute('aria-pressed','false');rangeControls.append(b)}
      // Preserve the full data view initially; the quick selector uses the exact
      // latest year for the chosen metric rather than a provincial cutoff.
      select('all');
    }
    if(!timing&&views.length>1){const control=selector('Measurement',views,key=>{if(contextKey)contextMetrics.set(contextKey,key);update(key)});control.querySelector('select').value=initial;target.append(control);}
    if(node.dataset.province==='BC'){
      const controls=group('hs-view-options');
      controls.append(...target.childNodes,rangeBar);
      target.classList.add('hs-view-layout');
      view.classList.add('hs-view-plot');
      target.append(controls,view);
      info(controls,data);
      update(initial);
    }else{target.append(rangeBar,view);update(initial);info(target,data)}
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
    if(node.dataset.view==='timing'&&node.closest('#gosPrototype #view-timing'))node.classList.add('hs-gos-timing-layout');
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
    optional.append(el('summary','Optional filters'),selector('Years',[['all','All available years'],['custom','Custom calendar years']],v=>{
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
    if(node.dataset.view==='timing'){
      const candidates=timingAreas(node.dataset.wmu,node.dataset.zone);
      refreshArea=()=>timingComparison(node,target,state,species,candidates,filters);
      controls.append(optional);
      return refreshArea();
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

// Keep the live panel, including its active filters and event listeners.
function installResearchViewer(){
  const panels='details.hs-trophy,details.hs-resident-history,details.hs-pair,details.hs-research-ranking,.hs-pd-bc .hs-pd-history .hs-pd-panel,.cmp-col .cmp-section,.hs-bc-history-card';
  const visuals='svg.hs-timing-chart,svg.hs-research-chart,svg.hs-research-age-chart,.hs-trophy table,.hs-resident-history table,.hs-pair table,.hs-map-research-rank-list,.hs-pd-history svg,.cmp-section:not(.cmp-zone-map-section) > svg,.hs-bc-history-card svg,.hs-trophy .hs-compact-trophy,.hs-resident-history .hs-research-stats';
  let current=null;
  function show(panel,button,title,visual){
    if(current||!panel.isConnected)return;
    const dialog=el('dialog',null,'hs-research-viewer');
    const header=el('header',null,'hs-viewer-header'),close=action('Close ×',dismiss);
    const context=panel.dataset.species||panel.closest('.cmp-col')?.querySelector('.cmp-species')?.textContent;
    const unit=panel.dataset.wmu;
    const placeName=!unit?'':unit==='all'?'All BC':unit.startsWith('r')?'Region '+unit.slice(1):'WMU '+unit;
    const name=[title,context,placeName].filter(Boolean).join(' · ');
    dialog.setAttribute('aria-label',name);
    header.append(el('strong',name),close);
    const content=group('hs-viewer-content');
    dialog.append(header,content);
    const place=group('hs-viewer-place');
    place.style.height=panel.getBoundingClientRect().height+'px';
    const positions=[];
    for(let p=panel.parentElement;p;p=p.parentElement)if(p.scrollHeight>p.clientHeight||p.scrollWidth>p.clientWidth)positions.push([p,p.scrollTop,p.scrollLeft]);
    const scrollY=window.scrollY;
    const parent=panel.parentElement;
    dialog.dataset.view=panel.dataset.view||'research';
    current={dialog,dismiss,place};
    panel.before(place);
    parent.append(dialog);
    content.append(panel);
    dialog.showModal();
    close.focus({preventScroll:true});
    panel.querySelector('.hs-timing-chart')?.resizeTiming?.(true);
    content.scrollTop=0;
    function dismiss(){
      if(current?.dialog!==dialog)return;
      current=null;
      if(dialog.open)dialog.close();
      if(place.isConnected){
        place.replaceWith(panel);
        panel.querySelector('.hs-timing-chart')?.resizeTiming?.(false);
      }
      dialog.remove();
      if(!panel.isConnected)return;
      const back=button.isConnected?button:panel.querySelector('.hs-expand');
      back?.focus({preventScroll:true});
      for(const [p,y,x] of positions){p.scrollTop=y;p.scrollLeft=x}
      if(window.scrollY!==scrollY)window.scrollTo({top:scrollY,behavior:'instant'});
    }
    dialog.addEventListener('cancel',e=>{e.preventDefault();dismiss()});
    dialog.addEventListener('close',dismiss);
    dialog.addEventListener('click',e=>{
      if(e.target===dialog||e.target.closest('[data-research-wmu]'))dismiss();
      else if(panel.matches('.hs-bc-history-card,.cmp-section'))e.stopPropagation();
    });
  }
  function decorate(visual){
    const panel=visual.closest(panels);
    if(!panel||panel.closest('[data-province="AB"],[data-hs-province="AB"],.hs-pd-ab'))return;
    if(visual.closest('.hs-expand'))return;
    const title=(panel.querySelector(':scope > summary,.hs-pd-h,.cmp-section-label,.hs-v4-chart-title')?.textContent||'Research').trim();
    const timing=visual.matches('.hs-timing-chart');
    if(timing)panel.querySelector(':scope > .hs-expand')?.remove();
    const container=timing?visual.closest('.hs-timing-hero'):panel;
    if(!container||container.querySelector(':scope > .hs-expand'))return;
    if(!timing&&panel.dataset.view==='timing'&&panel.querySelector('.hs-timing-chart'))return;
    const b=action('',()=>show(panel,b,title,visual));
    b.innerHTML='<svg width="16" height="16" aria-hidden="true" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M3 8V3h5m4 0h5v5m0 4v5h-5m-4 0H3v-5"/></svg><span>Expand</span>';
    b.className='hs-expand';
    b.setAttribute('aria-label','Expand '+title);
    b.setAttribute('aria-haspopup','dialog');
    b.addEventListener('click',e=>e.stopPropagation());
    if(timing)container.prepend(b);
    else if(panel.matches('details'))panel.querySelector('summary')?.after(b);
    else panel.append(b);
  }
  function scan(node){
    if(node.nodeType!==1||node.closest('.hs-expand')||node.matches('path,circle,rect,line,polygon,text,title,option'))return;
    if(node.matches(visuals))decorate(node);
    if(node.childElementCount)node.querySelectorAll(visuals).forEach(decorate);
  }
  const observer=new MutationObserver(changes=>{
    if(current&&(!current.place.isConnected||!current.dialog.isConnected))current.dismiss();
    for(const change of changes)for(const node of change.addedNodes)scan(node);
  });
  observer.observe(document.body,{childList:true,subtree:true});
  scan(document.body);
  window.addEventListener('keydown',e=>{
    if(current&&e.key==='Escape'){e.preventDefault();e.stopImmediatePropagation();current.dismiss()}
  },true);
  window.addEventListener('pagehide',()=>current?.dismiss());
  window.addEventListener('popstate',()=>current?.dismiss());
}
if(typeof MutationObserver!=='undefined'&&document.body&&typeof HTMLDialogElement!=='undefined')installResearchViewer();


  window.HSTrophyData={markup,bcMarkup,mountAB,setZone,preferredMetric,metricValue,getSummary,reportingAreas,bestReport,timingAreas,timingDefault,seasonCalendar,seasonTimingLayout,seasonLanes};
})();
