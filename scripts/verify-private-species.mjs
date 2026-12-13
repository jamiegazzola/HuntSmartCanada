import assert from 'node:assert/strict';
import handler, { config as functionConfig, filterHistoricalRoosevelt, matchRecentRoosevelt, filterSeasonalCaribou, filterHistoricalSpecies } from '../netlify/functions/species-data.mjs';

const request = kind => new Request(`https://example.test/species-map/api/species-data?kind=${kind}`);
let response;
const geometry = { type:'Polygon', coordinates:[] };
assert.equal(filterHistoricalSpecies({type:'FeatureCollection',features:[
  {type:'Feature',geometry,properties:{HSV:'M',Density_Co:'ONE SHEEP PER 1.3-5 SQ. KILOMETRES'}},
  {type:'Feature',geometry,properties:{HSV:'M',Density_Co:'NOT PRESENT'}},
]}, 'sheep').features.length, 1);
const seasonal = filterSeasonalCaribou({ type:'FeatureCollection', features:[
  {type:'Feature', geometry:{type:'Polygon',coordinates:[[[0,0],[1,0],[1,1],[0,0]]]}, properties:{Herd:'Graham',Quality:'High'}},
  {type:'Feature', geometry, properties:{Herd:'Narraway',Quality:'Migration Route'}},
] }, 'summer');
assert.equal(seasonal.features.length, 1);
assert.equal(seasonal.features[0].properties.herd, 'Graham');
assert.equal(seasonal.source_year, 2017);
const historical = filterHistoricalRoosevelt({ type:'FeatureCollection', features:[
  { type:'Feature', geometry, properties:{ HSV:'M', Density_Co:'1 ELK PER 2.5-10 SQ KM' } },
  { type:'Feature', geometry, properties:{ HSV:'M', Density_Co:'NOT PRESENT' } },
  { type:'Feature', geometry, properties:{ HSV:'?', Density_Co:'STATUS UNKNOWN' } },
] });
assert.equal(historical.features.length, 1, 'Contradictory and unknown historical classes must be omitted');
const recent = matchRecentRoosevelt({ features:[
  { type:'Feature', geometry, properties:{ EPU_Unit_Name:'Pitt', EPU_LAND_km2:100 } },
  { type:'Feature', geometry, properties:{ EPU_Unit_Name:'Coast', EPU_LAND_km2:100 } },
  { type:'Feature', geometry, properties:{ EPU_Unit_Name:'Valley', EPU_LAND_km2:100 } },
  { type:'Feature', geometry, properties:{ EPU_Unit_Name:'Range', EPU_LAND_km2:100 } },
  { type:'Feature', geometry, properties:{ EPU_Unit_Name:'Not matched', EPU_LAND_km2:100 } },
] }, { features:[
  { attributes:{ EPU:'Pitt', Year:'2019', standard_estimate:5 } },
  { attributes:{ EPU:'Pitt', Year:'2023', model_estimate:10 } },
  { attributes:{ EPU:'Pitt', Year:'2024', model_estimate:70 } },
  { attributes:{ EPU:'Coast', Year:'2023', standard_estimate:20 } },
  { attributes:{ EPU:'Valley', Year:'2023', standard_estimate:30 } },
  { attributes:{ EPU:'Range', Year:'2023', standard_estimate:40 } },
  { attributes:{ EPU:'Not matched', Year:'2023', standard_estimate:0 } },
] });
assert.equal(recent.features.length, 4);
assert.equal(recent.density_scale, 'absolute_elk_per_km2');
assert.deepEqual(recent.density_thresholds, { rare_below:0.004, low_min:0.004, moderate_min:0.1, high_min:0.4 });
const pitt = recent.features.find(feature => feature.properties.unit === 'Pitt');
assert.equal(pitt.properties.survey_year, 2023);
assert.equal(pitt.properties.estimate, 10);
assert.equal(pitt.properties.estimate_source, 'model');
assert.equal(pitt.properties.density_per_km2, 0.1);
assert.deepEqual(recent.features.map(feature => feature.properties.density_class), ['M', 'M', 'M', 'H']);
assert.throws(() => matchRecentRoosevelt({ features:[] }, { features:[], exceededTransferLimit:true }));
assert.throws(() => matchRecentRoosevelt({ features:[{ geometry, properties:{ EPU_Unit_Name:'Pitt', EPU_LAND_km2:100 } }] }, { features:[
  { attributes:{ EPU:'Pitt', Year:'2023', standard_estimate:10 } },
  { attributes:{ EPU:'P-i-t-t', Year:'2023', standard_estimate:10 } },
] }), 'Ambiguous normalized names must not be joined');
const originalFetch = globalThis.fetch;
globalThis.fetch = async () => ({ ok: true, json: async () => ({ type: 'FeatureCollection', features: [
  { type: 'Feature', properties: { POP_Est_2012: 50, EPU_LAND_km2: 100 }, geometry: null },
  { type: 'Feature', properties: { POP_Est_2012: null, EPU_LAND_km2: 100 }, geometry: null },
  { type: 'Feature', properties: { POP_Est_2012: '', EPU_LAND_km2: 100 }, geometry: null },
  { type: 'Feature', properties: { POP_Est_2012: 0, EPU_LAND_km2: 100 }, geometry: null },
] }) });
response = await handler(request('rooseveltEpu'));
assert.equal(response.status, 200);
assert.match(response.headers.get('cache-control'), /no-store/);
const densities = (await response.json()).features.map(feature => feature.properties.__density);
assert.deepEqual(densities, [.5, null, null, 0]);
globalThis.fetch = originalFetch;

response = await handler(request('not-a-real-dataset'));
assert.equal(response.status, 404);
console.log('Public species data endpoint and map regressions passed.');
