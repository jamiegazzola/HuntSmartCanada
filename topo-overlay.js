/* Trails & terrain overlay (was "Topo overlay") for the Hunt Map. Production: scripts/install-topo-overlay.cjs sets window.HS_TOPO_MAPBOX
   so the BC tiles come from the Mapbox tilesets below. Local preview: scripts/refresh-local-gos.cjs, tiles from /topo.
   A "Trails & terrain" switch in map Settings (both maps: Hunt Map = fullMapInstance, BC GOS = osMapInstance). Off by default.
   Nothing loads until it is switched on; every layer has a minzoom, so nothing extra draws when zoomed out.
   Layers sit under the hunting layers (WMU lines, closures, seasons): on Standard styles in the 'middle' slot below the
   first WMU layer, on classic styles below the first app layer. Labels never use allow-overlap, so WMU numbers and closure
   names (placed first, from higher layers) always win.
   Sources:
    - slope angle (off by default): computed in the browser from Mapbox Terrain-DEM v1 elevation tiles, only when switched on.
    - roads by type, streams, lakes, water names: Mapbox Streets v8 (OpenStreetMap data).
    - trails (with the OSM horse tag), 4x4 tracks, minor roads, peaks, passes, FSR numbers, rec trails: province-wide vector tiles
      /topo/tiles/{z}/{x}/{y}.pbf (layer 'topo'), built by scripts/build-topo-province.py.
    - Forest Service Road numbers: BC Forest Tenure road segments (OGL-BC). Trail reserves: BC Recreation Sites and Trails (OGL-BC).
   Built by scripts/build-topo-overlay.py. */
