// Cold WebKit handoff. The mobile viewport alone would still expose the
// Mac's BC textures and hardware timestamps. Exercise the uncompressed
// surfaces and queue-fence path with the real remaining WebGPU device.
import {webkit,devices} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'
import {captions,modern} from '../src/intro/timeline.js'
import {FPS} from '../src/cadence.js'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/mobile-startup',ONLY,THROTTLE='2.4',STEP='5',WISHES}=process.env
await mkdir(OUT,{recursive:true})
const budget=1000/FPS
const browser=await webkit.launch()
async function cold(mode){
  const context=await browser.newContext({...devices['iPhone 15'],viewport:{width:393,height:852},deviceScaleFactor:3})
  const page=await context.newPage()
  page.setDefaultTimeout(180000)
  const errors=[],pages=[],scripts=[],starts=[],marks=[],lake=[],optional=[],legacy=[]
  let metrics
  const preflight=mode==='preflight'
  const allocation=mode==='allocation'||mode==='allocationTwice'
  const committed=['skipLoss','running'].includes(mode)
  const recovery=preflight||allocation||committed||['loss','reload','evict','twice'].includes(mode)
  const shot=name=>page.screenshot({path:OUT+'/'+mode+'-'+name+'.jpg',quality:88,scale:'css'})
  page.on('request',r=>{
    if(r.isNavigationRequest())pages.push(r.url())
    if(/\/cover\.webp\b/.test(r.url()))legacy.push(r.url())
    if(/\/(?:sofia\.glb|labradoodle\.glb|bark\.mp3|(?:passengers|portrait\.worker)-[^/]+\.js)\b/.test(r.url()))optional.push(r.url())
    if(/\/(?:needles\.bin|cascades-[^/]+\.js)\b/.test(r.url()))lake.push(r.url())
  })
  page.on('response',r=>{
    if(r.status()>=400)errors.push(r.status()+' '+r.url())
    if(r.url().includes('/assets/index-'))scripts.push(r.url())
  })
  page.on('crash',()=>errors.push('Tab crashed'))
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text().slice(0,500))
    if(m.text().startsWith('FILM '))starts.push(m.text())
    if(m.text().startsWith('LOAD '))marks.push(m.text())
  })
  await watchGPU(page)
  await muteSpeakers(page)
  if(WISHES)await page.addInitScript(()=>localStorage.setItem('longway.prefs',JSON.stringify({wishes:true,color:3,muted:true})))
  // Share one bandwidth allowance across concurrent responses. Recovery
  // still gets a fresh context, but let WebKit handle its reload cache.
  let next=0
  if(!recovery&&+THROTTLE)await page.route('**/*',async route=>{
    if(!/^https?:/.test(route.request().url()))return route.continue()
    try{
      const response=await route.fetch({timeout:90000})
      const body=await response.body()
      next=Math.max(Date.now()+65,next)+body.length/(+THROTTLE*1000)
      await new Promise(resolve=>setTimeout(resolve,next-Date.now()))
      await route.fulfill({response,body})
    }catch{await route.abort().catch(()=>{})}
  })
  await page.addInitScript(({step,gate,preflight,allocation,modern})=>{
    const m=window.handoff={gaps:[],times:[],pipelines:0,source:0,live:0,peak:0,titles:[],estimates:[],key:[]}
    const failBuffer=allocation==='allocationTwice'||allocation&&!new URLSearchParams(location.search).has('gpuRetry')
    addEventListener('click',e=>{
      if(e.target.closest?.('#intro-skip'))m.tap=performance.now()
    },true)
    const adapter=GPU.prototype.requestAdapter,request=GPUAdapter.prototype.requestDevice
    GPU.prototype.requestAdapter=async function(...args){
      const a=await adapter.apply(this,args)
      if(a)Object.defineProperty(a,'features',{value:new Set([...a.features].filter(
        f=>f!=='timestamp-query'&&f!=='texture-compression-bc'))})
      return a
    }
    GPUAdapter.prototype.requestDevice=async function(...args){
      const device=await request.apply(this,args)
      m.lose=()=>device.destroy()
      return device
    }
    // Only count requested resource sizes. This excludes the compositor,
    // GL and driver-owned memory and isn't an estimate of process RSS.
    for(const [method,type] of [['createBuffer',GPUBuffer],['createTexture',GPUTexture]]){
      const bytes=new WeakMap(),destroy=type.prototype.destroy,create=GPUDevice.prototype[method]
      type.prototype.destroy=function(){
        m.live-=bytes.get(this)||0
        bytes.delete(this)
        return destroy.call(this)
      }
      GPUDevice.prototype[method]=function(...args){
        // WebKit can throw on the first allocation after the GPU process
        // exits. Do not destroy the device here. Its lost promise must
        // not be needed to trigger the bounded recovery.
        if(failBuffer&&method==='createBuffer'&&!m.lost&&
          parseInt(document.querySelector('#percent')?.textContent)>=51){
          m.lost=true
          console.log('LOAD allocation failed')
          throw new RangeError('GPUDevice.createBuffer: Unable to create buffer.')
        }
        const item=create.apply(this,args)
        let size=item.size||0
        if(item.format){
          const channels=/^(rgba|bgra)/.test(item.format)?4:/^rg/.test(item.format)?2:1
          const bpp=item.format.includes('depth')?4:channels*Number(item.format.match(/\d+/)?.[0]||32)/8
          for(let i=0;i<item.mipLevelCount;i++)size+=Math.max(1,item.width>>i)*Math.max(1,item.height>>i)*
            bpp*item.depthOrArrayLayers*item.sampleCount
        }
        bytes.set(item,size)
        m.live+=size
        m.peak=Math.max(m.peak,m.live)
        return item
      }
    }
    // WebKit compiles these in a separate, independently limited
    // process. Track both distinct shader code and total work. Returning
    // from the lake after a late Skip can rebuild discarded modules.
    const variants=new Set()
    m.distinct=0
    const module=GPUDevice.prototype.createShaderModule
    GPUDevice.prototype.createShaderModule=function(descriptor){
      m.source+=descriptor.code.length
      if(!variants.has(descriptor.code)){
        variants.add(descriptor.code)
        m.distinct+=descriptor.code.length
      }
      return module.call(this,descriptor)
    }
    const compile=GPUDevice.prototype.createRenderPipelineAsync
    let active=0
    m.overlap=0
    GPUDevice.prototype.createRenderPipelineAsync=async function(...args){
      m.pipelines++
      if(m.blocking)m.compiledDuringStall=true
      m.overlap=Math.max(m.overlap,++active)
      try{
        const result=await compile.apply(this,args)
        // Force a late first compile in the lens case without changing
        // the animation clock or fast-forwarding any part of the title.
        const delay=gate-performance.now()
        if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay))
        return result
      }finally{active--}
    }
    const done=GPUQueue.prototype.onSubmittedWorkDone
    GPUQueue.prototype.onSubmittedWorkDone=async function(...args){
      const fence=done.apply(this,args)
      if(m.block){
        m.blocking=true
        await Promise.all([fence,m.block.promise])
      }else await fence
    }
    new MutationObserver(records=>{
      for(const record of records)for(const node of record.addedNodes)
        if(node.id==='screening'&&!node.hasAttribute('data-resume'))console.log('FILM '+location.href)
    }).observe(document,{subtree:true,childList:true})
    addEventListener('DOMContentLoaded',()=>{
      const el=document.querySelector('#percent')
      new MutationObserver(()=>{
        // At 99% the automatic graphics retry owns the navigation.
        // Trigger at the DOM boundary, before the ready promise settles.
        if(preflight&&el.textContent==='99%'&&!m.lost&&!new URLSearchParams(location.search).has('gpuRetry')){
          m.lost=true
          console.log('LOAD 99% loss')
          m.lose()
        }
        if(el.textContent==='100%')console.log('LOAD 100% '+Math.round(performance.now()))
      }).observe(el,{childList:true})
    })
    let last=0,prior
    function frame(){
      const intro=window.roadIntro,g=window.endlessRoad
      const notes=document.getElementById('journal')
      if(notes?.getClientRects().length&&!document.querySelector('#leader'))m.sawNotes=true
      if(intro){
        const key=intro.ignition
        if(key&&key.time!==m.key.at(-1)?.time)m.key.push(key)
        const now=performance.now()
        if(intro.time<last)m.rewound=true
        last=intro.time
        if(intro.ready)m.readyAt??=now
        if(intro.time>=modern)m.liveAt??=now
        const title=document.querySelector('#screening .supers p')?.textContent
        if(title&&title!==m.titles.at(-1))m.titles.push(title)
        if(now>=(m.next??0)){
          m.next=now+500
          m.estimates.push([now,intro.remaining])
        }
      }
      if(g?.started&&!m.started){
        m.started=performance.now()
        const render=g.rt.render
        g.rt.render=function(...args){
          const now=performance.now()
          if(prior)m.gaps.push(now-prior)
          prior=now
          const work=render.apply(this,args)
          work.then(()=>m.times.push(performance.now()-now),()=>{})
          return work
        }
      }
      const end=performance.now()+step
      while(performance.now()<end){}
      requestAnimationFrame(frame)
    }
    requestAnimationFrame(frame)
  },{step:+STEP,gate:mode==='lens'?(modern-2)*1000:0,preflight,allocation:allocation&&mode,modern})
  try{
    await page.goto(URL_BASE,{waitUntil:'domcontentloaded'})
    if(preflight||allocation){
      await page.waitForFunction(()=>new URLSearchParams(location.search).has('gpuRetry')||
        document.querySelector('#problem')?.textContent)
      assert.ok(new URL(page.url()).searchParams.has('gpuRetry'),'Missed automatic retry on '+mode)
      await page.waitForLoadState('domcontentloaded')
      assert.equal(marks[0],preflight?'LOAD 99% loss':'LOAD allocation failed')
      if(mode==='allocationTwice'){
        await page.locator('#retry').waitFor({state:'visible'})
        assert.equal(await page.locator('#journal h2').textContent(),'Graphics interrupted')
        assert.match(await page.locator('#problem').textContent(),/GPUDevice\.createBuffer: Unable to create buffer/)
        assert.deepEqual(marks,['LOAD allocation failed','LOAD allocation failed'])
        assert.equal(pages.length,2)
        assert.equal(starts.length,1)
        assert.deepEqual(legacy,[])
        assert.deepEqual(errors,[])
        console.log(mode,'stopped after one retry and showed the WebKit error')
        return
      }
    }else{
      await page.waitForFunction(t=>window.roadIntro?.ready&&roadIntro.time>=t||
        document.querySelector('#recover').open||document.querySelector('#problem').textContent,
        mode==='lens'||mode==='skipLoss'?modern+.25:0)
      assert.equal(await page.evaluate(()=>window.roadIntro?.ready),true)
      assert.equal(await page.locator('#percent').textContent(),'100%')
      assert.equal(starts.length,1)
      assert.equal(pages.length,1)
      assert.deepEqual(optional,[],'Passenger content requested during the intro')
      console.log(mode,'ready',await page.evaluate(()=>[roadIntro.time,Math.round(handoff.peak/2**20)]),scripts[0])
    }
    if(mode==='loss'||mode==='skipLoss'){
      if(mode==='skipLoss'){
        // Keep a lens exposure in flight so the device actually dies
        // during the cut. An immediate Skip can hand off in one microtask.
        await page.evaluate(()=>{handoff.block=Promise.withResolvers()})
        await page.waitForFunction(()=>handoff.blocking)
        lake.length=0
      }
      await page.evaluate(skip=>{
        if(skip)document.querySelector('#intro-skip').click()
        handoff.lose()
      },mode==='skipLoss')
      await page.waitForURL(url=>url.searchParams.has('gpuRetry'),{waitUntil:'domcontentloaded'})
    }
    if(mode==='running'){
      await page.waitForFunction(()=>history.state?.endlessRoadCut==='running')
      assert.ok(await page.evaluate(()=>handoff.key.some(k=>k.compression>.8)))
      lake.length=0
    }
    async function interrupt(){
      await page.evaluate(evict=>{
        // A killed content process cannot send pagehide or device.lost.
        // Some restores also discard the old history entry's state.
        addEventListener('pagehide',e=>e.stopImmediatePropagation(),true)
        if(evict)history.replaceState(null,'')
      },mode!=='reload')
      // replaceState itself fires Playwright's framenavigated event.
      // Wait for the new document, never the old film's DOM.
      await page.reload({waitUntil:'domcontentloaded'})
    }
    if(['reload','evict','running','twice'].includes(mode))await interrupt()
    if(mode==='twice'){
      assert.equal(await page.locator('#screening').getAttribute('data-resume'),'key')
      await interrupt()
      const retry=page.locator('#retry')
      await retry.waitFor({state:'visible'})
      assert.match(await page.locator('#problem').textContent(),/while resuming/)
      assert.equal(pages.length,3)
      await Promise.all([page.waitForEvent('domcontentloaded'),retry.tap()])
    }
    if(recovery){
      assert.deepEqual(legacy,[],'Recovery requested the old route-notes page')
      assert.equal(await page.locator('#screening[data-resume]').count(),1)
      assert.equal(await page.locator('#screening').getAttribute('data-resume'),
        mode==='skipLoss'?'skip':mode==='running'?'running':'key')
      assert.equal(await page.locator('#screening canvas').count(),0)
      assert.ok(await page.locator('html').evaluate(el=>el.classList.contains('recovering')))
    }else if(mode!=='full'){
      await page.touchscreen.tap(90,160)
      await page.locator('#intro-skip').tap()
    }
    await page.waitForFunction(()=>window.handoff.started||document.querySelector('#recover')?.open||
      document.querySelector('#problem')?.textContent)
    assert.equal(await page.locator('#problem').textContent(),'')
    assert.ok(await page.evaluate(()=>window.endlessRoad?.started))
    // The cold engine spends most of its first six seconds stationary.
    // Follow the late Skip through acceleration and moving scenery too.
    await page.waitForFunction(ms=>performance.now()-handoff.started>=ms,mode==='lens'?18000:6000)
    metrics=await page.evaluate(()=>{
      const {gaps,times,peak,rewound,started,pipelines}=handoff
      const {quality,drive,rt}=endlessRoad
      const p95=a=>a.slice().sort((x,y)=>x-y)[Math.ceil(a.length*.95)-1]
      return {quality,rewound:!!rewound,elapsed:performance.now()-started,frames:times.length,
        driveAt:started,readyAt:handoff.readyAt,liveAt:handoff.liveAt,
        skipMs:handoff.tap===undefined?null:Math.round(started-handoff.tap),
        p95:p95(times),maxGap:Math.max(...gaps),peakMiB:Math.ceil(peak/2**20),pipelines,
        overlap:handoff.overlap,cold:rt.profile.cold,
        shaderKiB:Math.ceil(handoff.source/1024),distinctKiB:Math.ceil(handoff.distinct/1024),
        station:drive.state.s,slots:rt.world.renderer.backend.device.limits.maxSampledTexturesPerShaderStage,
        marked:!!(history.state?.endlessRoadOpening||sessionStorage.endlessRoadOpening)}
    })
    console.log(mode,JSON.stringify(metrics))
    if(mode==='full'){
      const film=await page.evaluate(()=>({titles:handoff.titles,estimates:handoff.estimates}))
      await writeFile(OUT+'/timeline.json',JSON.stringify(film,null,2))
      assert.deepEqual(film.titles,captions.map(c=>c.title))
      assert.ok(metrics.readyAt<=metrics.liveAt&&metrics.liveAt<metrics.driveAt)
      if(!+THROTTLE||+THROTTLE>=2.4)assert.ok(metrics.driveAt<=60000,'Opening exceeded one minute')
      assert.ok(film.estimates.slice(-8).every(([ms,left])=>
        left!=null&&Math.abs(ms+left*1000-metrics.driveAt)<1000),'Countdown out of sync with handoff')
    }
    if(WISHES){
      assert.ok(await page.evaluate(()=>endlessRoad.rt.world.auto.companions?.root.visible&&endlessRoad.drive.state.wishTime>0))
      assert.equal(optional.filter(url=>url.includes('.glb')).length,2)
      assert.ok(!optional.some(url=>url.includes('bark.mp3')))
    }else assert.deepEqual(optional,[],'Passenger content requested while disabled')
    await shot('drive')
    // Stall only the fence callbacks in a separate interval. The timer
    // used to see an old frame as idle and submit work into a full queue.
    if(mode==='early'){
      assert.deepEqual(lake,[],'An immediate Skip started loading the lake')
      assert.ok(metrics.skipMs!==null&&metrics.skipMs<1000,'Slow handoff on an immediate Skip')
      await page.evaluate(()=>{handoff.block=Promise.withResolvers()})
      await page.waitForFunction(()=>handoff.blocking)
      await page.waitForTimeout(350)
      await page.evaluate(()=>{handoff.compiledDuringStall=false})
      await page.waitForTimeout(1200)
      const busy=await page.evaluate(()=>{
        handoff.blocking=false
        handoff.block.resolve()
        handoff.block=null
        return !!handoff.compiledDuringStall
      })
      assert.ok(!busy,'Submitted speculative pipelines while driving frames were blocked')
      await page.waitForFunction(n=>handoff.times.length>n+12,metrics.frames)
    }
    if(mode==='lens'){
      assert.ok(metrics.cold,'Missed the slow native compiler')
      assert.ok(metrics.skipMs!==null&&metrics.skipMs<4500,'Slow handoff from the lake')
      assert.ok(metrics.station>40&&metrics.station<600,'Skip did not drive away in the starting valley')
    }
    if(mode==='lens'||mode==='full')assert.ok(lake.length,'The live lake sequence was never loaded')
    assert.equal(starts.length,1,'Opening film started more than once')
    assert.equal(pages.length,mode==='twice'?4:recovery?2:1)
    // Interrupted before preflight, then deliberately blocked until retry.
    assert.equal(marks.length,mode==='twice'?2:pages.length)
    assert.match(marks.at(-1),/^LOAD 100% /)
    assert.equal(metrics.rewound,false)
    assert.equal(metrics.marked,false)
    assert.equal(metrics.quality,'low')
    if(recovery){
      assert.equal(metrics.slots,16)
      const {key,sawNotes,titles}=await page.evaluate(()=>handoff)
      await writeFile(OUT+'/'+mode+'-key.json',JSON.stringify(key))
      assert.ok(!sawNotes,'Old landing screen flashed during recovery')
      assert.deepEqual(legacy,[])
      assert.deepEqual(lake,[],'Recovery loaded a second corridor')
      assert.deepEqual(titles,[],'Recovery replayed the era captions')
      if(committed)assert.deepEqual(key,[],'Replayed a skipped or completed ignition')
      else{
        assert.ok(key.length&&key[0].angle>.45,'Did not reach for the key before ignition')
        assert.ok(key.some(k=>k.angle<-1&&k.compression>.8),'No actual key turn or starter compression')
        assert.ok(key.at(-1).run>.99&&key.at(-1).rpm>700,'Engine never caught')
        assert.ok(key.every((k,i)=>!i||k.time>key[i-1].time),'Ignition restarted')
      }
      assert.equal(await page.evaluate(()=>endlessRoad.director.mode),mode==='skipLoss'?0:2)
      assert.equal(await page.evaluate(()=>/gpu(Retry|Cut)/.test(location.search)),false)
      assert.equal(new Set(scripts).size,1,'A reload mixed entry bundles')
    }
    assert.ok(metrics.frames>=metrics.elapsed/budget*.92,'Drive fell below 92% of the 24 fps target')
    assert.ok(metrics.p95<=budget,'Driving frame exceeded the 24 fps budget at p95')
    assert.ok(metrics.maxGap<budget*5,'Visible stall after handoff')
    assert.ok(metrics.peakMiB<(WISHES?380:335),'Mobile allocation budget exceeded')
    assert.equal(metrics.overlap,1,'Overlapping native compiles on the phone')
    assert.ok(metrics.distinctKiB<(WISHES?1900:1550),'Too many distinct mobile shaders')
    assert.ok(metrics.shaderKiB<(WISHES?2100:mode==='lens'?1800:1650),'Mobile shader budget exceeded')
    assert.deepEqual(errors,[])
  }finally{
    await writeFile(OUT+'/'+mode+'.json',JSON.stringify({pages,scripts,starts,marks,optional,metrics,errors},null,2))
    await context.close()
  }
}
try{
  console.log('WebKit',browser.version(),URL_BASE)
  for(const mode of ONLY?.split(',')??['preflight','allocation','allocationTwice','reload','evict','twice','loss','skipLoss','running','early','lens','full'])await cold(mode)
}finally{await browser.close()}
