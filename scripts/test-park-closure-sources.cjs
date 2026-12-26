'use strict';
// No park may be shown as closed to hunting without its sources.
// Checks every closure the map draws (site/gos-zone-pilot/restrictions-by-unit) plus the build audit:
//  1. Every park-type closure (park, conservancy, protected area, recreation area, ecological reserve) cites
//     an official source URL.
//  2. Every year-round Park Act closure (PKW) carries the full evidence set: s.29(1) and Schedule B on bclaws
//     (or the Ecological Reserve Regulation), the park's BC Parks page (unless BC Parks has none), and a
//     verification record dated and showing BC Parks does not say hunting is allowed.
//  3. No park whose BC Parks record says hunting is allowed is drawn as closed (audit status 'conflict'
//     must never be drawn), and each conflict keeps its evidence.
//  4. Regression pins from the 2026-12-24 audit (South Chilcotin Mountains Park in 3-32 and others).
// Run: node scripts/test-park-closure-sources.cjs
const fs = require('node:fs'), path = require('node:path'), assert = require('node:assert/strict');
process.chdir(path.resolve(__dirname, '..'));
const dir = 'site/gos-zone-pilot/restrictions-by-unit/';
const audit = JSON.parse(fs.readFileSync('source-data/bc-harvest/gos-zone-pilot/park-weapon-audit.json', 'utf8')).units;
const bySid = new Map(audit.map(a => [a.sid, a]));

const OFFICIAL = /^https:\/\/(www\.bclaws\.gov\.bc\.ca|www2\.gov\.bc\.ca|bcparks\.ca|parks\.canada\.ca|laws-lois\.justice\.gc\.ca)\//;
const PARKISH = /\b(park|conservancy|protected area|recreation area|ecological reserve|national park reserve)\b/i;
const OPEN_STATES = new Set(['says-open', 'hidden-says-open']);
const errors = [];
const fail = (f, why) => errors.push(`${f.properties.id} "${f.properties.title}" (${f.properties.wmu}): ${why}`);

let closures = 0, parkClosures = 0, pkw = 0;
const drawnSids = new Set();
for (const name of fs.readdirSync(dir).filter(n => n.endsWith('.json'))) {
  for (const f of JSON.parse(fs.readFileSync(dir + name, 'utf8')).features) {
    const p = f.properties;
    if (p.category !== 'closure') continue;
    closures++;
    const isPkw = /^PKW /.test(p.id);
    if (!isPkw && !PARKISH.test(`${p.title} ${p.label}`)) continue;
    parkClosures++;
    // 1. any park-type closure needs an official source
    const urls = [p.source, p.regulation, ...(p.sources || []).map(s => s.url)].filter(Boolean);
    if (!urls.some(u => OFFICIAL.test(u))) fail(f, 'no official source URL');
    if (!isPkw) continue;
    // 2. Park Act / ecological reserve closures: full evidence set
    pkw++;
    const sid = Number(p.id.split(' ')[1]);
    drawnSids.add(sid);
    const a = bySid.get(sid);
    if (!a) { fail(f, 'not in park-weapon-audit.json'); continue; }
    const isER = a.status === 'ecological-reserve';
    const src = p.sources || [];
    if (!Array.isArray(p.sources) || src.length < (isER ? 1 : 2)) { fail(f, 'missing sources list'); continue; }
    for (const s of src) if (!s.label || !OFFICIAL.test(s.url || '')) fail(f, `source without label/official URL: ${JSON.stringify(s)}`);
    if (isER) {
      if (!src.some(s => /statreg\/196_2023/.test(s.url))) fail(f, 'ecological reserve closure must cite B.C. Reg. 196/2023');
    } else {
      if (!src.some(s => /statreg\/180_90_01#section29/.test(s.url))) fail(f, 'must cite s.29(1) of B.C. Reg. 180/90');
      if (!src.some(s => /statreg\/180_90_03/.test(s.url) && /not listed/.test(s.label))) fail(f, 'must cite Schedule B (not listed)');
    }
    const v = p.verification || {};
    if (!/^\d{4}-\d{2}-\d{2}$/.test(v.checked || '')) fail(f, 'missing verification date');
    if (!v.bcparks) fail(f, 'missing BC Parks check');
    if (OPEN_STATES.has(v.bcparks)) fail(f, `drawn closed but BC Parks says hunting is allowed (${v.bcparks})`);
    if (v.bcparks !== 'no-page' && !src.some(s => /^https:\/\/bcparks\.ca\/[^/]+\/$/.test(s.url))) fail(f, 'must link the park\'s BC Parks page');
    if (!['closed', 'ecological-reserve', 'partial'].includes(a.status)) fail(f, `audit status is "${a.status}", not a verified closure`);
  }
}

// 3. conflicts are never drawn and keep their evidence
const conflicts = audit.filter(a => a.status === 'conflict');
for (const a of conflicts) {
  if (drawnSids.has(a.sid)) errors.push(`${a.name}: conflicting sources but drawn as closed`);
  if (!a.bcparks || !/^https:\/\/bcparks\.ca\//.test(a.bcparks.url || '') || !a.bcparks.text) errors.push(`${a.name}: conflict without BC Parks evidence`);
}
for (const a of audit) if (a.status === 'closed' && OPEN_STATES.has(a.bcparks?.state)) errors.push(`${a.name}: audit says closed but BC Parks says open`);

// 4. regression pins (2026-12-24 audit)
const pin = (sid, name, want) => {
  const a = bySid.get(sid);
  assert(a, `${name} missing from audit`);
  assert(want.includes(a.status), `${name}: status ${a.status}, expected ${want.join('/')}`);
  if (!want.includes('closed')) assert(!drawnSids.has(sid), `${name} must not be drawn as closed`);
};
pin(5378, 'South Chilcotin Mountains Park (3-32)', ['conflict']);      // BC Parks: hunting allowed in parts
pin(5373, 'Bridge River Delta Park (3-32)', ['conflict']);
pin(5374, 'Fred Antoine Park (3-32)', ['conflict']);
pin(5377, 'Yalakom Park (3-32)', ['conflict']);
pin(5456, 'Klinse-Za/Twin Sisters Park', ['conflict']);
pin(1078, 'Shuswap Lake Marine Park - Woods Landing South Site', ['schedule-b']); // truncated registry name bug
pin(5375, 'French Bar Creek Park (3-32)', ['closed']);
assert(drawnSids.has(5375), 'French Bar Creek Park should still be drawn as a verified closure');

if (errors.length) {
  console.error(errors.slice(0, 40).join('\n'));
  console.error(`FAIL: ${errors.length} problem(s)`);
  process.exit(1);
}
console.log(`PASS park closure sources: ${pkw} Park Act/ecological-reserve closure shapes and ${parkClosures - pkw} other park-type closures all sourced; ${conflicts.length} parks with conflicting sources not drawn; ${closures} closures checked`);
