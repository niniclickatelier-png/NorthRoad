// Run against a production build. Hold optional and required transfers
// separately so an accidentally eager load fails even on localhost.
import {chromium,webkit} from 'playwright'
import assert from 'node:assert/strict'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'
import {boot,modern,prepareAt} from '../src/intro/timeline.js'

const {URL_BASE='http://127.0.0.1:4180/',WEBKIT,PHONE=WEBKIT,RAW,ONLY}=process.env
const launch=WEBKIT?()=>webkit.launch():()=>chromium.launch({channel:'chrome',args:['--mute-audio']})
const browser=await launch()
const startURL=query=>new URL('?'+query+(RAW?'&rawRoad':''),URL_BASE).href
async function setup(){
  const page=await browser.newPage(PHONE?
    {viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}:
    {viewport:{width:1920,height:1080}})
  await watchGPU(page)
  await muteSpeakers(page,true)
  await page.routeWebSocket(/./,()=>{})
  const paths=[],errors=[],warnings=[]
  page.on('pageerror',e=>{errors.push(e.stack);console.log(e.message)})
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text())
    if(m.type()==='warning')warnings.push(m.text())
  })
  page.on('request',r=>paths.push(new URL(r.url()).pathname.replace(/^\/media\/[\da-f]{16}\//,'/')))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  page.setDefaultTimeout(120000)
  await page.addInitScript(()=>{
    const trace=window.trace={jobs:[],pipelines:[]}
    const original=Worker.prototype.postMessage
    Worker.prototype.postMessage=function(data,...args){
      if(typeof data==='number'||data?.key)trace.jobs.push(data?.key??data)
      return original.call(this,data,...args)
    }
    for(const method of ['createRenderPipeline','createRenderPipelineAsync','createComputePipeline','createComputePipelineAsync']){
      const fn=GPUDevice.prototype[method]
      GPUDevice.prototype[method]=function(descriptor){
        trace.pipelines.push({method,label:descriptor.label})
        return fn.call(this,descriptor)
      }
    }
  })
  const until=async(test,arg)=>{
    await page.waitForFunction(test,arg)
    const problem=await page.evaluate(()=>document.querySelector('#problem')?.textContent)
    assert.ok(!problem,problem)
    assert.deepEqual(errors,[])
  }
  return {page,paths,errors,warnings,until}
}

// Cross the streaming boundary for tile 15. The first barrier, studs
// and concrete supports have different finishes from the timber fence.
// A cold phone should already have their weathering program.
async function bridge(){
  const {page,until}=await setup()
  try{
    await page.goto(startURL('rehearse&s=713&rolling&quality=low'),{waitUntil:'domcontentloaded'})
    await until(()=>window.roadIntro?.ready)
    const count=()=>page.evaluate(()=>trace.pipelines.filter(
      p=>p.label?.startsWith('renderPipeline_Weathered roadside_')).length)
    assert.equal(await count(),1,'Expected the initial fence program')
    assert.equal(await page.evaluate(()=>trace.jobs.includes(15)),false)
    await page.evaluate(()=>{
      roadIntro.metrics().cold=true
      roadIntro.skip()
    })
    await until(()=>window.endlessRoad?.drive.state.s>825&&trace.jobs.includes(15))
    await page.evaluate(async()=>{await endlessRoad.rt.streaming})
    await until(()=>!endlessRoad.rt.preparation.pending)
    assert.equal(await count(),1,'Compiled another weathering program during the drive')
    console.log('Bridge zinc and concrete reused the timber shader')
  }finally{await page.close()}
}

async function delayed(){
  const {page,paths,until,errors,warnings}=await setup()
  const lake=Promise.withResolvers(),detail=Promise.withResolvers()
  let ridge=0,large=0
  await page.route(/\/terrain\/packed\/needles\.bin\b/,async r=>{
    ridge++
    await lake.promise
    await r.continue()
  })
  await page.route(/\/terrain\/slopes\.jpg\b/,async r=>{
    large++
    await detail.promise
    await r.continue()
  })
  try{
    await page.goto(startURL('rehearse&s=0&rolling'),{waitUntil:'domcontentloaded'})
    await until(()=>window.roadIntro?.ready||document.querySelector('#problem')?.textContent)
    console.log('Opening ready')
    const first=await page.evaluate(()=>structuredClone(trace))
    assert.equal(first.jobs.length,17)
    assert.equal(first.jobs.filter(Number.isInteger).length,16)
    assert.equal(first.jobs.find(j=>typeof j==='string'),'water1/-1')
    const render=first.pipelines.filter(c=>c.method.startsWith('createRender')).length
    assert.ok(render>0&&render<120,'Opening render pipelines '+render)
    assert.ok(!first.pipelines.some(c=>/Falls|Waterfall|Sun \/ passengers/.test(c.label)))
    const notYet=/\/(?:needles\.bin|(?:karst|gorge)\.jpg|(?:powder-n|sprays)\.webp|(?:sofia|labradoodle)\.glb|bark\.mp3|(?:passengers|cascades|flock|traveller|kea)-[^/]+\.js)$/
    assert.deepEqual(paths.filter(p=>notYet.test(p)),[])
    assert.deepEqual(paths.filter(p=>/^\/terrain\/(?:slopes|horizon|ice|channels|firn|deposition)\./.test(p)),[])
    // The intro begins preparing the phone cut, but a player should
    // still be able to take the ready opening drive while it waits.
    // Even at the white point, Skip must work as soon as the car is ready.
    await page.evaluate(t=>roadIntro.seek(t),boot)
    const lakeRequest=page.waitForRequest(/\/terrain\/packed\/needles\.bin/,{timeout:20000})
    await page.evaluate(t=>{window.rehearsal=roadIntro.seek(t)},modern)
    await lakeRequest
    console.log('Holding lake during rehearsal')
    await page.locator('#intro-skip').click({timeout:6000})
    await until(()=>window.endlessRoad?.started||document.querySelector('#problem')?.textContent)
    assert.equal(await page.evaluate(()=>endlessRoad.drive.state.s<230),true)
    console.log('Skipped with lake pending')
    // WebKit can already cover 46 m before the delayed desktop upgrade
    // begins. Verify motion *during* the transfer on every machine.
    if(!PHONE&&!paths.includes('/terrain/slopes.jpg'))
      await page.waitForRequest(/\/terrain\/slopes\.jpg\b/,{timeout:20000})
    const start=await page.evaluate(()=>endlessRoad.drive.state.travel)
    await until(s=>endlessRoad.drive.state.travel>Math.max(46,s+8),start)
    console.log('Driving with detail pending')
    assert.equal(large,+!PHONE)
    assert.equal(ridge,1)
    const deferred=await page.evaluate(n=>trace.pipelines.slice(n),first.pipelines.length)
    assert.deepEqual(deferred.filter(c=>c.method==='createRenderPipeline'),[])
    assert.ok(deferred.some(c=>c.method==='createRenderPipelineAsync'))
    // An explicit seek must await that same pending survey, with no
    // second request and no partial reveal when the driver lands.
    await page.evaluate(()=>{window.arrival=endlessRoad.seek(6340)})
    await page.waitForTimeout(350)
    assert.ok(await page.evaluate(()=>endlessRoad.drive.state.s<6340&&!endlessRoad.rt.world.assets.needles))
    lake.resolve()
    await page.evaluate(()=>window.arrival)
    console.log('Arrived at lake')
    await until(()=>endlessRoad.drive.state.s>=6340&&endlessRoad.rt.world.peaks.parts.length===2)
    assert.equal(ridge,1)
    assert.equal(paths.filter(p=>p.includes('sprays.webp')).length,0)
    assert.equal(await page.evaluate(()=>!!endlessRoad.rt.world.mist),true)
    detail.resolve()
    await page.evaluate(()=>endlessRoad.detail)
    console.log('Full survey settled')
    const dimensions=await page.evaluate(()=>{
      const a=endlessRoad.rt.world.assets
      return Object.fromEntries(['slopes','horizon','ice','channels','firn','deposition'].map(k=>[k,[a[k].image.width,a[k].image.height]]))
    })
    assert.equal(dimensions.slopes[1],PHONE?768:6144)
    assert.deepEqual(dimensions.slopes,dimensions.horizon)
    if(!PHONE)assert.deepEqual(dimensions,{slopes:[3072,6144],horizon:[3072,6144],ice:[3072,6144],
      channels:[2048,5120],firn:[4096,4096],deposition:[1536,3072]})
    assert.deepEqual(warnings.filter(w=>/Keeping reduced|WebGPU|failed/i.test(w)),[])
    await page.evaluate(()=>endlessRoad.seek(12110))
    console.log('Arrived at tunnel')
    await until(()=>endlessRoad.drive.state.s>=12110&&!!endlessRoad.rt.world.assets.sprays)
    const later=await page.evaluate(()=>({jobs:trace.jobs,pass:!!endlessRoad.rt.world.assets['powder-n'],
      x:endlessRoad.rt.world.corridor.size,started:endlessRoad.started}))
    assert.ok(later.started&&later.x>=16&&later.pass&&later.jobs.includes('bore0'))
    assert.deepEqual(errors,[])
    console.log({render,background:deferred.length,dimensions,tunnel:true,singleLakeRequest:ridge===1,errors})
  }finally{
    lake.resolve()
    detail.resolve()
    await page.close()
  }
}

async function direct(){
  const {page,paths,until,errors,warnings}=await setup()
  const gate=Promise.withResolvers()
  try{
    const held=page.waitForRequest(/\/textures\/(mobile\/)?sprays\.webp/)
    await page.route(/\/textures\/(mobile\/)?sprays\.webp/,async r=>{await gate.promise;await r.continue()})
    // A corrupt optional full-resolution layer should leave the
    // compact layer intact and let later upgrades and the drive finish.
    if(!PHONE)await page.route(/\/terrain\/ice\.jpg\b/,r=>r.fulfill({status:200,body:'truncated'}))
    await page.goto(startURL('s=12110&view=2&paused&clean'),{waitUntil:'domcontentloaded'})
    await held
    await page.waitForTimeout(500)
    assert.ok(await page.evaluate(()=>!window.endlessRoad?.started&&!!document.querySelector('#loader:not(.dismissed)')))
    gate.resolve()
    await until(()=>window.endlessRoad?.settled||document.querySelector('#problem')?.textContent)
    const state=await page.evaluate(()=>{
      const {rt,director}=endlessRoad
      return {s:endlessRoad.drive.state.s,mode:director.mode,ice:rt.world.assets.ice.image.height,
        firn:rt.world.assets.firn.image.height,bores:trace.jobs.filter(k=>String(k).startsWith('bore'))}
    })
    assert.deepEqual(state,{s:12110,mode:2,ice:PHONE?768:1536,firn:PHONE?512:4096,bores:['bore0']})
    assert.equal(warnings.filter(w=>w.includes('Keeping reduced terrain detail for ice')).length,+!PHONE)
    assert.equal(paths.filter(p=>p.includes('sprays.webp')).length,1)
    assert.deepEqual(errors,[])
    console.log('Direct start and detail fallback',state)
  }finally{
    gate.resolve()
    await page.close()
  }
}

async function camera(){
  const {page,until,errors}=await setup()
  try{
    const bonnet=process.env.FROM==='bonnet'
    await page.goto(startURL('s=0&rolling&view='+(bonnet?3:0)),{waitUntil:'domcontentloaded'})
    await until(()=>window.endlessRoad?.started||document.querySelector('#problem')?.textContent)
    await page.evaluate(bonnet=>{
      const gpu=GPUDevice.prototype,create=gpu.createRenderPipelineAsync
      const gate=Promise.withResolvers()
      const state=window.transition={release:gate.resolve,offset:trace.pipelines.length}
      gpu.createRenderPipelineAsync=function(descriptor){
        const job=create.call(this,descriptor)
        if(state.held||!descriptor.label?.startsWith('renderPipeline_'))return job
        state.held=true
        state.travel=endlessRoad.drive.state.travel
        return job.then(async value=>{await gate.promise;return value})
      }
      endlessRoad.camera(bonnet?1:2)
      endlessRoad.action('KeyG')
    },bonnet)
    await until(()=>transition.held)
    await until(()=>endlessRoad.drive.state.travel>transition.travel+8)
    assert.equal(await page.evaluate(()=>endlessRoad.drive.state.cockpit||endlessRoad.rt.world.auto.deck.visible),false)
    await page.evaluate(()=>{
      transition.at=performance.now()
      transition.release()
    })
    await until(bonnet=>endlessRoad.drive.state.cockpit===!bonnet&&endlessRoad.rt.world.auto.deck.visible,bonnet)
    const timing=await page.evaluate(()=>{
      const events=trace.pipelines.slice(transition.offset)
      return {switchMs:Math.round(performance.now()-transition.at),
        async:events.filter(p=>p.method==='createRenderPipelineAsync').length,
        synchronous:events.filter(p=>p.method==='createRenderPipeline').map(p=>p.label)}
    })
    assert.ok(timing.async>0)
    assert.deepEqual(timing.synchronous,[])
    await until(()=>endlessRoad.drive.state.travel>transition.travel+45)
    assert.deepEqual(errors,[])
    console.log('Camera continued moving under a held pipeline',timing)
  }finally{await page.close()}
}

// A broken transfer can be optional to the intro and essential to a
// chapter jump. Only the latter needs to wait. Neither should lose the
// current playable road, and a later request can reuse a pending read.
async function interrupted(){
  const {page,paths,until,errors,warnings}=await setup()
  const start=Promise.withResolvers(),later=Promise.withResolvers()
  let attempts=0
  await page.route(/\/terrain\/packed\/needles\.bin\b/,async route=>{
    const n=++attempts
    if(n===1)await start.promise
    if(n<=2)return route.fulfill({status:200,body:'incomplete'})
    await later.promise
    await route.continue()
  })
  try{
    await page.goto(startURL('rehearse&s=0&rolling'),{waitUntil:'domcontentloaded'})
    await until(()=>window.roadIntro?.ready)
    const requested=page.waitForRequest(/\/terrain\/packed\/needles\.bin/)
    await page.evaluate(async t=>{await roadIntro.seek(t);roadIntro.play()},prepareAt.lake)
    await requested
    await page.evaluate(async t=>{await roadIntro.seek(t);roadIntro.play()},prepareAt.live)
    await until(t=>roadIntro.time>t,prepareAt.live+.3)
    start.resolve()
    await until(()=>window.endlessRoad?.started&&!window.roadIntro||document.querySelector('#problem')?.textContent)
    assert.equal(attempts,1)
    assert.ok(warnings.some(w=>w.includes('Skipping the film lake scene')))
    const before=await page.evaluate(()=>endlessRoad.drive.state.s)
    await page.evaluate(()=>endlessRoad.seek(6340))
    assert.equal(attempts,2)
    assert.ok(warnings.some(w=>w.includes('Keeping the current stretch of road')))
    await until(s=>endlessRoad.drive.state.s>s+9&&endlessRoad.drive.state.s<180,before)
    assert.ok(await page.evaluate(()=>endlessRoad.rt.world.corridor.has(0)))
    const next=page.waitForRequest(/\/terrain\/packed\/needles\.bin/)
    await page.evaluate(()=>{window.jump=endlessRoad.seek(6340)})
    await next
    await page.evaluate(()=>{window.redirect=endlessRoad.seek(540)})
    await page.waitForFunction(()=>endlessRoad.drive.state.s>=540&&endlessRoad.drive.state.s<680,null,{timeout:15000})
    await page.evaluate(()=>Promise.all([window.jump,window.redirect]))
    assert.equal(attempts,3)
    later.resolve()
    await page.evaluate(()=>endlessRoad.seek(6340))
    await until(()=>endlessRoad.drive.state.s>=6340&&endlessRoad.rt.world.peaks.parts.length===2)
    assert.equal(paths.filter(p=>p.endsWith('/needles.bin')).length,3)
    assert.deepEqual(errors,[])
    console.log('Recovered an interrupted film, a failed jump and a superseded jump',attempts,'requests')
  }finally{
    start.resolve()
    later.resolve()
    await page.close()
  }
}
// Simulate an allocation failure without exhausting the host GPU. The
// first big texture must stay private, and no fallback should attempt a
// second full-size allocation on the same device. Then exercise the
// normal image decoder on a regional load without a worker-side canvas.
async function constrained(){
  const {page,paths,errors,warnings,until}=await setup()
  try{
    await page.addInitScript(()=>{
      const gpu=GPUDevice.prototype
      const create=gpu.createTexture,pop=gpu.popErrorScope
      let reject=false
      window.pressure={allocations:0,workerFallback:0}
      gpu.createTexture=function(d){
        const w=d.size.width??d.size[0],h=d.size.height??d.size[1]
        if(w===3072&&h===6144){
          pressure.allocations++
          if(pressure.allocations===1)reject=true
        }
        return create.call(this,d)
      }
      gpu.popErrorScope=function(){
        const result=pop.call(this)
        if(!reject)return result
        reject=false
        return result.then(error=>error??new GPUOutOfMemoryError('Simulated survey pressure'))
      }
    })
    await page.goto(startURL('s=0&rolling'),{waitUntil:'domcontentloaded'})
    await until(()=>window.endlessRoad?.started||document.querySelector('#problem')?.textContent)
    await page.evaluate(()=>endlessRoad.detail)
    await until(()=>endlessRoad.drive.state.travel>100)
    const state=await page.evaluate(()=>{
      const a=endlessRoad.rt.world.assets
      return {allocations:pressure.allocations,slopes:a.slopes.image.height,horizon:a.horizon.image.height,ice:a.ice.image.height}
    })
    assert.deepEqual(state,{allocations:1,slopes:1536,horizon:1536,ice:1536})
    assert.equal(warnings.filter(w=>w.includes('Keeping reduced terrain detail for slopes')).length,1)
    assert.ok(!paths.includes('/terrain/ice.jpg'))
    await page.evaluate(()=>{
      window.Worker=class extends Worker{
        constructor(...args){
          if(String(args[0]).includes('survey.worker')){
            pressure.workerFallback++
            throw new Error('Survey worker unavailable')
          }
          super(...args)
        }
      }
      return endlessRoad.seek(6340)
    })
    await until(()=>endlessRoad.drive.state.s>=6340&&endlessRoad.rt.world.peaks.parts.length===2)
    assert.equal(await page.evaluate(()=>pressure.workerFallback),1)
    assert.equal(paths.filter(p=>p.endsWith('/karst.jpg')).length,1)
    assert.deepEqual(errors,[])
    console.log('Reduced detail on low memory and single-transfer worker fallback',state)
  }finally{await page.close()}
}

try{
  const tests=[delayed,direct,camera,interrupted,...(PHONE?[bridge]:[constrained])]
  assert.ok(!ONLY||tests.some(run=>run.name===ONLY),'Unknown streaming test '+ONLY)
  for(const run of tests){
    if(!ONLY||ONLY===run.name)await run()
  }
}finally{await browser.close()}
