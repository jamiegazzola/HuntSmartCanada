import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {handler} from '../netlify/lib/trophy-access.mjs'
import {runInNewContext} from 'node:vm'
import deployedHandler from '../netlify/functions/trophy-data.mjs'
import {tmpdir} from 'node:os'

const data = JSON.parse(gunzipSync(readFileSync('netlify/generated/trophy.json.gz')))
const req = (payload, token) => new Request('https://localhost/.netlify/functions/trophy-data', {
  method:'POST', headers: {'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})}, body:JSON.stringify(payload)
})
const bc = {province:'BC',species:'Mountain Goat',wmu:'6-20',zone:'6-20A'}
let loads = 0
const allowed = handler({load(){loads++;return data}})
assert.equal((await allowed(new Request('https://localhost/.netlify/functions/trophy-data'))).status,405)
assert.equal((await allowed(req({province:'invalid'}))).status,400)
assert.equal(loads,0)
const guest = await (await allowed(req(bc))).json()
assert.equal(guest.zone,'6-20A')
assert.equal(guest.observations,undefined)
assert.equal(guest.groups,undefined)
assert.equal(guest.metadata,undefined)
assert.deepEqual(await (await allowed(req(bc,'invalid-token'))).json(),guest)
assert.deepEqual(await (await allowed(req({...bc,uid:'paid',premium:true}))).json(),guest)
const exact = await allowed(req(bc))
assert.equal(exact.status,200)
assert.match(exact.headers.get('cache-control'),/no-store/)
assert.equal((await exact.json()).zone,'6-20A')
assert.equal((await allowed(req({...bc,wmu:'3-17'}))).status,404)
assert.equal((await allowed(req({...bc,species:'Roosevelt Elk'}))).status,404)
const ab = await (await allowed(req({province:'AB',species:'Sheep',wmu:'all'}))).json()
assert.equal(ab.registrations,10086)
assert.deepEqual(ab.years.at(-1),[2025,146])
assert.equal(ab.metrics.find(m=>m.key==='age').n,9931)
assert.equal(ab.metrics.find(m=>m.key==='hornLongest').n,9770)
assert.equal(ab.metrics.find(m=>m.key==='hornLeft').history.at(-1)[0],2024)
const sum = list => list.reduce((n,x)=>n+x,0)
for (const g of Object.values(data.groups)) {
  assert.equal(g.registrations,sum(g.years.map(row=>row[1])))
  assert.ok(sum(g.months.map(row=>row[1]))<=g.registrations)
  for (const m of g.metrics) {
    assert.ok(m.n>0 && m.n<=g.registrations)
    assert.equal(m.n,sum(m.history.map(row=>row[2])))
    if (m.distribution) assert.equal(m.n,sum(m.distribution.map(row=>row[1])))
    if (m.n>=50) assert.ok(m.p10<=m.p50 && m.p50<=m.p90)
    else assert.equal(m.p90,null)
  }
}
console.log('Passed registration totals, public guest access, aggregate-only responses, geographic identity and no-store')
 
const regional = await (await allowed(req({province:'BC',species:'Mountain Goat',wmu:'r6',sex:'male'}))).json()
assert.ok(regional.registrations>100)
assert.equal(regional.wmu,'r6')
assert.equal(regional.dated,sum(regional.weeks.map(row=>row[1])))
assert.equal(regional.dated,sum(regional.months.map(row=>row[1])))
assert.equal(regional.dated,sum(regional.timing.weekly.map(row=>row.n)))
const recent = await (await allowed(req({province:'BC',species:'Mountain Goat',wmu:'r6',sex:'male',window:'5'}))).json()
assert.ok(recent.registrations<=regional.registrations)
assert.ok(recent.years.every(([year])=>year>=recent.filters.from&&year<=recent.filters.to))
assert.equal((await allowed(req({...bc,window:'custom',from:2024,to:2020}))).status,400)
const moose = await (await allowed(req({province:'BC',species:'Moose',wmu:'all'}))).json()
assert.ok(moose.metrics.find(m=>m.key==='combinedAntlerPoints').n>100)
const spread=moose.metrics.find(m=>m.key==='tipSpreadIn')
assert.ok(spread.n>100)
assert.equal(spread.unit,'in')
assert.ok(!moose.metrics.some(m=>m.key==='tipSpreadRaw'))
assert.ok(spread.mean>10&&spread.mean<100)
assert.ok(spread.p90>=spread.p50)
const testSpreadRows=[[2024,'2024-09-01','male','6-25','6',{tipSpreadIn:984.1/25.4}],[2024,'2024-09-02','male','6-25','6',{tipSpreadIn:1650/25.4}]]
const {summarize:spreadSummary,benchmark:spreadBenchmark}=await import('../netlify/lib/trophy-summary.mjs')
const spreadMeta={tipSpreadIn:['Antler tip spread','in']}
const result=spreadSummary(testSpreadRows,spreadMeta)
assert.equal(result.metrics[0].maximum.value,1650/25.4)
assert.equal(result.metrics[0].mean,51.85)
assert.equal(spreadBenchmark(testSpreadRows,spreadMeta).tipSpreadIn.mean,51.85)
assert.equal(result.timing.monthly[0].metrics.tipSpreadIn.mean,51.85)
const {weekIndex,quantile}=await import('../netlify/lib/trophy-summary.mjs')
assert.equal(weekIndex('2020-01-01'),1)
assert.equal(weekIndex('2020-01-08'),2)
assert.equal(weekIndex('2019-03-01'),weekIndex('2020-03-01'))
assert.equal(quantile([1,2,3,4,5],.9),4.6)
console.log('Passed regional, dated weekly/monthly, combined metrics, percentile and history filters')

const windowStub={addEventListener(){},HSPublicHarvest:{bcMarkup(){return '<details class="hs-resident-history"><summary>Resident WMU harvest &amp; hunting effort</summary></details>'}}}
runInNewContext(readFileSync('trophy-data.js','utf8'),{window:windowStub,document:{addEventListener(){}}})
const markup=windowStub.HSTrophyData.bcMarkup({Species:'Moose',MU:'6-25',Zone:'A'})
assert.match(markup,/^<div class="hs-research-accordions">/)
assert.equal((markup.match(/<details\b/g)||[]).length,3)
assert.match(markup,/<summary>Trophy Data<\/summary>/)
assert.match(markup,/<summary>Harvest Timing<\/summary>/)
assert.ok(!/Premium|<details[^>]*\bopen(?:\s|=|>)/i.test(markup))
const client=readFileSync('trophy-data.js','utf8')
assert.ok(!/getIdToken|_authUser|Authorization|premium membership/i.test(client))
assert.ok(client.includes("optional.append(el('summary','Optional filters')"))
assert.ok(!client.includes('ensureBCGeometry'))
const choose=windowStub.HSTrophyData.preferredMetric
const fixture=(key,n)=>({key,n,mean:12})
assert.equal(choose('Moose','BC',[fixture('ageYears',100),fixture('tipSpreadIn',38),fixture('combinedAntlerPoints',50)]).key,'tipSpreadIn')
assert.equal(choose('Roosevelt Elk','BC',[fixture('ageYears',100),fixture('combinedAntlerPoints',30)]).key,'combinedAntlerPoints')
assert.equal(choose('Rocky Mountain Elk','BC',[fixture('combinedAntlerPoints',5),fixture('ageYears',100)]).key,'ageYears')
assert.equal(choose('Bighorn Sheep','AB',[fixture('age',100),fixture('hornLongest',50)]).key,'hornLongest')
assert.equal(choose('Cougar','BC',[fixture('combinedSkullMm',100),fixture('ageYears',100)]).key,'combinedSkullMm')
assert.equal(choose('Moose','BC',[]),null)
assert.equal(windowStub.HSTrophyData.metricValue(254,'mm'),'10″')
assert.equal(windowStub.HSTrophyData.metricValue(25.4,'cm'),'10″')
assert.equal(windowStub.HSTrophyData.metricValue(39.4,'in'),'39.4″')
let calls=0
const cacheWindow={addEventListener(){}}
runInNewContext(client,{window:cacheWindow,document:{addEventListener(){}},fetch:async()=>{calls++;return {ok:true,json:async()=>({registrations:1})}}})
const first=cacheWindow.HSTrophyData.getSummary({province:'BC',species:'Moose',wmu:'6-23'})
const second=cacheWindow.HSTrophyData.getSummary({wmu:'6-23',species:'Moose',province:'BC'})
assert.equal(first,second)
await first
assert.equal(calls,1)
assert.equal(cacheWindow.HSTrophyData.getSummary({province:'BC',species:'Moose',wmu:'6-23'}),first)
console.log('Passed species defaults, inch display and shared request cache')
const css=readFileSync('trophy-data.css','utf8')
assert.match(css,/\.hs-research-accordions\s*\{[^}]*flex-direction:column[^}]*grid-column:1\/-1/)
console.log('Passed free collapsed research accordion markup and layout contract')

