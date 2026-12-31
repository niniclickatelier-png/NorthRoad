// Development-only profiling. Add timestamp queries to the assembled WebGPU
// frame, including the render and compute passes submitted internally by Three.
import {chromium} from 'playwright'
import {watchGPU} from './browser-checks.mjs'
import {LANE} from '../src/route.js'
import fs from 'node:fs'

const {W=1920,N=24,NAME='gpu',URL_BASE='http://localhost:4178/',POSITIONS='6949,7520,8200,305,17220',DRIVER='1',QUALITY='high',SKIP='',SCALE='1'}=process.env
const width=+W,height=Math.round(width*9/16)
const browser=await chromium.launch({channel:'chrome'})
try{
  const p=await browser.newPage({viewport:{width,height}})
  const errors=[]
  await p.routeWebSocket(/./,()=>{})
  await watchGPU(p)
  p.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()!=='debug'&&errors.length<5)console.log(m.type(),m.text().slice(0,680))})
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,460))})
  await p.goto(URL_BASE+'?lab&w='+width+'&h='+height+'&quality='+QUALITY)
  await p.waitForFunction(()=>window.ready!==undefined)
  await p.evaluate(()=>window.ready)
  await p.evaluate(({omit,scale,lane})=>{
    const {world}=lab
    const {device}=world.renderer.backend
    if(!device.features.has('timestamp-query'))throw new Error('GPU timestamps unavailable')
    const querySet=device.createQuerySet({type:'timestamp',count:512})
    const temp=device.createBuffer({size:4096,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC})
    const read=device.createBuffer({size:4096,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ})
    let trail=[],stage='',enabled=false
    for(const [obj,method,name] of [[world,'reflect','probe'],[world,'update','update'],[world.reflection,'draw','water'],[world.auto.dash,'reflect','mirror'],
      [world.sun,'render','sun'],[world.volume,'update','harmonics'],[lab.temporal,'draw','primary']]){
      const orig=obj[method]
      obj[method]=function(...args){
        if(enabled&&omit.includes(name))return {}
        const parent=stage;stage=name
        const result=orig.apply(obj,args)
        stage=parent
        return result
      }
    }
    const encoder=GPUCommandEncoder.prototype
    for(const k of ['beginRenderPass','beginComputePass']){
      const begin=encoder[k]
      encoder[k]=function(desc={}){
        if(enabled&&!desc.timestampWrites){
          const j=trail.length*2
          trail.push([stage,desc.label||this.label||k])
          desc={...desc,timestampWrites:{querySet,beginningOfPassWriteIndex:j,endOfPassWriteIndex:j+1}}
        }
        return begin.call(this,desc)
      }
    }
    const totals={}
    window.probeTime=async({s,driver,n})=>{
      await lab.stream(s)
      lab.scale(scale)
      const rows=[]
      for(let i=-7;i<n;i++){
        const station=s+.75*i
        const state={s:station,speed:18,travel:station,time:station/18,offset:lane,color:0,open:false}
        trail=[];enabled=i>=0
        const promise=lab.render(state,{cockpit:driver},1/24,i===-7,i===-7)
        enabled=false
        if(i<0){await promise;continue}
        const enc=device.createCommandEncoder()
        enc.resolveQuerySet(querySet,0,trail.length*2,temp,0)
        enc.copyBufferToBuffer(temp,0,read,0,trail.length*16)
        device.queue.submit([enc.finish()])
        const timing=await promise
        await read.mapAsync(GPUMapMode.READ)
        const stamps=new BigUint64Array(read.getMappedRange())
        const row={s:station,ms:timing.ms,cpu:timing.cpu,draws:lab.profile.draws}
        const detail={}
        const bounds=new Map()
        for(const [i,[kind,label]] of trail.entries()){
          const diff=Number(stamps[2*i+1]-stamps[2*i])/1e6
          if(!bounds.has(kind))bounds.set(kind,[stamps[2*i],stamps[2*i+1]])
          const range=bounds.get(kind)
          if(range[0]>stamps[2*i])range[0]=stamps[2*i]
          if(range[1]<stamps[2*i+1])range[1]=stamps[2*i+1]
          detail[kind+' > '+label]=(detail[kind+' > '+label]||0)+diff
        }
        for(const [name,[a,b]] of bounds)row[name]=Number(b-a)/1e6
        row.span=Number(stamps[trail.length*2-1]-stamps[0])/1e6
        read.unmap()
        rows.push({...row,detail})
      }
      return rows
    }
  },{lane:LANE,omit:SKIP.split(','),scale:+SCALE})
  const table={}
  for(const pos of POSITIONS.split(',')){
    const data=await p.evaluate(o=>probeTime(o),{s:+pos,driver:+DRIVER>0,n:+N})
    table[pos]=data
    const summarize=rows=>{
      const avg={}
      for(const row of rows)for(const k in row){
        if(k==='s'||typeof row[k]!=='number')continue
        avg[k]=(avg[k]||0)+row[k]/rows.length
      }
      return Object.fromEntries(Object.entries(avg).map(([k,v])=>[k,+v.toFixed(2)]).sort((a,b)=>b[1]-a[1]).filter(x=>x[1]>.09))
    }
    console.log(pos,JSON.stringify(summarize(data)))
    console.log(JSON.stringify(summarize(data.map(t=>t.detail))))
    if(errors.length)throw new Error(errors.length+' errors')
  }
  fs.mkdirSync('.cache/bench',{recursive:true})
  fs.writeFileSync('.cache/bench/'+NAME+'.json',JSON.stringify(table))
}finally{await browser.close()}
