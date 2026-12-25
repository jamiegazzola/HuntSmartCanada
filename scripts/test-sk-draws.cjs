#!/usr/bin/env node
// Saskatchewan draw data checks (source-data/saskatchewan/sk-draws.json from the official results PDFs).
//  1. every priority-pool block adds up (Legacy + Super A + A + B + C + D = total); CA family split adds up
//  2. the 2026-27 Hunters Guide tentative quotas match the 2026 results quotas
//  3. every 2026 draw hunt shown on the map has a zone (Greenwater Lake Provincial Park hunts are listed without shading)
//  4. every results file is an official Saskatchewan HAL (saskatchewanhal.ca) results PDF
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'source-data', 'saskatchewan');
const d = JSON.parse(fs.readFileSync(path.join(dir, 'sk-draws.json'), 'utf8'));
const panel = JSON.parse(fs.readFileSync(path.join(dir, 'sk-draws-panel.json'), 'utf8'));
const raw = JSON.parse(fs.readFileSync(path.join(dir, 'sk-seasons-raw.json'), 'utf8'));
const fail = [];
const P = d.pools;
for (const h of d.hunts) for (const k of ['applied', 'drawn', 'unsuccessful', 'other']) {
  const b = h[k]; if (!b) continue;
  if ('legacy' in b && P.reduce((a, p) => a + b[p], 0) !== b.total) fail.push(`${h.year} ${h.species} ${h.hunt} ${k}: pools do not add up`);
  if ('familySponsored' in b && b.familySponsored + b.notFamilySponsored !== b.total && !(h.year === 2026 && h.residency === 'CA')) fail.push(`${h.year} CA ${h.hunt} ${k}: family split`);
}
const years = new Set(d.hunts.map(h => h.year));
if (![2022, 2023, 2024, 2025, 2026].every(y => years.has(y))) fail.push('missing years ' + [...years]);
if (d.hunts.length < 1700) fail.push('only ' + d.hunts.length + ' hunts');
const SP = [['either-sex elk', 'Elk'], ['antlerless elk', 'Elk'], ['either-sex moose', 'Moose'], ['bull moose', 'Moose'], ['antlerless moose', 'Moose'], ['pronghorn', 'Pronghorn'], ['mule deer', 'Mule Deer'], ['white-tailed', 'White-tailed Deer']];
const ALIAS = { RWMZA: 'RMZA', SWMZA: 'SMZA', PWMZA: 'PMZA' };   // guide spelling -> results spelling
const q26 = {};
for (const h of d.hunts) if (h.year === 2026) (q26[h.species + '|' + h.residency] ||= {})[h.hunt] = h.quota;
let n = 0;
for (const r of raw.rows) for (const m of (r.zones || '').matchAll(/quotas? for ([^:]+):\s*·?\s*([^·]+)/g)) {
  const what = m[1].toLowerCase(), sp = (SP.find(([k]) => what.includes(k)) || [])[1], res = what.includes('canadian') ? 'CA' : 'SK';
  for (const [, code, q] of m[2].matchAll(/([0-9A-Z]{1,6})\((\d+)\)/g)) { n++;
    const got = (q26[sp + '|' + res] || {})[ALIAS[code] || code];
    if (got !== +q) fail.push(`guide quota ${sp} ${code}(${q}) vs 2026 results ${got}`); }
}
if (n < 250) fail.push('only ' + n + ' guide quotas found');
for (const [sp, hs] of Object.entries(panel.species)) for (const h of Object.values(hs))
  if (h.years[2026] && !h.units.length && !/Greenwater/.test(h.group)) fail.push(`2026 ${sp} hunt ${h.code} has no zone`);
for (const f of d.files) if (!/^https:\/\/www\.saskatchewanhal\.ca\/cr\/[^/]+\.pdf$/.test(f.url)) fail.push('unofficial source ' + f.url);
// 5. Hunter Harvest Survey (2024, 2025): every row joins to one draw hunt; bounds bracket the estimate; official source
const hv = JSON.parse(fs.readFileSync(path.join(dir, 'sk-harvest.json'), 'utf8'));
let joined = 0;
for (const hs of Object.values(panel.species)) for (const h of Object.values(hs)) for (const [y, r] of Object.entries(h.years)) if (r.harvest) {
  joined++; const x = r.harvest;
  if (x.success != null && (x.success < 0 || x.success > 100)) fail.push(`harvest ${y} ${h.code} success ${x.success}`);
  if (x.harvest != null && !(x.lo <= x.harvest && x.harvest <= x.hi)) fail.push(`harvest ${y} ${h.code} bounds ${x.lo}/${x.harvest}/${x.hi}`);
  if (x.surveys > x.sold) fail.push(`harvest ${y} ${h.code} more surveys than licences`);
}
if (joined !== hv.hunts.length || joined < 600) fail.push(`harvest joined ${joined} of ${hv.hunts.length}`);
for (const f of hv.files) if (!/^https:\/\/publications\.saskatchewan\.ca\/api\/v1\/products\/\d+\/formats\/\d+\/download$/.test(f.url)) fail.push('unofficial harvest source ' + f.url);
if (fail.length) { console.error('FAIL Saskatchewan draws\n ' + fail.slice(0, 30).join('\n ')); process.exit(1); }
console.log(`PASS Saskatchewan draws: ${d.hunts.length} hunt-years 2022–2026, pools add up, ${n} guide quotas match 2026 results, every 2026 hunt mapped, ${joined} harvest-survey rows joined`);
