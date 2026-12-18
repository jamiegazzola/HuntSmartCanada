'use strict';
// The private repository is pinned as a git submodule. Only validated image
// files are copied into the existing password-protected species-map path.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFileSync } = require('node:child_process');
const source = path.join('private-species-map', 'species-map', 'data');
const dest = path.join('site', 'species-map', 'data');
const manifest = JSON.parse(fs.readFileSync(path.join(source, 'sources.json'), 'utf8'));
const groups = ['elk','moose','mule_deer','white_tailed_deer','mountain_goat','wild_sheep','caribou'];
const files = groups.flatMap(group => ['modern','historic'].map(era => `kmz-${group}-${era}.png`));
const staged = files.map(name => {
  const bytes = fs.readFileSync(path.join(source, name));
  const hash = crypto.createHash('sha256').update(bytes).digest('hex');
  if (!manifest[name]?.output_sha256 || hash !== manifest[name].output_sha256) throw new Error(`Private map asset failed integrity check: ${name}`);
  return [name, bytes];
});

const rooseveltIslandPath = path.join('species-map', 'data', 'roosevelt-island-historic-2005.png');
const rooseveltIslandBytes = fs.readFileSync(rooseveltIslandPath);
const rooseveltIslandHash = crypto.createHash('sha256').update(rooseveltIslandBytes).digest('hex');
if (rooseveltIslandHash !== 'fd0b753473311f8e11ce9645ef68460142a6f05b36969c55f51984852977b68f') {
  throw new Error('Roosevelt Island March 2005 raster failed integrity check');
}

// Keep the protected API/auth regression checks tied to the same build step that
// installs the private map so previews validate backend changes before main.
execFileSync(process.execPath, ['scripts/verify-private-species.mjs'], { stdio:'inherit' });