(function () {
  'use strict';
  if (window.HSTopoOverlay) return;
  const P = 'hs-topo-';
  const SRC = { streets: P + 'streets', cells: P + 'cells', rp: P + 'rp', slope: P + 'slope-img' };
  // BC trails/roads and road-permit roads hosted as Mapbox tilesets (uploaded MBTiles, scripts/pack-topo-mbtiles.py; free tier).
  // Used when window.HS_TOPO_MAPBOX is true (production) or the page URL has ?topo=mapbox; otherwise the local /topo tiles.
  const MAPBOX_TILESETS = { cells: 'mapbox://jamiegazzola.prq0q6', rp: 'mapbox://jamiegazzola.3yej4v' };
  const useMapbox = () => window.HS_TOPO_MAPBOX === true || /[?&]topo=mapbox\b/.test(location.search);
  const Z = { water: 10.5, roads: 9.5, tracks: 10.5, fsrLabels: 11, trails: 10, labels: 11.5, peaks: 10, slope: 11 };
  // Item switches in Settings. Slope is off by default; the rest on. Remembered on this device.
  const GROUPS = [['trails', 'Hiking trails', true], ['horse', 'Horse trails', true], ['roads', 'Roads', true], ['water', 'Streams & lakes', true], ['peaks', 'Peaks & passes', true], ['slope', 'Slope angle', false]];
  const GROUP_OF = { 'trail': 'trails', 'trail-label': 'trails', 'trail-horse': 'horse', 'horse-label': 'horse', 'road': 'roads', 'road-local': 'roads', 'road-rp': 'roads', 'road-4x4': 'roads', 'road-label': 'roads', 'fsr-label': 'roads', 'stream': 'water', 'lake': 'water', 'water-label': 'water', 'peak': 'peaks', 'slope': 'slope' };
  // Slope bands (degrees), avalanche-style like CalTopo: nothing below 27 degrees.
  const SLOPE_BANDS = [[27, 30, [245, 231, 75], '27–29°'], [30, 35, [248, 162, 51], '30–34°'], [35, 46, [229, 50, 43], '35–45°'], [46, 60, [155, 69, 201], '46–59°'], [60, 91, [53, 87, 214], '60°+']];
  // Classic topo colours (CalTopo/USGS style), checked against satellite, the dark map, every slope band and our hunting colours:
  // roads black (width = class, dashes = 4x4), hiking trails dark red dashes, water blue. Horse trails have no classic colour:
  // cyan dash-dot (purples either vanish on dark forest or match the 46-59 degree slope band).
  const COLORS = { road: '#000000', trail: '#c00000', horse: '#00e5ff', water: '#2f7fd8' };
  const FONT = ['Open Sans Semibold', 'Arial Unicode MS Bold'];
  const FONT_IT = ['Open Sans Italic', 'Arial Unicode MS Regular'];
  const state = { on: { leh: false, gos: false }, meta: null, metaV: '', groups: loadGroups(), dem: new Map() };
  function loadGroups() {
    const g = Object.fromEntries(GROUPS.map(([k, , d]) => [k, d]));
    try { Object.assign(g, JSON.parse(localStorage.getItem('hs-topo-groups') || '{}')); } catch (e) {}
    return g;
  }
  const maps = { leh: () => (typeof fullMapInstance !== 'undefined' ? fullMapInstance : null), gos: () => (typeof osMapInstance !== 'undefined' ? osMapInstance : null) };
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  function isStandard(map) { try { return !!(map.getStyle().imports || []).length || /standard/i.test(map.getStyle().name || ''); } catch (e) { return false; } }
  function isSatellite(map) { try { return /satellite/i.test(map.getStyle().name || '') || isStandard(map); } catch (e) { return false; } }
  function ink(map) { return isSatellite(map)
    ? { text: '#1d1d1d', halo: '#ffffff', water: COLORS.water, waterText: '#1a5fae', trailText: '#9b0000', horseText: '#006d7a', roadText: '#000000' }
    : { text: '#e6ece7', halo: '#121614', water: COLORS.water, waterText: '#8cc0f2', trailText: '#ff8a8a', horseText: '#7ff3ff', roadText: '#e6ece7' }; }

  // Where topo layers go. Lines: below every hunting layer. Labels: above the hunting fills (season shading would wash them
  // out) but below every hunting line and label, so WMU lines, numbers and closure names stay on top and win label placement.
  function placement(map) {
    const layers = (map.getStyle().layers || []);
    const std = isStandard(map), sources = map.getStyle().sources || {};
    const basemap = id => { const s = sources[id]; return !s || id.startsWith(P) || (typeof s.url === 'string' && s.url.startsWith('mapbox://')); };
    const app = layers.filter(l => !l.id.startsWith(P) && (std ? l.slot === 'middle' : l.source && !basemap(l.source)));
    const firstLine = app.find(l => l.type !== 'fill' && l.type !== 'background');
    return { slot: std ? 'middle' : undefined, before: app[0]?.id, labelsBefore: firstLine?.id || app[0]?.id };
  }

  // Reuse the basemap's own vector source when it already carries the tileset (satellite-streets, dark, outdoors all
  // include Mapbox Streets; satellite-streets and outdoors also Terrain): no duplicate tile downloads.
  function tileSource(map, tileset, own) {
    try {
      const sources = map.getStyle().sources || {};
      for (const [id, s] of Object.entries(sources)) if (!id.startsWith(P) && s.type === 'vector' && typeof s.url === 'string' && s.url.split(/[/,]/).includes(tileset)) return id;
    } catch (e) {}
    return own;
  }
  function layerDefs(map) {
    const c = ink(map);
    const S = tileSource(map, 'mapbox.mapbox-streets-v8', SRC.streets);
    const roadKind = ['match', ['get', 'class'], ['motorway', 'trunk', 'primary'], 'highway', 'track', '4x4',
      ['case', ['==', ['get', 'surface'], 'unpaved'], 'gravel', 'paved']];
    // Mapbox Streets: main roads only (they are in the tiles from zoom 9.5). Minor roads, 4x4 tracks and FSRs come from our cells,
    // because Mapbox Streets only carries those from zoom 11-12.
    const roadFilter = ['all', ['match', ['get', 'class'], ['motorway', 'trunk', 'primary', 'secondary', 'tertiary'], true, false], ['!=', ['get', 'structure'], 'tunnel']];
    const label = (field, size, color, extra) => ({ layout: Object.assign({ 'text-field': field, 'text-size': size, 'text-font': FONT, 'text-padding': 2, 'text-allow-overlap': false, 'text-ignore-placement': false }, extra || {}), paint: { 'text-color': color, 'text-halo-color': c.halo, 'text-halo-width': 1.4 } });
    return [
      // water
      { id: P + 'stream', type: 'line', source: S, 'source-layer': 'waterway', minzoom: Z.water, filter: ['match', ['get', 'class'], ['river', 'stream', 'canal'], true, false],
        paint: { 'line-color': c.water, 'line-width': ['match', ['get', 'class'], 'river', 1.6, 0.9], 'line-opacity': 0.9 } },
      { id: P + 'lake', type: 'line', source: S, 'source-layer': 'water', minzoom: Z.water, paint: { 'line-color': c.water, 'line-width': 0.9, 'line-opacity': 0.9 } },
      // roads by type
      { id: P + 'road', type: 'line', source: S, 'source-layer': 'road', minzoom: Z.roads, filter: roadFilter,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': COLORS.road, 'line-width': ['match', roadKind, 'highway', 3, 'gravel', 1.4, 2], 'line-opacity': 0.95 } },
      // BC forestry road-permit roads (BC Forest Tenure road segments, Road Permit, active; own tile set /topo/rp): drawn like gravel roads
      { id: P + 'road-rp', type: 'line', source: SRC.rp, 'source-layer': 'rp', minzoom: Z.roads,
        layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': COLORS.road, 'line-width': 1.4, 'line-opacity': 0.95 } },
      // minor roads (OSM highway=unclassified) and Forest Service Roads (BC Forest Tenure, official)
      { id: P + 'road-local', type: 'line', source: SRC.cells, 'source-layer': 'topo', minzoom: Z.roads, filter: ['match', ['get', 'k'], ['road', 'fsr'], true, false],
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': COLORS.road, 'line-width': ['match', ['get', 'surface'], ['paved', 'asphalt', 'concrete'], 2, 1.4], 'line-opacity': 0.95 } },
      // 4x4 tracks (OSM highway=track)
      { id: P + 'road-4x4', type: 'line', source: SRC.cells, 'source-layer': 'topo', minzoom: Z.tracks, filter: ['==', ['get', 'k'], 'track'],
        paint: { 'line-color': COLORS.road, 'line-width': 1.4, 'line-dasharray': [3, 2] } },
      // trails: hiking = red dashes; horse = magenta dash-dot
      { id: P + 'trail', type: 'line', source: SRC.cells, 'source-layer': 'topo', minzoom: Z.trails, filter: ['all', ['==', ['get', 'k'], 'trail'], ['!=', ['get', 'horse'], 1]],
        paint: { 'line-color': COLORS.trail, 'line-width': 2.4, 'line-dasharray': [2.2, 1.4] } },
      { id: P + 'trail-horse', type: 'line', source: SRC.cells, 'source-layer': 'topo', minzoom: Z.trails, filter: ['all', ['==', ['get', 'k'], 'trail'], ['==', ['get', 'horse'], 1]],
        paint: { 'line-color': COLORS.horse, 'line-width': 2.4, 'line-dasharray': [3.5, 1.4, 0.9, 1.4] } },
      // labels
      Object.assign({ id: P + 'road-label', type: 'symbol', source: S, 'source-layer': 'road', minzoom: Z.labels, filter: ['all', roadFilter, ['has', 'name']] },
        label(['get', 'name'], 10.5, c.text, { 'symbol-placement': 'line', 'symbol-spacing': 420 })),
      Object.assign({ id: P + 'fsr-label', type: 'symbol', source: SRC.cells, 'source-layer': 'topo', minzoom: Z.fsrLabels, filter: ['any', ['==', ['get', 'k'], 'fsr'], ['all', ['==', ['get', 'k'], 'road'], ['has', 'name']]] },
        label(['case', ['==', ['get', 'k'], 'fsr'], ['concat', 'FSR ', ['get', 'fsr']], ['get', 'name']], 10, c.roadText, { 'symbol-placement': 'line', 'symbol-spacing': 500 })),
      Object.assign({ id: P + 'trail-label', type: 'symbol', source: SRC.cells, 'source-layer': 'topo', minzoom: Z.labels, filter: ['all', ['==', ['get', 'k'], 'trail'], ['has', 'name'], ['!=', ['get', 'horse'], 1]] },
        label(['get', 'name'], 10.5, c.trailText, { 'symbol-placement': 'line', 'symbol-spacing': 380 })),
      Object.assign({ id: P + 'horse-label', type: 'symbol', source: SRC.cells, 'source-layer': 'topo', minzoom: Z.labels, filter: ['all', ['==', ['get', 'k'], 'trail'], ['has', 'name'], ['==', ['get', 'horse'], 1]] },
        label(['get', 'name'], 10.5, c.horseText, { 'symbol-placement': 'line', 'symbol-spacing': 380 })),
      Object.assign({ id: P + 'water-label', type: 'symbol', source: S, 'source-layer': 'natural_label', minzoom: Z.labels, filter: ['==', ['get', 'class'], 'water'] },
        label(['get', 'name'], 10.5, c.waterText, { 'text-font': FONT_IT })),
      Object.assign({ id: P + 'peak', type: 'symbol', source: SRC.cells, 'source-layer': 'topo', minzoom: Z.peaks, filter: ['match', ['get', 'k'], ['peak', 'pass'], true, false] },
        label(['case', ['has', 'ele'], ['concat', ['match', ['get', 'k'], 'pass', '✕ ', '▲ '], ['coalesce', ['get', 'name'], ''], ['case', ['has', 'name'], '\n', ''], ['to-string', ['get', 'ele']], ' m'],
          ['concat', ['match', ['get', 'k'], 'pass', '✕ ', '▲ '], ['coalesce', ['get', 'name'], '']]], 10.5, c.text, { 'text-anchor': 'top', 'text-max-width': 9 }))
    ];
  }

  // Static cells (trails, peaks, passes, FSR numbers): only the cells in view, only when zoomed in.
  // Province-wide tiles: only the tiles in view load, and only from zoom 9.
  async function ensureMeta() {
    if (!state.meta) state.meta = fetch('/topo/province.json').then(r => r.json()).catch(() => ({}));
    return state.meta;
  }

  function notice(map, on) {
    const box = map.getContainer();
    let el = box.querySelector('.hs-topo-note');
    // Only the slope key is shown on the map (the user asked to remove the trails sentence); the "missing trail" caveat
    // lives in Settings under the item list and in every popup's source line.
    if (!on || !state.groups.slope) { if (el) el.remove(); return; }
    if (!el) {
      el = document.createElement('div');
      el.className = 'hs-topo-note';
      box.appendChild(el);
    }
    const z = map.getZoom();
    let html = '';
    {
      html += '<div class="hs-topo-slope-key">Slope angle' + (z < Z.slope ? ': zoom in to see it.' : ' ' + SLOPE_BANDS.map(([, , c, t]) => '<span><i style="background:rgb(' + c.join(',') + ')"></i>' + t + '</span>').join('')) + '</div>' +
        (z < Z.slope ? '' : '<div class="hs-topo-slope-src">From Mapbox elevation data. Short cliffs and small steep pitches may not show. A guide only.</div>');
    }
    if (el.innerHTML !== html) el.innerHTML = html;
  }

  // Slope angle: elevation tiles for the view (Mapbox Terrain-DEM v1, terrain-RGB), slope per pixel, one image under the
  // topo lines. Nothing is fetched unless "Slope angle" is on and the map is zoomed in.
  const lon2x = (lon, z) => (lon + 180) / 360 * 2 ** z;
  const lat2y = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * 2 ** z; };
  const x2lon = (x, z) => x / 2 ** z * 360 - 180;
  const y2lat = (y, z) => 180 / Math.PI * Math.atan(Math.sinh(Math.PI - 2 * Math.PI * y / 2 ** z));
  const SLOPE_LUT = (() => { const t = new Array(91).fill(null); for (const [lo, hi, c] of SLOPE_BANDS) for (let d = lo; d < hi && d <= 90; d++) t[d] = c; return t; })();
  const BLANK = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';
  function demTile(z, x, y) {
    const key = z + '/' + x + '/' + y;
    if (state.dem.has(key)) return state.dem.get(key);
    const url = 'https://api.mapbox.com/v4/mapbox.mapbox-terrain-dem-v1/' + key + '.pngraw?access_token=' + mapboxgl.accessToken;
    const p = fetch(url).then(r => r.ok ? r.blob() : null)
      .then(b => b ? createImageBitmap(b, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' }) : null)
      .then(img => {
        if (!img) return null;
        const cv = document.createElement('canvas'); cv.width = img.width; cv.height = img.height;
        const ctx = cv.getContext('2d', { willReadFrequently: true }); ctx.drawImage(img, 0, 0);
        const d = ctx.getImageData(0, 0, img.width, img.height).data, e = new Float32Array(img.width * img.height);
        for (let i = 0, j = 0; i < e.length; i++, j += 4) e[i] = -10000 + (d[j] * 65536 + d[j + 1] * 256 + d[j + 2]) * 0.1;
        return { size: img.width, e };
      }).catch(() => null);
    state.dem.set(key, p);
    if (state.dem.size > 200) state.dem.delete(state.dem.keys().next().value);
    return p;
  }
  // Light separable box blur of the elevation before the slope: the DEM in BC has east-west steps that otherwise show as stripes.
  const SLOPE_SMOOTH = 1;
  function smooth(E, W, H, r) {
    if (!r) return;
    const tmp = new Float32Array(E.length), n = 2 * r + 1;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = -r; k <= r; k++) s += E[y * W + Math.min(W - 1, Math.max(0, x + k))]; tmp[y * W + x] = s / n; }
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = -r; k <= r; k++) s += tmp[Math.min(H - 1, Math.max(0, y + k)) * W + x]; E[y * W + x] = s / n; }
  }
  const slopeSeq = { leh: 0, gos: 0 }, slopeUrl = {};
  async function updateSlope(map) {
    const mode = modeOf(map), src = map.getSource(SRC.slope);
    if (!state.groups.slope || !state.on[mode] || !src || map.getZoom() < Z.slope) return;
    const z = Math.min(12, Math.floor(map.getZoom()) + 1), n = 2 ** z, seq = ++slopeSeq[mode];
    const b = map.getBounds(), c = map.getCenter();
    const cx = Math.floor(lon2x(c.lng, z)), cy = Math.floor(lat2y(c.lat, z));
    const x0 = Math.max(0, Math.floor(lon2x(b.getWest(), z)), cx - 5), x1 = Math.min(n - 1, Math.floor(lon2x(b.getEast(), z)), cx + 5);
    const y0 = Math.max(0, Math.floor(lat2y(b.getNorth(), z)), cy - 4), y1 = Math.min(n - 1, Math.floor(lat2y(b.getSouth(), z)), cy + 4);
    const jobs = [];
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) jobs.push(demTile(z, x, y));
    const t0 = performance.now();
    const tiles = await Promise.all(jobs);
    if (seq !== slopeSeq[mode] || !map.getSource(SRC.slope)) return;
    const ts = (tiles.find(Boolean) || { size: 256 }).size, nx = x1 - x0 + 1, ny = y1 - y0 + 1, W = nx * ts, H = ny * ts;
    const E = new Float32Array(W * H).fill(NaN);
    tiles.forEach((t, i) => {
      if (!t || t.size !== ts) return;
      const ox = (i % nx) * ts, oy = Math.floor(i / nx) * ts;
      for (let r = 0; r < ts; r++) E.set(t.e.subarray(r * ts, r * ts + ts), (oy + r) * W + ox);
    });
    smooth(E, W, H, SLOPE_SMOOTH);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d'), img = ctx.createImageData(W, H), o = img.data, counts = new Array(SLOPE_BANDS.length).fill(0);
    for (let py = 0; py < H; py++) {
      const lat = y2lat(y0 + (py + 0.5) / ts, z), res = 40075016.686 * Math.cos(lat * Math.PI / 180) / (ts * n);
      const up = Math.max(0, py - 1) * W, dn = Math.min(H - 1, py + 1) * W, row = py * W;
      for (let px = 0; px < W; px++) {
        // Horn's 3x3 slope: smooths single-pixel steps in the elevation tiles.
        const l = Math.max(0, px - 1), rr = Math.min(W - 1, px + 1);
        const A = E[up + l], B = E[up + px], C = E[up + rr], D = E[row + l], F = E[row + rr], G = E[dn + l], Hh = E[dn + px], I = E[dn + rr];
        const gx = ((C + 2 * F + I) - (A + 2 * D + G)) / (8 * res), gy = ((G + 2 * Hh + I) - (A + 2 * B + C)) / (8 * res);
        if (!(gx === gx && gy === gy)) continue;
        const col = SLOPE_LUT[Math.min(90, Math.round(Math.atan(Math.hypot(gx, gy)) * 57.29578))];
        if (!col) continue;
        counts[SLOPE_BANDS.findIndex(bd => bd[2] === col)]++;
        const k = (row + px) * 4; o[k] = col[0]; o[k + 1] = col[1]; o[k + 2] = col[2]; o[k + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
    const blob = await new Promise(res => cv.toBlob(res, 'image/png'));
    if (!blob || seq !== slopeSeq[mode] || !map.getSource(SRC.slope)) return;
    const url = URL.createObjectURL(blob), old = slopeUrl[mode];
    slopeUrl[mode] = url;
    map.getSource(SRC.slope).updateImage({ url, coordinates: [[x2lon(x0, z), y2lat(y0, z)], [x2lon(x1 + 1, z), y2lat(y0, z)], [x2lon(x1 + 1, z), y2lat(y1 + 1, z)], [x2lon(x0, z), y2lat(y1 + 1, z)]] });
    if (old) setTimeout(() => URL.revokeObjectURL(old), 3000);
    state.slopeStats = state.slopeStats || {};
    state.slopeStats[mode] = { z, w: W, h: H, tiles: tiles.filter(Boolean).length + '/' + tiles.length, bands: counts, ms: Math.round(performance.now() - t0) };
  }
  // While slope is on, the green WMU season/selection tint draws at 35% of what the app sets. The app keeps setting and reading
  // its own value (the wrapper hands it back); closures, other restriction fills and all hunting lines/labels are untouched.
  const TINT = { gos: 'os-wmu-fill', leh: 'wmu-fill' }, TINT_FACTOR = 0.35;
  function scaleOpacity(v) {
    if (typeof v === 'number') return v * TINT_FACTOR;
    if (Array.isArray(v) && (v[0] === 'interpolate' || v[0] === 'step')) {
      const out = v.slice(), first = v[0] === 'interpolate' ? 4 : 2;
      for (let i = first; i < out.length; i += 2) out[i] = scaleOpacity(out[i]);
      return out;
    }
    return ['*', v, TINT_FACTOR];
  }
  function tint(map, fade) {
    const id = TINT[modeOf(map)];
    if (!map.__hsTint) {
      const set = map.setPaintProperty.bind(map), get = map.getPaintProperty.bind(map);
      map.__hsTint = { on: false, app: undefined, set, get };
      map.setPaintProperty = function (layer, prop, value, opts) {
        if (layer === TINT[modeOf(map)] && prop === 'fill-opacity' && map.__hsTint.on) { map.__hsTint.app = value; return set(layer, prop, scaleOpacity(value), opts); }
        return set(layer, prop, value, opts);
      };
      map.getPaintProperty = function (layer, prop) {
        if (layer === TINT[modeOf(map)] && prop === 'fill-opacity' && map.__hsTint.on) return map.__hsTint.app;
        return get(layer, prop);
      };
    }
    const t = map.__hsTint;
    if (!map.getLayer(id)) { t.on = false; return; }
    if (t.on === !!fade) return;
    try {
      if (fade) { t.app = t.get(id, 'fill-opacity'); t.on = true; t.set(id, 'fill-opacity', scaleOpacity(t.app)); }
      else { t.on = false; if (t.app !== undefined) t.set(id, 'fill-opacity', t.app); }
    } catch (e) { console.warn('[Trails & terrain] tint', e); }
  }

  function addSlope(map) {
    if (!state.groups.slope || map.getSource(SRC.slope)) return;
    const c = map.getCenter();
    map.addSource(SRC.slope, { type: 'image', url: BLANK, coordinates: [[c.lng - 0.01, c.lat + 0.01], [c.lng + 0.01, c.lat + 0.01], [c.lng + 0.01, c.lat - 0.01], [c.lng - 0.01, c.lat - 0.01]] });
    const { slot, before } = placement(map), first = map.getStyle().layers.find(l => l.id.startsWith(P) && l.id !== P + 'slope');
    const b = first ? first.id : before;
    const def = { id: P + 'slope', type: 'raster', source: SRC.slope, minzoom: Z.slope, paint: { 'raster-opacity': 0.45, 'raster-fade-duration': 0 } };
    map.addLayer(slot ? Object.assign({ slot }, def) : def, b && map.getLayer(b) ? b : undefined);
    tint(map, true);
    updateSlope(map);
  }
  function removeSlope(map) {
    try { if (map.getLayer(P + 'slope')) map.removeLayer(P + 'slope'); if (map.getSource(SRC.slope)) map.removeSource(SRC.slope); } catch (e) {}
    tint(map, false);
    slopeSeq[modeOf(map)]++;
  }

  function add(map) {
    if (!map || map.getLayer(P + 'trail')) return;
    try { map.getStyle().layers; } catch (e) { map.once('idle', () => add(map)); return; }
    if (tileSource(map, 'mapbox.mapbox-streets-v8', SRC.streets) === SRC.streets && !map.getSource(SRC.streets)) map.addSource(SRC.streets, { type: 'vector', url: 'mapbox://mapbox.mapbox-streets-v8' });
    if (!map.getSource(SRC.rp) && useMapbox()) map.addSource(SRC.rp, { type: 'vector', url: MAPBOX_TILESETS.rp });
    if (!map.getSource(SRC.cells) && useMapbox()) map.addSource(SRC.cells, { type: 'vector', url: MAPBOX_TILESETS.cells });
    if (!map.getSource(SRC.rp)) map.addSource(SRC.rp, { type: 'vector', tiles: [location.origin + '/topo/rp/{z}/{x}/{y}.pbf' + (state.rpV ? '?v=' + state.rpV : '')], minzoom: 9, maxzoom: 14 });
    if (!map.getSource(SRC.cells)) map.addSource(SRC.cells, { type: 'vector', tiles: [location.origin + '/topo/tiles/{z}/{x}/{y}.pbf' + (state.metaV ? '?v=' + state.metaV : '')], minzoom: 9, maxzoom: 14 });
    const { slot, before, labelsBefore } = placement(map);
    for (const def of layerDefs(map)) {
      const b = def.type === 'symbol' ? labelsBefore : before;
      def.layout = Object.assign({}, def.layout, { visibility: state.groups[GROUP_OF[def.id.slice(P.length)]] ? 'visible' : 'none' });
      map.addLayer(slot ? Object.assign({ slot }, def) : def, b && map.getLayer(b) ? b : undefined);
    }
    addSlope(map);
  }
  function remove(map) {
    if (!map) return;
    removeSlope(map);
    try {
      for (const def of layerDefs(map)) if (map.getLayer(def.id)) map.removeLayer(def.id);
      for (const id of Object.values(SRC)) if (map.getSource(id)) map.removeSource(id);
    } catch (e) { console.warn('[Trails & terrain] remove', e); }
  }

  // Click: source for every trail, road, FSR and peak shown. The map's own click (WMU selection) still runs.
  const CLICK_LAYERS = ['trail', 'trail-horse', 'trail-label', 'horse-label', 'peak', 'road-local', 'road-rp', 'fsr-label', 'road-4x4', 'road', 'road-label'].map(x => P + x);
  function popupHTML(f) {
    const p = f.properties || {}, link = (href, text) => '<a href="' + esc(href) + '" target="_blank" rel="noopener">' + esc(text) + ' ↗</a>';
    const osm = ref => link('https://www.openstreetmap.org/' + ref, 'OpenStreetMap ' + ref.replace('/', ' '));
    if (p.k === 'rp') return '<strong>Forestry road permit ' + esc(p.permit || '') + '</strong>' + (p.section ? ' · section ' + esc(p.section) : '') +
      '<div>' + esc([p.client, p.district].filter(Boolean).join(' · ')) + '</div><div>A company logging road. It may be gated, deactivated or not drivable.</div>' +
      '<div class="hs-topo-src">Source: ' + link('https://catalogue.data.gov.bc.ca/dataset/forest-tenure-road-segment-lines', 'BC Forest Tenure road segments') + ' (OGL-BC)</div>';
    if (p.k === 'fsr') return '<strong>Forest Service Road ' + esc(p.fsr) + '</strong>' + (p.section ? ' · section ' + esc(p.section) : '') +
      '<div>' + esc(p.district || '') + '</div><div class="hs-topo-src">Source: ' + link('https://catalogue.data.gov.bc.ca/dataset/forest-tenure-road-segment-lines', 'BC Forest Tenure road segments') + ' (OGL-BC)</div>';
    if (p.k === 'trail') {
      const horse = p.horse == 1 ? '<div><b>Horse</b> · OSM tag ' + esc(p.horseTag === 'bridleway' ? 'highway=bridleway' : 'horse=' + p.horseTag) + '</div>' : '';
      if (p.src === 'rec') return '<strong>' + esc(p.name || 'Recreation trail') + '</strong><div>' + esc(p.recType || 'Recreation trail') + ' · ' + esc(p.ref || '') + '</div><div class="hs-topo-src">Source: ' + link('https://catalogue.data.gov.bc.ca/dataset/recreation-line', 'BC Recreation Sites and Trails') + ' (OGL-BC)</div>';
      return '<strong>' + esc(p.name || 'Unnamed trail') + '</strong>' + horse + '<div class="hs-topo-src">Source: ' + osm(p.ref) + ' · © OpenStreetMap contributors (ODbL)</div>';
    }
    if (p.k === 'peak' || p.k === 'pass') return '<strong>' + esc(p.name || (p.k === 'pass' ? 'Pass' : 'Peak')) + '</strong>' + (p.ele != null ? ' · ' + esc(p.ele) + ' m' : '') + '<div>' + (p.k === 'pass' ? 'Pass' : 'Peak') + '</div><div class="hs-topo-src">Source: ' + osm(p.ref) + ' (ODbL)</div>';
    if (p.k === 'track' || p.k === 'road') {
      const kind = p.k === 'track' ? '4x4 track' : (['paved', 'asphalt', 'concrete'].includes(p.surface) ? 'Paved road' : 'Gravel road');
      const tags = ['highway=' + p.hw].concat(p.surface ? ['surface=' + p.surface] : [], p.tracktype ? ['tracktype=' + p.tracktype] : [], p.fourwd ? ['4wd_only=' + p.fourwd] : []);
      return '<strong>' + esc(p.name || kind) + '</strong><div>' + kind + (p.k === 'road' && !p.surface ? ' (surface not recorded)' : '') + '</div><div class="hs-topo-src">OSM tags ' + esc(tags.join(', ')) + '</div><div class="hs-topo-src">Source: ' + osm(p.ref) + ' · © OpenStreetMap contributors (ODbL)</div>';
    }
    const kind = ['motorway', 'trunk', 'primary'].includes(p.class) ? 'Highway' : p.class === 'track' ? '4x4 track' : p.surface === 'unpaved' ? 'Gravel road' : 'Road';
    return '<strong>' + esc(p.name || kind) + '</strong><div>' + kind + (p.surface ? ' · ' + esc(p.surface) : '') + '</div><div class="hs-topo-src">Source: ' + link('https://www.openstreetmap.org/copyright', 'OpenStreetMap') + ' via Mapbox Streets</div>';
  }
  function bind(map) {
    if (map.__hsTopoBound) return;
    map.__hsTopoBound = true;
    // A tap on a trail, road, FSR number or peak shows only its popup: the tap is stopped before it reaches the map, so the
    // map's own click (WMU selection, zoom) does not run. Any other tap, and any drag, goes to the map as normal.
    // On window, capture phase: the GOS WMU click handlers listen on document (capture) and stop the event there.
    const host = window;
    let down = null;
    const hitsAt = (ev, touch) => {
      if (ev.target !== map.getCanvas() || !state.on[modeOf(map)] || !map.getLayer(P + 'trail')) return [];
      const rect = map.getCanvas().getBoundingClientRect(), x = ev.clientX - rect.left, y = ev.clientY - rect.top, rad = touch ? 20 : 12; // forgiving: thin lines are hard to hit, and a near miss would select the WMU and zoom out
      return map.queryRenderedFeatures([[x - rad, y - rad], [x + rad, y + rad]], { layers: CLICK_LAYERS.filter(id => map.getLayer(id)) });
    };
    host.addEventListener('pointerdown', ev => {
      down = ev.target === map.getCanvas() ? { x: ev.clientX, y: ev.clientY, touch: ev.pointerType !== 'mouse' } : null;
      // "Multiple" WMU mode selects on pointer release: keep that press away from it. Mapbox pans from mouse/touch events.
      if (down && hitsAt(ev, down.touch).length) ev.stopPropagation();
    }, true);
    host.addEventListener('click', ev => {
      if (ev.target !== map.getCanvas() || !state.on[modeOf(map)] || !map.getLayer(P + 'trail')) return;
      if (down && Math.hypot(ev.clientX - down.x, ev.clientY - down.y) > 4) return;
      const rect = map.getCanvas().getBoundingClientRect(), x = ev.clientX - rect.left, y = ev.clientY - rect.top;
      const hits = hitsAt(ev, down && down.touch);
      if (!hits.length) return;
      ev.stopPropagation(); ev.preventDefault();
      // Trails and peaks first, then FSR numbers, then other roads; up to 3 distinct features.
      const rank = f => /trail|horse|peak/.test(f.layer.id) ? 0 : f.properties.k === 'fsr' ? 1 : 2;
      const seen = new Set(), out = [];
      for (const f of hits.sort((a, b) => rank(a) - rank(b))) {
        const key = (f.properties.k || f.layer.id.replace(/-label$/, '')) + '|' + (f.properties.ref || f.properties.name || f.properties.fsr || f.id);
        if (seen.has(key)) continue; seen.add(key); out.push(popupHTML(f)); if (out.length === 3) break;
      }
      if (state.popup) state.popup.remove();
      state.popup = new mapboxgl.Popup({ closeButton: true, maxWidth: '280px', className: 'hs-topo-popup' }).setLngLat(map.unproject([x, y])).setHTML(out.join('<hr>')).addTo(map);
    }, true);
    map.on('moveend', () => { if (state.on[modeOf(map)]) { updateSlope(map); notice(map, true); } });
    map.on('idle', () => { if (state.on[modeOf(map)] && map.getLayer(P + 'trail')) notice(map, true); });
    map.on('style.load', () => { if (map.__hsTint) map.__hsTint.on = false; if (state.on[modeOf(map)]) setTimeout(() => add(map), 0); });
  }
  function modeOf(map) { return map === maps.gos() ? 'gos' : 'leh'; }

  function set(mode, on) {
    state.on[mode] = !!on;
    const map = maps[mode]();
    if (!map) return;
    bind(map);
    if (on) ensureMeta().then(m => { state.metaV = (m && m.v) || ''; state.rpV = (m && m.road_permits && m.road_permits.v) || ''; if (!state.on[mode]) return; try { add(map); } catch (e) { map.once('idle', () => add(map)); } });
    else { remove(map); if (state.popup) state.popup.remove(); }
    notice(map, on);
    syncToggles();
  }

  function setGroup(key, on) {
    state.groups[key] = !!on;
    try { localStorage.setItem('hs-topo-groups', JSON.stringify(state.groups)); } catch (e) {}
    for (const mode of Object.keys(maps)) {
      const map = maps[mode]();
      if (!map || !state.on[mode]) continue;
      try {
        if (key === 'slope') { if (on) addSlope(map); else removeSlope(map); }
        else for (const [id, g] of Object.entries(GROUP_OF)) if (g === key && map.getLayer(P + id)) map.setLayoutProperty(P + id, 'visibility', on ? 'visible' : 'none');
      } catch (e) { console.warn('[Trails & terrain] group', e); }
      notice(map, true);
    }
    syncToggles();
  }

  // Settings: one switch, appended to the shared map-style picker (desktop panel and phone sheet, both maps).
  function toggleHTML(mode) {
    const sw = { trails: 'hs-sw-trail', horse: 'hs-sw-horse', roads: 'hs-sw-road', water: 'hs-sw-water', peaks: 'hs-sw-peak', slope: 'hs-sw-slope' };
    return '<button type="button" class="hs-topo-toggle" data-hs-topo-mode="' + mode + '" aria-pressed="' + String(!!state.on[mode]) + '"><span>Trails &amp; terrain</span><span class="hs-topo-switch" aria-hidden="true"></span></button>' +
      '<div class="hs-topo-items" role="group" aria-label="Trails and terrain items">' + GROUPS.map(([k, label]) =>
        '<button type="button" class="hs-topo-item" data-hs-topo-group="' + k + '" aria-pressed="' + String(!!state.groups[k]) + '"><span class="hs-topo-sw ' + sw[k] + '" aria-hidden="true"></span><span>' + label + '</span><span class="hs-topo-check" aria-hidden="true"></span></button>').join('') +
      '<p class="hs-topo-caveat">Trails from OpenStreetMap (in BC also BC Recreation Sites and Trails). A trail missing from the map may still exist.</p></div>';
  }
  function syncToggles() {
    document.querySelectorAll('.hs-topo-toggle').forEach(b => b.setAttribute('aria-pressed', String(!!state.on[b.dataset.hsTopoMode])));
    document.querySelectorAll('.hs-topo-item').forEach(b => b.setAttribute('aria-pressed', String(!!state.groups[b.dataset.hsTopoGroup])));
  }
  function patchPicker() {
    const picker = window.HSMapStylePicker;
    if (!picker || picker.__hsTopo) return !!picker;
    const markup = picker.markup;
    picker.markup = function (mode) {
      const html = markup.apply(this, arguments);
      return html.replace(/<\/div>\s*$/, toggleHTML(mode === 'gos' ? 'gos' : 'leh') + '</div>');
    };
    picker.__hsTopo = true;
    return true;
  }
  document.addEventListener('click', e => {
    const item = e.target.closest('.hs-topo-item');
    if (item) { e.preventDefault(); setGroup(item.dataset.hsTopoGroup, !state.groups[item.dataset.hsTopoGroup]); return; }
    const b = e.target.closest('.hs-topo-toggle');
    if (!b) return;
    e.preventDefault();
    set(b.dataset.hsTopoMode, !state.on[b.dataset.hsTopoMode]);
  }, true);

  const css = document.createElement('style');
  css.textContent = `
.hs-map-style-picker .hs-topo-toggle{display:flex;align-items:center;justify-content:space-between;width:100%;min-height:34px;margin:0;padding:6px 10px;border:1px solid #354339;border-radius:8px;background:#101813;color:#d4dfd6;font:inherit;font-size:12px;font-weight:600;cursor:pointer}
.hs-map-style-picker .hs-topo-switch{position:relative;width:30px;height:16px;border-radius:8px;background:#3a463d;flex:none}
.hs-map-style-picker .hs-topo-switch::after{content:'';position:absolute;top:2px;left:2px;width:12px;height:12px;border-radius:50%;background:#b9c6bb;transition:left .15s}
.hs-map-style-picker .hs-topo-toggle[aria-pressed=true] .hs-topo-switch{background:#34553e}
.hs-map-style-picker .hs-topo-toggle[aria-pressed=true] .hs-topo-switch::after{left:16px;background:#e5f5ea}
@media(max-width:768px){.hs-map-style-picker .hs-topo-toggle{min-height:44px}}
.hs-map-style-picker .hs-topo-toggle[aria-pressed=false]+.hs-topo-items{display:none}
.hs-map-style-picker .hs-topo-items{display:grid;gap:2px;margin-top:4px}
.hs-map-style-picker .hs-topo-caveat{margin:4px 10px 2px;font-size:11px;line-height:1.35;color:rgba(230,236,231,.6)}
.hs-map-style-picker .hs-topo-item{display:flex;align-items:center;gap:8px;width:100%;min-height:30px;margin:0;padding:4px 10px;border:0;border-radius:6px;background:transparent;color:#c9d6cc;font:inherit;font-size:12px;cursor:pointer;text-align:left}
.hs-map-style-picker .hs-topo-item:hover{background:#18221b}
.hs-map-style-picker .hs-topo-item>span:nth-child(2){flex:1}
.hs-map-style-picker .hs-topo-check{width:14px;height:14px;border:1.5px solid #5d6e61;border-radius:3px;flex:none}
.hs-map-style-picker .hs-topo-item[aria-pressed=true] .hs-topo-check{background:#4f8a5f;border-color:#4f8a5f;box-shadow:inset 0 0 0 2px #101813}
.hs-map-style-picker .hs-topo-item[aria-pressed=false]{color:#8c998f}
@media(max-width:768px){.hs-map-style-picker .hs-topo-item{min-height:40px}}
.hs-topo-sw{width:22px;height:10px;flex:none;background-position:center;background-repeat:no-repeat}
.hs-sw-trail,.hs-sw-horse,.hs-sw-road,.hs-sw-water{background-color:#cdd6cf;border-radius:2px}
.hs-sw-trail{background-image:repeating-linear-gradient(90deg,#c00000 0 5px,transparent 5px 8px);background-size:100% 2px}
.hs-sw-horse{background-image:repeating-linear-gradient(90deg,#00b8d4 0 6px,transparent 6px 8px,#00b8d4 8px 10px,transparent 10px 12px);background-size:100% 2px}
.hs-sw-road{background-image:linear-gradient(#000,#000),repeating-linear-gradient(90deg,#000 0 4px,transparent 4px 6px);background-size:100% 2px,100% 1.5px;background-position:0 2px,0 6.5px}
.hs-sw-water{background-image:linear-gradient(#2f7fd8,#2f7fd8);background-size:100% 2px}
.hs-sw-peak{background:none;position:relative}.hs-sw-peak::before{content:'▲';position:absolute;inset:-3px 0 0;text-align:center;font-size:9px;color:#d4dfd6}
.hs-sw-slope{background:linear-gradient(90deg,#f5e74b,#f8a233,#e5322b,#9b45c9,#3557d6);border-radius:2px}
.hs-topo-note{position:absolute;left:50%;bottom:46px;transform:translateX(-50%);z-index:2;width:max-content;max-width:min(380px,calc(100% - 16px));text-align:center;padding:3px 7px;border-radius:4px;background:rgba(16,22,18,.78);color:#dfe8e1;font-size:11px;line-height:1.35;pointer-events:none}
@media (max-width:767px){.hs-topo-note{left:8px;bottom:auto;top:var(--hs-topo-note-top,112px);transform:none;text-align:left;max-width:calc(100% - 72px)}}
.hs-topo-slope-key{margin-top:3px;display:flex;flex-wrap:wrap;gap:2px 8px;justify-content:center}
.hs-topo-slope-key span{white-space:nowrap}.hs-topo-slope-key i{display:inline-block;width:9px;height:9px;margin-right:3px;border-radius:2px;vertical-align:-1px;opacity:.85}
.hs-topo-slope-src{margin-top:2px;color:#b5c2b8;font-size:10px}
@media (max-width:767px){.hs-topo-slope-key{justify-content:flex-start}}
@media (max-width:767px){#gosMobileWrap:has(#gosScrim.hs-open){z-index:9600!important}}
.hs-topo-popup .mapboxgl-popup-content{font-size:12px;line-height:1.4;color:#1c211d}
.hs-topo-popup hr{border:0;border-top:1px solid #ddd;margin:6px 0}
.hs-topo-popup .hs-topo-src{margin-top:3px;color:#555;font-size:11px}`;
  document.head.appendChild(css);

  // Switching province (BC / Alberta / Yukon / Sask) replaces the map instance: re-attach to the new map if the switch is on.
  setInterval(() => {
    for (const mode of Object.keys(maps)) {
      const m = maps[mode]();
      if (m && state.on[mode] && !m.__hsTopoBound) set(mode, true);
    }
  }, 1000);

  if (!patchPicker()) { const t = setInterval(() => { if (patchPicker()) clearInterval(t); }, 200); setTimeout(() => clearInterval(t), 20000); }
  window.HSTopoOverlay = { set, setGroup, groups: () => Object.assign({}, state.groups), isOn: mode => !!state.on[mode], layers: () => layerDefs({ getStyle: () => ({ name: '' }) }).map(l => l.id), state };
})();
