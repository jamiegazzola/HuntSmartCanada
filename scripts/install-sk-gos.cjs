'use strict';
// Install the Saskatchewan Hunt Map module into the local preview (site/). Re-runnable.
//  - data: source-data/saskatchewan/sk-gos-panel.json, sk-zones.json, sk-closures.json (scripts/build-sk-gos.py), sk-closed-areas.json, sk-draws-panel.json -> site/sk-gos/<name>.<hash>.json
//  - module: sk-open-seasons.js + sk-open-seasons.css (panel styles) -> site/sk-gos/module.<hash>.js
//  - loader: site/sk-gos-loader.js (URLs + a tiny window.HSSKGOS stand-in that loads the module on first use), tagged after bc-open-seasons.js.
// Same lazy approach as Alberta and Yukon in scripts/refresh-local-gos.cjs, kept separate so the BC bundle is untouched.
const fs = require('node:fs'), crypto = require('node:crypto'), path = require('node:path'), assert = require('node:assert/strict'), cp = require('node:child_process');
process.chdir(path.resolve(__dirname, '..'));
const sha = b => crypto.createHash('sha256').update(b).digest('hex');
const DIR = 'site/sk-gos';
fs.mkdirSync(DIR, { recursive: true });
const keep = new Set();
const asset = (src, name, body) => {
  body = body ?? fs.readFileSync(src);
  const file = name + '.' + sha(body).slice(0, 12) + (name === 'module' ? '.js' : '.json');
  fs.writeFileSync(path.join(DIR, file), body); keep.add(file);
  return '/sk-gos/' + file;
};
const panel = asset('source-data/saskatchewan/sk-gos-panel.json', 'panel');
const zones = asset('source-data/saskatchewan/sk-zones.json', 'zones');
// closed areas = road corridor game preserves (build-sk-gos.py) + parks, refuges, preserves, sanctuaries, air weapons range (build-sk-closed-areas.py)
const rcgp = JSON.parse(fs.readFileSync('source-data/saskatchewan/sk-closures.json', 'utf8'));
rcgp.features.forEach(f => { f.properties.kind = f.properties.kind || 'road-corridor'; });
const areas = JSON.parse(fs.readFileSync('source-data/saskatchewan/sk-closed-areas.json', 'utf8'));
const closures = asset(null, 'closures', JSON.stringify({ type: 'FeatureCollection', features: rcgp.features.concat(areas.features) }));
const drawsUrl = asset('source-data/saskatchewan/sk-draws-panel.json', 'draws');

const css = fs.readFileSync('sk-open-seasons.css', 'utf8');   // panel styles (Yukon panel look, renamed to #hsSkGos…)
assert(css.includes('#hsSkGosPanel'), 'sk-open-seasons.css missing panel styles');
const src = fs.readFileSync('sk-open-seasons.js', 'utf8');
const moduleBody = 'window.HS_SK_GOS_CSS=' + JSON.stringify(css) + ';\n' + src;
const check = path.join(DIR, '.check.js'); fs.writeFileSync(check, moduleBody);
try { cp.execFileSync(process.execPath, ['--check', check]); } finally { fs.unlinkSync(check); }
const moduleUrl = asset(null, 'module', moduleBody);
for (const f of fs.readdirSync(DIR)) if (!keep.has(f)) fs.unlinkSync(path.join(DIR, f));

const loader = `// Saskatchewan seasons on the Hunt Map (local preview). Written by scripts/install-sk-gos.cjs; do not edit.
window.HS_SK_GOS_URL=${JSON.stringify(panel)};
window.HS_SK_GOS_GEO=${JSON.stringify(zones)};
window.HS_SK_GOS_CLOSURES=${JSON.stringify(closures)};
window.HS_SK_DRAWS_URL=${JSON.stringify(drawsUrl)};
(function(){
 var url=${JSON.stringify(moduleUrl)},p=null,want=false,stub;
 function load(){return p||(p=new Promise(function(res,rej){var s=document.createElement('script');s.src=url;s.async=true;s.onload=function(){window.HSSKGOS&&window.HSSKGOS!==stub?res(window.HSSKGOS):rej(Error('Saskatchewan seasons did not start'))};s.onerror=function(){p=null;rej(Error('Saskatchewan seasons could not load'))};document.head.appendChild(s)}))}
 function later(fn){return function(){var a=arguments;return load().then(function(m){return m[fn]&&m[fn].apply(m,a)})}}
 stub={stub:true,get data(){return null},state:{},isActive:function(){return false},
  setActive:function(on){want=!!on;if(!want)return;load().then(function(m){if(want)m.setActive(true)}).catch(function(e){console.warn(e)})},
  load:later('load'),select:later('select'),selectZone:later('selectZone'),openPanel:later('openPanel')};
 window.HSSKGOS=stub;
 function prefetch(){var l=document.createElement('link');l.rel='prefetch';l.as='script';l.href=url;document.head.appendChild(l)}
 if(document.readyState==='complete')setTimeout(prefetch,4000);else window.addEventListener('load',function(){setTimeout(prefetch,4000)},{once:true});
})();
`;
fs.writeFileSync('site/sk-gos-loader.js', loader);
cp.execFileSync(process.execPath, ['--check', 'site/sk-gos-loader.js']);
const v = sha(loader).slice(0, 16);
let html = fs.readFileSync('site/index.html', 'utf8');
const tag = '<script src="./sk-gos-loader.js?v=' + v + '"></script>';
if (/<script src="\.\/sk-gos-loader\.js[^"]*"><\/script>/.test(html)) html = html.replace(/<script src="\.\/sk-gos-loader\.js[^"]*"><\/script>/, tag);
else {
  const anchor = html.match(/<script[^>]*src="\.\/bc-open-seasons\.js[^"]*"[^>]*><\/script>/);
  assert(anchor, 'bc-open-seasons.js tag not found');
  html = html.replace(anchor[0], anchor[0] + '\n' + tag);
}
fs.writeFileSync('site/index.html', html);
console.log('PASS Saskatchewan module', moduleUrl, '·', panel, zones, closures, '· loader v=' + v);
