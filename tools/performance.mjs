import {chromium} from 'playwright'
import {watchGPU} from './browser-checks.mjs'
import fs from 'node:fs'
import {TILE} from '../src/route.js'
const {W=1920,N=12,NAME='cadence',URL_BASE='http://localhost:4178/',ARGS='',QUERY='',VISIBLE='',AUDIO='',PIPELINES=''}=process.env
const width=+W,height=Math.round(width*9/16)
const browser=await chromium.launch({channel:'chrome',headless:!VISIBLE,args:ARGS?ARGS.split(' '):[]})
try{
 const p=await browser.newPage({viewport:{width,height}})
 await watchGPU(p)
 const errors=[]
 fs.mkdirSync('.cache/bench',{recursive:true})
 const checkpoints='.cache/bench/'+NAME+'-progress.jsonl'
 fs.writeFileSync(checkpoints,'')
 await p.exposeFunction('checkpoint',row=>fs.appendFileSync(checkpoints,JSON.stringify(row)+'\n'))
 await p.routeWebSocket(/./,()=>{})
 await p.addInitScript(()=>{
   const fn=requestAnimationFrame
   window.intervals=[]
   window.sync=[]
   window.requestAnimationFrame=cb=>fn(t=>{window.intervals.push([t,performance.now()]);cb(t)})
 })
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text());if(m.type()!=='debug'&&errors.length<8)console.log(m.type(),m.text().slice(0,280))})
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack?.slice(0,460))})
 p.setDefaultTimeout(100000)
 await p.goto(URL_BASE+'?'+QUERY)
 await p.waitForFunction(()=>window.ready!==undefined)
 await p.evaluate(()=>window.ready)
 if(await p.evaluate(()=>longway.sound.enabled)!==!!AUDIO)await p.keyboard.press('m')
 const start=Date.now()
 console.log('loaded',await p.evaluate(()=>longway.loadingMs))
 const rec=await p.evaluate(async ({secs,tile,inspect})=>{
   const {rt,drive,cadence,sound}=longway
   const dropsAtStart=cadence.drops
   const render=rt.render
   const mirrors=rt.world.auto.dash.reflect
   let rear=false,wing=false
   rt.world.auto.dash.reflect=function(renderer,scene,drawWing=true,drawRear=true){
     rear=drawRear
     wing=drawWing
     return mirrors.call(this,renderer,scene,drawWing,drawRear)
   }
   const samples=[],stream=[]
   let priorStream=rt.streaming,leastAhead=Infinity
   // Each displayed WebGPU canvas texture expires on compositor handoff.
   // Count repeated acquisitions across separate exposures as overwrites.
   let image=null,calls=0,acquired=0,overwrites=0
   const original=GPUCanvasContext.prototype.getCurrentTexture
   GPUCanvasContext.prototype.getCurrentTexture=function(){
     image=original.call(this)
     calls++
     return image
   }
   const start=performance.now()
   const elapsed=()=>performance.now()-start
   const pipelines=[],longTasks=[]
   if(inspect){
     // Relate pipeline requests to their actual drawables. Native labels
     // alone are sequence numbers, different on each run.
     const backend=rt.world.renderer.backend,create=backend.createRenderPipeline
     let draw
     backend.createRenderPipeline=function(object,...args){
       const mesh=object.object,material=object.material
       draw={mesh:mesh.name||mesh.parent?.name||mesh.type,material:material.name||material.type,
         vertices:object.geometry?.attributes.position?.count}
       try{return create.call(this,object,...args)}
       finally{draw=null}
     }
     for(const method of ['createRenderPipeline','createRenderPipelineAsync','createComputePipeline','createComputePipelineAsync']){
       const proto=GPUDevice.prototype,make=proto[method]
       proto[method]=function(descriptor){
         const event={method,t:elapsed(),s:drive.state.s,label:descriptor.label,...draw}
         pipelines.push(event)
         const result=make.call(this,descriptor)
         if(result?.then)result.then(()=>event.done=elapsed(),()=>event.failed=true)
         else event.done=elapsed()
         return result
       }
     }
     new PerformanceObserver(list=>{
       for(const task of list.getEntries())longTasks.push({t:task.startTime-start,ms:task.duration})
     }).observe({type:'longtask'})
   }
   rt.render=(...args)=>{
     const t=elapsed(),s=drive.state.s,used=image,initial=calls
     rear=wing=false
     const promise=render(...args)
     if(priorStream!==rt.streaming){
       priorStream=rt.streaming
       const event={s,t}
       stream.push(event)
       priorStream.then(()=>{event.ms=elapsed()-t})
     }
     // Count uninterrupted ground from this point. A tile may still be
     // decoding far down the road without causing a visible gap.
     const id=Math.floor(s/tile)
     let end=id
     while(rt.world.corridor.has(end))end++
     leastAhead=Math.min(leastAhead,Math.max(0,end*tile-s))
     const repeated=calls>initial&&image===used
     if(repeated)overwrites++
     else if(calls>initial)acquired++
     const row={s,t,repeated,dt:args[2],frame:rt.profile.frame,cpu:rt.profile.cpu,draws:rt.profile.draws,width:rt.profile.w,
       pending:args[6]||0,work:rt.profile.work,views:rt.profile.views,shot:longway.director.previous,
       cut:args[3],driver:!!args[1].cockpit,rear,wing,pages:rt.world.pavementCache.perf.pages,bake:rt.profile.paving}
     promise.then(res=>{row.finish=elapsed();row.ms=res.ms;row.gpu=res.gpu})
     samples.push(row)
     return promise
   }
   window.intervals.length=0
   const seconds=[]
   for(let i=0;i<secs;i++){
     await new Promise(res=>setTimeout(res,1000*(i+1)-elapsed()))
     const {uniformBuffers,textures,total}=rt.world.renderer.info.memory
     seconds.push({t:elapsed(),acquired,overwrites,calls,uniformBuffers,textures,MB:Math.floor(total/1e6),
       s:drive.state.s,travel:drive.state.travel,n:samples.length,raf:intervals.length,w:rt.profile.w,
       dropped:cadence.drops-dropsAtStart,fps:cadence.fps,visibility:document.visibilityState,
       leastAhead:Math.floor(leastAhead),audio:sound.ctx?.state,track:sound.live?sound.index:null})
     if((i+1)%10===0||i+1===secs){
       const span=samples.slice(seconds.at(-11)?.n||0)
       const gpu=span.map(r=>r.gpu).filter(Number.isFinite).sort((a,b)=>a-b)
       const q=x=>Math.round(gpu[Math.floor(x*gpu.length)]*10)*.1
       const sync=inspect&&pipelines.filter(c=>!c.method.endsWith('Async'))
       window.checkpoint({...seconds.at(-1),gpu50:q(.50),gpu95:q(.95),
         ...(inspect?{pipelines:pipelines.length,synchronous:sync.length,long:longTasks.length,
           newSync:sync.filter(c=>c.t>=(seconds.at(-11)?.t??0))}:{}),
         native:span.filter(r=>r.width===rt.profile.width).length,count:span.length})
     }
   }
   return {seconds,samples,stream,start,intervals,acquired,overwrites,calls,dropsAtStart,loadingMs:longway.loadingMs,
     width:rt.profile.width,height:rt.profile.height,quality:longway.quality,
     ...(inspect?{pipelines,longTasks}:{}),duration:elapsed(),memory:rt.world.renderer.info.memory}
 },{secs:+N,tile:TILE,inspect:!!PIPELINES})
 console.log('canvas textures',rec.acquired,'overwrites',rec.overwrites,'calls',rec.calls)
 console.log('wall time',Date.now()-start,'fps',rec.samples.length/rec.duration*1000,'callbacks/s',rec.intervals.length/rec.duration*1000)
 for(const row of rec.seconds)console.log(Math.round(row.t),Math.round(row.s),row.n,row.raf,row.w,row.dropped,row.fps.toFixed(1),row.acquired,row.overwrites,row.MB)
 for(const [k,values] of Object.entries({gpu:rec.samples.map(r=>r.gpu),ready:rec.samples.map(r=>r.ms),CPU:rec.samples.map(r=>r.cpu),period:rec.samples.slice(1).map((r,i)=>r.t-rec.samples[i].t),RAF:rec.intervals.slice(1).map((a,i)=>a[0]-rec.intervals[i][0]),delay:rec.intervals.map(([a,b])=>b-a)})){
   const a=values.filter(x=>Number.isFinite(x)).sort((a,b)=>a-b)
   console.log(k,[0,.05,.5,.95,.99,1].map(q=>a[Math.round(q*(a.length-1))]?.toFixed(1)).join(' / '))
 }
 fs.writeFileSync('.cache/bench/'+NAME+'.json',JSON.stringify({...rec,unix:start}))
 if(PIPELINES){
   const sync=rec.pipelines.filter(c=>!c.method.endsWith('Async'))
   console.log('Pipelines during drive',rec.pipelines.length,'synchronous',sync.length,'long tasks',rec.longTasks.length)
   if(rec.pipelines.some(c=>c.failed))throw Error('A background pipeline failed')
 }
 if(errors.length)throw new Error(errors.length+' console errors')
}finally{await browser.close()}
