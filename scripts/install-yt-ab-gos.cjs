'use strict';
// Install the Yukon and Alberta general-season modules into the built site (site/). Re-runnable.
// Each province is kept separate: its own data folder (site/yt-gos, site/ab-gos), its own module and its own loader
// (site/yt-gos-loader.js, site/ab-gos-loader.js), tagged after bc-open-seasons.js. The BC bundle is untouched.
// The loader sets the data URLs and a tiny window.HSYTGOS / window.HSABGOS stand-in that loads the real module on first use.
//  - Yukon data: scripts/build-yt-gos.py, build-yt-harvest.py, build-yt-species.py, build-yt-coverage.py -> source-data/yukon/
//  - Alberta data: scripts/build-ab-gos.py, build-ab-closures.py, build-ab-range.py -> source-data/alberta-harvest/
// The local preview (scripts/refresh-local-gos.cjs) inlines the same loaders into bc-open-seasons.js; this script skips a
// province that is already there so the two never load twice.
const fs = require('node:fs'), crypto = require('node:crypto'), path = require('node:path'), assert = require('node:assert/strict'), cp = require('node:child_process');
process.chdir(path.resolve(__dirname, '..'));
assert(fs.existsSync('site/index.html'), 'Build the site first');
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const bcBundle = fs.existsSync('site/bc-open-seasons.js') ? fs.readFileSync('site/bc-open-seasons.js', 'utf8') : '';

function install({ code, label, dir, name, module, vars }) {
  const loaderFile = code + '-gos-loader.js';
  if (bcBundle.includes('window.' + name + '=stub')) { console.log('SKIP ' + label + ': already in bc-open-seasons.js (local preview)'); return; }
  const DIR = 'site/' + dir;
  fs.mkdirSync(DIR, { recursive: true });
  const keep = new Set();
  const asset = (src, key, ext) => {
    const body = fs.readFileSync(src);
    const file = key + '.' + sha(body).slice(0, 12) + (ext || '.json');
    fs.writeFileSync(path.join(DIR, file), body); keep.add(file);
    return '/' + dir + '/' + file;
  };
  const lines = [];
  for (const [v, val] of Object.entries(vars)) {
    let out;
    if (typeof val === 'string') out = fs.existsSync(val) ? asset(val, v.replace(/^HS_[A-Z]+_GOS_/, '').toLowerCase().replace(/^url$/, 'panel').replace(/_/g, '-')) : '';
    else out = Object.fromEntries(Object.entries(val).map(([k, src]) => [k, asset(src, 'sp-' + k)]));
    if (typeof out === 'string') assert(out || /COVERAGE/.test(v), label + ': missing ' + val);
    lines.push('window.' + v + '=' + JSON.stringify(out) + ';');
  }
  const check = path.join(DIR, '.check.js'); fs.copyFileSync(module, check);
  try { cp.execFileSync(process.execPath, ['--check', check]); } finally { fs.unlinkSync(check); }
  const url = asset(module, 'module', '.js');
  for (const f of fs.readdirSync(DIR)) if (!keep.has(f)) fs.unlinkSync(path.join(DIR, f));
  const loader = `// ${label} general seasons on the Hunt Map. Written by scripts/install-yt-ab-gos.cjs; do not edit.
${lines.join('\n')}
(function(){
 var url=${JSON.stringify(url)},p=null,want=false,stub;
 function load(){return p||(p=new Promise(function(res,rej){var s=document.createElement('script');s.src=url;s.async=true;s.onload=function(){window.${name}&&window.${name}!==stub?res(window.${name}):rej(Error('${label} seasons did not start'))};s.onerror=function(){p=null;rej(Error('${label} seasons could not load'))};document.head.appendChild(s)}))}
 function later(fn){return function(){var a=arguments;return load().then(function(m){return m[fn]&&m[fn].apply(m,a)})}}
 stub={stub:true,get data(){return null},state:{},isActive:function(){return false},
  setActive:function(on){want=!!on;if(!want)return;load().then(function(m){if(want)m.setActive(true)}).catch(function(e){console.warn(e)})},
  load:later('load'),select:later('select'),selectZone:later('selectZone'),openPanel:later('openPanel')};
 window.${name}=stub;
 function prefetch(){var l=document.createElement('link');l.rel='prefetch';l.as='script';l.href=url;document.head.appendChild(l)}
 if(document.readyState==='complete')setTimeout(prefetch,4000);else window.addEventListener('load',function(){setTimeout(prefetch,4000)},{once:true});
})();
`;
  fs.writeFileSync('site/' + loaderFile, loader);
  cp.execFileSync(process.execPath, ['--check', 'site/' + loaderFile]);
  const v = sha(loader).slice(0, 16);
  let html = fs.readFileSync('site/index.html', 'utf8');
  const tag = '<script src="./' + loaderFile + '?v=' + v + '"></script>';
  const re = new RegExp('<script src="\\./' + loaderFile.replace(/\./g, '\\.') + '[^"]*"><\\/script>');
  if (re.test(html)) html = html.replace(re, tag);
  else {
    const anchor = html.match(/<script[^>]*src="\.\/bc-open-seasons\.js[^"]*"[^>]*><\/script>/);
    assert(anchor, 'bc-open-seasons.js tag not found');
    html = html.replace(anchor[0], anchor[0] + '\n' + tag);
  }
  fs.writeFileSync('site/index.html', html);
  console.log('PASS ' + label + ' module', url, '· loader v=' + v);
}

const Y = 'source-data/yukon/';
const ytSpecies = {};
for (const f of fs.readdirSync(Y + 'yt-species').filter(f => /^[a-z]+\.json$/.test(f)).sort()) ytSpecies[f.slice(0, -5)] = Y + 'yt-species/' + f;
install({
  code: 'yt', label: 'Yukon', dir: 'yt-gos', name: 'HSYTGOS', module: 'yt-open-seasons.js',
  vars: {
    HS_YT_GOS_URL: Y + 'yt-gos-panel.json', HS_YT_GOS_GEO: Y + 'yt-subzones.json', HS_YT_GOS_CLOSURES: Y + 'yt-closures.json',
    HS_YT_GOS_ZONES: Y + 'yt-zones.json', HS_YT_GOS_HARVEST: Y + 'yt-harvest.json', HS_YT_GOS_SPECIES_INDEX: Y + 'yt-species-index.json',
    HS_YT_GOS_HERDS: Y + 'yt-caribou-herds.json', HS_YT_GOS_SPECIES: ytSpecies, HS_YT_GOS_COVERAGE: Y + 'yt-coverage.json'
  }
});
const A = 'source-data/alberta-harvest/';
install({
  code: 'ab', label: 'Alberta', dir: 'ab-gos', name: 'HSABGOS', module: 'ab-open-seasons.js',
  vars: { HS_AB_GOS_URL: A + 'ab-gos-panel.json', HS_AB_GOS_CLOSURES: A + 'ab-closures.json', HS_AB_GOS_RANGE: A + 'ab-sheep-goat-range.json' }
});
