const fs = require('node:fs');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source=fs.readFileSync('ab-cards.js','utf8');
new vm.Script(source);
const raw=JSON.parse(fs.readFileSync('AlbertaData.json','utf8'));
const AB_DATA=raw.filter(r=>r.wmu&&!r.wmu.includes('*')&&r.pctDrawn<=100&&!['Grand Total','Subtotal','Draw Choice','See season dates for locations'].includes(r.wmu)&&!['Grand Total','Subtotal','Draw Choice'].includes(r.huntCode));
const start=source.indexOf('function abHistoricalChoices('),end=source.indexOf('// ── CARD RENDERING');
assert(start>=0&&end>start);
const cards=new Function('AB_DATA','let _abAllCardsCache=null;const abProfile={priorities:{test:5}},AB_HARVEST={};function getAbPriorityKey(){return "test"}\n'+source.slice(start,end)+'\nreturn buildABCards();')(AB_DATA);
assert(cards.length>0);
const sheep=cards.find(c=>c.wmu==='438'&&c.draw==='WMU 438 Trophy Sheep Draw');
assert(sheep);
assert.deepEqual(sheep.latestChoices.map(c=>c.choice),['710','711','712']);
assert.deepEqual(sheep.latestChoices.map(c=>c.years.find(y=>y.year===2024)?.quota),[5,5,5]);
for(const c of cards)for(const ch of c.historicalChoices)for(const y of ch.years){
  assert(y.points.every(p=>p.drawApplicants<=p.totalApplicants&&p.totalApplicants>=0));
  assert(y.drawn<=y.total);
}
const index=JSON.parse(fs.readFileSync('ab-hunt-zones/index.json','utf8'));
assert.equal(index.metadata.edition,2026);
assert.equal(Object.keys(index.choices).length,977);
const catSrc=source.match(/const codes=(\{[^;\n]+\});/);
assert(catSrc);
const codes=JSON.parse(catSrc[1].replace(/'/g,'"'));
let matched=0,missing=[];
for(const c of cards)for(const ch of c.latestChoices){
 const type=c.draw.toLowerCase().replace(/-/g,' ').replace(/\s+draw$/,'').replace(/\s+/g,' ').trim();
 const key=codes[type]+'-'+ch.choice;
 if(index.choices[key])matched++;
 else missing.push({draw:c.draw,wmu:c.wmu,choice:ch.choice});
}
assert(matched>=850,'Unexpected reduction in official boundary coverage');
console.log(JSON.stringify({cards:cards.length,matched,missing,officialChoices:Object.keys(index.choices).length},null,2));

const elk=cards.find(c=>c.wmu==='509'&&c.draw==='Antlered Elk Draw');
assert(elk);
assert.equal(elk.latestChoices.length,1);
const elk2024=elk.latestChoices[0].years.find(y=>y.year===2024);
assert.equal(elk2024.quota,25);
assert.equal(elk2024.total,270);
assert.equal(elk2024.drawn,25);
assert.equal(elk2024.minPriority,3);
assert.deepEqual(elk2024.points.find(p=>p.pointBalance===3),{pointBalance:3,totalApplicants:34,drawApplicants:6});
const shape=JSON.parse(fs.readFileSync('ab-hunt-zones/18-509.geojson','utf8'));
assert.equal(shape.features[0].properties.drawChoice,'509');
assert.equal(shape.features[0].properties.drawCode,18);
assert.deepEqual(shape.features[0].properties.areas,['509']);
console.log('PASS: WMU 509 official boundary and source data');

 
// Reconcile by exact draw code + choice, not by WMU alone. Keep the official
// geometry catalogue distinct from historical draw statistics and season rules.
const historicalKeys=new Set(cards.flatMap(c=>{
 const type=c.draw.toLowerCase().replace(/-/g,' ').replace(/\s+draw$/,'').replace(/\s+/g,' ').trim();
 return c.latestChoices.map(ch=>codes[type]+'-'+ch.choice);
}));
const officialKeys=Object.keys(index.choices);
const officialOnly=officialKeys.filter(k=>!historicalKeys.has(k));
const reconciled=officialKeys.filter(k=>historicalKeys.has(k));
assert.equal(reconciled.length+officialOnly.length,977);
console.log('AB_CATALOGUE_RECONCILIATION',JSON.stringify({officialGeometryChoices:officialKeys.length,matchedUniqueChoices:reconciled.length,officialChoicesWithoutMatchingLatestHistory:officialOnly,historyWithoutOfficialBoundary:[...historicalKeys].filter(k=>!index.choices[k])}));

// Execute the production main-map controller in an isolated DOM/Mapbox
// contract harness using the real imported WMU 509 geometry. This does not
// claim tile rendering or replace the real-browser responsive suite.
async function testMainMapChoice(){
 const marker=source.indexOf('function initABMainMapChoices(){');
 const end=source.indexOf("if(typeof fullMapShowResults!=='function'||document.readyState",marker);
 assert(marker>=0&&end>marker,'Main map controller missing');
 class Element{
   constructor(tag,text,cls){this.tagName=tag;this.textContent=text||'';this.className=cls||'';this.children=[];this.style={};this.value='';this.hidden=false;this.isConnected=true}
   append(...children){this.children.push(...children)}
   replaceChildren(...children){this.children=children}
   get firstChild(){return this.children[0]}
   setAttribute(k,v){this[k]=v}
   before(el){this.previous=el}
   remove(){this.isConnected=false}
 }
 const grid=new Element('div'),layers=new Map(),sources=new Map(),handlers=new Map(),requests=[];
 const map={
   fitCount:0,isStyleLoaded:()=>true,
   getSource:k=>sources.get(k),addSource:(k,v)=>sources.set(k,v),removeSource:k=>sources.delete(k),
   getLayer:k=>layers.get(k),addLayer:v=>layers.set(v.id,v),removeLayer:k=>layers.delete(k),
   on:(event,fn)=>handlers.set(event,fn),off:(event,fn)=>{if(handlers.get(event)===fn)handlers.delete(event)},
   fitBounds(){this.fitCount++}
 };
 const officialShape=JSON.parse(fs.readFileSync("ab-hunt-zones/19-111.geojson","utf8"));
 const env={grid,map,elk,index,shape,officialShape,requests,locked:true,Element};
 const setup=new Function('env',`
  const {grid,map,elk,index:catalog,shape,officialShape,requests,Element}=env;
  const window={HSResearchPreview:{locked:()=>env.locked},HSABOfficialCatalogue:{species:name=>/elk/i.test(name)?"Elk":""}};
  const document={getElementById:()=>grid};
  const node=(...a)=>new Element(...a),button=t=>node('button',t);
  const category=()=>18,historyFor=c=>c.latestChoices,root='/ab-hunt-zones/';
  const index=async()=>catalog;
  const fetch=async url=>{requests.push(url);return {ok:true,json:async()=>url.includes("19-111")?officialShape:shape}};
  let fullMapProvince='AB',fullMapInstance=map,fullMapSelRegions=new Set(['509']);
  function buildABCards(){return [elk]}
  function abCardMatchesWMU(c,id){return c.wmu===id}
  function _fullMapDrawMatchesSpeciesName(){return true}
  function openABDrawDetailFromMap(draw,wmu){env.opened=[draw,wmu]}
  function fullMapShowResults(){}
  function fullMapHideResults(){}
  function fullMapSetProvince(p){fullMapProvince=p}
  `+source.slice(marker,end)+`
  initABMainMapChoices();
  return {show:()=>fullMapShowResults(),hide:()=>fullMapHideResults(),province:p=>fullMapSetProvince(p),selectArea:id=>{fullMapSelRegions=new Set([id]);fullMapShowResults()}};
 `);
 const api=setup(env);api.show();
 const panel=grid.previous,selector=panel.children[0].children[0],status=panel.children[1],open=panel.children[2];
 assert.equal(selector.children[1].value,'18-509');
 selector.value='18-509';await selector.onchange();
 assert.equal(requests.length,0,'Locked hunt must not fetch geometry');
 assert.equal(open.hidden,false);assert.match(status.textContent,/Unlock/);
 open.onclick();assert.deepEqual(env.opened,[elk.draw,elk.wmu]);
 env.locked=false;await selector.onchange();
 assert.deepEqual(requests,['/ab-hunt-zones/18-509.geojson']);
 assert.equal(sources.get('hs-ab-official-choice').data.features[0].properties.drawChoice,'509');
 assert(layers.has('hs-ab-official-choice-line'));assert.equal(map.fitCount,1);
 assert.match(status.textContent,/Official 2026 boundary/);
 sources.clear();layers.clear();handlers.get('style.load')();
 assert(layers.has('hs-ab-official-choice-line'),'Boundary must survive basemap changes');
 selector.value='';await selector.onchange();
 assert.equal(sources.size,0);assert.equal(layers.size,0);
 selector.value='18-509';await selector.onchange();
 api.selectArea('624');await Promise.resolve();
 assert(selector.children.some(x=>x.value==='19-111'));assert(selector.children.some(x=>x.value==='19-117'));
 env.locked=true;selector.value='19-111';await selector.onchange();
 assert.equal(sources.get('hs-ab-official-choice').data.features[0].properties.drawChoice,'111');
 assert.match(status.textContent,/Historical draw statistics unavailable/);
 api.province('BC');assert.equal(sources.size,0);assert.equal(handlers.size,0);assert.equal(panel.isConnected,false);
 console.log('PASS: Alberta main map exact boundary, credit gate, basemap restore and province cleanup');
}
testMainMapChoice().catch(e=>{console.error(e);process.exitCode=1});
