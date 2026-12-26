// Yukon general seasons on the Hunt Map (local preview). Same panel and map conventions as the Alberta module (ab-open-seasons.js).
// Data (loaded when Yukon opens): window.HS_YT_GOS_URL (scripts/build-yt-gos.py, from the 2026–27 Yukon Hunting Regulations Summary),
// subzones window.HS_YT_GOS_GEO (GeoYukon Game Management Areas 250k) and closed areas window.HS_YT_GOS_CLOSURES (GeoYukon parks, as the booklet lists them).
// Active whenever the Hunt Map is on Yukon (Yukon has no draw map in the app yet).
(function () {
  'use strict';
  if (!window.HS_YT_GOS_URL) return;
  let data = null, loading = null, subzones = null, zonesGeo = null;
  const SRC = 'hs-yt-gos-src', FILL = 'hs-yt-gos-fill', LINE = 'hs-yt-gos-line', SEL = 'hs-yt-gos-sel', LBL = 'hs-yt-gos-label';
  const CSRC = 'hs-yt-closed-src', CFILL = 'hs-yt-closed-fill', CLINE = 'hs-yt-closed-line';
  const SPSRC = 'hs-yt-species-src', SPFILL = 'hs-yt-species-fill', SPLINE = 'hs-yt-species-line', HSRC = 'hs-yt-herd-src', HLINE = 'hs-yt-herd-line', HLBL = 'hs-yt-herd-label';
  const CVSRC = 'hs-yt-cov-src', CVFILL = 'hs-yt-cov-fill', CVLINE = 'hs-yt-cov-line';
  const ZSRC = 'hs-yt-zone-src', ZLSRC = 'hs-yt-zone-label-src', ZFILL = 'hs-yt-zone-fill', ZLINE = 'hs-yt-zone-line', ZLBL = 'hs-yt-zone-label', ZSEL = 'hs-yt-zone-sel';
  // Game Management Zones 1-11, muted like BC's region colours (maps.js _BC_REGION_COLORS); Zone 6 (Kluane Game Sanctuary) is grey: closed.
  const ZONE_COLORS = { 1: '#4a8f5a', 2: '#c49a35', 3: '#7a8fd4', 4: '#c06828', 5: '#a064c8', 6: '#6e7573', 7: '#5ab8c4', 8: '#9bc46a', 9: '#c45a8a', 10: '#6aab76', 11: '#b0874f' };
  const ZONE_ZOOM = 6;  // below this, with no species picked, a click picks a zone; above it (or with a species) a subzone
  const st = { active: false, open: true, edit: false, pairOpen: false, sp: '', cls: '', zone: '', wmu: '', tab: 'seasons', hvKey: '', hvPeriods: {}, compare: [], bound: null, handlers: null, layers: { closed: false, restricted: false }, dist: false, distSeason: '', distView: 'cov', herds: false, licks: false };
  let closures = null, closuresLoading = null;
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const num = u => { const [z, s] = String(u).split('-'); return +z * 100 + +s; };
  const byNum = (a, b) => num(a) - num(b);
  const dash = u => String(u).replace('-', '–');
  const map = () => (typeof fullMapInstance !== 'undefined' ? fullMapInstance : null);
  const isYT = () => typeof fullMapProvince !== 'undefined' && fullMapProvince === 'YT';
  const geo = () => subzones;
  const PDF = 'https://emrlibrary.gov.yk.ca/emrlibrary/environment/yukon-hunting-regulations-summary/2026-27.pdf';
  const BOOK = '2026–27 Yukon Hunting Regulations Summary';
  const link = (href, text) => '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(text) + '</a>';

  function load() {
    if (data) return Promise.resolve(data);
    const get = u => fetch(u).then(r => { if (!r.ok) throw Error('Yukon season data unavailable'); return r.json(); });
    if (!loading) loading = Promise.all([get(window.HS_YT_GOS_URL), get(window.HS_YT_GOS_GEO), window.HS_YT_GOS_ZONES ? get(window.HS_YT_GOS_ZONES).catch(() => null) : null])
      .then(([d, g, z]) => { data = d; subzones = g; zonesGeo = z; if (st.active) { render(); paint(); } return d; }).catch(e => { loading = null; throw e; });
    return loading;
  }
  function loadClosures() {
    if (closures || closuresLoading || !window.HS_YT_GOS_CLOSURES) return closuresLoading;
    closuresLoading = fetch(window.HS_YT_GOS_CLOSURES).then(r => r.json()).then(d => { closures = d; if (st.active) { paint(); render(); } }).catch(() => { closuresLoading = null; });
    return closuresLoading;
  }
  // ---- species distribution: Government of Yukon Wildlife Key Areas (big game) and caribou herd ranges ----
  // Key areas are where animals concentrate for winter, birthing, rut, mineral licks or migration. They are not a full range map.
  let spIndex = null, spIndexLoading = null, herdsGeo = null, herdsLoading = null;
  const spData = {}, spLoading = {};
  function loadSpIndex() {
    if (spIndex || spIndexLoading || !window.HS_YT_GOS_SPECIES_INDEX) return spIndexLoading;
    spIndexLoading = fetch(window.HS_YT_GOS_SPECIES_INDEX).then(r => r.json()).then(d => { spIndex = d; if (st.active) { render(); paint(); } }).catch(() => { spIndexLoading = null; });
    return spIndexLoading;
  }
  // Each species file loads once. Per-season display props are computed once here, so season / lick / subzone changes are map
  // filter and paint updates only (no re-download, no re-parse, no setData). A late response for another species never repaints.
  function loadSpecies(key) {
    const url = (window.HS_YT_GOS_SPECIES || {})[key];
    if (!url || spData[key] || spLoading[key]) return;
    spLoading[key] = fetch(url).then(r => r.json()).then(d => {
      for (const f of d.features) {
        const q = f.properties, pairs = String(q.pairs || '').split(',').filter(Boolean).map(x => x.split(':'));
        const pick = s => { const us = new Set(pairs.filter(([, se]) => !s || se === s || se === 'year').map(([u]) => u)); return USES_BY_PRIORITY.find(u => us.has(u)) || ''; };
        q.u_all = pick(''); for (const [s] of SEASONS.slice(1)) q['u_' + s] = pick(s);
        q.g = q.gms || '';
      }
      spData[key] = d;
      if (st.active && spInfo(st.sp)?.key === key) { render(); paint(); }
    }).catch(() => { delete spLoading[key]; });
  }
  function loadHerds() {
    if (herdsGeo || herdsLoading || !window.HS_YT_GOS_HERDS) return;
    herdsLoading = fetch(window.HS_YT_GOS_HERDS).then(r => r.json()).then(d => { herdsGeo = d; if (st.active) paint(); }).catch(() => { herdsLoading = null; });
  }
  // ---- mapped key-area coverage (Model B, scripts/build-yt-coverage.py): share of each 10 km cell inside a mapped key area ----
  // One precomputed file for sheep, moose and caribou (loaded once, the first time coverage is shown). Mineral licks are not in it.
  // It is coverage of mapped areas, not animal numbers; cells with no mapped key area are simply not drawn.
  let cov = null, covLoading = null;
  const COV_KEYS = { sheep: 's', moose: 'm', caribou: 'c' };
  const COV_COLORS = ['#3f9646', '#f4d03f', '#d73027'];   // BC distribution palette (low / medium / high)
  const COV_BANDS = ['Under 25%', '25–60%', '60–100%'];
  const COV_SEASON = { '': 0, winter: 1, spring: 2, summer: 3, fall: 4 };
  function loadCov() {
    if (cov || covLoading || !window.HS_YT_GOS_COVERAGE) return;
    covLoading = fetch(window.HS_YT_GOS_COVERAGE).then(r => { if (!r.ok) throw Error('coverage'); return r.json(); })
      .then(d => { cov = d; if (st.active) { render(); paint(); } }).catch(() => { covLoading = null; });
  }
  const covAvail = () => !!(window.HS_YT_GOS_COVERAGE && COV_KEYS[spInfo(st.sp)?.key]);
  const covOn = () => distOn() && st.distView !== 'areas' && covAvail();
  const covProp = () => COV_KEYS[spInfo(st.sp)?.key] + COV_SEASON[st.distSeason || ''];
  const covBand = v => v >= 60 ? 2 : v >= 25 ? 1 : 0;
  function covCounts() {
    const p = covProp(), by = [0, 0, 0];
    for (const f of cov.features) { const v = f.properties[p]; if (v > 0 && inPlace(f)) by[covBand(v)]++; }
    return { by, total: by[0] + by[1] + by[2] };
  }
  const BIRTH = { 'Thinhorn Sheep': 'Lambing', Caribou: 'Calving', Moose: 'Calving', 'Mountain Goat': 'Kidding' };
  const USES = ['winter', 'range', 'birth', 'rut', 'lick', 'migration', 'all', 'other'];
  const USE_COLOR = { winter: '#5b8def', range: '#3bb7a8', birth: '#e06c9f', rut: '#e8913a', lick: '#e3c84a', migration: '#a37be0', all: '#6fbf73', other: '#9aa5a0' };
  const useLabel = (u, sp) => ({ winter: 'Winter range', range: 'Seasonal range', birth: BIRTH[sp] || 'Birthing', rut: 'Rut', lick: 'Mineral lick (general area)',
    migration: 'Migration corridor', all: 'Year-round use', other: 'Other (staging, moult, insect relief)' })[u];
  const SEASONS = [['', 'All'], ['winter', 'Winter'], ['spring', 'Spring'], ['summer', 'Summer'], ['fall', 'Fall']];
  const spInfo = sp => spIndex?.species?.[sp] || null;
  const distOn = () => !!(st.dist && st.sp && spInfo(st.sp));
  // colour priority: hunter-relevant uses first, licks only when an area is nothing else
  const USES_BY_PRIORITY = ['birth', 'rut', 'migration', 'winter', 'range', 'all', 'other', 'lick'];
  const seasonKey = () => 'u_' + (st.distSeason || 'all');
  // areas drawn right now: active season, licks only when on (all filtering on the cached features)
  const shownFeatures = () => {
    const info = spInfo(st.sp), fc = info && spData[info.key];
    if (!fc) return [];
    const k = seasonKey();
    return fc.features.filter(f => { const u = f.properties[k]; return u && (st.licks || u !== 'lick'); });
  };
  // in the picked subzone, or the picked zone when no subzone (same sliver rule the build used)
  const inPlace = f => st.wmu ? f.properties.g.includes(',' + st.wmu + ',') : st.zone ? f.properties.g.includes(',' + st.zone + '-') : true;
  // counts of unique areas by use for the active season; an area with two uses in that season counts under both
  function distCounts() {
    const list = shownFeatures().filter(inPlace), by = {};
    const season = st.distSeason;
    for (const f of list) {
      const us = new Set(String(f.properties.pairs).split(',').map(x => x.split(':')).filter(([u, se]) => (!season || se === season || se === 'year') && (st.licks || u !== 'lick')).map(([u]) => u));
      for (const u of us) by[u] = (by[u] || 0) + 1;
    }
    return { total: list.length, by, loaded: !!spData[spInfo(st.sp)?.key] };
  }
  function distLegend() {
    if (!distOn()) return '';
    const c = distCounts();
    if (covOn()) return COV_BANDS.map((b, i) => '<span><i style="background:' + COV_COLORS[i] + '"></i>' + b + ' mapped</span>').join('') +
      '<span><i style="background:transparent;border:1px solid #6b7a70"></i>Blank: no mapped key area</span>' +
      (st.licks && c.by.lick ? '<span><i style="background:rgba(255,255,255,.25);border:1px solid #fff"></i>Mineral lick (general area)</span>' : '') +
      (st.herds && st.sp === 'Caribou' ? '<span><i style="background:transparent;border:2px solid #f2e6c4"></i>Herd range</span>' : '');
    return USES.filter(u => c.by[u]).map(u => '<span><i style="background:' + USE_COLOR[u] + '"></i>' + esc(useLabel(u, st.sp)) + '</span>').join('') +
      (st.herds && st.sp === 'Caribou' ? '<span><i style="background:transparent;border:2px solid #f2e6c4"></i>Herd range</span>' : '');
  }
  function distCard() {
    if (!spIndex) { loadSpIndex(); return ''; }
    const info = spInfo(st.sp);
    if (!info) return '';
    if (st.dist) loadSpecies(info.key);
    const src = spIndex.source, where = st.wmu ? 'GMS ' + dash(st.wmu) : st.zone ? 'Zone ' + st.zone : 'Yukon';
    const yrs = info.years ? (info.years[0] === info.years[1] ? String(info.years[0]) : info.years[0] + '–' + info.years[1]) : 'unknown';
    const few = info.areas < 25;
    let body = '';
    if (st.dist) {
      const c = distCounts(), season = SEASONS.find(([v]) => v === st.distSeason)[1];
      const uses = USES.filter(u => c.by[u]);
      const hasCov = covAvail(), cv = covOn();
      if (cv) loadCov();
      const seasonTxt = esc(season === 'All' ? 'all seasons' : season.toLowerCase());
      let covBody = '';
      if (cv) {
        if (!cov || !c.loaded) covBody = '<p class="ag-note">Loading coverage…</p>';
        else {
          const k = covCounts();
          covBody = '<p class="ag-dist-total"><b>' + k.total.toLocaleString() + '</b> ' + (k.total === 1 ? 'cell' : 'cells') + ' with mapped key areas · ' + seasonTxt + ' · ' + esc(where) + '</p>' +
            (k.total ? '<div class="ag-dist-uses">' + [2, 1, 0].map(i => '<span><i style="background:' + COV_COLORS[i] + '"></i>' + COV_BANDS[i] + ' of the cell mapped<b>' + k.by[i].toLocaleString() + '</b></span>').join('') + '</div>' +
              '<small>Each 10 km cell shows how much of it lies inside mapped ' + esc(st.sp.toLowerCase()) + ' key areas (' + c.total.toLocaleString() + ' ' + (c.total === 1 ? 'area' : 'areas') + ', licks excluded). This is mapped coverage, not animal numbers; zoom in to see the areas themselves.</small>'
              : '<small>No mapped ' + esc(st.sp.toLowerCase()) + ' key areas ' + (season === 'All' ? '' : 'for ' + esc(season.toLowerCase()) + ' ') + 'in ' + esc(where) + '. Much of Yukon has never been surveyed, so this does not mean there are none.</small>');
        }
      }
      body = (hasCov ? '<div class="ag-dist-view" role="group" aria-label="Map view">' + [['cov', 'Coverage'], ['areas', 'Key areas']].map(([v, l]) => '<button type="button" data-ag-dist-view="' + v + '" aria-pressed="' + ((st.distView !== 'areas') === (v === 'cov')) + '">' + l + '</button>').join('') + '</div>' : '') +
        '<div class="ag-dist-seasons" role="group" aria-label="Season">' + SEASONS.map(([v, l]) => '<button type="button" data-ag-dist-season="' + v + '" aria-pressed="' + (st.distSeason === v) + '">' + l + '</button>').join('') + '</div>' +
        (cv ? covBody : !c.loaded ? '<p class="ag-note">Loading key areas…</p>' :
          '<p class="ag-dist-total"><b>' + c.total + '</b> ' + (c.total === 1 ? 'area' : 'areas') + ' · ' + esc(season === 'All' ? 'all seasons' : season.toLowerCase()) + ' · ' + esc(where) + '</p>' +
          (uses.length ? '<div class="ag-dist-uses">' + uses.map(u => '<span><i style="background:' + USE_COLOR[u] + '"></i>' + esc(useLabel(u, st.sp)) + '<b>' + c.by[u] + '</b></span>').join('') + '</div>' +
            (Object.values(c.by).reduce((a, b) => a + b, 0) > c.total ? '<small>Counts are areas; an area used for two purposes counts under both.</small>' : '')
            : '<small>No mapped ' + esc(st.sp.toLowerCase()) + ' key areas ' + (season === 'All' ? '' : 'for ' + esc(season.toLowerCase()) + ' ') + 'in ' + esc(where) + '. Much of Yukon has never been surveyed, so this does not mean there are none.</small>')) +
        (info.uses.lick ? '<label class="ag-dist-licks"><span><strong>Mineral licks</strong><small>' + info.uses.lick + ' recorded for ' + esc(st.sp.toLowerCase()) + '</small></span><input type="checkbox" data-ag-licks' + (st.licks ? ' checked' : '') + ' aria-label="Show ' + esc(st.sp) + ' mineral licks"></label>' +
          (st.licks ? '<small class="ag-dist-lick-note">General area only, not the exact lick. Hunting at mineral licks may be restricted; check the regulations.</small>' : '') : '') +
        (st.sp === 'Caribou' ? '<label><span><strong>Caribou herd ranges</strong><small>30 herds · Government of Yukon</small></span><input type="checkbox" data-ag-herds' + (st.herds ? ' checked' : '') + ' aria-label="Show caribou herd ranges"></label>' : '') +
        '<details class="ag-more ag-dist-about"><summary>About this data</summary><div>' +
        '<p>Places ' + esc(st.sp.toLowerCase()) + ' are known to use for winter, birthing, rut, migration or licks, from Government of Yukon surveys and local reports. These are documented use areas, not a range or density map: animals use land outside them, and a blank area does not mean none are there.</p>' +
        (hasCov ? '<p><b>Coverage view:</b> a 10 km grid (Yukon Albers equal-area). Each cell shows the share of its land inside mapped key areas for the season, with overlapping areas counted once and mineral licks left out. Bands (under 25%, 25–60%, 60–100%) are display bands, the same for every species and season, not biological thresholds. It is not abundance, density or habitat quality, and cells with no mapped key area are left blank. The grid is no sharper than its 10 km cells.</p>'
          : '<p>A coverage grid is built for thinhorn sheep, moose and caribou only; this species shows its key areas.</p>') +
        '<p><b>Coverage:</b> ' + info.areas + ' areas reaching ' + info.subzones + ' of 445 subzones. <b>Record dates:</b> ' + yrs + ' (date each record was last updated; the dataset has no observation date).' + (few ? ' <b>Very limited coverage for this species.</b>' : '') + '</p>' +
        '<p>' + link(src.url, src.title) + ', ' + esc(src.publisher) + '. Contains information licensed under the ' + link(src.licence, 'Open Government Licence – Yukon') + '.' +
          (hasCov ? ' The coverage grid is a HuntSmart calculation from that data; it is not produced or endorsed by the Government of Yukon.' : '') + '</p></div></details>';
    }
    return '<section class="ag-dist"><label><span><strong>' + esc(st.sp) + ' distribution</strong><small>' + info.areas + ' key areas · ' + yrs + (few ? ' · limited data' : '') + '</small></span>' +
      '<input type="checkbox" data-ag-dist' + (st.dist ? ' checked' : '') + ' aria-label="Show ' + esc(st.sp) + ' key areas on the map"></label>' + body + '</section>';
  }
  let covPop = null;
  function covHover(m) {
    if (!window.matchMedia || !matchMedia('(hover: hover)').matches || typeof mapboxgl === 'undefined') return;
    m.on('mousemove', CVFILL, e => {
      if (!st.active || !covOn()) return;
      const f = e.features && e.features[0], v = f && f.properties[covProp()];
      if (!(v > 0)) return;
      const season = SEASONS.find(([x]) => x === st.distSeason)[1];
      if (!covPop) covPop = new mapboxgl.Popup({ closeButton: false, closeOnClick: false, offset: 10, className: 'hs-yt-cov-pop' });
      covPop.setLngLat(e.lngLat).setHTML('<b>' + (v < 1 ? '&lt;1' : Math.round(v)) + '%</b> of this 10 km cell is mapped ' + esc(st.sp.toLowerCase()) + ' key area<br><small>' + esc(season === 'All' ? 'All seasons' : season) + ' · mapped coverage, not animal numbers</small>').addTo(m);
    });
    m.on('mouseleave', CVFILL, () => { if (covPop) covPop.remove(); });
  }
  // Distribution is the primary layer while on: season shading is suppressed in paint(), the picked subzone / zone keeps full opacity
  // and everything outside it drops to about 10%. Only filters and paint change here; the source data is set once per species.
  function paintDist(m) {
    const on = distOn(), info = on ? spInfo(st.sp) : null;
    if (on) loadSpecies(info.key);
    if (covPop && !covOn()) covPop.remove();
    const fc = on ? spData[info.key] : null;
    const srcKey = fc ? info.key : '';
    if (!m.getSource(SPSRC)) { m.addSource(SPSRC, { type: 'geojson', data: fc || { type: 'FeatureCollection', features: [] } }); st.spSrcKey = srcKey; }
    else if (st.spSrcKey !== srcKey) { m.getSource(SPSRC).setData(fc || { type: 'FeatureCollection', features: [] }); st.spSrcKey = srcKey; }
    const k = seasonKey();
    const uc = ['match', ['get', k]]; for (const [u, c] of Object.entries(USE_COLOR)) uc.push(u, c); uc.push('#9aa5a0');
    const filt = ['all', ['!=', ['get', k], ''], ...(st.licks ? [] : [['!=', ['get', k], 'lick']])];
    const place = st.wmu ? ['in', ',' + st.wmu + ',', ['get', 'g']] : st.zone ? ['in', ',' + st.zone + '-', ['get', 'g']] : true;
    const kk = st.k ?? 1;
    const op = (x, out = .1) => place === true ? x * kk : ['case', place, x * kk, x * out * kk];
    // Coverage view: the 10 km grid in BC's green / yellow / red; it fades as you zoom in and the key-area outlines take over.
    const cv = covOn();
    if (cv) loadCov();
    if (cov) {
      if (!m.getSource(CVSRC)) m.addSource(CVSRC, { type: 'geojson', data: cov });
      const v = ['coalesce', ['get', cv ? covProp() : 's0'], 0];
      const col = ['step', v, COV_COLORS[0], 25, COV_COLORS[1], 60, COV_COLORS[2]];
      const cFill = ['interpolate', ['linear'], ['zoom'], 8.5, op(.62, .11), 10.5, op(.16, .1)];
      const cLine = ['interpolate', ['linear'], ['zoom'], 5, 0, 7, op(.32, .12)];
      if (!m.getLayer(CVFILL)) {
        m.addLayer({ id: CVFILL, type: 'fill', source: CVSRC, paint: { 'fill-color': col, 'fill-opacity': cFill } });
        m.addLayer({ id: CVLINE, type: 'line', source: CVSRC, paint: { 'line-color': '#ffffff', 'line-width': .5, 'line-opacity': cLine } });
        covHover(m);
      }
      m.setFilter(CVFILL, ['>', v, 0]); m.setFilter(CVLINE, ['>', v, 0]);
      m.setPaintProperty(CVFILL, 'fill-color', col); m.setPaintProperty(CVFILL, 'fill-opacity', cFill); m.setPaintProperty(CVLINE, 'line-opacity', cLine);
      for (const id of [CVFILL, CVLINE]) { m.setLayoutProperty(id, 'visibility', cv ? 'visible' : 'none'); m.moveLayer(id); }
    }
    const isLick = ['==', ['get', k], 'lick'];
    const fillOp = cv ? ['case', isLick, op(.22), 0] : op(.55);
    const lineOp = cv ? ['interpolate', ['linear'], ['zoom'], 8.5, ['case', isLick, op(.9), 0], 10, op(.75)] : op(.9);
    const fCol = cv ? ['case', isLick, '#ffffff', uc] : uc, lCol = cv ? ['case', isLick, '#ffffff', '#eef3ef'] : uc;
    if (!m.getLayer(SPFILL)) {
      m.addLayer({ id: SPFILL, type: 'fill', source: SPSRC, paint: { 'fill-color': fCol, 'fill-opacity': fillOp } });
      m.addLayer({ id: SPLINE, type: 'line', source: SPSRC, paint: { 'line-color': lCol, 'line-width': .8, 'line-opacity': lineOp } });
    }
    m.setFilter(SPFILL, filt); m.setFilter(SPLINE, filt);
    m.setPaintProperty(SPFILL, 'fill-color', fCol); m.setPaintProperty(SPLINE, 'line-color', lCol);
    m.setPaintProperty(SPFILL, 'fill-opacity', fillOp); m.setPaintProperty(SPLINE, 'line-opacity', lineOp);
    m.setPaintProperty(SPLINE, 'line-width', cv ? 1 : .8);
    for (const id of [SPFILL, SPLINE]) m.setLayoutProperty(id, 'visibility', fc ? 'visible' : 'none');
    m.moveLayer(SPFILL); m.moveLayer(SPLINE);
    const hOn = on && st.herds && st.sp === 'Caribou';
    if (hOn) loadHerds();
    if (herdsGeo) {
      if (!m.getSource(HSRC)) m.addSource(HSRC, { type: 'geojson', data: herdsGeo });
      if (!m.getLayer(HLINE)) {
        m.addLayer({ id: HLINE, type: 'line', source: HSRC, paint: { 'line-color': '#f2e6c4', 'line-width': 1.6, 'line-dasharray': [3, 2] } });
        m.addLayer({ id: HLBL, type: 'symbol', source: HSRC, layout: { 'text-field': ['get', 'herd'], 'text-size': 12, 'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'], 'symbol-placement': 'line', 'text-max-angle': 30 },
          paint: { 'text-color': '#f2e6c4', 'text-halo-color': '#101512', 'text-halo-width': 1.4 } });
      }
      for (const id of [HLINE, HLBL]) { m.setLayoutProperty(id, 'visibility', hOn ? 'visible' : 'none'); m.moveLayer(id); }
    }
  }
  // Harvest (report maps read per subzone) loads only when the Harvest tab is opened.
  let harvest = null, harvestLoading = null;
  function loadHarvest() {
    if (harvest || harvestLoading || !window.HS_YT_GOS_HARVEST) return harvestLoading;
    harvestLoading = fetch(window.HS_YT_GOS_HARVEST).then(r => { if (!r.ok) throw Error('harvest'); return r.json(); })
      .then(d => { harvest = d; if (st.active) { render(); paint(); } }).catch(() => { harvestLoading = null; harvest = { failed: true, species: {} }; if (st.active) { render(); paint(); } });
    return harvestLoading;
  }
  const closuresIn = wmu => (closures?.features || []).filter(f => (f.properties.wmus || []).includes(wmu));

  // ---- data helpers ----
  const isBird = () => false;
  // Rows with dates (or a permit) are seasons; CLOSED rows only say the subzone is closed for that species.
  const rowsFor = (sp, cls) => data.rows.filter(r => r.seasons.length && (!sp || r.species === sp) && (!cls || r.cls === cls));
  const classes = sp => [...new Set(rowsFor(sp).map(r => r.cls))];
  const openSeason = r => r.seasons.some(s => !s.draw && !s.permit);
  const permitOnly = r => r.seasons.some(s => s.permit && !s.draw);
  const checks = (sp, wmu) => (data.lawcheck?.cards || []).filter(c => (!sp || c.species === sp) && (!wmu || c.unit === wmu));
  function unitStatus(sp, cls) {
    const out = {};
    for (const r of rowsFor(sp, cls)) for (const u of r.units) {
      const s = openSeason(r) ? 'open' : permitOnly(r) ? 'permit' : 'draw';
      const rank = { open: 3, permit: 2, draw: 1 };
      if (!out[u] || rank[s] > rank[out[u]]) out[u] = s;
    }
    // Never hide a legal season: a law-only general season is shaded open (with the warning card).
    if (!cls) for (const c of checks(sp)) if (c.openGeneral && c.kind === 'law-only') out[c.unit] = 'open';
    return out;
  }
  // ---- dates (Yukon licence year Apr 1 2026 – Mar 31 2027) ----
  const MI = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, June: 5, July: 6, Aug: 7, Sept: 8, Oct: 9, Nov: 10, Dec: 11 };
  const T0 = Date.UTC(2026, 3, 1), SPAN = 365;
  const day = lbl => { const [m, d] = lbl.split(' '); const mi = MI[m]; return (Date.UTC(mi >= 3 ? 2026 : 2027, mi, +d) - T0) / 864e5; };
  const range = s => { const [a, b] = s.split(' – '); return [day(a), day(b.includes(' ') ? b : a.split(' ')[0] + ' ' + b) + 1]; };

  // ---- display helpers ----
  const short = s => s.replace(/Sept/g, 'Sep').replace(/June/g, 'Jun').replace(/July/g, 'Jul');
  const ends = d => { const [a, b = a] = d.split(' – '); return [a, b.includes(' ') ? b : a.split(' ')[0] + ' ' + b]; };
  const fmt = d => { const [a, b] = ends(d); return short(a) + (a === b ? '' : '–' + short(b)); };
  const daysOf = d => { const [a, b] = range(d); return b - a; };
  const zoneOf = wmu => wmu ? 'Zone ' + String(wmu).split('-')[0] : '';
  const zoneNum = wmu => String(wmu).split('-')[0];
  const zoneInfo = z => (data?.zones || []).find(x => String(x.zone) === String(z));
  const zoneTitle = z => { const i = zoneInfo(z); return i && i.name !== 'Zone ' + z ? 'Zone ' + z + ' · ' + i.name : 'Zone ' + z; };
  const inZone = (u, z = st.zone) => !z || zoneNum(u) === String(z);
  const lawUrl = page => (data.lawcheck?.law || PDF) + (page ? '#page=' + page : '');
  // ---- styles (values copied from the BC research panel so both provinces look the same) ----
  function style() {
    if (document.getElementById('hsYtGosStyle')) return;
    const css = document.createElement('style');
    css.id = 'hsYtGosStyle';
    css.textContent = `
body.hs-yt-gos #fullMapResultsDrawer{display:none!important}
@media (min-width:761px){html body.hs-yt-gos #mapPage #fullMapControlStack{right:calc(clamp(380px,29vw,470px) + 16px)!important;left:auto!important}
 html body.hs-yt-gos.hs-yt-gos-closed #mapPage #fullMapControlStack{right:16px!important}}
#hsYtGosPanel{--ag-accent:#a9d9ae;position:absolute;top:70px;right:0;bottom:14px;width:clamp(380px,29vw,470px);z-index:30;box-sizing:border-box;display:block;overflow-y:auto;overflow-x:hidden;background:#171d19;border:1px solid rgba(255,255,255,.12);border-right:0;border-radius:12px 0 0 12px;box-shadow:-18px 0 54px rgba(0,0,0,.5);color:#e4ece5;font-family:"DM Sans",sans-serif;font-size:14px;line-height:1.4;scrollbar-color:#425148 #171d19;scrollbar-width:thin;transition:transform .22s,visibility 0s}
#hsYtGosPanel[hidden],#hsYtGosPanel [hidden]{display:none!important}
#hsYtGosPanel.is-closed{transform:translateX(105%);visibility:hidden;transition:transform .22s,visibility 0s linear .22s}
#hsYtGosPanel *{box-sizing:border-box}
#hsYtGosPanel button,#hsYtGosPanel select{font-family:inherit}
#hsYtGosPanel a{color:var(--ag-accent)}
#hsYtGosReopen{position:absolute;top:70px;right:0;z-index:30;border:1px solid rgba(255,255,255,.12);border-right:0;border-radius:10px 0 0 10px;background:#171d19;color:#cbead0;font:600 13px "DM Sans",sans-serif;padding:11px 14px;cursor:pointer;box-shadow:-8px 0 24px rgba(0,0,0,.4)}
#hsYtGosReopen[hidden]{display:none}
#hsYtGosPanel .ag-grip{display:none}
#hsYtGosPanel .ag-header{padding:12px 15px 3px}
#hsYtGosPanel .ag-heading{display:flex;align-items:center;gap:10px;margin-bottom:6px}
#hsYtGosPanel .ag-heading>div{margin-right:auto;min-width:0}
#hsYtGosPanel .ag-heading small{display:block;font-size:12px;margin:0 0 4px;color:var(--ag-accent)}
#hsYtGosPanel .ag-heading strong{display:block;font-size:22px;letter-spacing:-.025em;color:#eff4ef;line-height:1.2}
#hsYtGosPanel .ag-back{font-size:13px;color:var(--ag-accent);border:0;background:none;min-height:40px;margin:0;padding:2px 0;cursor:pointer;white-space:nowrap}
#hsYtGosPanel .ag-icon{background:transparent;border:1px solid #435047;border-radius:7px;color:#bcc9bf;width:40px;height:40px;cursor:pointer;font-size:19px;flex:none}
#hsYtGosPanel .ag-edit{display:block;width:100%;font-size:13px;color:#bde1c3;background:#202c23;border:1px solid #405747;border-radius:7px;padding:6px 9px;min-height:36px;cursor:pointer;margin:0 0 10px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#hsYtGosPanel .ag-edit[aria-expanded=true]{border-color:#8ac996}
#hsYtGosPanel .ag-filters{display:grid;gap:8px;margin:0 0 12px}
#hsYtGosPanel .ag-filters[hidden]{display:none}
#hsYtGosPanel .ag-pair{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:8px}
#hsYtGosPanel .ag-field{display:grid;gap:3px;min-width:0;font-size:12px;font-weight:650;color:#b7c5bb}
#hsYtGosPanel .ag-field select{color:#e0e9e1;min-height:41px;width:100%;min-width:0;border:1px solid #3c5042;border-radius:7px;background:#222b24;padding:6px 8px;font-size:14px;font-weight:650;color-scheme:dark;text-overflow:ellipsis}
#hsYtGosPanel .ag-field select:disabled{opacity:.55}
#hsYtGosPanel .ag-tabs{position:sticky;top:0;z-index:8;display:grid;grid-template-columns:repeat(3,1fr);background:#171d19;border-bottom:1px solid #3a493e;padding:0 15px}
#hsYtGosPanel .ag-tabs button{min-height:43px;font-size:14px;font-weight:650;border:0;border-bottom:2px solid transparent;background:none;color:#a8b6ac;cursor:pointer;padding:5px 3px}
#hsYtGosPanel .ag-tabs button[aria-selected=true]{color:#bee7c3;border-bottom-color:#8ac996}
#hsYtGosPanel .ag-body{padding:15px;display:grid;gap:10px;grid-template-columns:minmax(0,1fr)}
#hsYtGosPanel .ag-section-title{display:flex;justify-content:space-between;align-items:center;gap:5px;font-size:14px;margin-top:4px}
#hsYtGosPanel .ag-section-title strong{font-size:16px;color:#e4eee5}
#hsYtGosPanel .ag-section-title small{font-size:12px;color:#a9b9ad;white-space:nowrap}
#hsYtGosPanel .ag-section-title small.is-warn{color:#ffd27a}
#hsYtGosPanel .ag-note,#hsYtGosPanel .ag-empty{margin:0;font-size:12px;line-height:1.45;color:#b7c5bb}
#hsYtGosPanel .ag-note{border-left:2px solid #556e58;padding-left:9px}
#hsYtGosPanel .ag-empty{padding:14px;border:1px dashed #46564a;border-radius:8px}
#hsYtGosPanel .ag-empty b{color:#e4eee5}
#hsYtGosPanel .ag-season{display:block;border:1px solid #394c3e;background:#202923;border-radius:9px;min-width:0}
#hsYtGosPanel .ag-season summary{display:grid;gap:6px;cursor:pointer;padding:12px;list-style:none;min-height:44px}
#hsYtGosPanel .ag-season summary::-webkit-details-marker{display:none}
#hsYtGosPanel .ag-season-title,#hsYtGosPanel .ag-season-meta,#hsYtGosPanel .ag-total{display:flex;align-items:center;justify-content:space-between;gap:7px;min-width:0}
#hsYtGosPanel .ag-season-title strong{font-size:14px;line-height:1.3;color:#e4eee5}
#hsYtGosPanel .ag-season-date{font-size:22px;font-weight:750;letter-spacing:-.025em;color:#e4eee5;line-height:1.25}
#hsYtGosPanel .ag-season-meta{font-size:12px;color:#b7c5bb}
#hsYtGosPanel .ag-season-meta span:last-child{color:var(--ag-accent);white-space:nowrap}
#hsYtGosPanel .ag-season-meta span:last-child:after{content:" ＋"}
#hsYtGosPanel .ag-season[open] .ag-season-meta span:last-child:after{content:" −"}
#hsYtGosPanel .ag-season-area{font-size:12px;color:#ffd27a}
#hsYtGosPanel .ag-method{font-size:11px;font-weight:650;line-height:1.3;border:1px solid #46574c;border-radius:4px;padding:3px 5px;color:#aab7ad;text-align:right;max-width:52%;flex:none}
#hsYtGosPanel .ag-method.bow{color:#dfc68e;background:#a88d4d12;border-color:#766542}
#hsYtGosPanel .ag-method.any{color:#a6d3af;background:#598c6612;border-color:#557b60}
#hsYtGosPanel .ag-method.draw{color:#c9d4ff;background:#4f6ee01a;border-color:#4c5b93}
#hsYtGosPanel .ag-method.permit{color:#9fe3e6;background:#2fa3a81a;border-color:#2c7f83}
#hsYtGosPanel .ag-units button.is-permit{color:#9fe3e6;border-color:#2c7f83}
#hsYtGosPanel .ag-method.warn{color:#2a1c02;background:#f0a52a;border-color:#f0a52a}
#hsYtGosPanel .ag-ref{border-top:1px solid #405347;padding:12px;overflow-wrap:anywhere;font-size:12px;line-height:1.45;color:#b7c5bb}
#hsYtGosPanel .ag-ref b{color:#dfe9e0}
#hsYtGosPanel .ag-ref p{margin:6px 0 0}
#hsYtGosPanel .ag-total{font-size:12px;color:#b7c5bb;padding:3px 0}
#hsYtGosPanel .ag-total strong{font-size:18px;color:#acd2b4}
#hsYtGosPanel .ag-next{background:#253d2d;border:1px solid #486852;color:#cbead0;border-radius:7px;min-height:44px;font-size:14px;cursor:pointer;width:100%}
#hsYtGosPanel .ag-next:hover,#hsYtGosPanel .ag-choice:hover,#hsYtGosPanel .ag-season summary:hover{background:#304537}
#hsYtGosPanel .ag-choices{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px}
#hsYtGosPanel .ag-choice{display:flex;justify-content:space-between;align-items:center;gap:3px;min-height:44px;text-align:left;background:#202a23;color:#dbe7de;border:1px solid #3a4b3e;border-radius:6px;padding:7px 9px;cursor:pointer;font-size:13px}
#hsYtGosPanel .ag-choice:after{content:"›";color:#a9b9ad;font-size:16px}
#hsYtGosPanel .ag-choice .ag-zname{display:flex;align-items:center;gap:7px;min-width:0}
#hsYtGosPanel .ag-choice .ag-zname i{width:10px;height:10px;border-radius:2px;flex:none}
#hsYtGosPanel .ag-choice .ag-zname small{color:#a9b9ad;font-size:11px;margin-left:auto}
#hsYtGosPanel .ag-choice.is-closed{color:#a9b3ad}
#hsYtGosPanel td a{color:#dce7de;text-decoration:none}#hsYtGosPanel td a:hover{color:var(--ag-accent)}
#hsYtGosPanel td.o{color:#7fd6a0}#hsYtGosPanel td.p{color:#9fe3e6}#hsYtGosPanel td.d{color:#c9d4ff}#hsYtGosPanel td.c{color:#8f9a93}
#hsYtGosPanel .ag-units{display:grid;grid-template-columns:repeat(auto-fill,minmax(58px,1fr));gap:6px}
#hsYtGosPanel .ag-units button{min-height:36px;background:#202a23;color:#dbe7de;border:1px solid #3a4b3e;border-radius:6px;padding:6px 4px;cursor:pointer;font-size:13px;font-weight:650}
#hsYtGosPanel .ag-units button:hover{background:#304537}
#hsYtGosPanel .ag-units button.is-draw{color:#c9d4ff;border-color:#4c5b93}
#hsYtGosPanel .ag-units button.is-check{color:#ffe2a6;border-color:#c98a1e;background:#3a2b0f}
#hsYtGosPanel .ag-hv-controls{display:grid;gap:8px}
#hsYtGosPanel .ag-hv-legend{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:12px;color:#cfdbd2}
#hsYtGosPanel .ag-hv-legend span{display:inline-flex;align-items:center;gap:5px}
#hsYtGosPanel .ag-hv-legend i{display:inline-block;width:16px;height:10px;border-radius:2px}
#hsYtGosPanel .ag-legend{display:none;gap:7px 12px;flex-wrap:wrap;font-size:11px;color:#b7c5bb}
#hsYtGosPanel .ag-legend span,#hsYtGosLegend span{display:inline-flex;align-items:center;gap:5px}
#hsYtGosPanel .ag-legend i,#hsYtGosLegend i{width:16px;height:9px;display:inline-block;border-radius:2px}
#hsYtGosLegend{position:absolute;z-index:20;left:104px;bottom:10px;display:flex;gap:9px;flex-wrap:wrap;padding:8px 10px;border-radius:9px;background:rgba(13,15,16,.88);border:1px solid rgba(255,255,255,.12);font:11px "DM Sans",sans-serif;color:rgba(200,205,210,.8);max-width:calc(100% - clamp(380px,29vw,470px) - 200px)}
#hsYtGosLegend[hidden]{display:none}
#hsYtGosPanel .ag-dist{display:grid;gap:6px;border:1px solid #405347;border-radius:8px;padding:8px 10px;background:rgba(255,255,255,.025);color:#e5eee6}
#hsYtGosPanel .ag-dist label{display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;min-height:38px}
#hsYtGosPanel .ag-dist label>span{display:grid;gap:4px;min-width:0}
#hsYtGosPanel .ag-dist strong{font-size:13px}
#hsYtGosPanel .ag-dist-seasons{display:grid;grid-template-columns:repeat(5,1fr);gap:4px}
#hsYtGosPanel .ag-dist-seasons button{min-height:32px;border:1px solid #405347;border-radius:6px;background:none;color:#c9d6cf;font-size:12px;cursor:pointer}
#hsYtGosPanel .ag-dist-seasons button[aria-pressed=true]{background:#2f5a3c;border-color:#74b888;color:#eaf6ec}
#hsYtGosPanel .ag-dist-uses{display:grid;gap:4px}
#hsYtGosPanel .ag-dist-uses span{display:flex;align-items:center;gap:8px;font-size:12px;color:#dbe6df}
#hsYtGosPanel .ag-dist-uses i{width:12px;height:12px;border-radius:3px;flex:none}
#hsYtGosPanel .ag-dist-lick-note{color:#f0d77a!important}
#hsYtGosPanel .ag-dist-view{display:grid;grid-template-columns:1fr 1fr;gap:4px}
#hsYtGosPanel .ag-dist-view button{min-height:32px;border:1px solid #405347;border-radius:6px;background:none;color:#c9d6cf;font-size:12px;font-weight:600;cursor:pointer}
#hsYtGosPanel .ag-dist-view button[aria-pressed=true]{background:#2f5a3c;border-color:#74b888;color:#eaf6ec}
.hs-yt-cov-pop .mapboxgl-popup-content{background:#141a17;color:#e5eee6;border:1px solid #405347;border-radius:7px;padding:7px 10px;font:12px/1.4 -apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
.hs-yt-cov-pop .mapboxgl-popup-content small{color:#b4c4bd}.hs-yt-cov-pop .mapboxgl-popup-tip{display:none}
@media(max-width:480px){#hsYtGosPanel .ag-dist-seasons button{font-size:11.5px;padding-left:2px;padding-right:2px;letter-spacing:-.1px}}
#hsYtGosPanel .ag-dist-total{margin:8px 0 4px;font-size:12px;color:#c9d6cd}#hsYtGosPanel .ag-dist-total b{color:#eef5f0;font-size:13px}
#hsYtGosPanel .ag-dist-about{margin-top:8px}#hsYtGosPanel .ag-dist-about p{margin:6px 0;font-size:11.5px;line-height:1.45;color:#b9c7bd}
#hsYtGosPanel .ag-dist-uses b{margin-left:auto;font-weight:650;color:#bee7c3}
#hsYtGosPanel .ag-dist small{font-size:11px;color:#b4c4bd;line-height:1.4}
#hsYtGosPanel .ag-dist input,#hsYtGosPanel .ag-rtoggle input{height:19px;width:19px;flex:none;accent-color:#74b888;cursor:pointer}
#hsYtGosPanel .ag-chk{display:grid;gap:8px;padding:11px 12px;border:1px solid #c98a1e;border-left:5px solid #f0a52a;border-radius:9px;background:#3a2b0f;color:#f6e6c4}
#hsYtGosPanel .ag-chk-top{display:flex;justify-content:space-between;gap:8px;align-items:flex-start}
#hsYtGosPanel .ag-chk-top b{font-size:15px;color:#fff3d6}
#hsYtGosPanel .ag-chk-top small{display:block;margin-top:2px;color:#f2cf8a;font-size:12px}
#hsYtGosPanel .ag-badge{flex:none;padding:3px 8px;border-radius:999px;background:#f0a52a;color:#2a1c02;font-weight:700;font-size:11px;white-space:nowrap}
#hsYtGosPanel .ag-chk-row{display:grid;grid-template-columns:minmax(130px,auto) 1fr;gap:8px;font-size:13px}
#hsYtGosPanel .ag-chk-row b{color:#f2cf8a;font-weight:600}
#hsYtGosPanel .ag-chk-row span{color:#fff3d6;font-weight:600}
#hsYtGosPanel .ag-chk-warn{margin:0;padding:8px 9px;border-radius:7px;background:#4d3711;color:#ffe2a6;font-size:12.5px;line-height:1.4}
#hsYtGosPanel .ag-chk-why{margin:0;color:#fff3d6;font-size:12.5px;line-height:1.45}
#hsYtGosPanel .ag-chk-why b{color:#ffd27a}
#hsYtGosPanel .ag-chk-links{display:flex;flex-wrap:wrap;gap:6px 12px;font-size:12.5px}
#hsYtGosPanel .ag-chk-links a{color:#ffd27a;text-decoration:underline}
#hsYtGosPanel .ag-rgroup{display:grid;gap:7px}
#hsYtGosPanel .ag-rwarn{margin:0;color:#b9c9bd;font-size:12px;line-height:1.4}
#hsYtGosPanel .ag-rcard{display:grid;gap:8px;border:1px solid #394c3e;background:#202923;border-radius:9px;padding:10px 12px}
#hsYtGosPanel .ag-rhead{display:flex;gap:9px;align-items:center}
#hsYtGosPanel .ag-rhead>div{flex:1;min-width:0;display:grid;gap:3px}
#hsYtGosPanel .ag-rhead strong{color:#e5eee6;font-size:13px}
#hsYtGosPanel .ag-rhead>div>span{font-size:11.5px;color:#a9b9ad;line-height:1.4}
#hsYtGosPanel .ag-rhead a{font-size:12px}
#hsYtGosPanel .ag-swatch{width:11px;height:11px;border-radius:3px;flex:none}
#hsYtGosPanel .ag-swatch.closed{background:#e45762}
#hsYtGosPanel .ag-swatch.restricted{background:#e9aa4f}
#hsYtGosPanel .ag-swatch.note{background:#8fa9c9}
#hsYtGosPanel .ag-rtoggle{display:grid;place-items:center;min-width:32px;min-height:32px;cursor:pointer}
#hsYtGosPanel details.ag-more>summary,#hsYtGosPanel details.ag-pairs>summary{display:flex;align-items:center;justify-content:space-between;list-style:none;cursor:pointer;min-height:42px;font-weight:650;color:#bce1c5;gap:8px;font-size:13px}
#hsYtGosPanel details.ag-more>summary::-webkit-details-marker,#hsYtGosPanel details.ag-pairs>summary::-webkit-details-marker{display:none}
#hsYtGosPanel details.ag-more>summary:after,#hsYtGosPanel details.ag-pairs>summary:after{content:'+';font-size:18px;font-weight:400}
#hsYtGosPanel details.ag-more[open]>summary:after,#hsYtGosPanel details.ag-pairs[open]>summary:after{content:'−'}
#hsYtGosPanel details.ag-more>div{display:grid;gap:7px;padding-bottom:4px}
#hsYtGosPanel details.ag-pairs{border-block:1px solid #35443b;padding:0 2px}
#hsYtGosPanel .ag-compare{display:flex;align-items:center;justify-content:space-between;gap:10px;font-size:13px;color:#dce7de;margin:2px 0 8px}
#hsYtGosPanel .ag-compare select{flex:1;background:#242f28;color:#edf4ee;font-size:15px;padding:6px 10px;min-height:40px;border:1px solid #506455;border-radius:7px;color-scheme:dark}
#hsYtGosPanel .ag-compare button,#hsYtGosPanel .ag-chip{border:1px solid #486852;background:#253d2d;color:#cbead0;border-radius:7px;min-height:40px;padding:6px 12px;font-size:13px;cursor:pointer}
#hsYtGosPanel .ag-chip{min-height:24px;padding:0 6px;margin-left:4px;font-size:12px}
#hsYtGosPanel table{border-collapse:collapse;width:100%;font-variant-numeric:tabular-nums;font-size:13px;margin:0 0 8px}
#hsYtGosPanel td,#hsYtGosPanel th{padding:8px 4px;border-bottom:1px solid #334137;text-align:right;color:#dce7de}
#hsYtGosPanel th{color:#b3c2b7;font-weight:600}
#hsYtGosPanel tr>:first-child{text-align:left}
#hsYtGosPanel th small{font-weight:400;color:#8fa196}
#hsYtGosPanel .ag-box{border:1px solid #394c3e;background:#202923;border-radius:9px;padding:12px;display:grid;gap:8px}
#hsYtGosPanel .ag-box .ag-legend{display:flex}
#hsYtGosPanel .ag-tl-head{display:flex;justify-content:space-between;align-items:flex-end;gap:10px}
#hsYtGosPanel .ag-tl-head span{display:block;font-size:14px;color:#dfe9e0}
#hsYtGosPanel .ag-tl-head b{display:block;font-size:24px;font-weight:750;letter-spacing:-.02em;color:#dcb877;line-height:1.2}
#hsYtGosPanel .ag-tl-head small{display:block;font-size:12px;color:#a9b9ad;margin-top:2px}
#hsYtGosPanel .ag-tl-head .r{text-align:right;flex:none}
#hsYtGosPanel .ag-tl-head .r b{color:#acd2b4}
#hsYtGosPanel .ag-tl{padding:12px 12px 8px;gap:0}
#hsYtGosPanel .ag-tl-body{position:relative;display:grid;gap:3px;padding-top:16px}
#hsYtGosPanel .ag-tl-grid{position:absolute;top:16px;bottom:0;width:1px;background:#2f3b33}
#hsYtGosPanel .ag-tl-today{position:absolute;top:0;bottom:0;width:0;border-left:2px dashed #e9edf0;z-index:2}
#hsYtGosPanel .ag-tl-today span{position:absolute;top:0;left:4px;font-size:10px;font-weight:700;color:#e9edf0;white-space:nowrap}
#hsYtGosPanel .ag-tl-label{position:relative;z-index:1;font-size:12.5px;font-weight:650;color:#e4eee5;margin-top:6px;line-height:1.3}
#hsYtGosPanel .ag-tl-label small{display:block;font-size:11px;font-weight:400;color:#a9b9ad}
#hsYtGosPanel .ag-tl-lane{position:relative;height:24px;background:#151c17;border-radius:5px}
#hsYtGosPanel .ag-tl-bar{position:absolute;top:2px;bottom:2px;border-radius:4px;overflow:hidden;min-width:3px;z-index:1}
#hsYtGosPanel .ag-tl-bar em{display:block;font-style:normal;font-size:10.5px;font-weight:700;color:#0c120e;line-height:20px;padding:0 6px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#hsYtGosPanel .ag-tl-axis{position:relative;height:18px;margin-top:6px;font-size:10.5px;color:#9fb0a6}
#hsYtGosPanel .ag-tl-axis span{position:absolute;top:0;transform:translateX(-50%);white-space:nowrap}
#hsYtGosPanel .ag-tl-axis span:first-child{transform:none}
#hsYtGosPanel .ag-tl-legend{display:flex!important}
#hsYtGosPanel .ag-today-key{background:none!important;border-left:2px dashed #e9edf0;width:2px!important;height:12px!important;border-radius:0!important}
#hsYtGosPanel .ag-tl-key{display:grid;gap:8px}
#hsYtGosPanel .ag-tl-key div{display:flex;gap:9px;align-items:flex-start;font-size:13px;color:#dfe9e0}
#hsYtGosPanel .ag-tl-key i{width:11px;height:11px;border-radius:3px;flex:none;margin-top:4px}
#hsYtGosPanel .ag-tl-key small{font-size:11.5px;color:#a9b9ad}
#hsYtGosPanel .ag-bars{display:flex;align-items:flex-end;gap:3px;height:96px;border-bottom:1px solid #3a4b3e}
#hsYtGosPanel .ag-bars i{flex:1;background:#4f9e66;border-radius:3px 3px 0 0;min-height:1px}
#hsYtGosPanel .ag-bars i:last-child{background:#8ac996}
#hsYtGosPanel .ag-bars i.is-null{background:repeating-linear-gradient(45deg,#2b3632 0 3px,transparent 3px 6px)}
#hsYtGosPanel .ag-bars-x{display:flex;justify-content:space-between;font-size:10.5px;color:#8a9a92}
#hsYtGosPanel .ag-stat{display:grid;grid-template-columns:repeat(3,1fr);gap:6px}
#hsYtGosPanel .ag-stat div{display:grid;gap:2px}
#hsYtGosPanel .ag-pha-top{display:flex;justify-content:space-between;align-items:flex-start;gap:8px}
#hsYtGosPanel .ag-pha-top b{font-size:15px;color:#e4eee5}
#hsYtGosPanel .ag-pha-top small{display:block;font-size:12px;color:#a9b9ad;margin-top:2px}
#hsYtGosPanel .ag-pha .ag-stat b{font-size:16px}
#hsYtGosPanel .ag-stat b{font-size:18px;color:#acd2b4}
#hsYtGosPanel .ag-stat span{font-size:11px;color:#a9b9ad}
#hsYtGosPanel footer{font-size:11px;color:#92a398;border-top:1px solid #334239;padding-top:8px;line-height:1.45}
@media (max-width:760px){
html body.hs-yt-gos #fullMapControlStack,html body.hs-yt-gos #hsBrCluster.hs-br-cluster,html body.hs-yt-gos #hsBrCluster .hs-zoom-grp .hs-bb,html body.hs-yt-gos #fullMapMap3DToggleBtn{display:none!important;visibility:hidden!important}
html body.hs-yt-gos .hs-map-current,html body.hs-yt-gos .hs-map-crosslink,html body.hs-yt-gos .hs-map-switch{display:none!important}
#hsYtGosLegend{display:none!important}
#hsYtGosPanel{--ag-h:45dvh;top:auto;left:8px;right:8px;bottom:68px;width:auto;height:min(var(--ag-h),calc(100dvh - 190px));border:1px solid rgba(255,255,255,.12);border-radius:14px;box-shadow:0 -10px 34px rgba(0,0,0,.5);transition:height .22s}
#hsYtGosPanel[data-snap=full]{--ag-h:90dvh}
#hsYtGosPanel[data-snap=peek]{--ag-h:104px;overflow:hidden}
#hsYtGosPanel.is-closed{transform:none;visibility:visible}
#hsYtGosPanel .ag-grip{position:sticky;top:0;z-index:25;display:flex;align-items:center;justify-content:center;gap:10px;width:100%;height:44px;border:0;border-bottom:1px solid #2d3a31;background:#1a231e;color:#bad1bf;font-weight:600;font-size:12px;cursor:ns-resize;touch-action:none;user-select:none}
#hsYtGosPanel .ag-grip:before{content:'';height:4px;width:38px;background:#7c9081;border-radius:6px}
#hsYtGosPanel .ag-tabs{top:44px}
#hsYtGosPanel .ag-header{padding:9px 12px 0}
#hsYtGosPanel .ag-heading strong{font-size:19px}
#hsYtGosPanel .ag-icon{width:44px;height:44px}
#hsYtGosPanel .ag-field select{font-size:16px;min-height:44px}
#hsYtGosPanel .ag-tabs button{min-height:44px}
#hsYtGosPanel .ag-body{padding:12px}
#hsYtGosPanel .ag-legend{display:flex}
#hsYtGosPanel .ag-chk-row{grid-template-columns:1fr;gap:2px}
#hsYtGosReopen{display:none!important}
}
`;
    document.head.appendChild(css);
  }

  // ---- panel ----
  function panel() {
    let p = document.getElementById('hsYtGosPanel');
    if (p) return p;
    const host = document.getElementById('mapPage') || document.body;
    p = document.createElement('aside');
    p.id = 'hsYtGosPanel';
    p.dataset.snap = 'half';
    p.setAttribute('aria-label', 'Yukon general seasons');
    p.innerHTML = '<button type="button" class="ag-grip" aria-label="Resize panel">Expand</button>' +
      '<header class="ag-header"><div class="ag-heading"><div><small id="hsYtGosKicker">Yukon · GOS</small><strong id="hsYtGosTitle">Yukon</strong></div>' +
      '<button type="button" class="ag-back" data-ag-back hidden></button><button type="button" class="ag-icon" data-ag-close aria-label="Close panel">×</button></div>' +
      '<button type="button" class="ag-edit" data-ag-edit aria-expanded="false" hidden></button>' +
      '<div class="ag-filters" id="hsYtGosFilters"><div class="ag-pair"><label class="ag-field"><span>Species</span><select id="hsYtGosSp"></select></label>' +
      '<label class="ag-field"><span>Class</span><select id="hsYtGosCls"></select></label></div>' +
      '<div class="ag-pair"><label class="ag-field"><span>Zone</span><select id="hsYtGosZone"></select></label><label class="ag-field"><span>Subzone</span><select id="hsYtGosWmu"></select></label></div></div></header>' +
      '<div class="ag-tabs" role="tablist">' + ['seasons', 'harvest', 'timing'].map(t => '<button type="button" role="tab" data-ag-tab="' + t + '">' + t[0].toUpperCase() + t.slice(1) + '</button>').join('') + '</div>' +
      '<div class="ag-body" id="hsYtGosBody"></div>';
    host.appendChild(p);
    const reopen = document.createElement('button');
    reopen.id = 'hsYtGosReopen'; reopen.type = 'button'; reopen.hidden = true; reopen.textContent = '‹ Seasons';
    reopen.addEventListener('click', () => openPanel(true));
    host.appendChild(reopen);
    const legend = document.createElement('div');
    legend.id = 'hsYtGosLegend';
    host.appendChild(legend);
    p.querySelector('#hsYtGosSp').addEventListener('change', e => { st.sp = e.target.value; st.cls = ''; st.edit = false; render(); paint(); });
    p.querySelector('#hsYtGosCls').addEventListener('change', e => { st.cls = e.target.value; render(); paint(); });
    p.querySelector('#hsYtGosWmu').addEventListener('change', e => e.target.value ? select(e.target.value, true) : selectZone(st.zone, true));
    p.querySelector('#hsYtGosZone').addEventListener('change', e => selectZone(e.target.value, true));
    p.addEventListener('change', e => {
      if (e.target.matches('[data-ag-hv-series]')) { st.hvKey = e.target.value; render(); paint(); return; }
      if (e.target.matches('[data-ag-hv-period]')) { const a = hvActive(); if (a) st.hvPeriods[a[0]] = +e.target.value; render(); paint(); return; }
      if (e.target.matches('[data-ag-dist]')) { st.dist = e.target.checked; if (!st.dist) { st.herds = false; st.licks = false; } render(); paint(); window.dispatchEvent(new CustomEvent('hs:distribution-change', { detail: { enabled: st.dist, province: 'YT' } })); return; }
      if (e.target.matches('[data-ag-licks]')) { st.licks = e.target.checked; render(); paint(); return; }
      if (e.target.matches('[data-ag-herds]')) { st.herds = e.target.checked; render(); paint(); return; }
      const lay = e.target.closest('[data-ag-layer]');
      if (lay) { st.layers[lay.dataset.agLayer] = lay.checked; paint(); render(); }
    });
    p.addEventListener('click', e => {
      if (e.target.closest('.ag-grip')) { snap(p.dataset.snap === 'half' ? 'full' : p.dataset.snap === 'full' ? 'peek' : 'half'); return; }
      const t = e.target.closest('[data-ag-tab]');
      if (t) { st.tab = t.dataset.agTab; render(); paint(); p.scrollTop = Math.min(p.scrollTop, p.querySelector('.ag-tabs').offsetTop); return; }
      if (e.target.closest('[data-ag-edit]')) { st.edit = !st.edit; render(); return; }
      if (e.target.closest('[data-ag-close]')) { openPanel(false); return; }
      const sp = e.target.closest('[data-ag-sp]');
      if (sp) { e.preventDefault(); st.sp = sp.dataset.agSp; st.cls = ''; render(); paint(); return; }
      const rm = e.target.closest('[data-ag-uncompare]');
      if (rm) { st.compare = st.compare.filter(u => u !== rm.dataset.agUncompare); render(); return; }
      if (e.target.closest('[data-ag-compare-add]')) { addCompare(); return; }
      const zb = e.target.closest('[data-ag-zone]');
      if (zb) { e.preventDefault(); selectZone(zb.dataset.agZone, true); return; }
      const ds = e.target.closest('[data-ag-dist-season]');
      if (ds) { st.distSeason = ds.dataset.agDistSeason; render(); paint(); return; }
      const dv = e.target.closest('[data-ag-dist-view]');
      if (dv) { st.distView = dv.dataset.agDistView; render(); paint(); return; }
      const b = e.target.closest('[data-ag-wmu]');
      if (b) { e.preventDefault(); select(b.dataset.agWmu, true); return; }
      if (e.target.closest('[data-ag-back]')) { if (st.wmu) selectZone(st.zone, true); else if (st.zone) selectZone('', true); else { st.sp = ''; st.cls = ''; render(); paint(); } }
    });
    p.addEventListener('toggle', e => { if (e.target.matches('details.ag-pairs')) st.pairOpen = e.target.open; }, true);
    // Drag the grip to resize the mobile sheet (same three heights as the BC sheet).
    const grip = p.querySelector('.ag-grip');
    grip.addEventListener('pointerdown', e => {
      if (window.innerWidth > 760) return;
      const y0 = e.clientY; let moved = false;
      const mv = ev => { if (Math.abs(ev.clientY - y0) > 8) moved = true; };
      const up = ev => { removeEventListener('pointermove', mv); removeEventListener('pointerup', up);
        if (!moved) return; const dy = ev.clientY - y0, order = ['peek', 'half', 'full'], i = order.indexOf(p.dataset.snap);
        snap(order[Math.max(0, Math.min(2, i + (dy < -40 ? 1 : dy > 40 ? -1 : 0)))]); grip.dataset.dragged = '1'; setTimeout(() => delete grip.dataset.dragged, 0); };
      addEventListener('pointermove', mv); addEventListener('pointerup', up);
    });
    grip.addEventListener('click', e => { if (grip.dataset.dragged) e.stopImmediatePropagation(); }, true);
    return p;
  }
  function snap(s) {
    const p = panel(); p.dataset.snap = s;
    const g = p.querySelector('.ag-grip');
    g.textContent = s === 'full' ? 'Collapse' : 'Expand';
    g.setAttribute('aria-label', (s === 'peek' ? 'Peek' : s === 'half' ? 'Half open' : 'Full height') + '. Resize panel');
    if (s === 'peek') p.scrollTop = 0;
  }
  function openPanel(on) {
    st.open = on;
    const p = panel(), mobile = window.innerWidth <= 760;
    if (mobile) { snap(on ? 'half' : 'peek'); p.classList.remove('is-closed'); document.getElementById('hsYtGosReopen').hidden = true; return; }
    p.classList.toggle('is-closed', !on);
    document.body.classList.toggle('hs-yt-gos-closed', !on && st.active);
    document.getElementById('hsYtGosReopen').hidden = on || !st.active;
  }
  function addCompare() {
    const i = document.getElementById('hsYtGosCompareIn');
    const v = String(i?.value || '').trim().replace(/[–—]/g, '-');
    if (v && data.wmus.includes(v) && v !== st.wmu && !st.compare.includes(v)) st.compare = [...st.compare, v].slice(-3);
    st.pairOpen = true;
    render();
  }

  // ---- seasons tab ----
  // PHA = Permit Hunt Authorization lottery (the Yukon draw). "Permit required" = a permit you apply for, no lottery (elk, wood bison).
  const METHOD = s => s.draw ? ['draw', 'PHA lottery'] : s.permit ? ['permit', 'Permit required'] : s.kind === 'archery' ? ['bow', 'Bow only'] : ['any', 'General licence'];
  const METHOD_LONG = s => s.draw ? 'Permit Hunt Authorization (PHA) lottery only' : s.permit ? 'Permit required (no lottery)' : s.kind === 'archery' ? 'Bow hunting only' : 'General licence and seals';
  const COLOR = s => s.draw ? '#4f6ee0' : s.permit ? '#2fa3a8' : s.kind === 'archery' ? '#c9a548' : '#32b66b';
  const bookLink = r => link(PDF + '#page=' + r.page, BOOK + ' · p. ' + r.bookPage + ' ↗');
  function seasonCard(r, s, d, wmu) {
    const [m, label] = METHOD(s);
    const ref = '<div class="ag-ref"><b>Season · ' + esc(METHOD_LONG(s)) + '</b>' +
      (r.bag ? '<p>Bag limit · ' + esc(r.bag) + '</p>' : '') +
      (s.note ? '<p>' + esc(s.note) + '</p>' : '') + (r.notes || []).map(n => '<p>' + esc(n) + '</p>').join('') +
      (r.partial ? '<p>Only part of some subzones is open; see the booklet map for the exact area.</p>' : '') +
      '<p>Listed for subzones · ' + esc(r.unitsText) + '</p><p>' + bookLink(r) + '</p></div>';
    const date = d ? fmt(d) : 'Dates on permit';
    const ord = ordersFor(r.species, wmu)[0];
    const warn = [ord ? 'Closed early ' + ord.effective + ' (' + ord.id + ')' : '', s.note && /threshold|closure|only if/i.test(s.note) ? s.note : '', r.partial ? 'Part of subzone only' : ''].filter(Boolean).join(' · ');
    return '<details class="ag-season"><summary><span class="ag-season-title"><strong>' + esc(r.cls === 'Any' ? r.species : r.cls) + '</strong><span class="ag-method ' + m + '">' + esc(label) + '</span></span>' +
      '<span class="ag-season-date">' + esc(date) + '</span>' +
      (warn ? '<span class="ag-season-area">' + esc(warn) + '</span>' : '') +
      '<span class="ag-season-meta"><span>' + (d ? daysOf(d) + ' days' : 'Set by your permit') + (r.bag ? ' · Bag ' + esc(r.bag.replace(/\s*See section.*$/i, '').replace(/\.$/, '')) : '') + '</span><span>Limits &amp; source</span></span></summary>' + ref + '</details>';
  }
  function distinctDays(list) {
    const on = new Set();
    for (const r of list) for (const s of r.seasons) if (!s.draw && !s.permit) for (const d of s.dates) { const [a, b] = range(d); for (let i = a; i < b; i++) on.add(i); }
    return on.size;
  }
  const KIND = { 'guide-only': 'Booklet only', 'law-only': 'Law only', dates: 'Dates differ', draw: 'Permit hunt differs' };
  function checkCard(c) {
    const lc = data.lawcheck;
    return '<div class="ag-chk"><div class="ag-chk-top"><div><b>⚠ ' + esc(c.species) + '</b><small>' + (c.cls ? esc(c.cls) + ' · ' : '') + 'GMS ' + esc(dash(c.unit)) + ' · ' + esc(KIND[c.kind] || '') + '</small></div><span class="ag-badge">⚠ Rules don\'t match</span></div>' +
      '<div class="ag-chk-row"><b>Hunting booklet says</b><span>' + esc(c.guide) + '</span></div>' +
      '<div class="ag-chk-row"><b>The law says</b><span>' + esc(c.law) + '</span></div>' +
      '<p class="ag-chk-warn">⚠ The 2026–27 booklet and the Wildlife Regulation do not agree here, even after checking the law with every change up to ' + esc(lc.consolidatedTo) +
      ' and the 2025 adaptive management order. A newer Minister\'s order may explain it. Confirm with Environment Yukon (1-800-661-0408) before hunting.</p>' +
      '<p class="ag-chk-why"><b>Why:</b> ' + esc(c.why) + '</p>' +
      '<div class="ag-chk-links">' + (c.guidePage ? link(PDF + '#page=' + c.guidePage, 'Booklet · page ' + (c.guidePage - 4) + ' ↗') : '') +
      link(lc.law + '#page=' + c.lawPage, 'Wildlife Regulation · Schedule B' + (c.items && c.items.length ? ' item ' + c.items.join(', ') : '') + ' ↗') + '</div></div>';
  }
  function lawSummary() {
    const lc = data.lawcheck;
    if (!lc) return '';
    const by = {};
    for (const c of lc.cards) by[c.species] = (by[c.species] || 0) + 1;
    return '<div class="ag-section-title"><strong>Booklet vs law</strong><small class="is-warn">' + lc.cards.length + ' to check</small></div>' +
      '<p class="ag-note">Every season in the 2026–27 booklet was compared with Schedule B of the Wildlife Regulation (includes changes up to ' + esc(lc.consolidatedTo) + ')' +
      (lc.adaptive ? ' and the ' + link(lc.adaptive.url, lc.adaptive.title + ' (' + lc.adaptive.id + ')') : '') + '. ' +
      (lc.explained && lc.explained.length ? lc.explained.length + ' differences are explained by those orders or by the booklet itself (for example, a PHA area where no permits are issued is closed in practice). ' : '') +
      esc(lc.notCompared.join(', ')) + ' are not compared: ' + esc(lc.notComparedWhy) + '</p>' +
      (lc.orders || []).map(o => '<p class="ag-note"><b>' + esc(o.id) + '</b> · ' + esc(o.text) + ' ' + link(o.url, 'Order ↗') + '</p>').join('') +
      (lc.ordersChecked ? '<p class="ag-note">' + esc(lc.ordersChecked) + '</p>' : '') +
      '<table><tr><th>Species</th><th>Subzones to check</th></tr>' + Object.entries(by).sort((a, b) => b[1] - a[1]).map(([sp, n]) => '<tr><td><a href="#" data-ag-sp="' + esc(sp) + '">' + esc(sp) + '</a></td><td>' + n + '</td></tr>').join('') + '</table>';
  }
  const ordersFor = (sp, wmu) => (data.lawcheck?.orders || []).filter(o => (!sp || o.species === sp) && o.units.includes(wmu));
  const zoneNotes = wmu => (data.zoneNotes || []).filter(n => n.units.length ? n.units.includes(wmu) : String(n.zone) === String(wmu).split('-')[0]);
  const isClosed = p => p.label === 'No hunting';
  function layerToggles(list) {
    const n = list ? [list.filter(f => isClosed(f.properties)).length, list.filter(f => !isClosed(f.properties)).length] : null;
    const row = (key, cls, title, sub, count) => '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch ' + cls + '"></span><div><strong>' + title + '</strong><span>' + sub + (count == null ? '' : ' · ' + count + ' in this subzone') + '</span></div>' +
      '<label class="ag-rtoggle"><input type="checkbox" data-ag-layer="' + key + '"' + (st.layers[key] ? ' checked' : '') + ' aria-label="Show ' + title + ' on the map"></label></div></div>';
    return row('closed', 'closed', 'No hunting', 'National parks, Herschel Island, Kluane Wildlife Sanctuary, Ddhaw Ghro', n && n[0]) +
      row('restricted', 'restricted', 'Restricted', 'Fishing Branch (bears), Nisutlin River Delta (federal rules)', n && n[1]);
  }
  function closedMarkup(wmu) {
    const notes = zoneNotes(wmu);
    if (!closures) loadClosures();
    const list = closures ? closuresIn(wmu) : [];
    let cards = notes.map(n => '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch note"></span><div><strong>Zone ' + esc(n.zone) + ' rule</strong><span>' + esc(n.text) + '</span>' + link(PDF + '#page=' + (n.page + 4), 'Booklet p. ' + n.page + ' ↗') + '</div></div></div>').join('') +
      list.map(f => { const p = f.properties;
        return '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch ' + (isClosed(p) ? 'closed' : 'restricted') + '"></span><div><strong>' + esc(p.title) + '</strong><span>' + esc(p.label) + ' · ' + esc(p.detail) + '</span>' + link(PDF + '#page=' + (p.page + 4), 'Booklet p. ' + p.page + ' ↗') + '</div></div></div>'; }).join('');
    const ords = ordersFor('', wmu);
    const orderCards = ords.map(o => '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch closed"></span><div><strong>' + esc(o.id) + ' · ' + esc(o.title) + '</strong><span>' + esc(o.text) + '</span>' + link(o.url, 'Minister\'s order (PDF) ↗') + '</div></div></div>').join('');
    const n = list.length + notes.length + ords.length;
    return '<section class="ag-rgroup"><div class="ag-section-title"><strong>Closed &amp; restricted areas</strong><small>' + (closures ? n + ' for GMS ' + esc(dash(wmu)) : 'Loading…') + '</small></div>' +
      '<p class="ag-rwarn">Map layers. The rules apply even when a layer is hidden. Road corridors (Annie Lake Road, Takhini Hot Springs Road) are not drawn; check the booklet.</p>' +
      layerToggles(closures ? list : null) +
      ((cards = orderCards + cards) ? '<details class="ag-more"' + (n <= 4 || ords.length ? ' open' : '') + '><summary>Rules for GMS ' + esc(dash(wmu)) + ' (' + n + ')</summary><div>' + cards + '</div></details>'
        : closures ? '<p class="ag-empty">No park, sanctuary or special rule listed for GMS ' + esc(dash(wmu)) + '.</p>' : '') + '</section>';
  }
  function compareMarkup() {
    const units = [st.wmu, ...st.compare];
    let table = '';
    if (st.compare.length) {
      const status = unitStatus(st.sp, st.cls);
      const lbl = { open: 'Open', permit: 'Permit', draw: 'PHA only' };
      const rowsHtml = [
        ['Seasons', u => st.sp ? (lbl[status[u]] || 'Closed') : data.species.filter(x => unitStatus(x)[u] === 'open').length + ' species open'],
        ['Days open<br><small>general licence</small>', u => { const l = rowsFor(st.sp, st.cls).filter(r => r.units.includes(u)); return st.sp ? distinctDays(l) : '—'; }],
        ['Closed areas', u => closures ? closuresIn(u).length : '…'],
        ['Special rules', u => zoneNotes(u).length || '—'],
        ['Rules to check', u => checks(st.sp, u).length || '—'],
      ].map(([h, f]) => '<tr><th>' + h + '</th>' + units.map(u => '<td>' + f(u) + '</td>').join('') + '</tr>').join('');
      table = '<table><tr><th></th>' + units.map(u => '<th>' + esc(dash(u)) + (u === st.wmu ? '' : '<button type="button" class="ag-chip" data-ag-uncompare="' + u + '" aria-label="Remove ' + u + '">×</button>') + '</th>').join('') + '</tr>' + rowsHtml + '</table>';
    }
    const opts = data.wmus.filter(u => u !== st.wmu && !st.compare.includes(u)).map(u => '<option value="' + u + '">' + dash(u) + '</option>').join('');
    return '<details class="ag-pairs"' + (st.pairOpen || st.compare.length ? ' open' : '') + '><summary>Compare subzones</summary>' + table +
      '<div class="ag-compare"><span>Compare ' + esc(dash(st.wmu)) + ' with</span><select id="hsYtGosCompareIn" aria-label="Subzone to compare"><option value="">Choose…</option>' + opts + '</select><button type="button" data-ag-compare-add>Add</button></div></details>';
  }
  // while distribution is the primary layer (Seasons tab) the season shading is hidden, so its key is too
  const LEGEND = () => (st.sp && distOn() && st.tab !== 'harvest' ? '' : st.sp ? '<span><i style="background:linear-gradient(90deg,#4a8f5a 0 33%,#c49a35 0 66%,#7a8fd4 0)"></i>Subzones with a ' + esc(st.sp) + ' season (zone colour)</span><span><i style="background:#242828;border:1px solid #556259"></i>No season</span>' : '<span><i style="background:linear-gradient(90deg,#4a8f5a 0 33%,#c49a35 0 66%,#7a8fd4 0)"></i>Zones 1–11 · tap a zone</span><span><i style="background:#6e7573"></i>Zone 6 · closed</span>') +
    (st.layers.closed ? '<span><i style="background:#e45762"></i>No hunting</span>' : '') + (st.layers.restricted ? '<span><i style="background:#e9aa4f"></i>Restricted</span>' : '') + distLegend();
  const footer = () => '<footer>Seasons from the ' + link(PDF, BOOK) + ' (Government of Yukon). The booklet is a summary of the Wildlife Act and Wildlife Regulations; ' +
    (data.lawcheck ? 'every season was compared with ' + link(data.lawcheck.law, 'Schedule B of the Wildlife Regulation') + ' (includes changes up to ' + esc(data.lawcheck.consolidatedTo) + ') and the 2025 adaptive management order.' : 'these seasons have not yet been checked line by line against the regulations.') +
    (data.pha ? ' PHA numbers from the ' + link(data.pha.sheet, '2026 PHA data sheet') + ' and the 2026 PHA statistics (Government of Yukon).' : '') +
    ' Check closures, permits and Settlement Land rules before hunting.</footer>';
  function noSeason() {
    const here = data.species.filter(x => rowsFor(x).some(r => r.units.includes(st.wmu)));
    const park = (data.parkUnits || []).includes(st.wmu);
    return '<div class="ag-empty"><b>' + (park ? 'GMS ' + esc(dash(st.wmu)) + ' is inside a national park' : 'No ' + esc(st.sp || 'big game') + (st.cls ? ' (' + esc(st.cls) + ')' : '') + ' season in GMS ' + esc(dash(st.wmu))) + '</b>' +
      (park ? ': closed to licensed hunting.' : ' in the 2026–27 booklet.') + (here.length ? ' Seasons here:' : '') + '</div>' +
      (here.length ? '<div class="ag-choices">' + here.map(x => '<button type="button" class="ag-choice" data-ag-sp="' + esc(x) + '">' + esc(x) + '</button>').join('') + '</div>' : '') +
      (st.sp ? '<button type="button" class="ag-next" data-ag-sp="">Show every species in GMS ' + esc(dash(st.wmu)) + '</button>' : '');
  }
  const PHA_NOTE = '<p class="ag-note"><b>PHA</b> = Permit Hunt Authorization, the Yukon lottery. <b>Permit required</b> = apply for a permit, no lottery (elk, wood bison). Everything else needs a Yukon big game licence and seals.</p>';
  // ---- PHA lottery (2026 data sheet + statistics) ----
  const phaHunts = (sp, wmu) => (data.pha?.hunts || []).filter(h => (!sp || h.species === sp) && (!wmu || h.units.includes(wmu)) && (wmu || !st.zone || h.units.some(u => inZone(u))));
  const oneIn = h => h.applications ? (h.applications <= h.permits ? 'Everyone drew' : '1 in ' + Math.round(h.applications / h.permits)) : 'No figures';
  function huntCard(h) {
    return '<div class="ag-box ag-pha"><div class="ag-pha-top"><div><b>' + esc(h.code) + '</b><small>' + esc(h.species) + ' · ' + esc(h.season) + (h.bow ? ' · bow only' : '') + '</small></div>' +
      '<span class="ag-method draw">PHA lottery</span></div>' +
      '<div class="ag-stat"><div><b>' + h.permits + '</b><span>permits</span></div><div><b>' + (h.applications ?? '—') + '</b><span>applications</span></div><div><b>' + esc(oneIn(h)) + '</b><span>chance, 2026</span></div></div>' +
      '<p class="ag-note">Subzones · ' + esc(h.unitsText) + (h.partial ? ' (part of some subzones only)' : '') + (h.note ? '<br>' + esc(h.note) : '') + '</p></div>';
  }
  function yearsTable(sp) {
    const x = data.pha?.stats?.[sp];
    if (!x) return '';
    const rows = x.years.filter(y => Number.isInteger(y.years) && !y.note);
    return '<details class="ag-more"><summary>' + esc(sp) + ' draw odds by years applied (2026)</summary><div>' +
      '<p class="ag-note">' + esc(data.pha.weighting) + ' ' + esc(x.jointRule) + '</p><table><tr><th>Years applied</th><th>Applicants</th><th>Drew</th><th>Chance</th></tr>' +
      rows.map(y => '<tr><td>' + y.years + '</td><td>' + y.applicants + '</td><td>' + y.awarded + '</td><td class="' + (y.awarded ? 'o' : 'c') + '">' + (y.awarded ? Math.round(y.awarded / y.applicants * 100) + '%' : '0%') + '</td></tr>').join('') +
      '<tr><th>All</th><th>' + x.applicants + '</th><th>' + x.awarded + '</th><th>' + (x.awarded / x.applicants * 100).toFixed(1) + '%</th></tr></table>' +
      '<p class="ag-note">' + link(x.url, 'PHA statistics: ' + sp + ' (2026) ↗') + (x.weightingOnly ? ' · ' + x.weightingOnly + ' more applied for weighting only' : '') + '</p></div></details>';
  }
  function phaSection(sp, wmu) {
    const hs = phaHunts(sp, wmu);
    if (!hs.length) return '';
    const sps = [...new Set(hs.map(h => h.species))];
    return '<div class="ag-section-title"><strong>PHA lottery hunts · 2026</strong><small>' + hs.length + ' hunt' + (hs.length > 1 ? 's' : '') + '</small></div>' +
      (wmu ? hs.map(huntCard).join('') : '<table><tr><th>Hunt</th><th>Subzones</th><th>Permits</th><th>Apps</th><th>Chance</th></tr>' +
        hs.map(h => '<tr><td>' + esc(h.code) + '</td><td style="text-align:left;white-space:normal;font-size:12px">' + esc(h.unitsText) + '</td><td>' + h.permits + '</td><td>' + (h.applications ?? '—') + '</td><td class="d">' + esc(oneIn(h)) + '</td></tr>').join('') + '</table>') +
      sps.map(yearsTable).join('') +
      '<p class="ag-note">Applications closed ' + esc(data.pha.deadline) + '. ' + link(data.pha.sheet, '2026 PHA data sheet ↗') + '</p>';
  }
  // ---- zones ----
  const STATUS_COLS = [['open', 'Open', 'o'], ['permit', 'Permit', 'p'], ['draw', 'PHA', 'd'], ['closed', 'Closed', 'c']];
  function zoneCounts(sp, cls, z) {
    const status = unitStatus(sp, cls), c = { open: 0, permit: 0, draw: 0, closed: 0 };
    for (const u of zoneInfo(z)?.units || []) c[status[u] || 'closed']++;
    return c;
  }
  const countCells = c => STATUS_COLS.map(([k, , cl]) => '<td class="' + (c[k] ? cl : 'c') + '">' + (c[k] || '—') + '</td>').join('');
  const countHead = first => '<tr><th>' + first + '</th>' + STATUS_COLS.map(([, h]) => '<th>' + h + '</th>').join('') + '</tr>';
  function zoneButtons() {
    return '<div class="ag-section-title"><strong>Game Management Zones</strong><small>' + data.zones.length + ' zones · ' + data.wmus.length + ' subzones</small></div>' +
      '<div class="ag-choices">' + data.zones.map(z => '<button type="button" class="ag-choice' + (z.closed ? ' is-closed' : '') + '" data-ag-zone="' + z.zone + '"><span class="ag-zname"><i style="background:' + ZONE_COLORS[z.zone] + '"></i>Zone ' + z.zone + (z.closed ? ' · Closed' : '') + '</span></button>').join('') + '</div>' +
      '<p class="ag-note">Zone 6 is the Kluane Game Sanctuary, closed to licensed hunting. Tap a zone on the map or above, then a subzone for its seasons.</p>';
  }
  function byZoneTable() {
    return '<div class="ag-section-title"><strong>By zone</strong><small>subzones per zone</small></div><table>' + countHead('Zone') +
      data.zones.map(z => '<tr><td><a href="#" data-ag-zone="' + z.zone + '">Zone ' + z.zone + (z.closed ? ' · Closed' : '') + '</a></td>' + countCells(zoneCounts(st.sp, st.cls, z.zone)) + '</tr>').join('') + '</table>';
  }
  function zoneRules(z) {
    const notes = (data.zoneNotes || []).filter(n => String(n.zone) === String(z));
    const list = (closures?.features || []).filter(f => (f.properties.wmus || []).some(u => inZone(u, z)));
    const ords = (data.lawcheck?.orders || []).filter(o => o.units.some(u => inZone(u, z)));
    const n = notes.length + list.length + ords.length;
    if (!closures) loadClosures();
    const cards = ords.map(o => '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch closed"></span><div><strong>' + esc(o.id) + ' · ' + esc(o.title) + '</strong><span>' + esc(o.text) + '</span>' + link(o.url, 'Minister\'s order (PDF) ↗') + '</div></div></div>').join('') +
      notes.map(n => '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch note"></span><div><strong>Zone ' + esc(n.zone) + ' rule</strong><span>' + esc(n.text) + '</span>' + link(PDF + '#page=' + (n.page + 4), 'Booklet p. ' + n.page + ' ↗') + '</div></div></div>').join('') +
      list.map(f => { const q = f.properties;
        return '<div class="ag-rcard"><div class="ag-rhead"><span class="ag-swatch ' + (isClosed(q) ? 'closed' : 'restricted') + '"></span><div><strong>' + esc(q.title) + '</strong><span>' + esc(q.label) + ' · ' + esc(q.detail) + '</span>' + link(PDF + '#page=' + (q.page + 4), 'Booklet p. ' + q.page + ' ↗') + '</div></div></div>'; }).join('');
    return '<section class="ag-rgroup"><div class="ag-section-title"><strong>Closed &amp; restricted areas</strong><small>' + (closures ? n + ' in Zone ' + esc(z) : 'Loading…') + '</small></div>' +
      layerToggles(null) + (cards ? '<details class="ag-more"' + (n <= 4 ? ' open' : '') + '><summary>Rules in Zone ' + esc(z) + ' (' + n + ')</summary><div>' + cards + '</div></details>' : '') + '</section>';
  }
  function zoneTab() {
    const z = zoneInfo(st.zone);
    const legend = '<div class="ag-legend">' + LEGEND() + '</div>';
    const units = '<div class="ag-section-title"><strong>Subzones</strong><small>' + z.units.length + ' in Zone ' + z.zone + '</small></div><div class="ag-units">' + z.units.map(u => '<button type="button" data-ag-wmu="' + u + '">' + dash(u) + '</button>').join('') + '</div>';
    const chk = [...new Set(checks('').map(c => c.unit).filter(u => inZone(u)))].sort(byNum);
    const closedNote = z.closed ? '<div class="ag-empty"><b>Zone 6 is the Kluane Game Sanctuary: closed to licensed hunting.</b> The only exception is the Kluane Wildlife Sanctuary sheep permit hunt. ' + link(PDF + '#page=' + (z.page + 4), 'Booklet p. ' + z.page + ' ↗') + '</div>' : '';
    const table = '<div class="ag-section-title"><strong>Seasons in Zone ' + z.zone + '</strong><small>subzones per species</small></div><p class="ag-note">How many of the ' + z.units.length + ' subzones have a general season (Open), a permit hunt, a PHA lottery only, or no season.</p><table>' + countHead('Species') +
      data.species.map(sp => '<tr><td><a href="#" data-ag-sp="' + esc(sp) + '">' + esc(sp) + '</a></td>' + countCells(zoneCounts(sp, '', z.zone)) + '</tr>').join('') + '</table>';
    return legend + closedNote + (z.closed ? '' : table) + units +
      (chk.length ? '<div class="ag-section-title"><strong>⚠ Booklet and law don\'t match</strong><small class="is-warn">' + chk.length + ' subzones</small></div><p class="ag-note">Tap a subzone to see both versions and why.</p><div class="ag-units">' + chk.map(u => '<button type="button" class="is-check" data-ag-wmu="' + u + '">' + dash(u) + '</button>').join('') + '</div>' : '') +
      PHA_NOTE + zoneRules(z.zone) + footer();
  }
  function seasonsTab() {
    const legend = '<div class="ag-legend">' + LEGEND() + '</div>';
    if (st.wmu) {
      const list = rowsFor(st.sp, st.cls).filter(r => r.units.includes(st.wmu));
      const chk = checks(st.sp, st.wmu);
      const groups = new Map();
      for (const r of list) { if (!groups.has(r.species)) groups.set(r.species, []); groups.get(r.species).push(r); }
      const sections = [...groups].map(([sp, rs]) => {
        const cards = rs.flatMap(r => r.seasons.flatMap(s => (s.dates.length ? s.dates : ['']).map(d => seasonCard(r, s, d, st.wmu))));
        const warn = chk.some(c => c.species === sp);
        return '<div class="ag-section-title"><strong>' + esc(sp) + '</strong><small' + (warn ? ' class="is-warn">⚠ Check below · ' : '>') + cards.length + ' season' + (cards.length > 1 ? 's' : '') + '</small></div>' + cards.join('');
      }).join('');
      return (st.sp ? distCard() : '') + (list.length ? sections : noSeason()) +
        (st.sp && list.length ? '<div class="ag-total"><span>Days open on a general licence</span><strong>' + distinctDays(list) + '</strong></div>' : '') +
        (list.length ? '<button type="button" class="ag-next" data-ag-tab="timing">See the season calendar →</button>' : '') +
        phaSection(st.sp, st.wmu) +
        compareMarkup() +
        (chk.length ? '<div class="ag-section-title"><strong>Booklet vs law</strong><small class="is-warn">' + chk.length + ' to check</small></div>' + chk.map(checkCard).join('') : '') +
        closedMarkup(st.wmu) + footer();
    }
    if (!st.sp && st.zone && zoneInfo(st.zone)) return zoneTab();
    if (!st.sp) {
      return legend + (data.zones ? zoneButtons() : '') +
        '<div class="ag-section-title"><strong>Big Game</strong><small>' + data.species.length + ' species</small></div><div class="ag-choices">' + data.species.map(s => '<button type="button" class="ag-choice" data-ag-sp="' + esc(s) + '">' + esc(s) + '</button>').join('') + '</div>' +
        PHA_NOTE +
        '<section class="ag-rgroup"><div class="ag-section-title"><strong>Closed &amp; restricted areas</strong><small>Map layers</small></div>' + layerToggles(null) + '</section>' + lawSummary() + footer();
    }
    const status = unitStatus(st.sp, st.cls);
    const pick = k => Object.keys(status).filter(u => status[u] === k && inZone(u)).sort(byNum);
    const open = pick('open'), permit = pick('permit'), draw = pick('draw');
    const chkUnits = [...new Set(checks(st.sp).map(c => c.unit).filter(u => inZone(u)))].sort(byNum);
    const zInfo = st.zone ? zoneInfo(st.zone) : null, where = zInfo ? ' in Zone ' + zInfo.zone : ' in Yukon';
    const grid = (us, cls) => '<div class="ag-units">' + us.map(u => '<button type="button"' + (cls ? ' class="' + cls + '"' : '') + ' data-ag-wmu="' + u + '">' + dash(u) + '</button>').join('') + '</div>';
    const fold = (title, us, cls) => us.length > 40 ? '<details class="ag-more"><summary>' + title + ' (' + us.length + ' subzones)</summary><div>' + grid(us, cls) + '</div></details>' : '<div class="ag-section-title"><strong>' + title + '</strong><small>' + us.length + ' subzones</small></div>' + grid(us, cls);
    return legend + distCard() +
      (open.length ? fold('Open', open) : '<p class="ag-empty"><b>' + esc(st.sp) + (st.cls ? ' (' + esc(st.cls) + ')' : '') + ' has no general season' + where + '.</b> ' + (permit.length || draw.length ? 'You need a permit or a PHA lottery win to hunt it.' : 'Every subzone is closed.') + '</p>') +
      (permit.length ? fold('Permit required', permit, 'is-permit') : '') +
      (draw.length ? fold('PHA lottery only', draw, 'is-draw') : '') +
      (chkUnits.length ? '<div class="ag-section-title"><strong>⚠ Booklet and law don\'t match</strong><small class="is-warn">' + chkUnits.length + ' subzones</small></div><p class="ag-note">Tap a subzone to see both versions and why.</p>' + grid(chkUnits, 'is-check') : '') +
      phaSection(st.sp, '') + (data.zones && !zInfo ? byZoneTable() : '') + PHA_NOTE +
      (zInfo ? zoneRules(zInfo.zone) : '<section class="ag-rgroup"><div class="ag-section-title"><strong>Closed &amp; restricted areas</strong><small>Map layers</small></div>' + layerToggles(null) + '</section>') + footer();
  }

  // ---- timing tab: season timeline (licence year Apr 1 – Mar 31) ----
  const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  const dayLabel = t => { const d = new Date(T0 + t * 864e5); return MON[d.getUTCMonth()] + ' ' + d.getUTCDate(); };
  const todayIdx = () => Math.floor((Date.now() - T0) / 864e5);
  const methodShort = s => s.draw ? 'PHA lottery' : s.permit ? 'Permit' : s.kind === 'archery' ? 'Bow only' : 'General';
  function timeline(lanes) {
    const segs = lanes.flatMap(l => l.segs);
    if (!segs.length) return '';
    let lo = Math.min(...segs.map(x => x.a)), hi = Math.max(...segs.map(x => x.b));
    const span0 = hi - lo, pad = Math.max(4, Math.round(span0 * .04));
    lo = Math.max(0, lo - pad); hi = Math.min(SPAN, hi + pad);
    const span = hi - lo, pct = t => ((t - lo) / span * 100).toFixed(2) + '%';
    const ticks = [];
    for (let t = 0; t <= SPAN; t++) {
      const d = new Date(T0 + t * 864e5), dd = d.getUTCDate();
      if (t < lo || t > hi) continue;
      if (dd === 1 || (span <= 130 && dd === 15)) ticks.push(t);
    }
    const now = todayIdx();
    const grid = ticks.map(t => '<i class="ag-tl-grid" style="left:' + pct(t) + '"></i>').join('') +
      (now >= lo && now <= hi ? '<i class="ag-tl-today" style="left:' + pct(now) + '"><span>Today</span></i>' : '');
    const lanesHtml = lanes.map(l => '<div class="ag-tl-label">' + esc(l.label) + (l.sub ? '<small>' + esc(l.sub) + '</small>' : '') + '</div>' +
      '<div class="ag-tl-lane">' + l.segs.map(x => {
        const w = (x.b - x.a) / span * 100;
        return '<span class="ag-tl-bar" style="left:' + pct(x.a) + ';width:' + w.toFixed(2) + '%;background:' + COLOR(x.s) + '" title="' + esc(methodShort(x.s) + ' · ' + fmt(x.d) + ' · ' + (x.b - x.a) + ' days') + '">' +
          (w > 24 ? '<em>' + esc(w > 48 ? methodShort(x.s) + ' · ' + fmt(x.d) : fmt(x.d)) + '</em>' : '') + '</span>'; }).join('') + '</div>').join('');
    let last = -1e9; const shown = ticks.filter(t => { const x = (t - lo) / span * 100; if (x - last < 17) return false; last = x; return true; });
    const axis = '<div class="ag-tl-axis">' + shown.map(t => '<span style="left:' + pct(t) + '">' + dayLabel(t) + '</span>').join('') + '</div>';
    return '<div class="ag-box ag-tl"><div class="ag-tl-body">' + grid + lanesHtml + '</div>' + axis + '</div>';
  }
  const segsOf = r => r.seasons.flatMap(s => s.dates.map(d => { const [a, b] = range(d); return { a, b, s, d, r }; }));
  function headline(list) {
    const now = todayIdx(), segs = list.flatMap(segsOf);
    const rank = x => (x.s.draw ? 2 : x.s.permit ? 1 : 0);  // a general season beats a permit, a permit beats the lottery
    const open = segs.filter(x => x.a <= now && now < x.b).sort((x, y) => rank(x) - rank(y) || x.b - y.b)[0];
    const next = segs.filter(x => x.a > now).sort((x, y) => x.a - y.a || rank(x) - rank(y))[0];
    const first = segs.slice().sort((x, y) => x.a - y.a)[0];
    const pick = open || next;
    const big = open ? (open.s.draw ? 'PHA holders only now' : open.s.permit ? 'Permit holders now' : 'Open now') : next ? dayLabel(next.a) : 'Closed';
    const lbl = open ? 'Open until ' + dayLabel(open.b - 1) : next ? 'Next opening' + (next.s.draw ? ' (PHA lottery)' : next.s.permit ? ' (permit)' : '') : 'This licence year\'s seasons are over';
    const sub = pick ? (st.sp ? '' : pick.r.species + ' · ') + (pick.r.cls === 'Any' ? '' : pick.r.cls + ' · ') + methodShort(pick.s)
      : first ? 'The first season opened ' + dayLabel(first.a) + ' 2026. Check the 2027–28 booklet for next year.' : '';
    const general = distinctDays(list);
    let other = 0;
    if (!general) { const on = new Set(); for (const x of segs) for (let i = x.a; i < x.b; i++) on.add(i); other = on.size; }
    return '<div class="ag-tl-head"><div><span>' + esc(lbl) + '</span><b>' + esc(big) + '</b>' + (sub ? '<small>' + esc(sub) + '</small>' : '') + '</div>' +
      '<div class="r"><b>' + (general || other) + '</b><small>' + (general ? 'days open<br>(general licence)' : 'days open<br>(permit or PHA)') + '</small></div></div>';
  }
  const tlLegend = '<div class="ag-legend ag-tl-legend"><span><i style="background:#32b66b"></i>General licence</span><span><i style="background:#c9a548"></i>Bow only</span><span><i style="background:#2fa3a8"></i>Permit</span><span><i style="background:#4f6ee0"></i>PHA lottery</span><span><i class="ag-today-key"></i>Today</span></div>';
  const tlNote = '<p class="ag-note">Yukon does not publish harvest by date, so this shows the 2026–27 legal season dates (licence year April 1 – March 31). BC\'s Timing tab uses BC harvest records.</p>';
  const lbl = r => (st.sp ? '' : r.species + (r.cls === 'Any' ? '' : ' · ')) + (r.cls === 'Any' ? (st.sp ? r.species : '') : r.cls);
  function timingTab() {
    if (st.wmu) {
      const list = rowsFor(st.sp, st.cls).filter(r => r.units.includes(st.wmu) && r.seasons.some(s => s.dates.length));
      if (!list.length) return '<p class="ag-empty">No dated seasons to show for GMS ' + esc(dash(st.wmu)) + '.</p>';
      const lanes = list.flatMap(r => r.seasons.filter(s => s.dates.length).map(s => ({ label: lbl(r), sub: METHOD_LONG(s), segs: s.dates.map(d => { const [a, b] = range(d); return { a, b, s, d }; }) })));
      return '<div class="ag-section-title"><strong>Season calendar</strong><small>GMS ' + esc(dash(st.wmu)) + ' · 2026–27</small></div>' +
        headline(list) + timeline(lanes) + tlLegend +
        '<div class="ag-tl-key">' + list.flatMap(r => r.seasons.flatMap(s => s.dates.map(d => '<div><i style="background:' + COLOR(s) + '"></i><span><b>' + esc(fmt(d)) + '</b> · ' + daysOf(d) + ' days<br><small>' + esc(lbl(r)) + ' · ' + esc(methodShort(s)) + '</small></span></div>'))).join('') + '</div>' +
        tlNote;
    }
    if (!st.sp) return '<p class="ag-empty">Choose a species or a subzone to see when seasons are open' + (st.zone ? ' in Zone ' + esc(st.zone) : '') + '.</p>';
    const groups = new Map();
    for (const r of rowsFor(st.sp, st.cls)) {
      if (!r.seasons.some(s => s.dates.length) || !r.units.some(u => inZone(u))) continue;
      const key = r.cls + '|' + JSON.stringify(r.seasons.map(s => [s.kind, s.draw, s.permit, s.dates]));
      const g = groups.get(key) || { r, units: new Set() };
      r.units.filter(u => inZone(u)).forEach(u => g.units.add(u)); groups.set(key, g);
    }
    const list = [...groups.values()].sort((a, b) => b.units.size - a.units.size);
    const unitsTxt = g => { const u = [...g.units].sort(byNum); return u.length + ' subzone' + (u.length > 1 ? 's' : '') + ' · ' + u.slice(0, 6).map(dash).join(', ') + (u.length > 6 ? '…' : ''); };
    const lanes = list.map(g => ({ label: g.r.cls === 'Any' ? st.sp : g.r.cls, sub: unitsTxt(g), segs: g.r.seasons.flatMap(s => s.dates.map(d => { const [a, b] = range(d); return { a, b, s, d }; })) }));
    return '<div class="ag-section-title"><strong>When ' + esc(st.sp) + ' seasons run' + (st.zone ? ' in Zone ' + esc(st.zone) : '') + '</strong><small>' + list.length + ' season pattern' + (list.length > 1 ? 's' : '') + '</small></div>' +
      headline(rowsFor(st.sp, st.cls).filter(r => r.units.some(u => inZone(u)))) + timeline(lanes) + tlLegend +
      '<p class="ag-note">Each row is one season pattern and the subzones that use it. Tap a subzone on the map for its own calendar.</p>' + tlNote;
  }

  // ---- toolbar species picker (same approach as Alberta: borrow #fullMapSpeciesSelect while Yukon is on, restore on exit) ----
  function onToolbarSpecies(e) { e.stopImmediatePropagation(); st.sp = e.target.value; st.cls = ''; st.edit = false; render(); paint(); }
  function toolbarSpecies(on) {
    const sel = document.getElementById('fullMapSpeciesSelect');
    if (!sel) return;
    if (on) {
      if (!st.saved) { st.saved = { html: sel.innerHTML, value: sel.value, onchange: sel.onchange, title: sel.title }; sel.onchange = null; sel.addEventListener('change', onToolbarSpecies, true); }
      // The map's own province code can refill this list after us (cold cache); check the content, not just the flag, and watch for it.
      if (!st.selObs && window.MutationObserver) { st.selObs = new MutationObserver(() => { if (st.active && data && !sel.querySelector('option[data-yt-gos-own]')) toolbarSpecies(true); }); st.selObs.observe(sel, { childList: true }); }
      if (data && (sel.dataset.ytGos !== '1' || !sel.querySelector('option[data-yt-gos-own]'))) {
        sel.innerHTML = '<option value="" data-yt-gos-own>All big game</option>' + data.species.map(x => '<option>' + esc(x) + '</option>').join('');
        sel.dataset.ytGos = '1'; sel.title = 'Show where this species has a season in Yukon';
      }
      if (data) sel.value = st.sp;
      const t = document.getElementById('hsSpeciesBtnText');
      if (t) t.textContent = st.sp || 'All big game';
    } else if (st.saved) {
      sel.removeEventListener('change', onToolbarSpecies, true);
      sel.innerHTML = st.saved.html; sel.value = st.saved.value; sel.onchange = st.saved.onchange; sel.title = st.saved.title;
      delete sel.dataset.ytGos; st.saved = null;
      const t = document.getElementById('hsSpeciesBtnText');
      if (t) t.textContent = (sel.options[sel.selectedIndex] || {}).text || 'All species';
    }
  }

  function render() {
    const p = panel();
    p.querySelectorAll('.ag-tabs [data-ag-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.agTab === st.tab)));
    const body = p.querySelector('#hsYtGosBody');
    if (!data) { body.innerHTML = '<p class="ag-empty">Loading Yukon seasons…</p>'; load().catch(() => { body.innerHTML = '<p class="ag-empty">Yukon season data could not be loaded.</p>'; }); return; }
    const spSel = p.querySelector('#hsYtGosSp'), clsSel = p.querySelector('#hsYtGosCls'), wSel = p.querySelector('#hsYtGosWmu');
    spSel.innerHTML = '<option value="">All big game</option>' + data.species.map(s => '<option' + (s === st.sp ? ' selected' : '') + '>' + esc(s) + '</option>').join('');
    const cl = st.sp ? classes(st.sp).filter(c => c !== 'Any') : [];
    clsSel.innerHTML = '<option value="">All classes</option>' + cl.map(c => '<option' + (c === st.cls ? ' selected' : '') + '>' + esc(c) + '</option>').join('');
    clsSel.disabled = st.tab === 'harvest' || cl.length < 2;
    const zSel = p.querySelector('#hsYtGosZone');
    zSel.innerHTML = '<option value="">All zones</option>' + (data.zones || []).map(z => '<option value="' + z.zone + '">Zone ' + z.zone + (z.closed ? ' · Closed' : '') + '</option>').join('');
    zSel.value = st.zone;
    if (wSel.dataset.zone !== String(st.zone) || !wSel.options.length) {
      wSel.innerHTML = '<option value="">' + (st.zone ? 'All in Zone ' + st.zone : 'All subzones') + '</option>' + data.wmus.filter(u => inZone(u)).map(u => '<option value="' + u + '">' + dash(u) + '</option>').join('');
      wSel.dataset.zone = String(st.zone);
    }
    wSel.value = st.wmu;
    p.querySelector('#hsYtGosKicker').textContent = (st.wmu ? zoneOf(st.wmu) : st.zone && st.sp ? 'Zone ' + st.zone : 'Yukon') + (st.tab === 'harvest' ? ' · Harvest' : ' · GOS');
    p.querySelector('#hsYtGosTitle').textContent = st.wmu ? 'GMS ' + dash(st.wmu) : st.sp ? st.sp : st.zone ? zoneTitle(st.zone) : 'Yukon';
    const back = p.querySelector('[data-ag-back]');
    back.hidden = !st.wmu && !st.zone && !st.sp;
    back.textContent = st.wmu ? (st.zone ? '← Zone ' + st.zone : '← All subzones') : st.zone ? '← All zones' : '← All species';
    const edit = p.querySelector('[data-ag-edit]');
    edit.hidden = !st.wmu;
    edit.textContent = (st.sp || 'All big game') + (st.cls ? ' · ' + st.cls : '') + ' · Change selection';
    edit.setAttribute('aria-expanded', String(!!st.edit));
    p.querySelector('#hsYtGosFilters').hidden = !!st.wmu && !st.edit;
    body.innerHTML = st.tab === 'timing' ? timingTab() : st.tab === 'harvest' ? harvestTab() : seasonsTab();
    const lg = document.getElementById('hsYtGosLegend');
    if (lg) { lg.innerHTML = st.tab === 'harvest' ? hvLegend() : LEGEND(); lg.hidden = !st.active; }
    if (st.active) toolbarSpecies(true);
  }

  // ---- harvest tab ----
  // Values are the report's classes: 0 = none, 1-4 = the report's annual-average ranges, null = too small to read on its map.
  const hvSeries = sp => Object.entries(harvest?.species || {}).filter(([, v]) => !sp || v.species === sp);
  // Match the BC harvest palette (low green, high red/purple); values are ordinal report bins, never invented counts.
  const HV_COLORS = ['#26342b','#468f58','#dfcb58','#e28d42','#c45145'];
  const HV_UNKNOWN = '#758391';
  const hvActive = () => { const a = st.sp ? hvSeries(st.sp) : []; return a.find(([k]) => k === st.hvKey) || a[0] || null; };
  const hvPeriod = (k, s) => Number.isInteger(st.hvPeriods[k]) && st.hvPeriods[k] >= 0 && st.hvPeriods[k] < s.periods.length ? st.hvPeriods[k] : s.periods.length - 1;
  const hvClass = (s, u, i) => s.units[u] ? (s.units[u][i] ?? -1) : 0;
  function hvLegend() {
    const a = hvActive();
    if (!a) return '<span>Choose a species with published harvest data</span>';
    const [k,s] = a, i = hvPeriod(k,s);
    const item = (color,label) => '<span><i style="background:' + color + '"></i>' + esc(label) + '</span>';
    return '<span><b>' + esc(s.periods[i]) + ' · average harvest/year</b></span>' +
      item(HV_COLORS[0], 'None reported') + s.classes.map((_, i) => item(HV_COLORS[i+1], hvRange(s,i+1).replace(' a year',''))).join('') + item(HV_UNKNOWN,'Unclear');
  }
  function hvControls() {
    const a = hvActive();
    if (!a) return '';
    const [k,s] = a, i = hvPeriod(k,s), choices = hvSeries(st.sp);
    const option = (v,l,sel) => '<option value="' + esc(v) + '"' + (sel ? ' selected' : '') + '>' + esc(l) + '</option>';
    return '<div class="ag-box ag-hv-controls"><div class="ag-section-title"><strong>Harvest heatmap</strong><small>Average per year</small></div>' +
      (choices.length > 1 ? '<label class="ag-field"><span>Caribou population</span><select data-ag-hv-series aria-label="Caribou population">' + choices.map(([key,v])=>option(key,v.label,key===k)).join('') + '</select></label>' : '') +
      '<label class="ag-field"><span>Reporting period</span><select data-ag-hv-period aria-label="Harvest reporting period">' + s.periods.map((v,j)=>option(j,v,j===i)).join('') + '</select></label>' +
      '<div class="ag-hv-legend">' + hvLegend() + '</div><p class="ag-note">Licensed harvest, not hunter success or animal density. Grey indicates an unreadable map area.</p></div>';
  }
  const hvRange = (s, c) => {
    if (c == null) return 'Unclear';
    if (!c) return 'None';
    const [lo, hi] = s.classes[c - 1];
    return (lo ? lo + ' to ' + hi : 'Up to ' + hi) + ' a year';
  };
  function hvBars(s, row) {
    return '<div class="ag-bars ag-hv-bars" role="img" aria-label="Harvest class by period">' + row.map((c, i) =>
      '<i class="' + (c == null ? 'is-null' : '') + '" style="height:' + (c == null ? 100 : Math.max(1, c / 4 * 100)) + '%" title="' + esc(s.periods[i] + ': ' + hvRange(s, c)) + '"></i>').join('') + '</div>' +
      '<div class="ag-bars-x"><span>' + esc(s.periods[0]) + '</span><span>' + esc(s.periods[s.periods.length - 1]) + '</span></div>';
  }
  function hvUnitBlock(key, s, wmu) {
    const row = s.units[wmu] || s.periods.map(() => 0);
    const li = hvPeriod(key,s);
    const allUnclear = row.every(c => c == null);
    return '<div class="ag-section-title"><strong>' + esc(s.label) + '</strong><small>GMS ' + esc(dash(wmu)) + ' · ' + esc(s.periods[0]) + ' to ' + esc(s.periods[s.periods.length - 1]) + '</small></div><div class="ag-box">' +
      (allUnclear ? '<p class="ag-note">' + ((harvest.roadCovered || []).includes(wmu) ? 'A highway is drawn over this narrow subzone on the report\'s map, so its harvest can\'t be read.' : 'This subzone is too small to read on the report\'s map.') + '</p>' :
      '<div class="ag-stat"><div><b>' + esc(hvRange(s, row[li]).replace(' a year', '')) + '</b><span>Harvest a year, ' + esc(s.periods[li]) + '</span></div>' +
      '<div><b>' + row.filter(c => c > 0).length + ' of ' + row.length + '</b><span>Periods with harvest</span></div></div>' + hvBars(s, row)) +
      '<table><tr><th>Period</th><th>Harvest (average a year)</th></tr>' + row.map((c, i) => [s.periods[i], c]).reverse().map(([per, c]) =>
        '<tr><td>' + esc(per) + '</td><td>' + esc(hvRange(s, c)) + '</td></tr>').join('') + '</table>' +
      '<p class="ag-note">' + esc(s.who) + '.</p></div>';
  }
  function hvTop(key, s) {
    const i = hvPeriod(key,s), n = i + 1;
    const rows = Object.entries(s.units).filter(([u]) => !st.zone || inZone(u, st.zone))
      .map(([u, r]) => ({ u, c: r[n - 1], prev: r[n - 2], tot: r.slice(0,n).reduce((a, c) => a + (c || 0), 0) }))
      .filter(x => x.c).sort((a, b) => b.c - a.c || b.tot - a.tot || byNum(a.u, b.u));
    const trend = x => n < 2 || x.prev == null || x.prev === x.c ? '–' : x.c > x.prev ? '↑' : '↓';
    if (!rows.length) return '<div class="ag-section-title"><strong>' + esc(s.label) + '</strong></div><p class="ag-empty">No subzone ' + (st.zone ? 'in Zone ' + esc(st.zone) + ' ' : '') + 'had licensed ' + esc(s.label.toLowerCase().replace(/ \(.*/, '')) + ' harvest in ' + esc(s.periods[n - 1]) + '.</p>';
    return '<div class="ag-section-title"><strong>' + esc(s.label) + '</strong><small>' + rows.length + ' subzones with harvest, ' + esc(s.periods[n - 1]) + '</small></div><div class="ag-box"><table><tr><th>Subzone</th><th>Harvest a year</th><th title="Compared with ' + esc(s.periods[n - 2] || 'No earlier period') + '">' + (n > 1 ? 'vs ' + esc(s.periods[n - 2]) : 'Trend') + '</th></tr>' +
      rows.slice(0, 15).map(x => '<tr><td><a href="#" data-ag-wmu="' + esc(x.u) + '">' + esc(dash(x.u)) + '</a></td><td>' + esc(hvRange(s, x.c).replace(' a year', '')) + '</td><td>' + trend(x) + '</td></tr>').join('') + '</table>' +
      (rows.length > 15 ? '<p class="ag-note">Top 15 of ' + rows.length + '. Tap a subzone for its history since ' + esc(s.periods[0]) + '.</p>' : '<p class="ag-note">Tap a subzone for its history since ' + esc(s.periods[0]) + '.</p>') + '</div>';
  }
  function harvestTab() {
    if (!harvest) { loadHarvest(); return '<p class="ag-empty">Loading harvest data…</p>'; }
    if (harvest.failed) return '<p class="ag-empty">Harvest data could not be loaded.</p>';
    const src = '<footer>Source: ' + link(harvest.url, harvest.title) + ' (' + esc(harvest.publisher) + ', ' + esc(harvest.published) + '). ' +
      'Yukon publishes subzone harvest only as shaded maps, so each subzone shows the report\'s range for that period. "Unclear" means the subzone is too small to read on the map.</footer>';
    const skipped = st.sp && harvest.notPublished?.[st.sp];
    if (skipped) return '<p class="ag-empty">' + esc(skipped) + '</p>' + src;
    const series = hvSeries(st.sp);
    if (st.sp && !series.length) return '<p class="ag-empty">The Yukon harvest report does not map ' + esc(st.sp.toLowerCase()) + ' harvest by subzone.</p>' + src;
    if (st.wmu) {
      const list = st.sp ? series : series.filter(([, s]) => (s.units[st.wmu] || []).some(c => c !== 0));
      if (!list.length) return '<p class="ag-empty">No licensed big game harvest was recorded in GMS ' + esc(dash(st.wmu)) + ' from 1995 to 2023.</p>' + src;
      return hvControls() + list.map(([k, s]) => hvUnitBlock(k, s, st.wmu)).join('') + src;
    }
    if (!st.sp) return '<p class="ag-empty">Choose a species to see the subzones where it is harvested most, or tap a subzone for its history.</p>' +
      '<div class="ag-choices">' + [...new Set(series.map(([, s]) => s.species))].map(sp => '<button type="button" class="ag-choice" data-ag-sp="' + esc(sp) + '">' + esc(sp) + '</button>').join('') + '</div>' + src;
    return hvControls() + series.map(([k, s]) => hvTop(k, s)).join('') + src;
  }

  // ---- map ----
  function features() {
    const g = geo();
    if (!g || !data) return { type: 'FeatureCollection', features: [] };
    const status = st.sp ? unitStatus(st.sp, st.cls) : {};
    const hv = st.tab === 'harvest' ? hvActive() : null;
    const hi = hv ? hvPeriod(...hv) : -1;
    return { type: 'FeatureCollection', features: g.features.map(f => { const u = f.properties.gms;
      return { type: 'Feature', geometry: f.geometry, properties: { wmu: u, zone: +zoneNum(u), label: dash(u), status: st.sp ? (status[u] || 'none') : 'any', harvestClass: hv ? hvClass(hv[1],u,hi) : -2, sel: u === st.wmu } }; }) };
  }
  const closedFilter = () => ['any', st.layers.closed ? ['==', ['get', 'label'], 'No hunting'] : false, st.layers.restricted ? ['!=', ['get', 'label'], 'No hunting'] : false];
  function paint() {
    const m = map();
    if (!m || !st.active || !isYT()) return;
    if (!m.isStyleLoaded()) {
      if (!st.waiting) { st.waiting = true; m.once('idle', () => { st.waiting = false; paint(); }); }
      return;
    }
    const fc = features();
    if (!m.getSource(SRC)) m.addSource(SRC, { type: 'geojson', data: fc }); else m.getSource(SRC).setData(fc);
    if (!m.getLayer(FILL)) {
      // Same rule as the BC Hunt Map: with no species every subzone is clear and the zone colours show; with a species, subzones that
      // have a season for it (general, permit or PHA) keep their zone's colour and the rest go dark. Open / permit / PHA is in the panel.
      const zc = ['match', ['get', 'zone']]; for (const [z, c] of Object.entries(ZONE_COLORS)) zc.push(+z, c); zc.push('#555555');
      m.addLayer({ id: FILL, type: 'fill', source: SRC, paint: { 'fill-color': ['case', ['get', 'sel'], '#4ade80', ['==', ['get', 'status'], 'none'], '#242828', zc], 'fill-opacity': ['case', ['get', 'sel'], .62, ['==', ['get', 'status'], 'any'], 0, ['==', ['get', 'status'], 'none'], .55, .44] } });
      m.addLayer({ id: LINE, type: 'line', source: SRC, paint: { 'line-color': '#d6dfd8', 'line-width': .7, 'line-opacity': .5 } });
      m.addLayer({ id: LBL, type: 'symbol', source: SRC, minzoom: 5.6, layout: { 'text-field': ['get', 'label'], 'text-size': 11, 'text-font': ['DIN Pro Medium', 'Arial Unicode MS Regular'] }, paint: { 'text-color': '#eef3ef', 'text-halo-color': '#0d110f', 'text-halo-width': 1.2, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 5.6, 0, 6.3, 1] } });
      m.addLayer({ id: SEL, type: 'line', source: SRC, filter: ['==', ['get', 'sel'], true], paint: { 'line-color': '#ffffff', 'line-width': 3 } });
    }
    // Heatmap replaces season shading only on the Harvest tab. Selection is kept as a white outline.
    const zc = ['match', ['get', 'zone']]; for (const [z,c] of Object.entries(ZONE_COLORS)) zc.push(+z,c); zc.push('#555555');
    const heat = st.tab === 'harvest' && !!st.sp;
    const hColor = ['match',['get','harvestClass'],-1,HV_UNKNOWN,0,HV_COLORS[0],1,HV_COLORS[1],2,HV_COLORS[2],3,HV_COLORS[3],4,HV_COLORS[4],'#28302e'];
    const hOpacity = ['match',['get','harvestClass'],-2,.12,-1,.55,0,.20,.80];
    m.setPaintProperty(FILL,'fill-color', heat ? hColor : ['case',['get','sel'],'#4ade80',['==',['get','status'],'none'],'#242828',zc]);
    // Distribution on (Seasons tab): season shading is suppressed so the key areas are the primary layer. Subzone lines, the white
    // selection outline and click selection stay; the hunting status itself is unchanged and returns when distribution is off.
    const distPrimary = !heat && distOn();
    baseOpacity[FILL] = heat ? hOpacity : distPrimary ? 0 : ['case',['get','sel'],.62,['==',['get','status'],'any'],0,['==',['get','status'],'none'],.55,.44];
    m.setPaintProperty(FILL,'fill-opacity', baseOpacity[FILL]);
    if (zonesGeo) {
      if (!m.getSource(ZSRC)) m.addSource(ZSRC, { type: 'geojson', data: zonesGeo });
      if (!m.getSource(ZLSRC)) m.addSource(ZLSRC, { type: 'geojson', data: { type: 'FeatureCollection', features: zonesGeo.labels || [] } });
      if (!m.getLayer(ZFILL)) {
        const zc = ['match', ['get', 'zone']]; for (const [z, c] of Object.entries(ZONE_COLORS)) zc.push(+z, c); zc.push('#6e7573');
        m.addLayer({ id: ZFILL, type: 'fill', source: ZSRC, paint: { 'fill-color': zc, 'fill-opacity': .35 } }, m.getLayer(FILL) ? FILL : undefined);
        m.addLayer({ id: ZLINE, type: 'line', source: ZSRC, paint: { 'line-color': '#eef3ef', 'line-width': 2.2, 'line-opacity': .8 } });
        m.addLayer({ id: ZLBL, type: 'symbol', source: ZLSRC, maxzoom: 6.2, layout: { 'text-field': ['get', 'label'], 'text-size': 15, 'text-font': ['DIN Pro Bold', 'Arial Unicode MS Bold'], 'text-allow-overlap': true }, paint: { 'text-color': '#ffffff', 'text-halo-color': '#0b0e0c', 'text-halo-width': 1.8, 'text-opacity': ['interpolate', ['linear'], ['zoom'], 5.4, 1, 6.1, 0] } });
        m.addLayer({ id: ZSEL, type: 'line', source: ZSRC, filter: ['==', ['get', 'zone'], -1], paint: { 'line-color': '#ffffff', 'line-width': 3.2 } });
      }
      // Zone colours only when no species is picked; with a species the subzones show open / permit / PHA / closed alone.
      m.setLayoutProperty(ZFILL, 'visibility', st.sp ? 'none' : 'visible');
      m.setPaintProperty(ZFILL, 'fill-opacity', ['*', st.k ?? 1, st.zone ? ['case', ['==', ['get', 'zone'], +st.zone], .45, .2] : .35]);
      m.setFilter(ZSEL, ['==', ['get', 'zone'], st.zone && !st.wmu ? +st.zone : -1]);
    }
    if (closures) {
      if (!m.getSource(CSRC)) m.addSource(CSRC, { type: 'geojson', data: closures });
      if (!m.getLayer(CFILL)) {
        m.addLayer({ id: CFILL, type: 'fill', source: CSRC, paint: { 'fill-color': ['match', ['get', 'label'], 'No hunting', '#e45762', '#e9aa4f'], 'fill-opacity': .5 } });
        m.addLayer({ id: CLINE, type: 'line', source: CSRC, paint: { 'line-color': ['match', ['get', 'label'], 'No hunting', '#ff8a93', '#ffd27a'], 'line-width': 1.2 } });
      }
      m.setFilter(CFILL, closedFilter()); m.setFilter(CLINE, closedFilter());
      m.moveLayer(CFILL); m.moveLayer(CLINE);
    } else loadClosures();
    paintDist(m);
    for (const id of [ZLINE, LBL, ZLBL, ZSEL, SEL]) if (m.getLayer(id)) m.moveLayer(id);
    if ((st.k ?? 1) !== 1) applyOpacity(m);
    if (st.handlers !== m) {
      st.handlers = m;
      m.on('click', e => {  // a subzone selects it (again: clears it); anywhere off the subzones clears the selection
        if (!st.active || !m.getLayer(FILL)) return;
        const f = m.queryRenderedFeatures(e.point, { layers: [FILL] })[0];
        const u = f ? String(f.properties.wmu) : '';
        if (!u) { if (st.wmu || st.zone) { st.zone = ''; select('', false); } return; }
        // Zoomed out with no species: pick the zone (a second click inside the picked zone picks the subzone).
        if (data.zones && !st.sp && m.getZoom() < ZONE_ZOOM && zoneNum(u) !== String(st.zone)) { selectZone(zoneNum(u), true); return; }
        if (u === st.wmu) { select('', false); return; }
        select(u, true);
      });
      m.on('mouseenter', FILL, () => { if (st.active) m.getCanvas().style.cursor = 'pointer'; });
      m.on('mousemove', FILL, () => { if (st.active) m.getCanvas().style.cursor = 'pointer'; });
      m.on('mouseleave', FILL, () => { m.getCanvas().style.cursor = ''; });
    }
  }
  function unpaint() {
    const m = map();
    if (!m) return;
    for (const id of [SEL, ZSEL, ZLBL, LBL, ZLINE, HLBL, HLINE, SPLINE, SPFILL, CVLINE, CVFILL, CLINE, CFILL, LINE, FILL, ZFILL]) if (m.getLayer(id)) m.removeLayer(id);
    for (const id of [SRC, CSRC, ZSRC, ZLSRC, SPSRC, HSRC, CVSRC]) if (m.getSource(id)) m.removeSource(id);
  }
  function select(wmu, zoom) {
    if (wmu !== st.wmu) st.compare = st.compare.filter(u => u !== wmu);
    if (wmu !== st.wmu) st.pairOpen = false;
    st.wmu = wmu || '';
    if (st.wmu) st.zone = zoneNum(st.wmu);
    st.edit = false;
    if (st.wmu && !st.open) openPanel(true);
    if (st.wmu && window.innerWidth <= 760 && panel().dataset.snap === 'peek') snap('half');
    render(); paint();
    const p = panel(); p.scrollTop = 0;
    const m = map(), g = geo();
    if (zoom && st.wmu && m && g) {
      const f = g.features.find(x => x.properties.gms === st.wmu);
      if (f) {
        const b = new mapboxgl.LngLatBounds();
        const walk = c => typeof c[0] === 'number' ? b.extend(c) : c.forEach(walk);
        walk(f.geometry.coordinates);
        const mobile = window.innerWidth <= 760;
        m.fitBounds(b, { padding: mobile ? { top: 130, bottom: Math.round(window.innerHeight * .45) + 80, left: 40, right: 40 } : { top: 140, bottom: 60, left: 60, right: Math.min(470, Math.max(380, window.innerWidth * .29)) + 60 }, maxZoom: 9, duration: 600 });
      }
    }
  }

  const padFor = () => window.innerWidth <= 760 ? { top: 130, bottom: Math.round(window.innerHeight * .45) + 80, left: 40, right: 40 } : { top: 140, bottom: 60, left: 60, right: Math.min(470, Math.max(380, window.innerWidth * .29)) + 60 };
  function selectZone(z, zoom) {
    st.zone = z ? String(z) : '';
    st.wmu = ''; st.compare = []; st.pairOpen = false; st.edit = false;
    if (st.zone && !st.open) openPanel(true);
    if (st.zone && window.innerWidth <= 760 && panel().dataset.snap === 'peek') snap('half');
    render(); paint();
    panel().scrollTop = 0;
    const m = map();
    if (!zoom || !m) return;
    const zi = zoneInfo(st.zone);
    if (zi) m.fitBounds([[zi.bounds[0], zi.bounds[1]], [zi.bounds[2], zi.bounds[3]]], { padding: padFor(), maxZoom: 8, duration: 600 });
    else fitYukon(m, 600);
  }
  const OPACITY_LAYERS = [FILL, CFILL];   // distribution layers read st.k in paintDist
  // Settings > Overlay opacity: the shared slider calls maps.js fullMapSetLEHOpacity(n) with n = transparency (0 = solid). While this
  // province is on, apply it to this module's own fill layers; otherwise pass it through to BC.
  const baseOpacity = {};
  function applyOpacity(m) {
    if (!m) return;
    for (const id of OPACITY_LAYERS) {
      if (!m.getLayer(id)) continue;
      if (!(id in baseOpacity)) baseOpacity[id] = m.getPaintProperty(id, 'fill-opacity');
      m.setPaintProperty(id, 'fill-opacity', st.k === 1 ? baseOpacity[id] : ['*', st.k, baseOpacity[id]]);
    }
    if (m.getLayer(SPFILL) || m.getLayer(CVFILL)) paintDist(m);
  }
  function hookOpacity() {
    const orig = window.fullMapSetLEHOpacity;
    if (typeof orig !== 'function' || orig.__hsYt) return;
    const wrapped = function (val) {
      if (st.active) { const n = Number(val); if (Number.isFinite(n)) { st.k = Math.max(0, Math.min(1, 1 - n)); applyOpacity(map()); } return; }
      return orig.apply(this, arguments);
    };
    wrapped.__hsYt = true;
    window.fullMapSetLEHOpacity = wrapped;
  }
  // Frame the whole territory in the space the panel leaves free (right dock on desktop, bottom sheet on mobile).
  const YT_BOUNDS = [[-141.1, 59.9], [-123.7, 69.7]];
  function fitYukon(m, duration = 0) {
    const mobile = window.innerWidth <= 760;
    m.fitBounds(YT_BOUNDS, { padding: mobile ? { top: 120, bottom: Math.round(window.innerHeight * .45) + 70, left: 30, right: 60 } : { top: 90, bottom: 40, left: 40, right: Math.min(470, Math.max(380, window.innerWidth * .29)) + 40 }, duration });
  }
  function setActive(on) {
    if (st.k == null) st.k = 1;
    hookOpacity();
    st.active = !!on && isYT();
    document.body.classList.toggle('hs-yt-gos', st.active);
    style();
    const p = panel();
    p.hidden = !st.active;
    const lg = document.getElementById('hsYtGosLegend');
    if (lg) lg.hidden = !st.active;
    if (st.active) {
      openPanel(true);
      render();
      loadClosures();
      const m = map();
      if (m) {
        if (!st.wmu) fitYukon(m);
        if (m.isStyleLoaded()) paint(); else m.once('idle', paint);
        if (st.bound !== m) { st.bound = m; m.on('style.load', () => { if (st.active) requestAnimationFrame(paint); }); }
      }
    } else {
      toolbarSpecies(false);
      document.body.classList.remove('hs-yt-gos-closed');
      const r = document.getElementById('hsYtGosReopen'); if (r) r.hidden = true;
      unpaint();
    }
  }

  // Map Settings "Show species range" switch (species-range-setting.js) turns key areas on/off from outside the panel.
  function setDistribution(on) {
    on = !!on;
    if (on === !!st.dist) return;
    st.dist = on;
    if (!on) { st.herds = false; st.licks = false; }
    render(); paint();
    window.dispatchEvent(new CustomEvent('hs:distribution-change', { detail: { enabled: on, province: 'YT' } }));
  }
  window.HSYTGOS = { get data() { return data; }, get zones() { return zonesGeo; }, load, setActive, isActive: () => st.active, select, selectZone, state: st, openPanel, setDistribution, distributionAvailable: () => !!(st.sp && spInfo(st.sp)) };
})();
