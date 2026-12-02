'use strict';
/* PR/production responsive regression checks. Public demo data only. */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const base = String(process.env.URL || '').replace(/\/$/, '');
assert(base.startsWith('https://'), 'URL must be an HTTPS site');
fs.mkdirSync('mobile-qa-artifacts', { recursive: true });

const dims = [
  { w: 320, h: 568 },
  { w: 375, h: 667 },
  { w: 390, h: 844 },
  { w: 430, h: 932 },
  { w: 768, h: 1024 },
];
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
async function openFresh(page, path) {
  let result = null, last = '';
  for (let i = 0; i < 35; i++) {
    try {
      result = await page.goto(base + path + (path.includes('?') ? '&' : '?') + 'mobile-qa=' + Date.now() + '-' + i, {
        waitUntil: 'domcontentloaded', timeout: 30000
      });
      const good = path.startsWith('/species-map')
        ? (await page.locator('.hs-map-toolbar').count() > 0 || await page.locator('.hs-preview-species-back').count() > 0)
        : await page.evaluate(() => Boolean(window.__HS_MAP_DESTINATIONS__ && document.getElementById('hsMobileTabbar')));
      if (result?.ok() && good) {
        // Netlify's deploy-preview feedback drawer is injected outside the app.
        // It floats over bottom nav controls and is absent in production.
        if (base.includes('deploy-preview-')) {
          await page.evaluate(() => document.querySelectorAll('[data-netlify-deploy-id]').forEach(el => el.remove()));
        }
        return;
      }
      last = 'HTTP ' + result?.status() + ', app not ready';
    } catch (error) { last = String(error.message); }
    await pause(6000);
  }
  throw new Error('Deployment not available (' + path + '): ' + last);
}
async function show(page, pageName, selector) {
  await page.evaluate(name => window.showPage(name), pageName);
  await page.waitForFunction(sel => {
    const el = document.querySelector(sel);
    return Boolean(el && el.getClientRects().length &&
      getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden');
  }, selector, { timeout: 30000 });
  await page.waitForTimeout(150);
}
async function inspect(page, label) {
  const report = await page.evaluate(() => {
    const w = document.documentElement.clientWidth;
    const visible = el => {
      if (!el || !el.getClientRects().length) return false;
      const cs = getComputedStyle(el);
      return cs.display !== 'none' && cs.visibility !== 'hidden';
    };
    const bad = Array.from(document.querySelectorAll('main, section, .fp-card, .saved-wrap, .hero-photo-content, .hs-im-shellbar'))
      .filter(visible)
      .map(el => ({ el, r:el.getBoundingClientRect() }))
      .filter(({r}) => r.width > 0 && (r.left < -4 || r.right > w + 4))
      .slice(0, 6)
      .map(({el,r}) => ({ tag:el.tagName, className:el.className?.toString().slice(0,70), left:Math.round(r.left), right:Math.round(r.right) }));
    return { width:w, scroll:document.documentElement.scrollWidth, bad };
  });
  console.log('INSPECT', label, JSON.stringify(report));
  assert(report.scroll <= report.width + 3, label + ' horizontal document overflow: ' + JSON.stringify(report));
  assert.equal(report.bad.length, 0, label + ' visible section clipped: ' + JSON.stringify(report.bad));
}
async function image(page, label) {
  await page.screenshot({ path:'mobile-qa-artifacts/' + label + '.png', fullPage:false, animations:'disabled' });
}

async function assertResearchLayout(panel, originalSelector) {
  const result=await panel.evaluate((el, originalSelector)=>{
    const research=el.querySelector('.hs-hunt-research');
    const trophy=research?.querySelector('.hs-trophy');
    const harvest=research?.querySelector('.hs-resident-history');
    const original=[...el.querySelectorAll(originalSelector)].filter(n=>!research?.contains(n));
    const r=research?.getBoundingClientRect();
    const p=el.getBoundingClientRect();
    const t=trophy?.getBoundingClientRect();
    const h=harvest?.getBoundingClientRect();
    return {present:!!research&&!!trophy,width:r?.width||0,parentWidth:p.width,trophyWidth:t?.width||0,harvestWidth:h?.width||0,hasHarvest:!!harvest,ordered:!!r&&original.every(n=>n.getBoundingClientRect().bottom<=r.top+3),premium:!!trophy?.querySelector('summary small'),duplicateMaps:research?.querySelectorAll('.hs-trophy-map').length||0};
  },originalSelector);
  assert(result.present,'Missing hunt research panel '+JSON.stringify(result));
  assert(result.width>=result.parentWidth*0.8&&result.trophyWidth>=result.width*0.95,'Trophy panel squeezed into a narrow column '+JSON.stringify(result));
  if(result.hasHarvest)assert(result.harvestWidth>=result.width*0.95,'Harvest panel squeezed into a narrow column '+JSON.stringify(result));
  assert(result.ordered&&!result.premium&&!result.duplicateMaps,'Research placement or premium label incorrect '+JSON.stringify(result));
  console.log('TROPHY_LAYOUT',JSON.stringify(result));
}
async function assertMapFirst(page,panelSelector,desktop) {
  const layout=await page.locator(panelSelector).evaluate(el=>{
    const get=sel=>{const n=el.querySelector(sel);if(!n)return null;const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,b:r.bottom,text:n.textContent.trim().length};};
    return {map:get('.hs-bc-zone-panel'),terrain:get('.hs-bc-terrain-panel'),body:get('.hs-bc-terrain-panel .tc-body'),chart:get('.hs-v4-chart-card'),notes:get('.hs-bc-hunt-notes'),summary:get('.expand-grid')};
  });
  assert(layout.map&&layout.terrain&&layout.body?.h>0&&layout.body.text>0&&layout.chart,'Missing visible map, terrain or history '+JSON.stringify(layout));
  assert(layout.map.h>240,'Map is too short '+JSON.stringify(layout));
  assert(layout.chart.y>=Math.max(layout.map.b,layout.terrain.b)-2,'Charts are above field context '+JSON.stringify(layout));
  if(desktop) {
    assert(Math.abs(layout.map.y-layout.terrain.y)<4&&layout.map.x<layout.terrain.x&&layout.map.w>layout.terrain.w,'Desktop map and terrain must be side by side '+JSON.stringify(layout));
    assert(layout.summary.b<=layout.map.y+2,'Desktop summary must precede map');
  } else {
    assert(layout.map.b<=layout.terrain.y+2&&layout.map.y<layout.summary.y,'Mobile map should precede terrain and expanded stats '+JSON.stringify(layout));
  }
  if(layout.notes) assert(layout.notes.y>=layout.terrain.b-2&&layout.notes.b<=layout.chart.y+2,'Notes should precede charts');
  await assertResearchLayout(page.locator(panelSelector),'.hs-bc-zone-panel,.hs-bc-terrain-panel,.expand-grid,.hs-v4-chart-card');
  console.log('MAP_FIRST_LAYOUT',desktop?'desktop':'mobile',JSON.stringify(layout));
}
async function assertDetailMapFirst(page,desktop) {
  // Open via the map/key path with a record not yet decorated by the results
  // list. The existing writeups cache should still supply its field content.
  await page.evaluate(()=>{
    const record=filtered.find(r=>r&&r.MU&&r.Code&&r.writeup);
    if(!record)throw new Error('No hunt with field context');
    const original=record.writeup;
    try {
      delete record.writeup;
      openDrawDetailByKey(record.Code,record.MU);
    } finally { record.writeup=original; }
  });
  await page.locator('#drawDetailPage .hs-pd-bc').waitFor({state:'visible'});
  const layout=await page.locator('#drawDetailPage .hs-pd-bc').evaluate(el=>{
    const get=sel=>{const n=el.querySelector(sel);const r=n?.getBoundingClientRect();return r?{x:r.x,y:r.y,w:r.width,h:r.height,b:r.bottom}:null;};
    return {map:get('.hs-pd-map'),terrain:get('.hs-pd-field'),history:get('.hs-pd-history'),body:get('.hs-pd-field .dd-wu-body')};
  });
  assert(layout.map?.h>240&&layout.terrain?.h>0&&layout.body?.h>0&&layout.history.y>=Math.max(layout.map.b,layout.terrain.b)-2,'Detail page field context missing or out of order '+JSON.stringify(layout));
  assert(desktop?Math.abs(layout.map.y-layout.terrain.y)<4&&layout.map.w>layout.terrain.w:layout.map.b<=layout.terrain.y+2,'Detail page responsive field layout '+JSON.stringify(layout));
  await assertResearchLayout(page.locator('#drawDetailPage .hs-pd-bc'),'.hs-pd-history,.hs-pd-map,.hs-pd-field');
  await image(page,desktop?'desktop-map-first-detail':'390-map-first-detail');
  await page.evaluate(()=>showPage('draws'));
}


