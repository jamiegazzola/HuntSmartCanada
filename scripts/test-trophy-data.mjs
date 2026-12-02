import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {handler, subscriber} from '../netlify/lib/trophy-access.mjs'

const data = JSON.parse(gunzipSync(readFileSync('netlify/generated/trophy.json.gz')))
const denied = async () => { throw Error('Invalid test identity') }
const req = (payload, token='test') => new Request('https://localhost/.netlify/functions/trophy-data', {
  method:'POST', headers: {Authorization:'Bearer '+token}, body:JSON.stringify(payload)
})
const bc = {province:'BC',species:'Mountain Goat',wmu:'6-20',zone:'6-20A'}
let loads = 0
const run = (verify,entitled) => handler({verify,entitled,load(){loads++;return data}})
const allowed = run(async ()=>'test-user',async ()=>true)
assert.equal((await run(denied,denied)(req(bc))).status,401)
assert.equal((await run(async ()=>'free',async ()=>false)(req({...bc,uid:'paid',premium:true}))).status,403)
assert.equal(loads,0)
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
const fields = {entitlementId:{stringValue:'premium_maps_analytics'},environment:{stringValue:'PRODUCTION'},
  active:{booleanValue:true},expiresAt:{nullValue:null}}
const check = (overrides={}) => subscriber('test-user','test',async(url,init)=>{
  assert.ok(url.endsWith('/billingEntitlements/test-user'))
  assert.equal(init.headers.Authorization,'Bearer test')
  return Response.json({fields:{...fields,...overrides}})
})
assert.equal(await check(),true)
assert.equal(await check({environment:{stringValue:'SANDBOX'}}),false)
assert.equal(await check({active:{booleanValue:false}}),false)
assert.equal(await check({expiresAt:{stringValue:'2000-01-01T00:00:00Z'}}),false)
console.log('Passed registration totals, field sample sizes, geographic identity, no-store and entitlement checks')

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
