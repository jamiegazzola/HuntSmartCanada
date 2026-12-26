// Alberta general seasons: data checks for the guide parse, law check, birds, closures and the site bundle.
// Run after: parse-alberta-seasons.py, parse-alberta-law.py, parse-alberta-birds.py, build-ab-lawcheck.py, build-ab-closures.py,
// build-ab-gos.py and install-yt-ab-gos.cjs (or refresh-local-gos.cjs on the local preview).
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const J=f=>JSON.parse(fs.readFileSync('source-data/alberta-harvest/'+f,'utf8'));
const guide=J('ab-seasons-2026.json'),law=J('ab-law-schedule15.json'),birds=J('ab-birds-2026.json'),chk=J('ab-lawcheck.json'),clos=J('ab-closures.json'),panel=J('ab-gos-panel.json');
const g=(sp,u,pred=()=>true)=>guide.rows.filter(r=>r.species===sp&&r.units.includes(u)&&pred(r));
// guide parse: spot checks against the 2026 guide pages
assert.ok(guide.rows.length>=180,'guide rows');
assert.deepEqual(g('Black Bear','212',r=>r.type==='Fall season')[0].archery[0].dates,[['Sept 1','Nov 30']],'p58: WMU 212 fall bear is archery only');
assert.equal(g('Black Bear','212',r=>r.type==='Fall season')[0].general.length,0);
assert.ok(g('Elk','520',r=>r.type==='Antlerless'&&r.page===56).length,'p56 last elk row (antlerless 520...) kept');
assert.ok(g('Elk','302',r=>r.type==='Antlerless')[0].general.some(s=>s.dates[0][0]==='Feb 1'),'p52 antlerless elk 302 keeps Feb 1 - 28');
assert.ok(g('Elk','300',r=>/WMU 300/.test(r.type))[0].general.every(s=>s.draw),'p60 WMU 300 elk is special licence');
assert.ok(g('Moose','728').length&&g('White-tailed Deer','730').length,'p60 CFB Wainwright seasons');
assert.equal(new Set(guide.rows.filter(r=>r.species==='Pronghorn').flatMap(r=>r.units)).size,23,'pronghorn WMUs');
const c2=guide.rows.find(r=>r.type==='Class 2 sheep (ewe) special licence');
assert.ok(!c2.units.includes('422')&&!c2.units.includes('438'),'class 2 sheep: 422A and 438A are partial areas, not whole WMUs');
// law parse
assert.equal(law.currentTo,'June 11, 2025');
assert.ok(law.rows.some(r=>r.table==='4'&&r.units.includes('353')),'Table 4 special seasons parsed');
const m531=law.rows.find(r=>r.table==='1E'&&r.species==='Moose'&&r.units.includes('531')&&r.general.length);
assert.ok(m531&&m531.general[0].draw,'superscript 4.001 footnote keeps moose 531 draw flag');
assert.ok(!law.rows.some(r=>r.table==='1B'&&r.species==='White-tailed Deer'),'the archived law copy has no Parkland WTD rows (reported, not hidden)');
// birds
assert.equal(birds.rows.length,25);assert.equal(birds.lawRows.length,25);
assert.ok(birds.rows.find(r=>r.species==='Wild Turkey').draw&&birds.lawRows.find(r=>r.species==='Wild Turkey').draw,'turkey is special licence in both');
// law check
const kinds=chk.cards.reduce((a,c)=>(a[c.kind]=(a[c.kind]||0)+1,a),{});
assert.equal(chk.cards.length,111,'mismatch count');
assert.equal(kinds['law-only']||0,0,'no law-only season left unmatched');
assert.equal(chk.cards.filter(c=>c.species==='White-tailed Deer'&&c.kind==='guide-only'&&(c.unit.startsWith('2')||c.unit==='936')&&/Parkland table/.test(c.why)).length,68);
assert.ok(chk.cards.every(c=>c.why&&c.guide&&c.law),'every card has both versions and a why');
assert.ok(chk.cards.filter(c=>c.kind==='dates').every(c=>!/^That is more/.test(c.why)),'date cards say which dates differ');
assert.ok(!chk.cards.some(c=>c.species==='Black Bear'&&c.unit==='212'),'bear 212 matches once the archery column is right');
// closures: zones only, no road strips
const t=clos.features.map(f=>f.properties.title);
assert.equal(clos.features.filter(f=>f.properties.kind==='NP').length,5,'5 national parks drawn whole');
assert.ok(!t.some(x=>/road|highway|corridor/i.test(x)),'no road strips');
assert.ok(t.includes('CFB Suffield (WMU 732)')&&!t.some(x=>/^Castle Provincial park/.test(x)),'Castle PP is open to hunting; Suffield drawn');
// panel and bundle
assert.ok(panel.birds.length===12&&panel.species.includes('Pronghorn'));
assert.equal(panel.lawcheck.cards.length,chk.cards.length);
assert.ok(panel.areaNotes.some(n=>n.units.includes('438')&&/Cardinal River/.test(n.text)));
const bcBundle=fs.readFileSync('site/bc-open-seasons.js','utf8');
// production: site/ab-gos-loader.js (install-yt-ab-gos.cjs); local preview: inlined in bc-open-seasons.js (refresh-local-gos.cjs)
const bundle=fs.existsSync('site/ab-gos-loader.js')?fs.readFileSync('site/ab-gos-loader.js','utf8'):bcBundle;
assert.ok(!/window\.HS_AB_GOS=/.test(bcBundle),'Alberta data is not inlined in the BC bundle');
assert.ok(!/window\.HS_AB_GOS=/.test(bundle),'Alberta data is not inlined in the BC bundle');
const url=bundle.match(/window\.HS_AB_GOS_URL="([^"]+)"/)[1];
const served=fs.readFileSync('site'+url);
assert.equal(crypto.createHash('sha256').update(served).digest('hex').slice(0,12),url.match(/panel\.([0-9a-f]+)\.json/)[1],'hashed panel asset');
assert.deepEqual(JSON.parse(served),panel,'served panel matches source');
// sheep and goat range (Government of Alberta, Mountain Goat and Sheep Areas)
const rng=JSON.parse(fs.readFileSync('source-data/alberta-harvest/ab-sheep-goat-range.json','utf8'));
assert.ok(rng.features.length===1&&/Open Government Licence/.test(rng.licence),'range layer and licence');
const sheepUnits=new Set(panel.rows.filter(r=>r.species==='Bighorn Sheep').flatMap(r=>r.units));
assert.ok([...sheepUnits].filter(u=>rng.wmuShare[u]).length>=sheepUnits.size-2,'sheep seasons sit inside the mapped range');
assert.ok(rng.wmuShare['408']>=80&&!rng.wmuShare['500'],'range shares look right');
const rurl=bundle.match(/window\.HS_AB_GOS_RANGE="([^"]+)"/)[1];
assert.deepEqual(JSON.parse(fs.readFileSync('site'+rurl)),rng,'served range matches source');
console.log('PASS Alberta general seasons data, law check ('+chk.cards.length+' to check), birds, closures, sheep range and bundle');
