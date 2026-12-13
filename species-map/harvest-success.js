(() => {
  'use strict';
  // BC Government WMU 2020-24 figures, not third-party estimates. Parent-species
  // records cannot be interpreted as subspecies-specific, GOS or trophy odds.
  const elkPolicy = window.HUNTSMART_ELK_POLICY;
  if (!elkPolicy?.isElk || !elkPolicy?.excludesFromSuccess) throw Error('Elk species policy unavailable');
  const BC_GOVERNMENT_HARVEST_DATA='https://catalogue.data.gov.bc.ca/dataset/big-game-harvest-statistics-1976-to-2024';
  const OFFICIAL_SOURCE='/species-map/data/verified/bc-official-harvest-wmu-2020-2024.json?v=validated-20261119';
  // Read only the selected government's species category instead of downloading
  // the entire ~916 KB provincial archive whenever Success is opened.
  const HISTORY_SOURCE=code=>'/species-map/data/verified/harvest-history-'+code.toLowerCase()+'.json?v=research-20261206';
  const SOURCE_SHA='e433ed8fc5a9af0db38b190ee068cb48495d9a4a201613c86db13d63a3ade45e';

  // Explicit WILD compulsory inspections are evidence of kills, not a hunter-success denominator.
  const INSPECTION_SOURCE='/species-map/data/bc-recorded-harvests.json?v=roosevelt-audit-20261119b';
  const INSPECTION_SHA='7b2c0eda9da6ac11baeda2989852d4746703ca85893fd320f2e07b9ddbc20514';
  const INSPECTION_YEARS=new Set(['2022/23','2023/24','2024/25']);
  const INSPECTION_SUBTYPES=Object.freeze({
    elk:['Rocky Mountain'],rocky_elk_kootenay:['Rocky Mountain'],roosevelt_elk:['Roosevelt'],
    bighorn_sheep:['California Bighorn','Rocky Mtn Bighorn'],
    rocky_bighorn_kootenay:['Rocky Mtn Bighorn'],
    california_bighorn_boundary:['California Bighorn'],
    thinhorn_sheep:['Dall Sheep','Stone Sheep'],
    dall_tatshenshini:['Dall Sheep'],stone_sheep:['Stone Sheep']
  });
  const UNRESOLVED_SUBTYPES=new Set([
    'northwestern_moose_ne','alaskan_moose_nw','shiras_moose_flathead',
    'caribou_northern','caribou_mountain','caribou_boreal',
    'nw_whitetail_kootenay','dakota_whitetail_peace','grizzly_bear'
  ]);
  let inspectionCounts=null,inspectionUnits=null,pendingInspections=null;
  async function loadInspections(){
    if(inspectionCounts)return;
    if(!pendingInspections)pendingInspections=fetch(INSPECTION_SOURCE)
      .then(r=>{if(!r.ok)throw Error('Inspection records unavailable');return r.json();})
      .then(data=>{
        if(data?.meta?.publisher!=='Government of British Columbia'||
          data?.meta?.sha256!==INSPECTION_SHA||!Array.isArray(data.rows))
          throw Error('Inspection source failed integrity checks');
        const counts=new Map(),units=new Set();
        const add=(k,n)=>counts.set(k,(counts.get(k)||0)+n);
        for(const row of data.rows){
          if(!Array.isArray(row)||row.length!==6)throw Error('Malformed inspection row');
          const [species,subtype,wmu,year,mode,n]=row;
          if(!INSPECTION_YEARS.has(year))continue;
          if(typeof species!=='string'||typeof subtype!=='string'||
            !/^[1-8]-[1-9][0-9]?$/.test(wmu)||!['gos','leh'].includes(mode)||
            !Number.isInteger(n)||n<=0)throw Error('Invalid inspection count');
          // Store by licence year: never place modern kills on a historical year.
          add(species+'|*|'+wmu+'|'+year,n);
          add(species+'|'+subtype+'|'+wmu+'|'+year,n);
          add(species+'|*|'+wmu+'|'+year+'|'+mode,n);
          add(species+'|'+subtype+'|'+wmu+'|'+year+'|'+mode,n);
          units.add(wmu);
        }
        inspectionCounts=counts;inspectionUnits=units;
      }).finally(()=>{pendingInspections=null;});
    return pendingInspections;
  }
  function inspectedSeasons(){
    // Survey reports calendar hunt years; CI reports licence years (e.g. 2024/25).
    // Match on licence-year start, but never treat the two measures as identical.
    const selected=new Set(selectedYears());
    return [...INSPECTION_YEARS].filter(year=>selected.has(Number(year.slice(0,4)))).sort();
  }
  function inspectedPeriodLabel(){
    const years=inspectedSeasons();
    if(!years.length)return '';
    return years.length===1?years[0]:years[0]+'–'+years[years.length-1];
  }
  function recordedKills(id){
    if(key()==='wood_bison')return 0;
    if(!inspectionCounts||!code()||excludedForSpecies(id)||UNRESOLVED_SUBTYPES.has(key()))return 0;
    const subtypes=INSPECTION_SUBTYPES[key()];
    let total=0;
    for(const year of inspectedSeasons()){
      if(!subtypes)total+=inspectionCounts.get(code()+'|*|'+id+'|'+year)||0;
      else for(const name of subtypes)total+=inspectionCounts.get(code()+'|'+name+'|'+id+'|'+year)||0;
    }
    return total;
  }
  function hasEstimatedHarvest(){
    const ids=new Set([...Object.keys(modeArchive()),...Object.keys(rows()||{})]);
    for(const id of ids)if(!excludedForSpecies(id)&&unitStats(id)?.kills>0)return true;
    return false;
  }
  function documentedWithoutRate(){
    if(!inspectionUnits)return 0;
    let total=0;
    for(const id of inspectionUnits)
      if(recordedKills(id)>0&&!unitStats(id)?.reliable)total++;
    return total;
  }
  const SHEEP_AGES='/species-map/data/bc-sheep-age-ci-2022-2025.json?v=20261113f';
  const LEH_SOURCE='/species-map/data/bc-leh-single-wmu-1984-2023.json?v=bison-20261123a';
  const LEH_CATALOGUE='https://catalogue.data.gov.bc.ca/dataset/limited-entry-hunting-survey-estimates-1984-to-2023';
  // One combined-resident Success view. Separate hunt-type records remain
  // available for source auditing, not added to the combined survey rates.
  const huntMode=()=>key()==='wood_bison'?'leh':'combined';
  let lehData=null,pendingLeh=null;
  async function loadLeh(){
    if(lehData)return;
    if(!pendingLeh)pendingLeh=fetch(LEH_SOURCE)
      .then(r=>{if(!r.ok)throw Error('Official LEH survey summary unavailable');return r.json();})
      .then(data=>{
        if(data?.meta?.publisher!=='Government of British Columbia'||
          data?.meta?.first_year!==1984||![2023,2024].includes(data?.meta?.last_year)||
          !data?.species?.GOAT||!data?.species?.ELK)
          throw Error('LEH survey summary failed integrity checks');
        lehData=data;
      }).finally(()=>{pendingLeh=null;});
    return pendingLeh;
  }
  const modeArchive=()=>huntMode()==='leh'?lehData?.species?.[code()]||{}:
    huntMode()==='combined'?history?.species?.[code()]||{}:{};
  const yearlyEstimate=(id,year)=>huntMode()==='leh'?
    lehData?.species?.[code()]?.[id]?.[String(year)]:
    huntMode()==='combined'?(year===2024?rows()?.[id]?.y:
      history?.species?.[code()]?.[id]?.[String(year)]):null;

  const CODE_BY_KEY=Object.freeze({
    mule_deer:'DEMU',white_tailed_deer:'DEWT',
    nw_whitetail_kootenay:'DEWT',dakota_whitetail_peace:'DEWT',
    elk:'ELK',roosevelt_elk:'ELK',rocky_elk_kootenay:'ELK',
    moose:'MOOS',northwestern_moose_ne:'MOOS',alaskan_moose_nw:'MOOS',
    shiras_moose_flathead:'MOOS',mountain_goat:'GOAT',
    wild_sheep:'SHEE',bighorn_sheep:'SHEE',
    rocky_bighorn_kootenay:'SHEE',california_bighorn_boundary:'SHEE',
    thinhorn_sheep:'SHEE',dall_tatshenshini:'SHEE',stone_sheep:'SHEE',
    caribou:'CARI',caribou_northern:'CARI',caribou_mountain:'CARI',
    caribou_boreal:'CARI',grizzly_bear:'BEAG',black_bear:'BEAB',
    wood_bison:null,lynx:'LYNX',bobcat:'BOBC',cougar:'COUG',
    wolf:'WOLF',wolverine:null
  });
  const NAMES={DEMU:'mule deer (incl. blacktail)',DEWT:'white-tailed deer',ELK:'elk',
    MOOS:'moose',GOAT:'mountain goat',SHEE:'mountain sheep (all subspecies)',
    CARI:'caribou (all ecotypes)',BEAG:'grizzly bear',BEAB:'black bear',BISO:'bison',
    BOBC:'bobcat',LYNX:'lynx',COUG:'cougar',WOLF:'wolf'};
  const EXACT=new Set(['mule_deer','white_tailed_deer','elk','moose',
    'mountain_goat','wild_sheep','caribou','grizzly_bear','black_bear','wood_bison',
    'lynx','bobcat','cougar','wolf']);
  // Fixed, species-calibrated thresholds. Red always represents higher values.
  // Use exclusive upper bounds so the map and legend agree at decimal boundaries.
  const successColors=['#468f58','#a3b950','#dfcb58','#e28d42','#c45145','#932e38','#681b48'];
  function makeSuccessScale(bounds){
    return [...bounds,Infinity].map((max,i)=>({
      max,color:successColors[i],
      label:i===0?'0–<'+max+'%':Number.isFinite(max)?bounds[i-1]+'–<'+max+'%':bounds[i-1]+'%+'
    }));
  }
  const classes=makeSuccessScale([10,20,30,40]);
  // Additional warm hues separate the high end of long-tailed numerical metrics.
  // Keep the original five colours and preserve red as the high-value convention.
  const volumeColors=['#468f58','#a3b950','#dfcb58','#e28d42','#c45145','#f04456','#b52d66','#791c49','#541533'];
  const sheepSuccessClasses=makeSuccessScale([5,10,15,25,40,60]);
  const muleSuccessClasses=makeSuccessScale([10,20,30,40,60]);

  const elkSuccessClasses=makeSuccessScale([20,40,60,80]);
  const rockySuccessClasses=makeSuccessScale([5,10,15,20,30]);
  const lowSuccessClasses=makeSuccessScale([5,10,15,25]);
  function successScale(){
    if(elkPolicy.isRocky(key()))return rockySuccessClasses;
    if(elkPolicy.isRoosevelt(key())||key()==='wood_bison')return elkSuccessClasses;
    if(code()==='SHEE')return sheepSuccessClasses;
    if(code()==='DEMU')return muleSuccessClasses;
    if(['CARI','WOLF','COUG'].includes(code()))return lowSuccessClasses;
    return classes;
  }
  const INSPECTION_EVIDENCE_COLOR='#879bb2';
  const densityClasses=[{max:1,color:'#468f58'},{max:3,color:'#a3b950'},
    {max:10,color:'#dfcb58'},{max:30,color:'#e28d42'},
    {max:Infinity,color:'#c45145'}];
  // Fixed rounded breakpoints based on the 2015–2024 geographic distribution.
  // Absolute totals use independent fixed thresholds; they do not scale with years.
  const metricLabels={success:'Hunter success %',harvest:'Annual harvest',total:'Total harvest',hunters:'Annual hunters',density:'Hunter density',effort:'Days per harvest'};
  const metricBounds={
    MOOS:[[3,9,18,38,75,150,300],[30,90,180,380,750,1500,4000,10000],[40,75,135,250,500,1000],[1,3,5,10,20,40],[30,50,65,100,200,400]],
    GOAT:[[0.5,1,2,4,8,16],[3,8,20,45,100,200,500],[3,6,10,20,40,80],[0.08,0.15,0.25,0.5,1,2],[17,23,30,40,80,160]],
    SHEE:[[0.5,1.5,2.5,5.5,12,25],[2,13,26,55,125,250,750],[4,9,27,50,100,200],[0.1,0.25,0.5,1.4,2.5],[40,60,80,110,220,440]],
    CARI:[[0.5,1,4,8,12],[2,6,23,67,150,350],[4,14,38,50],[0.05,0.24,0.36,0.42,0.8],[40,50,80,200]],
    ROCKY:[[1,4,10,22,50,100,200],[6,35,100,220,500,1000,2500,6000],[15,55,130,300,600,1200],[0.4,2,5,14,28,50],[45,85,130,185,350]],
    COAST:[[3,4,8,20,40],[26,40,84,200,400,1000],[5,8,18,28,60],[0.13,0.23,0.4,1.2,2.5],[8,11,14,21]],
    DEMU:[[3,12,40,125,250,500,1000],[30,120,400,1250,2500,5000,10000,25000],[30,95,230,575,1200,2400],[1,3,11,27,50,80],[22,29,46,90,180,360,720]],
    DEWT:[[1.5,7,28,80,160,320,640],[11,65,280,770,1500,3000,6000,15000],[20,65,200,440,900,1800],[0.65,2.5,10,21,42,80],[25,40,60,120,240,480]],
    BEAB:[[3.5,8.5,15,27,55,110],[27,84,150,275,550,1100,2500,5000],[14,33,68,135,270,540],[0.3,1.2,3,6,12],[17,23,32,42,84,168]],
    WOLF:[[.5,1.5,3,6],[2,8,25,55],[12,21,36,65],[.25,.75,1.6,2.7],[50,85,135,240]],
    COUG:[[.2,.4,1,2],[1,2,8,18],[3,4.5,7,14],[.1,.22,.36,.7],[30,60,90,130]]
  };
  let mapMetric='success';
  const metricIndex={harvest:0,total:1,hunters:2,density:3,effort:4};
  function mapScale(){
    if(mapMetric==='success')return successScale();
    const group=elkPolicy.isRocky(key())?'ROCKY':elkPolicy.isRoosevelt(key())?'COAST':code();
    const bounds=metricBounds[group]?.[metricIndex[mapMetric]]||[[1,5,15,40],[5,25,100,400],[5,20,50,150],[1,3,10,30],[10,20,40,80]][metricIndex[mapMetric]];
    return [...bounds,Infinity].map((max,i)=>({max,color:volumeColors[i],label:i===0?'0–<'+max:Number.isFinite(max)?bounds[i-1]+'–<'+max:bounds[i-1]+'+'}));
  }
  const mapSummaryCache=new Map();
  function mapSummary(id){
    if(!mapSummaryCache.has(id))mapSummaryCache.set(id,summarizeHistory(selectedYears().map(y=>annualRecord(id,y))));
    return mapSummaryCache.get(id);
  }
  function mapValue(id,record){
    if(excludedForSpecies(id))return null;
    if(mapMetric==='success')return record?.reliable?record.rate:null;
    const s=mapSummary(id);
    if(mapMetric==='total')return s.totalHarvest;
    if(mapMetric==='density'){const a=areaByWmu.get(id);return Number.isFinite(a)&&a>0&&present(s.hunters)?s.hunters/a*100:null;}
    return s[mapMetric];
  }
  // Approximate spherical area of mapped WMU polygons, not accessible hunting land.
  // Use original long/lat polygon edges where available, and do not count holes.
  const EARTH_RADIUS_KM=6371.0088;
  const radians=Math.PI/180;
  function ringKm2(ring){
    if(!Array.isArray(ring)||ring.length<4)return 0;
    let sum=0;
    for(let i=0;i<ring.length-1;i++){
      const a=ring[i],b=ring[i+1];
      if(!Array.isArray(a)||!Array.isArray(b))return 0;
      sum+=(b[0]-a[0])*radians*(Math.sin(a[1]*radians)+Math.sin(b[1]*radians));
    }
    return Math.abs(sum)*EARTH_RADIUS_KM*EARTH_RADIUS_KM/2;
  }
  function areaKm2(geometry){
    if(!geometry)return null;
    const polygons=geometry.type==='Polygon'?[geometry.coordinates]:
      geometry.type==='MultiPolygon'?geometry.coordinates:[];
    const area=polygons.reduce((total,rings)=>{
      if(!Array.isArray(rings)||!rings.length)return total;
      const exterior=ringKm2(rings[0]);
      const holes=rings.slice(1).reduce((n,ring)=>n+ringKm2(ring),0);
      return total+Math.max(0,exterior-holes);
    },0);
    return Number.isFinite(area)&&area>0?area:null;
  }
  let areaByWmu=new Map();
  const UNCOMPARABLE_WMU_COLOR='#8c9494';
  function densityFor(id,record=unitStats(id)){
    const area=areaByWmu.get(id);
    // Pooled hunters are hunter-years. Convert to mean per reported year.
    if(!record?.reliable||!Number.isFinite(area)||area<=0||
      !Number.isFinite(record.years)||record.years<=0)return null;
    return record.hunters/record.years/area*100;
  }
  function updateMetricControls(){
    document.querySelectorAll?.('[data-hs-metric]')?.forEach(button=>
      button.setAttribute('aria-pressed',String(button.dataset.hsMetric===mapMetric)));
    const picker=document.getElementById('hs-harvest-metric');if(picker)picker.value=mapMetric;
    const legendNode=document.getElementById('hs-metric-legend');
    if(legendNode){
      const scale=mapScale(),labels=scale.map(x=>x.label);
      const heading=document.createElement('strong');heading.className='hs-harvest-legend-title';
      heading.textContent=metricLabels[mapMetric]+(mapMetric==='density'?' / 100 km²':'')+' · '+selectedYearLabel();
      legendNode.replaceChildren();legendNode.append(heading);
      labels.forEach((name,i)=>{
        const span=document.createElement('span');
        const swatch=document.createElement('i');
        swatch.style.backgroundColor=scale[i].color;
        span.append(swatch,document.createTextNode(name));
        legendNode.append(span);
      });
      const unavailable=document.createElement('span');
      unavailable.className='hs-elk-data-note';
      const grey=document.createElement('i');
      grey.style.backgroundColor=UNCOMPARABLE_WMU_COLOR;
      unavailable.append(grey,document.createTextNode(mapMetric==='success'?'Insufficient or missing estimates':'Missing estimates'));
      legendNode.append(unavailable);
      if(mapMetric==='success'&&documentedWithoutRate()>0){
        const item=document.createElement('span');
        item.className='hs-inspected-legend';
        const swatch=document.createElement('i');
        swatch.style.backgroundColor=INSPECTION_EVIDENCE_COLOR;
        swatch.style.border='1px solid rgba(255,255,255,.6)';
        item.append(swatch,document.createTextNode(
          'Inspected harvest · no comparable success rate ('+inspectedPeriodLabel()+')'));
        legendNode.append(item);
      }
      if(key()==='wood_bison'){
        const note=document.createElement('span');
        note.className='hs-elk-data-note';
        note.textContent=mapMetric==='success'?'Bison · LEH survey only; GOS not available':'Bison · annual LEH hunter participation / 100 km²';
        legendNode.append(note);
      }
      if(elkPolicy.isElk(key())){
        const note=document.createElement('span');
        note.className='hs-elk-data-note';
        note.textContent=elkPolicy.isRoosevelt(key())?
          'Coastal WMUs · all elk, not Roosevelt-only':
          'Interior WMUs · all elk, not Rocky-only';
        legendNode.append(note);
      }
      legendNode.setAttribute('aria-label',metricLabels[mapMetric]+' legend');
      legendNode.hidden=!enabled||!active();
    }
  }
  const btn=document.getElementById('hs-harvest-toggle');
  const control=document.getElementById('hs-harvest-panel');
  const period=document.getElementById('hs-harvest-period');
  const detail=document.getElementById('hs-harvest-detail');
  const legend=document.getElementById('hs-harvest-legend');
  if(!btn||!control||!period||!detail||!legend) throw Error('Hunter success controls missing');
  let context=null,enabled=false,layer=null,info=null,renderSerial=0,yearsLoading=false;
  let boundaries=null,pendingBoundaries=null,official=null,pendingOfficial=null;
  let sheepAge=null,pendingAge=null,selectedSpecies=null;
  let history=null;
  const historyByCode=new Map(),pendingHistoryByCode=new Map();
  let sampleCache=new Map(),cachedYears=null,cachedYearsKey=null;
  const resetStats=()=>{sampleCache.clear();mapSummaryCache.clear();cachedYears=null;cachedYearsKey=null;};
  let selectedWmu=null,pendingUnitRestore=null;
  function restoreUnitAfterModeSwitch(){
    if(!pendingUnitRestore)return;
    const id=pendingUnitRestore;
    pendingUnitRestore=null;
    if(excludedForSpecies(id))return;
    selectedWmu=id;
    renderWmuCard(id);
    refreshStyle();
  }

  let chartRange='10',chartYear=null,chartMetric='rate';
  const present=v=>Number.isFinite(v)&&v>=0;
  const metricNames={rate:'Hunter success %',harvest:'Harvest',hunters:'Hunters',effort:'Hunter days / harvest',density:'Hunters / 100 km²'};
  const format=(v,d=0)=>present(v)?v.toLocaleString(undefined,{minimumFractionDigits:d,maximumFractionDigits:d}):'—';
  const rateText=v=>present(v)?format(v,1)+'%':'—';
  const total=(rows,field)=>rows.reduce((n,r)=>n+r[field],0);
  function annualRecord(id,year){
    const v=yearlyEstimate(id,year);
    const hunters=present(v?.[0])?v[0]:null,harvest=present(v?.[1])?v[1]:null;
    // LEH archives have a different tuple contract: no assumption about days.
    const days=huntMode()==='combined'&&present(v?.[2])?v[2]:null;
    const comparable=hunters!==null&&hunters>0&&harvest!==null&&harvest<=hunters;
    const area=areaByWmu.get(id);
    return {year,hunters,harvest,days,comparable,density:hunters!==null&&Number.isFinite(area)&&area>0?hunters/area*100:null,
      rate:comparable?100*harvest/hunters:null,
      effort:days!==null&&harvest>0?days/harvest:null};
  }
  function unitHistory(id){
    if(excludedForSpecies(id))return [];
    const years=new Set(Object.keys(modeArchive()[id]||{}).filter(y=>/^\d{4}$/.test(y)).map(Number));
    if(huntMode()==='combined'&&rows()?.[id]?.y)years.add(2024);
    return [...years].sort((a,b)=>a-b).map(y=>annualRecord(id,y))
      .filter(r=>r.hunters!==null||r.harvest!==null||r.days!==null);
  }
  function chartRows(history){
    if(!history.length)return [];
    const latest=history.at(-1).year;
    const start=chartRange==='all'?history[0].year:latest-(chartRange==='5'?4:9);
    const byYear=new Map(history.map(r=>[r.year,r]));
    return Array.from({length:latest-start+1},(_,i)=>byYear.get(start+i)||{year:start+i,hunters:null,harvest:null,days:null,rate:null,effort:null,comparable:false});
  }
  function summarizeHistory(data){
    const harvest=data.filter(r=>r.harvest!==null);
    const hunters=data.filter(r=>r.hunters!==null);
    const days=data.filter(r=>r.days!==null);
    const rate=data.filter(r=>r.comparable);
    const effort=data.filter(r=>r.days!==null&&r.harvest!==null);
    const h=total(rate,'hunters'),k=total(rate,'harvest'),ek=total(effort,'harvest');
    return {
      rate:h>0?100*k/h:null,
      rateHunters:h,
      harvest:harvest.length?total(harvest,'harvest')/harvest.length:null,
      hunters:hunters.length?total(hunters,'hunters')/hunters.length:null,
      effort:ek>0?total(effort,'days')/ek:null,
      totalHarvest:harvest.length?total(harvest,'harvest'):null,
      totalDays:days.length?total(days,'days'):null,
      coverage:[rate.length,harvest.length,hunters.length,effort.length],
      reported:data.filter(r=>r.hunters!==null||r.harvest!==null||r.days!==null).length
    };
  }
  function writeCard(id,value){const node=document.getElementById(id);if(node)node.textContent=value;}
  function drawTrend(){
    const root=document.getElementById('hs-trend-chart'),readout=document.getElementById('hs-trend-readout');
    if(!root||!readout||!selectedWmu)return;
    const history=unitHistory(selectedWmu),data=chartRows(history),s=summarizeHistory(data);
    const year=chartYear??history.at(-1)?.year;
    const annual=year?annualRecord(selectedWmu,year):{};
    const chooser=document.getElementById('hs-wmu-year');
    if(chooser){
      const years=[...new Set([...history.map(r=>r.year),...(year?[year]:[])])].sort((a,b)=>b-a);
      const options=years.map(y=>'<option value="'+y+'">'+y+(history.some(r=>r.year===y)?'':' · unavailable')+'</option>').join('');
      if(chooser.dataset.years!==options){chooser.innerHTML=options;chooser.dataset.years=options;}
      chooser.value=year?String(year):'';chooser.disabled=!years.length;
    }
    writeCard('hs-wmu-rate',rateText(annual.rate));
    writeCard('hs-wmu-harvest',format(annual.harvest));
    writeCard('hs-wmu-hunters',format(annual.hunters));
    writeCard('hs-wmu-effort',format(annual.effort,1));
    const annualNotes=[];
    if(!year)annualNotes.push('No reported annual figures.');
    else if(!history.some(r=>r.year===year))annualNotes.push('No report for the selected year.');
    else{
      if(annual.rate!==null&&annual.hunters<10)annualNotes.push('Small sample — '+format(annual.hunters)+' estimated hunter'+(annual.hunters===1?'':'s')+'.');
      if(annual.rate===null)annualNotes.push(annual.hunters===0?'Success unavailable: zero reported hunters.':annual.harvest>annual.hunters&&annual.hunters!==null?'Success unavailable: harvest exceeds hunters.':'Success unavailable: missing hunter or harvest estimate.');
      if(annual.harvest===0)annualNotes.push('Zero harvest; days / harvest is undefined.');
    }
    writeCard('hs-wmu-annual-note',annualNotes.join(' '));
    document.querySelectorAll('[data-trend-range]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.trendRange===chartRange)));
    document.querySelectorAll('[data-trend-metric]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.trendMetric===chartMetric)));
    writeCard('hs-wmu-hist-rate',rateText(s.rate));
    writeCard('hs-wmu-hist-harvest',format(s.harvest,1));
    writeCard('hs-wmu-hist-hunters',format(s.hunters));
    writeCard('hs-wmu-hist-effort',format(s.effort,1));
    writeCard('hs-wmu-total-harvest',format(s.totalHarvest));
    writeCard('hs-wmu-total-days',format(s.totalDays));
    const historyNotes=[];
    if(s.rate!==null){
      if(s.rateHunters<(data.length>1?50:10))historyNotes.push('Small success sample — '+format(s.rateHunters)+' estimated hunter participations');
      if(s.coverage[0]<data.length)historyNotes.push('Success uses '+s.coverage[0]+' of '+data.length+' years');
    }else if(data.length)historyNotes.push('No comparable success records');
    writeCard('hs-wmu-coverage',data.length?data[0].year+'–'+data.at(-1).year+' · '+s.reported+' of '+data.length+' years reported'+(historyNotes.length?' · '+historyNotes.join(' · '):''):'No historical reports');
    writeCard('hs-trend-key',metricNames[chartMetric]+' by year');
    const coverageIndex={rate:0,harvest:1,hunters:2,effort:3,density:2}[chartMetric];
    const coverage=s.coverage[coverageIndex];
    const valid=data.filter(r=>present(r[chartMetric]));
    if(!valid.length){root.textContent='No comparable yearly figures for this statistic.';readout.textContent='';return;}
    const W=300,H=142,L=36,R=12,T=12,B=24;
    const x=y=>L+(data.length===1?.5:(y-data[0].year)/Math.max(1,data.at(-1).year-data[0].year))*(W-L-R);
    const max=Math.max(1,...valid.map(r=>r[chartMetric]));
    const step=10**Math.floor(Math.log10(max));
    const ymax=Math.max(chartMetric==='rate'?10:1,Math.ceil(max/step)*step);
    const y=v=>T+(H-T-B)*(1-v/ymax);
    const ns='http://www.w3.org/2000/svg';
    const el=(tag,props={},text)=>{const n=document.createElementNS(ns,tag);Object.entries(props).forEach(([k,v])=>n.setAttribute(k,String(v)));if(text!==undefined)n.textContent=text;return n;};
    const svg=el('svg',{viewBox:'0 0 '+W+' '+H,role:'img','aria-label':metricNames[chartMetric]+' for WMU '+selectedWmu});
    for(let i=0;i<=4;i++){
      const yy=T+(H-T-B)*i/4;
      svg.append(el('line',{x1:L,x2:W-R,y1:yy,y2:yy,class:'hs-trend-grid'}));
      svg.append(el('text',{x:L-5,y:yy+3,'text-anchor':'end',class:'hs-trend-axis'},Number((ymax*(1-i/4)).toFixed(1))+(chartMetric==='rate'?'%':'')));
    }
    const labels=[data[0].year,Math.round((data[0].year+data.at(-1).year)/2),data.at(-1).year];
    [...new Set(labels)].forEach(yr=>svg.append(el('text',{x:x(yr),y:H-5,'text-anchor':'middle',class:'hs-trend-axis'},String(yr))));
    let path='',last=false;
    for(const r of data){const v=r[chartMetric];if(!present(v)){last=false;continue;}path+=(last?' L':' M')+x(r.year).toFixed(1)+' '+y(v).toFixed(1);last=true;}
    svg.append(el('path',{d:path,fill:'none',class:'hs-trend-success-line'}));
    const inspect=yr=>{chartYear=yr;drawTrend();};
    for(const r of valid){
      const dot=el('circle',{cx:x(r.year),cy:y(r[chartMetric]),r:r.year===year?4:valid.length>15?2.4:3,tabindex:0,role:'button',class:'hs-trend-point','aria-label':r.year+': '+format(r[chartMetric],chartMetric==='rate'||chartMetric==='effort'||chartMetric==='density'?1:0)+(chartMetric==='rate'?'%':'')+(chartMetric==='rate'&&r.hunters<10?' · Small sample: '+format(r.hunters)+' estimated hunters':'')});
      dot.addEventListener('click',()=>inspect(r.year));
      dot.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();inspect(r.year);}});
      svg.append(dot);
    }
    if(year>=data[0].year&&year<=data.at(-1).year)svg.append(el('line',{x1:x(year),x2:x(year),y1:T,y2:H-B,class:'hs-trend-cursor'}));
    root.replaceChildren(svg);
    readout.textContent=coverage+' of '+data.length+' years have matching '+(chartMetric==='rate'?'hunter / harvest':chartMetric==='effort'?'days / harvest':chartMetric)+' records.';
  }

  const storage=()=>{try{return window.localStorage}catch(_){return null}};
  const storedPeriod=storage()?.getItem('hs-success-period')||'ten';
  period.value=['current','average','ten','all','custom'].includes(storedPeriod)||/^\d{4}$/.test(storedPeriod)?storedPeriod:'ten';
  let customStart=Number(storage()?.getItem('hs-success-start'))||2015;
  let customEnd=Number(storage()?.getItem('hs-success-end'))||2024;

  const key=()=>context?.getSpecies()||'';
  const code=()=>CODE_BY_KEY[key()]||null;
  const isSheep=()=>code()==='SHEE';
  // Shared with the private distribution viewer; 'elk' is its Rocky key.
  const excludedForSpecies=id=>elkPolicy.excludesFromSuccess(key(),id);
  const active=()=>!!context&&context.getProvince()==='bc'&&key()!=='grizzly_bear';
  // The drop-down may say Rocky Mountain or Roosevelt; the source's success
  // denominator is the combined provincial ELK category, never subspecies.
  const label=()=>key()==='wood_bison'?'Bison · LEH only':elkPolicy.isRoosevelt(key())?'Roosevelt elk · coastal elk survey':
    elkPolicy.isRocky(key())?'Rocky Mountain elk · interior elk survey':
    (window.HUNTSMART_SPECIES||[]).find(item=>item.key===key())?.label||key().replace(/_/g,' ');
  const rows=()=>official?.species?.[code()]||null;
  const historicalYear=()=>/^\d{4}$/.test(period.value)&&Number(period.value)<2024;
  let yearsMemoCode=null,yearsMemoHistory=null,yearsMemoOfficial=null,yearsMemo=[];
  function availableYears() {
    const archive=modeArchive();
    const cacheToken=huntMode()==='leh'?lehData:huntMode()==='combined'?history:null;
    const scopeKey=code()+'|'+key()+'|'+huntMode();
    if(yearsMemoCode===scopeKey&&yearsMemoHistory===cacheToken&&yearsMemoOfficial===official)return yearsMemo;
    const found=new Set();
    // The selector must reflect the selected species' eligible geography,
    // rather than all years reported for elk elsewhere in BC.
    for(const [id,unit] of Object.entries(archive)){
      if(excludedForSpecies(id))continue;
      for(const [year,v] of Object.entries(unit)){
        if(/^\d{4}$/.test(year)&&Array.isArray(v)&&v.slice(0,huntMode()==='combined'?3:2).some(present))
          found.add(Number(year));
      }
    }
    if(huntMode()==='combined'&&Object.entries(rows()||{}).some(([id,r])=>!excludedForSpecies(id)&&Array.isArray(r.y)&&r.y.slice(0,3).some(present)))found.add(2024);
    yearsMemo=[...found].sort((a,b)=>a-b);
    yearsMemoCode=scopeKey;yearsMemoHistory=cacheToken;yearsMemoOfficial=official;
    return yearsMemo;
  }
  function selectedYears(){
    if(historicalYear())return [Number(period.value)];
    const cacheKey=code()+'|'+key()+'|'+huntMode()+'|'+period.value+'|'+customStart+'|'+customEnd+'|'+(huntMode()==='leh'?(lehData?'ready':'pending'):(history?.species?.[code()]?'ready':'pending'));
    if(cachedYearsKey===cacheKey)return cachedYears;
    cachedYearsKey=cacheKey;
    const available=availableYears();
    if(!available.length)return cachedYears=[];
    const latest=available[available.length-1];
    if(period.value==='current')cachedYears=[latest];
    else if(period.value==='average')cachedYears=available.filter(y=>y>=latest-4);
    else if(period.value==='ten')cachedYears=available.filter(y=>y>=latest-9);
    else if(period.value==='all')cachedYears=available;
    else if(period.value==='custom')cachedYears=available.filter(y=>y>=customStart&&y<=customEnd);
    else cachedYears=[latest];
    return cachedYears;
  }
  function selectedYearLabel(){
    const yrs=selectedYears();
    if(!yrs.length)return 'No available years';
    return yrs.length===1?String(yrs[0]):yrs[0]+'–'+yrs[yrs.length-1];
  }
  function selectedRow(id){
    if(excludedForSpecies(id))return null;
    const yrs=selectedYears();
    if(!yrs.length)return null;
    if(yrs.length===1){
      const y=yrs[0],v=yearlyEstimate(id,y);
      const validated=huntMode()==='combined'?history?.metrics?.[id]?.[String(y)]:null;
      return Array.isArray(v)?{y:v,coverage:1,validated}:null;
    }
    // The published 2020–24 provincial pooled estimate is retained verbatim.
    if(huntMode()==='combined'&&period.value==='average'&&yrs.length===5&&yrs[0]===2020&&yrs[4]===2024){
      const officialPooled=rows()?.[id]?.p5;
      return Array.isArray(officialPooled)?{p5:officialPooled,coverage:officialPooled[2]}:null;
    }
    let hunters=0,kills=0,coverage=0;
    for(const y of yrs){
      const v=yearlyEstimate(id,y);
      if(!Array.isArray(v)||!Number.isFinite(v[0])||v[0]<=0||
         !Number.isFinite(v[1])||v[1]<0)continue;
      hunters+=v[0];kills+=v[1];coverage++;
    }
    return coverage?{p5:[hunters,kills,coverage],coverage}:null;
  }
  function sample(rec) {
    const pooled=selectedYears().length>1,v=pooled?rec?.p5:rec?.y;
    if(!Array.isArray(v)||!Number.isFinite(v[0])||!Number.isFinite(v[1])||
       v[0]<=0||v[1]<0)return null;
    const hunters=v[0],kills=v[1],years=pooled?v[2]:1;
    const requested=selectedYears().length;
    // Annual combined results use the Python-reconciled rate and quality contract.
    // LEH and pooled statistics preserve their distinct source-specific calculations.
    const checked=(!pooled&&huntMode()==='combined')?rec?.validated:null;
    return {hunters,kills,years,rate:checked&&Number.isFinite(checked[0])?checked[0]:Math.round(1000*kills/hunters)/10,
      reliable:hunters>=(pooled?50:10)&&kills<=hunters&&
        (!checked||checked[1]==='ratio_comparable')&&
      Number.isFinite(years)&&years>=(pooled?Math.min(3,requested):1)};
  }
  function unitStats(id) {
    if(!sampleCache.has(id))sampleCache.set(id,sample(selectedRow(id)));
    return sampleCache.get(id);
  }
  function reliableCount() {
    const ids=new Set([...Object.keys(modeArchive()),...(huntMode()==='combined'?Object.keys(rows()||{}):[])]);
    let count=0;
    for(const id of ids)if(!excludedForSpecies(id)&&unitStats(id)?.reliable)count++;
    return count;
  }
  function syncYearControls(){
    const years=availableYears(),chip=document.getElementById('hs-year-trigger');
    if(chip){
      const label=selectedYearLabel().replace(' pooled','');
      const status=document.getElementById('hs-year-status');
      chip.textContent=yearsLoading?'Loading years…':label==='No available years'?'Years unavailable':label;
      chip.disabled=yearsLoading||!years.length;
      chip.hidden=true;
      if(status)status.textContent=chip.hidden?'':yearsLoading?'Loading reporting years…':
        years.length?'Reporting years: '+label:'Reporting years unavailable.';
    }
    const start=document.getElementById('hs-year-from'),end=document.getElementById('hs-year-to');
    if(start&&end){
      const options=years.map(y=>'<option value="'+y+'">'+y+'</option>').join('');
      if(start.dataset?.years!==years.join(',')){
        start.innerHTML=options;end.innerHTML=options;
        if(start.dataset)start.dataset.years=years.join(',');
      }
      const min=years[0]||1976,max=years.at(-1)||2024;
      customStart=Math.max(min,Math.min(max,customStart));
      customEnd=Math.max(customStart,Math.min(max,customEnd));
      start.value=String(customStart);end.value=String(customEnd);
    }
    const inline=document.getElementById('hs-harvest-inline-year');
    if(inline){
      const options='<option value="">Years</option>'+[...years].reverse().map(y=>'<option value="'+y+'">'+y+'</option>').join('')+'<option value="custom">Custom range</option>';
      if(inline.dataset.years!==options){inline.innerHTML=options;inline.dataset.years=options;}
      inline.value=historicalYear()?period.value:period.value==='custom'?'custom':'';
      inline.disabled=yearsLoading||!years.length;inline.classList.toggle('is-selected',Boolean(inline.value));
      const latest=document.querySelector('[data-hs-period="current"]');if(latest)latest.textContent=String(years.at(-1)||'Latest');
    }
    const customControls=document.getElementById('hs-year-custom-controls');
    if(customControls)customControls.hidden=period.value!=='custom';
    for(const preset of ['current','average','ten','all','custom']){
      const button=document.querySelector?.('[data-hs-period="'+preset+'"]');
      if(button)button.setAttribute('aria-pressed',String(period.value===preset));
    }
  }
  const setDetail=text=>{detail.textContent=text;};
  function updateButton(){
    btn.textContent=key()==='wood_bison'?'Harvest unavailable':'Harvest';
    btn.title=key()==='wood_bison'?'Historical bison hunt areas cross WMUs; verified WMU success is unavailable.':'';
    btn.setAttribute('aria-pressed',String(enabled));
    btn.setAttribute('aria-label',enabled?'Harvest data by WMU selected':'Show harvest data by WMU');
  }
  function removeLayer(){
    ++renderSerial;
    yearsLoading=false;
    selectedWmu=null;
    window.HUNTSMART_WMU_INSPECTOR?.clear('harvest');
    const card=document.getElementById('hs-wmu-card');
    if(card)card.hidden=true;
    const floatingLegend=document.getElementById('hs-metric-legend');
    if(floatingLegend)floatingLegend.hidden=true;
    if(layer){layer.setMap(null);layer=null;}
    if(info)info.close();
    info=null;
  }
  function refreshStyle(){
    if(!layer)return;
    const opacity=Math.max(0,Math.min(1,context.getOpacity()));
    layer.setStyle(feature=>{
      const id=String(feature.getProperty('wmu_id')||feature.getProperty('WMUNIT_NUM')||'');
      if(window.HUNTSMART_WMU_INSPECTOR?.zoneFocusActive())return {fillColor:'#26342b',fillOpacity:.08*opacity,strokeColor:id===selectedWmu?'#e5e7da':'#a9aeae',strokeOpacity:(id===selectedWmu?.65:.20)*opacity,strokeWeight:id===selectedWmu?1.5:.65,zIndex:25,clickable:true};

      const excluded=excludedForSpecies(id);
      const record=excluded?null:unitStats(id);
      const value=excluded?null:mapValue(id,record);
      const documented=mapMetric==='success'&&recordedKills(id)>0;
      const ok=Number.isFinite(value);
      const classScale=mapScale();
      const colour=classScale.find(x=>value<x.max)?.color||classScale.at(-1).color;
      return {fillColor:ok?colour:documented?INSPECTION_EVIDENCE_COLOR:UNCOMPARABLE_WMU_COLOR,
        fillOpacity:(excluded?0:ok?0.76:documented?0.38:record?0.17:0.07)*opacity,
        strokeColor:id===selectedWmu?'#fff':ok?'#e5e7da':documented?'#c3d4e3':'#a9aeae',
        strokeOpacity:(excluded?0:ok?0.85:documented?0.9:0.28)*opacity,
        strokeWeight:id===selectedWmu?2.6:ok?1.05:documented?1.4:0.65,zIndex:id===selectedWmu?27:25,clickable:!excluded};
    });
  }
  function ageSummary(id){
    if(!isSheep()||!['current','average'].includes(period.value)||!sheepAge?.units)return null;
    const subtype={
      stone_sheep:['Stone Sheep'],dall_tatshenshini:['Dall Sheep'],
      thinhorn_sheep:['Stone Sheep','Dall Sheep'],
      rocky_bighorn_kootenay:['Rocky Mtn Bighorn'],
      california_bighorn_boundary:['California Bighorn']
    }[key()];
    const found=Object.entries(sheepAge.units).filter(([name,v])=>
      name.startsWith(id+'|')&&!name.endsWith('|Unknown')&&
      Array.isArray(v)&&v[0]>=sheepAge.minimum_display_sample&&
      (!subtype||subtype.includes(name.slice(id.length+1))));
    if(!found.length)return null;
    return 'Inspected ram age ('+sheepAge.period+'): '+
      found.map(([name,v])=>name.slice(id.length+1)+' mean '+v[1]+
      ' years (n='+v[0]+')').join('; ')+'. Incomplete sample, not herd age.';
  }
  function openWmu(id){
    if(!id||excludedForSpecies(id))return;
    selectedWmu=id;
    refreshStyle();
    renderWmuCard(id);
  }
  function displayPopup(event){
    openWmu(String(event.feature.getProperty('wmu_id')||event.feature.getProperty('WMUNIT_NUM')||''));
  }
  function renderWmuCard(id){
    const s=unitStats(id);
    const card=document.getElementById('hs-wmu-card');
    if(!card)return;
    const write=(id,value)=>{const node=document.getElementById(id);if(node)node.textContent=value;};
    write('hs-wmu-title','WMU '+id);
    const density=densityFor(id,s);
    const v=mapValue(id,s);
    write('hs-wmu-map-metric',metricLabels[mapMetric]+': '+(mapMetric==='success'?rateText(v):format(v,mapMetric==='total'?0:1)));
    const requestedYears=selectedYears().length;
    const coverage=requestedYears>1?' · '+(s?.years||0)+' of '+requestedYears+' years reported':'';
    write('hs-wmu-meta',label()+' · '+(huntMode()==='leh'?'LEH survey estimates':'BC resident survey estimates · LEH + GOS')+' · Map: '+selectedYearLabel()+coverage);
    const inspected=recordedKills(id);
    const recordedNode=document.getElementById('hs-wmu-recorded');
    const inspectionSource=document.getElementById('hs-wmu-inspection-source');
    if(inspectionSource)inspectionSource.hidden=inspected===0;
    if(recordedNode){
      recordedNode.hidden=inspected===0;
      const type=elkPolicy.isRoosevelt(key())?'Roosevelt elk ':elkPolicy.isRocky(key())?'Rocky Mountain elk ':'';
      recordedNode.textContent=inspected>0?
        inspected.toLocaleString()+' inspected '+type+'hunter kills · '+inspectedPeriodLabel()+
        '. Licence-year records; not the same measure as estimated harvest.':'';
    }
    const caveats=[];
    if(inspected>0)caveats.push('Compulsory inspections may not represent all harvested animals. Licence-year inspection counts and calendar-year resident estimates cannot be compared directly. Elk subspecies in WILD inspections can be assigned from reported kill location, not genetic testing.');
    if(huntMode()==='gos')caveats.push('No verified GOS-only WMU hunter or harvest estimates have been loaded. The combined provincial figures must not be represented as GOS success.');
    const source=document.getElementById('hs-wmu-source');
    if(source){source.href=huntMode()==='leh'?LEH_CATALOGUE:BC_GOVERNMENT_HARVEST_DATA;
      source.textContent=huntMode()==='leh'?'BC LEH Survey Estimates':'Government of BC harvest statistics';}
    const note=document.getElementById('hs-trend-note');
    if(note)note.textContent=huntMode()==='leh'?
      'BC LEH survey estimates only. GOS and combined rates are unavailable. Only single-WMU hunts are mapped; sums across hunt codes represent hunter participations, not unique hunters.':
      'Combined resident estimates (LEH and GOS); original survey response counts are not supplied. Annual ratios may be volatile in low-volume units; not subspecies-specific.';
    if(!s?.reliable)caveats.push(s?'Map shading is muted for low estimated hunter volume or a non-comparable harvest/hunter ratio. Valid sidebar ratios remain visible with sample notes. This is a presentation rule, not a statistical confidence interval.':'No comparable resident estimate for the map period.');
    if(!s?.reliable&&s?.kills>0)caveats.push('Muted map shading does not mean zero harvest.');
    if(elkPolicy.isElk(key()))caveats.push('BC provincial ELK harvest statistics combine Roosevelt and Rocky Mountain elk; the success rate is not subspecies-specific.');
    else if(!EXACT.has(key()))caveats.push('BC category: '+(NAMES[code()]||'unavailable')+'; not subspecies-specific.');
    if(elkPolicy.isRocky(key()))caveats.push('Regions 1 and 2 are excluded from the Rocky Mountain elk view. Interior all-elk figures are not confirmed Rocky Mountain elk success.');
    if(elkPolicy.isRoosevelt(key()))caveats.push('Only coastal Regions 1 and 2 are displayed. These are geographically screened all-elk records, not a Roosevelt-specific success rate or proof of presence in every WMU.');
    caveats.push(huntMode()==='leh'?
      'LEH estimates are by hunt code, aggregated only where each record refers to one WMU and has complete survey estimates. Hunter participation may count a person more than once across hunt codes.':
      'Combined resident harvest; not GOS-only, LEH draw, legal-ram or trophy odds.');
    caveats.push('Historical success pools comparable hunter/harvest pairs; averages use available reports for each field. Effort pools days and harvest only where both are reported, including days from zero-harvest years. Missing values are not zero. Map period is independent of the sidebar history controls. Hunter density for the map period: '+(density===null?'unavailable':density.toFixed(1)+' annual hunters / 100 km²')+'. Density is a relative pressure proxy, not actual hunter locations or accessible hunting area.');
    if(selectedYears().some(y=>y<2024))caveats.push('Historical years use current WMU shapes. Boundaries, regulations and reporting methods may differ.');
    const age=ageSummary(id);
    if(age)caveats.push(age);
    write('hs-wmu-caveats',caveats.join(' '));
    card.hidden=false;
    drawTrend();
    window.HUNTSMART_WMU_INSPECTOR?.open('harvest',id,key(),'bc');
  }
  async function loadOfficial(){
    if(official)return;
    if(!pendingOfficial)pendingOfficial=fetch(OFFICIAL_SOURCE)
      .then(r=>{if(!r.ok)throw Error('Official BC harvest data unavailable');return r.json();})
      .then(data=>{
        if(data?.meta?.publisher!=='Government of British Columbia'||
           data?.meta?.source_sha256!==SOURCE_SHA||
           !data?.species?.DEMU?.['3-27']?.y||
           !data?.species?.SHEE?.['3-17']?.y)
          throw Error('Official BC harvest snapshot invalid');
        official=data;
      }).finally(()=>{pendingOfficial=null;});
    return pendingOfficial;
  }
  async function loadHistory(selectedCode=code()){
    if(!selectedCode)return;
    if(historyByCode.has(selectedCode)){
      history=historyByCode.get(selectedCode);
      return;
    }
    if(!pendingHistoryByCode.has(selectedCode)){
      const pending=fetch(HISTORY_SOURCE(selectedCode))
        .then(r=>{if(!r.ok)throw Error('Historical BC harvest data unavailable');return r.json();})
        .then(data=>{
          if(data?.meta?.publisher!=='Government of British Columbia'||
             data?.meta?.source_sha256!==SOURCE_SHA||
             data?.meta?.first_year!==1976||
             data?.meta?.last_year!==2024||
             data?.code!==selectedCode||
             !data?.species?.[selectedCode])
            throw Error('Historical BC harvest data invalid');
          historyByCode.set(selectedCode,data);
        }).finally(()=>pendingHistoryByCode.delete(selectedCode));
      pendingHistoryByCode.set(selectedCode,pending);
    }
    await pendingHistoryByCode.get(selectedCode);
    if(code()===selectedCode)history=historyByCode.get(selectedCode);
  }
  async function loadAge(){
    if(sheepAge)return;
    if(!pendingAge)pendingAge=fetch(SHEEP_AGES)
      .then(r=>r.ok?r.json():null)
      .then(a=>{sheepAge=a?.minimum_display_sample===5?a:null;})
      .catch(()=>{sheepAge=null;})
      .finally(()=>{pendingAge=null;});
    return pendingAge;
  }
  function fetchBoundaries(){
    if(boundaries)return Promise.resolve(boundaries);
    if(pendingBoundaries)return pendingBoundaries;
    // The existing vector WMU index has all 225 polygons simplified for map
    // display; using the full original JS adds unnecessary network and CPU cost.
    pendingBoundaries=fetch('/map-tiles/bc-success-boundaries.json', {cache:'no-cache'})
      .then(r=>{if(!r.ok)throw Error('BC WMU map index unavailable');return r.json();})
      .then(manifest=>{
        if(manifest?.version!=='2026-10-28-vector-v2')throw Error('BC WMU map version mismatch');
        const collection=manifest?.bc?.index;
        if(collection?.type!=='FeatureCollection'||
           !Array.isArray(collection.features)||collection.features.length!==225||
           !collection.features.every(f=>f.geometry &&
             typeof (f.properties?.wmu_id||f.properties?.WMUNIT_NUM)==='string'))
          throw Error('BC WMU index is missing or incomplete');
        boundaries=collection;
        areaByWmu=new Map(collection.features.map(feature=>{
          const id=String(feature.properties?.wmu_id||feature.properties?.WMUNIT_NUM||'');
          return [id,areaKm2(feature.geometry)];
        }));
        return boundaries;
      }).finally(()=>{pendingBoundaries=null;});
    return pendingBoundaries;
  }
  function summary(){
    const type=code(),n=reliableCount(),date=selectedYearLabel();
    if(mapMetric!=='success'){
      const ids=new Set([...Object.keys(modeArchive()),...Object.keys(rows()||{})]);
      const count=[...ids].filter(id=>Number.isFinite(mapValue(id,unitStats(id)))).length;
      return count+' WMUs with reported '+metricLabels[mapMetric].toLowerCase()+' · '+date+' · '+(huntMode()==='leh'?'LEH only':'Resident survey estimates, LEH + GOS')+'. Missing estimates are not zero.';
    }
    const caution=selectedYears().some(y=>y<2024)?
      ' Historical data shown on current WMU boundaries; regulations and reporting methods may have changed.':'';
    if(!type)return 'No comparable BC Government WMU hunter-success category for '+label()+'.';
    const closure=type==='BEAG'?' Grizzly bear hunting is closed in BC; these are historical records.':'';
    if(huntMode()==='gos')return 'GOS-only WMU success is not available in the published datasets. The Hunter Sample Survey includes GOS and LEH; subtracting separate LEH survey counts would not be statistically valid. Switch to LEH or Combined.';
    const elkWarning=elkPolicy.isElk(key())?
      ' Provincial ELK records combine Roosevelt and Rocky Mountain elk; not subspecies-specific success.'+
        (elkPolicy.isRocky(key())?' Regions 1 and 2 excluded for Rocky Mountain elk.':
          ' Coastal Regions 1 and 2 only; other BC regions excluded. WMUs are not a verified Roosevelt range.'):'';
    const lowSampleInspections=documentedWithoutRate();
    const inspectionNote=lowSampleInspections?
      ' '+lowSampleInspections+' additional WMUs have inspected harvest records ('+inspectedPeriodLabel()+') but no comparable hunter-success rate. Blue-grey in Success mode; no inference of zero harvest elsewhere.':'';
    if(!n)return 'No sufficiently reported '+date+' WMU hunter-success data for '+label()+'.'+inspectionNote+caution;
    return n+' WMUs with comparable '+date+
      (huntMode()==='leh'?' LEH harvest estimates.':' resident harvest estimates.')+' Grey = missing/low estimated hunter volume. Tap a WMU for details.'+
      (EXACT.has(key())||elkPolicy.isElk(key())?'':' Provincial category: '+NAMES[type]+' (not subspecies-specific).')+
      closure+elkWarning+inspectionNote+caution+(huntMode()==='leh'?' LEH survey only; GOS and combined estimates unavailable. Single-WMU hunt areas only.':'');
  }
  async function draw(){
    if(!enabled||!active()||!context.getMap()||layer)return;
    const generation=++renderSerial;
    yearsLoading=!!code()&&huntMode()!=='gos';
    syncYearControls();
    setDetail('Loading official BC WMU harvest data…');
    try{
      const targetCode=code();
      if(!targetCode){
        syncYearControls();setDetail(summary());return;
      }
      // Independent requests run simultaneously; none delays another.
      // The optional ram-age detail must never hold up the coloured WMU map.
      if(huntMode()==='gos'){
        syncYearControls();
        setDetail(summary());
        restoreUnitAfterModeSwitch();
        return;
      }
      await Promise.all(huntMode()==='leh'?
        [loadLeh(),fetchBoundaries()]:
        [loadOfficial(),loadHistory(targetCode),fetchBoundaries(),loadInspections().catch(e=>console.warn('Optional inspection evidence unavailable',e))]);
      if(generation!==renderSerial||!enabled||!active()||code()!==targetCode)return;
      resetStats();
      yearsLoading=false;
      syncYearControls();
      updateMetricControls();
      if(isSheep())void loadAge();
      if(generation!==renderSerial||!enabled||!active())return;
      if(!Object.keys(modeArchive()).length&&!reliableCount()&&!documentedWithoutRate()&&!hasEstimatedHarvest()){
        legend.hidden=true;setDetail(summary());
        restoreUnitAfterModeSwitch();
        return;
      }
      const collection=boundaries;
      if(generation!==renderSerial||!enabled||!active())return;
      layer=new google.maps.Data({map:context.getMap()});
      layer.addGeoJson(collection);
      layer.addListener('click',displayPopup);
      refreshStyle();
      legend.hidden=false;updateMetricControls();setDetail(summary());
      restoreUnitAfterModeSwitch();
    }catch(e){
      if(generation===renderSerial){
        yearsLoading=false;
        enabled=false;updateButton();legend.hidden=true;period.hidden=true;
        syncYearControls();
        setDetail(e?.message||'Hunter success unavailable.');
        context.onModeChange();
      }
    }finally{if(generation===renderSerial)btn.disabled=false;}
  }
  function sync(){
    const visible=active();
    control.hidden=!visible;
    btn.hidden=!visible;
    btn.disabled=!visible||key()==='wood_bison';
    if(visible&&key()==='wood_bison'){
      selectedSpecies=key();enabled=false;removeLayer();resetStats();updateButton();period.hidden=true;legend.hidden=true;
      setDetail('Bison LEH hunt areas cross WMUs; no verified WMU hunter-success estimates.');syncYearControls();return;
    }
    if(!visible){
      selectedSpecies=null;enabled=false;removeLayer();
      updateButton();period.hidden=true;legend.hidden=true;setDetail('');syncYearControls();return;
    }
    if(selectedSpecies!==key()){
      removeLayer();selectedSpecies=key();
      history=historyByCode.get(code())||null;
      resetStats();
    }
    updateButton();
    if(enabled&&!layer)void draw();
    else{
      syncYearControls();
      if(enabled)updateMetricControls();
    }
  }
  function exitSuccess(silent=false){
    if(!enabled)return;
    enabled=false;removeLayer();period.hidden=true;legend.hidden=true;
    setDetail('');updateButton();syncYearControls();
    if(!silent)context.onModeChange();
  }
  btn.addEventListener('click',()=>{
    if(!active()||btn.disabled||key()==='wood_bison')return;
    // The active mode tab should remain a mode tab; reporting years have their
    // own visible control and should not open when Success is clicked again.
    if(enabled)return;
    enabled=true;updateButton();
    period.hidden=false;legend.hidden=false;
    return context.onModeChange();
  });
  function changePeriod(){
    resetStats();storage()?.setItem('hs-success-period',period.value);
    syncYearControls();
    if(enabled&&layer){updateMetricControls();refreshStyle();setDetail(summary());if(selectedWmu)renderWmuCard(selectedWmu);}
    else if(enabled)void draw();
  }
  period.addEventListener('change',changePeriod);
  function changeMetric(value){
    if(!Object.hasOwn(metricLabels,value)||value===mapMetric)return;
    mapMetric=value;
    chartMetric={success:'rate',harvest:'harvest',total:'harvest',hunters:'hunters',density:'density',effort:'effort'}[value];
    updateMetricControls();refreshStyle();setDetail(summary());
    if(selectedWmu)renderWmuCard(selectedWmu);
  }
  document.querySelectorAll?.('[data-hs-metric]')?.forEach(button=>button.addEventListener('click',()=>changeMetric(button.dataset.hsMetric)));
  document.getElementById('hs-harvest-metric')?.addEventListener('change',event=>changeMetric(event.target.value));
  document.querySelectorAll('[data-trend-range]').forEach(button=>button.addEventListener('click',()=>{
    chartRange=button.dataset.trendRange;drawTrend();
  }));
  document.querySelectorAll('[data-trend-metric]').forEach(button=>button.addEventListener('click',()=>{
    chartMetric=button.dataset.trendMetric;drawTrend();
  }));
  document.getElementById('hs-wmu-year')?.addEventListener('change',event=>{chartYear=Number(event.target.value)||null;drawTrend();});
  document.getElementById('hs-year-trigger')?.addEventListener('click',()=>{
    control.classList.toggle('is-open');
  });
  document.getElementById('hs-year-close')?.addEventListener('click',()=>control.classList.remove('is-open'));
  document.getElementById('hs-wmu-close')?.addEventListener('click',()=>{
    selectedWmu=null;window.HUNTSMART_WMU_INSPECTOR?.clear('harvest');const card=document.getElementById('hs-wmu-card');
    if(card)card.hidden=true;
    refreshStyle();
  });
  document.getElementById('hs-harvest-inline-year')?.addEventListener('change',event=>{
    const v=event.target.value;
    if(v==='custom'){period.value='custom';control.classList.toggle('is-open',true);changePeriod();}
    else if(availableYears().includes(Number(v))){period.value=Number(v)===availableYears().at(-1)?'current':v;changePeriod();control.classList.toggle('is-open',false);}
  });
  document.querySelectorAll?.('[data-hs-period]').forEach(button=>button.addEventListener('click',()=>{
    period.value=button.dataset.hsPeriod;
    control.classList.toggle('is-open',false);changePeriod();
  }));
  function changeCustom(){
    const from=document.getElementById('hs-year-from'),to=document.getElementById('hs-year-to');
    if(!from||!to)return;
    customStart=Number(from.value);customEnd=Math.max(customStart,Number(to.value));
    storage()?.setItem('hs-success-start',String(customStart));
    storage()?.setItem('hs-success-end',String(customEnd));
    period.value='custom';changePeriod();
  }
  document.getElementById('hs-year-from')?.addEventListener('change',changeCustom);
  document.getElementById('hs-year-to')?.addEventListener('change',changeCustom);
  document.getElementById('layer-opacity')?.addEventListener('input',refreshStyle);
  // Shared read-only inspector uses the exact survey records already backing
  // the map, including explicit zeros and missing observations.
  window.HUNTSMART_HARVEST_RESEARCH={
    getMap:()=>context?.getMap(),
    refreshMapStyle:refreshStyle,
    async get(id,expectedKey){
      if(context?.getProvince()!=='bc'||key()!==expectedKey||!code()||excludedForSpecies(id)||key()==='wood_bison')return null;
      const c=code();
      await Promise.all([loadOfficial(),loadHistory(c),fetchBoundaries()]);
      if(context?.getProvince()!=='bc'||key()!==expectedKey||code()!==c)return null;
      const ys=selectedYears(),records=ys.map(y=>annualRecord(id,y)),s=summarizeHistory(records),rec=unitStats(id);
      // Report the exact heatmap success ratio when comparable, including the
      // official published five-year estimate; small valid samples stay visible.
      const rate=rec&&rec.kills<=rec.hunters?rec.rate:s.rate;
      const density=mapValueForDensity(id,s);
      return {period:period.value,years:ys,available:availableYears(),label:label(),metric:mapMetric,
        values:{success:rate,harvest:s.harvest,total:s.totalHarvest,hunters:s.hunters,density,effort:s.effort},
        coverage:s.coverage,reported:s.reported,totalDays:s.totalDays,records,
        caveat:elkPolicy.isElk(key())?'Regional all-elk survey, not subspecies-specific.':EXACT.has(key())?'Combined resident LEH + GOS survey estimates.':'Parent-species resident survey estimates.',
        small:rec&&!rec.reliable&&rate!==null};
    },
    async residentHistory(id,expectedKey){
      if(context?.getProvince()!=='bc'||key()!==expectedKey||!code()||excludedForSpecies(id))return [];
      const c=code();await Promise.all([loadOfficial(),loadHistory(c)]);
      if(key()!==expectedKey||context?.getProvince()!=='bc')return [];
      return unitHistory(id);
    },
    async lehHistory(id,expectedKey){
      if(context?.getProvince()!=='bc'||key()!==expectedKey||!code()||excludedForSpecies(id))return [];
      const c=code();
      await loadLeh();
      if(key()!==expectedKey||context?.getProvince()!=='bc')return [];
      return Object.entries(lehData?.species?.[c]?.[id]||{}).map(([year,[hunters,kills]])=>({year:Number(year),hunters,kills})).sort((a,b)=>a.year-b.year);
    },
    async inspections(id,expectedKey){
      if(context?.getProvince()!=='bc'||key()!==expectedKey||!code()||excludedForSpecies(id)||UNRESOLVED_SUBTYPES.has(key()))return null;
      await loadInspections();
      if(key()!==expectedKey||context?.getProvince()!=='bc')return null;
      const types=INSPECTION_SUBTYPES[key()]||['*'];
      return [...INSPECTION_YEARS].sort().map(year=>{
        const modes={};
        for(const mode of ['leh','gos']){
          let n=0;for(const type of types)n+=inspectionCounts.get(code()+'|'+type+'|'+id+'|'+year+'|'+mode)||0;
          modes[mode]=n;
        }
        return {year,...modes};
      }).filter(r=>r.leh+r.gos>0);
    },
    setPeriod(v){period.value=v;changePeriod();},
    setMetric(v){changeMetric(v);},
    metric:()=>mapMetric
  };
  function mapValueForDensity(id,s){
    const area=areaByWmu.get(id);return Number.isFinite(area)&&area>0&&present(s.hunters)?s.hunters/area*100:null;
  }
  window.HUNTSMART_BC_HARVEST_CODES=CODE_BY_KEY;
  window.HUNTSMART_HARVEST_DATA_COVERAGE='Official BC WMU 1976–2024 (species history loads on demand)';
  window.HUNTSMART_SHEEP_OFFICIAL_DATA={harvest:OFFICIAL_SOURCE,ages:SHEEP_AGES};
  window.HUNTSMART_HARVEST_SUCCESS={
    attach(args){context=args;updateButton();
      const instance={
        sync,exitSuccess,fetchBoundaries,isEnabled:()=>enabled&&active(),
        // Production QA checks painted geometry rather than only rendered buttons.
        getRenderState(){
          let features=0;
          if(layer?.forEach)layer.forEach(()=>{features++;});
          return {enabled:enabled&&active(),features,ready:features===225,
            message:detail.textContent,year:period.value,species:key(),metric:mapMetric};
        }
      };
      window.HUNTSMART_HARVEST_RENDER_STATE=()=>instance.getRenderState();
      return instance;
    }
  };
})();
