

// ── HuntSmart filter-map helpers (dark Leaflet tiles + expand control + species-aware styling) ──
function hsAddDarkLeafletTiles(map) {
  if (!map || typeof L === 'undefined') return null;
  try {
    const token = (typeof MAPBOX_TOKEN !== 'undefined') ? MAPBOX_TOKEN : '';
    if (token) {
      return L.tileLayer('https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/256/{z}/{x}/{y}@2x?access_token=' + token, {
        attribution: '',
        tileSize: 256,
        maxZoom: 19
      }).addTo(map);
    }
  } catch (e) {}
  return L.tileLayer('https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png', {
    attribution: '',
    subdomains: 'abcd',
    maxZoom: 19
  }).addTo(map);
}

function hsInstallLeafletExpandControl(containerId, mapInstance, label) {
  const container = document.getElementById(containerId);
  if (!container || container.dataset.hsExpandInstalled === '1') return;
  container.dataset.hsExpandInstalled = '1';
  container.classList.add('hs-filter-map-container');

  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'hs-map-expand-btn';
  btn.textContent = 'Expand';
  btn.title = 'Expand map';

  let resizeFrame = 0;
  function invalidateMap() {
    if (resizeFrame) cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(function() {
      resizeFrame = 0;
      if (!container.isConnected || !container.clientWidth || !container.clientHeight) return;
      mapInstance.invalidateSize({ animate: false, pan: true });
    });
  }
  // Reparenting, browser chrome, orientation changes and CSS transitions can
  // resize the map without a window resize event. Keep the WMU renderer synced.
  const resizeObserver = typeof ResizeObserver === 'function'
    ? new ResizeObserver(invalidateMap) : null;
  if (resizeObserver) resizeObserver.observe(container);
  mapInstance.on('unload', function() {
    if (resizeObserver) resizeObserver.disconnect();
    if (resizeFrame) cancelAnimationFrame(resizeFrame);
  });
  function refreshMapAfterMove() {
    invalidateMap();
    requestAnimationFrame(invalidateMap);
    if (!resizeObserver) setTimeout(invalidateMap, 240);
  }

  function expandToBody() {
    if (container.dataset.hsFullscreen === '1') return;
    const ph = document.createElement('div');
    ph.className = 'hs-filter-map-placeholder';
    ph.style.height = (container.offsetHeight || 320) + 'px';
    ph.style.width = '100%';
    container._hsOriginalParent = container.parentNode;
    container._hsOriginalNextSibling = container.nextSibling;
    container._hsPlaceholder = ph;
    container.parentNode.insertBefore(ph, container);
    document.body.appendChild(container);
    container.dataset.hsFullscreen = '1';
    container.classList.add('hs-filter-map-fullscreen');
    document.body.classList.add('hs-filter-map-modal-open');
    btn.textContent = 'Collapse';
    btn.title = 'Collapse map';
    refreshMapAfterMove();
  }

  function collapseToOriginalPlace() {
    if (container.dataset.hsFullscreen !== '1') return;
    const parent = container._hsOriginalParent;
    const next = container._hsOriginalNextSibling;
    const ph = container._hsPlaceholder;
    if (parent) {
      if (next && next.parentNode === parent) parent.insertBefore(container, next);
      else parent.appendChild(container);
    }
    if (ph && ph.parentNode) ph.parentNode.removeChild(ph);
    container.dataset.hsFullscreen = '0';
    container.classList.remove('hs-filter-map-fullscreen');
    document.body.classList.remove('hs-filter-map-modal-open');
    btn.textContent = 'Expand';
    btn.title = 'Expand map';
    refreshMapAfterMove();
  }

  btn.onclick = function(e) {
    e.preventDefault();
    e.stopPropagation();
    if (container.dataset.hsFullscreen === '1') collapseToOriginalPlace();
    else expandToBody();
  };

  container._hsCollapseMap = collapseToOriginalPlace;
  container.appendChild(btn);
}

function hsBcWMUHasSpecies(id, selectedSet, data) {
  data = data || (typeof DATA !== 'undefined' ? DATA : []);
  if (!selectedSet || selectedSet.size === 0) return data.some(r => bcMUMatchesPolygon(r.MU, id));
  return data.some(r => bcMUMatchesPolygon(r.MU, id) && (typeof bcSpeciesMatchesAnySelected === 'function' ? bcSpeciesMatchesAnySelected(r.Species, selectedSet) : selectedSet.has(r.Species)));
}

function hsAbWMUHasSpecies(id, selectedSet, cards) {
  cards = cards || ((typeof buildABCards === 'function') ? buildABCards().filter(c => c !== null) : []);
  if (!selectedSet || selectedSet.size === 0) return cards.some(c => typeof abCardMatchesWMU === 'function' ? abCardMatchesWMU(c, id) : String(c.wmu) === String(id));
  return cards.some(c => (typeof abCardMatchesWMU === 'function' ? abCardMatchesWMU(c, id) : String(c.wmu) === String(id)) && selectedSet.has(c.species));
}

let abMapOpen = false;
let abMapInitialized = false;
let abLeafletMapInstance = null;
let abWmuGeoLayer = null;
let abLastFilteredCards = []; // cache of last abApplyFilters result, used by map tooltips

// ── EMBEDDED WMU GEOJSON ──
// Approximate polygon shapes for all major Alberta WMUs.
// Source: Alberta Open Government Data (public domain).
// Coords are [lng, lat] pairs in WGS84.
// AB_WMU_GEOJSON is defined in ab-wmu-geojson.js (loaded via script tag in index.html)
// const AB_WMU_GEOJSON = ...;

// ── ZONE COLOR BY BEST DRAW ODDS FOR THAT WMU ──
// Heat map: green = good odds, yellow = moderate, red = tough, grey = no data
function abWmuFillColor(wmuNum) {
  const num = parseInt(String(wmuNum));
  if (isNaN(num)) return '#888';
  const century = Math.floor(num / 100) * 100;
  switch (century) {
    case 100: return '#4a9e6b';  // deep teal-green
    case 200: return '#2e86ab';  // steel blue
    case 300: return '#7b5ea7';  // muted purple
    case 400: return '#c47c2b';  // warm amber
    case 500: return '#c0392b';  // brick red
    case 600: return '#2e8b7a';  // seafoam teal
    case 700: return '#d4a017';  // golden yellow
    case 800: return '#7a6c2e';  // olive brown
    case 900: return '#5a7a9e';  // slate blue
    default:  return '#888';     // grey — no data
  }
}

// ── STYLE FUNCTION ──
// ── AB WMU NORMALIZATION ──
// Draws with multi-WMU strings (e.g. "102, 118") or sub-area labels
// (e.g. "300 (Area A)") need to be matched against individual polygon IDs.
// abCardMatchesWMU(card, polygonId) returns true if the card belongs to that polygon.
function abNormalizeWMU(raw) {
  // Strip " (Area A/B/...)" suffix → "300 (Area A)" → "300"
  return String(raw || '').replace(/\s*\(Area\s+[^)]+\)/gi, '').trim();
}
function abCardMatchesWMU(card, polygonId) {
  const raw = abNormalizeWMU(card.wmu);
  // Split comma-separated multi-WMU strings and check each part
  return raw.split(',').some(part => part.trim() === polygonId);
}
// Build the set of polygon IDs that have at least one matching card.
// Handles multi-WMU and normalized Area strings.
function abBuildWmuSet(cards) {
  const s = new Set();
  for (const c of cards) {
    const raw = abNormalizeWMU(c.wmu);
    for (const part of raw.split(',')) {
      const id = part.trim();
      if (id) s.add(id);
    }
  }
  return s;
}

// Cache of WMU ids that have real cards — rebuilt by abUpdateMapStyles after each filter run
let _abWmuWithCards = null;

function abWmuGetStyle(feature, isSelected) {
  const id = String(feature.properties.WMUNIT_NUM || '');
  const allCards = (typeof buildABCards === 'function') ? buildABCards().filter(c => c !== null) : [];
  const hasAnyDraws = AB_DATA.length === 0 || (_abWmuWithCards ? _abWmuWithCards.has(id) : allCards.some(c => abCardMatchesWMU(c, id)));
  const speciesActive = typeof abSelSpecies !== 'undefined' && abSelSpecies.size > 0;
  const matchesSpecies = !speciesActive || hsAbWMUHasSpecies(id, abSelSpecies, allCards);
  return {
    fillColor: isSelected ? '#4ade80' : (matchesSpecies ? abWmuFillColor(id) : '#1f2933'),
    fillOpacity: isSelected ? 0.75 : (!hasAnyDraws ? 0.10 : (speciesActive ? (matchesSpecies ? 0.46 : 0.08) : 0.38)),
    color: isSelected ? '#ffffff' : (speciesActive && matchesSpecies ? 'rgba(255,255,255,.22)' : '#1a1a1a'),
    weight: isSelected ? 2.5 : 0.7,
    opacity: isSelected ? 1.0 : (speciesActive && !matchesSpecies ? 0.28 : 0.85)
  };
}

// ── UPDATE ALL ZONE STYLES (called after selection changes) ──
function abUpdateMapStyles() {
  if (!abWmuGeoLayer) return;
  // Rebuild the set of WMUs that have real cards (post-buildABCards quota filter)
  if (AB_DATA.length > 0) {
    const allCards = buildABCards().filter(c => c !== null);
    _abWmuWithCards = abBuildWmuSet(allCards);
  }
  abWmuGeoLayer.eachLayer(layer => {
    const id = String(layer.feature.properties.WMUNIT_NUM || '');
    layer.setStyle(abWmuGetStyle(layer.feature, abSelWMU.has(id)));
  });
  abUpdateMapChips();
  // Keep dropdown in sync
  const dropdown = document.querySelector('#abWMUList select');
  if (dropdown) dropdown.value = abSelWMU.size === 1 ? [...abSelWMU][0] : '';
}

// ── CHIP ROW BELOW MAP ──
function abUpdateMapChips() {
  const chips = document.getElementById('abMapChips');
  if (!chips) return;
  if (abSelWMU.size === 0) {
    chips.innerHTML = '<span style="font-size:11px;color:var(--text-muted)">Click zones to filter · multi-select supported</span>';
    return;
  }
  const sorted = [...abSelWMU].sort((a,b)=>parseInt(a)-parseInt(b));
  chips.innerHTML = sorted.map(w =>
    `<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px 3px 10px;background:rgba(74,222,128,.15);border:1px solid rgba(74,222,128,.35);border-radius:12px;font-size:11px;font-weight:700;color:#4ade80;cursor:default">
      WMU&nbsp;${w}
      <span onclick="abToggleWMU('${w}')" style="cursor:pointer;opacity:.65;font-size:14px;line-height:1;margin-left:1px" title="Remove">×</span>
    </span>`
  ).join('');
  // Add clear all if multiple
  if (abSelWMU.size > 1) {
    chips.innerHTML += `<span onclick="abSidebarClearFilter('wmu')" style="font-size:11px;color:var(--text-muted);text-decoration:underline;cursor:pointer;padding:3px 6px">Clear all</span>`;
  }
}