// Production viewer is intentionally limited to the exact species groups and
// two eras contained in the supplied KMZ. Do not expose legacy seasonal or
// subspecies-specific layers here: those are separate evidence products and
// visually mixing them with the KMZ makes the map misleading.
const appReplacements = [
  [
    "const response = await fetch(\`/species-map/api/species-data?kind=historicalSpecies&taxon=\${taxon}\`, { signal:renderAbort.signal });",
    "const response = await fetch(taxon === 'blackbear' ? 'data/black-bear-historical-1988.geojson?v=1988-source-1' : \`/species-map/api/species-data?kind=historicalSpecies&taxon=\${taxon}\`, { signal:renderAbort.signal });",
  ],
  [
    "Wood Bison: three mapped transboundary herd ranges; dates vary. Incomplete: Hay-Zama bison occasionally enter BC outside these mapped ranges. Not population density.",
    "Partial bison range: three mapped Wood Bison herds only. Plains Bison (Pink Mountain) and Hay-Zama range boundaries are missing. Not current population density. LEH success is unavailable because the hunt areas cross WMU boundaries.",
  ],
  [
`        if (item.key === 'wood_bison') {
          const river = await staticRange({ asset: 'data/hay-river-bison-context.geojson' }, renderAbort.signal);
          if (version !== renderVersion) return;
          contextData = new google.maps.Data({ map });
          contextData.addGeoJson(river);
          contextData.setStyle({ strokeColor: '#f5c76b', strokeOpacity: 0.95, strokeWeight: 2.5, clickable: false });
          document.getElementById('layer-note-text').textContent += ' Gold: Hay River reference. A 2000 BC plan mentions occasional Hay-Zama crossings in this drainage; the line is not a bison range or sighting.';
        } else if (item.key === 'caribou' || item.key === 'caribou_northern') {`,
`        if (item.key === 'caribou' || item.key === 'caribou_northern') {`,
  ],
  [
    "const DISPLAYED_SPECIES = new Set([...KMZ_HEATMAPS, 'roosevelt_elk', 'rocky_elk_kootenay']);",
    "const DISPLAYED_SPECIES = new Set([...KMZ_HEATMAPS, 'roosevelt_elk', 'black_bear']);",
  ],
  [
    "let viewMode = ['modern', 'winter', 'summer', 'historical'].includes(storedMode) ? storedMode : 'modern';",
    "let viewMode = ['modern', 'historical'].includes(storedMode) ? storedMode : 'modern';",
  ],
  [
    "const APP_BUILD = 'species-map-rebuild-v12';",
    "const APP_BUILD = 'species-map-sheep-vector-v1';",
  ],
  [
`    const item = speciesByKey[select.value];
    if (!item || !map) return;`,
`    const item = speciesByKey[select.value];
    if (!item || !map) return;
    const eraControl = document.querySelector('.era-control');
    const elkPolicy = window.HUNTSMART_ELK_POLICY;
    if (!elkPolicy) throw new Error('HuntSmart elk identity rules did not load.');
    const isRoosevelt = elkPolicy.isRoosevelt(item.key);
    const isRockyElk = elkPolicy.isRocky(item.key) && (typeof province === 'undefined' || province === 'bc');
    // Keep the common toolbar visible: Success is a child of .era-control.
    eraControl.hidden = false;
    eraControl.style.display = '';
    // Each elk distribution has one defensible era; other species keep both.
    eraModern.hidden = isRockyElk;
    eraHistorical.hidden = isRoosevelt;
    eraModern.textContent = isRoosevelt ? 'Distribution' : 'Modern';
    if ((isRoosevelt && viewMode !== 'modern') || (isRockyElk && viewMode !== 'historical')) {
      viewMode = isRoosevelt ? 'modern' : 'historical';
      setEraButtons();
    }
    const bcBison = item.key === 'wood_bison' && (typeof province === 'undefined' || province === 'bc');
    const bcBear = item.key === 'black_bear' && (typeof province === 'undefined' || province === 'bc');
    document.body.classList.toggle('bc-bear-bison', bcBison || bcBear);
    if (bcBear) {
      eraModern.hidden = true;
      if (viewMode !== 'historical') { viewMode = 'historical'; setEraButtons(); }
    }
    if (bcBison) {
      eraHistorical.hidden = true;
      eraModern.textContent = 'Partial range';
      if (viewMode !== 'modern') { viewMode = 'modern'; setEraButtons(); }
    }`,
  ],
  [
`    try {
      if (!showEvidence && KMZ_HEATMAPS.has(item.key) && (viewMode === 'modern' || viewMode === 'historical')) {`,
`    try {
      if (item.type === 'roosevelt') {
        document.getElementById('layer-note').hidden = false;
        document.getElementById('layer-source').hidden = true;
        document.getElementById('layer-attribution').hidden = true;
        document.getElementById('layer-note-text').textContent = 'One Roosevelt Elk layer. Island and coastal range use BC Wildlife Species Distribution Mapping 1990 Roosevelt polygons — the archived GIS source behind the March 2005 distribution map — including Rare/Occasional range. Mainland EPUs use their latest positive 2013–2023 abundance estimate divided by EPU land area. Colours share one density scale: pale green = rare/occasional or <0.004 elk/km²; green = 0.004–<0.10; yellow = 0.10–<0.40; red = ≥0.40 elk/km². Source years and survey methods differ.';

        const [historical, recent] = await Promise.all([
          historicRoosevelt(renderAbort.signal),
          recentRoosevelt(renderAbort.signal),
        ]);
        if (version !== renderVersion) return;

        const styleForClass = densityClass => {
          const styles = {
            R:{ color:'#7fb77a', fillOpacity:0.18, strokeOpacity:0.45, strokeWeight:0.55 },
            L:{ color:'#3f9646', fillOpacity:0.42, strokeOpacity:0.62, strokeWeight:0.7 },
            M:{ color:'#f4d03f', fillOpacity:0.52, strokeOpacity:0.72, strokeWeight:0.8 },
            H:{ color:'#d73027', fillOpacity:0.58, strokeOpacity:0.82, strokeWeight:0.9 },
          };
          return styles[densityClass] || styles.R;
        };

        activeData = new google.maps.Data({ map });
        activeData.addGeoJson(historical);
        activeData.setStyle(feature => {
          const densityClass = feature.getProperty('density_class') || feature.getProperty('historical_class');
          const style = styleForClass(densityClass);
          return {
            fillColor:style.color,
            fillOpacity:style.fillOpacity,
            strokeColor:style.color,
            strokeOpacity:style.strokeOpacity,
            strokeWeight:style.strokeWeight,
            zIndex:densityClass === 'R' ? 0 : 1,
            clickable:false,
          };
        });

        rooseveltMainlandData = new google.maps.Data({ map });
        rooseveltMainlandData.addGeoJson(recent);
        rooseveltMainlandData.setStyle(feature => {
          const densityClass = feature.getProperty('density_class');
          const style = styleForClass(densityClass);
          return {
            fillColor:style.color,
            fillOpacity:densityClass === 'R' ? 0.12 : Math.min(0.62, style.fillOpacity + 0.06),
            strokeColor:style.color,
            strokeOpacity:densityClass === 'R' ? 0.35 : 0.9,
            strokeWeight:densityClass === 'R' ? 0.7 : 1.15,
            zIndex:2,
            clickable:false,
          };
        });

        document.getElementById('roosevelt-history-link').hidden = false;
        document.getElementById('roosevelt-recent-link').hidden = false;
      } else if (item.key === 'caribou' && viewMode === 'modern') {
        // BC_CARIBOU_POPULATION_2023: official BC herd boundaries combined with
        // the province's latest published herd-level population estimates.
        const populationByHerd = {
          'Atlin':{population:1527,method:'survey'},
          'Calendar':{population:231,method:'minimum'},
          'Carcross':{population:851,method:'survey'},
          'Chase':{population:600,method:'ipm'},
          'Chinchaga':{population:322,method:'ipm'},
          'Edziza':{population:75,method:'survey'},
          'Finlay':{population:96,method:'survey'},
          'Frog':{population:206,method:'minimum'},
          'Gataga':{population:179,method:'survey'},
          'Horseranch':{population:550,method:'expert'},
          'Level-Kawdy':{population:1552,method:'combined_survey'},
          'Liard Plateau':{population:151,method:'survey'},
          'Little Rancheria':{population:752,method:'survey'},
          'Maxhamish':{population:112,method:'minimum'},
          'Muskwa':{population:917,method:'survey'},
          'Pink Mountain':{population:533,method:'survey'},
          'Rabbit':{population:1111,method:'survey'},
          'Snake-Sahtaneh':{population:314,method:'minimum'},
          'Spatsizi':{population:2136,method:'combined_survey'},
          'Swan Lake':{population:702,method:'survey'},
          'Thutade':{population:116,method:'minimum'},
          'Tsenaglode':{population:840,method:'survey'},
          'Westside Fort Nelson':{population:203,method:'survey'},
          'Itcha-Ilgachuz':{population:559,method:'ipm'},
          'Charlotte Alplands':{population:27,method:'ipm'},
          'Rainbows':{population:40,method:'ipm'},
          'Tweedsmuir':{population:178,method:'ipm'},
          'Telkwa':{population:31,method:'ipm'},
          'Takla':{population:38,method:'ipm'},
          'Wolverine':{population:330,method:'ipm'},
          'Graham':{population:128,method:'ipm'},
          'Moberly':{population:138,method:'ipm'},
          'Scott':{population:null,method:'unavailable'},
          'Kennedy Siding':{population:138,method:'ipm'},
          'Quintette':{population:140,method:'ipm'},
          'Narraway':{population:129,method:'combined_ipm'},
          'Redrock-Prairie Creek':{population:null,method:'unavailable'},
          'Hart Ranges':{population:510,method:'combined_ipm'},
          'North Cariboo':{population:169,method:'ipm'},
          'Narrow Lake':{population:2,method:'ipm'},
          'Barkerville':{population:50,method:'ipm'},
          'Wells Gray North':{population:202,method:'ipm'},
          'Wells Gray South':{population:187,method:'ipm'},
          'Groundhog':{population:46,method:'ipm'},
          'Columbia North':{population:219,method:'ipm'},
          'Frisby Boulder':{population:8,method:'ipm'},
          'Central Selkirks':{population:27,method:'ipm'}
        };
        const surveyYears={'Atlin':2019,'Calendar':2022,'Carcross':2019,'Edziza':2017,'Finlay':2020,'Frog':2023,'Gataga':2023,'Horseranch':2023,'Level-Kawdy':2023,'Liard Plateau':2022,'Little Rancheria':2022,'Maxhamish':2022,'Muskwa':2004,'Pink Mountain':2021,'Rabbit':2022,'Snake-Sahtaneh':2022,'Spatsizi':2023,'Swan Lake':2021,'Thutade':2019,'Tsenaglode':2021,'Westside Fort Nelson':2022};
        const ringAreaKm2 = (ring) => {
          if (!Array.isArray(ring) || ring.length < 3) return 0;
          const radius = 6371.0088;
          let sum = 0;
          for (let i = 0; i < ring.length; i += 1) {
            const a = ring[i];
            const b = ring[(i + 1) % ring.length];
            const lon1 = Number(a?.[0]) * Math.PI / 180;
            const lon2 = Number(b?.[0]) * Math.PI / 180;
            const lat1 = Number(a?.[1]) * Math.PI / 180;
            const lat2 = Number(b?.[1]) * Math.PI / 180;
            if (![lon1, lon2, lat1, lat2].every(Number.isFinite)) continue;
            let deltaLon = lon2 - lon1;
            if (deltaLon > Math.PI) deltaLon -= 2 * Math.PI;
            if (deltaLon < -Math.PI) deltaLon += 2 * Math.PI;
            sum += deltaLon * (2 + Math.sin(lat1) + Math.sin(lat2));
          }
          return Math.abs(sum * radius * radius / 2);
        };
        const polygonAreaKm2 = (rings) => {
          if (!Array.isArray(rings) || !rings.length) return 0;
          const outer = ringAreaKm2(rings[0]);
          const holes = rings.slice(1).reduce((total, ring) => total + ringAreaKm2(ring), 0);
          return Math.max(0, outer - holes);
        };
        const geometryAreaKm2 = (geometry) => {
          if (!geometry) return 0;
          if (geometry.type === 'Polygon') return polygonAreaKm2(geometry.coordinates);
          if (geometry.type === 'MultiPolygon') return (geometry.coordinates || []).reduce((total, polygon) => total + polygonAreaKm2(polygon), 0);
          return 0;
        };

        const raw = await staticRange({ asset:'data/caribou-herds.geojson', key:'caribou' }, renderAbort.signal);
        if (version !== renderVersion) return;
        const features = raw.features.map((feature) => {
          const herd = feature.properties?.HERD_NAME;
          const estimate = populationByHerd[herd] || { population:null, method:'unavailable' };
          const area = geometryAreaKm2(feature.geometry);
          const population = estimate.population == null ? NaN : Number(estimate.population);
          const density = Number.isFinite(population) && population >= 0 && area > 0 ? population / area : null;
          return {
            ...feature,
            properties:{
              ...(feature.properties || {}),
              POPULATION_ESTIMATE:Number.isFinite(population) ? population : null,
              POPULATION_METHOD:estimate.method,
              POPULATION_YEAR:estimate.method==='ipm'||estimate.method==='combined_ipm'?2023:(surveyYears[herd]||null),
              RANGE_AREA_KM2:area,
              DENSITY_PER_KM2:density,
              DENSITY_IS_MINIMUM:estimate.method === 'minimum'
            }
          };
        });
        const positive = features
          .map(feature => Number(feature.properties?.DENSITY_PER_KM2))
          .filter(value => Number.isFinite(value) && value > 0)
          .sort((a,b) => a - b);
        if (!positive.length) throw new Error('Caribou population-density values are unavailable.');
        const quantile = (p) => positive[Math.min(positive.length - 1, Math.floor((positive.length - 1) * p))];
        const cuts = [quantile(0.25), quantile(0.5), quantile(0.75)];
        for(const feature of features){const density=feature.properties.DENSITY_PER_KM2;feature.properties.DENSITY_LABEL=density==null?'Unavailable':density<=0?'Zero estimate':density<=cuts[0]?'Lower quartile':density<=cuts[1]?'Moderate':density<=cuts[2]?'High':'Highest quartile';}
        const payload = { ...raw, features };
        activeData = new google.maps.Data({ map });
        activeData.addGeoJson(payload);
        activeData.setStyle((feature) => {
          const density = Number(feature.getProperty('DENSITY_PER_KM2'));
          if (!Number.isFinite(density)) return { fillColor:'#8a949f', fillOpacity:0.24, strokeColor:'#8a949f', strokeOpacity:0.8, strokeWeight:1, clickable:false };
          if (density <= 0) return { fillColor:'#8a949f', fillOpacity:0.08, strokeColor:'#8a949f', strokeOpacity:0.55, strokeWeight:0.8, clickable:false };
          const level = density <= cuts[0] ? 1 : density <= cuts[1] ? 2 : density <= cuts[2] ? 3 : 4;
          const color = ['#3f9646','#f4d03f','#f48b27','#d73027'][level - 1];
          return { fillColor:color, fillOpacity:0.52, strokeColor:color, strokeOpacity:0.92, strokeWeight:1.15, clickable:false };
        });
        document.getElementById('layer-note').hidden = false;
        document.getElementById('layer-source').hidden = false;
        document.getElementById('layer-source').href = 'https://www2.gov.bc.ca/assets/gov/environment/plants-animals-and-ecosystems/wildlife-wildlife-habitat/caribou/bc_caribou_herds_population_estimates.pdf';
        document.getElementById('layer-attribution').hidden = true;
        document.getElementById('layer-note-text').textContent = 'Modern: official BC caribou herd boundaries combined with the province’s latest published herd population estimates. Colour ranks estimated management-range density (population ÷ mapped herd area) by quartile: green lower, yellow moderate, orange high, red highest. IPM estimates are used where available; otherwise survey, minimum-known-alive or expert estimates. Grey means no defensible current estimate. This is average herd-range density, not animal locations; combined, minimum-count and transboundary values are approximate.';
      } else if (window.HUNTSMART_ELK_POLICY.isRocky(item.key)) {
        // ROCKY_MOUNTAIN_ELK_ONLY: render the precise historical March 2005
        // image from the user's KMZ, masked against BC Region 1/2 polygons.
        // Do not alter the independent Roosevelt Elk rendering path.
        const cacheKey = 'rocky_elk_march_2005_clipped';
        let rockyUrl = dynamicCache.get(cacheKey);
        if (!rockyUrl) {
          const kmzUrl = await kmzOverlayUrl('kmz-elk-historic.png', renderAbort.signal);
          const response = await fetch('data/rocky-elk-excluded-regions.geojson?v=2005-1', { signal: renderAbort.signal });
          if (!response.ok) throw new Error('Rocky Mountain Elk region boundaries are unavailable.');
          const regions = await response.json();
          if (regions?.type !== 'FeatureCollection' || regions.features?.length !== 2 ||
              !['1','2'].every(id => regions.features.some(feature => feature.properties?.region_id === id))) {
            throw new Error('Rocky Mountain Elk exclusion boundaries are invalid.');
          }
          const image = await loadKmzImage(kmzUrl, renderAbort.signal);
          if (version !== renderVersion) return;
          const canvas = document.createElement('canvas');
          canvas.width = image.naturalWidth;
          canvas.height = image.naturalHeight;
          if (!canvas.width || !canvas.height) throw new Error('Rocky Mountain Elk KMZ dimensions are invalid.');
          const ctx = canvas.getContext('2d', { alpha:true });
          ctx.drawImage(image, 0, 0);
          const mercator = lat => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
          const northM = mercator(BOUNDS.north);
          const southM = mercator(BOUNDS.south);
          const project = point => [
            (point[0] - BOUNDS.west) / (BOUNDS.east - BOUNDS.west) * canvas.width,
            (northM - mercator(point[1])) / (northM - southM) * canvas.height
          ];
          ctx.globalCompositeOperation = 'destination-out';
          for (const feature of regions.features) {
            const geometry = feature.geometry;
            const polygons = geometry?.type === 'Polygon' ? [geometry.coordinates] :
              geometry?.type === 'MultiPolygon' ? geometry.coordinates : [];
            if (!polygons.length) throw new Error('Rocky Mountain Elk region geometry is invalid.');
            for (const polygon of polygons) {
              ctx.beginPath();
              for (const ring of polygon) {
                ring.forEach((point, i) => {
                  const xy = project(point);
                  if (i === 0) ctx.moveTo(xy[0], xy[1]);
                  else ctx.lineTo(xy[0], xy[1]);
                });
                ctx.closePath();
              }
              ctx.fill('evenodd');
            }
          }
          rockyUrl = canvas.toDataURL('image/png');
          dynamicCache.set(cacheKey, rockyUrl);
        }
        if (version !== renderVersion) return;
        activeOverlay = new google.maps.GroundOverlay(rockyUrl, BOUNDS, { map, opacity:1, clickable:false });
        document.getElementById('layer-note').hidden = false;
        document.getElementById('layer-source').hidden = true;
        document.getElementById('layer-attribution').hidden = true;
        document.getElementById('layer-note-text').textContent = 'Rocky Mountain Elk — March 2005 historical relative-abundance source; original colour classes preserved.';
      } else if (!showEvidence && KMZ_HEATMAPS.has(item.key) && !(item.key === 'wild_sheep' && viewMode === 'historical') && (viewMode === 'modern' || viewMode === 'historical')) {`,
  ],
  [
    "document.getElementById('layer-note-text').textContent = 'Green: broad Vancouver Island Roosevelt elk range context, not confirmed presence everywhere or local density. Choose Winter for mapped Island winter habitat.';",
    "document.getElementById('layer-note-text').textContent = 'Mainland: latest positive 2013–2023 EPU abundance normalized by EPU area. Island: broad range context plus approved winter range where mapped.';",
  ],
  [
    "rooseveltMainlandData.setStyle({ fillOpacity:0, strokeColor:'#f5c76b', strokeOpacity:0.95, strokeWeight:1.6, zIndex:1, clickable:false });",
    "rooseveltMainlandData.setStyle((feature) => { const heat = Math.max(1, Math.min(4, Number(feature.getProperty('heat_class')) || 1)); const color = ['#3f9646','#f4d03f','#f48b27','#d73027'][heat - 1]; return { fillColor:color, fillOpacity:0.4, strokeColor:color, strokeOpacity:0.9, strokeWeight:1.3, zIndex:1, clickable:false }; });",
  ],
  [
    "document.getElementById('layer-note-text').textContent += ' Gold: mainland management units with nonzero estimates from 2013–2023, depending on unit. Outlines are not exact current occupancy or density.';",
    "document.getElementById('layer-note-text').textContent += ' Mainland fill: green→red ranks recently surveyed EPUs from lower→higher estimated elk density using each unit’s latest positive 2013–2023 estimate divided by EPU land area. It is management-unit scale, not exact animal locations.';",
  ],
  [
`          staticRange({ asset: 'data/roosevelt-elk-harvest-context.geojson' }, renderAbort.signal).then((payload) => {
            if (version !== renderVersion) return;
            contextData = new google.maps.Data({ map });
            contextData.addGeoJson(payload);
            contextData.setStyle({ fillOpacity: 0, strokeColor: '#d19cff', strokeOpacity: 0.9, strokeWeight: 1.8, clickable: false });
            document.getElementById('layer-note-text').textContent += ' Purple: units with 2020–24 licensed elk harvest, not identified to subspecies, exact location or density.';
            document.getElementById('gap-link').hidden = false;
          }),`,
`          staticRange({ asset: 'data/roosevelt-island-winter-range.geojson' }, renderAbort.signal).then((payload) => {
            if (version !== renderVersion) return;
            contextData = new google.maps.Data({ map });
            contextData.addGeoJson(payload);
            contextData.setStyle({ fillColor:'#f4b63f', fillOpacity:0.34, strokeColor:'#f4b63f', strokeOpacity:0.85, strokeWeight:1.1, zIndex:2, clickable:false });
            document.getElementById('layer-note-text').textContent += ' Orange on Vancouver Island: approved Roosevelt elk winter range where mapped. This is verified habitat evidence, not complete year-round range or local density.';
          }),`,
  ],
];

