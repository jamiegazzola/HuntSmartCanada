'use strict';
// Refresh the local preview without dropping the production GOS toolbar bundle.
const fs=require('node:fs'),crypto=require('node:crypto'),assert=require('node:assert/strict');
const path=require('node:path'),cp=require('node:child_process');
process.chdir(path.resolve(__dirname,'..'));
assert(fs.existsSync('site/index.html'),'Build the local site first');
const modules=['bc-open-seasons.js','gos-premium-toolbar.js','gos-toolbar-row-final.js','map-ui-polish.js','gos-species-sync.js'];
assert(fs.readFileSync('netlify.toml','utf8').includes('cat '+modules.slice(1).join(' ')+' >> site/bc-open-seasons.js'),'Production bundle changed; update this refresh script');
const outputs={'bc-open-seasons.js':modules.map(f=>fs.readFileSync(f,'utf8')).join('\n'),'bc-gos-research.js':fs.readFileSync('bc-gos-research.js','utf8'),'bc-gos-research.css':fs.readFileSync('bc-gos-research.css','utf8')};
let html=fs.readFileSync('site/index.html','utf8');
for(const [name,data] of Object.entries(outputs)){
 const hash=crypto.createHash('sha256').update(data).digest('hex').slice(0,16);
 const pattern=new RegExp('('+name.replaceAll('.','\\.')+')(?:\\?[^"\\s<]*)?','g');
 assert(pattern.test(html),'Asset not referenced: '+name);
 html=html.replace(pattern,'$1?v='+hash);
 const tmp='site/'+name+'.tmp';fs.writeFileSync(tmp,data);
 if(name.endsWith('.js')){ // Check JavaScript before swapping in the new asset.
   const check='site/'+name+'.check.js';fs.writeFileSync(check,data);
   try{cp.execFileSync(process.execPath,['--check',check]);}finally{fs.unlinkSync(check);}
 }
 fs.renameSync(tmp,'site/'+name);
}
fs.writeFileSync('site/index.html.tmp',html);fs.renameSync('site/index.html.tmp','site/index.html');
assert(outputs['bc-open-seasons.js'].includes('__HS_GOS_PREMIUM_TOOLBAR__'));
assert(outputs['bc-open-seasons.js'].includes('hsGosPrimaryRow'));
console.log('PASS complete GOS bundle, toolbar modules and refreshed asset versions');
