import policy from '../../premium-access.cjs'
import {selection,filtered,summarize,benchmark} from './trophy-summary.mjs'

const project = 'huntsmart-canada'

// Firestore enforces the caller's identity on this read. The existing billing
// webhook owns this document; profile fields and preview credits are irrelevant.
export async function subscriber(uid, token, fetcher = fetch) {
  const url = 'https://firestore.googleapis.com/v1/projects/' + project
    + '/databases/(default)/documents/billingEntitlements/' + encodeURIComponent(uid)
  const response = await fetcher(url, {
    headers: { Authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(8000)
  })
  if (response.status === 404) return false
  if (!response.ok) throw new Error('Entitlement service unavailable')
  const { fields = {} } = await response.json()
  const data = {
    entitlementId: fields.entitlementId?.stringValue,
    environment: fields.environment?.stringValue,
    active: fields.active?.booleanValue
  }
  for (const field of ['expiresAt', 'gracePeriodExpiresAt']) {
    if (fields[field]) data[field] = Object.hasOwn(fields[field], 'nullValue') ? null : fields[field].stringValue
  }
  return policy.validEntitlement(data, 'PRODUCTION', Date.now())
}

const sources = {
  BC: {
    title: 'Government of British Columbia · Compulsory Inspection',
    url: 'https://catalogue.data.gov.bc.ca/dataset/compulsory-inspection-data-1900-to-2023-24',
    scope: 'Recorded hunter harvests across residencies and animal classes. Inspection requirements vary by year, species and location. Historical boundaries may differ from the current map.'
  },
  AB: {
    title: 'Government of Alberta · Class 1 Bighorn Sheep Registrations',
    url: 'https://www.alberta.ca/bighorn-sheep-management',
    scope: 'Class 1 bighorn sheep recorded as legal harvests, across residencies. Historical WMU boundaries may differ from the current map.'
  }
}

function reply(status, body) {
  return Response.json(body, {status, headers: {
    'Cache-Control': 'private, no-store', 'Netlify-CDN-Cache-Control': 'no-store',
    'Vary': 'Authorization', 'X-Robots-Tag': 'noindex, noarchive'
  }})
}

export function handler({verify, entitled, load}) {
  return async function(request) {
    if (request.method !== 'POST') return reply(405, {error:'POST required'})
    const match = /^Bearer ([^\s]{1,8192})$/i.exec(request.headers.get('authorization') || '')
    if (!match) return reply(401, {error:'Sign in required'})
    let uid
    try { uid = await verify(match[1]) } catch (err) {
      if (['auth/internal-error', 'app/network-error', 'app/network-timeout'].includes(err?.code)) {
        return reply(503, {error:'Sign-in verification temporarily unavailable'})
      }
      return reply(401, {error:'Sign in again'})
    }
    let input
    try {
      const body = await request.text()
      if (body.length > 1000) return reply(413, {error:'Request too large'})
      input = JSON.parse(body)
      if (!Object.hasOwn(sources,input.province)) throw new Error()
    } catch { return reply(400, {error:'Choose a province'}) }
    const {province} = input
    try {
      if (!await entitled(uid,match[1])) return reply(403, {error:'Premium membership required'})
      const data = await load()
      const catalog = data.catalog[province]
      if (input.catalog === true) return reply(200, {species:catalog})
      const raw = String(input.species || '').toLowerCase()
      const name = province === 'AB' && raw === 'sheep' ? 'bighorn sheep' : raw
      const species = catalog.find(s => s.name.toLowerCase() === name)?.name
      let wmu = String(input.wmu || '')
      if (province === 'BC') wmu = wmu.replace(/^(\d)-0+(\d+)$/, '$1-$2')
      const zone = String(input.zone || '').toUpperCase().replace(/^(\d)-0+(\d+[A-Z]+)$/, '$1-$2')
      if (!species || !/^(?:all|r[1-8]|r7[AB]|\d-\d{1,2}|\d{3}[A-Z]?)$/.test(wmu)
          || (wmu.startsWith('r') && province!=='BC') || (zone && (province !== 'BC' || !/^\d-\d{1,2}[A-Z]+$/.test(zone)))) {
        return reply(404,{error:'No matching registration series'})
      }
      const group = data.groups[[province,species,wmu,zone].join('|')]
      if (!group) return reply(404,{error:'No matching registration series'})
      const source = {...sources[province]}
      if (province === 'BC' && ['Elk','Mountain Sheep'].includes(species)) source.scope += ' This series covers inspections without a recorded subspecies.'
      if (province === 'AB') source.scope += ' Left and right horn measurements are available through 2024. The 2025 column order supports only the verified longest horn and mean base circumference.'
      const key = [province,species,wmu,zone].join('|')
      const provincialKey = [province,species,'all',''].join('|')
      const observations = data.observations[key]
      const provincial = data.observations[provincialKey]
      const metadata = data.metadata[province]
      const latest = Math.max(...data.groups[provincialKey].years.map(row=>row[0]))
      const opts = selection(input,latest)
      if(!opts)return reply(400,{error:'Invalid time or sex filter'})
      const rows = filtered(observations,opts)
      const report = summarize(rows,metadata)
      const comparisons = []
      if(wmu!=='all'){
        if(province==='BC'&&!wmu.startsWith('r')){
          const region = 'r'+wmu[0]
          const regional = data.observations[[province,species,region,''].join('|')]
          if(regional)comparisons.push({label:'Region '+wmu[0],metrics:benchmark(filtered(regional,opts),metadata)})
        }
        comparisons.push({label:province==='BC'?'All BC':'All Alberta',metrics:benchmark(filtered(provincial,opts),metadata)})
      }
      source.scope += ' Dates marked 1900 are omitted from timing. Harvest timing is recorded harvest distribution, not effort-adjusted success. Tip spread is displayed in inches assuming the source values are millimetres (unit not explicitly documented); maxima are unverified source observations. Historical elk without an explicit subspecies in Regions 3–8 may be geographically inferred as Rocky Mountain elk.'
      return reply(200,{province,species,wmu,zone:zone || null,source,filters:opts,latest,comparisons,...report})
    } catch { return reply(503, {error:'Trophy Data temporarily unavailable'}) }
  }
}