async function assertABCard(page,desktop){
  await show(page,'abDraws','#abDrawsPage');
  await page.waitForFunction(()=>typeof AB_DATA!=='undefined'&&AB_DATA.length>0&&document.querySelector('#abCardsGrid .hs-ab-compact'),null,{timeout:45000});
  // Exercise existing public filters; no authentication or production data writes.
  await page.evaluate(()=>{abResetAll();abSelectWMU('509');if(!abSelSpecies.has('Elk'))abToggleSpecies('Elk')});
  const card=page.locator('#abCardsGrid .hs-ab-compact').filter({has:page.locator('.hs-ab-identity .card-species',{hasText:/^Antlered Elk$/})}).first();
  await card.waitFor({state:'visible',timeout:30000});
  // Official WMU 509 resident elk rates, 2016–2025: mean 17.1%.
  // Official 2026 AlbertaRELM choice 509: minimum drawn priority 5, quota 13.
  assert.match(await card.locator('.hs-ab-stats').innerText(),/17\.1%/);
  assert.match(await card.locator('.hs-ab-stats').innerText(),/5 pts/);
  assert.match(await card.locator('.hs-ab-stats').innerText(),/2026 quota\s+13\b/);
  await image(page,(desktop?'desktop':'390')+'-ab-compact');
  await card.locator('.expand-toggle').click();
  const panel=card.locator('.hs-ab-research');
  await panel.locator('.hs-ab-static svg').waitFor({state:'attached',timeout:30000});
  assert.equal(await panel.getByRole('combobox',{name:'Draw choice'}).inputValue(),'509');
  assert.match(await panel.locator('.hs-ab-zone-badge').innerText(),/\b509\b/);
  assert.match(await panel.locator('.hs-ab-status').innerText(),/Official 2026 hunt boundary/);
  const selector=panel.getByRole('combobox',{name:'Priority points'});
  // 2026 official source: 0/31 at P3, 6/8 at P5, 4/4 at P6.
  await selector.selectOption('3');
  assert.match(await panel.locator('.hs-ab-observed').innerText(),/^0%/);
  assert.match(await panel.locator('.hs-ab-observed').innerText(),/0 of 31/);
  await selector.selectOption('5');
  assert.match(await panel.locator('.hs-ab-observed').innerText(),/75%/);
  assert.match(await panel.locator('.hs-ab-observed').innerText(),/6 of 8/);
  await selector.selectOption('6');
  assert.match(await panel.locator('.hs-ab-observed').innerText(),/100%/);
  assert.match(await panel.locator('.hs-ab-observed').innerText(),/4 of 4/);
  const layout=await panel.evaluate(el=>{const r=s=>{const b=el.querySelector(s).getBoundingClientRect();return {x:b.x,y:b.y,b:b.bottom,w:b.width}};return {map:r('.hs-ab-field-grid>section:first-child'),field:r('.hs-ab-field-grid>section:last-child'),analytics:r('.hs-ab-pane.hs-ab-analytics'),width:el.clientWidth}});
  assert(layout.analytics.y>=Math.max(layout.map.b,layout.field.b)-2,'Alberta analytics must follow field context '+JSON.stringify(layout));
  if(layout.width>=650&&desktop)assert(Math.abs(layout.map.y-layout.field.y)<3&&layout.map.x<layout.field.x,'AB desktop map must precede terrain '+JSON.stringify(layout));
  else assert(layout.map.b<=layout.field.y+2,'AB mobile map must precede terrain '+JSON.stringify(layout));
  await assertResearchLayout(card.locator('.card-expand'),'.hs-ab-research,.hs-ab-legacy');
  await image(page,(desktop?'desktop':'390')+'-ab-expanded');
  await panel.getByRole('button',{name:'Full screen',exact:true}).click();
  await page.locator('.hs-ab-map-full').waitFor({state:'visible'});
  await page.locator('.hs-ab-map-full').getByRole('button',{name:'Exit fullscreen',exact:true}).click();
  assert.equal(await page.locator('.hs-ab-map-full').count(),0);
  await card.locator('.expand-toggle').click();
  assert.equal(await card.locator('.expand-toggle').getAttribute('aria-expanded'),'false');
  await inspect(page,(desktop?'desktop':'390')+' Alberta cards');
  console.log('ALBERTA_CARD_QA',JSON.stringify(layout));
}

