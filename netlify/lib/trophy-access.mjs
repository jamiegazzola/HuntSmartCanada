import {selection,filtered,summarize,benchmark} from './trophy-summary.mjs'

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
    'Cache-Control': 'no-store', 'Netlify-CDN-Cache-Control': 'no-store',
    'X-Robots-Tag': 'noindex, noarchive', 'X-Content-Type-Options':'nosniff'
  }})
}

export function handler({load}) {
  return async function(request) {
    if (request.method !== 'POST') return reply(405, {error:'POST required'})
    let input
    try {
      const body = await request.text()
      if (body.length > 1000) return reply(413, {error:'Request too large'})
      input = JSON.parse(body)
      if (!Object.hasOwn(sources,input.province)) throw new Error()
    } catch { return reply(400, {error:'Choose a province'}) }
    const {province} = input
    try {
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
      if (province === 'BC' && ['All Elk','All Mountain Sheep'].includes(species)) source.scope += ' Includes all recorded subspecies and unclassified records, once per source inspection.'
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
      // Aggregated month/day counts only. Dates use the same leap calendar as weekIndex.
      // Keep exact date filtering when a hunt falls back to regional or provincial data.
      if(province==='BC'){
        const calendar=Array(366).fill(0)
        const mask=input.seasonMask,seasonYears=new Map()
        if(mask!==undefined&&(typeof mask!=='string'||!/^[01]{366}$/.test(mask)))return reply(400,{error:'Invalid timing dates'})
        for(const [year,date] of rows)if(date){
          const index=(Date.parse('2000-'+date.slice(5)+'T00:00:00Z')-Date.UTC(2000,0,1))/86400000
          if(Number.isInteger(index)&&index>=0&&index<366){
            calendar[index]++
            if(mask?.[index]==='1')seasonYears.set(year,(seasonYears.get(year)||0)+1)
          }
        }
        report.timing.calendar=calendar
        if(mask)report.timing.seasonYears=[...seasonYears].sort((a,b)=>a[0]-b[0])
      }
      const inferredRegistrations=(group.inferredByYearSex||[]).reduce((total,[y,sex,n])=>total+((opts.sex==='all'||opts.sex===sex)&&(opts.from===null||y>=opts.from)&&(opts.to===null||y<=opts.to)?n:0),0)
      if(province==='BC'&&/sheep/i.test(species)&&inferredRegistrations) source.scope += ' Includes geographically inferred sheep classifications from audited WMUs and official range evidence. Individual subspecies identity is not confirmed; mixed or unlocated records remain in the unclassified source series.';
      if(species==='Roosevelt Elk') source.scope += ' Historical unspecified elk in Vancouver Island and six reviewed Lower Mainland Roosevelt hunt WMUs are included as geographically inferred, not genetically confirmed, Roosevelt elk. Explicit source subspecies labels are retained.'
      const comparisons = []
      if(wmu!=='all'){
        if(province==='BC'&&!wmu.startsWith('r')){
          const n=Number(wmu.split('-')[1]),r=wmu[0]==='7'?(n>=1&&n<=18||n>=23&&n<=30||n>=37&&n<=41?'7A':n>=19&&n<=22||n>=31&&n<=36||n>=42&&n<=58?'7B':'7'):wmu[0]
          const regional = data.observations[[province,species,'r'+r,''].join('|')]
          if(regional)comparisons.push({label:'Region '+r,metrics:benchmark(filtered(regional,opts),metadata)})
          else if(r.startsWith('7')&&r!=='7'){
            const combined=data.observations[[province,species,'r7',''].join('|')]
            if(combined)comparisons.push({label:'Combined Region 7',metrics:benchmark(filtered(combined,opts),metadata)})
          }
        }
        comparisons.push({label:province==='BC'?'All BC':'All Alberta',metrics:benchmark(filtered(provincial,opts),metadata)})
      }
      source.scope += ' Dates marked 1900 are omitted from timing. Harvest timing is recorded harvest distribution, not effort-adjusted success. Tip spread is displayed in inches assuming the source values are millimetres (unit not explicitly documented); maxima are unverified source observations. Historical elk without an explicit subspecies in Regions 3–8 may be geographically inferred as Rocky Mountain elk.'
      return reply(200,{province,species,wmu,zone:zone || null,source,filters:opts,latest,comparisons,...report,inferredRegistrations})
    } catch (error) { console.error('[trophy-data] summary failed:',error?.message||String(error)); return reply(503, {error:'Trophy Data temporarily unavailable'}) }
  }
}