function patchKmzGeoref(input) {
  let app = input;

  const cacheAnchor = '  const rasterCache = new Map();\n';
  const cacheReplacement = '  const rasterCache = new Map();\n  const kmzOverlayCache = new Map();\n  let kmzManifestPromise = null;\n';
  if (!app.includes(cacheAnchor)) throw new Error('Private species viewer raster cache anchor is missing');
  app = app.replace(cacheAnchor, cacheReplacement);

  const helperAnchor = '  async function rasterUrl(item) {';
  const helper = `  async function loadKmzManifest() {
    if (!kmzManifestPromise) {
      kmzManifestPromise = fetch('data/sources.json?v=georef-2', { cache: 'no-store' }).then((response) => {
        if (!response.ok) throw new Error('Species map metadata could not load.');
        return response.json();
      });
      kmzManifestPromise.catch(() => { kmzManifestPromise = null; });
    }
    return kmzManifestPromise;
  }

  async function loadKmzImage(src, signal) {
    const image = new Image();
    image.decoding = 'async';
    image.src = src;
    const loaded = new Promise((resolve, reject) => {
      image.onload = resolve;
      image.onerror = () => reject(new Error('Species heat-map image could not load.'));
    });
    if (image.decode) {
      try { await image.decode(); } catch { await loaded; }
    } else {
      await loaded;
    }
    if (signal?.aborted) throw new DOMException('The request was aborted.', 'AbortError');
    return image;
  }

  async function kmzOverlayUrl(assetName, signal) {
    if (kmzOverlayCache.has(assetName)) return kmzOverlayCache.get(assetName);
    const promise = (async () => {
      const manifest = await loadKmzManifest();
      const src = \`data/\${assetName}?v=georef-2\`;
      const processing = String(manifest?.[assetName]?.processing || '');
      if (!processing.includes('Nearest-row reprojection from linear latitude to Web Mercator')) return src;

      const image = await loadKmzImage(src, signal);
      const width = image.naturalWidth;
      const height = image.naturalHeight;
      if (!width || !height) throw new Error('Species heat-map image dimensions are invalid.');

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { alpha: true });
      ctx.imageSmoothingEnabled = false;

      const mercator = (lat) => Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360));
      const northM = mercator(BOUNDS.north);
      const southM = mercator(BOUNDS.south);
      const latSpan = BOUNDS.north - BOUNDS.south;

      // The current private PNGs were warped once during the KMZ build and then
      // positioned again by Google GroundOverlay. Undo that first row warp so
      // their transparent BC mask and heat classes return to the source KML grid.
      for (let y = 0; y < height; y += 1) {
        const lat = BOUNDS.north - (y + 0.5) / height * latSpan;
        const projectedY = (northM - mercator(lat)) / (northM - southM) * height - 0.5;
        const sourceY = Math.max(0, Math.min(height - 1, Math.round(projectedY)));
        ctx.drawImage(image, 0, sourceY, width, 1, 0, y, width, 1);
      }

      if (signal?.aborted) throw new DOMException('The request was aborted.', 'AbortError');
      return canvas.toDataURL('image/png');
    })();
    kmzOverlayCache.set(assetName, promise);
    promise.catch(() => kmzOverlayCache.delete(assetName));
    return promise;
  }

`;
  if (!app.includes(helperAnchor)) throw new Error('Private species viewer raster function anchor is missing');
  app = app.replace(helperAnchor, helper + helperAnchor);

  const overlayAnchor = "        activeOverlay = new google.maps.GroundOverlay(`data/kmz-${item.key}-${historical ? 'historic' : 'modern'}.png?v=1`, BOUNDS, { map, opacity: 1, clickable: false });";
  const overlayReplacement = "        const kmzAsset = `kmz-${item.key}-${historical ? 'historic' : 'modern'}.png`;\n        const kmzUrl = await kmzOverlayUrl(kmzAsset, renderAbort.signal);\n        if (version !== renderVersion) return;\n        activeOverlay = new google.maps.GroundOverlay(kmzUrl, BOUNDS, { map, opacity: 1, clickable: false });";
  if (!app.includes(overlayAnchor)) throw new Error('Private species viewer KMZ overlay anchor is missing');
  app = app.replace(overlayAnchor, overlayReplacement);

  const buildPattern = /const APP_BUILD = 'species-map-[^']+';/;
  if (!buildPattern.test(app)) throw new Error('Private species viewer build marker is missing');
  app = app.replace(buildPattern, "const APP_BUILD = 'species-map-georef-v2';");
  return app;
}

