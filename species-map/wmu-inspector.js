(() => {
  'use strict';
  const $=id=>document.getElementById(id), card=$('hs-unified-wmu'),content=$('hs-unified-content');
  if(!card||!content)return;
  const H=()=>window.HUNTSMART_HARVEST_RESEARCH,T=()=>window.HUNTSMART_TROPHY_RESEARCH;
  const labels={success:'Hunter success %',harvest:'Harvest / year',total:'Total harvest',hunters:'Hunters / year',density:'Hunters / 100 km²',effort:'Days / harvest'};
  const names={moose:'Moose',elk:'Rocky Mountain Elk',roosevelt_elk:'Roosevelt Elk',mule_deer:'Mule Deer',white_tailed_deer:'White-tailed Deer',wild_sheep:'Wild Sheep',mountain_goat:'Mountain Goat',caribou:'Caribou',black_bear:'Black Bear',bighorn_sheep:'Bighorn Sheep'};
  const regions={1:'Vancouver Island',2:'Lower Mainland',3:'Thompson',4:'Kootenay',5:'Cariboo',6:'Skeena',7:'Omineca / Peace',8:'Okanagan'};
  const tabs=[['harvest','Harvest'],['trophy','Trophy'],['leh','LEH / GOS']];
  let current=null,activeTab='harvest',serial=0,lehView=null,historyRange='latest',zoneChoice=null;
  const surveyZoneCache=new Map();
  const fmt=(v,d=1)=>Number.isFinite(v)?v.toLocaleString(undefined,{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
  // Presentation only. Preserve estimates, proportions, ratios and chart coordinates.
  const count=v=>!Number.isFinite(v)?'—':v===0?'0':v>0&&v<0.5?'<1':(Number.isInteger(v)?'':'≈ ')+fmt(Math.round(v),0);
  const lehSource='https://catalogue.data.gov.bc.ca/dataset/limited-entry-hunting-survey-estimates-1984-to-2023';
  const lehMethod='LEH survey estimates, rounded for display; calculations use unrounded values. Hunter participations are not unique hunters. Some hunt areas span multiple WMUs; figures refer to the source reporting area. GOS-only estimates are unavailable; independent resident and LEH surveys cannot be subtracted. Missing estimates are not zero.';
  function node(tag,cls,txt){const e=document.createElement(tag);if(cls)e.className=cls;if(txt!==undefined)e.textContent=txt;return e;}
  function button(txt,fn,pressed){const e=node('button','',txt);e.type='button';if(pressed!==undefined)e.setAttribute('aria-pressed',String(pressed));e.addEventListener('click',fn);return e;}
  function context(txt){return node('div','hs-u-context',txt);}
  function stat(label,value,fn,selected){const el=node(fn?'button':'div','hs-u-stat');if(fn){el.type='button';el.addEventListener('click',fn);el.setAttribute('aria-pressed',String(selected));}el.append(node('strong','',value),node('span','',label));return el;}
  function line(label,value){const el=node('div','hs-u-line');el.append(node('span','',label),node('strong','',value));return el;}
  function select(options,value,fn,label){const e=node('select','hs-u-select');e.setAttribute('aria-label',label);for(const [v,l] of options)e.append(new Option(l,v));e.value=value;e.addEventListener('change',()=>fn(e.value));return e;}
  function source(text,url,note){const details=node('details','hs-u-source'),sum=node('summary','','Source & methodology');details.append(sum,context(note));const a=node('a','',text);a.href=url;a.target='_blank';a.rel='noopener noreferrer';details.append(a);return details;}
  function chart(rows,label,percent=false,counts=false){
    const finite=rows.filter(r=>Number.isFinite(r[1]));if(!finite.length)return context('No comparable annual data.');
    const ns='http://www.w3.org/2000/svg',el=(tag,attrs,txt)=>{const e=document.createElementNS(ns,tag);for(const [k,v] of Object.entries(attrs))e.setAttribute(k,v);if(txt!==undefined)e.textContent=txt;return e;};
    const root=node('div','hs-u-chart');root.append(node('div','hs-u-chart-title',label));
    const svg=el('svg',{viewBox:'0 0 300 108',role:'img','aria-label':label});
    const min=rows[0][0],max=rows.at(-1)[0],top=Math.max(1,...finite.map(r=>r[1])),x=yr=>35+(max===min?.5:(yr-min)/(max-min))*251,y=v=>84-v/top*66;
    for(let i=0;i<3;i++){const v=top*i/2;svg.append(el('line',{x1:35,x2:286,y1:y(v),y2:y(v),class:'hs-trend-grid'}),el('text',{x:30,y:y(v)+3,'text-anchor':'end',class:'hs-trend-axis'},fmt(v,v<10?1:0)+(percent?'%':'')));}
    let previous=null;
    for(const [yr,val] of rows){if(!Number.isFinite(val)){previous=null;continue;}if(previous&&previous[0]===yr-1)svg.append(el('line',{x1:x(previous[0]),y1:y(previous[1]),x2:x(yr),y2:y(val),class:'hs-trend-success-line'}));const dot=el('circle',{cx:x(yr),cy:y(val),r:3,fill:'#83c49a'});dot.append(el('title',{},yr+': '+(counts?count(val):fmt(val))+(percent?'%':'')));svg.append(dot);previous=[yr,val];}
    for(const yr of [...new Set([min,max])])svg.append(el('text',{x:x(yr),y:102,'text-anchor':'middle',class:'hs-trend-axis'},yr));
    root.append(svg);return root;
  }
  function alive(g){return g===serial&&current&&!card.hidden;}
  function refresh(){if(current)void render();}
  function header(){
    $('hs-unified-title').textContent='WMU '+current.id;
    $('hs-unified-species').textContent=names[current.species]||current.species.replaceAll('_',' ');
    $('hs-unified-region').textContent=current.province==='bc'?regions[current.id[0]]||'British Columbia':'Alberta';
    $('hs-unified-tabs').replaceChildren(...tabs.map(([id,label])=>{const b=button(label,()=>{activeTab=id;refresh();},activeTab===id);b.dataset.tab=id;b.disabled=current.province==='ab'&&id!=='trophy';return b;}));
  }
  async function harvest(g,q){
    const d=await H().get(q.id,q.species);if(!alive(g))return;
    if(!d){content.replaceChildren(context('No comparable resident harvest series available.'));return;}
    const years=d.years,latest=d.available.at(-1),shortcuts=node('div','hs-u-periods');
    const change=v=>{H().setPeriod(v);refresh();};
    for(const [v,l] of [['current',String(latest||'Latest')],['average','5Y'],['ten','10Y'],['all','All']])shortcuts.append(button(l,()=>change(v),d.period===v));
    shortcuts.append(select([['','Years'],...d.available.slice().reverse().map(y=>[String(y),String(y)])],/^\d{4}$/.test(d.period)?d.period:'',v=>{if(v)change(Number(v)===latest?'current':v);},'Harvest reporting year'));
    const summary=node('div','hs-u-grid'),single=years.length===1;
    const value=k=>k==='harvest'||k==='hunters'?count(d.values[k]):fmt(d.values[k])+(k==='success'&&Number.isFinite(d.values[k])?'%':'');
    for(const k of ['success','harvest','hunters','effort'])summary.append(stat(single&&k==='harvest'?'Harvest':single&&k==='hunters'?'Hunters':labels[k],value(k),()=>{H().setMetric(k);refresh();},d.metric===k));
    const yLabel=years.length?years[0]+(years.length>1?'–'+years.at(-1):''):'No reporting years';
    const key={success:'rate',harvest:'harvest',total:'harvest',hunters:'hunters',density:'density',effort:'effort'}[d.metric]||'rate';
    const title=d.metric==='total'?'Harvest by year':labels[d.metric]+' by year';
    const elements=[shortcuts,context(yLabel+' · '+d.reported+'/'+years.length+' years reported'),summary,line('Total harvest',count(d.values.total))];
    if(d.metric==='density')elements.push(line('Annual hunters / 100 km²',fmt(d.values.density)));
    elements.push(chart(d.records.map(r=>[r.year,r[key]]),title,key==='rate',key==='harvest'||key==='hunters'));
    if(d.small)elements.push(context('Small or incomplete sample; interpret success with caution.'));
    elements.push(source('Government of BC harvest statistics','https://catalogue.data.gov.bc.ca/dataset/big-game-harvest-statistics-1976-to-2024',d.caveat+' Historical data use current WMU boundaries. Averages use reported years; missing values are not zero. Success is a harvest/hunter ratio only where comparable. Density uses mapped area.'));
    content.replaceChildren(...elements);
  }
  async function trophy(g,q){
    const d=await T().get(q.species,q.province);if(!alive(g))return;
    if(!d){content.replaceChildren(context('No trophy measurements available for this species.'));return;}
    const field=d.field,metric=d.metrics[field],all=metric.years,latest=all.at(-1),ys=d.range==='all'?all:d.range==='5'||d.range==='10'?all.filter(y=>y>=latest-Number(d.range)+1):all.filter(y=>String(y)===d.range);
    const picker=select(Object.entries(d.metrics).map(([k,v])=>[k,v.label.replace(/^Average /,'')]),field,v=>{T().setMetric(v);refresh();},'Trophy measurement');
    const rows=ys.map(y=>[y,metric.units[q.id]?.[y]]).filter(r=>r[1]),n=rows.reduce((a,r)=>a+r[1][0],0),mean=n?rows.reduce((a,r)=>a+r[1][1],0)/n:null;
    const perSide=/elk/i.test(d.species)&&field==='combinedAntlerPoints';
    const unit=metric.unit==='in'?'″':metric.unit==='years'?' yr':perSide?' pts':'',show=v=>fmt(v)+(Number.isFinite(v)?unit:'');
    const yLabel=rows.length?rows[0][0]+(rows.length>1?'–'+rows.at(-1)[0][0]:''):'No measured years';
    const top=node('div','hs-u-trophy-summary');top.append(node('span','',metric.label),node('strong','',show(mean)));if(perSide&&Number.isFinite(mean))top.append(context(fmt(mean*2)+' total points · both antlers'));
    const percentiles=node('div','hs-u-grid');percentiles.append(stat('Median','—'),stat('90th percentile','—'));top.append(percentiles);
    const note=context(n<5&&n>0?'Very small sample — interpret with caution.':n<20&&n>0?'Small sample — interpret with caution.':'Measured males; inspection sample, not population estimates.');
    const elements=[picker,context(yLabel+' · '+n.toLocaleString()+' measurements'),top];
    if(n)elements.push(chart(rows.map(([y,[n,sum]])=>[y,sum/n]),metric.label+' by year'));
    elements.push(note,source('Inspection source',d.province==='AB'?'https://www.alberta.ca/bighorn-sheep-management':'https://catalogue.data.gov.bc.ca/dataset/compulsory-inspection-data-1900-to-2023-24','Compulsory inspection or registration data. Age and size refer to measured males. Median and upper percentiles use the same selected period; 90th percentile requires at least 50 measurements.'));
    content.replaceChildren(...elements);
    if(!n)return;
    try{
      const r=await fetch('/.netlify/functions/trophy-data',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({province:d.province,species:d.species,wmu:q.id,sex:'male',window:'custom',from:ys[0],to:ys.at(-1)})});
      if(!r.ok)throw Error('Summary unavailable');
      const data=await r.json(),m=data.metrics?.find(x=>x.key===field);
      if(!alive(g))return;
      if(data.inferredRegistrations>0)note.textContent+=' Includes records classified by geography; individual taxonomy is not confirmed.';
      if(m&&m.n===n){const scale=perSide?.5:m.unit==='cm'&&metric.unit==='in'?1/2.54:1,convert=v=>Number.isFinite(v)?v*scale:null;percentiles.replaceChildren(stat('Median',show(convert(m.p50))),stat('90th percentile',show(convert(m.p90))));}
    }catch{if(alive(g))note.textContent+=' Detailed percentiles unavailable.';}
  }
  function rangePicker(years){
    const latest=years.at(-1);
    const el=node('div','hs-u-periods');
    for(const [v,l] of [['latest',String(latest||'Latest')],['5','5Y'],['10','10Y'],['all','All']])el.append(button(l,()=>{historyRange=v;refresh();},historyRange===v));
    el.append(select([['','Years'],...years.slice().reverse().map(y=>[String(y),String(y)])],years.includes(Number(historyRange))?historyRange:'',v=>{if(v){historyRange=v;refresh();}},'Historical reporting year'));
    return el;
  }
  function filterYears(years){
    const latest=years.at(-1);
    if(historyRange==='all')return years;
    if(historyRange==='latest')return years.slice(-1);
    if(['5','10'].includes(historyRange))return years.filter(y=>y>=latest-Number(historyRange)+1);
    return years.includes(Number(historyRange))?[Number(historyRange)]:years;
  }
  function span(ys){return ys.length?String(ys[0])+(ys.length>1?'–'+ys.at(-1):''):'No dated records';}
  function fallbackSurvey(history){
    if(!history?.length)return null;
    return {unlisted:Object.fromEntries(history.map(r=>[r.year,[r.kills,r.hunters,1,Number.isFinite(r.kills)?0:1,Number.isFinite(r.hunters)?0:1]]))};
  }
  const zoneColors=['#679b73','#c7b56c','#719db8','#d08e54','#ad83b1','#91b5ac','#b97676','#8794a0','#8a9a57','#c08caa','#91adce','#b4a28a'];
  const geometryCache=new Map(),geometryIndexCache=new Map();
  let zoneLayer=null,zoneMarkers=[],zoneOverlayKey=null,zoneSelection=null,zoneStyleColors=new Map(),zoneFitKey=null;
  const zoneFocusActive=()=>!!zoneLayer;
  function refreshBaseMap(){H()?.refreshMapStyle?.();T()?.refreshMapStyle?.();}
  function clearZoneOverlay(){
    const had=!!zoneLayer;
    if(zoneLayer)zoneLayer.setMap(null);
    for(const m of zoneMarkers)m.setMap(null);
    zoneLayer=null;zoneMarkers=[];zoneOverlayKey=null;zoneSelection=null;zoneFitKey=null;
    document.body.classList.remove('hs-zone-research-active');
    if(had)refreshBaseMap();
  }
  async function zoneGeometry(q){
    const c=window.HUNTSMART_BC_HARVEST_CODES?.[q.species];
    if(q.province!=='bc'||!['MOOS','ELK','SHEE','GOAT','CARI','DEMU','DEWT'].includes(c))return null;
    const sp=c.toLowerCase(),k=sp+'/'+q.id;
    if(!geometryIndexCache.has(sp)){
      const r=await fetch('/species-map/data/zone-research-boundaries/'+sp+'/index.json?v=20261208-audited-areas');
      if(!r.ok)throw Error('Current zone index unavailable');
      const d=await r.json();
      if(!Array.isArray(d.wmus))throw Error('Invalid zone index');
      geometryIndexCache.set(sp,new Set(d.wmus));
    }
    if(!geometryIndexCache.get(sp).has(q.id))return null;
    if(!geometryCache.has(k)){
      const r=await fetch('/species-map/data/zone-research-boundaries/'+k+'.json?v=20261208-audited-areas');
      if(!r.ok)throw Error('Current zone geometry unavailable');
      const d=await r.json();
      if(d.type!=='FeatureCollection'||!Array.isArray(d.features))throw Error('Invalid zone geometry');
      geometryCache.set(k,d);
    }
    return geometryCache.get(k);
  }
  function setZoneSelection(name){
    zoneChoice=name;zoneSelection=name;
    if(zoneLayer)zoneLayer.setStyle(zoneFeatureStyle);
    refresh();
  }
  function zoneFeatureStyle(f){
    const name=f.getProperty('area'),selected=name===zoneSelection;
    const opacity=Math.max(0,Math.min(1,Number($('layer-opacity')?.value||100)/100));
    return {fillColor:zoneStyleColors.get(name)||'#63716a',fillOpacity:(selected?.78:.50)*opacity,
      strokeColor:selected?'#fff':'#e0e7dc',strokeOpacity:selected?1:.85,strokeWeight:selected?3:1.4,zIndex:selected?45:40,clickable:true};
  }
  function syncZoneOverlay(q,geometry,areas,chosen,colors){
    const map=H()?.getMap?.()||T()?.getMap?.();
    const names=new Set(areas.map(z=>z.name));
    const features=(geometry?.features||[]).filter(f=>names.has(f.properties.area));
    if(!map||!features.length){clearZoneOverlay();return 0;}
    const key=q.species+'|'+q.id+'|'+features.map(f=>f.id).sort().join(',');
    zoneStyleColors=colors;zoneSelection=chosen?.name||null;
    if(zoneOverlayKey!==key){
      const fitKey=q.species+'|'+q.id;
      const fit=zoneFitKey!==fitKey;
      if(zoneLayer)zoneLayer.setMap(null);
      for(const m of zoneMarkers)m.setMap(null);
      zoneMarkers=[];
      zoneLayer=new google.maps.Data({map});
      zoneLayer.addGeoJson({type:'FeatureCollection',features});
      zoneLayer.addListener('click',e=>setZoneSelection(e.feature.getProperty('area')));
      zoneOverlayKey=key;
      const bounds=new google.maps.LatLngBounds();
      zoneLayer.forEach(f=>f.getGeometry().forEachLatLng(p=>bounds.extend(p)));
      for(const f of features){
        const [lng,lat]=f.properties.labelPoint;
        const marker=new google.maps.Marker({map,position:{lat,lng},title:f.id,optimized:false,zIndex:100,
          icon:{path:google.maps.SymbolPath.CIRCLE,scale:0,fillOpacity:0,strokeOpacity:0},
          label:{text:f.properties.wmus?.length>1||!f.properties.letter?f.id:f.properties.letter,color:'#ffffff',fontSize:'14px',fontWeight:'700',className:'hs-zone-map-label'}});
        marker.addListener('click',()=>setZoneSelection(f.id));zoneMarkers.push(marker);
      }
      document.body.classList.add('hs-zone-research-active');refreshBaseMap();
      if(fit&&!bounds.isEmpty()){
        const mobile=innerWidth<=768;
        map.fitBounds(bounds,mobile?{top:185,left:24,right:24,bottom:Math.min(360,Math.round(innerHeight*.43))}:{top:70,left:65,right:card.offsetWidth+55,bottom:65});
      }
      zoneFitKey=fitKey;
    }
    zoneLayer.setStyle(zoneFeatureStyle);
    return features.length;
  }
  $('layer-opacity')?.addEventListener('input',()=>zoneLayer?.setStyle(zoneFeatureStyle));
  async function surveyZones(q){
    const c=window.HUNTSMART_BC_HARVEST_CODES?.[q.species];
    if(q.province!=='bc'||!['MOOS','ELK','SHEE','GOAT','CARI','DEMU','DEWT'].includes(c))return null;
    if(!surveyZoneCache.has(c)){
      const r=await fetch('/species-map/data/leh-zone-survey/'+c.toLowerCase()+'.json?v=20261206-survey-zones');
      if(!r.ok)throw Error('LEH hunt-area survey unavailable');
      const data=await r.json();if(data.version!==1||!data.units)throw Error('Invalid LEH survey summary');
      surveyZoneCache.set(c,data);
    }
    return surveyZoneCache.get(c).units[q.id]||null;
  }
  function zoneResearchSurvey(q,local,geometry){
    const c=window.HUNTSMART_BC_HARVEST_CODES?.[q.species];
    const merged={...(local||{})};
    for(const f of geometry?.features||[]){
      const p=f.properties,area=p.area;
      // Unlettered and whole-WMU records remain unlisted in the historical survey.
      // Do not allocate those estimates to a current polygon.
      if(!Object.hasOwn(merged,area))merged[area]=p.letter?(surveyZoneCache.get(c)?.units?.[p.reportingWmu]?.[area]||{}):{};
    }
    return merged;
  }
  function reportedSum(rows,idx){
    const vals=rows.map(r=>r[idx]).filter(Number.isFinite);
    return vals.length?vals.reduce((a,b)=>a+b,0):null;
  }
  function surveyYears(d){return [...new Set(Object.values(d||{}).flatMap(r=>Object.keys(r).map(Number)))].sort((a,b)=>a-b);}
  function surveyAggregate(d,ys){
    const rows=Object.values(d||{}).flatMap(r=>ys.map(y=>r[y]).filter(Boolean));
    return {kills:reportedSum(rows,0),hunters:reportedSum(rows,1),n:rows.reduce((a,r)=>a+r[2],0),missing:rows.reduce((a,r)=>a+r[3],0),missingHunters:rows.reduce((a,r)=>a+r[4],0)};
  }
  function surveyRatio(a){
    return Number.isFinite(a.kills)&&a.hunters>0&&!a.missing&&!a.missingHunters?fmt(100*a.kills/a.hunters)+'%':'—';
  }
  function surveyCoverage(a){
    return a.missing||a.missingHunters?context('Partial estimates · '+[a.missing?a.missing+' missing harvest':null,a.missingHunters?a.missingHunters+' missing hunters':null].filter(Boolean).join(' · ')):null;
  }
  function surveyHistory(d,history){
    d=d||fallbackSurvey(history);
    if(!d)return [context('No LEH survey estimates for this WMU.'),source('BC LEH survey estimates',lehSource,lehMethod)];
    const years=surveyYears(d),ys=filterYears(years),a=surveyAggregate(d,ys);
    const byYear=ys.map(y=>[y,surveyAggregate(d,[y])]);
    const reported=byYear.filter(([y,r])=>Number.isFinite(r.kills)).length,hYears=byYear.filter(([y,r])=>Number.isFinite(r.hunters)).length;
    const grid=node('div','hs-u-grid');
    grid.append(stat(ys.length===1?'Estimated LEH harvest':'Harvest / year',count(reported?a.kills/reported:null)),stat(ys.length===1?'Hunter participations':'Participations / year',count(hYears?a.hunters/hYears:null)),stat('Total estimated harvest',count(a.kills)),stat('Years with harvest estimates',fmt(reported,0)));
    return [rangePicker(years),context(span(ys)+' · LEH survey estimates'),grid,chart(byYear.map(([y,r])=>[y,r.kills]),'Estimated LEH harvest by year',false,true),surveyCoverage(a),source('BC LEH survey estimates',lehSource,lehMethod)].filter(Boolean);
  }
  function lehOverview(d,history){
    d=d||fallbackSurvey(history);
    if(!d)return [context('No LEH survey estimates for this WMU.'),source('BC LEH survey estimates',lehSource,lehMethod)];
    const years=surveyYears(d),ys=filterYears(years);
    const a=surveyAggregate(d,ys),end=ys.at(-1),recent=years.filter(y=>y>=end-9&&y<=end);
    const trend=recent.map(y=>[y,surveyAggregate(d,[y]).kills]);
    const reported=trend.filter(([y,k])=>Number.isFinite(k));
    const average=reported.length?reported.reduce((sum,[y,k])=>sum+k,0)/reported.length:null;
    const grid=node('div','hs-u-grid');
    grid.append(stat('Estimated LEH harvest',count(a.kills)),stat('Hunter participations',count(a.hunters)),stat('Harvest / participation',surveyRatio(a)),stat('10Y harvest / year',count(average)));
    const coverage=reported.length?context((end-9)+'–'+end+' · '+reported.length+'/10 years reported') : null;
    return [rangePicker(years),context(span(ys)+' · LEH survey estimates'),grid,surveyCoverage(a),coverage,chart(trend,'Recent LEH harvest',false,true),source('BC LEH survey estimates',lehSource,lehMethod+' The 10-year average uses years with reported estimates ending in the selected period. Partial annual estimates may be included; ratios require complete hunter and harvest estimates.')].filter(Boolean);
  }
  function surveyZoneView(d,q,geometry){
    const years=surveyYears(d),ys=filterYears(years);
    const currentAreas=new Map((geometry?.features||[]).map(f=>[f.id,f.properties]));
    const areas=Object.entries(d||{}).filter(([k])=>k!=='unlisted'&&k!=='ambiguous').map(([name,r])=>({name,r,...surveyAggregate({[name]:r},ys)})).filter(z=>z.n>0||currentAreas.has(z.name)).sort((a,b)=>(b.kills??-1)-(a.kills??-1)||a.name.localeCompare(b.name));
    const all=surveyAggregate(d,ys),unlisted=surveyAggregate({unlisted:d?.unlisted||{},ambiguous:d?.ambiguous||{}},ys);
    const positive=areas.filter(z=>z.kills>0),matched=positive.reduce((a,z)=>a+z.kills,0),chosen=areas.find(z=>z.name===zoneChoice)||areas[0];
    const colors=new Map(Object.keys(d||{}).filter(k=>k!=='unlisted'&&k!=='ambiguous').sort().map((k,i)=>[k,zoneColors[i%zoneColors.length]]));
    if(chosen)zoneChoice=chosen.name;
    const mapped=syncZoneOverlay(q,geometry,areas,chosen,colors);

    const elements=[...(years.length?[rangePicker(years)]:[]),context(span(ys)+' · Estimated LEH harvest by reported hunt area'),line('Unlisted harvest (no zone)',count(unlisted.kills??(unlisted.n||!all.n?null:0)))];
    if([...currentAreas.values()].some(p=>p.wmus.length>1))elements.push(context('Shared areas: totals cover the full hunt area.'));
    if(!all.n)elements.push(context('Current hunt areas · no survey estimates.'));

    if(all.missing)elements.push(context(all.missing+' of '+all.n+' rows missing harvest estimates.'));
    if(!areas.length)return [...elements,context('No zone-coded survey rows in this period.')];
    elements.push(context(mapped+' of '+areas.length+' areas mapped · 2026/27 boundaries'));
    if(areas.length>1&&matched>0){
      const ns='http://www.w3.org/2000/svg',svg=document.createElementNS(ns,'svg');svg.setAttribute('viewBox','0 0 146 146');svg.setAttribute('class','hs-u-donut');svg.setAttribute('role','img');svg.setAttribute('aria-label','Share of reported estimated harvest by listed hunt area');
      const circumference=2*Math.PI*52;let offset=0;
      areas.forEach((z,i)=>{if(!(z.kills>0))return;const circle=document.createElementNS(ns,'circle');for(const [k,v] of Object.entries({cx:73,cy:73,r:52,fill:'none',stroke:colors.get(z.name),'stroke-width':chosen===z?23:18,'stroke-dasharray':z.kills/matched*circumference+' '+(1-z.kills/matched)*circumference,'stroke-dashoffset':-offset,transform:'rotate(-90 73 73)'}))circle.setAttribute(k,v);offset+=z.kills/matched*circumference;svg.append(circle);});
      for(const [y,txt,size] of [[73,count(matched),22],[87,'Est. harvest',10]]){const t=document.createElementNS(ns,'text');t.setAttribute('x','73');t.setAttribute('y',y);t.setAttribute('text-anchor','middle');t.setAttribute('font-size',size);t.setAttribute('fill','#e7f0e8');t.textContent=txt;svg.append(t);}
      const legend=node('div','hs-u-zone-legend');areas.forEach((z,i)=>{const b=button('',()=>setZoneSelection(z.name),chosen===z);b.className='hs-u-zone-row';const dot=node('i');dot.style.background=colors.get(z.name);b.append(dot,node('span','',z.name),node('strong','',count(z.kills)),node('span','hs-u-zone-share',Number.isFinite(z.kills)?fmt(100*z.kills/matched)+'%':'—'));legend.append(b);});
      const layout=node('div','hs-u-zone-layout');layout.append(svg,legend);elements.push(layout);
    }else if(areas.length>1){
      const list=node('div','hs-u-zone-legend');for(const z of areas){const b=button('',()=>setZoneSelection(z.name),chosen===z);b.className='hs-u-zone-row';const dot=node('i');dot.style.background=colors.get(z.name);b.append(dot,node('span','',z.name),node('strong','',count(z.kills)),node('span','hs-u-zone-share','—'));list.append(b);}elements.push(list);
    }
    if(chosen){
      elements.push(line('Selected hunt area',chosen.name));
      const props=currentAreas.get(chosen.name);
      if(props?.wmus.length>1)elements.push(context('Full hunt area · WMUs '+props.wmus.join(', ')));
      if(!props)elements.push(context('Historical area only · current boundary unavailable.'));
      if(props?.boundaryKind==='wmu-context')elements.push(context('Whole-WMU hunt · no separate official zone polygon.'));
      if(props&&!props.letter)elements.push(context('Unlettered hunt area · survey totals remain unlisted, not attributed to this boundary.'));
      if(!chosen.n)elements.push(context('No survey records for this hunt area in the selected period.'));
      const grid=node('div','hs-u-grid');grid.append(stat(chosen.name+' · est. harvest',count(chosen.kills)),stat('Hunter participations',count(chosen.hunters)));
      grid.append(stat('Harvest / participation',surveyRatio(chosen)),stat('Reporting years',fmt(ys.filter(y=>chosen.r[y]&&Number.isFinite(chosen.r[y][0])).length,0)));
      elements.push(grid,chart(ys.map(y=>[y,chosen.r[y]?.[0]??null]),chosen.name+' · estimated harvest by year',false,true));
    }
    elements.push(source('BC LEH survey estimates',lehSource,lehMethod+' Shares use reported estimates for listed zones only; unlisted harvest includes whole-WMU hunts and unidentified zone codes. Current boundaries are not verified historical boundaries. Shared areas must not be summed across WMUs.'));
    return elements;
  }
  async function leh(g,q){
    const result=await Promise.allSettled([H().lehHistory(q.id,q.species),surveyZones(q),zoneGeometry(q)]);
    if(!alive(g))return;
    const [history,survey,geometry]=result.map(x=>x.status==='fulfilled'?x.value:null);
    const zoneSurvey=zoneResearchSurvey(q,survey,geometry);
    const views=[['overview','Overview'],['history','LEH history']];
    if(Object.keys(zoneSurvey).some(k=>k!=='unlisted'&&k!=='ambiguous'))views.push(['zones','Zones']);
    if(!lehView||!views.some(v=>v[0]===lehView)){lehView='overview';historyRange='latest';}
    const nav=node('div','hs-u-leh-views');nav.style.gridTemplateColumns='repeat('+views.length+',minmax(0,1fr))';
    for(const [id,label] of views)nav.append(button(label,()=>{lehView=id;historyRange=id==='overview'?'latest':'all';refresh();},lehView===id));
    if(lehView!=='zones')clearZoneOverlay();
    const body=lehView==='history'?surveyHistory(survey,history):lehView==='zones'?surveyZoneView(zoneSurvey,q,geometry):lehOverview(survey,history);
    content.replaceChildren(nav,...body);
    if(result.some(x=>x.status==='rejected'))content.append(context('Some source data could not be loaded.'));
  }
  async function render(){const g=++serial,q={...current};if(activeTab!=='leh'||lehView!=='zones')clearZoneOverlay();header();content.replaceChildren(context('Loading research…'));try{if(activeTab==='harvest')await harvest(g,q);else if(activeTab==='trophy')await trophy(g,q);else await leh(g,q);}catch(e){if(alive(g))content.replaceChildren(context('Research data unavailable. Try again.'),button('Retry',refresh));}}
  function open(origin,id,species,province){
    if(!id)return;
    const changed=!current||current.origin!==origin||current.species!==species||current.province!==province;
    if(current&&(changed||current.id!==id))clearZoneOverlay();
    if(changed){activeTab=origin;lehView=null;historyRange="latest";zoneChoice=null;}
    current={origin,id,species,province};card.hidden=false;refresh();
  }
  function clear(origin){if(!current||origin&&current.origin!==origin)return;clearZoneOverlay();current=null;serial++;card.hidden=true;content.replaceChildren();}
  $('hs-unified-close').addEventListener('click',()=>{const origin=current?.origin;clear();$(origin==='trophy'?'hs-trophy-close':'hs-wmu-close')?.click();});
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!card.hidden)$('hs-unified-close').click();});
  window.HUNTSMART_WMU_INSPECTOR={open,clear,refresh,zoneFocusActive,zoneState:()=>({active:!!zoneLayer,key:zoneOverlayKey,selected:zoneSelection,count:zoneMarkers.length})};
  document.body.classList.add('hs-unified-inspector-ready');
})();
