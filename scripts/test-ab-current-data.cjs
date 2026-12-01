'use strict';
const fs=require('node:fs'),assert=require('node:assert/strict');
const raw=JSON.parse(fs.readFileSync('site/AlbertaData.json','utf8'));
assert.equal(raw.length,58483);assert.equal(Math.max(...raw.map(r=>r.year)),2026);
const newer=raw.filter(r=>r.year>=2025);assert.equal(newer.length,16027);
assert.equal(newer.filter(r=>r.year===2025).length,7766);assert.equal(newer.filter(r=>r.year===2026).length,8261);
for(const r of newer){assert.equal(r.drawApplicants+r.unsuccessful,r.totalApplicants);assert(!r.huntCode.startsWith('999'));assert(r.sourceDraw);assert(r.year===2025||r.season);}
const cardsSource=fs.readFileSync('ab-cards.js','utf8');const begin=cardsSource.indexOf('function abHistoricalChoices('),end=cardsSource.indexOf('// ── CARD RENDERING');
const filtered=raw.filter(r=>r.wmu&&!r.wmu.includes('*')&&r.pctDrawn<=100&&!['Grand Total','Subtotal','Draw Choice','See season dates for locations'].includes(r.wmu)&&!['Grand Total','Subtotal','Draw Choice'].includes(r.huntCode));
const cards=new Function('AB_DATA','let _abAllCardsCache=null;const abProfile={priorities:{}},AB_HARVEST={};function getAbPriorityKey(){return null}\n'+cardsSource.slice(begin,end)+'\nreturn buildABCards();')(filtered);
assert(cards.every(c=>c.latestYear===2026));assert.equal(new Set(cards.map(c=>c.species+'||'+c.wmu)).size,496);
const elk=cards.find(c=>c.species==='Elk'&&c.draw==='Antlered Elk Draw'&&c.wmu==='110');assert(elk);const e=elk.latestChoices.find(c=>c.choice==='110').years.find(y=>y.year===2026);assert.deepEqual([e.quota,e.total,e.drawn,e.minPriority],[4,30,4,5]);
const sheep=cards.find(c=>c.draw==='WMU 438 Trophy Sheep Draw'&&c.wmu==='438');assert(sheep);assert.equal(sheep.displayDraw,'WMU 438 Class 1 Sheep Draw');assert.deepEqual(sheep.latestChoices.map(ch=>ch.choice),['710','711','712']);assert(sheep.latestChoices.every(ch=>ch.years.find(y=>y.year===2026)?.quota===5));
const source=JSON.parse(fs.readFileSync('site/ab-draw-import-provenance.json','utf8'));assert.equal(source.sources.length,18);assert.equal(source.issues.length,4);
const area212=cards.find(c=>c.draw==='WMU 212 Antlerless Elk Draw'&&c.wmu==='212');assert(area212.latestChoices.some(ch=>ch.years.some(y=>y.year===2025&&y.issues.length)));
const data=JSON.parse(fs.readFileSync('site/ab-harvest-history.json','utf8'));assert.equal(data.edition,2025);assert.equal(data.species.elk['102']['2025'],34);assert.equal(data.species.moose['102']['2025'],100);assert.equal(data.species.mule_deer['102']['2025'],21);assert.equal(data.species.white_tailed_deer['102']['2025'],20);assert.equal(data.species.antelope['104/106/112']['2025'],86);assert(!data.species.antelope['104']?.['2025']);assert(!data.species.moose['936']?.['2025']);
const index=JSON.parse(fs.readFileSync('ab-hunt-zones/index.json','utf8'));const codes=JSON.parse(cardsSource.match(/const codes=(\{[^;\n]+\});/)[1].replace(/'/g,'"'));let matched=new Set(),unmatched=new Set();for(const c of cards){const code=codes[c.draw.toLowerCase().replace(/-/g,' ').replace(/\s+draw$/,'').replace(/\s+/g,' ').trim()];for(const ch of c.latestChoices){const k=code+'-'+ch.choice;(index.choices[k]?matched:unmatched).add(k);}}
console.log('AB_CURRENT_CATALOGUE '+JSON.stringify({cards:cards.length,activePairs:496,matched:matched.size,unmatched:[...unmatched].sort(),terrainMissing:source.terrainMissing}));
assert(matched.size>=850);
console.log('PASS 2025/26 exact choice data, source discrepancies and 2025 resident harvest history');