function patchKmzBackgroundPreload(input) {
  let app = input;

  const cacheAnchor = '  const kmzOverlayCache = new Map();\n  let kmzManifestPromise = null;\n';
  const cacheReplacement = '  const kmzOverlayCache = new Map();\n  const kmzGroundOverlayCache = new Map();\n  const historicalArchiveCache = new Map();\n  const historicalDataLayerCache = new Map();\n  let kmzManifestPromise = null;\n  let backgroundKmzPreloadStarted = false;\n';
  if (!app.includes(cacheAnchor)) throw new Error('KMZ URL cache anchor is missing');
  app = app.replace(cacheAnchor, cacheReplacement);

  const helperAnchor = '  async function rasterUrl(item) {';
  const helper = [
    '  async function getKmzGroundOverlay(assetName, signal) {',
    '    if (kmzGroundOverlayCache.has(assetName)) return kmzGroundOverlayCache.get(assetName);',
    '    const promise = (async () => {',
    '      const url = await kmzOverlayUrl(assetName, signal);',
    "      if (signal?.aborted) throw new DOMException('The request was aborted.', 'AbortError');",
    '      return new google.maps.GroundOverlay(url, BOUNDS, { opacity:1, clickable:false });',
    '    })();',
    '    kmzGroundOverlayCache.set(assetName, promise);',
    '    promise.catch(() => kmzGroundOverlayCache.delete(assetName));',
    '    return promise;',
    '  }',
    '',
    '  async function loadHistoricalArchive(taxon) {',
    '    if (historicalArchiveCache.has(taxon)) return historicalArchiveCache.get(taxon);',
    "    const promise = fetch('/species-map/api/species-data?kind=historicalSpecies&taxon=' + encodeURIComponent(taxon))",
    "      .then(response => { if (!response.ok) throw new Error('Historical archive unavailable'); return response.json(); })",
    "      .then(data => { if (data?.type !== 'FeatureCollection' || !Array.isArray(data.features) || !data.features.length) throw new Error('Invalid historical archive'); return data; });",
    '    historicalArchiveCache.set(taxon, promise);',
    '    promise.catch(() => historicalArchiveCache.delete(taxon));',
    '    return promise;',
    '  }',
    '',
    '  async function getWildSheepHistoricalLayer() {',
    "    const key = 'wild_sheep:historical';",
    '    if (historicalDataLayerCache.has(key)) return historicalDataLayerCache.get(key);',
    "    const promise = Promise.all(['stone','dall','rocky','california'].map(loadHistoricalArchive)).then(collections => {",
    '      const features = collections.flatMap(collection => collection.features);',
    '      const layer = new google.maps.Data();',
    "      layer.addGeoJson({ type:'FeatureCollection', features });",
    '      layer.setStyle(feature => {',
    "        const color = { L:'#3f9646', M:'#f4d03f', H:'#d73027' }[feature.getProperty('historical_class')] || '#3f9646';",
    "        return { fillColor:color, fillOpacity:0.62, strokeColor:'#fff', strokeOpacity:0.25, strokeWeight:0.5, zIndex:1, clickable:false };",
    '      });',
    '      return layer;',
    '    });',
    '    historicalDataLayerCache.set(key, promise);',
    '    promise.catch(() => historicalDataLayerCache.delete(key));',
    '    return promise;',
    '  }',
    '',
    '  function scheduleBackgroundKmzPreload() {',
    '    if (backgroundKmzPreloadStarted) return;',
    '    backgroundKmzPreloadStarted = true;',
    '    const keys = [...KMZ_HEATMAPS];',
    "    const queue = [...keys.map(key => 'kmz-' + key + '-historic.png'), ...keys.filter(key => key !== 'caribou').map(key => 'kmz-' + key + '-modern.png')];",
    '    const preloadController = new AbortController();',
    '    let index = 0;',
    '    let vectorWarmupStarted = false;',
    '',
    '    const warmVectors = () => {',
    '      if (vectorWarmupStarted) return;',
    '      vectorWarmupStarted = true;',
    '      Promise.allSettled([',
    '        getWildSheepHistoricalLayer(),',
    '        historicRoosevelt(preloadController.signal),',
    '        recentRoosevelt(preloadController.signal),',
    "        staticRange({ asset:'data/caribou-herds.geojson', key:'caribou' }, preloadController.signal),",
    '      ]);',
    '    };',
    '',
    '    const schedule = () => {',
    '      if (index >= queue.length) { warmVectors(); return; }',
    '      if (index >= keys.length) warmVectors();',
    '      const run = async () => {',
    '        const assetName = queue[index++];',
    '        try {',
    '          await getKmzGroundOverlay(assetName, preloadController.signal);',
    '        } catch (error) {',
    "          if (error?.name !== 'AbortError') console.warn('Species background preload failed:', assetName, error);",
    '        }',
    '        schedule();',
    '      };',
    "      if ('requestIdleCallback' in window) {",
    '        window.requestIdleCallback(() => { void run(); }, { timeout:800 });',
    '      } else {',
    '        setTimeout(() => { void run(); }, 40);',
    '      }',
    '    };',
    '',
    '    schedule();',
    '  }',
    '',
  ].join('\n');
  if (!app.includes(helperAnchor)) throw new Error('Species raster helper anchor is missing');
  app = app.replace(helperAnchor, helper + helperAnchor);

  const overlayBefore = [
    "        const kmzAsset = `kmz-${item.key}-${historical ? 'historic' : 'modern'}.png`;",
    '        const kmzUrl = await kmzOverlayUrl(kmzAsset, renderAbort.signal);',
    '        if (version !== renderVersion) return;',
    '        activeOverlay = new google.maps.GroundOverlay(kmzUrl, BOUNDS, { map, opacity: 1, clickable: false });',
  ].join('\n');
  const overlayAfter = [
    "        const kmzAsset = 'kmz-' + item.key + '-' + (historical ? 'historic' : 'modern') + '.png';",
    '        const overlay = await getKmzGroundOverlay(kmzAsset, renderAbort.signal);',
    '        if (version !== renderVersion) return;',
    '        overlay.setMap(map);',
    '        activeOverlay = overlay;',
  ].join('\n');
  if (!app.includes(overlayBefore)) throw new Error('KMZ GroundOverlay render anchor is missing');
  app = app.replace(overlayBefore, overlayAfter);

  const sheepBranchAnchor = "      } else if (!showEvidence && KMZ_HEATMAPS.has(item.key) && !(item.key === 'wild_sheep' && viewMode === 'historical') && (viewMode === 'modern' || viewMode === 'historical')) {";
  const sheepBranchReplacement = [
    "      } else if (item.key === 'wild_sheep' && viewMode === 'historical') {",
    '        const layer = await getWildSheepHistoricalLayer();',
    '        if (version !== renderVersion) return;',
    '        layer.setMap(map);',
    '        activeData = layer;',
    "        document.getElementById('layer-source').href = 'https://a100.gov.bc.ca/pub/acat/public/viewReport.do?reportId=40140';",
    "        document.getElementById('layer-attribution').hidden = true;",
    "        document.getElementById('layer-note-text').textContent = 'Historical: BC 1988 wild sheep distribution. Green, yellow and red show historical low, medium and high classes, not current density or confirmed present-day range.';",
    sheepBranchAnchor,
  ].join('\n');
  if (!app.includes(sheepBranchAnchor)) throw new Error('Historical wild sheep render anchor is missing');
  app = app.replace(sheepBranchAnchor, sheepBranchReplacement);

  const initAnchor = '      renderSelected();\n    } catch (error) {';
  const initReplacement = '      renderSelected();\n      scheduleBackgroundKmzPreload();\n    } catch (error) {';
  if (!app.includes(initAnchor)) throw new Error('Species-map init render anchor is missing');
  app = app.replace(initAnchor, initReplacement);

  if (!app.includes('kmzGroundOverlayCache')) throw new Error('GroundOverlay cache patch failed');
  if (!app.includes('getWildSheepHistoricalLayer')) throw new Error('Historical wild sheep cache patch failed');
  if (!app.includes('scheduleBackgroundKmzPreload();')) throw new Error('Background preload hook patch failed');
  return app;
}
function patchProductionApp(input) {
  let app = input;
  for (const [before, after] of appReplacements) {
    if (!app.includes(before)) throw new Error(`Private species viewer patch target missing: ${before}`);
    app = app.replace(before, after);
  }
  app = patchKmzGeoref(app);
  app = patchKmzBackgroundPreload(app);
  // Parse the exact production output during every build, including deploy previews,
  // so a malformed build-time replacement cannot reach main unnoticed.
  new Function(app);
  return app;
}