// Exercise the real function entry point, not just an injected in-memory loader.
const originalCwd=process.cwd();
try {
  process.chdir(tmpdir());
  const actual=await deployedHandler(req(bc));
  assert.equal(actual.status,200);
  assert.deepEqual(await actual.json(),guest);
  const catalogResponse=await deployedHandler(req({province:'BC',catalog:true}));
  assert.equal(catalogResponse.status,200);
  const catalog=(await catalogResponse.json()).species;
  const candidates=catalog.filter(s=>s.wmus.includes('3-46'));
  assert.ok(candidates.length>0,'Expected registration coverage in WMU 3-46');
  for(const species of candidates){
    const response=await deployedHandler(req({province:'BC',species:species.name,wmu:'3-46'}));
    assert.equal(response.status,200,species.name+' WMU 3-46');
    const summary=await response.json();
    assert.ok(summary.registrations>0);
    assert.ok(summary.timing&&Array.isArray(summary.timing.weekly));
  }
  console.log('PASS actual bundled function entry point, independent cwd, catalog and WMU 3-46 species');
} finally {process.chdir(originalCwd)}

assert.ok(client.includes("lazyDisclosure('Historical trends'"))
assert.ok(client.includes("lazyDisclosure('Exact values'"))
assert.ok(client.includes("navigator.connection?.saveData"))
const bcCards=readFileSync('bc-draws.js','utf8');
assert.ok(bcCards.includes('if(record&&!el.dataset.filled)'))
assert.ok(!bcCards.includes('const expandHTML = buildBCExpandHTML(r, i)'))
console.log('Passed lazy expanded-card and deferred-table contracts')
