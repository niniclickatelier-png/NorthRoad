// Summarise a tools/performance.mjs recording. Each submission owns the
// time since the preceding one, including any stall crossing a boundary.
// The last sample also owns the tail of the recording. This attributes all
// elapsed time exactly once, even across a lap or with no hardware timers.
import {readFile} from 'node:fs/promises'
import {LENGTH,TILE,chapterAt,chapters} from '../src/route.js'
import {DT} from '../src/cadence.js'

function quantiles(values){
  const sorted=values.filter(Number.isFinite).sort((a,b)=>a-b)
  if(!sorted.length)return null
  const get=q=>+sorted[Math.round((sorted.length-1)*q)].toFixed(2)
  return {p50:get(.5),p95:get(.95),p99:get(.99),peak:get(1),n:sorted.length}
}

export function report(rec){
  const {seconds,samples,duration,acquired,overwrites}=rec
  if(!seconds?.length||!samples?.length||!(duration>0))throw Error('No recorded frames')
  if(samples.length!==rec.calls||acquired+overwrites!==rec.calls||
    samples.filter(s=>s.repeated).length!==overwrites)throw Error('Inconsistent canvas count')
  const groups=new Map()
  const intervals=samples.map((s,i)=>{
    const previous=samples[i-1]
    const key=Math.floor(s.s/LENGTH)+'/'+chapterAt(s.s)
    if(!groups.has(key))groups.set(key,[])
    const delta=s.t-(previous?.t??0)
    const start=i&&Math.floor(s.s/TILE)!==Math.floor(previous.s/TILE)
    const span=delta+(i===samples.length-1?duration-s.t:0)
    if(delta<0||s.t>duration)throw Error('Non-monotonic capture')
    const frame={...s,span,gap:i?delta:null,start:!!start}
    groups.get(key).push(frame)
    return frame
  })
  function period(rows){
    const vals=k=>rows.map(r=>r[k])
    const duration=vals('span').reduce((a,b)=>a+b,0)
    const acquired=rows.filter(r=>!r.repeated).length
    const inputWidths={}
    for(const r of rows)inputWidths[r.width]=(inputWidths[r.width]||0)+1
    return {from:Math.round(rows[0].s),to:Math.round(rows.at(-1).s),
      seconds:+(duration/1000).toFixed(3),acquired,fps:+(1000*acquired/duration).toFixed(3),
      inputWidths,cpu:quantiles(vals('cpu')),gpu:quantiles(vals('gpu')),
      ready:quantiles(vals('ms')),gap:quantiles(vals('gap')),
      draws:quantiles(vals('draws')),tileCrossings:rows.filter(r=>r.start).length,
      intervalsOverTwoFrames:rows.filter(r=>r.gap>2000*DT).length,
      cuts:rows.filter(r=>r.cut).length}
  }
  const sections=[]
  for(const [key,rows] of groups){
    const [lap,index]=key.split('/').map(Number)
    sections.push({lap:lap+1,name:chapters[index].name,...period(rows)})
  }
  const late=intervals.filter(r=>r.gap>2000*DT).sort((a,b)=>b.gap-a.gap).slice(0,12)
  return {
    all:period(intervals),sections,
    loadingSeconds:+(rec.loadingMs/1000).toFixed(2),
    missed:seconds.at(-1).dropped,overwrites,
    backgroundChecks:seconds.filter(s=>s.visibility!=='visible').length,
    memoryMB:quantiles(seconds.map(s=>s.MB)),
    streamMs:quantiles((rec.stream||[]).map(r=>r.ms)),
    leastAhead:seconds.at(-1).leastAhead,
    tracks:[...new Set(seconds.map(s=>s.track).filter(Number.isInteger))],
    worstGaps:late.map(({s,gap,t,width,cut,pending,start})=>({s:Math.round(s),
      gap:+gap.toFixed(1),seconds:+(t/1000).toFixed(2),width,cut,pending,tileChange:start}))
  }
}

if(import.meta.main){
  for(const name of process.argv.slice(2)){
    const rec=JSON.parse(await readFile('.cache/bench/'+name+'.json','utf8'))
    const data=report(rec)
    if(process.env.JSON_OUT){console.log(JSON.stringify({name,...data},null,2));continue}
    console.log(name,'– canvas acquisitions per second, milliseconds at p50/p95')
    const timing=q=>q?q.p50+' / '+q.p95:'—'
    console.table([...data.sections,{name:'All',...data.all}].map(s=>({
      lap:s.lap??'',chapter:s.name,seconds:s.seconds,acquired:s.acquired,fps:s.fps,
      GPU:timing(s.gpu),CPU:timing(s.cpu),gap:timing(s.gap),
      tiles:s.tileCrossings,cuts:s.cuts,long:s.intervalsOverTwoFrames
    })))
    console.log('Sampling widths',data.all.inputWidths)
    console.log('Missed exposures',data.missed,'Overwrites',data.overwrites,'Hidden seconds',data.backgroundChecks)
    console.log('Reported rendering memory (MB)',data.memoryMB)
    if(data.leastAhead!==undefined)console.log('Minimum road ahead (m)',data.leastAhead,
      'Radio track indices',data.tracks,'Stream requests (ms)',data.streamMs)
    if(data.worstGaps.length)console.table(data.worstGaps)
  }
}
