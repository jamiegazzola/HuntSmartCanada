'use strict';
// Keep public draw data on the same atomic deployment as its consuming code.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const file = 'site/data.js';
let source = fs.readFileSync(file, 'utf8');
fs.mkdirSync('site/app-data', {recursive:true});
source = source.replace(/https:\/\/raw\.githubusercontent\.com\/jamiegazzola\/HuntSmartCanada\/main\/([\w.-]+\.json)/g, (_, name) => {
  const data = JSON.stringify(JSON.parse(fs.readFileSync(name, 'utf8')));
  const hash = crypto.createHash('sha256').update(data).digest('hex').slice(0,16);
  const asset = `${path.basename(name, '.json')}.${hash}.json`;
  fs.writeFileSync(path.join('site/app-data', asset), data);
  return `/app-data/${asset}`;
});
fs.writeFileSync(file, source);
let html = fs.readFileSync('site/index.html','utf8');
for (const id of ['hsLehResearch','hsGosResearch']) {
  if ((html.match(new RegExp('id="'+id+'"','g'))||[]).length!==1) throw Error('Required BC research mount missing or duplicated: '+id);
}

// Content-version changed startup scripts so the PWA and browser revalidate them.
for (const name of ['data.js','maps.js','ab-cards.js','bc-draws.js','bc-detail.js','bc-saved-compare.js','bc-open-seasons.js','terrain-intelligence.js','map-performance-runtime.js','map-vector-runtime.js','map-prewarm-runtime.js','bc-map-research.js','bc-map-research.css','bc-gos-research.js','bc-gos-research.css','trophy-data.js','trophy-data.css']) {
  const hash = crypto.createHash('sha256').update(fs.readFileSync('site/'+name)).digest('hex').slice(0,16);
  html = html.replace(new RegExp('('+name.replaceAll('.', '\\.')+')(?:\\?[^"\\s<]*)?', 'g'), `$1?v=${hash}`);
}
const drawUrl = source.match(/const DATA_URL = '([^']+)'/)[1];
html = html.replace('</head>', `<meta name="huntsmart-startup-commit" content="${process.env.COMMIT_REF || 'local'}">\n<script>if(!location.pathname.startsWith('/bc-gos')&&!location.hash.toLowerCase().startsWith('#bcgos?')&&new URLSearchParams(location.search).get('hsTab')!=='seasons'&&!((location.pathname.replace(/\\/+$/,'')||'/')==='/'&&!location.search&&!location.hash)){var hsDrawPreload=document.createElement('link');hsDrawPreload.rel='preload';hsDrawPreload.as='fetch';hsDrawPreload.crossOrigin='anonymous';hsDrawPreload.href=${JSON.stringify(drawUrl)};document.head.appendChild(hsDrawPreload)}</script>\n</head>`);
fs.writeFileSync('site/index.html',html);
console.log('Map startup: deployed, compact, content-versioned draw data.');