async function mobile(browser, w, h) {
  const context = await browser.newContext({
    viewport:{width:w,height:h}, screen:{width:w,height:h},
    deviceScaleFactor:2, isMobile:true, hasTouch:true, serviceWorkers:'block'
  });
  const page = await context.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  await openFresh(page, '/');
  const billingAsset=await page.request.get(base+'/billing-config.js', {timeout:18000});
  assert(billingAsset.ok(),'Billing module HTTP '+billingAsset.status());
  assert(/(?:javascript|ecmascript)/i.test(billingAsset.headers()['content-type']||''),
    'Billing module was served as HTML: '+billingAsset.headers()['content-type']);
  await page.waitForFunction(()=>Boolean(window.HS?.billing?.state),null,{timeout:20000});
  assert.equal(await page.evaluate(()=>window.HS.billing.state.checkoutEnabled),false,
    'Existing preview-safe billing mode changed unexpectedly');
  assert(await page.locator('#navDistribution').count(), 'Desktop species link missing');
  assert(await page.locator('#mNavDistribution').count(), 'Mobile species link missing');
  assert(await page.locator('#hsMobileTabbar .hs-mobile-tab').count() === 5, 'Mobile must retain five tabs');
  assert.equal(await page.locator('#hsMobileAccountTab').count(),0,'Profile should not consume bottom nav');
  assert(await page.locator('#authNavBtn').isVisible(),'Top-right profile is missing');
  assert(await page.evaluate(() => document.documentElement.classList.contains('hs-mobile-browser')), 'Browser mode class missing');
  await inspect(page, w + ' home');
  if (w === 390) {
    const layout=await page.evaluate(()=>{
      const head=document.querySelector('body > nav:not(.hs-mobile-tabbar)').getBoundingClientRect();
      const account=document.getElementById('authNavBtn').getBoundingClientRect();
      const stats=Array.from(document.querySelectorAll('#homePage .home-stat')).map(el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,cx:(r.left+r.right)/2};});
      return {headTop:head.top,accountTop:account.top,accountRight:account.right,stats,width:innerWidth};
    });
    assert.equal(layout.stats.length,5,'Homepage has five statistics');
    assert(Math.abs(layout.stats[4].cx-layout.width/2)<=5,'Fifth stat not centered '+JSON.stringify(layout));
    assert(Math.abs(layout.stats[0].cx+layout.stats[1].cx-layout.width)<=6,'Two-column metrics uneven '+JSON.stringify(layout));
    assert(layout.accountRight>=layout.width-30,'Profile not top-right '+JSON.stringify(layout));
    await page.evaluate(()=>scrollTo(0,1200));
    await page.waitForTimeout(150);
    const sticky=await page.evaluate(()=>({
      head:document.querySelector('body > nav:not(.hs-mobile-tabbar)').getBoundingClientRect().top,
      account:document.getElementById('authNavBtn').getBoundingClientRect().top
    }));
    assert(Math.abs(sticky.head)<=3 && sticky.account>=0 && sticky.account<=56,
      'Top-right profile disappears during scroll '+JSON.stringify(sticky));
    console.log('HOME_CENTERED_PROFILE',JSON.stringify({layout,sticky}));
    await page.evaluate(()=>scrollTo(0,0));
  }
  await image(page, w + '-home');
  if (w === 390) {
    const heavy = await page.evaluate(() => performance.getEntriesByType('resource')
      .filter(e => e.name.startsWith(location.origin))
      .map(e => ({file:new URL(e.name).pathname, ms:Math.round(e.duration), kb:Math.round(e.transferSize/1024)}))
      .sort((a,b) => b.ms-a.ms).slice(0,8));
    console.log('HOME_RESOURCE_TIMINGS', JSON.stringify(heavy));
  }

  await show(page, 'filter', '#filterPage');
  await inspect(page, w + ' BC filter');
  await image(page, w + '-filter');

  if (w === 390) {
    const started = Date.now();
    await page.evaluate(() => fpBcToggleMap());
    await page.locator('#fpBcMapPanel').waitFor({state:'visible'});
    await page.waitForFunction(() =>
      Boolean(document.querySelector('#fpBcLeafletMap .leaflet-overlay-pane path') &&
        window.__HS_WMU_VECTOR_TILES__?.snapshot().bcFullGeometry),
      null, {timeout:45000});
    console.log('FILTER_BC', JSON.stringify({
      initialized: await page.evaluate(() => fpBcMapInitialized),
      polygonCount: await page.locator('#fpBcLeafletMap .leaflet-overlay-pane path').count(),
      geometry: await page.evaluate(() => window.__HS_WMU_VECTOR_TILES__.snapshot().bcFullGeometry),
      elapsedMs: Date.now() - started
    }));
    assert(await page.evaluate(() => fpBcMapInitialized), 'BC filter map did not initialize');
    await image(page, '390-bc-filter-map');

    await show(page, 'abFilter', '#abFilterPage');
    const abStart = Date.now();
    await page.evaluate(() => abFpToggleMap());
    await page.locator('#abFpMapPanel').waitFor({state:'visible'});
    await page.waitForFunction(() =>
      Boolean(document.querySelector('#abFpLeafletMap .leaflet-overlay-pane path') &&
        window.__HS_WMU_VECTOR_TILES__?.snapshot().abFullGeometry),
      null, {timeout:60000});
    console.log('FILTER_AB', JSON.stringify({
      initialized: await page.evaluate(() => abFpMapInitialized),
      polygonCount: await page.locator('#abFpLeafletMap .leaflet-overlay-pane path').count(),
      geometry: await page.evaluate(() => window.__HS_WMU_VECTOR_TILES__.snapshot().abFullGeometry),
      elapsedMs: Date.now() - abStart
    }));
    assert(await page.evaluate(() => abFpMapInitialized), 'Alberta filter map did not initialize');
    // Geometry paths can exist before their loading surface clears.
    await page.locator('#abFpLeafletMap [data-hs-filter-load]').waitFor({state:'hidden',timeout:20000});
    await image(page, '390-ab-filter-map');
  }

  await show(page, 'draws', '#drawsPage');
  await inspect(page, w + ' draw results');

  await page.locator('#sidebarToggle').click();
  const sheet=page.locator('#sidebarInner');
  await sheet.locator('.hs-filter-overview').waitFor({state:'visible'});
  const overview=await sheet.evaluate(el=>{
    const nodes=[...el.querySelectorAll('.hs-filter-row'),el.querySelector('.reset-btn'),el.querySelector('.hs-v4-mobile-apply button')];
    const rect=el.getBoundingClientRect();
    const bottom=window.visualViewport?.height||innerHeight;
    return {rows:el.querySelectorAll('.hs-filter-row').length,height:el.clientHeight,scroll:el.scrollHeight,
      fits:rect.top>=-2&&rect.bottom<=bottom+2&&nodes.every(node=>{
        if(!node)return false;
        const r=node.getBoundingClientRect();
        return r.height>=43&&r.top>=rect.top-1&&r.bottom<=rect.bottom+1&&r.left>=rect.left-1&&r.right<=rect.right+1;
      })};
  });
  assert.equal(overview.rows,6,'All six filter categories must be available');
  assert(overview.fits&&overview.scroll<=overview.height+2,'Filter overview must fit on one screen: '+JSON.stringify(overview));
  if(w===390) {
    await image(page,'390-filter-overview');
    const rows=sheet.locator('.hs-filter-row');
    await rows.nth(0).click();
    const first=sheet.locator('#speciesChips .chip').first();
    await first.waitFor({state:'visible'});
    const species=(await first.textContent()).trim();
    await first.click();
    await sheet.locator('.hs-filter-back').click();
    assert((await rows.nth(0).textContent()).includes(species),'Selected species not shown in overview');
    for (const [index,selector] of [[1,'#classChips'],[2,'#bcMapToggleBtn'],[3,'#oddsSlider'],[4,'#specialTagChips'],[5,'#seasonDateFrom']]) {
      await rows.nth(index).click();
      assert(await sheet.locator(selector).isVisible(),'Filter control inaccessible: '+selector);
      if(index===3) await sheet.locator(selector).press('End');
      await sheet.locator('.hs-filter-back').click();
    }
    assert((await rows.nth(3).textContent()).includes('75'),'Minimum odds summary did not update');
    await sheet.locator('.reset-btn').click();
    assert((await rows.nth(0).textContent()).includes('All species'),'Reset did not clear species summary');
    assert((await rows.nth(3).textContent()).includes('Any'),'Reset did not clear odds summary');
    await rows.nth(4).click();
    await sheet.locator('#specialTagChips button',{hasText:'New hunt'}).click();
    assert(await page.evaluate(()=>filtered.length>0&&filtered.every(r=>r.is_new===true)),'Special tags did not filter actual draw records');
    await sheet.locator('.hs-filter-back').click();
    assert((await rows.nth(4).textContent()).includes('New hunt'),'Special tag summary did not update');
    await sheet.locator('.reset-btn').click();
    await rows.nth(5).click();
    await sheet.locator('#seasonDateFrom').fill('2026-10-01');
    await sheet.locator('#seasonDateTo').fill('2026-10-15');
    assert(await page.evaluate(()=>filtered.length>0&&filtered.length<DATA.length&&filtered.every(r=>bcMatchesSeasonDate(r,'2026-10-01','2026-10-15',2026))),'Season dates did not filter actual draw records');
    await sheet.locator('.hs-filter-back').click();
    assert(!(await rows.nth(5).textContent()).includes('Any'),'Season date summary did not update');
    await sheet.locator('.reset-btn').click();
    assert(await page.evaluate(()=>selSpecialTags.size===0&&!selSeasonFrom&&!selSeasonTo),'Reset did not clear special tags and dates');
  }
  await sheet.locator('.hs-v4-mobile-apply button').click();
  await sheet.waitFor({state:'hidden'});

  await image(page, w + '-draws');

  if (w === 390) {
    await page.evaluate(()=>filterBySpecies('Mountain Goat'));
    const draws = page.locator('#cardsGrid > .card');
    const count = await page.evaluate(()=>Math.min(filtered.length, 300));
    assert(count > 30, 'Mountain Goat results should exercise chunked rendering');
    const waitForDraws = () => page.waitForFunction(expected =>
      document.querySelectorAll('#cardsGrid > .card').length === expected, count);
    const displayedHarvest = () => draws.evaluateAll(cards => cards.map(card =>
      Number.parseInt(card.querySelector('.fill-pct')?.textContent ?? '-1', 10)));
    await waitForDraws();
    const oddsOrder = await displayedHarvest();
    const successOrder = [...oddsOrder].sort((a,b)=>b-a);
    assert.notDeepEqual(oddsOrder, successOrder, 'Test needs a different order for each sort');
    await page.locator('#sortSuccessBtn').click();
    await waitForDraws();
    assert.deepEqual(await displayedHarvest(), successOrder, 'Success Rate must sort the displayed harvest percentages');
    await page.locator('#sortOddsBtn').click();
    await waitForDraws();
    assert.deepEqual(await displayedHarvest(), oddsOrder, 'Best Odds must restore the odds ordering');
    await page.evaluate(()=>clearFilter('species'));

    await page.waitForFunction(()=>filtered.some(r=>r?.writeup)&&document.querySelector('#cardsGrid .hs-bc-terrain-panel .tc-body'),null,{timeout:30000});
    const cardIndex = await page.evaluate(() => filtered.findIndex((r,i) => r && r.Code && r.MU && r.Zone && r.writeup && document.getElementById('expbtn-'+i)));
    assert(cardIndex >= 0, 'No BC LEH hunt card available to test its map');
    const cardStarted = Date.now();
    await page.locator('#expbtn-' + cardIndex).click();
    const cardId = await page.locator('#exp-' + cardIndex + ' .leh-card-map').first().getAttribute('id')
      .catch(() => page.locator('#exp-' + cardIndex + ' [id^="lehMap_"]').first().getAttribute('id'));
    assert(cardId, 'Expanded LEH card map container missing');
    await page.waitForFunction(id => Boolean(
      typeof _lehCardMaps !== 'undefined' && _lehCardMaps[id] &&
      _lehCardMaps[id].getCanvas && _lehCardMaps[id].getCanvas().width > 0 &&
      document.getElementById(id + '_status')?.textContent !== 'Loading zone…'
    ), cardId, {timeout:45000});
    const cardStatus = await page.locator('#' + cardId + '_status').innerText();
    assert(!/unavailable|failed/i.test(cardStatus), 'LEH card failed to show zone: ' + cardStatus);
    await page.locator('#' + cardId + ' .hs-leh-card-loading').waitFor({state:'hidden',timeout:30000});
    console.log('LEH_CARD_FIRST_RENDER', JSON.stringify({elapsedMs:Date.now()-cardStarted,cardId,status:cardStatus}));
    const toolbar = await page.locator('#exp-' + cardIndex + ' .hs-leh-map-controls').evaluate(el=>{
      const parent=el.getBoundingClientRect();
      return [...el.querySelectorAll('button')].every(b=>{
        const r=b.getBoundingClientRect();
        return r.left>=parent.left-1 && r.right<=parent.right+1 && r.height>=44 && getComputedStyle(b).whiteSpace==='nowrap';
      });
    });
    assert(toolbar,'Mobile zone map controls wrap or overflow');
    await assertMapFirst(page,'#exp-'+cardIndex,false);
    await image(page, '390-leh-card');

    await page.evaluate(id => {
      const map = _lehCardMaps[id];
      window.__hsQaCardBefore = map;
      window.__hsQaCardCamera = {center:map.getCenter().toArray(),zoom:map.getZoom()};
      window.__hsQaCardLayers = ['card-wmu-line','card-zone-line','card-ctx-line'].filter(layer=>map.getLayer(layer));
    }, cardId);
    await page.locator('#' + cardId + '_btn_topo').click();
    await page.waitForFunction(id => {
      const map = _lehCardMaps[id];
      if (!map || map !== window.__hsQaCardBefore || map._lehCurrentTile !== 'topo' || map._hsStyleSwitching) return false;
      // Mapbox getStyle() throws while a newly replaced style is still loading.
      if (!map.isStyleLoaded?.()) return false;
      try { return /outdoors/i.test(map.getStyle()?.name || ''); }
      catch (_) { return false; }
    }, cardId, {timeout:30000});
    await page.locator('#' + cardId + ' .hs-leh-card-loading').waitFor({state:'hidden',timeout:30000});
    const preserved=await page.evaluate(id=>{
      const map=_lehCardMaps[id], previous=window.__hsQaCardCamera, center=map.getCenter().toArray();
      return Math.abs(map.getZoom()-previous.zoom)<0.01 &&
        center.every((v,i)=>Math.abs(v-previous.center[i])<0.001) &&
        window.__hsQaCardLayers.every(layer=>!!map.getLayer(layer));
    },cardId);
    assert(preserved,'Basemap switch lost camera or hunt boundaries');
    console.log('LEH_CARD_TOPO', JSON.stringify(await page.evaluate(id => ({
      mode:_lehCardMaps[id]._lehCurrentTile,
      style:_lehCardMaps[id].getStyle()?.name,
      replacement: _lehCardMaps[id] !== window.__hsQaCardBefore
    }),cardId)));
    await image(page, '390-leh-card-topo');
    await page.evaluate(id => window.bcCardMapToggleFullscreen(id),cardId);
    await page.locator('.leh-card-fullscreen-overlay').waitFor({state:'visible',timeout:8000});
    const fullscreen = await page.evaluate(() => {
      const nav=document.getElementById('hsMobileTabbar').getBoundingClientRect();
      const header=document.querySelector('body > nav:not(.hs-mobile-tabbar)').getBoundingClientRect();
      const overlay=document.querySelector('.leh-card-fullscreen-overlay').getBoundingClientRect();
      return {navTop:nav.top,overlayBottom:overlay.bottom,overlayTop:overlay.top,headerBottom:header.bottom};
    });
    assert(Math.abs(fullscreen.overlayBottom-fullscreen.navTop)<=4 &&
      Math.abs(fullscreen.overlayTop-fullscreen.headerBottom)<=4,
      'Expanded hunt card hides navigation: '+JSON.stringify(fullscreen));
    const expandedMap=await page.locator('#'+cardId).boundingBox();
    assert(expandedMap&&expandedMap.height>150,'Expanded map has no usable height');
    await page.locator('.leh-card-fullscreen-overlay').getByRole('button',{name:'Exit fullscreen',exact:true}).click();
    await page.locator('.leh-card-fullscreen-overlay').waitFor({state:'detached',timeout:6000});
    assert(await page.evaluate(id=>_lehCardMaps[id]===window.__hsQaCardBefore,cardId),'Collapse recreated card map');
    await page.evaluate(id => window.bcCardMapToggleFullscreen(id),cardId);
    await page.locator('.leh-card-fullscreen-overlay').waitFor({state:'visible',timeout:8000});
    await image(page,'390-leh-card-expanded');
    await page.locator('#hsMobileTabbar [data-tab="home"]').click();
    await page.locator('.leh-card-fullscreen-overlay').waitFor({state:'detached',timeout:6000});
    assert(await page.locator('#homePage').isVisible(),'Navigating away from fullscreen map failed');
    await page.evaluate(()=>window.showPage('draws'));
    await assertDetailMapFirst(page,false);
  }

  await show(page, 'saved', '#savedPage');
  await inspect(page, w + ' saved');
  await image(page, w + '-saved');
  if (w === 390) {
    const navRect = await page.locator('#hsMobileTabbar').boundingBox();
    assert(navRect && navRect.height >= 55,'Bottom tabs missing on Saved');
    await page.locator('#hsMobileTabbar [data-tab="seasons"]').click();
    await page.waitForFunction(() => !!document.getElementById('bcOpenSeasonsPage')?.getClientRects().length,
      null, {timeout:15000});
    assert(await page.locator('#hsMobileTabbar').isVisible(),'Bottom tabs missing on GOS');
    await page.locator('#hsMobileTabbar [data-tab="home"]').click();
    await page.waitForFunction(() => !!document.getElementById('homePage')?.getClientRects().length,
      null, {timeout:15000});
    assert(await page.locator('#hsMobileTabbar').isVisible(),'Bottom tabs missing on Home');
  }

  const fullMapStarted = Date.now();
  await page.locator('#hsMobileTabbar [data-tab="map"]').click();
  assert.equal(await page.locator('#hsMapDestinationsBackdrop').count(),0,
    'Obsolete full-screen map chooser still mounted');
  await page.waitForFunction(() => {
    const e=document.getElementById('mapPage');
    return Boolean(e && e.getClientRects().length && getComputedStyle(e).display !== 'none'
      && document.body.classList.contains('hs-mobile-map-active'));
  }, null, { timeout:30000 });
  await page.locator('#mapPage > .hs-map-crosslink').waitFor({state:'visible',timeout:12000});
  assert.equal(await page.locator('#mapPage > .hs-map-crosslink').getAttribute('href'),'/species-map/',
    'Hunting map cross-link is missing or incorrect');
  await page.waitForTimeout(350);
  const map = await page.evaluate(() => {
    const e=document.getElementById('mapPage').getBoundingClientRect();
    const header=document.querySelector('body > nav:not(.hs-mobile-tabbar)').getBoundingClientRect();
    const tab=document.getElementById('hsMobileTabbar').getBoundingClientRect();
    return { top:e.top, bottom:e.bottom, h:e.height, headerBottom:header.bottom,
      tabTop:tab.top, visual:visualViewport?.height || innerHeight,
      browser:document.documentElement.classList.contains('hs-mobile-browser') };
  });
  console.log('MAP', w, JSON.stringify(map));
  assert(map.browser, w + ' browser mode not active');
  assert(Math.abs(map.top - map.headerBottom) <= 4, w + ' map sits under header: ' + JSON.stringify(map));
  assert(map.bottom <= map.tabTop + 4 && map.bottom >= map.tabTop - 8,
    w + ' map clipped by bottom navigation: ' + JSON.stringify(map));
  assert(map.h >= 180, w + ' map too short');
  await image(page, w + '-map-leh');
  if (w === 390) {
    const mapReady = await page.waitForFunction(() =>
      typeof fullMapInstance !== 'undefined' && Boolean(fullMapInstance?.loaded?.()),
      null, {timeout:20000}).then(() => true).catch(() => false);
    console.log('FULL_MAP_FIRST_COMPLETE', JSON.stringify({ready:mapReady,elapsedMs:Date.now()-fullMapStarted}));
  }

  const gosStart = Date.now();
  await show(page, 'bcOpenSeasons', '#bcOpenSeasonsPage');
  const gos = await page.evaluate(() => {
    const e=document.querySelector('#bcOpenSeasonsPage .os-page').getBoundingClientRect();
    const tab=document.getElementById('hsMobileTabbar').getBoundingClientRect();
    return { bottom:e.bottom, tabTop:tab.top, height:e.height };
  });
  console.log('GOS', w, JSON.stringify(gos));
  assert(Math.abs(gos.bottom - gos.tabTop) <= 8, w + ' GOS overlaps nav: ' + JSON.stringify(gos));
  await image(page, w + '-map-gos');
  if (w === 390) {
    // Mapbox's loaded()/isStyleLoaded() flags can remain false even after the
    // GOS vector overlay and all visible viewport tiles are rendered. Test the
    // actual usable map, not the SDK's stricter internal idle state.
    const gosReady = await page.waitForFunction(() =>
      typeof osMapInstance !== 'undefined' && osMapInstance &&
      typeof OS_REGION_FILL !== 'undefined' &&
      Boolean(osMapInstance.getLayer(OS_REGION_FILL)) &&
      osMapInstance.areTilesLoaded(),
      null, {timeout:20000}).then(() => true).catch(() => false);
    console.log('GOS_MAP_OVERLAYS_READY', JSON.stringify({ready:gosReady,elapsedMs:Date.now()-gosStart}));
    assert(gosReady, 'GOS map did not render its map boundaries and tiles within 20 seconds');
    const status = await page.evaluate(() => {
      const map = typeof osMapInstance === 'undefined' ? null : osMapInstance;
      return {
        created: !!map,
        canvasWidth: map?.getCanvas?.()?.width || 0,
        styleLoaded: !!map?.isStyleLoaded?.(),
        tilesLoaded: !!map?.areTilesLoaded?.(),
        regionLayer: typeof OS_REGION_FILL !== 'undefined' && !!map?.getLayer?.(OS_REGION_FILL),
        wmuLayer: typeof OS_WMU_FILL !== 'undefined' && !!map?.getLayer?.(OS_WMU_FILL)
      };
    });
    console.log('GOS_MAP_DIAGNOSTICS', JSON.stringify(status));
    await image(page, '390-gos-after-wait');
  }
  if(w===390)await assertABCard(page,false);
  const fatalErrors = errors.filter(e => /SyntaxError|ReferenceError|TypeError/i.test(e));
  assert(fatalErrors.length === 0, w + ' mobile JavaScript errors: ' + fatalErrors.join(' | '));
  await context.close();
}

