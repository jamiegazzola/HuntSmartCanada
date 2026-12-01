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
