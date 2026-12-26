const fs=require('node:fs'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const p='source-data/bc-harvest/gos-zone-pilot/';
const audit=JSON.parse(fs.readFileSync(p+'restriction-coverage.json'));
const areas=JSON.parse(fs.readFileSync(p+'restrictions-province.json')).features;
areas.push(...JSON.parse(fs.readFileSync(p+'species-closures.json')));
audit.units['3-32'].areas++;audit.areaFeatures++;
for(const f of JSON.parse(fs.readFileSync(p+'national-context.json'))){areas.push(f);audit.units[f.properties.wmu].areas++;audit.areaFeatures++}
const parks=JSON.parse(fs.readFileSync(p+'park-closures.json'));
for(const f of parks){areas.push(f);audit.units[f.properties.wmu].areas++;audit.areaFeatures++}
// Seasonal park closures: official boundaries, clipped to cited M.U.s, dated, and flagged when sources disagree.
const parkAudit=JSON.parse(fs.readFileSync(p+'park-closure-audit.json'));
assert.equal(parkAudit.length,72);
for(const f of parks){const q=f.properties;assert.equal(q.category,'closure');assert(q.dates&&q.lawKey&&q.featureId);
 const a=parkAudit.find(r=>r.lawKey===q.lawKey);assert((a.actualUnits||a.units).includes(q.wmu));assert.equal(Boolean(q.reviewNote),a.issues.length>0||Boolean(a.citationMismatch));}
// Decision 2026-12-20: parks are mapped where their official boundary lies; mismatched citations are noted.
assert(parkAudit.find(a=>a.name==='Simson Park').actualUnits.includes('2-16'));
assert.deepEqual([...parkAudit.find(a=>a.name==='Wells Gray Park').actualUnits].sort(),['3-45','3-46']);
// National parks: federal no-hunting rule, year-round.
for(const f of JSON.parse(fs.readFileSync(p+'national-context.json'))){assert.equal(f.properties.category,'closure');assert.match(f.properties.description,/SOR\/81-401\) s\.4\(1\)\(a\)/);}
// Official closed-area geoPDFs (registration residual < 1 m) and synopsis-map estimates (checkpoint error <= 1 500 m).
const closedGeo=JSON.parse(fs.readFileSync(p+'closed-area-geopdfs.json'));
assert(closedGeo.length>=15&&closedGeo.every(f=>f.properties.georefResidualM<1&&f.properties.category==='closure'));
// A geoPDF paired with a synopsis map links to the synopsis page that carries that map's caption.
assert(closedGeo.every(f=>!f.properties.synopsisId||/^https:\/\/www2\.gov\.bc\.ca\/.+\.pdf#page=\d+$/.test(f.properties.synopsis)));
assert(!closedGeo.some(f=>f.properties.synopsisId==='B13'));  // 5.1-13 Squamish River Valley is not synopsis Map B13
const geoKeys=new Set(closedGeo.map(f=>f.properties.synopsisId).filter(Boolean));
const synEst=JSON.parse(fs.readFileSync(p+'synopsis-georef.json')).filter(f=>!geoKeys.has(f.properties.synopsisId));
assert(synEst.every(f=>f.properties.checkM<=1500&&f.properties.controls>=3&&/estimated/.test(f.properties.label)));
// Park weapon-discharge closures (B.C. Reg. 180/90 s.29: parks not in Schedule B) and ecological reserves (B.C. Reg. 196/2023).
const parkWeapon=JSON.parse(fs.readFileSync(p+'park-weapon-closures.json'));
// 589 since 2026-12-24: 26 parks whose BC Parks page says hunting is allowed are no longer drawn (test-park-closure-sources.cjs).
assert(parkWeapon.length>=580&&parkWeapon.every(f=>f.properties.category==='closure'&&/^PKW /.test(f.properties.id)&&f.properties.featureId));
// Closed Areas Regulation (B.C. Reg. 76/84) sections rebuilt from official GIS; each traces to a parsed current section.
const car=JSON.parse(fs.readFileSync(p+'closed-areas-regulation.json'));assert.equal(car.length,253); // 250 + Sch 3 s.67-69 (B.C. Reg. 97/2026)
const closedRebuilt=JSON.parse(fs.readFileSync(p+'closed-areas-rebuilt.json'));
const carIds=new Set(car.map(r=>r.schedule+'-'+r.section));
assert(closedRebuilt.every(f=>/^CAR /.test(f.properties.id)&&carIds.has(f.properties.id.slice(4))&&f.properties.category==='closure'));
// Ospika River goat closure below 1 200 m: Freshwater Atlas watershed x NRCan MRDEM-30.
const ospika=JSON.parse(fs.readFileSync(p+'ospika-goat-closure.json'));
assert(ospika.length===1&&ospika[0].properties.wmu==='7-37'&&/below 1 200 m/.test(ospika[0].properties.title));
// Decision 2026-12-21: road and highway strips (within 400 m of a road) are not drawn; only real closed zones.
const roadStrip=f=>{const q=f.properties,t=q.title||'',l=q.label||'';return /within 400 m of highlighted roads?$|within 400 m of highlighted roads? \(shot only\)$/i.test(l)||(/^CAR /.test(q.id)&&/highway|forest service road/i.test(t))};
const strips=[...closedGeo,...synEst,...parkWeapon,...closedRebuilt,...ospika].filter(roadStrip);
assert.equal(strips.length,79);assert(!strips.some(f=>f.properties.id==='Map B33'));
for(const f of [...closedGeo,...synEst,...parkWeapon,...closedRebuilt,...ospika].filter(f=>!roadStrip(f))){areas.push(f);audit.units[f.properties.wmu].areas++;audit.areaFeatures++}
// Ledger: every WMU audited, every assignment has one of four statuses, all 55 unassigned clauses resolved.
const ledger=JSON.parse(fs.readFileSync(p+'restriction-ledger.json'));
assert.equal(Object.keys(ledger.units).length,225);
assert(ledger.entries.every(e=>ledger.statuses.includes(e.status)&&ledger.categories.includes(e.category)&&e.evidence.length));
assert.equal(Object.keys(ledger.unassignedResolutions).length,55);
assert(Object.values(ledger.unassignedResolutions).every(r=>r.units.length||r.how==='province-wide'));
assert(ledger.entries.filter(e=>e.status==='verified-mapped').every(e=>e.mapped.length));
// Every WMU, including 2-1 (E.C. Manning Park, re-checked 2026-12-20), has at least one ledger entry.
assert(ledger.entries.some(e=>e.wmu==='2-1'));
// Region 5 deer: legal text governs.
assert(ledger.entries.filter(e=>['5-7','5-8','5-9'].includes(e.wmu)&&e.notes.some(n=>n.startsWith('Legal text governs'))).every(e=>e.status==='verified-not-mapped'));
// Older-edition GIS routes: shown only where checked against the current official GeoBC map (28 of 38); the rest stay flagged.
const editionCheck=require('../source-data/bc-harvest/gos-zone-pilot/mvpr-edition-check.json');
const confirmedEdition=new Set(editionCheck.filter(r=>r.verdict==='confirmed').map(r=>r.key.slice(6)+'@'+r.wmu));
assert.equal(editionCheck.length,38);assert.equal(confirmedEdition.size,28);
assert(editionCheck.filter(r=>r.verdict==='confirmed').every(r=>r.printedMap===r.lawMap&&r.within50m>=.95&&r.colourMatchesStatus&&r.registrationResidualM<5));
const routeFile=require('../source-data/bc-harvest/gos-zone-pilot/routes.json').features;
const otherEdition=routeFile.filter(f=>/GIS line cites Map/.test(f.properties.description));
assert.equal(otherEdition.length,28);assert(otherEdition.every(f=>confirmedEdition.has(f.properties.id.slice(6)+'@'+f.properties.wmu)));
assert.equal(ledger.entries.filter(e=>e.key.startsWith('MVPR-R')&&e.status==='unresolved'&&e.notes.some(n=>n.startsWith('FLAGGED'))).length,10);
// Current MVP Regulation governs: sections repealed by B.C. Reg. 97/2026 leave the active list; GIS spill into unnamed WMUs is not a closure there.
assert(ledger.repealedInGis.length>=5&&ledger.repealedInGis.every(r=>/Repealed/.test(r.citation)));
assert(!ledger.entries.some(e=>ledger.repealedInGis.some(r=>r.key===e.key)));
assert(ledger.notInForceInWmu.every(x=>!ledger.entries.some(e=>e.key===x.key&&e.wmu===x.wmu)));
// Every Closed Areas section has a status and a WMU.
assert.equal(new Set(ledger.entries.filter(e=>e.key.startsWith('CAR-')).map(e=>e.key)).size,253);
assert(ledger.entries.every(e=>!e.wmu.endsWith('-0')));
const recon=JSON.parse(fs.readFileSync('site/gos-zone-pilot/reconciliation.json'));
assert.equal(recon.unassigned.length,0);assert.equal(recon.other.length,14);
const routes=JSON.parse(fs.readFileSync(p+'routes.json')).features;
const baseline=JSON.parse(fs.readFileSync(p+'restrictions-pilot-baseline.json')).features;
assert.equal(Object.keys(audit.units).length,225);
assert.equal(areas.length,audit.areaFeatures);assert.equal(routes.length,audit.routeFeatures);
const ids=new Set(areas.map(f=>f.properties.wmu+'|'+f.properties.id));
assert.equal(ids.size,areas.length);
for(const f of baseline)assert(ids.has(f.properties.wmu+'|'+f.properties.id));
for(const f of [...areas,...routes]){
 const p=f.properties;assert(audit.units[p.wmu]);assert(p.source&&p.regulation&&p.reference&&p.dates&&p.description);
 assert(['Polygon','MultiPolygon','LineString','MultiLineString'].includes(f.geometry.type));
}
const bundle=fs.readFileSync('site/bc-gos-research.js','utf8');
// Since the 2026-12 speed work the overlay data is a separate JSON (HS_GOS_EXPANSION_URL); older bundles embed it.
const embedded=JSON.parse(bundle.split('const extraBoundaries=')[1].split(';\n')[0]);
const overlayUrl=(bundle.match(/window\.HS_GOS_EXPANSION_URL="([^"]+)"/)||[])[1];
const index=(embedded||JSON.parse(fs.readFileSync('site'+overlayUrl,'utf8'))).restrictionIndex;
assert.equal(Object.keys(index).length,225);
for(const [u,c] of Object.entries(audit.units)){
 const i=index[u],expected=[...areas,...routes].filter(f=>f.properties.wmu===u);
 assert.equal(i.count,c.areas+c.routes);assert.equal(i.count,expected.length);
 assert.equal(i.review,audit.review.filter(r=>r.units.includes(u)).length);
 if(!i.count){assert.equal(i.url,null);continue;}
 const file=fs.readFileSync('site'+i.url,'utf8'),data=JSON.parse(file);
 assert(i.url.includes(crypto.createHash('sha256').update(file).digest('hex').slice(0,12)));
 assert.equal(data.features.length,i.count);
 // Served files round coordinates to 7 decimals (~1 cm); compare with the same rounding.
 const round=v=>typeof v==='number'?Math.round(v*1e7)/1e7:Array.isArray(v)?v.map(round):v;
 assert.deepEqual(data.features.map(f=>f.geometry.coordinates),expected.map(f=>round(f.geometry.coordinates)));
 assert.deepEqual(data.features.map(f=>f.geometry.type),expected.map(f=>f.geometry.type));
 assert(data.features.every(f=>f.properties.wmu===u));
}
console.log('PASS all 225 unit manifests, source links, feature counts, pilot preservation, WMU-specific assets and geometry integrity');
