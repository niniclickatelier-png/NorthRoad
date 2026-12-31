// Measure from navigation to the first usable Skip button (or the
// equivalent first driving frame on a deep link) with an empty profile.
// Instrument the browser API so the same runner can compare old builds.
import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'

const {URL_BASE='http://127.0.0.1:4180/',OUT='.cache/startup',QUERY='',N=3,PHONE,WEBKIT,
  MBPS=0,LATENCY=45,DRIVE=5,SHOTS,W=1920,H=1080}=process.env
await mkdir(OUT,{recursive:true})
const rows=[]
for(let i=1;i<=+N;i++){
  const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio','--autoplay-policy=document-user-activation-required']}))
  try{
    const page=await browser.newPage(PHONE?{
      viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2
    }:{viewport:{width:+W,height:+H}})
    if(+MBPS){
      assert.ok(!WEBKIT,'Bandwidth emulation requires Chrome')
      const client=await page.context().newCDPSession(page)
      await client.send('Network.enable')
      await client.send('Network.emulateNetworkConditions',{offline:false,latency:+LATENCY,downloadThroughput:+MBPS*125000,uploadThroughput:1e6})
    }
    page.setDefaultTimeout(210000)
    await watchGPU(page)
    await muteSpeakers(page)
    const errors=[]
    page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
    page.on('pageerror',e=>errors.push(e.message))
    page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
    await page.addInitScript(()=>{
      performance.setResourceTimingBufferSize(1500)
      const stamp=()=>Math.round(performance.now())
      const events=window.observed={calls:[],tasks:[],steps:[],jobs:[],frames:[]}
      if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
        new PerformanceObserver(list=>{
          for(const t of list.getEntries())events.tasks.push([Math.round(t.startTime),Math.round(t.duration)])
        }).observe({type:'longtask'})
      }
      const worker=Worker.prototype.postMessage
      Worker.prototype.postMessage=function(job,...args){
        if(typeof job==='number'||job?.key)events.jobs.push({t:stamp(),job:job?.key??job})
        return worker.call(this,job,...args)
      }
      for(const method of ['createRenderPipelineAsync','createRenderPipeline','createComputePipeline','createComputePipelineAsync']){
        const proto=GPUDevice.prototype,original=proto[method]
        if(!original)continue
        proto[method]=function(d){
          const log={t:stamp(),method,label:d.label||d.fragment?.module?.label||d.compute?.module?.label,
            targets:d.fragment?.targets?.map(t=>t?.format),depth:d.depthStencil?.format}
          events.calls.push(log)
          const result=original.call(this,d)
          if(result?.then)result.then(()=>{log.done=stamp()},()=>{log.failed=true})
          else log.done=stamp()
          return result
        }
      }
      document.addEventListener('DOMContentLoaded',()=>{
        const el=document.querySelector('#loadstatus')
        const observe=()=>{
          const label=el.textContent
          if(events.steps.at(-1)?.label!==label)events.steps.push({t:stamp(),label,note:document.querySelector('#load-detail')?.textContent})
          if(!events.ready&&parseInt(label)===100)events.ready=stamp()
        }
        new MutationObserver(observe).observe(el,{childList:true,subtree:true})
        observe()
      })
    })
    await page.goto(new URL(QUERY?'?'+QUERY:'',URL_BASE).href,{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.roadIntro?.ready||window.endlessRoad?.started||document.querySelector('#problem')?.textContent)
    assert.equal(await page.locator('#problem').textContent(),'')
    await page.evaluate(async()=>{
      if(window.roadIntro?.ready)await window.roadIntro.skip()
      await window.ready
      const {rt}=window.endlessRoad,render=rt.render
      observed.input=performance.now()
      observed.ready??=observed.input
      observed.quality=endlessRoad.quality
      observed.startFrames=rt.profile.frame
      observed.startMemoryMB=Math.round(rt.world.renderer.info.memory.total/1e6)
      rt.render=(...args)=>{
        const f={t:+performance.now().toFixed(2),s:Math.round(args[0].s)}
        observed.frames.push(f)
        const job=render(...args)
        job.then(({cpu,gpu})=>{f.cpu=cpu;f.gpu=gpu})
        return job
      }
    })
    await page.waitForTimeout(+DRIVE*1000)
    const rec=await page.evaluate(()=>({
      ...observed,readyMs:endlessRoad.loadingMs,
      files:performance.getEntriesByType('resource').map(r=>({file:new URL(r.name).pathname,
        t:Math.round(r.startTime),end:Math.round(r.responseEnd),bytes:r.encodedBodySize,transfer:r.transferSize})),
      paints:performance.getEntriesByType('paint').map(e=>[e.name,e.startTime]),screen:[innerWidth,innerHeight],
      problem:document.querySelector('#problem')?.textContent
    }))
    if(SHOTS){
      if(await page.evaluate(()=>endlessRoad.paused))await page.waitForFunction(()=>endlessRoad.settled)
      await page.screenshot({path:OUT+'/start-'+i+'.jpg',quality:94})
    }
    const {ready,calls,files,jobs,frames,steps}=rec
    const early=calls.filter(p=>p.t<=ready)
    const media=files.filter(r=>/^\/(terrain|models|textures)\//.test(r.file)&&r.t<=ready)
    const gaps=frames.slice(1).map(({t},n)=>t-frames[n].t).sort((a,b)=>a-b)
    const summary={ready,drive:Math.round(rec.input),MB:+(media.reduce((s,r)=>s+(r.bytes||0),0)/1e6).toFixed(2),
      files:media.length,terrain:jobs.filter(j=>j.t<=ready).length,render:early.filter(p=>p.method.includes('Render')).length,
      compute:early.filter(p=>p.method.includes('Compute')).length,late:calls.length-early.length,
      sync:calls.filter(p=>p.t>ready&&!p.method.endsWith('Async')).length,failed:calls.filter(p=>p.failed).length,
      memory:rec.startMemoryMB,frames:frames.length,p95:Math.round(gaps[Math.floor(gaps.length*.95)]),max:Math.round(gaps.at(-1))}
    console.log('Run',i,JSON.stringify(summary))
    rows.push(summary)
    await writeFile(OUT+'/run-'+i+'.json',JSON.stringify({url:page.url(),browser:browser.version(),mbps:+MBPS,latency:+LATENCY,summary,...rec,errors},null,2))
    assert.ok(steps.every((step,i)=>!i||parseInt(step.label)>=parseInt(steps[i-1].label)||!parseInt(steps[i-1].label)))
    assert.ok(!rec.problem,rec.problem)
    assert.equal(summary.failed,0)
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
}
await writeFile(OUT+'/results.json',JSON.stringify(rows,null,2))
