#!/usr/bin/env node
// Unit tests for the pure search helpers in hs-interaction-polish.js.
const assert = require('assert');
const path = require('path');
const fs = require('fs');
const vm = require('vm');

const src = fs.readFileSync(path.join(__dirname, '..', 'hs-interaction-polish.js'), 'utf8');
// Load with no document: the module exports its helpers and stops before touching the DOM.
const sandbox = { console };
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox);
const H = sandbox.HSInteractionPolish;
assert.ok(H, 'HSInteractionPolish helpers exported');

const eq = (a, b, msg) => assert.strictEqual(a, b, msg);
for (const q of ['317', '3-17', '3 17', '3.17', '3/17', 'wmu 317', 'WMU3-17', 'mu 3-17', '3-017']) eq(H.parseUnit(q), '3-17', q);
eq(H.parseUnit('7-42'), '7-42');
eq(H.parseUnit('91'), '', 'there is no region 9');
eq(H.parseUnit('3-0'), '');
eq(H.parseUnit('elk'), '');
eq(H.parseUnit('4054'), '', 'four digits are a hunt code, not a WMU');

eq(H.parseRegion('region 3'), '3');
eq(H.parseRegion('r7a'), '7A');
eq(H.parseRegion('region 7'), '', 'region 7 needs A or B');

eq(H.parseHuntCode('#4054'), '4054');
eq(H.parseHuntCode('hunt 1'), '0001');
eq(H.parseHuntCode('4054'), '4054');
eq(H.parseHuntCode('317'), '');

eq(H.matchText('Moose', 'moose'), 0);
eq(H.matchText('Moose', 'moo'), 1);
eq(H.matchText('Mule Deer', 'deer'), 2);
eq(H.matchText('Moose', 'mose'), 5, 'one typo');
eq(H.matchText('Kamloops', 'kamlops'), 5);
eq(H.matchText('Moose', 'xyz'), 99);

const species = ['Moose', 'Mule Deer', 'White-tailed Deer', 'Thinhorn Sheep', 'Mountain Goat', 'Cougar'];
const top = q => (H.speciesMatches(species, q)[0] || {}).label;
eq(top('muley'), 'Mule Deer');
eq(top('whitetail'), 'White-tailed Deer');
eq(top('stone sheep'), 'Thinhorn Sheep');
eq(top('goat'), 'Mountain Goat');
eq(top('mose'), 'Moose');

console.log('interaction polish helpers: all tests passed');
