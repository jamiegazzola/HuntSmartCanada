const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('bc-gos-research.js','utf8');
const cases=JSON.parse(src.match(/const pilotCases=(\[.*?\]);/)[1]);
const geo=JSON.parse(src.match(/const pilotGeo=(\{.*?\});/)[1]);
const rows=JSON.parse(fs.readFileSync('bc-open-seasons.js','utf8').match(/const HS_GOS_REFERENCE_ROWS = (\[.*?\]);/)[1]);
assert.equal(cases.length,9);
for(const c of cases.filter(c=>!c.closure))assert(rows.some(r=>r.kind==='partial'&&r.species===c.species&&r.units.includes(c.wmu)),c.wmu);
assert.deepEqual(geo,require('../source-data/bc-harvest/gos-zone-pilot/zones.json'));
assert.equal(geo.features.length,10);assert.deepEqual(geo.features[1].properties.referenceIds,["23","27"]);assert.equal(geo.features[1].properties.boundaryId,"E_7-42A");
const f=geo.features[0];assert.equal(f.properties.wmu,'3-17');assert.equal(f.properties.status,'draft-source');assert(f.properties.georefResidualM<5);
assert(src.includes("['localhost','127.0.0.1'].includes(location.hostname)"));
assert(src.includes('Hunting boundary not mapped'));
for(const c of cases){assert(c.previewImage);assert(fs.existsSync('source-data/bc-harvest/gos-zone-pilot/previews/'+c.previewImage.split('/').pop()));}
assert(geo.features.some(f=>f.properties.wmu==='4-3'&&f.properties.georefResidualM<1));assert(src.includes('event.stopImmediatePropagation();event.preventDefault();selectWMU(id)'));
const sourcePolygons=require('../source-data/bc-harvest/gos-zone-pilot/previews/source-polygons.json');assert.equal(Object.keys(sourcePolygons).length,9);assert.equal(Object.values(sourcePolygons).filter(f=>f.space==='published-map').length,4);for(const f of Object.values(sourcePolygons)){assert(f.path.startsWith('M '));assert(f.viewBox.length===4)}
console.log('PASS nine source-backed local pilot cases, draft provenance, no fabricated geometry, local-only scope');
assert(src.includes('window.HSGOSZoneHover=function(map,event)'));
assert(src.includes('queryRenderedFeatures(event.point,{layers:[pilotLayer]})'));
assert(src.includes(" — GOS zone"));
assert(src.includes('Area restrictions &amp; source'));
assert(!src.includes('Local GOS area preview ·'));
assert(fs.readFileSync('bc-open-seasons.js','utf8').includes('if (window.HSGOSZoneHover?.(map,e))'));
console.log('PASS compact zone card and polygon-first hover label');
assert(!src.includes('Show this area on map'));
assert(!src.includes('data-pilot-clear'));
assert(src.includes('class="pv-zone-select" data-pilot-ref='));
assert(src.includes('aria-pressed='));
assert(src.includes('function selectPilotSeason(ref)'));
assert(src.includes('frame(turf.bbox(v.feature),11)'));
assert(src.includes("selectPilotSeason('overview')"));
console.log('PASS direct season-card selection, cross-WMU fit and full-unit restoration');
assert(src.includes("contextColor:'#8cbd91',contextOpacity:.23,zoneColor:'#236641',zoneOpacity:.55,border:'#c9ae68'"));
assert(src.includes("WMU context (not open area)"));
assert(src.includes("GOS area preview"));
assert(src.includes('pilotStyle.zoneOpacity*opacity'));
assert(src.includes('pilotStyle.hoverBorder'));
assert(src.includes('const oldOpacityForPilot=osApplyOverlayOpacity'));
assert(fs.readFileSync('bc-open-seasons.js','utf8').includes('window.HSGOSClearZoneHover?.(map)'));
console.log('PASS two-layer context, gold boundary, dynamic legend, opacity and hover cleanup');

assert(src.includes('if(source)source.open=true'));
assert(fs.readFileSync('bc-open-seasons.js','utf8').includes('if (window.HSGOSUpdatePilotLegend?.()) return;'));
console.log('PASS missing-boundary fallback and delayed legend protection');

const report=require('../source-data/bc-harvest/gos-zone-pilot/registration.json');
assert.equal(Object.keys(report.cases).length,9);
const findPilot=new Function('pilotGeo','expansion',src.slice(src.indexOf('function expandedBinding('),src.indexOf('function pilotSelection('))+'return pilotFeature')(geo,require('../source-data/bc-harvest/gos-zone-pilot/expanded.json'));
for(const f of geo.features){
 const p=f.properties,s={wmu:p.wmu,sp:p.species};
 for(const id of p.referenceIds)assert.equal(findPilot(s,{id}),f);
 assert.equal(findPilot(s,{id:'unrelated'}),null);
 if(p.status==='diagram-estimate')assert(p.checkM>0);
}
assert.equal(findPilot({wmu:'7-42',sp:'Elk'},{id:'26'}).properties.zone,'B');
assert.equal(findPilot({wmu:'3-32',sp:'Bighorn Mountain Sheep'},{id:'closure'}).properties.closure,true);
console.log('PASS reference-specific selection and exclusion semantics');
const inventory=require('../source-data/bc-harvest/gos-zone-pilot/inventory.json');
const counts={};
for(const e of inventory.entries.filter(e=>e.kind==='partial')){
 const feature=findPilot({wmu:e.units[0],sp:e.species},{id:e.ref});
 assert.equal(!!feature,!!e.boundary,e.ref+' '+e.units[0]);
 if(feature){
  assert.equal(feature.properties.wmu,e.units[0]);
  assert.equal(feature.properties.species,e.species);
  assert(feature.properties.referenceIds.includes(e.ref));
 }
 const kind=feature?'preview':e.status;
 counts[kind]=(counts[kind]||0)+1;
}
assert.deepEqual(counts,{preview:27,'unit-context':9,'review-required':1});
console.log('PASS all 37 season and unit bindings',counts);