// ── AUTO-OPEN MAP (called on page load — no button press needed) ──
function abAutoOpenMap() {
  const panel = document.getElementById('abMapPanel');
  const btn = document.getElementById('abMapToggleBtn');
  if (!panel) return;
  // Already open — just make sure Leaflet size is valid
  if (abMapOpen) {
    setTimeout(() => abLeafletMapInstance && abLeafletMapInstance.invalidateSize(), 150);
    return;
  }
  abMapOpen = true;
  panel.style.display = 'block';
  if (btn) {
    btn.innerHTML = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg> Close Map`;
    btn.style.background = 'rgba(74,222,128,.18)';
  }
  const container = document.getElementById('abLeafletMap');
  const containerIsStale = container && !container._leaflet_id;
  if (!abMapInitialized || containerIsStale) {
    abMapInitialized = false;
    abLeafletMapInstance = null;
    abWmuGeoLayer = null;
    abInitLeafletMap();
  } else {
    setTimeout(() => abLeafletMapInstance && abLeafletMapInstance.invalidateSize(), 150);
  }
}

// ── TOGGLE MAP PANEL OPEN/CLOSE ──
function abToggleMap() {
  const panel = document.getElementById('abMapPanel');
  const btn = document.getElementById('abMapToggleBtn');
  if (!panel || !btn) return;
  abMapOpen = !abMapOpen;
  panel.style.display = abMapOpen ? 'block' : 'none';
  btn.innerHTML = abMapOpen
    ? `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg> Close Map`
    : `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg> Filter by Map`;
  btn.style.background = abMapOpen ? 'rgba(74,222,128,.18)' : 'rgba(74,222,128,.08)';
  if (abMapOpen) {
    // If the container div was re-rendered by abBuildWMUList(), Leaflet's
    // _leaflet_id marker will be gone — detect this and re-init from scratch.
    const container = document.getElementById('abLeafletMap');
    const containerIsStale = container && !container._leaflet_id;
    if (!abMapInitialized || containerIsStale) {
      abMapInitialized = false;
      abLeafletMapInstance = null;
      abWmuGeoLayer = null;
      abInitLeafletMap();
    } else {
      setTimeout(() => abLeafletMapInstance && abLeafletMapInstance.invalidateSize(), 150);
    }
  }
}

// ── INIT LEAFLET MAP ──
function abInitLeafletMap() {
  if (abMapInitialized) return;
  abMapInitialized = true;

  // Make sure Leaflet CSS is loaded
  if (!document.querySelector('link[href*="leaflet"]')) {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
    document.head.appendChild(link);
  }

  function initWhenReady() {
    abLeafletMapInstance = L.map('abLeafletMap', {
      center: [54.0, -115.0],
      zoom: 5,
      minZoom: 4,
      maxZoom: 13,
      zoomControl: true,
      attributionControl: false,
      scrollWheelZoom: true,   // always on
      touchZoom: true,         // pinch zoom always on
      tap: true
    });

    L.control.attribution({ prefix: '© <a href="https://openstreetmap.org/copyright" target="_blank">OSM</a>', position: 'bottomright' }).addTo(abLeafletMapInstance);
    hsInstallLeafletExpandControl('abLeafletMap', abLeafletMapInstance, 'Alberta');

    // Hide the scroll hint — no longer needed since zoom is always active
    const hint = document.getElementById('abMapScrollHint');
    if (hint) hint.style.display = 'none';

    // OpenStreetMap tile layer — same as albertahuntmap.ca
    hsAddDarkLeafletTiles(abLeafletMapInstance);

    // Add WMU polygons from embedded GeoJSON
    abWmuGeoLayer = L.geoJSON(AB_WMU_GEOJSON, {
      style: feature => abWmuGetStyle(feature, false),
      onEachFeature: (feature, layer) => {
        const id = String(feature.properties.WMUNIT_NUM || '');
        const hasDraws = AB_DATA.length === 0 || (() => {
          const allCards = buildABCards().filter(c => c !== null);
          return allCards.some(c => abCardMatchesWMU(c, id));
        })();

        // Hover effects — selected zones keep their green style, only unselected get white glow
        layer.on('mouseover', function(e) {
          const isSelected = abSelWMU.has(id);
          if (!isSelected) {
            this.setStyle({ fillColor: '#ffffff', fillOpacity: 0.35, weight: 1.5, color: '#ffffff' });
          } else {
            // Brighten slightly to acknowledge hover, but keep selected look
            this.setStyle({ fillColor: '#4ade80', fillOpacity: 0.92, weight: 3, color: '#ffffff' });
          }
          // Count how many cards would show for this WMU under current non-WMU filters.
          // We take the already-filtered result set and count cards matching this WMU,
          // OR if this WMU is not currently selected we count from the full filtered-minus-WMU set.
          let wmuCardCount;
          if (abSelWMU.has(id)) {
            // WMU is already in the filter — count cards in the current result that match it
            wmuCardCount = abLastFilteredCards.filter(c => abCardMatchesWMU(c, id)).length;
          } else {
            // WMU is not selected — simulate adding it: apply all current non-WMU filters to all cards
            const allCards = buildABCards().filter(c => c !== null);
            const thresh = AB_ODDS_STEPS[abMinOdds] || 0;
            wmuCardCount = allCards.filter(c => {
              if (!abCardMatchesWMU(c, id)) return false;
              if (abSelSpecies.size > 0 && !abSelSpecies.has(c.species)) return false;
              if (abSelClass.size > 0) {
                const d = (c.draw || '').toLowerCase();
                const match = [...abSelClass].some(cl => {
                  if (cl === 'Antlered') return d.includes('antlered') && !d.includes('antlerless');
                  if (cl === 'Antlerless') return d.includes('antlerless');
                  if (cl === 'Any') return !d.includes('antlered') && !d.includes('antlerless');
                  return false;
                });
                if (!match) return false;
              }
              const odds = c.personalOdds !== null ? c.personalOdds : c.latestOdds;
              if (odds < thresh) return false;
              if (abProfileFilter === 'has_profile' && isNaN(c.userPts)) return false;
              if (abProfileFilter === 'above_threshold' && c.thresholdStatus !== 'above') return false;
              if (abProfileFilter === 'below_threshold' && c.thresholdStatus !== 'below') return false;
              return true;
            }).length;
          }
          const tipText = wmuCardCount > 0
            ? `<b style="color:#4ade80">WMU ${id}</b><br><span style="font-size:11px;color:#aaa">${wmuCardCount} draw${wmuCardCount !== 1 ? 's' : ''} available</span>`
            : `<b>WMU ${id}</b><br><span style="font-size:11px;color:#888">No draws match current filters</span>`;
          this.bindTooltip(tipText, {
            sticky: true,
            direction: 'top',
            offset: [0, -4],
            opacity: 1,
            className: 'ab-wmu-tip'
          }).openTooltip(e.latlng);
        });

        layer.on('mouseout', function() {
          // Always restore to the correct persistent style (selected = green, unselected = default)
          this.setStyle(abWmuGetStyle(feature, abSelWMU.has(id)));
          this.closeTooltip();
        });

        // Click: toggle zone in filter
        layer.on('click', function() {
          if (!hasDraws) return; // don't select zones with no draws
          abToggleWMU(id);
          // abToggleWMU already calls abUpdateMapStyles + abApplyFilters
        });
      }
    }).addTo(abLeafletMapInstance);

    // Fit map to Alberta bounds
    abLeafletMapInstance.fitBounds([[49.0, -120.0], [60.0, -110.0]]);
    abUpdateMapChips();
  }

  // If Leaflet already loaded, init immediately; otherwise load it first
  if (typeof L !== 'undefined') {
    initWhenReady();
  } else {
    const script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
    script.onload = initWhenReady;
    document.head.appendChild(script);
  }
}


// ══════════════════════════════════════════════════════════════
// ── BC WMU INTERACTIVE MAP
// ══════════════════════════════════════════════════════════════

function bcWmuFillColor(wmuId) {
  const region = parseInt((wmuId || '').split('-')[0]);
  if (region === 1) return '#4a8f5a';
  if (region === 2) return '#6aab76';
  if (region === 3) return '#9bc46a';
  if (region === 4) return '#c49a35';
  if (region === 5) return '#c06828';
  if (region === 6) return '#7a8fd4';
  if (region === 7) return '#a064c8';
  if (region === 8) return '#5ab8c4';
  if (region === 9) return '#c45a8a';
  return '#666';
}

function bcWmuGetStyle(feature, isSelected) {
  const id = feature.properties.wmu_id || '';
  const hasAnyDraws = DATA.length === 0 || DATA.some(r => bcMUMatchesPolygon(r.MU, id));
  const speciesActive = typeof selSpecies !== 'undefined' && selSpecies.size > 0;
  const matchesSpecies = !speciesActive || hsBcWMUHasSpecies(id, selSpecies, DATA);
  return {
    fillColor:    isSelected ? '#4ade80' : (matchesSpecies ? bcWmuFillColor(id) : '#1f2933'),
    fillOpacity:  isSelected ? 0.75 : (!hasAnyDraws ? 0.10 : (speciesActive ? (matchesSpecies ? 0.46 : 0.08) : 0.38)),
    color:        isSelected ? '#ffffff' : (speciesActive && matchesSpecies ? 'rgba(255,255,255,.22)' : '#18241e'),
    weight:       isSelected ? 2.5 : 0.7,
    opacity:      isSelected ? 1.0 : (speciesActive && !matchesSpecies ? 0.28 : 0.85)
  };
}

function bcToggleWMUFull(id) {
  selFpZoneCodes.clear();
  if (selMUsFull.has(id)) selMUsFull.delete(id); else selMUsFull.add(id);
  bcUpdateMapStyles();
  applyFilters();
}

function bcUpdateMapStyles() {
  if (!bcWmuGeoLayer) return;
  bcWmuGeoLayer.eachLayer(function(layer) {
    const id = layer.feature.properties.wmu_id || '';
    layer.setStyle(bcWmuGetStyle(layer.feature, selMUsFull.has(id)));
  });
  bcUpdateMapChips();
}

function bcUpdateMapChips() {
  const chips = document.getElementById('bcMapChips');
  if (!chips) return;
  if (selMUsFull.size === 0) {
    chips.innerHTML = '<span style="font-size:11px;color:var(--text-muted)">Click zones to filter · multi-select supported</span>';
    return;
  }
  const sorted = [...selMUsFull].sort();
  chips.innerHTML = sorted.map(id =>
    '<span style="display:inline-flex;align-items:center;gap:4px;padding:3px 9px 3px 10px;background:rgba(74,222,128,.15);border:1px solid rgba(74,222,128,.35);border-radius:12px;font-size:11px;font-weight:700;color:#4ade80;cursor:default">' +
      'WMU\u00a0' + id +
      '<span onclick="bcToggleWMUFull(\'' + id + '\')" style="cursor:pointer;opacity:.65;font-size:14px;line-height:1;margin-left:1px" title="Remove">\u00d7</span>' +
    '</span>'
  ).join('');
  if (selMUsFull.size > 1) {
    chips.innerHTML += '<span onclick="selMUsFull.clear();bcUpdateMapStyles();applyFilters();" style="font-size:11px;color:var(--text-muted);text-decoration:underline;cursor:pointer;padding:3px 6px">Clear all</span>';
  }
}

function bcToggleMap() {
  const panel = document.getElementById('bcMapPanel');
  const btn = document.getElementById('bcMapToggleBtn');
  if (!panel || !btn) return;
  bcMapOpen = !bcMapOpen;
  panel.style.display = bcMapOpen ? 'block' : 'none';
  btn.innerHTML = bcMapOpen
    ? '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg> Close Map'
    : '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="3 6 9 3 15 6 21 3 21 18 15 21 9 18 3 21"/><line x1="9" y1="3" x2="9" y2="18"/><line x1="15" y1="6" x2="15" y2="21"/></svg> Filter by Map';
  btn.style.background = bcMapOpen ? 'rgba(74,222,128,.18)' : 'rgba(74,222,128,.08)';
  if (bcMapOpen) {
    var container = document.getElementById('bcLeafletMap');
    if (!bcMapInitialized || (container && !container._leaflet_id)) {
      bcMapInitialized = false;
      bcLeafletMapInstance = null;
      bcWmuGeoLayer = null;
      bcInitLeafletMap();
    } else {
      setTimeout(function() { bcLeafletMapInstance && bcLeafletMapInstance.invalidateSize(); }, 150);
    }
  }
}

function bcInitLeafletMap() {
  if (bcMapInitialized) return;
  bcMapInitialized = true;

  if (!document.querySelector('link[href*="leaflet"]')) {
    var link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css';
    document.head.appendChild(link);
  }

  function doInit() {
    if (bcWmuGeoJSON) {
      bcRenderMap(bcWmuGeoJSON);
    } else {
      var container = document.getElementById('bcLeafletMap');
      if (container) {
        var loader = document.createElement('div');
        loader.id = 'bcMapLoader';
        loader.style.cssText = 'position:absolute;inset:0;display:flex;align-items:center;justify-content:center;z-index:500;background:var(--bg-secondary,#111);border-radius:10px';
        loader.innerHTML = '<span style="font-size:12px;color:var(--text-muted)">Loading BC map\u2026</span>';
        container.appendChild(loader);
      }
      bcWmuGeoJSON = BC_WMU_GEOJSON;
      var loader = document.getElementById('bcMapLoader');
      if (loader) loader.remove();
      bcRenderMap(BC_WMU_GEOJSON);
    }
  }

  if (typeof L !== 'undefined') {
    doInit();
  } else {
    var script = document.createElement('script');
    script.src = 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js';
    script.onload = doInit;
    document.head.appendChild(script);
  }
}

// ── BC MU NORMALIZATION ──
// Some BC draw records have modifier suffixes (*, **, ***, +) that denote
// partial-area or special-condition hunts within the same base WMU polygon.
// Strip those suffixes so map polygon matching works for all variants.
const _bcNormMUCache = new Map();
function bcNormalizeMU(mu) {
  // Strip trailing modifier suffixes (* +), then remove leading zeros from
  // the sub-number so "5-01" normalizes to "5-1" to match GeoJSON IDs.
  // Memoised: called for every draw row x every polygon when styling the map.
  const key = String(mu || '');
  let out = _bcNormMUCache.get(key);
  if (out === undefined) {
    const stripped = key.trim().replace(/[\s\*\+]+$/, '').trim();
    out = stripped.replace(/^(\d+)-0*(\d+)$/, '$1-$2');
    if (_bcNormMUCache.size > 20000) _bcNormMUCache.clear();
    _bcNormMUCache.set(key, out);
  }
  return out;
}
// BC draw rows grouped by normalised WMU; rebuilt only when DATA is replaced.
let _bcRowsByMU = null, _bcRowsByMUData = null;
function bcRowsForMU(polygonId) {
  if (typeof DATA === 'undefined' || !DATA) return [];
  if (_bcRowsByMUData !== DATA || !_bcRowsByMU || _bcRowsByMU._n !== DATA.length) {
    _bcRowsByMU = new Map(); _bcRowsByMU._n = DATA.length; _bcRowsByMUData = DATA;
    for (const r of DATA) { const k = bcNormalizeMU(r.MU); let a = _bcRowsByMU.get(k); if (!a) _bcRowsByMU.set(k, a = []); a.push(r); }
  }
  return _bcRowsByMU.get(bcNormalizeMU(polygonId)) || [];
}
function bcMUMatchesPolygon(mu, polygonId) {
  return bcNormalizeMU(mu) === bcNormalizeMU(polygonId);
}

function bcRenderMap(geojson) {
  var container = document.getElementById('bcLeafletMap');
  if (!container) return;

  bcLeafletMapInstance = L.map('bcLeafletMap', {
    center: [54.0, -124.0],
    zoom: 5,
    minZoom: 4,
    maxZoom: 13,
    zoomControl: true,
    attributionControl: false,
    scrollWheelZoom: true,
    touchZoom: true
  });

  L.control.attribution({ prefix: '© <a href="https://openstreetmap.org/copyright" target="_blank">OSM</a>', position: 'bottomright' }).addTo(bcLeafletMapInstance);
  hsInstallLeafletExpandControl('bcLeafletMap', bcLeafletMapInstance, 'BC');

  hsAddDarkLeafletTiles(bcLeafletMapInstance);

  var wmusWithDraws = new Set(DATA.map(function(r) { return bcNormalizeMU(r.MU); }));

  bcWmuGeoLayer = L.geoJSON(geojson, {
    style: function(feature) { return bcWmuGetStyle(feature, false); },
    onEachFeature: function(feature, layer) {
      var id = feature.properties.wmu_id || '';
      var hasDraws = wmusWithDraws.has(id);

      layer.on('mouseover', function(e) {
        var isSelected = selMUsFull.has(id);
        if (!isSelected) {
          this.setStyle({ fillColor: '#ffffff', fillOpacity: 0.35, weight: 1.5, color: '#ffffff' });
        } else {
          this.setStyle({ fillColor: '#4ade80', fillOpacity: 0.92, weight: 3, color: '#ffffff' });
        }
        var cardCount = isSelected
          ? filtered.filter(function(r) { return bcMUMatchesPolygon(r.MU, id); }).length
          : DATA.filter(function(r) {
              if (!bcMUMatchesPolygon(r.MU, id)) return false;
              if (selSpecies.size > 0 && !(typeof bcSpeciesMatchesAnySelected === 'function' ? bcSpeciesMatchesAnySelected(r.Species, selSpecies) : selSpecies.has(r.Species))) return false;
              if (!bcMatchesMinOdds(r,selMinOdds)) return false;
              return true;
            }).length;
        var tipText = cardCount > 0
          ? '<b style="color:#4ade80">WMU ' + id + '</b><br><span style="font-size:11px;color:#aaa">' + cardCount + ' draw' + (cardCount !== 1 ? 's' : '') + ' available</span>'
          : '<b>WMU ' + id + '</b><br><span style="font-size:11px;color:#888">No draws match filters</span>';
        this.bindTooltip(tipText, { sticky: true, direction: 'top', offset: [0, -4], opacity: 1, className: 'ab-wmu-tip' }).openTooltip(e.latlng);
      });

      layer.on('mouseout', function() {
        this.setStyle(bcWmuGetStyle(feature, selMUsFull.has(id)));
        this.closeTooltip();
      });

      layer.on('click', function() {
        if (!hasDraws) return;
        bcToggleWMUFull(id);
      });
    }
  }).addTo(bcLeafletMapInstance);

  bcLeafletMapInstance.fitBounds([[48.3, -139.0], [60.0, -114.0]]);
  bcUpdateMapChips();
}

// ══════════════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════════
// ══════════════════════════════════════════════════════════════
// ── FULL-PAGE MAP TAB — Mapbox GL JS (3D terrain)
// ══════════════════════════════════════════════════════════════

let fullMapProvince    = 'BC';
let fullMapInitialized = { BC: false, AB: false };
let fullMapInstance    = null;
let fullMapGeoLayer    = null; // kept for pin location lookup
let fullMapSelRegions  = new Set();
let fullMapSelectedSpecies = '';
let fullMapResearchRegion = '', fullMapResearchClass = '', fullMapResearchSeason = '';
let fullMapSelectedWMU = '';
let _fullMapUserMarker = null;
let _fullMapUserAccuracy = null;
let fullMapSortMode    = 'odds';

let _fullMapStyle      = 'streets';
let _fullMapTerrain3D  = false;
let _fullMapLEHVisible = false;
let _fullMapLEHLoading = false;
let fullMapLEHRequestId = 0;
let _fullMapLEHOpacity = 0.65; // V9: outline-first LEH zones, only a tiny default fill
let _fullMapWMUOpacity = 1.0; // multiplier: 1 = full, 0 = invisible
let _fullMapLEHSpecies = ''; // empty = user must select a species before LEH zones draw
let _hoveredWMU        = null;
let _hoveredLEH        = null;
let _activeLEH         = null;
let _fullMapSelectedLEHZone = null; // { id, mu, zoneLetter, species, label }

function _fullMapClearLEHZoneFilter(refreshResults = true) {
  const hadZone=!!_fullMapSelectedLEHZone;
  document.getElementById('hsSelectedLEHZoneBadge')?.remove();
  if (_activeLEH != null) _setLEHFeatureState(_activeLEH, { active: false });
  _activeLEH = null;
  _fullMapSelectedLEHZone = null;
  _setLEHHoverFilter(null);
  if(typeof _contextLEHRefreshPaint==='function') _contextLEHRefreshPaint();
  fullMapUpdateChips();
  if (hadZone && refreshResults && (fullMapSelRegions.size || fullMapResearchRegion || fullMapSelectedSpecies)) fullMapShowResults();
}

function _fullMapSelectLEHZoneFeature(feature) {
  if (!feature || !feature.properties) return;
  const id = String(feature.id ?? feature.properties.id);
  const canonical = _contextLEHFeatures.find(f=>String(f.id)===id);
  if(!canonical)return;
  const p=canonical.properties,mu=_lehCleanMU(p.mu),zoneLetter=p.zoneLetter||'',species=p.zt;
  const codes=String(p.huntCodes||'').split(',').filter(Boolean);
  const matching=DATA.filter(r=>bcMUMatchesPolygon(r.MU,mu)&&codes.includes(String(r.Code).padStart(4,'0'))&&_fullMapRowMatchesBC(r));
  if (!matching.length) return;
  if(!fullMapSelectedSpecies&&new Set(matching.map(r=>r.Species)).size===1)fullMapSelectedSpecies=matching[0].Species;
  const region=window.HSMapResearch?.regionForMU(mu);
  if(region)fullMapResearchRegion=region;
  fullMapSelRegions.clear();fullMapSelRegions.add(mu);fullMapSelectedWMU=mu;
  _fullMapSelectedLEHZone = { id, mu, zoneLetter, species, label:p.label, huntCodes:codes, boundaryKind:p.boundaryKind };
  _setLEHActiveFromFeature(canonical);
  if(typeof _contextLEHRefreshPaint==='function') _contextLEHRefreshPaint();
  fullMapBuildSelectors();fullMapRefreshStyles();fullMapUpdateChips();fullMapShowResults();
  // Fit to the full selected hunt, including associated polygons beyond the WMU.
  const related=_contextLEHFeatures.filter(f=>String(f.properties.huntCodes).split(',').some(c=>codes.includes(c)));
  if(related.length && typeof _fullMapFitFeature==='function')_fullMapFitFeature({geometry:{type:'GeometryCollection',geometries:related.map(f=>f.geometry)}},13);
}

function _fullMapDrawMatchesLEHZone(row) {
  const selected = _fullMapSelectedLEHZone;
  if (!selected || fullMapProvince !== 'BC') return true;
  return !!row && bcMUMatchesPolygon(row.MU,selected.mu) && _lehZoneTypeForSpecies(row.Species)===selected.species && selected.huntCodes.includes(String(row.Code).padStart(4,'0'));
}

// ── LEH zone type colours ──
const _LEH_COLORS = {
  'MOUNTAIN SHEEP':    '#e8a838',
  'MOUNTAIN GOAT':     '#60a5fa',
  'MOOSE':             '#4ade80',
  'ELK':               '#f97316',
  'CARIBOU':           '#a78bfa',
  'BLACK BEAR':        '#94a3b8',
  'MULE DEER':         '#fbbf24',
  'WHITE-TAILED DEER': '#f472b6',
  'BISON':             '#fb923c',
  'TURKEY':            '#34d399',
};

// Mapbox style URLs — highest quality available
const _MB_STYLES = {
  streets:   'mapbox://styles/mapbox/dark-v11',
  satellite: 'mapbox://styles/mapbox/satellite-streets-v12',  // Maxar Vivid + Vexcel aerial (sub-metre resolution)
  topo:      'mapbox://styles/mapbox/outdoors-v12',           // Mapbox Outdoors — contours, hillshade, terrain labels
};

// Layer/source IDs
const _SRC_WMU        = 'wmu-src';
const _LYR_WMU_FILL   = 'wmu-fill';
const _LYR_WMU_LINE   = 'wmu-line';
const _SRC_LEH        = 'leh-src';
const _LYR_LEH_FILL   = 'leh-fill';
const _LYR_LEH_LINE   = 'leh-line';
const _LYR_LEH_HOVER_FILL = 'leh-hover-fill';
const _LYR_LEH_HOVER_LINE = 'leh-hover-line';

// BC region colours (for fill expression)
// Alberta's five regulation regions; exceptional WMUs follow the official regional grouping.
const _AB_REGION_PALETTE = [
  ['Prairie', '#d4b35d'], ['Parkland', '#619bcc'], ['Foothills', '#d3844b'],
  ['Mountain', '#9b82ce'], ['Northern Boreal', '#4eae94']
];
function abRegionColorExpression(property = 'WMUNIT_NUM') {
  const region = ['match', ['to-string', ['get', property]],
    '732', 1, ['728', '730', '936'], 2, '841', 5,
    ['floor', ['/', ['to-number', ['get', property], 0], 100]]];
  return ['match', region, ..._AB_REGION_PALETTE.flatMap(([, color], i) => [i + 1, color]), '#727d82'];
}
function abRegionLegendHTML() {
  return _AB_REGION_PALETTE.map(([name, color]) => '<span><i style="background:' + color + '"></i>' + name + '</span>').join('');
}

const _BC_REGION_COLORS = {
  '1':'#4a8f5a','2':'#6aab76','3':'#9bc46a','4':'#c49a35',
  '5':'#c06828','6':'#7a8fd4','7':'#a064c8','8':'#5ab8c4','9':'#c45a8a'
};

// ── Province switch ──
function fullMapSetProvince(prov) {
  if (fullMapProvince === prov) return;
  fullMapInstance?.__hsWmuHover?.clear();
  _hoveredWMU=null;
  fullMapProvince = prov;
  const cardsButton=document.getElementById('hsRbCards');
  if(cardsButton){
    cardsButton.hidden=prov==='BC';
    if(cardsButton.hidden)cardsButton.style.setProperty('display','none','important');
    else cardsButton.style.removeProperty('display');
  }
  fullMapResearchRegion = fullMapResearchClass = fullMapResearchSeason = '';
  fullMapSelRegions.clear();
  fullMapSelectedSpecies = '';
  fullMapSelectedWMU = '';
  _fullMapSelectedLEHZone = null;
  const bcBtn = document.getElementById('mapToggleBC');
  const abBtn = document.getElementById('mapToggleAB');
  if (bcBtn) bcBtn.classList.toggle('active', prov === 'BC');
  if (abBtn) abBtn.classList.toggle('active', prov === 'AB');
  if (fullMapInstance) { fullMapInstance.remove(); fullMapInstance = null; fullMapGeoLayer = null; }
  fullMapInitialized[prov] = false;
  fullMapHideResults();
  fullMapBuildSelectors();
  fullMapUpdateChips();
  fullMapUpdateLEHSpeciesDropdown();
  fullMapMobileRefresh();
  fullMapInit();
}

// ── Entry point ──
function setHuntMapStatus(id, state, message = '') {
  const overlay = document.getElementById(id);
  if (!overlay) return;
  overlay.dataset.state = state;
  window.HSMapSplash?.status(id, state);
  overlay.hidden = state === 'ready';
  overlay.style.display = state === 'ready' ? 'none' : '';
  const status = document.getElementById(id + 'Text');
  if (status.textContent !== message) status.textContent = message;
  overlay.querySelector('.map-retry').hidden = state !== 'error';
  if (state === 'error') scheduleMapAutoRetry(id, overlay); else cancelMapAutoRetry(id);
}

// When the map fails because the connection dropped (e.g. ERR_NAME_NOT_RESOLVED for api.mapbox.com), retry by
// itself once Mapbox is reachable again: immediately on the browser's 'online' event, otherwise by probing every
// 5 s, backing off to 60 s. Stops as soon as the map leaves the error state or the user retries manually.
const _mapAutoRetry = {};
function cancelMapAutoRetry(id) {
  const r = _mapAutoRetry[id];
  if (!r) return;
  clearTimeout(r.timer);
  window.removeEventListener('online', r.onOnline);
  delete _mapAutoRetry[id];
}
function scheduleMapAutoRetry(id, overlay) {
  if (_mapAutoRetry[id]) return;
  const r = _mapAutoRetry[id] = { delay: 5000, timer: 0, busy: false };
  const text = document.getElementById(id + 'Text');
  if (text && !/Reconnecting/.test(text.textContent)) text.textContent = (text.textContent || 'The map did not finish loading.') + ' Reconnecting automatically…';
  const retry = () => {
    if (_mapAutoRetry[id] !== r || overlay.dataset.state !== 'error') return cancelMapAutoRetry(id);
    cancelMapAutoRetry(id);
    overlay.querySelector('.map-retry')?.click();
  };
  const probe = () => {
    if (_mapAutoRetry[id] !== r || r.busy) return;
    if (document.hidden || navigator.onLine === false) return next();
    r.busy = true;
    const ctl = typeof AbortController === 'function' ? new AbortController() : null;
    const t = setTimeout(() => ctl?.abort(), 4000);
    fetch('https://api.mapbox.com/', { mode: 'no-cors', cache: 'no-store', signal: ctl?.signal })
      .then(retry, next)
      .finally(() => { clearTimeout(t); r.busy = false; });
  };
  function next() {
    if (_mapAutoRetry[id] !== r) return;
    clearTimeout(r.timer);
    r.timer = setTimeout(probe, r.delay);
    r.delay = Math.min(60000, Math.round(r.delay * 1.6));
  }
  r.onOnline = () => { r.delay = 5000; clearTimeout(r.timer); r.timer = setTimeout(probe, 500); };
  window.addEventListener('online', r.onOnline);
  next();
}

let huntMapLibraryPending;
function ensureHuntMapLibrary() {
  if (window.mapboxgl?.Map) return Promise.resolve();
  if (!huntMapLibraryPending) {
    huntMapLibraryPending = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      const timeout = setTimeout(fail, 12000);
      function fail() {
        clearTimeout(timeout);
        script.remove();
        reject(new Error('Mapbox GL could not load'));
      }
      script.src = 'https://api.mapbox.com/mapbox-gl-js/v3.3.0/mapbox-gl.js';
      script.onload = () => {
        if (!window.mapboxgl?.Map) return fail();
        clearTimeout(timeout);
        resolve();
      };
      script.onerror = fail;
      document.head.appendChild(script);
    }).finally(() => { huntMapLibraryPending = null; });
  }
  return huntMapLibraryPending;
}

function watchHuntMapStartup(map, statusId, layerId, isCurrent, reset) {
  const timeout = setTimeout(() => {
    if (!isCurrent() || map.getLayer(layerId)) return;
    reset();
    setHuntMapStatus(statusId, 'error', 'The map did not finish loading.');
  }, 18000);
  map.once('remove', () => clearTimeout(timeout));
  map.on('render', ready);
  map.on('idle', ready);
  function ready() {
    if (!isCurrent() || !map.getLayer(layerId) || !map.areTilesLoaded()) return;
    clearTimeout(timeout);
    map.off('render', ready);
    map.off('idle', ready);
    setHuntMapStatus(statusId, 'ready');
  }
}

function fullMapInit() {
  const province = fullMapProvince;
  if(province==='AB'&&window.HSABOfficialCatalogue&&!fullMapInstance){
    window.HSABOfficialCatalogue.ensure().then(()=>{if(fullMapProvince==='AB'){fullMapBuildSelectors();fullMapRefreshStyles();if(fullMapSelRegions.size)fullMapShowResults()}}).catch(e=>console.warn('Official Alberta boundaries unavailable',e));
  }
  if (fullMapInstance && fullMapInitialized[province]) {
    fullMapInstance.resize();
    return;
  }
  setHuntMapStatus('fullMapLoading', 'loading', `Loading ${province === 'BC' ? 'BC' : province === 'YT' ? 'Yukon' : province === 'SK' ? 'Saskatchewan' : 'Alberta'} map…`);
  const init = () => {
    if (province !== fullMapProvince || fullMapInstance) return;
    const token = (typeof MAPBOX_TOKEN !== 'undefined') ? MAPBOX_TOKEN : '';
    if (!token) throw new Error('Mapbox token missing');
    mapboxgl.accessToken = token;
    if (province === 'BC') _fullMapInitBC();
    else if (province === 'YT') _fullMapInitYT();
    else if (province === 'SK') _fullMapInitSK();
    else _fullMapInitAB();
  };
  return ensureHuntMapLibrary().then(init).catch(error => {
    if (province !== fullMapProvince) return;
    console.error('[HuntSmart map]', error);
    setHuntMapStatus('fullMapLoading', 'error', 'The map could not load.');
  });
}

// Retain the geographical camera during in-app BC hunting system switches.
// Automatic initial fits must not overwrite the transferred viewport.
window.HSMapModeCamera = (() => {
  let transfer = null;
  const route = mode => mode==='gos' ? '/bc-gos' : '/interactive-map';
  const current = mode => transfer?.mode===mode && location.pathname.startsWith(route(mode));
  const get = mode => current(mode) ? transfer.camera : null;
  const clear = () => { transfer=null; };
  const release = e => {
    if (!transfer || !current(transfer.mode)) return;
    const page = transfer.mode==='gos' ? '#bcOpenSeasonsPage' : '#mapPage';
    if (e.target?.closest?.(page) && !e.target.closest('[data-hs-im-mode],[data-research-mode]')) clear();
  };
  for (const type of ['pointerdown','wheel','keydown']) window.addEventListener(type,release,{capture:true,passive:true});
  window.addEventListener('popstate',clear);
  return {
    begin(mode,map){
      clear();
      if(!map)return;
      const center=map.getCenter();
      transfer={mode,camera:{center:[center.lng,center.lat],zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch(),padding:map.getPadding()}};
    }, get, clear,
    navigation(page){if(transfer&&page!==(transfer.mode==='gos'?'bcOpenSeasons':'map'))clear();},
    apply(mode,map){const camera=get(mode);if(camera&&map){map.stop();map.resize();map.jumpTo(camera);}}
  };
})();

// ── Build base Mapbox map ──
// Match the Species Map's one-tap coordinate copy on both Hunt Map renderers.
function installHuntMapCoordinateCopy(map) {
  const container = map.getContainer();
  const canvas = map.getCanvas();
  const canvasContainer = map.getCanvasContainer();
  let armed = false, toastTimer;
  const control = document.createElement('div');
  control.className = 'mapboxgl-ctrl hs-coordinate-control';
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'hs-coordinate-drop-pin';
  button.setAttribute('aria-label', 'Copy coordinates from map');
  button.setAttribute('aria-pressed', 'false');
  button.title = 'Copy coordinates from map';
  button.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z"></path><circle cx="12" cy="10" r="2.5"></circle></svg>';
  control.appendChild(button);
  const toast = document.createElement('div');
  toast.className = 'hs-coordinate-copy-toast';
  toast.setAttribute('role', 'status');
  toast.setAttribute('aria-live', 'polite');
  container.appendChild(toast);
  // On phones the research drawer overlays the map rather than shrinking it.
  // Keep the coordinate tool (and its confirmation) in the exposed map area.
  const panel = container.id === 'osMap'
    ? document.querySelector('#bcOpenSeasonsPage .os-panel')
    : document.getElementById('fullMapResultsDrawer');
  let offset = 0, layoutFrame = 0;
  const reposition = () => {
    layoutFrame = 0;
    const mapBounds = container.getBoundingClientRect();
    const buttonBounds = control.getBoundingClientRect();
    const panelBounds = panel?.getBoundingClientRect();
    const open = panel && (panel.classList.contains('open') || panel.classList.contains('hs-drawer-open'));
    let next = 0;
    if (window.innerWidth <= 820 && open && panelBounds?.height &&
        panelBounds.left < buttonBounds.right && panelBounds.right > buttonBounds.left &&
        panelBounds.top < buttonBounds.bottom + offset && panelBounds.bottom > buttonBounds.top + offset) {
      next = Math.max(0,Math.ceil(buttonBounds.bottom + offset - panelBounds.top + 8));
      // A fully expanded drawer leaves no usable map; don't place a control
      // above the map's top edge while the user is reading its contents.
      next = Math.min(next,Math.max(0,buttonBounds.top + offset - mapBounds.top - 70));
    }
    if (next !== offset) {
      offset = next;
      container.style.setProperty('--hs-coordinate-offset',offset+'px');
    }
  };
  const scheduleLayout = () => { if (!layoutFrame) layoutFrame=requestAnimationFrame(reposition); };
  const layoutObserver = new ResizeObserver(scheduleLayout);
  layoutObserver.observe(container);
  layoutObserver.observe(control);
  if (panel) layoutObserver.observe(panel);
  const panelObserver = panel && new MutationObserver(scheduleLayout);
  panelObserver?.observe(panel,{attributes:true,attributeFilter:['class','style','data-snap']});
  window.addEventListener('resize',scheduleLayout);
  panel?.addEventListener('transitionend',scheduleLayout);
  const setArmed = value => {
    armed = value;
    button.setAttribute('aria-pressed', String(value));
    container.classList.toggle('hs-coordinate-armed', value);
  };
  const showToast = message => {
    clearTimeout(toastTimer);
    toast.textContent = message;
    toast.classList.add('show');
    toastTimer = setTimeout(() => toast.classList.remove('show'), 3000);
  };
  const legacyCopy = text => {
    const field = document.createElement('textarea');
    field.value = text;
    field.setAttribute('readonly', '');
    field.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0;pointer-events:none;';
    document.body.appendChild(field);
    field.focus({preventScroll:true});
    field.select();
    field.setSelectionRange(0,text.length);
    let copied = false;
    try { copied = document.execCommand('copy'); } catch {}
    field.remove();
    return copied;
  };
  const copy = text => {
    const fallback = () => showToast(legacyCopy(text) ? 'Coordinates copied' : 'Could not copy coordinates');
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(text).then(() => showToast('Coordinates copied')).catch(fallback);
    else fallback();
  };
  button.addEventListener('click', e => {
    e.preventDefault();
    e.stopPropagation();
    if(!armed)map.stop();
    setArmed(!armed);
  });
  // Capture the gesture on the outer map container, before WMU pointer handlers
  // and Mapbox's delegated overlay clicks. A tap copies once; a drag does not.
  let press = null, consumed = null;
  const coords = e => {
    const bounds = canvas.getBoundingClientRect();
    return [e.clientX - bounds.left, e.clientY - bounds.top];
  };
  const onMapSurface = e => e.target === canvas || e.target === canvasContainer;
  const finish = e => {
    const point = map.unproject(coords(e));
    if (!Number.isFinite(point.lat) || !Number.isFinite(point.lng)) return;
    consumed = {x:e.clientX,y:e.clientY,at:performance.now()};
    setArmed(false);
    const lng = ((point.lng + 180) % 360 + 360) % 360 - 180;
    copy(`${point.lat.toFixed(6)}, ${lng.toFixed(6)}`);
  };
  const stopClick = e => { e.preventDefault(); e.stopImmediatePropagation(); };
  const onDown = e => {
    if (!container.contains(e.target)) return;
    if (!e.isPrimary) { if (press) press.moved = true; return; }
    consumed = null;
    press = armed && onMapSurface(e) && e.button === 0
      ? {id:e.pointerId,x:e.clientX,y:e.clientY,moved:false} : null;
  };
  const onMove = e => {
    if (press?.id === e.pointerId && Math.hypot(e.clientX-press.x,e.clientY-press.y)>7) press.moved=true;
  };
  const onCancel = e => { if (press?.id === e.pointerId) press = null; };
  const onUp = e => {
    if (press?.id !== e.pointerId) return;
    const p = press; press = null;
    if (!armed || !onMapSurface(e)) return;
    if (p.moved || Math.hypot(e.clientX-p.x,e.clientY-p.y)>7) {
      // Some browsers still emit a click after a map drag. Do not copy it.
      consumed = {x:e.clientX,y:e.clientY,at:performance.now()};
      return;
    }
    // Keep subsequent WMU pointer-up handlers out of this gesture. Mapbox can
    // still finish its mouse/touch interaction via its native release events.
    e.stopImmediatePropagation();
    finish(e);
  };
  const onClick = e => {
    if (!container.contains(e.target)) return;
    if (consumed && performance.now()-consumed.at<800 &&
        Math.hypot(e.clientX-consumed.x,e.clientY-consumed.y)<24) {
      stopClick(e); return;
    }
    if (!armed || !onMapSurface(e)) return;
    stopClick(e);
    finish(e); // Fallback for keyboard/synthetic clicks without pointer events.
  };
  const onKey = e => { if (e.key === 'Escape' && armed) { press=null; setArmed(false); } };
  const listeners = {pointerdown:onDown,pointermove:onMove,pointercancel:onCancel,pointerup:onUp,click:onClick};
  for (const [type,handler] of Object.entries(listeners)) window.addEventListener(type,handler,true);
  container.addEventListener('keydown', onKey);
  map.addControl({
    onAdd: () => control,
    onRemove: () => {
      setArmed(false);
      clearTimeout(toastTimer);
      cancelAnimationFrame(layoutFrame);
      layoutObserver.disconnect();
      panelObserver?.disconnect();
      window.removeEventListener('resize',scheduleLayout);
      panel?.removeEventListener('transitionend',scheduleLayout);
      container.style.removeProperty('--hs-coordinate-offset');
      for (const [type,handler] of Object.entries(listeners)) window.removeEventListener(type,handler,true);
      container.removeEventListener('keydown', onKey);
      toast.remove();
      control.remove();
    }
  }, 'bottom-left');
  scheduleLayout();
}

function _fullMapBuild(center, zoom) {
  const container = document.getElementById('fullMapLeaflet');
  if (!container) return null;
  container.innerHTML = '';

  // A deep link already has a selected WMU and the lightweight vector index.
  // Start at that extent instead of downloading and rendering the province first.
  let initialBounds = fullMapProvince === 'AB' ? [[-120.2, 48.8], [-109.6, 60.2]] : fullMapProvince === 'YT' ? _YT_BOUNDS : fullMapProvince === 'SK' ? _SK_BOUNDS : [[-139.3, 48.1], [-113.8, 60.2]];
  const focused = fullMapProvince==='BC' && fullMapSelectedWMU && fullMapSelRegions.size===1;
  if(focused){
    const feature = (typeof bcWmuGeoJSON!=='undefined' && bcWmuGeoJSON)?.features?.find(f=>f.properties.wmu_id===fullMapSelectedWMU);
    const bbox = feature && _lehGeometryBounds(feature.geometry);
    if(bbox && bbox.flat().every(Number.isFinite))initialBounds=bbox;
  }
  const map = new mapboxgl.Map({
    container: 'fullMapLeaflet',
    style: _MB_STYLES[_fullMapStyle] || _MB_STYLES.satellite,
    center, zoom,
    ...(fullMapProvince==='BC'&&window.HSMapModeCamera.get('leh') ? window.HSMapModeCamera.get('leh') : {bounds:initialBounds}),
    fitBoundsOptions: { padding:focused?70:28, duration:0 },
    minZoom: 3, maxZoom: 20,
    projection: 'mercator',
    // 512px tiles = sharper imagery at same zoom (Mapbox GL default)
    // Unlocks Maxar Vivid + Vexcel aerial sub-metre tiles for BC/AB
  });

  map.addControl(new mapboxgl.ScaleControl(), 'bottom-left');
  installHuntMapCoordinateCopy(map);
  if(fullMapProvince==='BC')window.HSMapModeCamera.apply('leh',map);
  map.__hsWmuHover=window.HSWMUHover?.attachGL(map,mapboxgl.Marker,e=>{
    if(!map.getLayer(_LYR_WMU_FILL))return null;
    const hit=map.queryRenderedFeatures(e.point,{layers:[_LYR_WMU_FILL]})[0];
    const collection=fullMapProvince==='BC'?(bcWmuGeoJSON||BC_WMU_GEOJSON):AB_WMU_GEOJSON;
    const id=String(hit?.properties?.wmu_id||hit?.properties?.WMUNIT_NUM||'');
    return id&&collection?window.HSWMUHover.index(collection).byId.get(id):null;
  },{blocked:e=>!!_getTopLEHFeatureAtPoint(e)});
  return map;
}


function _fullMapFitProvinceOverview(prov) {
  if(prov==='BC'&&window.HSMapModeCamera?.get('leh'))return;
  if (!fullMapInstance) return;
  const bounds = prov === 'AB'
    ? [[-120.2, 48.8], [-109.6, 60.2]]
    : prov === 'YT' ? _YT_BOUNDS
    : prov === 'SK' ? _SK_BOUNDS
    : [[-139.3, 48.1], [-113.8, 60.2]];
  fullMapInstance.resize();
  fullMapInstance.fitBounds(bounds, {
    padding: { top: 28, bottom: 28, left: 28, right: 28 },
    duration: 0,
    bearing: 0,
    pitch: 0
  });
  if (fullMapInstance.getPitch && fullMapInstance.getPitch() !== 0) {
    fullMapInstance.jumpTo({ pitch: 0, bearing: 0 });
  }
}

function _resetFullMapInstance(map, province) {
  map.remove();
  fullMapInstance = null;
  fullMapGeoLayer = null;
  fullMapInitialized[province] = false;
}

function _watchFullMapStartup(map, province) {
  watchHuntMapStartup(map, 'fullMapLoading', _LYR_WMU_FILL,
    () => fullMapInstance === map && fullMapProvince === province,
    () => _resetFullMapInstance(map, province));
}

// ── BC init ──
function _fullMapInitBC() {
  const map = _fullMapBuild([-126.3, 54.4], 4.15);
  if (!map) return;
  fullMapInstance = map;
  fullMapInitialized['BC'] = true;
  _watchFullMapStartup(map, 'BC');
  if(fullMapSelectedWMU && fullMapSelectedSpecies)_lehGetZones([fullMapSelectedWMU]).catch(()=>{});

  map.once('style.load', () => {
    fullMapBuildSelectors();
    setTimeout(hsRailBootstrap, 80);

    const geojson = bcWmuGeoJSON || BC_WMU_GEOJSON;
    bcWmuGeoJSON = geojson;

    map.addSource(_SRC_WMU, { type: 'geojson', data: geojson, generateId: true });

    // Build fill-color expression using region prefix
    const colorExpr = ['case', ['boolean', ['feature-state', 'selected'], false], '#4ade80'];
    const matchExpr = ['match',
      ['slice', ['get', 'wmu_id'], 0, ['index-of', '-', ['get', 'wmu_id']]],
      ...Object.entries(_BC_REGION_COLORS).flatMap(([k,v]) => [k, v]),
      '#555555'
    ];
    colorExpr.push(matchExpr);

    map.addLayer({
      id: _LYR_WMU_FILL, type: 'fill', source: _SRC_WMU,
      paint: {
        'fill-color': colorExpr,
        'fill-opacity': ['case',
          ['boolean', ['feature-state', 'selected'], false], 0.75,
          ['boolean', ['feature-state', 'hovered'],  false], 0.5,
          ['boolean', ['feature-state', 'matchesSpecies'],  false], 0.44,
          0.08
        ],
      }
    });

    map.addLayer({
      id: _LYR_WMU_LINE, type: 'line', source: _SRC_WMU,
      paint: {
        'line-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#ffffff', '#1a2a1a'],
        'line-width':  ['case', ['boolean', ['feature-state', 'selected'], false], 2.5, 0.7],
        'line-opacity': 0.8,
      }
    });

    // Set feature states
    geojson.features.forEach((feat, i) => {
      const id = feat.properties.wmu_id || '';
      const hasDraws = bcRowsForMU(id).length > 0;
      const matchesSpecies = _fullMapUnitMatchesSpecies(id);
      map.setFeatureState({ source: _SRC_WMU, id: i }, { hasDraws, matchesSpecies, selected: false, hovered: false });
    });

    // Hover
    map.on('mousemove', _LYR_WMU_FILL, e => {
      const lehHit = _getTopLEHFeatureAtPoint(e);
      if (lehHit && _showLEHMapTooltip(e, lehHit)) { if(_hoveredWMU!==null){map.setFeatureState({source:_SRC_WMU,id:_hoveredWMU},{hovered:false});_hoveredWMU=null;} _setLEHHoverFromFeature(lehHit); map.getCanvas().style.cursor = 'crosshair'; return; }
      _clearLEHHover();
      if (!e.features.length) return;
      const feat = e.features[0];
      const id = feat.properties.wmu_id || '';
      if (_hoveredWMU !== null && _hoveredWMU !== feat.id) {
        map.setFeatureState({ source: _SRC_WMU, id: _hoveredWMU }, { hovered: false });
      }
      _hoveredWMU = feat.id;
      map.setFeatureState({ source: _SRC_WMU, id: feat.id }, { hovered: true });
      map.getCanvas().style.cursor = 'pointer';
      _showMapTooltip(e, id, 'BC');
    });
    map.on('mouseleave', _LYR_WMU_FILL, () => {
      _clearLEHHover();
      if (_hoveredWMU !== null) { map.setFeatureState({ source: _SRC_WMU, id: _hoveredWMU }, { hovered: false }); _hoveredWMU = null; }
      map.getCanvas().style.cursor = '';
      _hideMapTooltip();
    });

    // Click
    map.on('click', e=>{
      if(fullMapProvince==='BC'&&window.HSMultiWMU?.pick('leh',map,e))return;
      if(fullMapProvince!=='BC'||!fullMapResearchRegion||!map.getLayer(_LYR_WMU_FILL))return;
      const id=map.queryRenderedFeatures(e.point,{layers:[_LYR_WMU_FILL]})[0]?.properties?.wmu_id;
      if(id&&window.HSMapResearch.matchesRegion(id,fullMapResearchRegion))return;
      if(e.originalEvent)e.originalEvent._hsReturnBC=true;
      fullMapResearchRegion='';
      fullMapSelectWMU('',false);
      fullMapHideResults();
      if(location.hash.startsWith('#bcleh?')){
        const params=new URLSearchParams({species:fullMapSelectedSpecies||'',cls:fullMapResearchClass||'',season:fullMapResearchSeason||''});
        history.replaceState(history.state,'','#bcleh?'+params);
      }
      map.stop();map.setPadding({top:0,left:0,bottom:0,right:0});
      _fullMapFitProvinceOverview('BC');
    });
    map.on('click', _LYR_WMU_FILL, e => {
      if (e.originalEvent?._hsAreaSelection || e.originalEvent?._hsReturnBC || e.originalEvent?._hsWMUToggledFromLEH) return;
      const zoneHit = _getTopLEHFeatureAtPoint(e);
      if (zoneHit) return; // zone layer owns this click
      const id = e.features[0].properties.wmu_id || '';
      if (!DATA.some(r => bcMUMatchesPolygon(r.MU, id))) return;
      _fullMapToggleRegion(id, e.features[0].id);
    });

    _syncTileButtons();
    if(fullMapSelectedWMU){const selected=geojson.features.find(f=>f.properties.wmu_id===fullMapSelectedWMU);if(selected)_fullMapFitFeature(selected,13,0);}
    else if(fullMapResearchRegion)window.HSMapResearch?.fitLEHRegion(fullMapResearchRegion);else if(!fullMapSelRegions.size)_fullMapFitProvinceOverview('BC');
    fullMapRefreshStyles();
    // Resize + refit a few frames later so the opening view is correct after
    // nav/topbar layout finishes measuring.
    setTimeout(() => { if (fullMapProvince === 'BC' && fullMapInstance === map && fullMapSelRegions.size === 0 && !fullMapResearchRegion) { map.resize(); _fullMapFitProvinceOverview('BC'); } }, 80);
    setTimeout(() => { if (fullMapProvince === 'BC' && fullMapInstance === map && fullMapSelRegions.size === 0 && !fullMapResearchRegion) { map.resize(); _fullMapFitProvinceOverview('BC'); } }, 250);
    fullMapUpdateLEHSpeciesDropdown();
    if (_fullMapTerrain3D) _applyTerrain(true);
  });

  map.on('error', e => console.error('[Map]', e.error));
}

// ── AB init ──
// Yukon: the base map only; subzones, seasons, harvest and closed areas come from the lazily loaded
// Yukon module (yt-open-seasons.js, installed by scripts/install-yt-ab-gos.cjs as window.HSYTGOS).
const _YT_BOUNDS = [[-141.1, 59.9], [-123.7, 69.7]];
function _fullMapInitYT() {
  const map = _fullMapBuild([-135.5, 64.2], 4.2);
  if (!map) return;
  fullMapInstance = map;
  fullMapInitialized['YT'] = true;
  map.on('load', () => {
    if (fullMapInstance !== map) return;
    setHuntMapStatus('fullMapLoading', 'ready');
    window.HSMapSplash?.status('fullMapLoading', 'ready');
    _syncTileButtons();
    _fullMapFitProvinceOverview('YT');
    window.HSYTGOS?.setActive(true);
    if (_fullMapTerrain3D) _applyTerrain(true);
  });
}

// Saskatchewan: the base map only; zones, seasons, draws and closed areas come from the lazily loaded
// Saskatchewan module (sk-open-seasons.js, installed by scripts/install-sk-gos.cjs as window.HSSKGOS).
const _SK_BOUNDS = [[-110.1, 48.9], [-101.3, 60.1]];
function _fullMapInitSK() {
  const map = _fullMapBuild([-105.7, 54.5], 4.4);
  if (!map) return;
  fullMapInstance = map;
  fullMapInitialized['SK'] = true;
  map.on('load', () => {
    if (fullMapInstance !== map) return;
    setHuntMapStatus('fullMapLoading', 'ready');
    window.HSMapSplash?.status('fullMapLoading', 'ready');
    _syncTileButtons();
    _fullMapFitProvinceOverview('SK');
    window.HSSKGOS?.setActive(true);
    if (typeof _fullMapTerrain3D !== 'undefined' && _fullMapTerrain3D && typeof _applyTerrain === 'function') _applyTerrain(true);
  });
}

function _fullMapInitAB() {
  const dataReady = Promise.all([loadABData(), loadABHarvest()]);
  dataReady.catch(() => {});
  const map = _fullMapBuild([-115.0, 54.3], 4.35);
  if (!map) return;
  fullMapInstance = map;
  fullMapInitialized['AB'] = true;
  _watchFullMapStartup(map, 'AB');

  map.on('load', async () => {
    try { await dataReady; } catch (error) {
      if (fullMapInstance !== map) return;
      _resetFullMapInstance(map, 'AB');
      setHuntMapStatus('fullMapLoading', 'error', 'Alberta draw data could not load.');
      console.error('[HuntSmart Alberta map]', error);
      return;
    }
    if (fullMapInstance !== map) return;
    fullMapBuildSelectors();
    setTimeout(hsRailBootstrap, 80);

    map.addSource(_SRC_WMU, { type: 'geojson', data: AB_WMU_GEOJSON, generateId: true });

    map.addLayer({
      id: _LYR_WMU_FILL, type: 'fill', source: _SRC_WMU,
      paint: {
        'fill-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#4ade80',
          abRegionColorExpression()
        ],
        'fill-opacity': ['case',
          ['boolean', ['feature-state', 'selected'], false], 0.75,
          ['boolean', ['feature-state', 'hovered'],  false], 0.5,
          ['boolean', ['feature-state', 'matchesSpecies'],  false], 0.44,
          0.08
        ],
      }
    });

    map.addLayer({
      id: _LYR_WMU_LINE, type: 'line', source: _SRC_WMU,
      paint: {
        'line-color': ['case', ['boolean', ['feature-state', 'selected'], false], '#ffffff', '#1a1a2a'],
        'line-width':  ['case', ['boolean', ['feature-state', 'selected'], false], 2.5, 0.7],
        'line-opacity': 0.8,
      }
    });

    const allCards = buildABCards().filter(c => c !== null);
    AB_WMU_GEOJSON.features.forEach((feat, i) => {
      const id = String(feat.properties.WMUNIT_NUM || '');
      const hasDraws = allCards.some(c => abCardMatchesWMU(c, id))||!!window.HSABOfficialCatalogue?.matches(id);
      const matchesSpecies = _fullMapUnitMatchesSpecies(id);
      map.setFeatureState({ source: _SRC_WMU, id: i }, { hasDraws, matchesSpecies, selected: false, hovered: false });
    });

    map.on('mousemove', _LYR_WMU_FILL, e => {
      if (!e.features.length) return;
      const feat = e.features[0];
      const id = String(feat.properties.WMUNIT_NUM || '');
      if (_hoveredWMU !== null && _hoveredWMU !== feat.id) {
        map.setFeatureState({ source: _SRC_WMU, id: _hoveredWMU }, { hovered: false });
      }
      _hoveredWMU = feat.id;
      map.setFeatureState({ source: _SRC_WMU, id: feat.id }, { hovered: true });
      map.getCanvas().style.cursor = 'pointer';
      _showMapTooltip(e, id, 'AB');
    });
    map.on('mouseleave', _LYR_WMU_FILL, () => {
      if (_hoveredWMU !== null) { map.setFeatureState({ source: _SRC_WMU, id: _hoveredWMU }, { hovered: false }); _hoveredWMU = null; }
      map.getCanvas().style.cursor = '';
      _hideMapTooltip();
    });

    map.on('click', _LYR_WMU_FILL, e => {
      const id = String(e.features[0].properties.WMUNIT_NUM || '');
      const allCards = buildABCards().filter(c => c !== null);
      if (!allCards.some(c => abCardMatchesWMU(c, id))&&!window.HSABOfficialCatalogue?.matches(id)) return;
      _fullMapToggleRegion(id, e.features[0].id);
    });

    _syncTileButtons();
    _fullMapFitProvinceOverview('AB');
    setTimeout(() => { if (fullMapProvince === 'AB' && fullMapInstance === map && fullMapSelRegions.size === 0) { map.resize(); _fullMapFitProvinceOverview('AB'); } }, 80);
    setTimeout(() => { if (fullMapProvince === 'AB' && fullMapInstance === map && fullMapSelRegions.size === 0) { map.resize(); _fullMapFitProvinceOverview('AB'); } }, 250);
    fullMapUpdateLEHSpeciesDropdown();
    fullMapMobileRefresh();
    if (_fullMapTerrain3D) _applyTerrain(true);
  });
}


// ── Tooltip ──
let _mapTooltipEl = null;

function _ensureMapTooltip() {
  if (!_mapTooltipEl) {
    _mapTooltipEl = document.createElement('div');
    _mapTooltipEl.id = 'hsFullMapTooltip';
    _mapTooltipEl.style.cssText = 'position:fixed;z-index:9000;pointer-events:none;background:#1a1a1a;border:1px solid #3a3a3a;border-radius:8px;padding:7px 12px;font-size:12px;color:#e8e8e8;box-shadow:0 4px 16px rgba(0,0,0,.6);white-space:nowrap';
    document.body.appendChild(_mapTooltipEl);
  }
  return _mapTooltipEl;
}

function _positionMapTooltip(e) {
  if (!_mapTooltipEl || !e || !e.originalEvent) return;
  _mapTooltipEl.style.left = (e.originalEvent.clientX + 14) + 'px';
  _mapTooltipEl.style.top  = (e.originalEvent.clientY - 10) + 'px';
}

function _showLEHMapTooltip(e, feature) {
  if (!feature || !feature.properties) return false;
  const p = feature.properties;
  const el = _ensureMapTooltip();
  el.style.borderColor = '#f0b429';
  const label = p.label || _lehFormatZoneLabel('', p.mu || '', p.zoneLetter || '');
  const species = p.zt || '';
  el.innerHTML = `<b style="color:#f0b429">${label}</b>${species ? `<br><span style="font-size:10px;color:#aaa">${species}</span>` : ''}`;
  el.style.display = 'block';
  _positionMapTooltip(e);
  fullMapMobileShowZonePill(label, species);
  return true;
}

function _getTopLEHFeatureAtPoint(e) {
  if (!_fullMapLEHVisible || !fullMapInstance || !e || !e.point) return null;
  const layers = [_LYR_LEH_FILL, _LYR_LEH_LINE].filter(id => fullMapInstance.getLayer(id));
  if (!layers.length) return null;
  const hits = fullMapInstance.queryRenderedFeatures(e.point, { layers });
  return hits && hits.length ? hits[0] : null;
}



function _getTopWMUFeatureAtPoint(e) {
  if (!fullMapInstance || !e || !e.point || !fullMapInstance.getLayer(_LYR_WMU_FILL)) return null;
  const hits = fullMapInstance.queryRenderedFeatures(e.point, { layers: [_LYR_WMU_FILL] });
  return hits && hits.length ? hits[0] : null;
}

function _setLEHFeatureState(featureId, patch) {
  if (!fullMapInstance || featureId == null || !fullMapInstance.getSource(_SRC_LEH)) return;
  // Zone highlight is filter-driven; no asynchronous tile feature-state writes.
  // This avoids stale state buckets when switching species rapidly.
}

function _setLEHHoverFilter(featureId) {
  if (!fullMapInstance) return;
  const fid = featureId == null ? '__none__' : String(featureId);
  const filter = ['any',
    ['==', ['get', 'id'], fid],
    ['==', ['to-string', ['id']], fid]
  ];
  [_LYR_LEH_HOVER_FILL, _LYR_LEH_HOVER_LINE].forEach(layerId => {
    if (fullMapInstance.getLayer(layerId)) {
      try { fullMapInstance.setFilter(layerId, filter); } catch(e) {}
    }
  });
}

function _clearLEHHover() {
  if (_hoveredLEH != null) {
    _setLEHFeatureState(_hoveredLEH, { hovered: false });
    _hoveredLEH = null;
  }
  // Keep a tapped/active zone highlighted on mobile; otherwise remove the hover highlight.
  _setLEHHoverFilter(_activeLEH);
}

function _setLEHHoverFromFeature(f) {
  if (!f) return;
  const id = f.id ?? f.properties?.id;
  if (id == null) return;
  if (_hoveredLEH !== id) {
    _clearLEHHover();
    _hoveredLEH = id;
  }
  _setLEHFeatureState(id, { hovered: true });
  _setLEHHoverFilter(id);
}

function _setLEHActiveFromFeature(f) {
  if (!f) return;
  const id = f.id ?? f.properties?.id;
  if (id == null) return;
  if (_activeLEH != null && _activeLEH !== id) _setLEHFeatureState(_activeLEH, { active: false });
  _activeLEH = id;
  _setLEHFeatureState(id, { active: true, hovered: true });
  _setLEHHoverFilter(id);
}

function _showMapTooltip(e, id, prov) {
  // LEH zones sit inside WMUs, so Mapbox can fire the WMU hover at the same time.
  // Always give LEH zones priority so the tooltip says "Zone A of MU 3-17" instead of only "WMU 3-17".
  if (prov === 'BC') {
    const lehHit = _getTopLEHFeatureAtPoint(e);
    if (lehHit && _showLEHMapTooltip(e, lehHit)) return;
  }
  // WMU identity is now the centered, non-interactive outline label.
  _hideMapTooltip();
}
function _hideMapTooltip() {
  if (_mapTooltipEl) _mapTooltipEl.style.display = 'none';
  fullMapMobileHideZonePill();
}


// ══════════════════════════════════════════════════════════════
// ── MAP SEARCH (WMU units + Mapbox Geocoder for cities) ──
// ══════════════════════════════════════════════════════════════

let _searchDebounceTimer = null;
let _searchGeocodeCtrl   = null; // AbortController for in-flight geocode
let _searchCursorIdx     = -1;
let _searchLastItems     = [];

// Fast local city suggestions so partial searches like “kel” show Kelowna immediately.
const FULLMAP_LOCAL_CITIES = [
  // BC
  { prov:'BC', label:'Vancouver', sub:'City · Lower Mainland', coords:[-123.1207,49.2827] },
  { prov:'BC', label:'Victoria', sub:'City · Vancouver Island', coords:[-123.3656,48.4284] },
  { prov:'BC', label:'Kelowna', sub:'City · Okanagan', coords:[-119.4960,49.8880] },
  { prov:'BC', label:'Kamloops', sub:'City · Thompson', coords:[-120.3273,50.6745] },
  { prov:'BC', label:'Prince George', sub:'City · Omineca', coords:[-122.7497,53.9171] },
  { prov:'BC', label:'Williams Lake', sub:'City · Cariboo', coords:[-122.1418,52.1418] },
  { prov:'BC', label:'Smithers', sub:'City · Skeena', coords:[-127.1669,54.7825] },
  { prov:'BC', label:'Cranbrook', sub:'City · Kootenay', coords:[-115.7688,49.5096] },
  { prov:'BC', label:'Fort St. John', sub:'City · Peace', coords:[-120.8462,56.2524] },
  { prov:'BC', label:'Terrace', sub:'City · Skeena', coords:[-128.6035,54.5182] },
  { prov:'BC', label:'Prince Rupert', sub:'City · Skeena', coords:[-130.3208,54.3150] },
  { prov:'BC', label:'Penticton', sub:'City · Okanagan', coords:[-119.5937,49.4991] },
  { prov:'BC', label:'Nelson', sub:'City · Kootenay', coords:[-117.2948,49.4928] },
  { prov:'BC', label:'Revelstoke', sub:'City · Kootenay', coords:[-118.2023,50.9981] },
  { prov:'BC', label:'Merritt', sub:'City · Thompson', coords:[-120.7896,50.1123] },
  // AB
  { prov:'AB', label:'Calgary', sub:'City · Alberta', coords:[-114.0719,51.0447] },
  { prov:'AB', label:'Edmonton', sub:'City · Alberta', coords:[-113.4938,53.5461] },
  { prov:'AB', label:'Red Deer', sub:'City · Alberta', coords:[-113.8112,52.2681] },
  { prov:'AB', label:'Lethbridge', sub:'City · Alberta', coords:[-112.8451,49.6956] },
  { prov:'AB', label:'Medicine Hat', sub:'City · Alberta', coords:[-110.6766,50.0405] },
  { prov:'AB', label:'Grande Prairie', sub:'City · Alberta', coords:[-118.8027,55.1707] },
  { prov:'AB', label:'Fort McMurray', sub:'City · Alberta', coords:[-111.3803,56.7267] },
  { prov:'AB', label:'Hinton', sub:'Town · Alberta', coords:[-117.5857,53.4001] },
  { prov:'AB', label:'Jasper', sub:'Town · Alberta', coords:[-118.0814,52.8737] },
  { prov:'AB', label:'Banff', sub:'Town · Alberta', coords:[-115.5708,51.1784] },
];
function _searchRankText(label, q) {
  const l = String(label || '').toLowerCase();
  if (l === q) return 0;
  if (l.startsWith(q)) return 1;
  if (l.includes(q)) return 2;
  return 9;
}
function _searchDedupeAndLimit(items, limit = 3) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const key = `${item.type}|${String(item.label || '').toLowerCase()}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(item);
    if (out.length >= limit) break;
  }
  return out;
}

