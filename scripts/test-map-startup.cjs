'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const zlib = require('node:zlib');
async function main() {
  const source = fs.readFileSync('maps.js','utf8');
  const entry = source.slice(source.indexOf('function fullMapInit()'), source.indexOf('// ── Build base Mapbox map'));
  const loader = {style:{display:'flex'}};
  let resized = 0;
  const ctx = {window:{addEventListener(){}}, fullMapInitialized:{BC:true}, fullMapProvince:'BC',fullMapInstance:{resize(){resized++;},loaded(){return true;}},document:{getElementById(){return loader;}}};
  vm.createContext(ctx);vm.runInContext(entry,ctx);ctx.fullMapInit();
  assert.equal(resized,1);assert.equal(loader.style.display,'flex'); // Re-entry does not hide an in-progress load.
  // A failed WebGL constructor must remain retryable rather than marked initialized.
  const init = source.slice(source.indexOf('function _fullMapInitBC()'), source.indexOf('// ── AB init'));
  ctx.fullMapInitialized.BC=false;ctx._fullMapBuild=()=>{throw Error('WebGL unavailable');};
  vm.runInContext(init,ctx);assert.throws(()=>ctx._fullMapInitBC());assert.equal(ctx.fullMapInitialized.BC,false);
  // In-flight Alberta requests share one download and can retry after failure.
  const data = fs.readFileSync('data.js','utf8');
  const ab = data.slice(data.indexOf('let abDataPromise'),data.indexOf('async function loadABHarvest'));
  let fetches=0, release;
  let terrainRequests=0;
  const dataCtx={AB_DATA:[],AB_DATA_URL:'/data',_abAllCardsCache:null,loadABTerrain:()=>{terrainRequests++;return Promise.resolve({});},fetch:()=>{fetches++;return new Promise(r=>{release=r;});}};
  vm.createContext(dataCtx);vm.runInContext(ab,dataCtx);
  const a=dataCtx.loadABData(),b=dataCtx.loadABData();assert.equal(a,b);assert.equal(fetches,1);assert.equal(terrainRequests,1);
  release({ok:true,json:async()=>[{wmu:'100',huntCode:'1',pctDrawn:10}]});await a;assert.equal(dataCtx.AB_DATA.length,1);
  // The personalized Alberta result uses the same cohort totals as its detail table.
  const baseRow = { species:'Elk', wmu:'100', draw:'Antlered Elk', year:2024, quota:100 };
  const cards = {
    AB_DATA: [
      { ...baseRow, pointBalance:4, totalApplicants:10, drawApplicants:2, pctDrawn:20 },
      { ...baseRow, pointBalance:4, totalApplicants:30, drawApplicants:15, pctDrawn:50 },
      { ...baseRow, pointBalance:0, totalApplicants:5, drawApplicants:0, pctDrawn:0 }
    ],
    AB_HARVEST:{}, _abAllCardsCache:null, getAbPriorityKey:()=>'elk',
    abProfile:{ priorities:{ elk:4 } }
  };
  vm.createContext(cards);
  vm.runInContext(fs.readFileSync('ab-cards.js','utf8'),cards);
  let [card] = cards.buildABCards();
  assert.equal(card.personalOdds, 42.5);
  assert.equal(card.personalRow, card.ptBreakdown[0]);
  cards.abProfile.priorities.elk = 5;
  cards._abAllCardsCache = null;
  [card] = cards.buildABCards();
  assert.equal(card.personalOdds, 42.5);
  assert.equal(cards.abDrawOddsBasis(card), '2024 · 4 pts (nearest lower)');
  cards.abProfile.priorities.elk = 0;
  cards._abAllCardsCache = null;
  [card] = cards.buildABCards();
  assert.equal(card.personalOdds, 0);

  const draws = fs.readFileSync('bc-draws.js','utf8');
  const oddsSource = draws.slice(draws.indexOf('const BC_ACTUAL_ODDS_YEAR'),draws.indexOf('function bcOddsForChart'));
  const drawCtx = vm.createContext({});
  vm.runInContext(oddsSource,drawCtx);
  const history = { '%':2, yearly_draw_odds:{2023:6,2025:4,2026:9},actual_draw_source_year:2025,actual_draw_results:{2025:{first_choice_success_pct:4,issued:12}} };
  assert.equal(drawCtx.getBCDrawOdds({...history,actual_results_match:true}).pct,4);
  assert.equal(drawCtx.getBCDrawOdds(history).basis,'No actual odds');
  assert.equal(drawCtx.getBCDrawOdds(history).pct,null);
  assert.equal(drawCtx.bcMatchesMinOdds(history,1),false);
  assert.equal(drawCtx.bcMatchesMinOdds(history,0),true);
  assert.equal(drawCtx.bcActualIssued({...history,actual_results_match:true}),12);

  const html = fs.readFileSync('site/index.html','utf8');
  assert.doesNotMatch(html, /(?:href|src)="[^"]*(?:\/map-tiles\/[^" ]+\/manifest\.json|bc-region-geojson\.js)/);
  const manifest=JSON.parse(fs.readFileSync('site/map-tiles/20261128-v5/manifest.json'));
  assert.equal(manifest.bc.featureCount,225);assert.equal(manifest.ab.featureCount,198);
  assert.ok(zlib.gzipSync(JSON.stringify(manifest)).length<350000);
  const redirects=fs.readFileSync('site/_redirects','utf8');
  const tileRule = redirects.search(/^\/map-tiles\/\*\s+\/map-asset-not-found\.txt\s+404$/m);
  const fallbackRule = redirects.search(/^\/\*\s+\/index\.html\s+200$/m);
  assert(tileRule >= 0 && fallbackRule > tileRule, 'Missing sparse-tile 404 before SPA fallback');
  assert.ok(fs.statSync('site/map-asset-not-found.txt').size>0);
  // Validate every deployed data URL resolves to identical records, not a subset.
  const deployed=fs.readFileSync('site/data.js','utf8');
  for(const url of deployed.matchAll(/\/app-data\/([^']+\.json)/g)) {
    const original=url[1].replace(/\.[a-f0-9]{16}\.json$/,'.json');
    assert.deepEqual(JSON.parse(fs.readFileSync('site/app-data/'+url[1])),JSON.parse(fs.readFileSync(original)));
  }
  // Concurrent prewarm and GOS navigation must never inject region geometry twice.
  const vector = fs.readFileSync('map-vector-runtime.js','utf8');
  const regionSource = vector.slice(vector.indexOf('  let gosRegionsPending'),vector.indexOf('  function wrapFullMap()'));
  let regionRequests=0, finishRegion;
  const regionCtx=vm.createContext({TILE_VERSION:'test',console,loadScript(url){
    assert.equal(url,'/bc-region-geojson.js?v=test');
    regionRequests++;
    return new Promise(resolve=>{finishRegion=resolve;});
  }});
  vm.runInContext(regionSource,regionCtx);
  const firstRegion=regionCtx.prepareGOSRegions(),secondRegion=regionCtx.prepareGOSRegions();
  assert.equal(firstRegion,secondRegion);assert.equal(regionRequests,1);
  regionCtx.BC_REGION_GEOJSON={features:[]};finishRegion();await firstRegion;
  await regionCtx.prepareGOSRegions();assert.equal(regionRequests,1);
  console.log('PASS: map startup, retries, reported odds and data preservation');
}
main().catch(e=>{console.error(e);process.exitCode=1;});
