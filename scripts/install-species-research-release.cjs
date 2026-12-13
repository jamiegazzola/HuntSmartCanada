'use strict';
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const target='site/species-map/';
const appPath=target+'app.js',htmlPath=target+'index.html';
execFileSync('patch',['--batch','--forward','-p0','-i','scripts/species-research-release.patch'],{stdio:'inherit'});
let app=fs.readFileSync(appPath,'utf8');
assert(app.includes('HUNTSMART_TROPHY_MAP.attach')&&app.includes('let province = \'bc\';')&&app.includes('window.HSWMUHover?.attachGoogle'));
new Function(app);
let html=fs.readFileSync(htmlPath,'utf8');
// Older installer emitted the dormant importer twice. Retain one hidden panel
// for existing JS references, but no visible or selectable Alberta map UI.
let importerSeen=false;
html=html.replace(/<section id="alberta-personal-panel"[\s\S]*?<\/section>\s*/g,block=>{if(importerSeen)return '';importerSeen=true;return block;});

const a=html.indexOf('  <section id="hs-harvest-panel"'),b=html.indexOf('  <div id="error"',a);
assert(a>=0&&b>a,'Research controls anchor missing');
html=html.slice(0,a)+fs.readFileSync('species-map/research-controls.html','utf8')+html.slice(b);
html=html.replace('</head>','  <link rel="stylesheet" href="trophy-map.css">\n  <link rel="stylesheet" href="wmu-inspector.css">\n</head>');
const appTag=html.match(/<script src="app\.js\?v=[^"]+"><\/script>/);
assert(appTag,'Species app tag missing');
html=html.replace(appTag[0],'<script src="trophy-map.js"></script>\n  <script src="/wmu-hover.js"></script>\n  '+appTag[0]);
html=html.replace('</body>','  <script src="wmu-inspector.js"></script>\n</body>');
assert(html.includes('<body>'));html=html.replace('<body>','<body class="hs-species-has-tabs">\n'+fs.readFileSync('species-map/navigation.html','utf8'));
for(const [a,b] of [['BC / Alberta','BC'],['BC and Alberta','BC'],['British Columbia and Alberta','British Columbia']])html=html.replaceAll(a,b);
assert(html.includes('id="province-alberta" type="button" disabled hidden'),'Alberta distribution must be unavailable');
for(const name of ['app.js','app.css','harvest-success.js','hs-map-ui.js','hs-map-ui.css','trophy-map.js','trophy-map.css','wmu-inspector.js','wmu-inspector.css']){
 const file=target+name;
 assert(fs.existsSync(file),'Missing research asset '+name);
 const hash=crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex').slice(0,16);
 html=html.replace(new RegExp('(["/])'+name.replaceAll('.','\\.')+'(?:\\?[^"]*)?"','g'),'$1'+name+'?v='+hash+'"');
}
const ids=[...html.matchAll(/\bid="([^"]+)"/g)].map(x=>x[1]);assert.equal(ids.length,new Set(ids).size,'Duplicate viewer IDs');
fs.writeFileSync(htmlPath,html);
console.log('Installed audited research viewer, trophy map, unified inspector and BC-only navigation.');
