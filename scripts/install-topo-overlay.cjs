// Production: install the "Trails & terrain" map overlay (topo-overlay.js) with its BC tiles served from Mapbox tilesets
// (jamiegazzola.prq0q6 trails/roads/peaks, jamiegazzola.3yej4v road-permit roads; uploaded MBTiles built by
// scripts/build-topo-province.py and scripts/build-topo-bc-roadpermits.py, packed by scripts/pack-topo-mbtiles.py).
// Off by default; a switch in map Settings turns it on. Runs last in the Netlify build.
'use strict';
const fs=require('fs'),crypto=require('crypto'),assert=require('assert');
const src=fs.readFileSync('topo-overlay.js');
const hash=crypto.createHash('sha256').update(src).digest('hex').slice(0,16);
fs.writeFileSync('site/topo-overlay.js',src);
// The overlay reads /topo/province.json for its version and source notes; the tiles themselves come from Mapbox.
fs.mkdirSync('site/topo',{recursive:true});
fs.writeFileSync('site/topo/province.json',JSON.stringify({v:'mapbox-'+hash.slice(0,8),layer:'topo',minzoom:9,maxzoom:14,
 tilesets:{topo:'jamiegazzola.prq0q6',road_permits:'jamiegazzola.3yej4v'},
 sources:{osm:{name:'OpenStreetMap (Geofabrik BC extract)',licence:'ODbL 1.0, (c) OpenStreetMap contributors',url:'https://www.openstreetmap.org/copyright'},
  fsr:{name:'BC Forest Tenure road segments',licence:'Open Government Licence - British Columbia',url:'https://catalogue.data.gov.bc.ca/dataset/forest-tenure-road-segment-lines'},
  rec:{name:'BC Recreation Sites and Trails, recreation lines',licence:'Open Government Licence - British Columbia',url:'https://catalogue.data.gov.bc.ca/dataset/recreation-line'}}}));
const page='site/index.html';
let html=fs.readFileSync(page,'utf8');
assert(!/topo-overlay\.js/.test(html),'topo-overlay.js already installed');
html=html.replace('</head>','<script>window.HS_TOPO_MAPBOX=true;</script><script defer src="/topo-overlay.js?v='+hash+'"></script>\n</head>');
assert(/topo-overlay\.js\?v=/.test(html),'install failed');
fs.writeFileSync(page,html);
console.log('PASS Trails & terrain overlay installed (Mapbox tilesets) /topo-overlay.js?v='+hash);
