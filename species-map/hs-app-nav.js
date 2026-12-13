/* Shared bottom navigation for the independent Species Distribution viewer. */
(function () {
  'use strict';
  if (window.__HS_SPECIES_APP_NAV__) return;
  var media = window.matchMedia('(max-width:768px)');
  function sync() {
    if (!document.body) return;
    document.body.classList.toggle('hs-species-has-tabs', media.matches);
  }
  function watchInspector() {
    var cards = ['hs-unified-wmu','hs-wmu-card','hs-trophy-map-card'].map(function(id){return document.getElementById(id);}).filter(Boolean);
    function syncInspector() {
      document.body.classList.toggle('hs-species-inspector-open', media.matches && cards.some(function(card){return !card.hidden;}));
    }
    cards.forEach(function(card){
      if(card.dataset.hsNavObserved==='1')return;
      card.dataset.hsNavObserved='1';
      new MutationObserver(syncInspector).observe(card, {attributes:true,attributeFilter:['hidden','class']});
    });
    syncInspector();
  }
  function install() { sync(); watchInspector(); }
  if (media.addEventListener) media.addEventListener('change', sync);
  else if (media.addListener) media.addListener(sync);
  window.__HS_SPECIES_APP_NAV__ = {version:'20261206-static-nav', sync:sync};
  // Load from the document head: nav must appear immediately, even when
  // production-only wildlife scripts block DOMContentLoaded for many seconds.
  if (document.body) install();
  else if (document.documentElement) {
    var readyObserver = new MutationObserver(function () {
      if (!document.body) return;
      readyObserver.disconnect();
      install();
    });
    readyObserver.observe(document.documentElement, { childList:true });
  }
  // The map inspector is injected by production map-ui after this early script.
  // Reconcile its visibility once all other UI initializers have finished.
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function () {
      install();
      watchInspector();
    }, {once:true});
  }
})();