// Called on every keystroke
function fullMapHandleSearch(val) {
  const clearBtn = document.getElementById('fullMapSearchClear');
  if (clearBtn) clearBtn.style.display = val ? 'block' : 'none';

  clearTimeout(_searchDebounceTimer);
  if (!val.trim()) { _searchHideResults(); return; }

  // Show loading immediately
  _searchShowLoading();

  _searchDebounceTimer = setTimeout(() => _searchRun(val.trim()), 280);
}


function _searchParseCoords(query) {
  const raw = String(query || '').trim();
  if (!raw) return null;

  // Supports: 50.123,-122.55 | 50.123 -122.55 | N50.123 W122.55 | 50.123N 122.55W
  let normalized = raw
    .replace(/,/g, ' ')
    .replace(/([NSEW])/gi, ' $1 ')
    .replace(/\s+/g, ' ')
    .trim();

  const nums = normalized.match(/[-+]?\d+(?:\.\d+)?/g);
  if (!nums || nums.length < 2) return null;

  let a = parseFloat(nums[0]);
  let b = parseFloat(nums[1]);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;

  const upper = raw.toUpperCase();
  const hasS = /(^|[^A-Z])S\s*\d|\d\s*S/.test(upper);
  const hasW = /(^|[^A-Z])W\s*\d|\d\s*W/.test(upper);
  const hasE = /(^|[^A-Z])E\s*\d|\d\s*E/.test(upper);

  // Default to lat,lng because that is how hunters usually type coordinates.
  let lat = a;
  let lng = b;

  // If first number clearly looks like longitude and second like latitude, swap.
  if (Math.abs(a) > 90 && Math.abs(b) <= 90) {
    lng = a;
    lat = b;
  }

  if (hasS) lat = -Math.abs(lat);
  if (hasW) lng = -Math.abs(lng);
  if (hasE) lng = Math.abs(lng);

  // BC/AB are west longitudes. If someone types N50 W122 but the minus is missing,
  // keep western Canada searches useful by flipping positive longitudes over 90.
  if (!hasE && lng > 90) lng = -Math.abs(lng);

  if (Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  const inCanadaWest = lat >= 48 && lat <= 61 && lng >= -140 && lng <= -109;
  if (!inCanadaWest) return null;

  return [lng, lat];
}

function _searchCoordLabel(coords) {
  return `${coords[1].toFixed(5)}, ${coords[0].toFixed(5)}`;
}

function _searchRun(query) {
  const q = String(query || '').trim().toLowerCase();
  const ranked = [];

  function add(item, score) {
    ranked.push({ ...item, _score: score });
  }

  // ── 0. Coordinate search (local, instant) ──
  const coord = _searchParseCoords(query);
  if (coord) {
    add({
      type: 'coords',
      label: _searchCoordLabel(coord),
      sub: 'Coordinates',
      icon: '',
      badge: 'GPS',
      coords: coord,
      action: () => _searchFlyToCoords(coord, 12),
    }, 0);
  }

  // ── 1. Local city suggestions — fast partial matches like “kel” → Kelowna ──
  FULLMAP_LOCAL_CITIES
    .filter(c => !c.prov || c.prov === fullMapProvince)
    .map(c => ({ ...c, rank: _searchRankText(c.label, q) }))
    .filter(c => c.rank < 9)
    .sort((a,b) => a.rank - b.rank || a.label.localeCompare(b.label))
    .forEach(c => add({
      type: 'city',
      label: c.label,
      sub: c.sub,
      icon: '',
      badge: 'City',
      coords: c.coords,
      action: () => _searchFlyToCoords(c.coords, 9.5),
    }, 10 + c.rank));

  // ── 2. WMU unit search (local, instant) ──
  if (fullMapProvince === 'BC') {
    const geojson = (typeof bcWmuGeoJSON !== 'undefined' && bcWmuGeoJSON) ||
                    (typeof BC_WMU_GEOJSON !== 'undefined' && BC_WMU_GEOJSON);
    if (geojson && geojson.features) {
      geojson.features.forEach(feat => {
        const id = feat.properties.wmu_id || '';
        const label = `WMU ${id}`;
        const rank = Math.min(_searchRankText(id, q), _searchRankText(label, q));
        if (rank < 9) {
          const hasDraws = (typeof DATA !== 'undefined') && DATA.some(r => bcMUMatchesPolygon(r.MU, id));
          add({
            type: 'wmu',
            label,
            sub: hasDraws ? 'Has draws in dataset' : 'No draws in current filter',
            icon: '',
            badge: 'WMU',
            action: () => _searchFlyToWMU_BC(id, feat),
          }, 20 + rank);
        }
      });
    }
  } else if (typeof AB_WMU_GEOJSON !== 'undefined' && AB_WMU_GEOJSON.features) {
    AB_WMU_GEOJSON.features.forEach(feat => {
      const id = String(feat.properties.WMUNIT_NUM || '');
      const name = feat.properties.WMUNIT_NAM || feat.properties.NAME || '';
      const label = `WMU ${id}${name ? ' — ' + name : ''}`;
      const rank = Math.min(_searchRankText(id, q), _searchRankText(label, q), name ? _searchRankText(name, q) : 9);
      if (rank < 9) {
        add({
          type: 'wmu',
          label,
          sub: 'Alberta Wildlife Management Unit',
          icon: '',
          badge: 'WMU',
          action: () => _searchFlyToWMU_AB(id, feat),
        }, 20 + rank);
      }
    });
  }

  ranked.sort((a,b) => a._score - b._score || String(a.label).localeCompare(String(b.label)));
  const localResults = _searchDedupeAndLimit(ranked, 3);

  // Show local matches immediately. If we already have 3, no need for a network geocode.
  _searchRenderResults(localResults);
  if (localResults.length >= 3) return;

  // ── 3. Mapbox fallback for cities/places not in the local list ──
  if (_searchGeocodeCtrl) { try { _searchGeocodeCtrl.abort(); } catch(e) {} }
  _searchGeocodeCtrl = new AbortController();

  const token = (typeof MAPBOX_TOKEN !== 'undefined') ? MAPBOX_TOKEN : '';
  if (!token) return;

  const bbox = fullMapProvince === 'BC'
    ? '-139.1,48.3,-114.0,60.1'
    : '-120.0,49.0,-110.0,60.0';

  const remaining = Math.max(1, 3 - localResults.length);
  const url = `https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json` +
    `?access_token=${token}&bbox=${bbox}&types=place,locality,neighborhood,poi&limit=${remaining}&country=CA`;

  fetch(url, { signal: _searchGeocodeCtrl.signal })
    .then(r => r.json())
    .then(data => {
      const geoResults = (data.features || []).map(f => ({
        type: 'city',
        label: f.text || f.place_name,
        sub: f.place_name,
        icon: '',
        badge: 'City',
        coords: f.center,
        action: () => _searchFlyToCoords(f.center, 10),
      }));
      _searchRenderResults(_searchDedupeAndLimit([...localResults, ...geoResults], 3));
    })
    .catch(err => {
      if (err.name !== 'AbortError') _searchRenderResults(localResults);
    });
}

function _searchRenderResults(items) {
  _searchLastItems = items;
  _searchCursorIdx = -1;
  const el = document.getElementById('fullMapSearchResults');
  if (!el) return;

  if (!items.length) {
    el.innerHTML = '<div class="fsr-no-results">No results found</div>';
  } else {
    el.innerHTML = items.map((item, i) => `
      <div class="fsr-item" data-idx="${i}" onmousedown="fullMapSearchSelect(${i})">
        <div style="flex:1;min-width:0">
          <div class="fsr-label" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${item.label}</div>
          <div class="fsr-sub" style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${item.sub}</div>
        </div>
        <span class="fsr-badge ${item.type}">${item.badge}</span>
      </div>
    `).join('');
  }

  el.classList.add('visible');
}

function _searchShowLoading() {
  const el = document.getElementById('fullMapSearchResults');
  if (!el) return;
  el.innerHTML = '<div class="fsr-loading">Searching…</div>';
  el.classList.add('visible');
}

function _searchHideResults() {
  const el = document.getElementById('fullMapSearchResults');
  if (el) el.classList.remove('visible');
  _searchLastItems = [];
  _searchCursorIdx = -1;
}

function fullMapSearchSelect(idx) {
  const item = _searchLastItems[idx];
  if (!item) return;
  item.action();
  // Clear search box
  const input = document.getElementById('fullMapSearchInput');
  if (input) input.value = '';
  const clearBtn = document.getElementById('fullMapSearchClear');
  if (clearBtn) clearBtn.style.display = 'none';
  _searchHideResults();
}

function fullMapSearchKeydown(e) {
  const items = _searchLastItems;
  if (!items.length) return;
  if (e.key === 'ArrowDown') {
    e.preventDefault();
    _searchCursorIdx = Math.min(_searchCursorIdx + 1, items.length - 1);
    _searchHighlightCursor();
  } else if (e.key === 'ArrowUp') {
    e.preventDefault();
    _searchCursorIdx = Math.max(_searchCursorIdx - 1, 0);
    _searchHighlightCursor();
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const idx = _searchCursorIdx >= 0 ? _searchCursorIdx : 0;
    fullMapSearchSelect(idx);
  } else if (e.key === 'Escape') {
    _searchHideResults();
  }
}

function _searchHighlightCursor() {
  const el = document.getElementById('fullMapSearchResults');
  if (!el) return;
  el.querySelectorAll('.fsr-item').forEach((row, i) => {
    row.style.background = i === _searchCursorIdx ? '#252525' : '';
  });
}

function fullMapSearchFocus() {
  const input = document.getElementById('fullMapSearchInput');
  if (input && input.value.trim()) fullMapHandleSearch(input.value);
}

function fullMapSearchBlur() {
  // Slight delay so onmousedown on result fires first
  setTimeout(_searchHideResults, 200);
}

function fullMapSearchClear() {
  const input = document.getElementById('fullMapSearchInput');
  if (input) { input.value = ''; input.focus(); }
  const clearBtn = document.getElementById('fullMapSearchClear');
  if (clearBtn) clearBtn.style.display = 'none';
  _searchHideResults();
}

// ── Fly to BC WMU ──
function _searchFlyToWMU_BC(id, feat) {
  if (!fullMapInstance) return;
  fullMapSelectWMU(id, false);
  _fullMapFitFeature(feat, 13);
}

// ── Fly to AB WMU ──
function _searchFlyToWMU_AB(id, feat) {
  if (!fullMapInstance) return;
  fullMapSelectWMU(id, false);
  _fullMapFitFeature(feat, 12);
}

// ── Fly to geocoded city ──
function _searchFlyToCoords(center, zoom) {
  if (!fullMapInstance) return;
  fullMapInstance.flyTo({ center, zoom, duration: 1000, essential: true });
}

// ── Toggle region ──
function _fullMapToggleRegion(id, featureId) {
  if (fullMapProvince==='BC') {
    // Normal clicks enter one WMU, exactly like search/research selection.
    fullMapSelectWMU(id,true);
    if(fullMapMobileIsNarrow())document.getElementById('fullMapResultsDrawer')?.classList.add('hs-drawer-open');
    return;
  }
  if (fullMapProvince==='BC' && fullMapResearchRegion && !window.HSMapResearch?.matchesRegion(id,fullMapResearchRegion)) fullMapResearchRegion='';
  if (fullMapSelRegions.has(id)) {
    fullMapSelRegions.delete(id);
    if (featureId != null) fullMapInstance.setFeatureState({ source: _SRC_WMU, id: featureId }, { selected: false });
  } else {
    fullMapSelRegions.add(id);
    if (featureId != null) fullMapInstance.setFeatureState({ source: _SRC_WMU, id: featureId }, { selected: true });
  }
  fullMapSelectedWMU = fullMapSelRegions.size === 1 ? [...fullMapSelRegions][0] : '';
  if (_fullMapSelectedLEHZone && !fullMapSelRegions.has(_fullMapSelectedLEHZone.mu)) {
    _fullMapSelectedLEHZone = null;
    _activeLEH = null;
  }
  if (!fullMapSelRegions.size) _removeLEHLayers();
  fullMapBuildSelectors();
  fullMapRefreshStyles();
  fullMapUpdateChips();
  if (fullMapSelRegions.size || (fullMapProvince==='BC' && fullMapResearchRegion)) fullMapShowResults(); else fullMapHideResults();
  fullMapUpdateLEHSpeciesDropdown();
  fullMapMobileRefresh();
}



// ── Main Map species / WMU selectors ─────────────────────────
function _fullMapNormSpecies(s) {
  return String(s || '').trim().toLowerCase().replace(/\s+/g, ' ');
}
function _fullMapDrawMatchesSpeciesName(species) {
  return !fullMapSelectedSpecies || _fullMapNormSpecies(species) === _fullMapNormSpecies(fullMapSelectedSpecies);
}
function _fullMapRowMatchesBC(r) {
  return _fullMapDrawMatchesSpeciesName(r.Species) && (!window.HSMapResearch || window.HSMapResearch.matchesLEH(r,{region:fullMapResearchRegion,species:'',cls:fullMapResearchClass,season:fullMapResearchSeason}));
}
function _fullMapUnitMatchesSpecies(id) {
  if (fullMapProvince === 'BC') {
    if (typeof DATA === 'undefined') return false;
    return bcRowsForMU(id).some(r => _fullMapRowMatchesBC(r));
  }
  if(window.HSABOfficialCatalogue?.matches(id,fullMapSelectedSpecies))return true;
  if (typeof AB_DATA === 'undefined' || !AB_DATA.length || typeof buildABCards !== 'function') return false;
  const cards = buildABCards().filter(Boolean);
  if (!fullMapSelectedSpecies) return cards.some(c => abCardMatchesWMU(c, id));
  return cards.some(c => abCardMatchesWMU(c, id) && _fullMapDrawMatchesSpeciesName(c.species));
}
function _fullMapAllSpecies() {
  if (fullMapProvince === 'BC') {
    if (typeof DATA === 'undefined') return [];
    return [...new Set(DATA.map(r => r.Species).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  }
  if (typeof AB_DATA !== 'undefined' && AB_DATA.length) {
    if (typeof buildABCards === 'function') {
      return [...new Set(buildABCards().filter(Boolean).map(c => c.species).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
    }
    return [...new Set(AB_DATA.map(r=>r.species).filter(Boolean))].sort((a,b)=>a.localeCompare(b));
  }
  return [];
}
function _fullMapAllWMUs() {
  if (fullMapProvince === 'BC') {
    const geojson = (typeof bcWmuGeoJSON !== 'undefined' && bcWmuGeoJSON) || (typeof BC_WMU_GEOJSON !== 'undefined' && BC_WMU_GEOJSON);
    if (!geojson || !geojson.features || typeof DATA === 'undefined') return [];
    return geojson.features.map(f => f.properties.wmu_id || '').filter(id => id && DATA.some(r => bcMUMatchesPolygon(r.MU, id))).sort((a,b)=>{
      const pa=a.split('-').map(Number), pb=b.split('-').map(Number); return (pa[0]-pb[0]) || (pa[1]-pb[1]);
    });
  }
  if (typeof AB_WMU_GEOJSON === 'undefined') return [];
  const cards = (typeof AB_DATA !== 'undefined' && AB_DATA.length && typeof buildABCards === 'function') ? buildABCards().filter(Boolean) : [];
  return AB_WMU_GEOJSON.features.map(f => String(f.properties.WMUNIT_NUM || '')).filter(id => id && (!cards.length || cards.some(c => abCardMatchesWMU(c, id)) || window.HSABOfficialCatalogue?.matches(id))).sort((a,b)=>parseInt(a)-parseInt(b));
}
function fullMapBuildSelectors() {
  const speciesSel = document.getElementById('fullMapSpeciesSelect');
  if (speciesSel) {
    const species = _fullMapAllSpecies();
    speciesSel.innerHTML = '<option value="">All species</option>' + species.map(sp => `<option value="${String(sp).replace(/"/g,'&quot;')}">${sp}</option>`).join('');
    speciesSel.value = species.includes(fullMapSelectedSpecies) ? fullMapSelectedSpecies : '';
    if (fullMapSelectedSpecies && !species.includes(fullMapSelectedSpecies)) fullMapSelectedSpecies = '';
  }
}
function fullMapSetSpecies(species) {
  const nextSpecies = String(species || '').trim();
  if (nextSpecies !== fullMapSelectedSpecies) { fullMapResearchClass = ''; fullMapResearchSeason = ''; }
  if(nextSpecies!==fullMapSelectedSpecies) _fullMapClearLEHZoneFilter(false);
  fullMapSelectedSpecies = nextSpecies;
  fullMapRefreshStyles();
  fullMapUpdateChips();
  if (fullMapSelRegions.size || (fullMapProvince==='BC' && fullMapResearchRegion)) fullMapShowResults(); else fullMapHideResults();
  fullMapUpdateLEHSpeciesDropdown();
  fullMapMobileRefresh();
}
function fullMapSelectWMU(id, zoomTo) {
  id = String(id || '').trim();
  if(fullMapProvince==='BC')_fullMapClearLEHZoneFilter(false);
  fullMapSelectedWMU = id;
  if (fullMapProvince==='BC' && id && fullMapResearchRegion && !window.HSMapResearch?.matchesRegion(id,fullMapResearchRegion)) fullMapResearchRegion='';
  fullMapSelRegions.clear();
  if (!id) {
    fullMapRefreshStyles();
    fullMapUpdateChips();
    if(fullMapProvince==='BC'&&fullMapResearchRegion)fullMapShowResults();else fullMapHideResults();
    fullMapBuildSelectors();fullMapUpdateLEHSpeciesDropdown();
    return;
  }
  fullMapSelRegions.add(id);
  if(fullMapProvince==='BC'){
    fullMapResearchRegion=window.HSMapResearch?.regionForMU(id)||'';
    if(fullMapSelectedSpecies&&!_lehSpeciesAvailableFromDraws([id]).includes(fullMapSelectedSpecies)){
      fullMapSelectedSpecies='';fullMapResearchClass='';fullMapResearchSeason='';
    }
  }
  fullMapRefreshStyles();
  fullMapUpdateChips();
  fullMapBuildSelectors();
  fullMapShowResults();
  fullMapUpdateLEHSpeciesDropdown();
  if (zoomTo) {
    const geojson = fullMapProvince === 'BC'
      ? ((typeof bcWmuGeoJSON !== 'undefined' && bcWmuGeoJSON) || (typeof BC_WMU_GEOJSON !== 'undefined' && BC_WMU_GEOJSON))
      : (typeof AB_WMU_GEOJSON !== 'undefined' ? AB_WMU_GEOJSON : null);
    const feat = geojson && geojson.features ? geojson.features.find(f => (fullMapProvince === 'BC' ? (f.properties.wmu_id || '') : String(f.properties.WMUNIT_NUM || '')) === id) : null;
    if (feat) {
      const map=fullMapInstance;
      requestAnimationFrame(()=>{if(map!==fullMapInstance||fullMapSelectedWMU!==id)return;map?.resize();_fullMapFitFeature(feat,fullMapProvince==='BC'?13:12);});
    }
  }
  fullMapMobileRefresh();
}
function _fullMapFitFeature(feat, maxZoom, duration=900) {
  if(fullMapProvince==='BC'&&window.HSMapModeCamera?.get('leh'))return;
  if (!fullMapInstance || !feat) return;
  const bounds=_lehGeometryBounds(feat.geometry);
  if(!bounds)return;
  const map=fullMapInstance,rect=map.getContainer().getBoundingClientRect();
  const drawer=document.getElementById('fullMapResultsDrawer');
  const dr=drawer?.getBoundingClientRect();
  let padding={top:60,bottom:50,left:48,right:48};
  // Centre the hunt in the exposed phone viewport, including on globe basemaps.
  if(fullMapProvince==='BC'&&fullMapMobileIsNarrow()&&dr?.width&&drawer.classList.contains('hs-drawer-open')&&rect.height>200){
    const covered=Math.min(rect.height*.56,Math.max(0,rect.bottom-dr.top));
    const top=65,bottom=covered+18,vertical=(top+bottom)/2;
    const camera=map.cameraForBounds(bounds,{padding:{left:32,right:32,top:vertical,bottom:vertical},maxZoom});
    if(camera){
      map.easeTo({center:camera.center,zoom:camera.zoom,bearing:camera.bearing||0,offset:[0,(top-bottom)/2],duration:matchMedia('(prefers-reduced-motion:reduce)').matches?0:Math.min(400,duration),retainPadding:false});
      return;
    }
  }
  if(dr&&drawer.style.display!=='none'&&dr.width>0){
    if(!fullMapMobileIsNarrow()&&dr.left<rect.right&&dr.right>rect.left)padding.right+=Math.max(0,rect.right-dr.left);
    else if(fullMapMobileIsNarrow()&&dr.top<rect.bottom&&dr.top>rect.top)padding.bottom+=Math.min(rect.height*.54,rect.bottom-dr.top);
  }
  if(padding.right+padding.left>rect.width*.85)padding.right=48;
  if(padding.top+padding.bottom>rect.height*.85)padding.bottom=50;
  map.fitBounds(bounds,{padding,duration,maxZoom,retainPadding:false});
}
function fullMapLocateUser() {
  const btn = document.getElementById('fullMapLocateBtn');
  if (!navigator.geolocation) { alert('Location is not available in this browser.'); return; }
  if (btn) { btn.disabled = true; btn.textContent = 'Locating…'; }
  navigator.geolocation.getCurrentPosition(pos => {
    if (btn) { btn.disabled = false; btn.textContent = 'Locate'; }
    const lng = pos.coords.longitude;
    const lat = pos.coords.latitude;
    const accuracy = pos.coords.accuracy || 0;
    if (!fullMapInstance) return;
    const el = document.createElement('div');
    el.className = 'fullmap-user-location-dot';
    if (_fullMapUserMarker) _fullMapUserMarker.remove();
    _fullMapUserMarker = new mapboxgl.Marker({ element: el, anchor: 'center' }).setLngLat([lng, lat]).addTo(fullMapInstance);
    const circle = (typeof turf !== 'undefined' && turf.circle) ? turf.circle([lng, lat], Math.max(accuracy, 25) / 1000, { steps: 48, units: 'kilometers' }) : null;
    if (circle) {
      if (fullMapInstance.getSource('user-accuracy-src')) fullMapInstance.getSource('user-accuracy-src').setData(circle);
      else {
        fullMapInstance.addSource('user-accuracy-src', { type: 'geojson', data: circle });
        fullMapInstance.addLayer({ id: 'user-accuracy-fill', type: 'fill', source: 'user-accuracy-src', paint: { 'fill-color': '#60a5fa', 'fill-opacity': 0.14 } });
        fullMapInstance.addLayer({ id: 'user-accuracy-line', type: 'line', source: 'user-accuracy-src', paint: { 'line-color': '#60a5fa', 'line-width': 1.5, 'line-opacity': 0.65 } });
      }
    }
    fullMapInstance.flyTo({ center: [lng, lat], zoom: 11, duration: 1000, essential: true });
  }, err => {
    if (btn) { btn.disabled = false; btn.textContent = 'Locate'; }
    alert(err && err.code === 1 ? 'Location permission is off. Enable location access in your browser to use this.' : 'Could not get your location right now.');
  }, { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 });
}

// ── Refresh all selection states ──
function fullMapRefreshStyles() {
  if (!fullMapInstance || !fullMapInstance.getSource(_SRC_WMU)) return;
  const geojson = fullMapProvince === 'BC' ? (bcWmuGeoJSON || BC_WMU_GEOJSON) : AB_WMU_GEOJSON;
  const abCards=fullMapProvince==='AB'?buildABCards().filter(Boolean):[];
  geojson.features.forEach((feat, i) => {
    const id = fullMapProvince === 'BC' ? (feat.properties.wmu_id||'') : String(feat.properties.WMUNIT_NUM||'');
    fullMapInstance.setFeatureState({ source: _SRC_WMU, id: i }, {
      selected: fullMapProvince==='BC'?[...fullMapSelRegions].some(mu=>bcMUMatchesPolygon(mu,id)):fullMapSelRegions.has(id),
      matchesSpecies: _fullMapUnitMatchesSpecies(id),
      ...(fullMapProvince==='AB'?{hasDraws:!!window.HSABOfficialCatalogue?.matches(id)||abCards.some(c=>abCardMatchesWMU(c,id))}:{})
    });
  });
  _contextLEHRefreshPaint();
}

// ── Tile switcher ──
function fullMapSetTile(type) {
  if (!_MB_STYLES[type] || !fullMapInstance) return;
  _fullMapStyle = type;
  _syncTileButtons();
  fullMapMobileRefresh();
  const center  = fullMapInstance.getCenter();
  const zoom    = fullMapInstance.getZoom();
  const bearing = fullMapInstance.getBearing();
  const pitch   = fullMapInstance.getPitch();
  fullMapInstance.setStyle(_MB_STYLES[type]);
  fullMapInstance.once('style.load', () => {
    _reAddWMULayers();
    if (_fullMapLEHVisible) _reAddLEHLayer();

    // Keep the map flat unless the user explicitly turned 3D on.
    if (_fullMapTerrain3D) {
      _applyTerrain(true);
      fullMapInstance.jumpTo({ center, zoom, bearing, pitch });
    } else {
      fullMapInstance.setTerrain(null);
      if (fullMapInstance.getLayer('sky')) fullMapInstance.removeLayer('sky');
      fullMapInstance.jumpTo({ center, zoom, bearing: 0, pitch: 0 });
    }
    const btn = document.getElementById('fullMap3DBtn');
    if (btn) { btn.classList.toggle('active', _fullMapTerrain3D); btn.textContent = _fullMapTerrain3D ? '3D ✓' : '3D'; }
  });
}

function _syncTileButtons() {
  ['streets','satellite','topo'].forEach(t => {
    const btn = document.getElementById('fullMapTile_' + t);
    if (btn) btn.classList.toggle('active', t === _fullMapStyle);
  });
}

function _reAddWMULayers() {
  if (!fullMapInstance) return;
  const geojson = fullMapProvince === 'BC' ? (bcWmuGeoJSON||BC_WMU_GEOJSON) : AB_WMU_GEOJSON;
  if (!fullMapInstance.getSource(_SRC_WMU)) {
    fullMapInstance.addSource(_SRC_WMU, { type: 'geojson', data: geojson, generateId: true });
  }

  const colorExpr = fullMapProvince === 'BC'
    ? ['case', ['boolean',['feature-state','selected'],false], '#4ade80',
        ['match', ['slice',['get','wmu_id'],0,['index-of','-',['get','wmu_id']]],
          ...Object.entries(_BC_REGION_COLORS).flatMap(([k,v])=>[k,v]), '#555555']]
    : ['case', ['boolean',['feature-state','selected'],false], '#4ade80',
        abRegionColorExpression()];

  if (!fullMapInstance.getLayer(_LYR_WMU_FILL)) {
    fullMapInstance.addLayer({
      id: _LYR_WMU_FILL, type: 'fill', source: _SRC_WMU,
      paint: { 'fill-color': colorExpr, 'fill-opacity': ['case',['boolean',['feature-state','selected'],false],0.75,['boolean',['feature-state','hovered'],false],0.5,['boolean',['feature-state','matchesSpecies'],false],0.44,0.08] }
    });
  }
  if (!fullMapInstance.getLayer(_LYR_WMU_LINE)) {
    fullMapInstance.addLayer({
      id: _LYR_WMU_LINE, type: 'line', source: _SRC_WMU,
      paint: { 'line-color':['case',['boolean',['feature-state','selected'],false],'#ffffff','#1a2a1a'], 'line-width':['case',['boolean',['feature-state','selected'],false],2.5,0.7], 'line-opacity':0.8 }
    });
  }

  // Restore feature states
  geojson.features.forEach((feat, i) => {
    const id = fullMapProvince === 'BC' ? (feat.properties.wmu_id||'') : String(feat.properties.WMUNIT_NUM||'');
    const hasDraws = fullMapProvince === 'BC'
      ? DATA.some(r => bcMUMatchesPolygon(r.MU, id))
      : (() => { const c = buildABCards().filter(x=>x); return c.some(x => abCardMatchesWMU(x,id))||!!window.HSABOfficialCatalogue?.matches(id); })();
    const matchesSpecies = _fullMapUnitMatchesSpecies(id);
    fullMapInstance.setFeatureState({ source: _SRC_WMU, id: i }, { hasDraws, matchesSpecies, selected: fullMapSelRegions.has(id), hovered: false });
  });
}

// ── 3D Terrain ──
function fullMapToggle3D() {
  _fullMapTerrain3D = !_fullMapTerrain3D;
  _applyTerrain(_fullMapTerrain3D);
  const btn = document.getElementById('fullMap3DBtn');
  if (btn) { btn.classList.toggle('active', _fullMapTerrain3D); btn.textContent = _fullMapTerrain3D ? '3D ✓' : '3D'; }
  if (typeof fullMapSyncBasemapPanel === 'function') fullMapSyncBasemapPanel();
  fullMapMobileRefresh();
}


function _applyTerrain(on) {
  if (!fullMapInstance) return;
  if (on) {
    // mapbox-terrain-dem-v1: 512px tiles, maxzoom 14 — highest quality Mapbox DEM
    if (!fullMapInstance.getSource('mapbox-dem')) {
      fullMapInstance.addSource('mapbox-dem', {
        type: 'raster-dem',
        url: 'mapbox://mapbox.mapbox-terrain-dem-v1',
        tileSize: 512,
        maxzoom: 14
      });
    }
    // exaggeration 1.6 makes BC/AB mountains dramatic but not absurd
    fullMapInstance.setTerrain({ source: 'mapbox-dem', exaggeration: 1.6 });
    // Add sky layer for atmosphere if not already present (satellite + topo)
    if (!fullMapInstance.getLayer('sky')) {
      fullMapInstance.addLayer({
        id: 'sky',
        type: 'sky',
        paint: {
          'sky-type': 'atmosphere',
          'sky-atmosphere-sun': [0.0, 90.0],
          'sky-atmosphere-sun-intensity': 15
        }
      });
    }
    fullMapInstance.easeTo({ pitch: 58, bearing: -12, duration: 1000 });
  } else {
    fullMapInstance.setTerrain(null);
    // Remove sky layer when terrain is off
    if (fullMapInstance.getLayer('sky')) fullMapInstance.removeLayer('sky');
    fullMapInstance.easeTo({ pitch: 0, bearing: 0, duration: 700 });
  }
}

// ── LEH overlay ──
function fullMapSetLEHSpecies(species) {
  if(!fullMapResearchMUs().length)return;
  const normalized=_lehNormalizeSpecies(species);
  const choices=_lehSpeciesAvailableFromDraws(fullMapResearchMUs());
  const matches=choices.filter(sp=>_lehNormalizeSpecies(sp)===normalized);
  const actual=choices.find(sp=>_fullMapNormSpecies(sp)===_fullMapNormSpecies(species))||(matches.length===1?matches[0]:null);
  if(normalized&&!actual)return;
  fullMapSetSpecies(actual||'');
  fullMapBuildSelectors();
  fullMapMobileRefresh();
}

function _lehDisplaySpeciesName(species) {
  return String(species || '').trim();
}
function _lehSpeciesAvailableFromDraws(mus) {
  const out = new Set();
  if (typeof DATA === 'undefined') return [];
  const selected = new Set((mus || []).map(mu => _lehCleanMU(mu)));
  for (const r of DATA) {
    if (!r || !r.MU || !r.Species) continue;
    if (selected.has(_lehCleanMU(r.MU))) out.add(_lehDisplaySpeciesName(r.Species));
  }
  return [...out].sort((a,b) => a.localeCompare(b));
}
function _lehZoneTypeForSpecies(species) {
  const s = String(species || '').trim().toUpperCase();
  if (!s) return '';
  // LEH polygon data stores these as broad zone-map types, while the app's
  // hunt cards keep the synopsis species separate.
  if (s.includes('BIGHORN') || s.includes('THINHORN') || s.includes('SHEEP')) return 'MOUNTAIN SHEEP';
  if (s.includes('ROOSEVELT') || s.includes('ROCKY') || s === 'ELK' || s.includes(' ELK')) return 'ELK';
  return _lehNormalizeSpecies(s);
}
function _titleCaseSpecies(sp) {
  return String(sp || '').toLowerCase().replace(/\b\w/g, c => c.toUpperCase());
}

function fullMapUpdateLEHSpeciesDropdown() {
  const sel = document.getElementById('fullMapLEHSpecies');
  const wrap = document.getElementById('fullMapLEHSpeciesWrap');

  function hideAndClear() {
    if (wrap) {wrap.hidden=true;wrap.style.display = 'none';}
    if (sel) { sel.innerHTML = '<option value="">Choose species</option>'; sel.value = ''; sel.disabled = true; }
    _fullMapLEHSpecies = '';
    _removeLEHLayers();
    _updateLEHBtn();
  }

  if (fullMapProvince !== 'BC') { hideAndClear(); return; }

  const mus = fullMapResearchMUs();
  if (!mus.length) { hideAndClear(); return; }

  const species = _lehSpeciesAvailableFromDraws(mus);
  if (!species.length) { hideAndClear(); return; }

  const normalizedSpecies = species.map(sp => _lehNormalizeSpecies(sp));
  const selectedNorm = _lehNormalizeSpecies(fullMapSelectedSpecies || '');

  // Species-first flow: if a species is already selected and exists in this WMU,
  // automatically show its LEH zones. WMU-first flow: show a dropdown limited
  // to species that actually exist in the selected WMU(s).
  let current = '';
  if (selectedNorm && normalizedSpecies.includes(selectedNorm)) current = selectedNorm;


  _fullMapLEHSpecies = current;

  if (sel) {
    sel.disabled = false;
    sel.innerHTML = '<option value="">Choose species</option>' +
      species.map(sp => {
        return `<option value="${fullMapEscapeHtml(sp)}">${fullMapEscapeHtml(sp)}</option>`;
      }).join('');
    sel.value = species.includes(fullMapSelectedSpecies)?fullMapSelectedSpecies:'';
  }
  if (wrap) {
    wrap.hidden=false;wrap.style.display = 'flex';
    wrap.classList.toggle('hs-leh-species-synced', !!selectedNorm && current === selectedNorm);
  }

  if (!current) _removeLEHLayers();
  else fullMapShowLEHForMUs(mus);
  _updateLEHBtn();
}

function fullMapResearchMUs(){
  return fullMapProvince === 'BC' && fullMapSelectedWMU && fullMapSelRegions.size === 1 ? [fullMapSelectedWMU] : [];
}
function fullMapShowLEHForMUs(muSet) {
  if (!fullMapInstance || !fullMapInstance.getLayer(_LYR_WMU_LINE)) return;
  const mus = fullMapResearchMUs();
  _removeLEHLayers();
  const requestId=fullMapLEHRequestId,requestedMap=fullMapInstance;
  if (mus.length === 0 || fullMapProvince !== 'BC') { _updateLEHBtn(); return; }
  if (!_fullMapLEHSpecies) { _updateLEHBtn(); return; }
  _fullMapLEHLoading = true;
  window.HSMapResearch?.renderLEH(document.getElementById('hsLehResearch'));

  _lehGetZones(mus).then(data => {
    if(requestId!==fullMapLEHRequestId||requestedMap!==fullMapInstance||fullMapProvince!=='BC'||!fullMapInstance.getLayer(_LYR_WMU_LINE))return;
    _fullMapLEHLoading = false;
    const zones   = data.zones    || data;
    const muIndex = data.mu_index || {};
    const filteredRows = DATA.filter(r=>_fullMapRowMatchesBC(r)&&mus.some(mu=>bcMUMatchesPolygon(mu,r.MU)));
    const features = _lehFeaturesForDraws(zones,muIndex,filteredRows,_lehFindWMUFeature);
    if (!features.length) { _updateLEHBtn(); window.HSMapResearch?.renderLEH(document.getElementById('hsLehResearch')); return; }

    const geojson = { type:'FeatureCollection', features };
    _contextLEHFeatures = features;
    if (!fullMapInstance.getSource(_SRC_LEH)) {
      fullMapInstance.addSource(_SRC_LEH, { type:'geojson', data:geojson });
    } else {
      fullMapInstance.getSource(_SRC_LEH).setData(geojson);
    }

    const colorMatch = ['match',['get','zoneLetter'],'A','#6fae87','B','#bca16d','C','#8e9cc1','D','#a78bb9','E','#75aab5','F','#bc8c72','G','#b18ab0','#87a88a'];

    const lehFillOpacityExpr = _contextLEHOpacity();
    const lehLineColorExpr = colorMatch;
    const lehLineWidthExpr = 1.5;

    if (!fullMapInstance.getLayer(_LYR_LEH_FILL)) {
      fullMapInstance.addLayer({ id:_LYR_LEH_FILL, type:'fill', source:_SRC_LEH,
        paint:{ 'fill-color':colorMatch, 'fill-opacity':lehFillOpacityExpr }
      }, _LYR_WMU_LINE);
    } else {
      fullMapInstance.setPaintProperty(_LYR_LEH_FILL, 'fill-color', colorMatch);
      fullMapInstance.setPaintProperty(_LYR_LEH_FILL, 'fill-opacity', lehFillOpacityExpr);
    }
    if (!fullMapInstance.getLayer(_LYR_LEH_LINE)) {
      fullMapInstance.addLayer({ id:_LYR_LEH_LINE, type:'line', source:_SRC_LEH,
        paint:{ 'line-color':lehLineColorExpr, 'line-width':lehLineWidthExpr, 'line-opacity':1.0 }
      });
    } else {
      fullMapInstance.setPaintProperty(_LYR_LEH_LINE, 'line-color', lehLineColorExpr);
      fullMapInstance.setPaintProperty(_LYR_LEH_LINE, 'line-width', lehLineWidthExpr);
      fullMapInstance.setPaintProperty(_LYR_LEH_LINE, 'line-opacity', 1.0);
    }


    // Dedicated hover/tap layers. These sit above the normal LEH overlay and use a
    // filter instead of feature-state, so the hovered zone visibly illuminates even
    // when a selected WMU fill is underneath it.
    const emptyHoverFilter = ['==', ['get', 'id'], '__none__'];
    if (!fullMapInstance.getLayer(_LYR_LEH_HOVER_FILL)) {
      fullMapInstance.addLayer({ id:_LYR_LEH_HOVER_FILL, type:'fill', source:_SRC_LEH,
        filter: emptyHoverFilter,
        paint:{ 'fill-color':colorMatch, 'fill-opacity':0.12 }
      });
    }
    if (!fullMapInstance.getLayer(_LYR_LEH_HOVER_LINE)) {
      fullMapInstance.addLayer({ id:_LYR_LEH_HOVER_LINE, type:'line', source:_SRC_LEH,
        filter: emptyHoverFilter,
        paint:{ 'line-color':'#ffffff', 'line-width':2.5, 'line-opacity':1.0 }
      });
    }
    if (!fullMapInstance.getLayer('leh-zone-label')) {
      fullMapInstance.addLayer({id:'leh-zone-label',type:'symbol',source:_SRC_LEH,layout:{'text-field':['get','areaLabel'],'text-size':12,'text-allow-overlap':false},paint:{'text-color':'#e8efe9','text-halo-color':'#17221a','text-halo-width':1.5}});
    }
    if (_fullMapSelectedLEHZone) {
      const selectedFeature = features.find(f => String(f.id ?? f.properties?.id) === String(_fullMapSelectedLEHZone.id));
      if (selectedFeature) _setLEHActiveFromFeature(selectedFeature);
      else { _fullMapSelectedLEHZone=null; _setLEHHoverFilter(null);fullMapUpdateChips(); }
    } else {
      _setLEHHoverFilter(null);
    }

    if (!fullMapInstance._lehTooltipBound) {
      fullMapInstance._lehTooltipBound = true;
      fullMapInstance.on('mouseenter', _LYR_LEH_FILL, e => {
        fullMapInstance.getCanvas().style.cursor = 'crosshair';
        const f = (e.features && e.features[0]) || _getTopLEHFeatureAtPoint(e);
        if (f) { _setLEHHoverFromFeature(f); _showLEHMapTooltip(e, f); }
      });
      fullMapInstance.on('mousemove', _LYR_LEH_FILL, e => {
        fullMapInstance.getCanvas().style.cursor = 'crosshair';
        const f = (e.features && e.features[0]) || _getTopLEHFeatureAtPoint(e);
        if (f) { _setLEHHoverFromFeature(f); _showLEHMapTooltip(e, f); }
      });
      fullMapInstance.on('click', _LYR_LEH_FILL, e => {
        if(e.originalEvent?._hsAreaSelection||window.HSMultiWMU?.pick('leh',fullMapInstance,e))return;
        const f = (e.features && e.features[0]) || _getTopLEHFeatureAtPoint(e);
        if (!f) return;
        // LEH polygons are more specific than the WMU beneath them. Selecting a
        // zone must filter cards to that zone rather than toggling the parent WMU.
        if (e.originalEvent) e.originalEvent._hsWMUToggledFromLEH = true;
        _fullMapSelectLEHZoneFeature(f);
        _showLEHMapTooltip(e, f);
      });
      fullMapInstance.on('mouseleave', _LYR_LEH_FILL, () => { fullMapInstance.getCanvas().style.cursor = ''; _clearLEHHover(); _hideMapTooltip(); });
    }

    ['leh-zone-label', _LYR_LEH_HOVER_LINE, _LYR_LEH_HOVER_FILL, _LYR_LEH_LINE, _LYR_LEH_FILL].forEach(id => {
      if(fullMapInstance.getLayer(id))fullMapInstance.setLayoutProperty(id,'visibility','visible');
    });
    _fullMapLEHVisible = true;
    _contextLEHRefreshPaint();
    _updateLEHBtn();
    window.HSMapResearch?.renderLEH(document.getElementById('hsLehResearch'));
  }).catch(err => { if(requestId!==fullMapLEHRequestId)return; _fullMapLEHLoading = false; console.error('[LEH]', err); _updateLEHBtn(); window.HSMapResearch?.renderLEH(document.getElementById('hsLehResearch')); });
}

function _removeLEHLayers() {
  _contextLEHFeatures = [];
  fullMapLEHRequestId++;_fullMapLEHLoading=false;
  if (!fullMapInstance) return;
  // Keep the source/layer identity stable during species and zone changes:
  // Mapbox may still be processing feature-state updates for the prior tiles.
  // Clear the geometry immediately and hide the layers instead of removing them.
  if (fullMapInstance.getSource(_SRC_LEH)) {
    fullMapInstance.getSource(_SRC_LEH).setData({type:'FeatureCollection',features:[]});
    // No zone feature-state is used; geometry and filters own the highlight.
  }
  ['leh-zone-label', _LYR_LEH_HOVER_LINE, _LYR_LEH_HOVER_FILL, _LYR_LEH_LINE, _LYR_LEH_FILL].forEach(id => {
    if(fullMapInstance.getLayer(id))fullMapInstance.setLayoutProperty(id,'visibility','none');
  });
  _fullMapLEHVisible = false;
  _hoveredLEH = null;
  _activeLEH = null;
}

function _reAddLEHLayer() { fullMapShowLEHForMUs(fullMapResearchMUs()); }

function fullMapToggleLEH() {
  if (_fullMapLEHLoading) return;
  if (_fullMapLEHVisible) { _removeLEHLayers(); _updateLEHBtn(); return; }
  if (!_fullMapLEHSpecies) {
    const sel = document.getElementById('fullMapLEHSpecies');
    if (sel && !sel.disabled) sel.focus();
    _updateLEHBtn();
    return;
  }
  fullMapShowLEHForMUs(fullMapResearchMUs());
}

let _contextLEHFeatures = [];
function _contextLEHOpacity() {
  const selected = _fullMapSelectedLEHZone;
  const base = _fullMapLEHOpacity;
  const related=selected?_contextLEHFeatures.filter(f=>String(f.properties.huntCodes).split(',').some(c=>selected.huntCodes.includes(c))).map(f=>String(f.id)):[];
  return selected ? ['case',['in',['get','id'],['literal',related]],base,base*0.18] : base;
}
// Zoom is the outer expression so Mapbox can interpolate line weights per frame.
function bcUnitLineWidth(selected,hover,match,hidden=false){
  const width=n=>['case',hidden,0,selected,2.5,hover,2,match,n,Math.min(n,.48)];
  return ['interpolate',['linear'],['zoom'],3,width(.5),6,width(.8),10,width(1.3)];
}
function _contextLEHRefreshPaint(){
  const map=fullMapInstance;
  if(!map)return;
  const context=fullMapProvince==='BC' && !!fullMapSelectedWMU && fullMapSelRegions.size===1;
  const m=_fullMapWMUOpacity;
  if(fullMapProvince==='BC'&&map.getLayer(_LYR_WMU_FILL)&&map.getLayer(_LYR_WMU_LINE)){
    const state=k=>['boolean',['feature-state',k],false];
    const selected=state('selected'),match=state('matchesSpecies'),hover=state('hovered');
    const filtered=!!fullMapSelectedSpecies;
    const color=['match',['slice',['get','wmu_id'],0,1],...Object.entries(_BC_REGION_COLORS).flatMap(([k,v])=>[k,v]),'#555555'];
    map.setPaintProperty(_LYR_WMU_FILL,'fill-color',['case',selected,'#4ade80',...(filtered?[match,color,'#242828']:[color])]);
    const matching=filtered?match:true;
    if(typeof BC_REGION_GEOJSON!=='undefined'&&BC_REGION_GEOJSON?.features?.length&&!map.getLayer('bc-leh-regions-line')){
      if(!map.getSource('bc-leh-regions'))map.addSource('bc-leh-regions',{type:'geojson',data:BC_REGION_GEOJSON});
      map.addLayer({id:'bc-leh-regions-line',type:'line',source:'bc-leh-regions',paint:{'line-width':1.5,'line-color':'#edf3ef','line-opacity':.47}},_LYR_WMU_LINE);
    }
    map.setPaintProperty(_LYR_WMU_LINE,'line-color',['case',selected,'#ffffff',hover,'#ffffff',matching,'#dce6e1','#697570']);
    map.setPaintProperty(_LYR_WMU_LINE,'line-width',bcUnitLineWidth(selected,hover,matching));
    map.setPaintProperty(_LYR_WMU_LINE,'line-opacity',['case',selected,1,hover,.98,matching,.66,.2]);
    if(filtered){
      const zones=context&&_contextLEHFeatures.length>0;
      map.setPaintProperty(_LYR_WMU_FILL,'fill-opacity',['case',selected,(zones?0.16:0.36)*m,match,['case',hover,0.49*m,0.32*m],0.055*m]);
    }
  }
  if(!(fullMapProvince==='BC'&&fullMapSelectedSpecies))
  if(map.getLayer(_LYR_WMU_FILL))map.setPaintProperty(_LYR_WMU_FILL,'fill-opacity',context?['case',['boolean',['feature-state','selected'],false],0.10*m,['boolean',['feature-state','hovered'],false],0.13*m,0.035*m]:['case',['boolean',['feature-state','selected'],false],0.75*m,['boolean',['feature-state','hovered'],false],0.5*m,['boolean',['feature-state','matchesSpecies'],false],0.44*m,0.08*m]);
  if(map.getLayer(_LYR_LEH_FILL))map.setPaintProperty(_LYR_LEH_FILL,'fill-opacity',_contextLEHOpacity());
  if(map.getLayer('leh-zone-label'))map.setPaintProperty('leh-zone-label','text-opacity',_fullMapSelectedLEHZone?['case',['==',['get','id'],String(_fullMapSelectedLEHZone.id)],1,0.35]:1);
  window.HSBCDistributionContext?.(map);
}
function fullMapSetLEHOpacity(val) {
  const n=Number(val);
  if(!Number.isFinite(n))return;
  _fullMapLEHOpacity=Math.max(0,Math.min(1,1-n));
  _fullMapWMUOpacity=1-n;
  _contextLEHRefreshPaint();
}
function fullMapSelectContextZone(letter){
  if(!letter){_fullMapClearLEHZoneFilter(true);return;}
  const f=_contextLEHFeatures.find(f=>f.id===letter||(f.properties.zoneLetter&&f.properties.zoneLetter===letter));
  if(f)_fullMapSelectLEHZoneFeature(f);
}

function _updateLEHBtn() {
  const btn = document.getElementById('fullMapLEHToggle');
  const sel = document.getElementById('fullMapLEHSpecies');
  if (btn) {
    btn.classList.toggle('active', _fullMapLEHVisible);
    btn.disabled = fullMapProvince !== 'BC' || !fullMapResearchMUs().length || !_fullMapLEHSpecies;
    btn.textContent = _fullMapLEHVisible ? 'LEH Zones ✓' : 'LEH Zones';
  }
  if (sel) sel.value = fullMapSelectedSpecies || '';
  fullMapMobileSyncToolState();
}

// ── Chips row ──
function fullMapEscapeHtml(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function fullMapJsArg(s) { return JSON.stringify(String(s == null ? '' : s)); }
function fullMapUpdateChips() {
  const row = document.getElementById('fullMapChipsRow');
  if (!row) return;
  const regions = [...fullMapSelRegions];
  if (!regions.length && !fullMapSelectedSpecies && !_fullMapSelectedLEHZone) {
    row.innerHTML = '';
    row.style.display = 'none';
    return;
  }
  const pieces = [];
  if (fullMapSelectedSpecies) {
    pieces.push(`<span class="fullmap-selected-chip species-chip">${fullMapEscapeHtml(fullMapSelectedSpecies)}</span>`);
  }
  regions.forEach(id => {
    pieces.push(`<button type="button" class="fullmap-selected-chip wmu-chip" onclick="event.stopPropagation();fullMapRemoveRegion(${fullMapJsArg(id)})">WMU ${fullMapEscapeHtml(id)} <span aria-hidden="true">×</span></button>`);
  });
  if (_fullMapSelectedLEHZone) {
    pieces.push(`<button type="button" class="fullmap-selected-chip zone-chip" onclick="event.stopPropagation();_fullMapClearLEHZoneFilter(true)">${fullMapEscapeHtml(_fullMapSelectedLEHZone.label)} <span aria-hidden="true">×</span></button>`);
  }
  row.innerHTML = pieces.join('');
  row.style.display = 'flex';
}

function fullMapRemoveRegion(id) {
  fullMapSelRegions.delete(id);
  fullMapSelectedWMU = fullMapSelRegions.size === 1 ? [...fullMapSelRegions][0] : '';
  if (_fullMapSelectedLEHZone && !fullMapSelRegions.has(_fullMapSelectedLEHZone.mu)) {
    _fullMapSelectedLEHZone = null;
    _activeLEH = null;
  }
  fullMapBuildSelectors();
  fullMapRefreshStyles();
  fullMapUpdateChips();
  if (!fullMapSelRegions.size && !(fullMapProvince==='BC'&&fullMapResearchRegion)) fullMapHideResults(); else fullMapShowResults();
  fullMapUpdateLEHSpeciesDropdown();
  fullMapMobileRefresh();
}


function fullMapClearAll() {
  fullMapResearchRegion = fullMapResearchClass = fullMapResearchSeason = '';
  fullMapSelRegions.clear();
  fullMapSelectedWMU = '';
  fullMapSelectedSpecies = '';
  _fullMapSelectedLEHZone = null;
  const sp = document.getElementById('fullMapSpeciesSelect');
  if (sp) sp.value = '';
  const search = document.getElementById('fullMapSearchInput');
  if (search) search.value = '';
  _removeLEHLayers();
  fullMapBuildSelectors();
  fullMapRefreshStyles();
  fullMapUpdateChips();
  fullMapHideResults();
  fullMapUpdateLEHSpeciesDropdown();
  fullMapMobileRefresh();
}


// ── Results drawer ──
function fullMapHideResults() {
  if(fullMapProvince==='BC'&&!fullMapSelectedWMU)window.HSBCRestrictions?.mountLEH(document.getElementById('hsLehResearch'),'');
  const d = document.getElementById('fullMapResultsDrawer');
  if (d) { d.style.display = 'none'; d.classList.remove('is-collapsed','hs-drawer-open','hs-compact-results'); }
  document.getElementById('fullMapBody')?.classList.remove('hs-drawer-open','drawer-open');
  setTimeout(() => fullMapInstance && fullMapInstance.resize(), 50);
  fullMapMobileRefresh();
}


function fullMapCloseResults() {
  _fullMapClearLEHZoneFilter(false);
  fullMapResearchRegion = fullMapResearchClass = fullMapResearchSeason = '';
  fullMapSelRegions.clear();
  fullMapSelectedWMU = '';
  fullMapRefreshStyles(); fullMapUpdateChips(); fullMapHideResults(); fullMapUpdateLEHSpeciesDropdown();
}

function fullMapShowResults() {
  // The BC map is the default view; species filters alone are not a geographic selection.
  if(fullMapProvince==='BC'&&!fullMapResearchRegion&&!fullMapSelRegions.size){fullMapHideResults();return;}
  const drawer = document.getElementById('fullMapResultsDrawer');
  if (!drawer) return;
  const regions = [...fullMapSelRegions];
  let cards;

  if (fullMapProvince === 'BC') {
    cards = DATA.filter(r => (regions.length ? regions.some(id => bcMUMatchesPolygon(r.MU, id)) : !!fullMapResearchRegion || !!fullMapSelectedSpecies) && _fullMapRowMatchesBC(r) && _fullMapDrawMatchesLEHZone(r)).map(r => {
      const isNewDraw = (typeof isNewSynopsisHunt === 'function') ? isNewSynopsisHunt(r) : !!r.is_new;
      const drawOdds = getBCDrawOdds(r);
      const harvest = computeHarvestSummary(r.yearly_fill_rates);
      return {
        _type:'BC', species:r.Species, mu:r.MU, code:r.Code, zone:r.Zone || '',
        odds:isNewDraw ? null : drawOdds.pct, isNew: isNewDraw,
        oddsBasis:drawOdds.basis, presentation:bcHuntPresentation(r), youthOnly:bcIsYouthOnly(r), restrictionLabels:bcRestrictionLabels(r), archery:bcArcheryRestriction(r), bowSeason:bcAdditionalBowSeason(r),
        success:harvest?.rate ?? null,
        successBasis:harvest ? `${harvest.years} reported yr${harvest.years === 1 ? '' : 's'}` : '',
        season:r.Season||'', class:r.Class||''
      };
    });
  } else {
    const allCards = buildABCards().filter(c=>c!==null);
    // HSABInsights (ab-draw-insights.js): odds at the user's priority points (0 if not set), points needed + trend,
    // quota / season, hunt-area WMUs, general-licence and booklet-vs-law notes, newest matched harvest report.
    cards = allCards.filter(c => regions.some(id => abCardMatchesWMU(c,id)) && _fullMapDrawMatchesSpeciesName(c.species)).map(c => {
      const x = window.HSABInsights ? window.HSABInsights.row(c) : null;
      return {
        _type:'AB', species:c.species, mu:c.wmu, code:c.draw,
        odds: x ? x.odds : (c.personalOdds!==null?c.personalOdds:c.latestOdds),
        oddsBasis: x ? x.basis : abDrawOddsBasis(c),
        success: x ? x.success : c.harvestSuccess, successBasis: x ? x.successBasis : '2024 harvest',
        season: x ? '' : (c.season||''), class:c.draw||'',
        abMeta: x ? x.meta : '', abNotes: x ? x.notesHtml : '', abZone: x ? x.zone : ''
      };
    });
  }

  if (fullMapSortMode==='odds')        cards.sort((a,b)=>(b.odds??-1)-(a.odds??-1));
  else if (fullMapSortMode==='success') cards.sort((a,b)=>(b.success??-1)-(a.success??-1));

  const grid  = document.getElementById('fullMapResultsGrid');
  const title = document.getElementById('fullMapResultsTitle');
  const count = document.getElementById('fullMapResultsCount');
  if (title) title.textContent = fullMapProvince==='BC'&&regions.length===1?'WMU '+regions[0]:`${fullMapSelectedSpecies ? fullMapSelectedSpecies + ' · ' : ''}${regions.length===1?'WMU '+regions[0]:regions.length?regions.length+' WMUs':fullMapResearchRegion?'Region '+fullMapResearchRegion:'British Columbia'}`;
  if (count) count.textContent = `${cards.length.toLocaleString()} draw${cards.length!==1?'s':''}`;

  if (grid) {
    const pageSize=60;
    const scopeKey=JSON.stringify([fullMapProvince,regions,fullMapResearchRegion,fullMapSelectedSpecies,fullMapResearchClass,fullMapResearchSeason,fullMapSortMode,_fullMapSelectedLEHZone?.id]);
    if(grid._hsScopeKey!==scopeKey){grid._hsScopeKey=scopeKey;grid._hsLimit=pageSize;}
    const cap=fullMapProvince==='BC'?grid._hsLimit:cards.length;
    grid.innerHTML = cards.length === 0
      ? '<div class="fm-no-results">'+(fullMapProvince==='BC'&&!regions.length&&!fullMapResearchRegion&&!fullMapSelectedSpecies?'Choose a region or species to explore draws.':(fullMapProvince==='AB'&&regions.some(id=>window.HSABOfficialCatalogue?.matches(id,fullMapSelectedSpecies))?'No historical draw statistics for this selection. See the official hunt-zone selector above.':'No draws found for this selection.'))+'</div>'
      : (cards.slice(0,cap).some(c=>c.presentation?.priorClass)?'<div class="hs-prior-note">* Animal class changed. Prior-class odds are excluded from rankings.</div>':'') + '<div class="fm-comparison-heading" hidden aria-hidden="true"><span>Hunt / Zone</span><span>Odds</span><span>Success</span></div>' + cards.slice(0,cap).map(c => {
          const cls = c.presentation&&c.presentation.state!=='established'?'hs-bc-state-'+c.presentation.state : c.isNew ? 'new' : (fullMapProvince==='BC' ? ((c.odds||0)>=5?'green':(c.odds||0)>=1?'yellow':'red') : ((c.odds||0)>=20?'green':(c.odds||0)>=5?'yellow':'red'));
          const oddsStr = c._type==='BC' ? c.presentation.title : c.isNew ? 'NEW' : (c.odds!=null ? (((c.odds > 0 && c.odds.toFixed(1)==='0.0') ? c.odds.toFixed(2) : (c.odds>=10?Math.round(c.odds):c.odds.toFixed(1))) + '%') : 'No data');
          const succStr = c.success!=null?((c.success>=10?Math.round(c.success):c.success.toFixed(1))+'%'):null;
          const succCls = c.success!=null?(c.success>=(fullMapProvince==='BC'?40:50)?'fill-high':c.success>=(fullMapProvince==='BC'?20:25)?'fill-mid':'fill-low'):'fill-none';
          const click = c._type==='BC'?`openBCDrawDetailFromMap('${c.code}','${c.mu}')`:`openABDrawDetailFromMap('${c.code}','${c.mu}')`;
          const areaLabel = c._type === 'BC' ? (c.zone ? `Zone ${c.zone}` : 'Zone —') : (c.code || 'Draw');
          const compactTitle = c.class || c.species;
          const compactLocation = [c._type === 'BC' ? (c.zone ? areaLabel : 'Hunt area ' + c.mu) : '', !fullMapSelectedSpecies && c.species !== compactTitle ? c.species : '', regions.length !== 1 && (c._type !== 'BC' || c.zone) ? 'WMU ' + c.mu : ''].filter(Boolean);
          const compactSeason = c._type==='BC' ? [c.season && c.season!=='1' ? (c.bowSeason?'Any Weapon: ':'')+c.season.replace(/\s*-\s*/g,'–') : '', c.code ? '#'+String(c.code).padStart(4,'0') : ''].filter(Boolean).join(' · ') : (c.abMeta||'');
          const compactMeta = compactLocation.join(' · ');
          const compactSuccess = succStr || (c._type==='BC'?c.presentation.missingHarvest:'—');
          return `<div class="fm-card ${cls}"${c.abZone?` data-ab-zone="${fullMapEscapeHtml(c.abZone)}"`:''} role="button" tabindex="0" onclick="${click}" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}" aria-label="${fullMapEscapeHtml([c.species,c.class,c.youthOnly?'Youth Only':'',c.archery==='full'?'Bow Only':c.archery==='partial'?'Partial Bow Only':c.archery==='check'?'Check Archery Rules':c.archery==='early'?'Additional Bow Season':c.archery==='bowshot'?'Bow or Shot Only':'',areaLabel,c.season,oddsStr+' draw odds',c.presentation?.sub,c.presentation?.note,succStr?succStr+' success, '+c.successBasis:'No success data'].filter(Boolean).join(', '))}" style="cursor:pointer">
            <div class="fm-card-top"><div class="fm-card-identity"><div class="fm-mobile-row-copy" hidden><div class="fm-mobile-row-title">${fullMapEscapeHtml(compactTitle)}</div>${c.restrictionLabels||''}<div class="fm-mobile-row-meta">${fullMapEscapeHtml(compactMeta)}</div>${compactSeason?`<div class="fm-mobile-row-meta fm-compact-season">${fullMapEscapeHtml(compactSeason)}</div>${c.bowSeason?`<div class="fm-mobile-row-meta hs-map-bow-dates">Bow: ${fullMapEscapeHtml(c.bowSeason.replace(/-/g,'–'))}</div>`:''}`:''}</div><div class="fm-card-species">${c.species}</div><div class="fm-card-meta">WMU ${c.mu}${c.class?' · '+c.class:''}</div></div><div class="fm-card-odds-context" title="${fullMapEscapeHtml(c.presentation?.note||c.oddsBasis||'')}"><div class="fm-card-odds ${cls}">${oddsStr}</div>${c.presentation ? `<div class="fm-card-basis">${fullMapEscapeHtml(c.presentation.sub)}</div>` : !c.isNew && c.odds != null ? `<div class="fm-card-basis">${fullMapEscapeHtml(c.oddsBasis)}</div>` : ''}</div><div class="fm-comparison-success" hidden title="${fullMapEscapeHtml(succStr?c.successBasis:compactSuccess)}"><span class="fm-mobile-row-success">${fullMapEscapeHtml(compactSuccess)}</span>${succStr&&c.successBasis?'<small>'+fullMapEscapeHtml(c.successBasis.replace('reported ','').replace(' harvest',''))+'</small>':''}</div></div>
            <div class="fm-card-bottom"><span class="fm-card-code">${areaLabel}</span>${succStr?`<span class="fm-card-success ${succCls}">${succStr} success · ${fullMapEscapeHtml(c.successBasis)}</span>`:`<span class="fm-card-success fill-none">${c._type==='BC'?c.presentation.missingHarvest:'No success data'}</span>`}${c.season&&c.season!=='1'?`<span class="fm-card-code">${c.season}</span>`:''}${c.abMeta?`<span class="fm-card-code">${fullMapEscapeHtml(c.abMeta)}</span>`:''}</div>${c.abNotes||''}
          </div>`;
        }).join('');
    if(cards.length>cap){
      const more=document.createElement('button');more.type='button';more.className='hs-map-research-more';more.textContent='Show more draws ('+cap+' of '+cards.length+')';more.onclick=()=>{const top=grid.scrollTop;grid._hsLimit+=pageSize;fullMapShowResults();grid.scrollTop=top;};grid.append(more);
    }
  }

  const goto=document.getElementById('fullMapGotoBtn');if(goto)goto.hidden=fullMapProvince==='BC'&&!!(fullMapResearchRegion||fullMapResearchClass||fullMapResearchSeason);
  const research = document.getElementById('hsLehResearch');
  if(research){research.hidden=fullMapProvince!=='BC';if(!research.hidden)window.HSMapResearch?.renderLEH(research);else {window.HSMapResearch?.configureLEHContext('', '',0);window.HSBCRestrictions?.mountLEH(research,'');}}
  drawer.style.display = 'flex';
  drawer.style.flexDirection = 'column';
  if (fullMapMobileIsNarrow()) drawer.classList.add('is-collapsed');
  setTimeout(() => fullMapInstance && fullMapInstance.resize(), 80);
  fullMapMobileRefresh();
}


function fullMapSetSort(mode, btn) {
  if (mode !== 'odds' && mode !== 'success') mode = 'odds';
  fullMapSortMode = mode;
  document.querySelectorAll('.fullmap-sort-btn').forEach(b => b.classList.remove('active'));
  if (btn) btn.classList.add('active');
  if (fullMapSelRegions.size || (fullMapProvince==='BC' && fullMapResearchRegion)) {
    fullMapShowResults();
    // On mobile, changing the sort from inside the Cards drawer should not collapse/close it.
    const drawer = document.getElementById('fullMapResultsDrawer');
    if (drawer && fullMapMobileIsNarrow()) drawer.classList.remove('is-collapsed');
  }
}

function fullMapGoToDraws() {
  if (fullMapProvince === 'BC') {
    selFpZoneCodes.clear(); selMUsFull.clear(); fullMapSelRegions.forEach(id => selMUsFull.add(id));
    selMUs.clear(); fullMapSelRegions.forEach(id => { const r=window.HSMapResearch.regionForMU(id); if(r) selMUs.add(r); });
    showPage('draws'); bcUpdateMapStyles();
  } else {
    abSelWMU.clear(); fullMapSelRegions.forEach(id => abSelWMU.add(id)); showPage('abDraws');
  }
}

// ── Fullscreen ──
let _fullMapIsFullscreen = false;
let _fullMapCollapseBtn  = null;

function fullMapToggleFullscreen() {
  const page = document.querySelector('.fullmap-page');
  const btn  = document.getElementById('fullMapExpandBtn');
  if (!page) return;
  _fullMapIsFullscreen = !_fullMapIsFullscreen;

  if (_fullMapIsFullscreen) {
    page.classList.add('is-fullscreen');
    document.body.style.overflow = 'hidden';
    if (btn) { btn.title = 'Collapse map'; btn.textContent = '⛶'; }

    // Inject a fixed collapse button so it's always visible in fullscreen
    if (!_fullMapCollapseBtn) {
      _fullMapCollapseBtn = document.createElement('button');
      _fullMapCollapseBtn.id = 'fullMapCollapseFloating';
      _fullMapCollapseBtn.innerHTML = '✕&nbsp;&nbsp;Collapse';
      _fullMapCollapseBtn.title = 'Exit fullscreen (Esc)';
      _fullMapCollapseBtn.onclick = fullMapToggleFullscreen;
      _fullMapCollapseBtn.style.cssText = [
        'position:fixed',
        'top:14px',
        'right:14px',
        'z-index:10100',
        'background:rgba(20,20,20,0.92)',
        'color:#e8e8e8',
        'border:1px solid rgba(255,255,255,0.18)',
        'border-radius:8px',
        'padding:7px 16px 7px 12px',
        'font-size:12px',
        'font-weight:600',
        'cursor:pointer',
        'letter-spacing:0.02em',
        'box-shadow:0 4px 18px rgba(0,0,0,0.55)',
        'backdrop-filter:blur(6px)',
        'transition:background 0.15s,border-color 0.15s',
      ].join(';');
      _fullMapCollapseBtn.addEventListener('mouseenter', () => {
        _fullMapCollapseBtn.style.background = 'rgba(74,222,128,0.18)';
        _fullMapCollapseBtn.style.borderColor = 'rgba(74,222,128,0.55)';
        _fullMapCollapseBtn.style.color = '#4ade80';
      });
      _fullMapCollapseBtn.addEventListener('mouseleave', () => {
        _fullMapCollapseBtn.style.background = 'rgba(20,20,20,0.92)';
        _fullMapCollapseBtn.style.borderColor = 'rgba(255,255,255,0.18)';
        _fullMapCollapseBtn.style.color = '#e8e8e8';
      });
      document.body.appendChild(_fullMapCollapseBtn);
    }
    _fullMapCollapseBtn.style.display = 'block';

  } else {
    page.classList.remove('is-fullscreen');
    document.body.style.overflow = '';
    if (btn) { btn.title = 'Expand map'; btn.textContent = '⛶'; }
    if (_fullMapCollapseBtn) _fullMapCollapseBtn.style.display = 'none';
  }
  setTimeout(() => fullMapInstance && fullMapInstance.resize(), 50);
}
document.addEventListener('keydown', e => { if (e.key === 'Escape' && _fullMapIsFullscreen) fullMapToggleFullscreen(); });



// ══════════════════════════════════════════════════════════════
// ── BC DRAW CARD MINI-MAP  (real LEH zone polygons)
// ══════════════════════════════════════════════════════════════
//
// Usage: call bcCardMapInit(containerId, mu, zone, speciesType) once the
// card's map <div> is visible.
//
//   containerId  — id of the <div> to render into (must have a fixed height)
//   mu           — MU string exactly as in the draw data, e.g. "6-20"
//   zone         — zone letter, e.g. "A"  (pass "" or null if no sub-zone)
//   speciesType  — "MOUNTAIN SHEEP" | "MOUNTAIN GOAT" | "MOOSE" | "ELK" |
//                  "CARIBOU" | "BLACK BEAR" | "MULE DEER" | "WHITE-TAILED DEER"
//                  | "BISON" | "TURKEY"
//
// The function is safe to call multiple times (idempotent per container).

// Species name → single-letter zone-ID prefix used in leh_zones.json
const _LEH_SPECIES_PREFIX = {
  'MOUNTAIN SHEEP':    'S',
  'MOUNTAIN GOAT':     'G',
  'MOOSE':             'M',
  'ELK':               'E',
  'CARIBOU':           'C',
  'BLACK BEAR':        'U',
  'MULE DEER':         'D',
  'WHITE-TAILED DEER': 'W',
  'BISON':             'B',
  'TURKEY':            'T',
};


// ── LEH zones cache & fetch ──
let _lehZonesCache = null;
let _lehZonesPromise = null;
const _lehRegionalRequests = new Map();
function _lehGetZones(mus) {
  if (!mus || !mus.length || _lehZonesCache) return _lehGetAllZones();
  const regions = [...new Set(mus.map(mu => _lehCleanMU(mu).match(/^([1-8])-\d+$/)?.[1]))];
  if (regions.some(region => !region)) return _lehGetAllZones();
  return Promise.all(regions.map(region => {
    if (!_lehRegionalRequests.has(region)) {
      const request = fetch('/bc-leh-regions/region-' + region + '.json?v=20261207-hunt-registry', {cache:'no-cache'})
        .then(r => { if (!r.ok) throw new Error('Regional LEH HTTP ' + r.status); return r.json(); })
        .then(data => { if (!data.zones || !data.mu_index) throw new Error('Invalid regional LEH data'); return data; })
        .catch(error => { _lehRegionalRequests.delete(region); throw error; });
      _lehRegionalRequests.set(region, request);
    }
    return _lehRegionalRequests.get(region);
  })).then(parts => ({
    zones: Object.assign({}, ...parts.map(part => part.zones)),
    mu_index: Object.assign({}, ...parts.map(part => part.mu_index))
  })).catch(() => _lehGetAllZones());
}
function _lehGetAllZones() {
  if (_lehZonesCache) return Promise.resolve(_lehZonesCache);
  // Multiple expanded cards must share the same 4.7 MB zone download and
  // JSON parse. A failed attempt can retry on the next card.
  if (_lehZonesPromise) return _lehZonesPromise;
  const urls = ['/leh_zones.json?v=20261207-hunt-registry'];
  let lastErr = null;
  const tryNext = (i) => {
    if (i >= urls.length) throw (lastErr || new Error('LEH zones unavailable'));
    return fetch(urls[i], { cache: 'no-cache' })
      .then(r => { if (!r.ok) throw new Error(`${urls[i]} HTTP ${r.status}`); return r.json(); })
      .catch(err => { lastErr = err; return tryNext(i + 1); });
  };
  _lehZonesPromise = tryNext(0)
    .then(d => { _lehZonesCache = d; return d; })
    .catch(error => { _lehZonesPromise = null; throw error; });
  return _lehZonesPromise;
}

function _lehNormalizeSpecies(speciesType) {
  const s = String(speciesType || '').trim().toUpperCase();
  if (!s) return '';
  if (s.includes('SHEEP') || s.includes('BIGHORN') || s.includes('THINHORN')) return 'MOUNTAIN SHEEP';
  if (s.includes('GOAT')) return 'MOUNTAIN GOAT';
  if (s.includes('MOOSE')) return 'MOOSE';
  if (s.includes('ELK')) return 'ELK';
  if (s.includes('CARIBOU')) return 'CARIBOU';
  if (s.includes('BLACK') && s.includes('BEAR')) return 'BLACK BEAR';
  if (s.includes('MULE') || s.includes('BLACK-TAILED')) return 'MULE DEER';
  if (s.includes('WHITE') || s.includes('WHITETAIL')) return 'WHITE-TAILED DEER';
  if (s.includes('BISON')) return 'BISON';
  if (s.includes('TURKEY')) return 'TURKEY';
  return s;
}

function _lehCleanMU(mu) {
  // Keep LEH/map/dropdown comparisons consistent across:
  // 5-01 vs 5-1, 6-20* vs 6-20, 6-20+ vs 6-20.
  return bcNormalizeMU(mu);
}

function _lehMUVariants(mu) {
  const raw = _lehCleanMU(mu);
  const out = new Set([raw]);
  const m = raw.match(/^(\d+)\s*-\s*(\d+)$/);
  if (m) {
    const region = String(parseInt(m[1], 10));
    const unitNum = parseInt(m[2], 10);
    if (!Number.isNaN(unitNum)) {
      out.add(`${region}-${unitNum}`);
      out.add(`${region}-${String(unitNum).padStart(2, '0')}`);
    }
  }
  return [...out].filter(Boolean);
}

function _lehFindWMUFeature(mu) {
  const geo = (typeof BC_WMU_GEOJSON !== 'undefined' && BC_WMU_GEOJSON) || (typeof bcWmuGeoJSON !== 'undefined' && bcWmuGeoJSON);
  if (!geo || !geo.features) return null;
  const variants = new Set(_lehMUVariants(mu).map(v => v.replace(/^0+/, '')));
  return geo.features.find(f => variants.has(String(f.properties?.wmu_id || '').trim())) || null;
}

// Compact authoritative WMU index is available even if the full map has
// not been opened (e.g. a draw detail reached directly from the filter tab).
async function _lehEnsureWMUFeature(mu) {
  const existing=_lehFindWMUFeature(mu);
  if(existing)return existing;
  try {
    const manifest=await window.__HS_WMU_VECTOR_TILES__?.loadManifest();
    return manifest?.bc?.index?.features?.find(f=>bcMUMatchesPolygon(f.properties?.wmu_id,mu))||null;
  } catch(_) {return null;}
}

function _lehGeometryBounds(geom) {
  const coords = [];
  const walk = (g) => {
    if (!g) return;
    if (g.type === 'Point') coords.push(g.coordinates);
    else if (g.type === 'Polygon') g.coordinates.forEach(r => r.forEach(c => coords.push(c)));
    else if (g.type === 'MultiPolygon') g.coordinates.forEach(p => p.forEach(r => r.forEach(c => coords.push(c))));
    else if (g.type === 'LineString') g.coordinates.forEach(c => coords.push(c));
    else if (g.type === 'MultiLineString') g.coordinates.forEach(r => r.forEach(c => coords.push(c)));
    else if (g.type === 'GeometryCollection') g.geometries.forEach(walk);
  };
  walk(geom);
  const good = coords.filter(c => Array.isArray(c) && isFinite(c[0]) && isFinite(c[1]));
  if (!good.length) return null;
  let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
  for(const [x,y] of good){minX=Math.min(minX,x);minY=Math.min(minY,y);maxX=Math.max(maxX,x);maxY=Math.max(maxY,y);}
  return [[minX,minY],[maxX,maxY]];
}

function _lehZoneIdsForMU(muIndex, mu) {
  const ids = new Set();
  for (const v of _lehMUVariants(mu)) {
    (muIndex[v] || []).forEach(id => ids.add(id));
  }
  return [...ids];
}

// Current-year, audited code-to-geometry associations; never guess from a
// neighbouring polygon or from the first zone of the same species.
function _lehZoneIdsForDraw(zones, muIndex, row) {
  if (!row) return [];
  const mu = _lehCleanMU(row.MU), species = _lehZoneTypeForSpecies(row.Species);
  if (!mu || !species) return [];
  const candidates = _lehZoneIdsForMU(muIndex,mu).filter(id => zones[id]?.g && _lehNormalizeSpecies(zones[id].zt) === species);
  const code = String(row.Code || '').trim().padStart(4,'0');
  const letter = String(row.Zone || '').trim().match(/^[A-Z]+/)?.[0] || '';
  const primary = id => bcMUMatchesPolygon(mu,zones[id].primary_mu || zones[id].mu) &&
    (zones[id].zone_letter ?? _lehZoneLetterFromId(id)) === letter;
  if (!row.Code) return []; // Every current draw must carry its verified code.
  const matched = candidates.filter(id => Array.isArray(zones[id].hunt_codes) && zones[id].hunt_codes.includes(code));
  const anchors = matched.filter(primary);
  if (anchors.length !== 1) return [];
  return [anchors[0], ...matched.filter(id => id !== anchors[0])];
}
function _lehExactZoneIdForDraw(zones, muIndex, row) {
  const ids = _lehZoneIdsForDraw(zones,muIndex,row);
  return ids.length === 1 ? ids[0] : null;
}
// Explicitly audited whole-WMU opportunities without a separate official polygon.
const _LEH_WMU_CONTEXT_ONLY = Object.freeze({"2212":["7-35","Rocky Mountain Elk"],"4308":["7-13","Moose"],"4314":["7-25","Moose"],"4315":["7-26","Moose"],"4316":["7-27","Moose"],"4317":["7-28","Moose"],"4320":["7-38","Moose"],"4332":["7-13","Moose"],"4338":["7-25","Moose"],"4339":["7-26","Moose"],"4340":["7-27","Moose"],"4341":["7-28","Moose"],"4344":["7-38","Moose"]});
function _lehWholeWMUDraw(row) {
  const item=_LEH_WMU_CONTEXT_ONLY[String(row?.Code||'').padStart(4,'0')];
  return !!item && !String(row.Zone||'').trim() && bcMUMatchesPolygon(row.MU,item[0]) && _lehZoneTypeForSpecies(row.Species)===_lehZoneTypeForSpecies(item[1]);
}
function _lehFeaturesForDraws(zones,muIndex,rows,lookupWMU) {
  const features=new Map();
  for (const row of rows) {
    const mu=_lehCleanMU(row.MU),code=String(row.Code||'').padStart(4,'0');
    const ids=_lehZoneIdsForDraw(zones,muIndex,row);
    for (const id of ids) {
      const z=zones[id],zoneLetter=z.zone_letter ?? _lehZoneLetterFromId(id);
      if (!features.has(id)) features.set(id,{type:'Feature',id,properties:{id,mu,intersectedMU:z.mu,zoneLetter,areaLabel:zoneLetter?'Zone '+zoneLetter:'Hunt Area '+mu,label:zoneLetter?_lehFormatZoneLabel(z.lb,z.mu,zoneLetter):'Hunt Area '+mu,zt:_lehNormalizeSpecies(z.zt),boundaryKind:'official',huntCodes:[]},geometry:z.g});
      features.get(id).properties.huntCodes.push(code);
    }
    if(!ids.length && _lehWholeWMUDraw(row)) {
      const id='WMU:'+mu+':'+_lehZoneTypeForSpecies(row.Species);
      const geom=lookupWMU(mu)?.geometry;
      if(!geom)continue;
      if(!features.has(id))features.set(id,{type:'Feature',id,properties:{id,mu,intersectedMU:mu,zoneLetter:'',areaLabel:'Whole WMU '+mu,label:'Whole WMU '+mu,zt:_lehZoneTypeForSpecies(row.Species),boundaryKind:'wmu-context',huntCodes:[]},geometry:geom});
      features.get(id).properties.huntCodes.push(code);
    }
  }
  return [...features.values()].map(f=>({...f,properties:{...f.properties,huntCodes:[...new Set(f.properties.huntCodes)].join(',')}}));
}

function _lehFormatZoneLabel(label, mu, zoneLetter) {
  const txt = String(label || '').trim();
  const match = txt.match(/^Zone\s+([A-Z]+)\s+of\s+(.+)$/i);
  if (match) return `Zone ${match[1].toUpperCase()} of MU ${match[2].trim()}`;
  if (zoneLetter) return `Zone ${String(zoneLetter).toUpperCase()} of MU ${_lehCleanMU(mu)}`;
  if (/^\d+-\d+/.test(txt)) return `MU ${txt}`;
  return txt || `MU ${_lehCleanMU(mu)}`;
}

function _lehZoneLetterFromId(id) {
  const m = String(id || '').match(/([A-Z]+)$/);
  return m ? m[1] : '';
}

// ── Find the best matching zone ID for a draw card ──
// Zone IDs in leh_zones.json are formatted as: PREFIX_MU+ZONE  e.g. "S_4-23B"
// prefix = species letter, MU = management unit, ZONE = zone letter
function _lehSpeciesForSelectedMUsFromData(data, mus) {
  const zones = data.zones || data;
  const muIndex = data.mu_index || {};
  const names = new Set();
  for (const mu of mus || []) {
    for (const id of _lehZoneIdsForMU(muIndex, mu)) {
      if (zones[id]?.zt) names.add(_lehNormalizeSpecies(zones[id].zt));
    }
  }
  return [...names].sort();
}
// Shared hunt-card controls; province-specific boundary data stays in its renderer.
function hsHuntCardControl(map, position, button) {
  button.type = 'button';
  const group = document.createElement('div');
  group.className = 'mapboxgl-ctrl mapboxgl-ctrl-group hs-hunt-card-control';
  group.append(button);
  button.addEventListener('click', event => event.stopPropagation());
  map.addControl({onAdd(){return group},onRemove(){group.remove()}}, position);
  return button;
}
function hsHuntCardReferenceControls(map) {
  map.addControl(new mapboxgl.ScaleControl(), 'bottom-left');
  map.addControl(new mapboxgl.AttributionControl({compact:true}), 'bottom-left');
  map.addControl(new mapboxgl.NavigationControl({showCompass:false}), 'top-right');
}
function hsHuntCardFullscreenLabel(button, full) {
  button.textContent = full ? '✕' : '⛶';
  button.title = full ? 'Exit fullscreen' : 'Full screen';
  button.setAttribute('aria-label', button.title);
  button.setAttribute('aria-pressed', String(full));
}
function hsHuntCardTerrain(map, source, on) {
  if (on) {
    if (!map.getSource(source)) map.addSource(source,{type:'raster-dem',url:'mapbox://mapbox.mapbox-terrain-dem-v1',tileSize:512,maxzoom:14});
    map.setTerrain({source,exaggeration:1.3});
  } else map.setTerrain(null);
  map.easeTo({pitch:on?55:0,duration:250});
}

// Track card map instances so we can destroy them if the card is re-rendered
const _lehCardMaps = {};

function bcCardMapInit(containerId, mu, zone, speciesType, huntCode) {
  const container = document.getElementById(containerId);
  if (!container) return;

  // Keep hunt identity on the card map itself. Satellite/Topo switching needs
  // these values to reconstruct the correct LEH zone overlays after a style
  // change; the card HTML alone does not provide data-mu/zone/species-type.
  container.dataset.mu = String(mu || '');
  container.dataset.zone = String(zone || '');
  container.dataset.speciesType = String(speciesType || '');
  container.dataset.huntCode = String(huntCode || '');

  // Guard against CSS overrides: the card map must have a real pixel height
  // before Mapbox reads the container size.
  container.classList.add('leh-card-map');
  container.style.width = '100%';
  if (!container.closest('.leh-card-fullscreen-overlay')) {
    container.style.aspectRatio = '1 / 1';
    container.style.height = 'auto';
    container.style.minHeight = '0';
  }

  // Destroy any previous map instance in this container
  if (_lehCardMaps[containerId]) {
    try { _lehCardMaps[containerId].remove(); } catch(e) {}
    delete _lehCardMaps[containerId];
    container.innerHTML = '';
    delete container._leaflet_id; // legacy cleanup
  }

  // Strip BC draw modifiers from zone letter: "A*" -> "A"
  const cleanZone = zone ? zone.replace(/[^A-Za-z]/g, '') : '';
  // Strip trailing modifiers from MU but keep leading zeros (LEH data uses them)
  const cleanMU = mu.replace(/[\*\+]+$/, '').trim();
  const prefix = _LEH_SPECIES_PREFIX[_lehZoneTypeForSpecies(speciesType)] || 'S';

  // ── Decide tile type from buttons (default satellite) ──
  const activeBtn = container.closest('.leh-card-map-wrap')?.querySelector('.leh-map-btn.active');
  const tileType  = container.dataset.tile || (activeBtn?.dataset?.tile) || 'satellite';

  // Mapbox token — use same token as full map
  const token = (typeof MAPBOX_TOKEN !== 'undefined') ? MAPBOX_TOKEN : '';

  // Start fetching/decoding LEH polygons in parallel with Mapbox style and
  // imagery; otherwise every card waits for Mapbox's first load before the
  // large LEH-zone request even begins.
  const zonesReady = Promise.all([_lehGetZones([mu]),_lehEnsureWMUFeature(cleanMU)]);
  // Handle early failures while Mapbox style loads; the map's own rejection
  // handler below still reports the real problem to the user.
  zonesReady.catch(() => {});

  function _doMapboxInit() {
    mapboxgl.accessToken = token;

    const mapStyle = tileType === 'topo'
      ? 'mapbox://styles/mapbox/outdoors-v12'
      : 'mapbox://styles/mapbox/satellite-streets-v12'; // Maxar Vivid / Vexcel aerial

    const map = new mapboxgl.Map({
      container: containerId,
      style: mapStyle,
      center: [-124.5, 54.5],
      zoom: 6,
      minZoom: 4,
      maxZoom: 18,
      projection: 'mercator',
      scrollZoom: true,
      attributionControl: false,
    });

    container.classList.add('hs-hunt-card-map');
    hsHuntCardReferenceControls(map);
    const expand = hsHuntCardControl(map,'top-left',document.createElement('button'));
    hsHuntCardFullscreenLabel(expand,!!_bcCardMapFullscreen[containerId]);
    expand.onclick = () => bcCardMapToggleFullscreen(containerId);
    map._hsCardExpand = expand;
    const terrain = hsHuntCardControl(map,'bottom-right',document.createElement('button'));
    terrain.textContent = '3D';
    terrain.title = 'Toggle 3D terrain';
    terrain.setAttribute('aria-label',terrain.title);
    terrain.setAttribute('aria-pressed','false');
    terrain.disabled = true;
    map.once('load',()=>{terrain.disabled=false});
    terrain.onclick = () => {
      if(map._hsStyleSwitching || !map.isStyleLoaded()) return;
      const on = !map.getTerrain();
      try {
        hsHuntCardTerrain(map,'card-dem',on);
        terrain.textContent = on?'2D':'3D';
        terrain.setAttribute('aria-pressed',String(on));
      } catch(err) { console.warn('[card terrain]',err); }
    };

    _lehCardMaps[containerId] = map;
    // Store tile type on instance for toggle function
    map._lehCurrentTile = tileType;

    // Keep unpainted Mapbox style backgrounds from masquerading as a ready map.
    // Both the basemap tiles AND the hunt-zone overlay must be ready.
    const mapLoading = document.createElement('div');
    mapLoading.className = 'hs-leh-card-loading';
    mapLoading.setAttribute('role', 'status');
    mapLoading.setAttribute('aria-live', 'polite');
    mapLoading.style.cssText =
      'position:absolute;inset:0;z-index:15;display:flex;flex-direction:column;' +
      'align-items:center;justify-content:center;gap:10px;padding:18px;' +
      'background:#171e19;color:#d5e2d8;text-align:center;' +
      'font:600 12px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif';
    mapLoading.textContent = 'Loading map imagery and hunt zone…';
    container.appendChild(mapLoading);
    let zoneApplied = false;
    let visibleReady = false;
    let readyTimeout = null;
    function finishWhenRendered() {
      if (visibleReady || _lehCardMaps[containerId] !== map || !zoneApplied) return;
      try {
        if (!map.isStyleLoaded() || !map.areTilesLoaded() || map.isMoving()) return;
        visibleReady = true;
        if (readyTimeout) clearTimeout(readyTimeout);
        map.off('idle', finishWhenRendered);
        map.off('render', finishWhenRendered);
        mapLoading.remove();
      } catch (_) { /* Mapbox is still between style states. */ }
    }
    map.on('idle', finishWhenRendered);
    map.on('render', finishWhenRendered);
    readyTimeout = setTimeout(() => {
      if (visibleReady || _lehCardMaps[containerId] !== map) return;
      if(containerId==='ddPremiumMap'&&container.isConnected&&!_bcCardMapFullscreen[containerId]){
        container.dispatchEvent(new Event('hs-map-unavailable'));
        return;
      }
      mapLoading.textContent = 'Map imagery is taking longer than expected.';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.textContent = 'Retry map';
      retry.style.cssText = 'min-height:44px;padding:0 18px;border-radius:9px;' +
        'border:1px solid #548f62;background:#254832;color:#edf9f0;font:700 13px inherit;cursor:pointer';
      retry.addEventListener('click', () => {
        if (_lehCardMaps[containerId] !== map) return;
        bcCardMapInit(containerId, mu, zone, speciesType, huntCode);
      });
      mapLoading.appendChild(retry);
    }, 16000);

    // Card map resize safety: expanded cards can finish animating after Mapbox
    // initializes, so force a few resize passes to prevent blank maps.
    setTimeout(() => { if (_lehCardMaps[containerId] === map) map.resize(); }, 50);
    setTimeout(() => { if (_lehCardMaps[containerId] === map) map.resize(); }, 180);
    setTimeout(() => { if (_lehCardMaps[containerId] === map) map.resize(); }, 400);
    setTimeout(() => { if (_lehCardMaps[containerId] === map) map.resize(); }, 900);

    const statusEl = document.getElementById(containerId + '_status');
    function setStatus(msg, ok) {
      if (!statusEl) return;
      statusEl.textContent = msg;
      statusEl.style.color = ok ? 'var(--text-muted, #666)' : '#f87171';
    }
    setStatus('Loading zone…', true);

    map.on('load', () => {
      // Card maps start in flat 2D. Terrain can distort LEH zone reading in small cards.

      zonesReady.then(([data,loadedWMU]) => {
        if (_lehCardMaps[containerId] !== map || !container.isConnected) return; // stale card

        const zones   = data.zones    || data;
        const muIndex = data.mu_index || {};

        // ── WMU context layer: show the full management unit behind the LEH zone ──
        const wmuFeature = loadedWMU || _lehFindWMUFeature(cleanMU);
        const wmuBounds = wmuFeature ? _lehGeometryBounds(wmuFeature.geometry) : null;
        if (wmuFeature) {
          map.addSource('card-wmu', {
            type: 'geojson',
            data: { type: 'Feature', properties: { id: cleanMU }, geometry: wmuFeature.geometry }
          });
          map.addLayer({
            id: 'card-wmu-fill', type: 'fill', source: 'card-wmu',
            paint: { 'fill-color': '#4ade80', 'fill-opacity': 0.045 }
          });
          map.addLayer({
            id: 'card-wmu-line', type: 'line', source: 'card-wmu',
            paint: { 'line-color': '#ffffff', 'line-width': 2.1, 'line-opacity': 0.92 }
          });
        }

        const draw={MU:mu,Zone:zone,Species:speciesType,Code:huntCode};
        const lookupWMU=unit=>bcMUMatchesPolygon(unit,mu)?wmuFeature:_lehFindWMUFeature(unit);
        const muFeatures=_lehFeaturesForDraws(zones,muIndex,DATA.filter(r=>bcMUMatchesPolygon(r.MU,mu)&&_lehZoneTypeForSpecies(r.Species)===_lehZoneTypeForSpecies(speciesType)),lookupWMU);
        const selectedFeatures=_lehFeaturesForDraws(zones,muIndex,[draw],lookupWMU);

        if (muFeatures.length > 0) {
          map.addSource('card-ctx', {
            type: 'geojson',
            data: { type: 'FeatureCollection', features: muFeatures }
          });
          map.addLayer({
            id: 'card-ctx-fill', type: 'fill', source: 'card-ctx',
            paint: { 'fill-color': '#95c7ab', 'fill-opacity': 0.025 }
          });
          map.addLayer({
            id: 'card-ctx-line', type: 'line', source: 'card-ctx',
            paint: { 'line-color': '#dce6e1', 'line-width': 1.2, 'line-opacity': .68 }
          });

          // Tooltip is handled by the single robust hover listener below.
          // Do not bind a second layer-specific popup here, or two tooltips appear.
        }

        // Render every legal component of the specific draw, or an explicitly
        // audited whole-WMU context. Never substitute an unrelated zone.
        const highlightBounds=selectedFeatures.length?_lehGeometryBounds({type:'GeometryCollection',geometries:selectedFeatures.map(f=>f.geometry)}):null;
        if(selectedFeatures.length){
          map.addSource('card-zone',{type:'geojson',data:{type:'FeatureCollection',features:selectedFeatures}});
          map.addLayer({id:'card-zone-fill',type:'fill',source:'card-zone',paint:{'fill-color':'#43d38c','fill-opacity':0.22}});
          map.addLayer({id:'card-zone-line',type:'line',source:'card-zone',paint:{'line-color':'#ffffff','line-width':2.5,'line-opacity':1}});
        }
        const fitBounds=highlightBounds||wmuBounds;
        if(fitBounds)map.fitBounds(fitBounds,{padding:34,maxZoom:11,duration:0});
        const label=selectedFeatures.length?selectedFeatures.map(f=>f.properties.areaLabel).join(' + '):'WMU '+cleanMU+' · hunt boundary unavailable';
        setStatus(label,!!selectedFeatures.length);
        zoneApplied = true;
        // A valid zone label does not mean imagery has painted.
        // Keep the loading surface until Mapbox has fetched its viewport tiles.
        requestAnimationFrame(finishWhenRendered);

        // V9 card hover/tap highlight: draw a temporary darker outline over the zone
        // under the pointer, and keep it on tap for mobile users.
        function _cardSetHoverFeature(hit) {
          if (!map.getSource('card-hover-zone')) return;
          if (!hit) {
            map.getSource('card-hover-zone').setData({ type:'FeatureCollection', features: [] });
            return;
          }
          map.getSource('card-hover-zone').setData({
            type: 'FeatureCollection',
            features: [{ type: 'Feature', properties: hit.properties || {}, geometry: hit.geometry }]
          });
        }
        if (!map.getSource('card-hover-zone')) {
          map.addSource('card-hover-zone', { type: 'geojson', data: { type:'FeatureCollection', features: [] } });
          map.addLayer({ id:'card-hover-fill', type:'fill', source:'card-hover-zone',
            paint:{ 'fill-color':'#74dba2', 'fill-opacity':0.14 }
          });
          map.addLayer({ id:'card-hover-line', type:'line', source:'card-hover-zone',
            paint:{ 'line-color':'#effff4', 'line-width':2.5, 'line-opacity':1 }
          });
        }

        // Robust card hover: query top LEH layer under the cursor. This works even when
        // the highlighted zone and context zones overlap, and it also works in fullscreen.
        if (!map._hsLehHoverBound) {
          map._hsLehHoverBound = true;
          const hoverPopup = new mapboxgl.Popup({ closeButton: false, closeOnClick: false, className: 'leh-card-tip' });
          map.on('mousemove', e => {
            const hoverLayers = ['card-zone-fill','card-ctx-fill','card-zone-line','card-ctx-line'].filter(id => map.getLayer(id));
            if (!hoverLayers.length) return;
            const hits = map.queryRenderedFeatures(e.point, { layers: hoverLayers });
            if (!hits.length) {
              map.getCanvas().style.cursor = '';
              _cardSetHoverFeature(null);
              hoverPopup.remove();
              return;
            }
            _cardSetHoverFeature(hits[0]);
            const props = hits[0].properties || {};
            const zoneLabel = props.label || _lehFormatZoneLabel('', props.mu || mu, props.zoneLetter || '');
            map.getCanvas().style.cursor = 'crosshair';
            hoverPopup.setLngLat(e.lngLat)
              .setHTML(`<b style="color:#f0b429">${zoneLabel}</b>${props.zt ? `<br><span style="font-size:10px;color:#aaa">${props.zt}</span>` : ''}`)
              .addTo(map);
          });
          map.on('mouseleave', () => {
            map.getCanvas().style.cursor = '';
            _cardSetHoverFeature(null);
            hoverPopup.remove();
          });
          map.on('click', e => {
            const hoverLayers = ['card-zone-fill','card-ctx-fill','card-zone-line','card-ctx-line'].filter(id => map.getLayer(id));
            if (!hoverLayers.length) return;
            const hits = map.queryRenderedFeatures(e.point, { layers: hoverLayers });
            if (!hits.length) return;
            _cardSetHoverFeature(hits[0]);
            const props = hits[0].properties || {};
            const zoneLabel = props.label || _lehFormatZoneLabel('', props.mu || mu, props.zoneLetter || '');
            hoverPopup.setLngLat(e.lngLat)
              .setHTML(`<b style="color:#f0b429">${zoneLabel}</b>${props.zt ? `<br><span style="font-size:10px;color:#aaa">${props.zt}</span>` : ''}`)
              .addTo(map);
          });
        }

        // Single hover tooltip is handled by the robust card hover block above.
        map._hsZoneReady = true;
        const queued = map._hsPendingTile;
        delete map._hsPendingTile;
        if (queued && queued !== map._lehCurrentTile) bcCardMapSetLayer(containerId, queued);

      }).catch(err => {
        console.error('[bcCardMapInit zone]', err);
        setStatus('Zone data unavailable', false);
        map._hsZoneReady = true;
        zoneApplied = true;
        requestAnimationFrame(finishWhenRendered);
        const queued = map._hsPendingTile;
        delete map._hsPendingTile;
        if (queued && queued !== map._lehCurrentTile) bcCardMapSetLayer(containerId, queued);
      });
    });

    map.on('error', e => {
      console.warn('[cardMap]', e.error?.message || e);
      if(containerId==='ddPremiumMap'&&!visibleReady&&[401,403].includes(e.error?.status)&&!e.tile&&_lehCardMaps[containerId]===map)container.dispatchEvent(new Event('hs-map-unavailable'));
    });
  }

  // Load Mapbox GL JS if needed (may already be loaded by full map tab)
  if (window.mapboxgl) {
    _doMapboxInit();
  } else {
    if (!document.querySelector('link[href*="mapbox-gl"]')) {
      const link = document.createElement('link');
      link.rel = 'stylesheet';
      link.href = 'https://api.mapbox.com/mapbox-gl-js/v3.3.0/mapbox-gl.css';
      document.head.appendChild(link);
    }
    const script = document.createElement('script');
    script.src = 'https://api.mapbox.com/mapbox-gl-js/v3.3.0/mapbox-gl.js';
    script.onload = _doMapboxInit;
    script.onerror = () => {
      const s = document.getElementById(containerId + '_status');
      if (s) { s.textContent = 'Map unavailable'; s.style.color = '#f87171'; }
    };
    document.head.appendChild(script);
  }
}


// Called by the Satellite / Topo toggle buttons rendered in the card HTML
// e.g. onclick="bcCardMapSetLayer('cardMapDiv_6038', 'topo')"
// Switches the existing map style while preserving the camera, terrain and hunt boundaries.
function bcCardMapSetLayer(containerId, type) {
  const map = _lehCardMaps[containerId];
  if (!map) return;
  if (type !== 'satellite' && type !== 'topo') return;
  const container = document.getElementById(containerId);
  if (!container) return;
  if (!map._hsZoneReady || map._hsStyleSwitching) {
    map._hsPendingTile = type;
    return;
  }
  if (map._lehCurrentTile === type) return;
  // Keep the same canvas, camera and hunt geometry; changing a basemap must
  // not destroy the map or refit to the province/WMU.
  const style = map.getStyle();
  if (!style) return;
  const sources = Object.entries(style.sources || {}).filter(([id]) => id.startsWith('card-'));
  const layers = (style.layers || []).filter(layer => layer.id.startsWith('card-'));
  const terrain = map.getTerrain();
  const camera = {center: map.getCenter(), zoom: map.getZoom(), pitch: map.getPitch(), bearing: map.getBearing()};
  const nextStyle = type === 'topo' ? 'mapbox://styles/mapbox/outdoors-v12' : 'mapbox://styles/mapbox/satellite-streets-v12';
  const status = document.getElementById(containerId + '_status');
  const originalStatus = status?.textContent || '';
  const syncButtons = (active) => {
    ['satellite', 'topo'].forEach(t => {
      document.querySelectorAll(`[id="${containerId}_btn_${t}"],[id="${containerId}_btn_${t}_fullscreen"]`).forEach(btn => {
        btn.classList.toggle('active', t === active);
        btn.setAttribute('aria-pressed', String(t === active));
      });
    });
  };
  map._hsStyleSwitching = true;
  container.dataset.tile = type;
  syncButtons(type);
  if (status) status.textContent = 'Switching map style…';
  const restore = () => {
    if (_lehCardMaps[containerId] !== map || !container.isConnected) return;
    try {
      for (const [id, source] of sources) if (!map.getSource(id)) map.addSource(id, source);
      for (const layer of layers) if (!map.getLayer(layer.id)) map.addLayer(layer);
      if (terrain && map.getSource(terrain.source)) map.setTerrain(terrain);
      map.jumpTo(camera);
      map.resize();
      map._lehCurrentTile = type;
      if (status) status.textContent = originalStatus;
    } catch (err) {
      console.warn('[cardMap style restore]', err);
      if (status) status.textContent = 'Map style could not be fully restored. Retry map.';
    } finally {
      map._hsStyleSwitching = false;
      const pending = map._hsPendingTile;
      delete map._hsPendingTile;
      if (pending && pending !== map._lehCurrentTile) bcCardMapSetLayer(containerId, pending);
    }
  };
  map.once('style.load', restore);
  try { map.setStyle(nextStyle, {diff: false}); }
  catch (err) {
    map.off('style.load', restore);
    map._hsStyleSwitching = false;
    container.dataset.tile = map._lehCurrentTile;
    syncButtons(map._lehCurrentTile);
    if (status) status.textContent = 'Map style unavailable. Try again.';
    console.warn('[cardMap style switch]', err);
  }
}

// Resize Mapbox GL map when card becomes visible (call after expanding card)
function bcCardMapInvalidate(containerId) {
  const map = _lehCardMaps[containerId];
  if (map) setTimeout(() => map.resize(), 80);
}

// ── Card map fullscreen ──
const _bcCardMapFullscreen = {};
function bcCardMapToggleFullscreen(containerId) {
  const mapDiv = document.getElementById(containerId);
  if (!mapDiv) return;
  const expandBtn = _lehCardMaps[containerId]?._hsCardExpand;

  const resizeSoon = () => {
    const live = _lehCardMaps[containerId];
    if (live && typeof live.resize === 'function') live.resize();
    [0, 60, 180, 420, 850].forEach(ms => setTimeout(() => {
      const m = _lehCardMaps[containerId];
      if (m && typeof m.resize === 'function') m.resize();
    }, ms));
  };

  if (_bcCardMapFullscreen[containerId]) {
    const { overlay, placeholder, oldStyle, oldOverflow } = _bcCardMapFullscreen[containerId];
    if (placeholder?.parentNode) placeholder.parentNode.replaceChild(mapDiv, placeholder);
    mapDiv.setAttribute('style', oldStyle || 'height:280px;width:100%;border-radius:8px;overflow:hidden;background:#1a1a1a');
    if (overlay?.parentNode) overlay.parentNode.removeChild(overlay);
    delete _bcCardMapFullscreen[containerId];
    if (expandBtn) hsHuntCardFullscreenLabel(expandBtn,false);
    document.body.style.overflow = oldOverflow || '';
    resizeSoon();
    return;
  }

  const oldStyle = mapDiv.getAttribute('style') || '';
  const oldOverflow = document.body.style.overflow;
  const placeholder = document.createElement('div');
  placeholder.style.height = mapDiv.offsetHeight ? `${mapDiv.offsetHeight}px` : '280px';
  placeholder.style.width = '100%';
  placeholder.style.borderRadius = '8px';
  placeholder.style.background = '#111';
  mapDiv.parentNode?.replaceChild(placeholder, mapDiv);

  const overlay = document.createElement('div');
  overlay.className = 'leh-card-fullscreen-overlay';
  overlay.style.cssText = 'position:fixed;inset:0;z-index:10000;background:#0d0d0d;display:flex;flex-direction:column;width:100vw;height:100vh;overflow:hidden';

  const bar = document.createElement('div');
  bar.style.cssText = 'display:flex;align-items:center;justify-content:flex-end;padding:8px 14px;background:rgba(18,18,18,0.96);border-bottom:1px solid #2e2e2e;flex:0 0 auto;backdrop-filter:blur(4px);gap:10px;min-height:45px';

  ['satellite', 'topo'].forEach(t => {
    const tb = document.createElement('button');
    tb.className = 'leh-map-btn' + ((_lehCardMaps[containerId]?._lehCurrentTile === t) ? ' active' : '');
    tb.dataset.tile = t;
    tb.textContent = t.charAt(0).toUpperCase() + t.slice(1);
    tb.id = `${containerId}_btn_${t}_fullscreen`;
    tb.setAttribute('aria-pressed', String(_lehCardMaps[containerId]?._lehCurrentTile === t));
    tb.style.cssText = 'font-size:11px;padding:4px 12px;';
    tb.onclick = () => { bcCardMapSetLayer(containerId, t); resizeSoon(); };
    bar.appendChild(tb);
  });

  const closeBtn = document.createElement('button');
  closeBtn.innerHTML = '✕&nbsp;&nbsp;Collapse';
  closeBtn.className = 'leh-map-btn';
  closeBtn.style.cssText = 'font-size:12px;padding:9px 14px;margin-left:auto;font-weight:700;min-height:44px;border-radius:9px;border:1px solid rgba(255,255,255,.20);background:rgba(255,255,255,.09);color:#e9f3ec;cursor:pointer';
  closeBtn.title = 'Exit fullscreen (Esc)';
  closeBtn.onclick = () => bcCardMapToggleFullscreen(containerId);
  if (!expandBtn) bar.appendChild(closeBtn);

  mapDiv.style.cssText = 'flex:1 1 auto;min-height:0;width:100vw;height:calc(100vh - 45px);border-radius:0;overflow:hidden;background:#1a1a1a;position:relative;display:block';
  overlay.appendChild(mapDiv);
  overlay.appendChild(bar);
  document.body.appendChild(overlay);
  document.body.style.overflow = 'hidden';
  _bcCardMapFullscreen[containerId] = { overlay, placeholder, oldStyle, oldOverflow };
  if (expandBtn) hsHuntCardFullscreenLabel(expandBtn,true);
  resizeSoon();
}
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') Object.keys(_bcCardMapFullscreen).forEach(id => bcCardMapToggleFullscreen(id));
});

// ══════════════════════════════════════════════════════
// HUNTSMART MOBILE MAP — ONX-STYLE RAIL UI HELPERS
// Desktop untouched. All mobile logic lives here.
// ══════════════════════════════════════════════════════

// ── HARD KILL: neutralise old fm-mobile sheet/tools before they can show ──
(function() {
  // Noop all old sheet functions immediately
  const noop = function(){};
  window.fullMapMobileOpenSheet  = noop;
  window.fullMapMobileCloseSheet = noop;
  window.fullMapMobileCardsToggle = function(){ if(typeof hsCardsToggle==='function') hsCardsToggle(); };
  // Hide any elements that got injected before this script ran
  function killOldMobileEls() {
    ['fmMobileTools','fmMobileStatus','fmMobileZonePill','fmMobileScrim','fmMobileSheet'].forEach(function(id){
      var el = document.getElementById(id);
      if (el) { el.style.cssText = 'display:none!important'; }
    });
    document.querySelectorAll('.fm-mobile-tool,.fm-mobile-tools,.fm-mobile-status,.fm-mobile-scrim,.fm-mobile-sheet,.fm-mobile-zone-pill').forEach(function(el){
      el.style.cssText = 'display:none!important';
    });
  }
  killOldMobileEls();
  document.addEventListener('DOMContentLoaded', killOldMobileEls);
  setTimeout(killOldMobileEls, 100);
  setTimeout(killOldMobileEls, 500);
})();



function fullMapMobileIsNarrow() {
  return window.matchMedia && window.matchMedia('(max-width: 768px)').matches;
}

// ── Inject the rail + cluster + zone pill + modal scrim into #fullMapLeaflet ──
function hsRailInit() {
  if (!fullMapMobileIsNarrow()) return;
  const container = document.querySelector('.fullmap-container');
  if (!container || document.getElementById('hsRail')) return;

  // Province toggle already in topbar via HTML.
  // Inject species button replacing the native select.
  _hsInjectSpeciesBtn();

  // Rail (4 main buttons)
  const rail = document.createElement('div');
  rail.className = 'hs-rail';
  rail.id = 'hsRail';
  rail.innerHTML = `
    <button type="button" class="hs-rail-btn" id="hsRailLayers" onclick="hsOpenModal('layers')" aria-label="Map layers">
      <span class="hs-rail-btn-icon">&#9635;</span>
      <span class="hs-rail-btn-label">Layers</span>
    </button>
    <button type="button" class="hs-rail-btn" id="hsRailSearch" onclick="hsOpenModal('search')" aria-label="Search">
      <span class="hs-rail-btn-icon">&#8981;</span>
      <span class="hs-rail-btn-label">Search</span>
    </button>
    <button type="button" class="hs-rail-btn" id="hsRailCards" onclick="hsCardsToggle()" aria-label="Draw cards">
      <span class="hs-rail-btn-icon">&#9636;</span>
      <span class="hs-rail-btn-label">Cards</span>
    </button>
    <button type="button" class="hs-rail-btn" id="hsRailLEH" onclick="hsOpenModal('leh')" aria-label="LEH zones">
      <span class="hs-rail-btn-icon">&#9672;</span>
      <span class="hs-rail-btn-label">LEH</span>
    </button>
  `;
  container.appendChild(rail);

  // Bottom-right cluster (+, −, 3D)
  const cluster = document.createElement('div');
  cluster.className = 'hs-br-cluster';
  cluster.id = 'hsBrCluster';
  cluster.innerHTML = `
    <button type="button" class="hs-br-btn" onclick="fullMapZoomIn()" aria-label="Zoom in">
      <span class="hs-br-btn-icon">+</span>
      <span class="hs-br-btn-label">Zoom</span>
    </button>
    <button type="button" class="hs-br-btn" onclick="fullMapZoomOut()" aria-label="Zoom out">
      <span class="hs-br-btn-icon">&#8722;</span>
      <span class="hs-br-btn-label">Zoom</span>
    </button>
    <button type="button" class="hs-br-btn toggle" id="hs3DBtn" onclick="hsToggle3D()" aria-label="Toggle 3D">
      <span class="hs-br-btn-icon" id="hs3DBtnLabel">3D</span>
      <span class="hs-br-btn-label">Mode</span>
    </button>
  `;
  container.appendChild(cluster);

  // Zone pill (top-left, amber)
  const pill = document.createElement('div');
  pill.className = 'hs-zone-pill';
  pill.id = 'hsZonePill';
  pill.setAttribute('aria-live', 'polite');
  pill.innerHTML = `
    <span class="hs-zone-pill-dot"></span>
    <span class="hs-zone-pill-name" id="hsZonePillName"></span>
    <span class="hs-zone-pill-div"></span>
    <span class="hs-zone-pill-sub" id="hsZonePillSub"></span>
    <span class="hs-zone-pill-div"></span>
    <span class="hs-zone-pill-hint">swipe &#8593;</span>
  `;
  pill.addEventListener('touchstart', _hsDrawerSwipeStart, { passive: true });
  container.appendChild(pill);

  // Modal scrim
  const scrim = document.createElement('div');
  scrim.className = 'hs-modal-scrim';
  scrim.id = 'hsModalScrim';
  scrim.addEventListener('click', hsCloseModal);
  container.appendChild(scrim);

  hsSync3DBtn();
}

// ── Species button replacing native <select> ──
function _hsInjectSpeciesBtn() {
  const sel = document.getElementById('fullMapSpeciesSelect');
  if (!sel || document.getElementById('hsSpeciesBtn')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'hs-species-btn';
  btn.id = 'hsSpeciesBtn';
  btn.setAttribute('aria-haspopup', 'listbox');
  btn.innerHTML = `<span id="hsSpeciesBtnText">All species</span><span class="hs-species-arr">&#9660;</span>`;
  btn.onclick = hsToggleSpeciesDrop;
  sel.parentNode.insertBefore(btn, sel.nextSibling);
}

function hsToggleSpeciesDrop() {
  const existing = document.getElementById('hsSpeciesDrop');
  if (existing) { existing.remove(); _hsSpeciesBtnClose(); return; }
  const sel = document.getElementById('fullMapSpeciesSelect');
  if (!sel) return;
  const btn = document.getElementById('hsSpeciesBtn');
  if (btn) btn.classList.add('open');
  const drop = document.createElement('div');
  drop.className = 'hs-species-drop';
  drop.id = 'hsSpeciesDrop';
  const options = Array.from(sel.options);
  drop.innerHTML = options.map(o =>
    `<div class="hs-species-row${o.value === sel.value ? ' active' : ''}" data-val="${o.value}">${o.text}</div>`
  ).join('');
  drop.querySelectorAll('.hs-species-row').forEach(row => {
    row.addEventListener('click', () => {
      sel.value = row.dataset.val;
      sel.dispatchEvent(new Event('change', { bubbles: true }));
      const btnText = document.getElementById('hsSpeciesBtnText');
      if (btnText) btnText.textContent = row.textContent || 'All species';
      drop.remove();
      _hsSpeciesBtnClose();
    });
  });
  const container = document.querySelector('.fullmap-container') || document.querySelector('.fullmap-page');
  if (container) container.appendChild(drop);
  // Close on outside tap
  setTimeout(() => {
    document.addEventListener('touchstart', _hsCloseSpeciesDropOutside, { once: true, passive: true });
  }, 50);
}

function _hsCloseSpeciesDropOutside(e) {
  const drop = document.getElementById('hsSpeciesDrop');
  const btn  = document.getElementById('hsSpeciesBtn');
  if (drop && btn && !drop.contains(e.target) && !btn.contains(e.target)) {
    drop.remove();
    _hsSpeciesBtnClose();
  }
}
function _hsSpeciesBtnClose() {
  const btn = document.getElementById('hsSpeciesBtn');
  if (btn) btn.classList.remove('open');
  const arr = btn && btn.querySelector('.hs-species-arr');
  if (arr) arr.innerHTML = '&#9660;';
}

// ── 3D toggle ──
function hsToggle3D() {
  fullMapToggle3D();
  hsSync3DBtn();
}
function hsSync3DBtn() {
  const btn = document.getElementById('hs3DBtn');
  const lbl = document.getElementById('hs3DBtnLabel');
  if (!btn || !lbl) return;
  const is3D = !!_fullMapTerrain3D;
  lbl.textContent = is3D ? '2D' : '3D';
  btn.classList.toggle('active', is3D);
}

// ── Zone pill ──
function fullMapMobileShowZonePill(label, species) {
  if (!fullMapMobileIsNarrow()) return;
  const pill = document.getElementById('hsZonePill');
  const name = document.getElementById('hsZonePillName');
  const sub  = document.getElementById('hsZonePillSub');
  if (!pill || !name) return;
  name.textContent = label || '';
  if (sub) sub.textContent = species || '';
  pill.classList.add('visible');
}
function fullMapMobileHideZonePill() {
  const pill = document.getElementById('hsZonePill');
  if (pill) pill.classList.remove('visible');
}

// ── Modal open/close ──
function hsOpenModal(type) {
  if (!fullMapMobileIsNarrow()) return;
  const scrim = document.getElementById('hsModalScrim');
  if (!scrim) return;

  // Mark active rail button
  document.querySelectorAll('.hs-rail-btn').forEach(b => b.classList.remove('active'));
  const map = { layers: 'hsRailLayers', search: 'hsRailSearch', leh: 'hsRailLEH' };
  if (map[type]) { const b = document.getElementById(map[type]); if (b) b.classList.add('active'); }

  scrim.innerHTML = '';
  const modal = document.createElement('div');
  modal.className = 'hs-modal';
  modal.id = 'hsModal';
  modal.addEventListener('click', e => e.stopPropagation());

  if (type === 'layers')  modal.innerHTML = _hsLayersHTML();
  if (type === 'search')  { modal.innerHTML = _hsSearchHTML(); }
  if (type === 'leh')     modal.innerHTML = _hsLEHHTML();

  scrim.appendChild(modal);
  scrim.classList.add('visible');

  if (type === 'search') {
    setTimeout(() => { const inp = document.getElementById('hsSearchInput'); if (inp) inp.focus(); }, 80);
  }
}

function hsCloseModal() {
  const scrim = document.getElementById('hsModalScrim');
  if (scrim) { scrim.classList.remove('visible'); scrim.innerHTML = ''; }
  document.querySelectorAll('.hs-rail-btn').forEach(b => b.classList.remove('active'));
  _hsSyncCardsBtn();
}

// ── Layers modal HTML ──
function _hsLayersHTML() {
  const s = _fullMapStyle || 'streets';
  const is3D = !!_fullMapTerrain3D;
  const opacity = typeof _fullMapWMUOpacity !== 'undefined' ? Math.round((1 - _fullMapWMUOpacity) * 100) : 75;
  const btn = (label, cls, active, onclick) =>
    `<button type="button" class="hs-modal-choice ${cls}${active?' active':''}" onclick="${onclick}">${label}</button>`;
  return `
    <div class="hs-modal-head">
      <span class="hs-modal-title">Map layers</span>
      <button type="button" class="hs-modal-close" onclick="hsCloseModal()">&#10005;</button>
    </div>
    <div class="hs-modal-section-label">Map type</div>
    <div class="hs-modal-seg3">
      ${btn('Streets','map-type',s==='streets',"hsSetTile('streets')")}
      ${btn('Satellite','map-type',s==='satellite',"hsSetTile('satellite')")}
      ${btn('Topo','map-type',s==='topo',"hsSetTile('topo')")}
    </div>
    <div class="hs-modal-section-label">Mode</div>
    <div class="hs-modal-seg2">
      ${btn('2D','mode',!is3D,"hsSet3D(false)")}
      ${btn('3D','mode',is3D,"hsSet3D(true)")}
    </div>
    <div class="hs-modal-section-label">Overlay opacity</div>
    <div class="hs-modal-slider-row">
      <input type="range" min="0" max="100" step="1" value="${opacity}" oninput="hsSetOpacity(this.value)">
      <span class="hs-modal-slider-val" id="hsOpacityVal">${opacity}%</span>
    </div>
    <div class="hs-modal-note">Lower opacity keeps terrain visible while WMU outlines stay readable.</div>
  `;
}

function hsSetTile(type) {
  fullMapSetTile(type);
  const modal = document.getElementById('hsModal');
  if (modal) modal.innerHTML = _hsLayersHTML();
}
function hsSet3D(on) {
  if (!!_fullMapTerrain3D !== on) fullMapToggle3D();
  hsSync3DBtn();
  const modal = document.getElementById('hsModal');
  if (modal) modal.innerHTML = _hsLayersHTML();
}
function hsSetOpacity(val) {
  const v = document.getElementById('hsOpacityVal');
  if (v) v.textContent = Math.round(val) + '%';
  if (typeof fullMapSetLEHOpacity === 'function') fullMapSetLEHOpacity(1 - val / 100);
}

// ── Search modal HTML ──
function _hsSearchHTML() {
  return `
    <div class="hs-modal-head">
      <span class="hs-modal-title">Search</span>
      <button type="button" class="hs-modal-close" onclick="hsCloseModal()">&#10005;</button>
    </div>
    <div class="hs-search-input-wrap">
      <span class="hs-search-icon">&#8981;</span>
      <input class="hs-search-input" id="hsSearchInput" type="text"
        placeholder="City, WMU, or coordinates\u2026"
        autocomplete="off"
        oninput="hsHandleSearch(this.value)">
    </div>
    <div id="hsSearchResults"></div>
  `;
}

function hsHandleSearch(val) {
  // Reuse existing fullMapMobileHandleSearch logic, adapted to new result container
  const box = document.getElementById('hsSearchResults');
  if (!box) return;
  const query = String(val || '').trim();
  const q = query.toLowerCase();
  if (!q) { box.innerHTML = ''; return; }

  const out = [];
  const coord = typeof _searchParseCoords === 'function' ? _searchParseCoords(query) : null;
  if (coord) out.push({ label: typeof _searchCoordLabel === 'function' ? _searchCoordLabel(coord) : query, sub: 'Coordinates', badge: 'city', action: () => { if (typeof _searchFlyToCoords === 'function') _searchFlyToCoords(coord, 12); } });

  if (fullMapProvince === 'BC') {
    const geojson = (typeof bcWmuGeoJSON !== 'undefined' && bcWmuGeoJSON) || (typeof BC_WMU_GEOJSON !== 'undefined' && BC_WMU_GEOJSON);
    (geojson?.features || []).forEach(feat => {
      const id = feat.properties.wmu_id || '';
      if (id.toLowerCase().includes(q)) out.push({ label: `WMU ${id}`, sub: 'BC Wildlife Unit', badge: 'wmu', action: () => { if (typeof _searchFlyToWMU_BC === 'function') _searchFlyToWMU_BC(id, feat); } });
    });
  } else {
    (typeof AB_WMU_GEOJSON !== 'undefined' ? AB_WMU_GEOJSON : { features: [] })?.features?.forEach(feat => {
      const id = String(feat.properties.WMUNIT_NUM || '');
      const name = feat.properties.WMUNIT_NAM || '';
      if (id.includes(q) || name.toLowerCase().includes(q)) out.push({ label: `WMU ${id}`, sub: name || 'Alberta WMU', badge: 'wmu', action: () => { if (typeof _searchFlyToWMU_AB === 'function') _searchFlyToWMU_AB(id, feat); } });
    });
  }

  window._hsSearchRows = out.slice(0, 5);
  _hsRenderSearchResults(window._hsSearchRows);

  // Geocode via Mapbox
  const token = typeof MAPBOX_TOKEN !== 'undefined' ? MAPBOX_TOKEN : '';
  if (!token) return;
  if (window._hsGeoCtrl) { try { window._hsGeoCtrl.abort(); } catch(e) {} }
  window._hsGeoCtrl = new AbortController();
  const bbox = fullMapProvince === 'BC' ? '-139.1,48.3,-114.0,60.1' : '-120.0,49.0,-110.0,60.0';
  fetch(`https://api.mapbox.com/geocoding/v5/mapbox.places/${encodeURIComponent(query)}.json?access_token=${token}&bbox=${bbox}&types=place,locality,neighborhood&limit=4&country=CA`, { signal: window._hsGeoCtrl.signal })
    .then(r => r.json())
    .then(data => {
      const cityRows = (data.features || []).map(f => ({ label: f.text || f.place_name, sub: f.place_name, badge: 'city', action: () => { if (typeof _searchFlyToCoords === 'function') _searchFlyToCoords(f.center, 10); } }));
      const rows = [...(window._hsSearchRows || []), ...cityRows].slice(0, 8);
      window._hsSearchRows = rows;
      _hsRenderSearchResults(rows);
    })
    .catch(() => {});
}

function _hsRenderSearchResults(rows) {
  const box = document.getElementById('hsSearchResults');
  if (!box) return;
  box.innerHTML = rows.length
    ? rows.map((r, i) => `
        <div class="hs-search-result" onclick="hsPickSearch(${i})">
          <div>
            <div class="hs-search-result-name">${r.label}</div>
            <div class="hs-search-result-sub">${r.sub}</div>
          </div>
          <span class="hs-search-badge ${r.badge}">${r.badge === 'wmu' ? 'WMU' : 'City'}</span>
        </div>`).join('')
    : '';
}

function hsPickSearch(i) {
  const row = (window._hsSearchRows || [])[i];
  if (!row) return;
  row.action();
  hsCloseModal();
}

// ── LEH modal HTML ──
function _hsLEHHTML() {
  if (fullMapProvince !== 'BC') {
    return `<div class="hs-modal-head"><span class="hs-modal-title">LEH zones</span><button type="button" class="hs-modal-close" onclick="hsCloseModal()">&#10005;</button></div><div class="hs-modal-note" style="border-color:rgba(240,180,41,.2);background:rgba(240,180,41,.06);color:#7a6030">LEH zone overlays are only available for British Columbia right now.</div>`;
  }
  if (!fullMapSelRegions || !fullMapSelRegions.size) {
    return `<div class="hs-modal-head"><span class="hs-modal-title">LEH zones</span><button type="button" class="hs-modal-close" onclick="hsCloseModal()">&#10005;</button></div><div class="hs-modal-note" style="border-color:rgba(240,180,41,.2);background:rgba(240,180,41,.06);color:#7a6030">Tap a WMU on the map first, then choose a species to show LEH zones.</div>`;
  }
  const species = typeof _lehSpeciesAvailableFromDraws === 'function' ? _lehSpeciesAvailableFromDraws([...fullMapSelRegions]) : [];
  const opts = ['<option value="">Select species</option>', ...species.map(sp => {
    const val = typeof _lehNormalizeSpecies === 'function' ? _lehNormalizeSpecies(sp) : sp;
    return `<option value="${val}"${_fullMapLEHSpecies === val ? ' selected' : ''}>${sp}</option>`;
  })].join('');
  return `
    <div class="hs-modal-head">
      <span class="hs-modal-title">LEH zones</span>
      <button type="button" class="hs-modal-close" onclick="hsCloseModal()">&#10005;</button>
    </div>
    <div class="hs-modal-section-label">Species</div>
    <select class="hs-leh-select" onchange="hsSetLEHSpecies(this.value)">${opts}</select>
    <div class="hs-modal-note">LEH zones appear on the map once a species is selected.</div>
  `;
}

function hsSetLEHSpecies(val) {
  if (typeof fullMapSetLEHSpecies === 'function') fullMapSetLEHSpecies(val);
  const modal = document.getElementById('hsModal');
  if (modal) modal.innerHTML = _hsLEHHTML();
  const railBtn = document.getElementById('hsRailLEH');
  if (railBtn) railBtn.classList.toggle('active', !!val);
}

// ── Cards drawer ──
function hsCardsToggle() {
  if (!fullMapMobileIsNarrow()) return;
  const drawer = document.getElementById('fullMapResultsDrawer');
  const body   = document.querySelector('.fullmap-body');
  const cluster = document.getElementById('hsBrCluster');
  if (!drawer) { hsOpenModal('leh'); return; }

  if (drawer.style.display === 'none' || !drawer.style.display) {
    // Open: show drawer, reflow map, hide zoom cluster
    fullMapShowResults && fullMapShowResults();
    drawer.style.display = '';
    if (body) body.classList.add('drawer-open');
    if (cluster) cluster.classList.add('drawer-open');
    // Pulse the handle once
    const titleRow = drawer.querySelector('.fullmap-results-title-row');
    if (titleRow) { titleRow.classList.add('pulse'); setTimeout(() => titleRow.classList.remove('pulse'), 1400); }
  } else {
    // Close
    drawer.style.display = 'none';
    if (body) body.classList.remove('drawer-open');
    if (cluster) { cluster.classList.remove('drawer-open'); }
  }
  setTimeout(() => fullMapInstance && fullMapInstance.resize(), 60);
  _hsSyncCardsBtn();
}

// Swipe-up on zone pill opens cards
let _hsSwipeStartY = 0;
function _hsDrawerSwipeStart(e) {
  _hsSwipeStartY = e.touches[0].clientY;
  document.addEventListener('touchend', _hsDrawerSwipeEnd, { once: true, passive: true });
}
function _hsDrawerSwipeEnd(e) {
  const dy = _hsSwipeStartY - e.changedTouches[0].clientY;
  if (dy > 30) hsCardsToggle();
}

function _hsSyncCardsBtn() {
  const btn    = document.getElementById('hsRailCards');
  const drawer = document.getElementById('fullMapResultsDrawer');
  if (!btn) return;
  const open = drawer && drawer.style.display !== 'none' && drawer.style.display !== '';
  btn.classList.toggle('active', open);
}

// ── Public API — called by existing maps.js code ──
function fullMapMobileRefresh() {
  hsSync3DBtn();
  _hsSyncCardsBtn();
  if (fullMapMobileIsNarrow()) setTimeout(() => fullMapInstance && fullMapInstance.resize(), 60);
}

// Keep old fmMobileZonePill calls working (called from WMU click handlers)
function fullMapMobileUpdateStatus() { /* replaced by zone pill */ }
function fullMapMobileSyncToolState() { _hsSyncCardsBtn(); hsSync3DBtn(); }

// ── Init: called after map is ready ──
function hsRailBootstrap() {
  if (!fullMapMobileIsNarrow()) return;
  hsRailInit();
  // Sync species button text with current select value
  const sel = document.getElementById('fullMapSpeciesSelect');
  const btnText = document.getElementById('hsSpeciesBtnText');
  if (sel && btnText) btnText.textContent = sel.options[sel.selectedIndex]?.text || 'All species';
  // Keep in sync when province/species changes
  if (sel) sel.addEventListener('change', () => {
    const t = document.getElementById('hsSpeciesBtnText');
    if (t) t.textContent = sel.options[sel.selectedIndex]?.text || 'All species';
  });
}

window.addEventListener('resize', () => fullMapMobileRefresh());


// ── MAIN MAP V3 floating control helpers ─────────────────────
function fullMapZoomIn() {
  if (fullMapInstance) fullMapInstance.zoomIn({ duration: 250 });
}
function fullMapZoomOut() {
  if (fullMapInstance) fullMapInstance.zoomOut({ duration: 250 });
}
function fullMapResetNorth() {
  if (!fullMapInstance) return;
  fullMapInstance.easeTo({ bearing: 0, pitch: _fullMapTerrain3D ? 58 : 0, duration: 500 });
}
function fullMapOpenBasemapPanel() {
  const panel = document.getElementById('fullMapBasemapPanel');
  if (!panel) return;
  panel.style.display = panel.style.display === 'none' || !panel.style.display ? 'block' : 'none';
  fullMapSyncBasemapPanel();
}
function fullMapCloseBasemapPanel() {
  const panel = document.getElementById('fullMapBasemapPanel');
  if (panel) panel.style.display = 'none';
}
function fullMapSet3D(on) {
  const want = !!on;
  if (_fullMapTerrain3D !== want) fullMapToggle3D();
  else fullMapSyncBasemapPanel();
}
function fullMapSyncBasemapPanel() {
  ['streets','satellite','topo'].forEach(t => {
    const btn = document.getElementById('fullMapTile_' + t);
    if (btn) btn.classList.toggle('active', t === _fullMapStyle);
  });
  const b2 = document.getElementById('fullMap2DPanelBtn');
  const b3 = document.getElementById('fullMap3DPanelBtn');
  const mb2 = document.getElementById('fullMapMap2DBtn');
  const mb3 = document.getElementById('fullMapMap3DBtn');
  if (b2) b2.classList.toggle('active', !_fullMapTerrain3D);
  if (b3) b3.classList.toggle('active', _fullMapTerrain3D);
  if (mb2) mb2.classList.toggle('active', !_fullMapTerrain3D);
  if (mb3) mb3.classList.toggle('active', _fullMapTerrain3D);
}

// Keep the custom basemap panel in sync whenever existing controls change state.
(function fullMapV3SyncHooks(){
  const oldTile = window.fullMapSetTile || fullMapSetTile;
  if (oldTile && !oldTile._v3Wrapped) {
    const wrapped = function(type) {
      const result = oldTile.apply(this, arguments);
      setTimeout(fullMapSyncBasemapPanel, 0);
      return result;
    };
    wrapped._v3Wrapped = true;
    window.fullMapSetTile = wrapped;
    fullMapSetTile = wrapped;
  }
  const old3D = window.fullMapToggle3D || fullMapToggle3D;
  if (old3D && !old3D._v3Wrapped) {
    const wrapped3D = function() {
      const result = old3D.apply(this, arguments);
      setTimeout(fullMapSyncBasemapPanel, 0);
      return result;
    };
    wrapped3D._v3Wrapped = true;
    window.fullMapToggle3D = wrapped3D;
    fullMapToggle3D = wrapped3D;
  }
})();

// Main Map V6.9 — preserve camera on basemap change. Do not reset selected WMU/species/view.
(function(){
  if (typeof fullMapSetTile !== 'function') return;
  const patched = function(type){
    if (!_MB_STYLES[type] || !fullMapInstance) return;
    _fullMapStyle = type;
    try { _syncTileButtons(); } catch(e) {}
    try { fullMapMobileRefresh(); } catch(e) {}
    const camera = {
      center: fullMapInstance.getCenter(),
      zoom: fullMapInstance.getZoom(),
      bearing: fullMapInstance.getBearing(),
      pitch: fullMapInstance.getPitch()
    };
    const was3d = !!_fullMapTerrain3D;
    fullMapInstance.setStyle(_MB_STYLES[type]);
    fullMapInstance.once('style.load', () => {
      try { _reAddWMULayers(); } catch(e) {}
      try { if (_fullMapLEHVisible) _reAddLEHLayer(); } catch(e) {}
      try { fullMapInstance.jumpTo(camera); } catch(e) {}
      try {
        if (was3d) _applyTerrain(true);
        else { fullMapInstance.setTerrain(null); if (fullMapInstance.getLayer('sky')) fullMapInstance.removeLayer('sky'); }
      } catch(e) {}
      try { fullMapSyncBasemapPanel(); } catch(e) {}
    });
  };
  window.fullMapSetTile = patched;
  try { fullMapSetTile = patched; } catch(e) {}
})();


// V7.8 Map tab return context wrappers for draw detail
window.openBCDrawDetailFromMap = function(code, mu) {
  window.__drawDetailReturnPage = 'map';
  window.__drawDetailReturnState = { province: fullMapProvince, species: fullMapSelectedSpecies, wmus: [...fullMapSelRegions] };
  if (typeof openDrawDetailByKey === 'function') openDrawDetailByKey(code, mu);
};
window.openABDrawDetailFromMap = function(draw, wmu) {
  window.__drawDetailReturnPage = 'map';
  window.__drawDetailReturnState = { province: fullMapProvince, species: fullMapSelectedSpecies, wmus: [...fullMapSelRegions] };
  if (typeof openABDrawDetailByKey === 'function') openABDrawDetailByKey(draw, wmu);
};

// V8.4 — mobile 3D toggle sync + default 2D safety
(function(){
  function syncSingle3DButton(){
    try {
      const btn = document.getElementById('fullMapMap3DToggleBtn');
      if (btn) {
        btn.classList.toggle('active', !!_fullMapTerrain3D);
        btn.textContent = _fullMapTerrain3D ? '2D' : '3D';
        btn.setAttribute('aria-label', _fullMapTerrain3D ? 'Switch to 2D map' : 'Switch to 3D terrain');
      }
      const old2 = document.getElementById('fullMapMap2DBtn');
      const old3 = document.getElementById('fullMapMap3DBtn');
      if (old2) old2.classList.toggle('active', !_fullMapTerrain3D);
      if (old3) old3.classList.toggle('active', _fullMapTerrain3D);
    } catch(e) {}
  }
  window.fullMapSyncSingle3DButton = syncSingle3DButton;

  const prevSync = window.fullMapSyncBasemapPanel || (typeof fullMapSyncBasemapPanel === 'function' ? fullMapSyncBasemapPanel : null);
  if (prevSync && !prevSync._v84Single3D) {
    const wrappedSync = function(){
      const r = prevSync.apply(this, arguments);
      syncSingle3DButton();
      return r;
    };
    wrappedSync._v84Single3D = true;
    window.fullMapSyncBasemapPanel = wrappedSync;
    try { fullMapSyncBasemapPanel = wrappedSync; } catch(e) {}
  }

  const prevToggle = window.fullMapToggle3D || (typeof fullMapToggle3D === 'function' ? fullMapToggle3D : null);
  if (prevToggle && !prevToggle._v84Single3D) {
    const wrappedToggle = function(){
      const r = prevToggle.apply(this, arguments);
      setTimeout(syncSingle3DButton, 0);
      return r;
    };
    wrappedToggle._v84Single3D = true;
    window.fullMapToggle3D = wrappedToggle;
    try { fullMapToggle3D = wrappedToggle; } catch(e) {}
  }

  const prevSet3D = window.fullMapSet3D || (typeof fullMapSet3D === 'function' ? fullMapSet3D : null);
  if (prevSet3D && !prevSet3D._v84Single3D) {
    const wrappedSet = function(on){
      const r = prevSet3D.apply(this, arguments);
      setTimeout(syncSingle3DButton, 0);
      return r;
    };
    wrappedSet._v84Single3D = true;
    window.fullMapSet3D = wrappedSet;
    try { fullMapSet3D = wrappedSet; } catch(e) {}
  }

  // Mobile should always enter the Map tab flat/2D unless the user presses 3D.
  const prevInit = window.fullMapInit || (typeof fullMapInit === 'function' ? fullMapInit : null);
  if (prevInit && !prevInit._v84Default2D) {
    const wrappedInit = function(){
      if (window.matchMedia && window.matchMedia('(max-width: 820px)').matches) _fullMapTerrain3D = false;
      const r = prevInit.apply(this, arguments);
      setTimeout(syncSingle3DButton, 120);
      return r;
    };
    wrappedInit._v84Default2D = true;
    window.fullMapInit = wrappedInit;
    try { fullMapInit = wrappedInit; } catch(e) {}
  }

  document.addEventListener('DOMContentLoaded', syncSingle3DButton);
  setTimeout(syncSingle3DButton, 400);
})();


(function(){
  if(window.__hsMobileRail)return;
  window.__hsMobileRail=true;
  var $=function(id){return document.getElementById(id);};
  // matchMedia does not force a style/layout flush the way reading innerWidth after DOM writes can.
  var _mobMq=window.matchMedia?matchMedia('(max-width: 768px)'):null;
  var mob=function(){return _mobMq?_mobMq.matches:window.innerWidth<=768;};
  // Speed: map.resize() reallocates the canvas and redraws everything; skip it when the size is unchanged.
  var _lastSz='';
  function resize(){try{var m=window.fullMapInstance;if(!m||!m.resize)return;var c=m.getContainer(),sz=c.clientWidth+'x'+c.clientHeight,cv=m.getCanvas();if(sz===_lastSz&&cv&&Math.abs(cv.clientWidth-c.clientWidth)<2&&Math.abs(cv.clientHeight-c.clientHeight)<2)return;_lastSz=sz;m.resize();}catch(e){}}
  function boot(){
    if(!mob())return;
    var prov=(typeof fullMapProvince!=='undefined')?fullMapProvince:'BC';
    _sp(prov);
    var sel=$('fullMapSpeciesSelect');
    if(sel){_st(sel);if(!sel._hl){sel._hl=1;sel.addEventListener('change',function(){_st(sel);});}}
    _s3();_wd();
    setTimeout(resize,80);setTimeout(resize,300);setTimeout(resize,700);setTimeout(resize,1500);
  }
  function _st(sel){var t=$('hsSpeciesBtnText');if(t)t.textContent=(sel.options[sel.selectedIndex]?sel.options[sel.selectedIndex].text:null)||'All species';}
  function _sp(prov){
    var bc=$('hsTpBC'),ab=$('hsTpAB');if(!bc||!ab)return;
    bc.className=prov==='BC'?'hs-tp-pill hs-tp-active':'hs-tp-pill hs-tp-dim';
    ab.className=prov==='AB'?'hs-tp-pill hs-tp-active':'hs-tp-pill hs-tp-dim';
  }
  var _op=window.fullMapSetProvince;
  window.fullMapSetProvince=function(p){if(_op)_op(p);_sp(p);};
  window.hsToggleSpeciesDrop=function(){
    var d=$('hsSpeciesDrop');if(!d)return;
    if(d.style.display==='block'){d.style.display='none';return;}
    var sel=$('fullMapSpeciesSelect');if(!sel)return;
    var h='';
    Array.from(sel.children).forEach(function(c){
      if(c.tagName==='OPTGROUP'){h+='<div class="hs-species-group">'+c.label+'</div>';Array.from(c.children).forEach(function(o){h+='<div class="hs-species-row'+(o.value===sel.value?' hs-active':'')+'" onclick="hsPick(\''+o.value.replace(/\\/g,'\\\\').replace(/'/g,"\\'")+'\',this)">'+o.text+'</div>';});}
      else{h+='<div class="hs-species-row'+(c.value===sel.value?' hs-active':'')+'" onclick="hsPick(\''+c.value.replace(/\\/g,'\\\\').replace(/'/g,"\\'")+'\',this)">'+c.text+'</div>';}
    });
    d.innerHTML=h;d.style.display='block';
    setTimeout(function(){document.addEventListener('touchstart',function(e){var dd=$('hsSpeciesDrop'),bb=$('hsSpeciesBtn');if(dd&&bb&&!dd.contains(e.target)&&!bb.contains(e.target))dd.style.display='none';},{once:true,passive:true});},50);
  };
  window.hsPick=function(val,row){
    var sel=$('fullMapSpeciesSelect');if(sel){sel.value=val;sel.dispatchEvent(new Event('change',{bubbles:true}));}
    var t=$('hsSpeciesBtnText');if(t)t.textContent=row.textContent||'All species';
    var d=$('hsSpeciesDrop');if(d)d.style.display='none';
  };
  window.fullMapMobileShowZonePill=function(name,sub){
    if(!mob())return;
    var pill=$('hsZonePill'),nm=$('hsZonePillName'),dv=$('hsZonePillDiv'),sb=$('hsZonePillSub');
    if(!pill||!nm)return;
    pill.classList.remove('hs-hiding');nm.textContent=name||'';
    if(sub){if(dv)dv.style.display='';if(sb)sb.textContent=sub;}
    else{if(dv)dv.style.display='none';if(sb)sb.textContent='';}
    pill.style.display='flex';
  };
  window.fullMapMobileHideZonePill=function(){
    var pill=$('hsZonePill');if(!pill||pill.style.display==='none')return;
    pill.classList.add('hs-hiding');setTimeout(function(){pill.style.display='none';pill.classList.remove('hs-hiding');},160);
  };
  window.fullMapMobileUpdateStatus=function(){};
  window.fullMapMobileSyncToolState=function(){_s3();_sc();};
  window.fullMapMobileRefresh=function(){if(mob()){_s3();_sc();resize();}};
  window.hsToggle3D=function(){if(typeof fullMapToggle3D==='function')fullMapToggle3D();_s3();};
  function _s3(){
    var btn=$('hs3DBtn'),lbl=$('hs3DLabel');if(!btn||!lbl)return;
    var is=!!(typeof _fullMapTerrain3D!=='undefined'&&_fullMapTerrain3D);
    lbl.textContent=is?'2D':'3D';btn.classList.toggle('hs-active',is);
  }
  window.hsOpenModal=function(type){
    if(!mob())return;
    var sc=$('hsScrim'),mo=$('hsModal');if(!sc||!mo)return;
    ['hsRbLayers','hsRbSearch','hsRbCards','hsRbLEH'].forEach(function(id){var b=$(id);if(b)b.classList.remove('hs-active');});
    var map={layers:'hsRbLayers',search:'hsRbSearch',leh:'hsRbLEH'};
    if(map[type]){var b=$(map[type]);if(b)b.classList.add('hs-active');}
    if(type==='layers')mo.innerHTML=_lh();
    if(type==='search')mo.innerHTML=_sh();
    if(type==='leh')mo.innerHTML=_eh();
    sc.classList.add('hs-open');sc.style.cssText='display:flex!important';
    if(type==='search')setTimeout(function(){var i=$('hsSearchInput');if(i)i.focus();},80);
  };
  (function(){function f(){var s=document.getElementById('hsScrim');if(s&&!s.classList.contains('hs-open'))s.style.cssText='display:none!important';}f();setTimeout(f,300);setTimeout(f,1000);document.addEventListener('DOMContentLoaded',f);})();
  window.hsCloseModal=function(){
    var sc=$('hsScrim');if(sc){sc.classList.remove('hs-open');sc.style.cssText='display:none!important';}
    ['hsRbLayers','hsRbSearch','hsRbLEH'].forEach(function(id){var b=$(id);if(b)b.classList.remove('hs-active');});
  };
  function _lh(){
    return '<div class="hs-mh"><span class="hs-mt">Map style</span><button type="button" class="hs-mx" onclick="hsCloseModal()" aria-label="Close map style">×</button></div>'+window.HSMapStylePicker.markup('leh');
  }

  window.hsSetTile=function(t){if(typeof fullMapSetTile==='function')fullMapSetTile(t);var m=$('hsModal');if(m)m.innerHTML=_lh();};
  window.hsSet3D=function(on){var cur=!!(typeof _fullMapTerrain3D!=='undefined'&&_fullMapTerrain3D);if(cur!==on&&typeof fullMapToggle3D==='function')fullMapToggle3D();_s3();var m=$('hsModal');if(m)m.innerHTML=_lh();};
  function _sh(){
    return '<div class="hs-mh"><span class="hs-mt">Search</span><button type="button" class="hs-mx" onclick="hsCloseModal()">&#10005;</button></div>'
      +'<div class="hs-sinwrap"><span class="hs-sico">&#8981;</span><input class="hs-sinput" id="hsSearchInput" type="text" placeholder="City, WMU, or coordinates\u2026" autocomplete="off" oninput="hsSearch(this.value)"></div>'
      +'<div id="hsSearchResults"></div>';
  }
  window.hsSearch=function(val){
    var box=$('hsSearchResults');if(!box)return;
    var q=(val||'').trim().toLowerCase();if(!q){box.innerHTML='';return;}
    var rows=[];
    try{var geo=window.bcWmuGeoJSON||window.BC_WMU_GEOJSON;(geo&&geo.features||[]).forEach(function(f){var id=f.properties.wmu_id||'';if(id.toLowerCase().indexOf(q)>=0)rows.push({label:'WMU '+id,sub:'BC Wildlife Unit',badge:'hs-badge-wmu',fly:function(){try{if(typeof _searchFlyToWMU_BC==='function')_searchFlyToWMU_BC(id,f);}catch(e){}}});});}catch(e){}
    window._hsRows=rows.slice(0,5);_rr(window._hsRows);
    var tok=typeof MAPBOX_TOKEN!=='undefined'?MAPBOX_TOKEN:'';if(!tok)return;
    if(window._hsGC){try{window._hsGC.abort();}catch(e){}}window._hsGC=new AbortController();
    var bbox=(typeof fullMapProvince!=='undefined'&&fullMapProvince==='AB')?'-120,49,-110,60':'-139,48,-114,60';
    fetch('https://api.mapbox.com/geocoding/v5/mapbox.places/'+encodeURIComponent(val)+'.json?access_token='+tok+'&bbox='+bbox+'&types=place,locality&limit=3&country=CA',{signal:window._hsGC.signal})
      .then(function(r){return r.json();}).then(function(d){var cr=(d.features||[]).map(function(f){return{label:f.text||f.place_name,sub:f.place_name,badge:'hs-badge-city',fly:function(){try{if(typeof _searchFlyToCoords==='function')_searchFlyToCoords(f.center,10);}catch(e){}}};});var all=(window._hsRows||[]).concat(cr).slice(0,8);window._hsRows=all;_rr(all);}).catch(function(){});
  };
  function _rr(rows){var box=$('hsSearchResults');if(!box)return;box.innerHTML=rows.map(function(r,i){return '<div class="hs-sres" onclick="hsPickSearch('+i+'"><div><div class="hs-sres-name">'+r.label+'</div><div class="hs-sres-sub">'+r.sub+'</div></div><span class="hs-badge '+r.badge+'">'+(r.badge==='hs-badge-wmu'?'WMU':'City')+'</span></div>';}).join('');}
  window.hsPickSearch=function(i){var r=(window._hsRows||[])[i];if(r){r.fly();hsCloseModal();}};
  function _eh(){
    if(typeof fullMapProvince==='undefined'||fullMapProvince!=='BC')return '<div class="hs-mh"><span class="hs-mt">LEH zones</span><button type="button" class="hs-mx" onclick="hsCloseModal()">&#10005;</button></div><div class="hs-mnote hs-mnote-amber">LEH zones are only available for British Columbia.</div>';
    return '<div class="hs-mh"><span class="hs-mt">LEH zones</span><button type="button" class="hs-mx" onclick="hsCloseModal()">&#10005;</button></div>'
      +'<div class="hs-ml">Species</div><select class="hs-msel" onchange="if(typeof fullMapSetLEHSpecies===\'function\')fullMapSetLEHSpecies(this.value)"><option value="">Select species</option><option>Moose</option><option>Mule Deer</option><option>Elk</option><option>Sheep</option><option>Goat</option></select>'
      +'<div class="hs-mnote">LEH zones appear once a species is selected.</div>';
  }
  window.hsCardsToggle=function(){
    if(!mob())return;
    var drawer=$('fullMapResultsDrawer'),body=$('fullMapBody'),cluster=$('hsBrCluster'),btn=$('hsRbCards');
    if(!drawer)return;
    if(fullMapProvince==='BC'&&!fullMapResearchRegion&&!fullMapSelRegions.size){fullMapHideResults();return;}
    var open=drawer.classList.contains('hs-drawer-open');
    if(open){drawer.classList.remove('hs-drawer-open');if(body)body.classList.remove('hs-drawer-open');if(cluster)cluster.classList.remove('hs-hidden');if(btn)btn.classList.remove('hs-active');}
    else{if(typeof fullMapShowResults==='function')fullMapShowResults();drawer.classList.add('hs-drawer-open');if(body)body.classList.add('hs-drawer-open');if(cluster)cluster.classList.add('hs-hidden');if(btn)btn.classList.add('hs-active');setTimeout(resize,80);}
  };
  function _sc(){var drawer=$('fullMapResultsDrawer'),btn=$('hsRbCards');if(!btn)return;btn.classList.toggle('hs-active',!!(drawer&&drawer.classList.contains('hs-drawer-open')));}
  function _wd(){var d=$('fullMapResultsDrawer');if(!d||d._hw)return;d._hw=1;new MutationObserver(function(){_sc();}).observe(d,{attributes:true,attributeFilter:['class']});}
  setTimeout(boot,200);setTimeout(boot,700);
  window.addEventListener('resize',function(){if(mob()){boot();resize();}});
  document.addEventListener('visibilitychange',function(){if(!document.hidden&&mob()){setTimeout(boot,150);setTimeout(resize,300);}});
})();
