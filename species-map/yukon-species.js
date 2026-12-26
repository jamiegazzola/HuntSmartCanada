// Yukon species layers for the Species Map (installed by scripts/install-yukon-species.cjs).
// Data: Government of Yukon Wildlife Key Areas (big game) and caribou herd ranges, Open Government Licence - Yukon,
// built by scripts/build-yt-species.py. Key areas are where animals are known to concentrate for winter, birthing, rut,
// mineral licks or migration. They are not a full range map or animal density, and much of Yukon is unsurveyed.
(function () {
  'use strict';
  const BASE = 'data/yukon/';
  const LICENCE = 'https://open.yukon.ca/data/open-government-licence-yukon';
  const WKA = 'https://map-data.service.yukon.ca/GeoYukon/Biological/Wildlife_Key_Areas_250k/';
  const HERDS = 'https://map-data.service.yukon.ca/GeoYukon/Biological/Caribou_Herd_Ranges_250k';
  const LIST = [
    { key: 'sheep', label: 'Thinhorn Sheep (key areas)', name: 'thinhorn sheep', birth: 'Lambing', cov: 's' },
    { key: 'caribou', label: 'Caribou (key areas)', name: 'caribou', birth: 'Calving', cov: 'c' },
    { key: 'caribou_herds', label: 'Caribou herd ranges', herds: true },
    { key: 'moose', label: 'Moose (key areas)', name: 'moose', birth: 'Calving', cov: 'm' },
    { key: 'goat', label: 'Mountain Goat (key areas)', name: 'mountain goat', birth: 'Kidding' },
    { key: 'grizzly', label: 'Grizzly Bear (key areas)', name: 'grizzly bear' },
    { key: 'elk', label: 'Elk (key areas)', name: 'elk' },
    { key: 'deer', label: 'Mule Deer (key areas)', name: 'mule deer' },
    { key: 'bison', label: 'Wood Bison (key areas)', name: 'wood bison' },
    { key: 'blackbear', label: 'Black Bear (key areas)', name: 'black bear' },
  ];
  const COLOR = { winter: '#5b8def', range: '#3bb7a8', birth: '#e06c9f', rut: '#e8913a', lick: '#e3c84a', migration: '#a37be0', all: '#6fbf73', other: '#9aa5a0' };
  const ORDER = ['winter', 'range', 'birth', 'rut', 'lick', 'migration', 'all', 'other'];
  const LABEL = { winter: 'Winter range', range: 'Seasonal range', birth: 'Birthing', rut: 'Rut', lick: 'Mineral lick (general area)', migration: 'Migration corridor', all: 'Year-round use', other: 'Other (staging, moult, insect relief)' };
  const SEASON = { winter: 'winter', spring: 'spring', summer: 'summer', fall: 'fall', year: 'year-round', unknown: 'season not recorded' };
  const HERD_COLOR = { 'Northern Mountain': '#f2e6c4', 'Large Migratory': '#ffb46b', Boreal: '#9fd6a4' };
  // Mapped key-area coverage (scripts/build-yt-coverage.py): share of each 10 km cell inside mapped key areas, licks excluded.
  // BC's distribution palette; it is coverage of mapped areas, not animal numbers. Blank cells have no mapped key area.
  const COV_COLORS = ['#3f9646', '#f4d03f', '#d73027'], COV_BANDS = ['Under 25%', '25–60%', '60–100%'];
  const SEASONS = [['', 'All'], ['winter', 'Winter'], ['spring', 'Spring'], ['summer', 'Summer'], ['fall', 'Fall']];
  const SI = { '': 0, winter: 1, spring: 2, summer: 3, fall: 4 };
  const PRIORITY = ['birth', 'rut', 'migration', 'winter', 'range', 'all', 'other', 'lick'];
  const band = v => v >= 60 ? 2 : v >= 25 ? 1 : 0;
  const cache = {};
  let info = null, legend = null, showLicks = false, current = null, view = 'cov', season = '', zoomHook = null, drawSeq = 0;
  (function css() {
    const st = document.createElement('style');
    st.textContent = '#yt-species-legend.yt-cov:not([hidden]){max-height:min(46dvh,330px)!important}' +
      '.yt-chips{display:flex;flex-wrap:wrap;gap:4px;margin:4px 0 6px}.yt-chips button{font:inherit;font-size:11px;font-weight:600;min-height:28px;padding:3px 8px;border-radius:6px;border:1px solid #405347;background:rgba(0,0,0,.15);color:#c9d6cf;cursor:pointer}' +
      '.yt-chips button[aria-pressed=true]{background:#2f5a3c;border-color:#74b888;color:#eaf6ec}' +
      '@media(max-width:768px){#yt-species-legend.yt-cov:not([hidden]){max-height:min(34dvh,240px)!important}.yt-chips button{min-height:30px;font-size:10.5px;padding:3px 7px}}';
    document.head.appendChild(st);
  })();
  // the use shown for an area in the active season (same priority as the Hunt Map); '' when the area is not used then
  const useFor = f => {
    const pairs = String(f.getProperty('pairs') || '').split(',').filter(Boolean).map(x => x.split(':'));
    const us = new Set(pairs.filter(([, se]) => !season || se === season || se === 'year').map(([u]) => u));
    return PRIORITY.find(u => us.has(u)) || '';
  };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const useLabel = (u, item) => u === 'birth' && item.birth ? item.birth : LABEL[u];

  async function load(file, signal) {
    if (!cache[file]) cache[file] = fetch(BASE + file, { signal }).then(r => { if (!r.ok) throw new Error('Yukon layer could not load.'); return r.json(); })
      .catch(e => { delete cache[file]; throw e; });
    return cache[file];
  }
  // On-map key in BC's legend style (bottom right); the full note and source sit in the Settings panel like BC's.
  function setLegend(html, title, warn, note, chips) {
    if (!legend) {
      legend = document.createElement('div'); legend.id = 'yt-species-legend'; legend.className = 'hs-bear-legend hs-modern-legend yt-species-legend'; legend.setAttribute('aria-label', 'Yukon map key'); document.body.appendChild(legend);
      legend.addEventListener('change', e => { if (e.target.matches('[data-yt-licks]') && current) { showLicks = e.target.checked; current.style(); current.key(); } });
      legend.addEventListener('click', e => {
        const b = e.target.closest('[data-yt-view],[data-yt-season]');
        if (!b || !current) return;
        if (b.dataset.ytView) view = b.dataset.ytView; else season = b.dataset.ytSeason;
        if (info) info.close(); current.style(); current.key();
      });
    }
    legend.innerHTML = html ? '<strong>' + esc(title || '') + '</strong>' + (chips || '') + '<div class="hs-modern-legend-items">' + html + '</div>' +
      (warn ? '<div class="yt-lick-warn">' + esc(warn) + '</div>' : '') + '<div class="hs-modern-legend-note">' + (note || 'Key areas only, not full range. Tap an area for details.') + '</div>' : '';
    legend.hidden = !html;
    legend.classList.toggle('yt-cov', !!chips);
  }
  function popup(map, latLng, html) {
    if (!info) info = new google.maps.InfoWindow();
    info.setContent('<div class="yt-species-pop">' + html + '</div>'); info.setPosition(latLng); info.open({ map });
  }
  function credit(title, url) {
    const src = document.getElementById('layer-source');
    src.hidden = false; src.href = url; src.textContent = title;
    const lic = document.getElementById('layer-license');
    lic.href = LICENCE; lic.textContent = 'Open Government Licence – Yukon';
    document.getElementById('layer-attribution').hidden = false;
  }

  // Draws one Yukon item; returns the Data layer (the app removes it on the next render).
  async function draw(item, makeDataLayer, map, signal) {
    const note = document.getElementById('layer-note'), text = document.getElementById('layer-note-text');
    note.hidden = false;
    if (info) info.close();
    if (zoomHook) { google.maps.event.removeListener(zoomHook); zoomHook = null; }
    // a quicker later pick wins: an earlier draw that finishes last returns an empty layer and leaves the legend alone
    const seq = ++drawSeq;
    if (item.herds) {
      text.textContent = 'Yukon: loading caribou herd ranges…';
      const fc = await load('caribou-herds.json', signal);
      if (seq !== drawSeq) return makeDataLayer();
      const layer = makeDataLayer();
      layer.addGeoJson(fc);
      layer.setStyle(f => ({ fillColor: HERD_COLOR[f.getProperty('cls')] || '#f2e6c4', fillOpacity: .12, strokeColor: HERD_COLOR[f.getProperty('cls')] || '#f2e6c4', strokeOpacity: .95, strokeWeight: 1.6 }));
      layer.addListener('click', e => popup(map, e.latLng, '<b>' + esc(e.feature.getProperty('herd')) + ' herd</b><br>' + esc(e.feature.getProperty('cls')) + ' caribou · ' +
        Number(e.feature.getProperty('km2')).toLocaleString() + ' km²<br><small>Range last updated ' + esc(e.feature.getProperty('year')) + '</small>'));
      current = null;
      text.textContent = 'Yukon caribou herd ranges (30 herds, Government of Yukon). Tap a range for its herd. Ranges overlap and are broad outlines, not density or where caribou are on a given day.';
      credit('Caribou Herd Ranges (GeoYukon)', HERDS);
      setLegend(Object.entries(HERD_COLOR).map(([k, c]) => '<span><i style="border:2px solid ' + c + ';background:transparent"></i>' + esc(k) + '</span>').join(''), 'Yukon caribou herd ranges · 30 herds');
      return layer;
    }
    text.textContent = 'Yukon: loading ' + item.name + ' key areas…';
    const [fc, grid] = await Promise.all([load(item.key + '.json', signal), item.cov ? load('coverage.json', signal).catch(() => null) : null]);
    if (seq !== drawSeq) return makeDataLayer();
    const layer = makeDataLayer();
    layer.addGeoJson(fc);
    if (grid) layer.addGeoJson({ type: 'FeatureCollection', features: grid.features.filter(f => [0, 1, 2, 3, 4].some(i => f.properties[item.cov + i] > 0)) });
    const hasCov = !!grid, covView = () => hasCov && view !== 'areas', prop = () => item.cov + SI[season];
    // Coverage view: grid in BC green / yellow / red; key-area outlines appear from zoom 9 (the grid is no sharper than 10 km).
    // Key-area view: the original polygons by use. Mineral licks (this species' own) only when the legend switch is on.
    const deep = () => map.getZoom() >= 9;
    const style = () => layer.setStyle(f => {
      if (f.getProperty('cell')) {
        const v = f.getProperty(prop()) || 0;
        if (!covView() || !(v > 0)) return { visible: false };
        return { fillColor: COV_COLORS[band(v)], fillOpacity: deep() ? .2 : .62, strokeColor: '#ffffff', strokeOpacity: deep() ? .25 : .32, strokeWeight: .5, zIndex: 1 };
      }
      const u = useFor(f), lick = u === 'lick';
      if (!u || (lick && !showLicks)) return { visible: false };
      if (covView()) return lick ? { fillColor: '#ffffff', fillOpacity: .22, strokeColor: '#ffffff', strokeOpacity: .9, strokeWeight: 1.2, zIndex: 3 }
        : { visible: deep(), fillOpacity: 0, strokeColor: '#eef3ef', strokeOpacity: .75, strokeWeight: 1, zIndex: 2 };
      return { fillColor: COLOR[u] || '#9aa5a0', fillOpacity: .5, strokeColor: COLOR[u] || '#9aa5a0', strokeOpacity: .9, strokeWeight: 1, zIndex: 2 };
    });
    if (hasCov) { let was = deep(); zoomHook = map.addListener('zoom_changed', () => { if (deep() !== was) { was = deep(); style(); } }); }
    style();
    layer.addListener('click', e => {
      if (e.feature.getProperty('cell')) {
        const v = e.feature.getProperty(prop()) || 0, sl = SEASONS.find(([x]) => x === season)[1];
        popup(map, e.latLng, '<b>' + (v < 1 ? '&lt;1' : Math.round(v)) + '% of this 10 km cell</b> lies in mapped ' + esc(item.name) + ' key areas<br><small>' + (sl === 'All' ? 'All seasons' : sl) +
          ' · mineral licks excluded<br>Mapped coverage, not animal numbers. Zoom in to see the areas.</small>');
        return;
      }
      const f = e.feature, uses = f.getProperty('uses') || [], seasons = f.getProperty('seasons') || [];
      const how = { survey: 'Wildlife surveys', anecdotal: 'Local reports', both: 'Surveys and local reports' }[f.getProperty('info')] || '';
      popup(map, e.latLng, '<b>' + esc(f.getProperty('loc') || 'Key area ' + f.getProperty('id')) + '</b><br>' + uses.map(u => esc(useLabel(u, item))).join(', ') +
        '<br><small>' + esc(seasons.map(s => SEASON[s] || s).join(', ')) + (f.getProperty('herd') ? ' · ' + esc(f.getProperty('herd')) + ' herd' : '') +
        '<br>' + esc(how) + (f.getProperty('year') ? ' · updated ' + esc(f.getProperty('year')) : '') + (f.getProperty('general') ? '<br>Generalised area' : '') +
        (f.getProperty('use') === 'lick' ? '<br>General area only, not the exact lick. Hunting at mineral licks may be restricted; check the regulations.' : '') + '</small>');
    });
    const counts = {};
    for (const f of fc.features) counts[f.properties.use] = (counts[f.properties.use] || 0) + 1;
    const licks = counts.lick || 0;
    // counts for the active season (an area is drawn in the colour of its main use that season)
    const seasonCounts = () => { const c = {}; layer.forEach(f => { if (f.getProperty('cell')) return; const u = useFor(f); if (u) c[u] = (c[u] || 0) + 1; }); return c; };
    const covCounts = () => { const by = [0, 0, 0]; layer.forEach(f => { const v = f.getProperty('cell') && f.getProperty(prop()); if (v > 0) by[band(v)]++; }); return by; };
    const chips = () => (hasCov ? '<div class="yt-chips" role="group" aria-label="Map view">' + [['cov', 'Coverage'], ['areas', 'Key areas']].map(([v, l]) => '<button type="button" data-yt-view="' + v + '" aria-pressed="' + (covView() === (v === 'cov')) + '">' + l + '</button>').join('') + '</div>' : '') +
      '<div class="yt-chips" role="group" aria-label="Season">' + SEASONS.map(([v, l]) => '<button type="button" data-yt-season="' + v + '" aria-pressed="' + (season === v) + '">' + l + '</button>').join('') + '</div>';
    text.textContent = 'Yukon ' + item.name + ': ' + (fc.features.length - licks) + ' key areas where they are known to gather for winter, birthing, rut or migration (Government of Yukon surveys and local reports). ' +
      'Not a full range or density map: animals use land outside these areas and much of Yukon has never been surveyed.' +
      (licks ? ' ' + licks + ' mineral licks recorded for ' + item.name + ' can be shown from the map key; they are general areas only, not the exact lick.' : '') +
      (hasCov ? ' Coverage view: a 10 km grid showing the share of each cell inside mapped key areas (overlaps counted once, licks excluded), in fixed bands under 25%, 25–60% and 60–100%. It is mapped coverage, not abundance, density or habitat quality; blank cells have no mapped key area. The grid is a HuntSmart calculation, not produced or endorsed by the Government of Yukon.' : '') + ' Contains information licensed under the Open Government Licence – Yukon.' + ' Tap an area for details.';
    credit('Wildlife Key Areas (GeoYukon)', WKA);
    const key = () => {
      const sc = seasonCounts(), sl = SEASONS.find(([x]) => x === season)[1], when = sl === 'All' ? '' : ' · ' + sl.toLowerCase();
      const lickSw = licks ? '<label class="yt-lick-switch"><input type="checkbox" data-yt-licks' + (showLicks ? ' checked' : '') + '> <i style="background:' + (covView() ? 'rgba(255,255,255,.28);border:1px solid #fff' : COLOR.lick) + '"></i>Mineral licks <b>' + (sc.lick || 0) + '</b></label>' : '';
      const warn = showLicks && licks ? 'General area only, not the exact lick. Hunting at mineral licks may be restricted; check the regulations.' : '';
      if (covView()) {
        const by = covCounts(), n = by[0] + by[1] + by[2];
        setLegend([2, 1, 0].map(i => '<span><i style="background:' + COV_COLORS[i] + '"></i>' + COV_BANDS[i] + ' mapped <b>' + by[i].toLocaleString() + '</b></span>').join('') +
          '<span><i style="background:transparent;border:1px solid #6b7a70"></i>Blank: no mapped key area</span>' + lickSw,
          'Yukon ' + item.name + ' · mapped key-area coverage · ' + n.toLocaleString() + ' cells' + when, warn,
          'Share of each 10 km cell inside mapped key areas. Not animal numbers. Zoom in for the areas.', chips());
        return;
      }
      const shown = Object.entries(sc).reduce((a, [u, n]) => a + (u === 'lick' && !showLicks ? 0 : n), 0);
      setLegend(ORDER.filter(u => sc[u] && u !== 'lick').map(u => '<span><i style="background:' + COLOR[u] + '"></i>' + esc(useLabel(u, item)) + ' <b>' + sc[u] + '</b></span>').join('') + lickSw,
        'Yukon ' + item.name + ' key areas · ' + shown + when, warn, '', chips());
    };
    current = { style, key };
    key();
    return layer;
  }
  function clear() { if (info) info.close(); if (zoomHook) { google.maps.event.removeListener(zoomHook); zoomHook = null; } current = null; setLegend(''); }

  // The toolbar shows a fixed "BC" label (hs-map-ui.js hides the old province buttons). Turn it into a BC / YT toggle with the same look.
  function provinceToggle() {
    const label = document.querySelector('.hs-province-label');
    if (!label) return false;
    if (label.tagName === 'BUTTON') return true;
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = label.className + ' yt-province-toggle';
    const sync = () => {
      const yt = document.body.classList.contains('province-yukon');
      btn.textContent = yt ? 'YT' : 'BC';
      btn.setAttribute('aria-label', (yt ? 'Yukon' : 'British Columbia') + '. Switch to ' + (yt ? 'British Columbia' : 'Yukon'));
      btn.title = 'Switch to ' + (yt ? 'BC' : 'Yukon');
      // the toolbar's species label only refreshes on 'change'; the province switch repopulates the list without one
      const sel = document.getElementById('species'), shown = document.querySelector('.hs-selected-species');
      if (sel && shown) shown.textContent = sel.selectedOptions[0]?.textContent || '';
    };
    btn.addEventListener('click', () => document.getElementById(document.body.classList.contains('province-yukon') ? 'province-bc' : 'province-yukon')?.click());
    new MutationObserver(sync).observe(document.body, { attributes: true, attributeFilter: ['class'] });
    sync(); label.replaceWith(btn);
    return true;
  }
  let tries = 0;
  (function wait() { if (!provinceToggle() && ++tries < 100) setTimeout(wait, 100); })();

  window.HUNTSMART_YUKON_SPECIES = { list: LIST, bounds: { north: 69.7, south: 60.0, east: -123.8, west: -141.0 }, center: { lat: 64.2, lng: -135.0 }, draw, clear };
})();
