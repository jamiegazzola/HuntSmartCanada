/* BC LEH filter page — phone layout (design option B). See mobile-filter.css.
   Adds a "Hunting area" row that opens the existing region/WMU map full-screen.
   Filter state and map behaviour stay in bc-filters.js. */
(function () {
  'use strict';
  var phone = window.matchMedia('(max-width: 767px)');

  function areaSummary() {
    var regions = typeof fpBcRegions !== 'undefined' ? Array.from(fpBcRegions) : [];
    var wmus = typeof fpBcSelWMU !== 'undefined' ? Array.from(fpBcSelWMU) : [];
    if (!regions.length && !wmus.length) return 'All of British Columbia';
    wmus.sort(function (a, b) { return String(a).localeCompare(String(b), undefined, { numeric: true }); });
    var parts = regions.map(function (r) { return 'Region ' + r; }).concat(wmus.map(function (w) { return 'WMU ' + w; }));
    return parts.length > 3 ? parts.slice(0, 2).join(', ') + ' +' + (parts.length - 2) + ' more' : parts.join(', ');
  }

  function install() {
    var page = document.getElementById('filterPage');
    var column = page && page.querySelector('.fp-filter-column');
    var wrap = document.getElementById('fpBcMapFilterWrap');
    if (!page || !column || !wrap || document.getElementById('hsMfAreaRow')) return;
    document.body.classList.add('hs-mf-b');

    var row = document.createElement('button');
    row.type = 'button';
    row.id = 'hsMfAreaRow';
    row.setAttribute('aria-haspopup', 'dialog');
    row.innerHTML =
      '<span class="hs-mf-ico" aria-hidden="true"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/></svg></span>' +
      '<span class="hs-mf-txt"><span class="hs-mf-lbl">Hunting area</span><span class="hs-mf-val" id="hsMfAreaValue"></span>' +
      '<span class="hs-mf-sub">Tap to pick regions or WMUs on the map</span></span><span class="hs-mf-chev" aria-hidden="true">›</span>';
    column.insertBefore(row, column.firstChild);

    var bar = document.createElement('div');
    bar.id = 'hsMfMapBar';
    bar.innerHTML = '<div class="hs-mf-bar-title"><strong id="hsMfMapTitle">Pick hunting areas</strong><span id="hsMfMapCount"></span></div>' +
      '<button type="button" id="hsMfDone">Done</button>';
    wrap.insertBefore(bar, wrap.firstChild);
    wrap.setAttribute('aria-labelledby', 'hsMfMapTitle');

    var value = document.getElementById('hsMfAreaValue');
    var count = document.getElementById('hsMfMapCount');
    function refresh() {
      value.textContent = areaSummary();
      var n = document.getElementById('fpMatchNum');
      count.textContent = n ? n.textContent + ' matching draws' : '';
    }
    refresh();
    var chips = document.getElementById('fpBcMapChips');
    if (chips) new MutationObserver(refresh).observe(chips, { childList: true, subtree: true, characterData: true });
    var num = document.getElementById('fpMatchNum');
    if (num) new MutationObserver(refresh).observe(num, { childList: true, subtree: true, characterData: true });

    function isOpen() { return page.classList.contains('hs-mf-map-open'); }
    function resize() {
      if (typeof fpBcLeafletInstance !== 'undefined' && fpBcLeafletInstance) {
        requestAnimationFrame(function () {
          fpBcLeafletInstance.invalidateSize({ animate: false });
          // Parked off-screen the map never had a real size; frame BC unless a region is in focus.
          var focus = typeof fpBcFocus !== 'undefined' ? fpBcFocus : null;
          if (!focus && typeof fpBcGeoLayer !== 'undefined' && fpBcGeoLayer && fpBcGeoLayer.getBounds) {
            var bounds = fpBcGeoLayer.getBounds();
            if (bounds.isValid()) fpBcLeafletInstance.fitBounds(bounds, { padding: [12, 12], animate: false });
          }
        });
      }
    }
    function open() {
      if (!phone.matches || isOpen()) return;
      // Sit below the site header, which stays on top of everything.
      var nav = document.querySelector('body > nav, nav.site-nav, header nav');
      var top = nav ? Math.max(0, Math.round(nav.getBoundingClientRect().bottom)) : 56;
      document.documentElement.style.setProperty('--hs-mf-top', top + 'px');
      page.classList.add('hs-mf-map-open');
      document.body.classList.add('hs-mf-map-lock');
      wrap.setAttribute('role', 'dialog');
      wrap.setAttribute('aria-modal', 'true');
      row.setAttribute('aria-expanded', 'true');
      resize();
      setTimeout(resize, 220);
      document.getElementById('hsMfDone').focus({ preventScroll: true });
    }
    function close(restoreFocus) {
      if (!isOpen()) return;
      page.classList.remove('hs-mf-map-open');
      document.body.classList.remove('hs-mf-map-lock');
      wrap.removeAttribute('role');
      wrap.removeAttribute('aria-modal');
      row.setAttribute('aria-expanded', 'false');
      refresh();
      if (restoreFocus) row.focus({ preventScroll: true });
    }
    row.addEventListener('click', function () {
      if (typeof fpBcOpenMap === 'function') fpBcOpenMap();
      open();
    });
    document.getElementById('hsMfDone').addEventListener('click', function () { close(true); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && isOpen()) { e.preventDefault(); close(true); }
    });
    phone.addEventListener && phone.addEventListener('change', function () { if (!phone.matches) close(false); });

    // "Open the map" entry point used elsewhere (and by QA): full-screen on phones.
    if (typeof window.fpBcToggleMap === 'function') {
      var toggle = window.fpBcToggleMap;
      window.fpBcToggleMap = function () { var r = toggle.apply(this, arguments); open(); return r; };
    }
    // Leaving the filter page always closes map mode (however the page is hidden).
    new MutationObserver(function () {
      if (isOpen() && getComputedStyle(page).display === 'none') close(false);
    }).observe(page, { attributes: true, attributeFilter: ['style', 'class', 'hidden'] });
    window.addEventListener('popstate', function () { close(false); });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', install);
  else install();
})();
