const fs=require('node:fs'),assert=require('node:assert/strict');
const src=fs.readFileSync('bc-gos-research.js','utf8');
const cases=JSON.parse(src.match(/const pilotCases=(\[.*?\]);/)[1]);
const geo=JSON.parse(src.match(/const pilotGeo=(\{.*?\});/)[1]);
const rows=JSON.parse(fs.readFileSync('bc-open-seasons.js','utf8').match(/const HS_GOS_REFERENCE_ROWS = (\[.*?\]);/)[1]);
assert.equal(cases.length,9);
for(const c of cases.filter(c=>!c.closure))assert(rows.some(r=>r.kind==='partial'&&r.species===c.species&&r.units.includes(c.wmu)),c.wmu);
assert.deepEqual(geo,require('../source-data/bc-harvest/gos-zone-pilot/zones.json'));
assert.equal(geo.features.length,5);assert.deepEqual(geo.features[1].properties.referenceIds,["23","27"]);assert.equal(geo.features[1].properties.boundaryId,"E_7-42A");
const f=geo.features[0];assert.equal(f.properties.wmu,'3-17');assert.equal(f.properties.status,'draft-source');assert(f.properties.georefResidualM<5);
assert(src.includes("['localhost','127.0.0.1'].includes(location.hostname)"));
assert(src.includes('Geographic registration unavailable'));
for(const c of cases){assert(c.previewImage);assert(fs.existsSync('source-data/bc-harvest/gos-zone-pilot/previews/'+c.previewImage.split('/').pop()));}
assert(geo.features.some(f=>f.properties.wmu==='4-3'&&f.properties.georefResidualM<1));assert(src.includes('event.stopImmediatePropagation();event.preventDefault();selectWMU(id)'));
const sourcePolygons=require('../source-data/bc-harvest/gos-zone-pilot/previews/source-polygons.json');assert.equal(Object.keys(sourcePolygons).length,9);assert.equal(Object.values(sourcePolygons).filter(f=>f.space==='published-map').length,4);for(const f of Object.values(sourcePolygons)){assert(f.path.startsWith('M '));assert(f.viewBox.length===4)}
console.log('PASS nine source-backed local pilot cases, draft provenance, no fabricated geometry, local-only scope');
assert(src.includes('window.HSGOSZoneHover=function(map,event)'));
assert(src.includes('queryRenderedFeatures(event.point,{layers:[pilotLayer]})'));
assert(src.includes("+' — GOS zone</b>'"));
assert(src.includes('Area restrictions &amp; source'));
assert(!src.includes('Local GOS area preview ·'));
assert(fs.readFileSync('bc-open-seasons.js','utf8').includes('if (window.HSGOSZoneHover?.(map,e))'));
console.log('PASS compact zone card and polygon-first hover label');
