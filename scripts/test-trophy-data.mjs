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
const free = handler({verify:async ()=>'free',entitled:denied,requirePremium:false,load:()=>data})
assert.equal((await free(req(bc))).status,200)
assert.equal((await handler({verify:denied,entitled:denied,requirePremium:false,load:()=>data})(req(bc))).status,401)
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
const moose = await (await free(req({province:'BC',species:'Moose',wmu:'all'}))).json()
const spread = moose.metrics.find(m=>m.key==='tipSpreadMm')
assert.ok(spread?.n > 0 && spread.unit==='mm')
assert.ok(spread.mean >= 250 && spread.maximum <= 2000)
assert.ok(ab.metrics.find(m=>m.key==='hornLengthDifference').n > 0)
const sum = list => list.reduce((n,x)=>n+x,0)
for (const g of Object.values(data.groups)) {
  assert.equal(g.registrations,sum(g.years.map(row=>row[1])))
  assert.ok(sum(g.months.map(row=>row[1]))<=g.registrations)
  for (const m of g.metrics) {
    assert.ok(m.n>0 && m.n<=g.registrations)
    assert.equal(m.n,sum(m.history.map(row=>row[2])))
    assert.ok(Number.isFinite(m.maximum) && m.maximum>=m.mean-0.01)
    if(m.n>=500)assert.ok(m.p99>=m.p95)
    else assert.equal(m.p99,null)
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
