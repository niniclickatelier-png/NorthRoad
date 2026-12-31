// Run against a production build. Only this browser context injects faults.
// The hints below describe requests, not a promise of two physical GPUs.
import assert from 'node:assert/strict'
import {chromium,firefox,webkit} from 'playwright'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'

const {URL_BASE='http://127.0.0.1:4192/',WEBKIT,FIREFOX,PHONE,OUT}=process.env
// Firefox checks the shader modules with Naga. In headless mode it can
// expose navigator.gpu but no adapters, even on a WebGPU-capable Mac.
const browser=await (FIREFOX?firefox.launch({headless:false}):
  WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const page=await browser.newPage(PHONE?
    {viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:2}:
    {viewport:{width:1366,height:768}})
  const errors=[],media=[],pages=[]
  page.setDefaultTimeout(120000)
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',r=>{
    if(r.isNavigationRequest())pages.push(new URL(r.url()).searchParams)
    if(/\/(models|terrain|textures)\//.test(r.url()))media.push(r.url())
  })
  await watchGPU(page)
  await muteSpeakers(page,true)
  await page.addInitScript(()=>{
    const params=new URLSearchParams(location.search)
    const mode=params.get('fault'),retry=params.has('gpuRetry')
    if(mode==='missing'){
      Object.defineProperty(navigator,'gpu',{value:undefined})
      const get=HTMLCanvasElement.prototype.getContext
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        if(type==='webgl2'&&this.id==='road')return null
        return get.call(this,type,...args)
      }
      return
    }
    if(mode==='empty')Object.defineProperty(window,'sessionStorage',{
      get(){throw new DOMException('Tab storage blocked','SecurityError')}
    })
    if(mode==='blocked')return Object.defineProperty(navigator,'gpu',{
      get(){throw new DOMException('Access blocked by browser policy','SecurityError')}
    })
    const get=GPU.prototype.requestAdapter,create=GPUAdapter.prototype.requestDevice
    const configure=GPUCanvasContext.prototype.configure
    const release=GPUCanvasContext.prototype.unconfigure
    GPUCanvasContext.prototype.unconfigure=function(){
      const result=release.call(this)
      if(this.canvas===document.querySelector('#road'))window.roadReleased=true
      return result
    }
    const selected=new WeakMap()
    window.attempts=[]
    GPU.prototype.requestAdapter=async function(options){
      const hint=options?.powerPreference||'default'
      attempts.push(hint)
      if(mode==='empty'||sessionStorage.unavailable||mode==='transient'&&!retry||mode==='chained'&&retry)return null
      if(mode==='low-loss'&&hint==='high-performance')return null
      const adapter=await get.call(this,options)
      if(adapter)selected.set(adapter,hint)
      return adapter
    }
    GPUCanvasContext.prototype.configure=function(options){
      if(mode==='canvas')throw new DOMException('D3D surface unavailable','OperationError')
      // A WebGPU validation failure can be delivered after configure()
      // returns, even with no JavaScript exception and a healthy device.
      if(mode==='validation')options.device.createBuffer({size:4,usage:0}).destroy()
      return configure.call(this,options)
    }
    GPUAdapter.prototype.requestDevice=async function(options){
      const hint=selected.get(this)
      if(mode==='denied')throw Error('Driver rejected this device')
      if(mode==='chained')throw Error('D3D device removed')
      // Simulate one physical adapter that rejects *any* extra requirements.
      if(mode==='baseline'&&(options?.requiredFeatures?.length||Object.keys(options?.requiredLimits||{}).length))
        throw new DOMException('Only default WebGPU capabilities supported','OperationError')
      const device=await create.call(this,options)
      if((mode==='uploads'||mode==='readback')&&!retry){
        // Scene uploads and both timing paths can reject before
        // device.lost settles. Isolate them on opposite sides of 67%.
        const fail=()=>{
          sessionStorage.failedWork=mode
          return Promise.reject(new DOMException('Driver stopped during '+mode,'OperationError'))
        }
        if(mode==='readback'&&device.features.has('timestamp-query')){
          const map=GPUBuffer.prototype.mapAsync
          GPUBuffer.prototype.mapAsync=function(...args){
            return this.size===24?fail():map.call(this,...args)
          }
        }else{
          const done=GPUQueue.prototype.onSubmittedWorkDone
          GPUQueue.prototype.onSubmittedWorkDone=function(){
            const progress=parseInt(document.querySelector('#percent').textContent)
            return (mode==='uploads'?progress===67:progress>67)?fail():done.call(this)
          }
        }
      }
      if(mode==='repeat'){
        device.destroy()
        await device.lost
      }
      // Keep granting the broken device on every navigation. Returning
      // null on the second high-performance request used to mask this bug.
      const Fault=mode==='internal'?GPUInternalError:mode==='layout'?GPUValidationError:null
      if(mode==='loss'&&hint==='high-performance'||mode==='low-loss'&&hint==='low-power'||Fault&&!retry){
        const meter=document.querySelector('#percent')
        sessionStorage.removeItem('lostAt')
        sessionStorage.removeItem('pipelineAfterLoss')
        const observer=new MutationObserver(()=>{
          if(parseInt(meter.textContent)<67)return
          observer.disconnect()
          sessionStorage.lostAt=meter.textContent
          const compute=device.createComputePipeline
          device.createComputePipeline=function(desc){
            sessionStorage.pipelineAfterLoss=desc.label||desc.compute.entryPoint
            return compute.call(this,desc)
          }
          if(Fault){
            // Invoke Three's backend handler directly so watchGPU still
            // treats every real uncaptured WebGPU event as a failure.
            device.onuncapturederror(new GPUUncapturedErrorEvent('uncapturederror',{
              error:new Fault('Injected D3D '+mode+' error')}))
          }else device.destroy()
        })
        observer.observe(meter,{childList:true})
      }
      return device
    }
  })
  async function open(mode,quality='low'){
    media.length=pages.length=0
    const intro=mode==='chained'?1:0
    await page.goto(new URL('?intro='+intro+'&quality='+quality+'&s=712&fault='+mode,URL_BASE).href,{waitUntil:'domcontentloaded'})
  }
  async function failure(title,detail){
    await page.locator('#retry').waitFor()
    assert.equal(await page.locator('#journal h2').textContent(),title)
    assert.match(await page.locator('#problem').textContent(),detail)
    assert.deepEqual(errors,[])
  }
  async function driving(){
    await page.waitForFunction(()=>window.endlessRoad?.started||document.querySelector('#problem').textContent||document.querySelector('#recover').open)
    assert.deepEqual(errors,[])
    assert.equal(await page.locator('#problem').textContent(),'')
    assert.ok(!new URL(page.url()).searchParams.has('gpuRetry'))
    assert.equal(await page.evaluate(()=>window.endlessRoad?.quality),'low')
    // Later cases use cached media. Inspect the actual texture set and
    // device instead of inferring the budget from network requests.
    assert.deepEqual(await page.evaluate(()=>{
      const {renderer,assets,refine,cube}=endlessRoad.rt.world
      const {limits,features}=renderer.backend.device
      return {textures:limits.maxSampledTexturesPerShaderStage,timing:features.has('timestamp-query'),
        slopes:assets.slopes.image.height,detail:!!refine,cube:cube.width,
        compact:renderer.domElement.width*renderer.domElement.height<550000}
    }),{textures:16,timing:false,slopes:768,detail:false,cube:128,compact:true})
    assert.equal(await page.locator('#help kbd').count()>0,!PHONE)
    await page.waitForFunction(()=>endlessRoad.drive.state.s>720)
  }
  for(const [mode,title,detail] of [
    ['missing','Graphics unavailable',/WebGL 2 and WebGPU/],
    ['empty','Graphics unavailable',/adapter/i],
    ['denied','Graphics unavailable',/Driver rejected this device/],
    ['chained','Graphics unavailable',/adapter[\s\S]*D3D device removed/i],
    ['blocked','Graphics unavailable',/Access blocked by browser policy/],
    ['canvas','Graphics unavailable',/D3D surface unavailable/],
    ['validation','Graphics unavailable',/display/i],
    ['repeat','Graphics interrupted',/Low quality/]
  ]){
    await open(mode)
    await failure(title,detail)
    assert.equal(pages.length,mode==='missing'?1:2,mode+' navigation count')
    assert.ok(!page.url().includes('D3D'))
    if(mode==='chained'){
      assert.ok(await page.locator('#cover').evaluate(img=>!img.src))
      assert.equal(await page.evaluate(()=>document.activeElement.id),'retry')
    }
    assert.deepEqual(media,[])
    if(OUT&&mode==='denied')await page.screenshot({path:OUT+'/denied.png'})
    console.log(mode,title)
  }
  const cameraFaults=['internal','layout','low-loss','loss']
  for(const mode of ['transient','baseline','uploads','readback',...cameraFaults]){
    await open(mode,mode==='loss'?'low':'high')
    await driving()
    assert.equal(pages.length,2,mode+' navigation count')
    assert.equal(pages[1].get('quality'),'low')
    assert.deepEqual(await page.evaluate(()=>attempts),[mode==='low-loss'?'default':'low-power'])
    if(mode==='transient')assert.ok(media.some(path=>path.includes('/terrain/mobile/')))
    if(mode==='uploads'||mode==='readback')assert.equal(await page.evaluate(()=>sessionStorage.failedWork),mode)
    if(cameraFaults.includes(mode)){
      assert.equal(await page.evaluate(()=>sessionStorage.lostAt),'67%')
      assert.equal(await page.evaluate(()=>sessionStorage.pipelineAfterLoss),undefined)
    }
    console.log(mode,'recovered and driving on Low')
  }
  // The opening valley, spray and late snow use different pipeline layouts.
  // Visit them on the actual default-limit device before exercising Resume.
  for(const s of [6970,13054,18408,24286]){
    await page.evaluate(s=>endlessRoad.seek(s),s)
    await page.waitForFunction(s=>endlessRoad.drive.state.s>s+5||document.querySelector('#recover').open||document.querySelector('#problem').textContent,s)
    assert.deepEqual(errors,[])
    assert.equal(await page.locator('#recover').evaluate(el=>el.open),false)
    assert.equal(await page.locator('#problem').textContent(),'')
    if(OUT)await page.screenshot({path:OUT+'/compact-'+s+'.png'})
    console.log('Default limits at',s,'m')
  }
  const station=await page.evaluate(()=>{
    sessionStorage.unavailable='1'
    window.roadReleased=false
    endlessRoad.rt.world.renderer.backend.device.destroy()
    return endlessRoad.drive.state.s
  })
  // A visible dialog alone does not prove the browser can still paint
  // or dispatch a pointer click after its WebGPU device has gone away.
  await page.locator('#recover button').waitFor({state:'visible'})
  assert.ok(await page.evaluate(()=>window.roadReleased),'Lost road surface is still configured')
  await page.locator('#recover button').click()
  await failure('Graphics unavailable',/adapter/i)
  assert.deepEqual(await page.evaluate(()=>attempts),['default','high-performance','low-power'])
  assert.ok(Math.abs(Number(new URL(page.url()).searchParams.get('s'))-station)<8)
  await page.evaluate(()=>delete sessionStorage.unavailable)
  await page.locator('#retry').click()
  await driving()
  await page.waitForFunction(s=>endlessRoad.drive.state.s>s+8,station)
  assert.deepEqual(errors,[])
  console.log('Mid-drive loss, unavailable adapter and manual retry passed. No console or page errors.')
}finally{
  await browser.close()
}
