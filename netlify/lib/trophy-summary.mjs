// Aggregate anonymous observation tuples. Never return the tuple arrays to clients.
const sum = list => list.reduce((a,b)=>a+b,0)
const round = n => Math.round((n+Number.EPSILON)*100)/100
const sorted = map => [...map.entries()].sort((a,b)=>a[0]-b[0])
const bump = (m,k) => m.set(k,(m.get(k)||0)+1)
const append = (m,k,v) => {if(!m.has(k))m.set(k,[]);m.get(k).push(v)}
export const tails = [[25,20],[20,25],[10,50],[5,100],[1,500]]
export function quantile(values,p) {
  if(!values.length)return null
  const pos=(values.length-1)*p, lo=Math.floor(pos), hi=Math.ceil(pos)
  return round(values[lo]+(values[hi]-values[lo])*(pos-lo))
}
export function weekIndex(stamp){
  // Fixed leap-calendar dates ensure the same month/day always has the same bin.
  const [y,m,d]=stamp.split('-').map(Number)
  const offset=(Date.UTC(2000,m-1,d)-Date.UTC(2000,0,1))/86400000
  return Math.floor(offset/7)+1
}
export function selection(input, latest){
  const sex=input.sex??'all'
  if(!['all','male','female','unknown'].includes(sex))return null
  const window=input.window??'all'
  if(!['all','5','10','20','30','custom'].includes(String(window)))return null
  let from=null,to=null
  if(window==='custom'){
    from=input.from;to=input.to
    if(!Number.isInteger(from)||!Number.isInteger(to)||from<1900||to>2100||from>to)return null
  }else if(window!=='all'){
    to=latest;from=to-Number(window)+1
  }
  return {sex,window:String(window),from,to}
}
export function filtered(rows,opts){
  return rows.filter(([y,date,sex])=>(opts.sex==='all'||sex===opts.sex)
    &&(opts.from===null||y>=opts.from)&&(opts.to===null||y<=opts.to))
}
function summarizeMetric(key,entries,metadata){
  const [label,unit]=metadata[key], values=entries.map(e=>e[0]).sort((a,b)=>a-b), n=values.length
  const annual=new Map(), distribution=new Map(), byAge=new Map()
  for(const [v,year,date,wmu,age] of entries){
    append(annual,year,v)
    if(unit==='years')bump(distribution,v)
    if(unit!=='years'&&Number.isFinite(age))append(byAge,age,v)
  }
  const max=values.at(-1), record=entries.find(e=>e[0]===max)
  return {key,label,unit,n,mean:round(sum(values)/n),p10:n>=50?quantile(values,.1):null,
    p50:quantile(values,.5),p90:n>=50?quantile(values,.9):null,p95:n>=100?quantile(values,.95):null,
    thresholds:tails.filter(([,min])=>n>=min).map(([top])=>[top,quantile(values,1-top/100)]),
    history:sorted(annual).map(([y,obs])=>[y,round(sum(obs)/obs.length),obs.length]),
    ...(unit==='years'?{distribution:sorted(distribution)}:{}),
    byAge:sorted(byAge).filter(([,a])=>a.length>=5).map(([age,a])=>[age,round(sum(a)/a.length),a.length]),
    maximum:{value:max,year:record[1],date:record[2],wmu:record[3],ties:values.filter(v=>v===max).length}}
}
function periodSummary(periods,metadata){
  return sorted(periods).map(([period,rows])=>{
    const metrics=new Map()
    for(const row of rows)for(const [key,value] of Object.entries(row[5])){
      if(metadata[key]&&Number.isFinite(value))append(metrics,key,value)
    }
    return {period,n:rows.length,metrics:Object.fromEntries([...metrics].map(([k,v])=>[k,{n:v.length,mean:round(sum(v)/v.length)}]))}
  })
}
export function summarize(rows,metadata){
  const years=new Map(),months=new Map(),weeks=new Map(),measured=new Map(),dates=[],datedYears=new Map()
  for(const row of rows){
    const [year,date,sex,wmu,region,metrics]=row
    bump(years,year)
    if(date){
      dates.push(date);bump(datedYears,year);append(months,Number(date.slice(5,7)),row);append(weeks,weekIndex(date),row)
    }
    const age=metrics.ageYears??metrics.age
    for(const [key,value] of Object.entries(metrics)){
      if(metadata[key]&&Number.isFinite(value))append(measured,key,[value,year,date,wmu,age])
    }
  }
  dates.sort()
  return {registrations:rows.length,years:sorted(years),months:sorted(months).map(([k,v])=>[k,v.length]),
    weeks:sorted(weeks).map(([k,v])=>[k,v.length]),dated:dates.length,datedYears:sorted(datedYears),dateRange:dates.length?[dates[0],dates.at(-1)]:null,
    metrics:[...measured].map(([k,e])=>summarizeMetric(k,e,metadata)).sort((a,b)=>a.label.localeCompare(b.label)),
    timing:{monthly:periodSummary(months,metadata),weekly:periodSummary(weeks,metadata)}}
}
export function benchmark(rows,metadata){
  const sums=new Map(),counts=new Map()
  for(const row of rows)for(const [k,v] of Object.entries(row[5])){
    if(metadata[k]&&Number.isFinite(v)){sums.set(k,(sums.get(k)||0)+v);bump(counts,k)}
  }
  return Object.fromEntries([...counts].map(([k,n])=>[k,{n,mean:round(sums.get(k)/n)}]))
}
