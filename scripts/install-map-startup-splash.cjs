'use strict';
// Final, idempotent built-site installer. Run after species/map build patches.
const fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto'),assert=require('node:assert/strict');
process.chdir(path.resolve(__dirname,'..'));
const hash=p=>crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex').slice(0,16);
const patch=(file,marker,edit)=>{let s=fs.readFileSync(file,'utf8');if(!s.includes(marker)){const next=edit(s);assert(next!==s&&next.includes(marker),'Patch failed '+file);fs.writeFileSync(file,next);}};
const once=(s,a,b)=>{assert(s.includes(a),'Missing anchor: '+a.slice(0,90));return s.replace(a,b);};
for(const name of ['map-startup-splash.css','map-startup-splash.js'])fs.copyFileSync(name,'site/'+name);
const tags='<link rel="stylesheet" href="/map-startup-splash.css?v='+hash('site/map-startup-splash.css')+'">\n<script src="/map-startup-splash.js?v='+hash('site/map-startup-splash.js')+'"></script>\n';
const markup='<div id="hs-map-startup-splash" role="status" aria-live="polite"><span class="hs-map-startup-sr">Loading HuntSmart map</span><div class="hs-map-startup-mark"><img class="hs-map-startup-logo" data-src="/app-icons/huntsmart-v1-512.png" alt="" fetchpriority="high"><span class="hs-map-startup-trace" aria-hidden="true"></span></div><div class="hs-map-startup-error"><span id="hs-map-startup-error-text">The map did not finish loading.</span><button type="button" onclick="location.reload()">Retry map</button></div></div><script>window.HSMapSplash.mounted()</script>';
patch('site/maps.js','HSMapSplash?.status(id, state)',s=>{
 s=once(s,'  overlay.dataset.state = state;', '  overlay.dataset.state = state;\n  window.HSMapSplash?.status(id, state);');
 s=once(s,"    if (!isCurrent()) return;\n    reset();\n    setHuntMapStatus(statusId, 'error',", "    if (!isCurrent() || map.getLayer(layerId)) return;\n    reset();\n    setHuntMapStatus(statusId, 'error',");
 s=once(s,"    if (!isCurrent() || !map.getLayer(layerId)) return;", "    if (!isCurrent() || !map.getLayer(layerId) || !map.areTilesLoaded()) return;");
 s=once(s,"  map.on('render', ready);", "  map.on('render', ready);\n  map.on('idle', ready);");
 s=once(s,"    map.off('render', ready);", "    map.off('render', ready);\n    map.off('idle', ready);");
 return s;
});
patch('site/bc-draws.js','HSMapSplash?.enter(mapSplashKey,',s=>once(s,'function showPage(page) {\n  const navigationSerial',`function showPage(page) {
  const mapSplashKey=page==='map'?'fullMapLoading':page==='bcOpenSeasons'?'osMapLoading':null;
  window.HSMapSplash?.enter(mapSplashKey,!!mapSplashKey&&document.getElementById(mapSplashKey)?.dataset.state==='ready');
  if(mapSplashKey){
    const status=document.getElementById(mapSplashKey)?.dataset.state;
    if(status==='ready'||status==='error')window.HSMapSplash?.status(mapSplashKey,status);
  }
  const navigationSerial`));
patch('site/species-map/app.js','HSMapSplash?.loaded(\'species\')',s=>{
 const init=s.indexOf("window.initSpeciesMap = () => {"),end=s.indexOf("window.gm_authFailure",init);assert(init>=0&&end>init,"Missing Species Map initialization");
 let section=s.slice(init,end);const anchor=section.includes("      renderSelected(); // BC_HISTORICAL_VECTORS_ON_DEMAND")?"      renderSelected(); // BC_HISTORICAL_VECTORS_ON_DEMAND":"      renderSelected();";
 const last=section.lastIndexOf(anchor);assert(last>=0,"Missing initial species render");
 section=section.slice(0,last)+once(section.slice(last),anchor,`      const firstTiles=new Promise(resolve=>google.maps.event.addListenerOnce(map,'tilesloaded',resolve));
      Promise.all([firstTiles,renderSelected()]).then(()=>window.HSMapSplash?.loaded('species')).catch(error=>{
        console.error(error);
        window.HSMapSplash?.fail('species','The map could not finish loading. Please retry.');
      }); // BC_HISTORICAL_VECTORS_ON_DEMAND`);
 s=s.slice(0,init)+section+s.slice(end);
 return once(s,"    errorEl.textContent = message;","    errorEl.textContent = message;\n    if(/Google Maps|Map configuration/i.test(message))window.HSMapSplash?.fail('species',message);");
});
for(const file of ['site/index.html','site/species-map/index.html']){
 let html=fs.readFileSync(file,'utf8');
 html=html.replace(/<link rel="stylesheet" href="\/map-startup-splash\.css[^"]*">\s*<script src="\/map-startup-splash\.js[^"]*"><\/script>\s*/g,'');
 html=once(html,'</head>',tags+'</head>');
 if(!html.includes('id="hs-map-startup-splash"'))html=html.replace(/<body\b[^>]*>/,m=>m+'\n'+markup);
 else {html=html.replace(/(<img class="hs-map-startup-logo") src=/,'$1 data-src=');if(!html.includes('class="hs-map-startup-mark"'))html=html.replace(/<img class="hs-map-startup-logo"[^>]*>/,m=>'<div class="hs-map-startup-mark">'+m+'</div>');if(!html.includes('class="hs-map-startup-trace"'))html=html.replace(/<img class="hs-map-startup-logo"[^>]*>/,m=>m+'<span class="hs-map-startup-trace" aria-hidden="true"></span>');}
 for(const name of file.includes('species-map')?['app.js']:['maps.js','bc-draws.js']){
  const p=path.join(path.dirname(file),name),v=hash(p);
  html=html.replace(new RegExp('(["/])'+name.replace('.', '\\.')+'(?:\\?v=[^"\\s]*)?"','g'),'$1'+name+'?v='+v+'"');
 }
 fs.writeFileSync(file,html);
}
console.log('Installed unified 1.55s HuntSmart map startup splash.');