const sourceAppPath = path.join(source, '..', 'app.js');
const patchedApp = patchProductionApp(fs.readFileSync(sourceAppPath, 'utf8'));
if (process.env.CONTEXT !== 'production') {
  console.log(`Verified ${staged.length} private map assets, Roosevelt Island source, corrected KMZ georeferencing, and the production viewer patch. Installation is limited to production.`);
  process.exit(0);
}

fs.mkdirSync(dest, { recursive: true });
for (const [name, bytes] of staged) fs.writeFileSync(path.join(dest, name), bytes);
fs.copyFileSync(path.join(source, 'sources.json'), path.join(dest, 'sources.json'));
for (const file of ['app.js', 'index.html', 'app.css', 'species-catalog.js']) {
  fs.copyFileSync(path.join(source, '..', file), path.join(dest, '..', file));
}
fs.writeFileSync(path.join(dest, '..', 'app.js'), patchedApp);

const catalogPath = path.join(dest, '..', 'species-catalog.js');
let catalog = fs.readFileSync(catalogPath, 'utf8');
catalog = catalog.replace("label: 'Mule Deer (including Black-tailed Deer)'", "label: 'Mule Deer'");
catalog = catalog.replace("label: 'Elk'", "label: 'Rocky Mountain Elk'");
// Exclude Bison from the published registry, not just its dropdown.
catalog = catalog.replace(/^\s*\{ key: 'wood_bison', [^\n]*\},\r?\n/m, '\n');
if (catalog.includes("key: 'wood_bison'")) throw new Error('Bison must not be published in the species registry');
fs.writeFileSync(catalogPath, catalog);

// Keep the legacy elements in the private source DOM so older JS references
// remain safe, but remove them completely from the production interface.
const cssPath = path.join(dest, '..', 'app.css');
fs.appendFileSync(cssPath, `
/* HuntSmart KMZ-only production controls */
#era-winter,
#era-summer,
.evidence-toggle,
.layer-note { display: none !important; }
.era-control button { flex: 1 1 50%; }
/* Source notes for the two non-KMZ species remain in the existing settings panel. */
body.bc-bear-bison .layer-note:not([hidden]) { display: block !important; }
`);

console.log(`Installed ${staged.length} verified private map assets in KMZ-only mode.`);
