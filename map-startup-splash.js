(function(){
  'use strict';
  const MIN=1550, WATCHDOG=60000, root=document.documentElement;
  let current=null, active=null, generation=0, paintedAt=null, ready=false, paintPending=false, timer=0, watchdog=0;
  function clear(){clearTimeout(timer);clearTimeout(watchdog);timer=0;watchdog=0;}
  function hide(){clear();stopWatchingNavigation();generation++;active=null;paintedAt=null;ready=false;paintPending=false;delete root.dataset.hsMapSplash;delete root.dataset.hsMapSplashLogoReady;}
  function finish(){
    if(!active||!ready||paintedAt===null)return;
    const remaining=MIN-(performance.now()-paintedAt);
    if(remaining>0){clearTimeout(timer);const token=generation;timer=setTimeout(()=>{if(token===generation)finish()},remaining);return;}
    hide();
  }
  const navSelector='body > nav:has(#authNavBtn), #hsMobileTabbar, #hsSpeciesTabbar';
  let navObserver=null, navResize=null, watchedNavs=[];
  function stopWatchingNavigation(){
    if(navObserver)navObserver.disconnect();
    if(navResize)navResize.disconnect();
    if(navObserver)window.removeEventListener('resize',syncBounds);
    navObserver=null;navResize=null;watchedNavs=[];
  }
  let boundsQueued=false;
  function syncBounds(){
    if(boundsQueued)return;boundsQueued=true;
    requestAnimationFrame(()=>{boundsQueued=false;syncBoundsNow()});
  }
  function syncBoundsNow(){
    const splash=document.getElementById('hs-map-startup-splash');
    if(!splash)return;
    let top=0,bottom=0;
    document.querySelectorAll(navSelector).forEach(nav=>{
      const r=nav.getBoundingClientRect();
      if(!r.height||!r.width)return;
      if(nav.id==='hsMobileTabbar'||nav.id==='hsSpeciesTabbar')bottom=Math.max(bottom,window.innerHeight-r.top);
      else top=Math.max(top,r.bottom);
    });
    const nextTop=Math.max(0,top)+'px',nextBottom=Math.max(0,bottom)+'px';
    if(splash.style.getPropertyValue('--hs-splash-top')!==nextTop)splash.style.setProperty('--hs-splash-top',nextTop);
    if(splash.style.getPropertyValue('--hs-splash-bottom')!==nextBottom)splash.style.setProperty('--hs-splash-bottom',nextBottom);
  }
  function watchNavigation(){
    if(navObserver||!document.body||typeof MutationObserver==='undefined')return;
    const refresh=()=>{
      const navs=[...document.querySelectorAll(navSelector)];
      if(navResize&&(navs.length!==watchedNavs.length||navs.some((nav,i)=>nav!==watchedNavs[i]))){
        navResize.disconnect();navs.forEach(nav=>navResize.observe(nav));watchedNavs=navs;
      }
      syncBounds();
    };
    navResize=typeof ResizeObserver!=='undefined'?new ResizeObserver(syncBounds):null;
    navObserver=new MutationObserver(refresh);
    navObserver.observe(document.body,{childList:true});
    window.addEventListener('resize',syncBounds,{passive:true});
    refresh();
  }
  function mounted(){
    if(!active||paintedAt!==null||paintPending||!document.getElementById('hs-map-startup-splash'))return;
    if(typeof document.querySelectorAll==='function'){watchNavigation();syncBoundsNow();}
    paintPending=true;
    const token=generation;
    const logo=document.querySelector('#hs-map-startup-splash .hs-map-startup-logo');
    if(logo&&!logo.getAttribute('src'))logo.src=logo.dataset.src;
    const begin=()=>{
      if(token!==generation||root.dataset.hsMapSplash!=='loading')return;
      root.dataset.hsMapSplashLogoReady='true';
      requestAnimationFrame(()=>requestAnimationFrame(()=>{
        if(token!==generation)return;
        paintPending=false;
        paintedAt=performance.now();finish();
      }));
    };
    if(logo?.complete&&logo.naturalWidth)begin();
    else if(logo?.decode)logo.decode().then(begin,begin);
    else begin();
  }
  function start(key){
    if(!key||key!==current)return;
    if(active===key&&root.dataset.hsMapSplash==='loading')return;
    hide();active=key;
    root.dataset.hsMapSplash='loading';
    const token=generation;
    watchdog=setTimeout(()=>{if(token===generation)fail(key,'The map did not finish loading. Please retry.')},WATCHDOG);
    mounted();
  }
  function enter(key,alreadyReady=false){
    if(key===current)return false;
    hide();current=key||null;
    if(current&&!alreadyReady)start(current);
    return true;
  }
  function loaded(key){if(active!==key)return;if(root.dataset.hsMapSplash==='error'){hide();return;}ready=true;finish();}
  function fail(key,message){
    if(current!==key||active!==key)return;
    if(!message){hide();return;}
    clear();generation++;
    root.dataset.hsMapSplash='error';
    const label=document.getElementById('hs-map-startup-error-text');
    if(label)label.textContent=message;
  }
  function status(key,state){
    if(key!==current)return;
    if(state==='loading')start(key);
    else if(state==='ready')loaded(key);
    else if(state==='error')fail(key);
  }
  window.HSMapSplash={enter,start,loaded,fail,status,mounted};
  const path=location.pathname.replace(/\/+$/,'');
  if(path==='/species-map')enter('species');
  else if(path==='/bc-gos'||location.hash.toLowerCase().startsWith('#bcgos?')||new URLSearchParams(location.search).get('hsTab')==='seasons')enter('osMapLoading');
  else if(path==='/interactive-map')enter('fullMapLoading');
  // Navigation remains keyboard accessible; covered map controls do not receive focus.
  document.addEventListener('keydown',e=>{
    if(root.dataset.hsMapSplash!=='loading'||e.key!=='Tab')return;
    const links=[...document.querySelectorAll(navSelector)].flatMap(nav=>[...nav.querySelectorAll('a[href],button:not([disabled])')]).filter(el=>el.getClientRects().length&&getComputedStyle(el).visibility!=='hidden');
    e.preventDefault();
    if(!links.length)return;
    const i=links.indexOf(document.activeElement),next=i<0?(e.shiftKey?links.length-1:0):(i+(e.shiftKey?-1:1)+links.length)%links.length;
    links[next].focus();
  },true);
})();
