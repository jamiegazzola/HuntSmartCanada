#!/usr/bin/env node
// Saskatchewan closed areas and parks (source-data/saskatchewan/sk-closed-areas.json, scripts/build-sk-closed-areas.py).
//  1. every area comes from the provincial GIS and sits in at least one zone
//  2. the parks/recreation sites the GIS flags as hunting-allowed (18) are exactly the ones the 2026-27 guide's season
//     tables name (guide p.13: closed unless the season tables specify them) - no park is shown open or closed without both agreeing
//  3. national parks, refuges, sanctuaries, game preserves and the air weapons range are never shown open
const fs = require('fs'), path = require('path');
const dir = path.join(__dirname, '..', 'source-data', 'saskatchewan');
const areas = JSON.parse(fs.readFileSync(path.join(dir, 'sk-closed-areas.json'), 'utf8')).features.map(f => f.properties);
const raw = JSON.parse(fs.readFileSync(path.join(dir, 'sk-seasons-raw.json'), 'utf8'));
const guide = JSON.stringify(raw).replace(/\\n|\s+/g, ' ');
const fail = [];
for (const a of areas) {
  if (!a.source.startsWith('https://gis.saskatchewan.ca/arcgis/rest/services/')) fail.push('unsourced ' + a.title);
  if (!a.wmus || !a.wmus.length) fail.push('no zone ' + a.title);
  if (a.open && !['provincial-park', 'recreation-site'].includes(a.kind)) fail.push('closed kind shown open ' + a.title);
}
const parks = areas.filter(a => ['provincial-park', 'recreation-site'].includes(a.kind));
const core = t => t.replace(/ (Provincial Park|Recreation Site)$/, '').split(' (')[0];
const named = parks.filter(a => new RegExp(core(a.title).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i').test(guide));
const open = parks.filter(a => a.open);
for (const a of open) if (!named.includes(a)) fail.push('GIS says hunting allowed but the season tables never name ' + a.title);
for (const a of named) if (!a.open) fail.push('season tables name ' + a.title + ' but the GIS says closed');
if (open.length !== 18) fail.push('expected 18 hunting-allowed parks, got ' + open.length);
const kinds = new Set(areas.map(a => a.kind));
for (const k of ['national-park', 'regional-park', 'wildlife-refuge', 'bird-sanctuary', 'game-preserve', 'air-weapons-range']) if (!kinds.has(k)) fail.push('missing ' + k);
if (fail.length) { console.error('FAIL Saskatchewan closed areas\n ' + fail.join('\n ')); process.exit(1); }
console.log(`PASS Saskatchewan closed areas: ${areas.length} areas from the provincial GIS, ${open.length} open parks = the parks the guide's season tables name, ${parks.length - open.length} parks/sites closed`);