async function species(browser, w, h) {
  const context=await browser.newContext({viewport:{width:w,height:h},isMobile:w<700,hasTouch:w<700,serviceWorkers:'block'});
  const page=await context.newPage();
  await openFresh(page,'/species-map/');
  const fullViewer = await page.locator('.hs-map-toolbar').count() > 0;
  const backSelector = fullViewer ? '.hs-map-back' : '.hs-preview-species-back';
  if (w < 700) {
    await page.locator('#hsSpeciesTabbar').waitFor({state:'visible',timeout:15000});
    assert.equal(await page.locator('#hsSpeciesTabbar [data-tab]').count(),5,'Species map must retain five tabs');
    assert.equal(await page.locator('#hsSpeciesAccount').count(),0,'Redundant person icon in species viewer');
     assert(await page.locator('#terrain-toggle').isHidden(),'Species 3D control must be hidden');
     assert.equal(await page.locator('.hs-species-recovery').count(),1,'Species loading recovery is missing');
    assert.equal(await page.locator('#hsSpeciesTabbar [aria-current="page"]').count(),1,'Species map active tab missing');
    await page.locator('#hsHuntingMapLink').waitFor({state:'visible',timeout:12000});
    assert.equal(await page.locator('#hsHuntingMapLink').getAttribute('href'),'/?map=interactive',
      'Species map route back to hunting is missing');
    const nav = await page.evaluate(() => {
      const r=document.getElementById('hsSpeciesTabbar').getBoundingClientRect();
      const map=document.getElementById('map').getBoundingClientRect();
      const nodes=Array.from(document.querySelectorAll('#hsSpeciesTabbar [data-tab]'));
      return {top:r.top,bottom:r.bottom,innerH:innerHeight,
        mapBottom:map.bottom,mapHeight:map.height,mapPosition:getComputedStyle(document.getElementById('map')).position,
        tabSizes:nodes.map(n=>({w:n.getBoundingClientRect().width,h:n.getBoundingClientRect().height}))};
    });
    assert(nav.top >= 0 && nav.bottom <= nav.innerH + 3,'Distribution tabs offscreen: '+JSON.stringify(nav));
    assert(Math.abs(nav.mapBottom-nav.top) <= 4,'Distribution map overlaps tabs: '+JSON.stringify(nav));
    assert(nav.mapHeight>=250,'Species map collapsed behind tabbar: '+JSON.stringify(nav));
    assert(nav.tabSizes.every(b=>b.w >= 39 && b.h >= 42),'Distribution tabs too small: '+JSON.stringify(nav));
    console.log('SPECIES_NAV',w,JSON.stringify(nav));
  } else {
    await page.locator(backSelector).waitFor({state:'visible',timeout:15000});
  }
  const r=await page.evaluate(() => {
    const a=document.querySelector('.hs-map-toolbar, .species-control').getBoundingClientRect();
    const b=document.querySelector('.hs-map-back, .hs-preview-species-back').getBoundingClientRect();
    const c=document.querySelector('.species-control').getBoundingClientRect();
    return {vw:document.documentElement.clientWidth, left:a.left,right:a.right,backW:b.width,speciesW:c.width};
  });
  console.log('SPECIES',w,JSON.stringify(r));
  assert(r.left>=0 && r.right<=r.vw+3 && r.speciesW>=90, 'Species controls overflow: '+JSON.stringify(r));
  await image(page,w+'-distribution');
  if (fullViewer) {
    await page.locator('.hs-settings-toggle').click();
    assert(await page.locator('.hs-settings-panel').isVisible(), 'Distribution settings failed to open');
    await image(page,w+'-distribution-settings');
  } else {
    assert(await page.locator('#terrain-toggle').isHidden(), 'Species 3D control visible');
    assert(await page.locator('#era-control').count() === 1, 'Preview distribution period controls absent');
  }
  if (fullViewer) assert.equal(await page.locator(backSelector).getAttribute('href'),'/?map=interactive');
  if (w === 390) {
    assert.equal(await page.locator('#hsSpeciesTabbar [data-tab="draws"]').getAttribute('href'),'/?hsTab=draws');
    await page.locator('#hsSpeciesTabbar [data-tab="draws"]').click();
    await page.locator('#hsDrawsSheetBackdrop.open').waitFor({state:'visible',timeout:30000});
    assert(await page.locator('#hsMobileTabbar').isVisible(),'Main navigation missing after returning from species map');
    await image(page,w+'-distribution-return-draws');
  }
  await context.close();
}
async function desktop(browser) {
  const page=await browser.newPage({viewport:{width:1366,height:768},serviceWorkers:'block'});
  await openFresh(page, '/');
  assert(await page.locator('#navDistribution').isVisible(), 'Desktop distribution entry hidden');
  assert(!(await page.evaluate(() => document.documentElement.classList.contains('hs-mobile-browser'))), 'Desktop affected by browser-only mode');
  await inspect(page,'desktop');
  await image(page,'desktop-home');
  // Full-width navigation audit: verify every primary desktop surface.
  for (const [route,id,slug] of [
    ['filter','#filterPage','bc-filter'],
    ['draws','#drawsPage','bc-results'],
    ['saved','#savedPage','saved'],
    ['abFilter','#abFilterPage','ab-filter'],
    ['abDraws','#abDrawsPage','ab-results'],
    ['bcOpenSeasons','#bcOpenSeasonsPage','open-seasons'],
    ['map','#mapPage','interactive-map']
  ]) {
    await show(page,route,id);
    await inspect(page,'desktop '+slug);
    await image(page,'desktop-'+slug);
    if(route==='abDraws')await assertABCard(page,true);
    if(route==='draws') {
      await page.waitForFunction(()=>filtered.some(r=>r?.writeup)&&document.querySelector('#cardsGrid .hs-bc-terrain-panel .tc-body'),null,{timeout:30000});
      const index=await page.evaluate(()=>filtered.findIndex((r,i)=>r?.writeup&&r?.MU&&document.getElementById('expbtn-'+i)));
      assert(index>=0,'No rendered hunt with field information');
      await page.locator('#expbtn-'+index).click();
      await page.locator('#exp-'+index+' .hs-v4-chart-card').first().waitFor({state:'visible'});
      await assertMapFirst(page,'#exp-'+index,true);
      await image(page,'desktop-map-first-card');
      await assertDetailMapFirst(page,true);
    }
    assert(await page.locator('#navDistribution').isVisible(),'Species map top navigation disappeared on '+slug);
  }
  await page.close();
}
async function standalone(browser) {
  const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true,serviceWorkers:'block'});
  await context.addInitScript(() => {Object.defineProperty(navigator,'standalone',{get:()=>true,configurable:true});});
  const page=await context.newPage();
  await openFresh(page,'/');
  assert(await page.evaluate(()=>document.documentElement.classList.contains('hs-standalone')), 'Standalone PWA detection missing');
  assert(!(await page.evaluate(()=>document.documentElement.classList.contains('hs-mobile-browser'))), 'Standalone inherits browser-only fixes');
  await image(page,'standalone-home');
  await context.close();
}
async function premiumPreview(browser, width) {
  const context=await browser.newContext({viewport:{width,height:844},serviceWorkers:'block'});
  const page=await context.newPage();
  await openFresh(page,'/?premium-test=1&billing-test=1');
  await page.locator('#hsResearchTestStatus').waitFor({state:'visible'});
  assert.match(await page.locator('#hsResearchTestStatus').innerText(),/25\/25/);
  await show(page,'draws','#drawsPage');
  await page.waitForFunction(()=>typeof filtered!=='undefined'&&filtered.some((r,i)=>r?.Code&&r?.MU&&document.getElementById('expbtn-'+i)),null,{timeout:30000});
  const idx=await page.evaluate(()=>filtered.findIndex((r,i)=>r?.Code&&r?.MU&&document.getElementById('expbtn-'+i)));
  const card=page.locator('#exp-'+idx);
  await page.locator('#expbtn-'+idx).click();
  await card.locator('.hs-preview-credit').waitFor({state:'visible'});
  assert.equal(await card.locator('.hs-bc-zone-map').count(),0,'Locked expanded card must not create a map');
  assert.equal(await card.locator('.hs-v4-harvest-single').count(),0,'Locked single-year harvest leaked');
  assert.match(await card.innerText(),/Zone map locked/);
  await card.getByRole('button',{name:'Unlock hunt research · 1 credit'}).click();
  await card.locator('.hs-bc-zone-map').waitFor({state:'visible'});
  assert.match(await page.locator('#hsResearchTestStatus').innerText(),/24\/25/);
  await page.locator('#expbtn-'+idx).click();await page.locator('#expbtn-'+idx).click();
  assert.match(await page.locator('#hsResearchTestStatus').innerText(),/24\/25/);
  await card.getByRole('button',{name:'Reset test'}).click();
  assert.match(await page.locator('#hsResearchTestStatus').innerText(),/25\/25/);
  assert.equal(await card.locator('.hs-bc-zone-map').count(),0,'Reset failed to relock map');
  await context.close();
}
(async()=>{
  const browser=await chromium.launch({headless:true});
  try{
    for (const d of dims) await mobile(browser,d.w,d.h);
    await species(browser,320,568);
    await species(browser,390,844);
    await species(browser,1366,768);
    await desktop(browser);
    await premiumPreview(browser,1366);
    await premiumPreview(browser,390);
    await standalone(browser);
    console.log('PASS: browser vs PWA isolation, map selector, species route, responsive viewports and desktop smoke.');
  }finally{await browser.close();}
})().catch(error=>{console.error(error.stack||error);process.exitCode=1;});
