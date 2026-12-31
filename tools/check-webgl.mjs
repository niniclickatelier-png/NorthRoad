// Run against a built site in an empty browser context. Suppress only
// WebGPU and selected new platform APIs. Every GL call uses the real GPU.
import {chromium,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {muteSpeakers} from './browser-checks.mjs'

const {URL_BASE='http://127.0.0.1:4192/',CHROME,OUT='.cache/webgl',WATCH,OLD,NO_WORKER,LAPS='1',FORCE}=process.env
const ipad='Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15'
const size=CHROME?{width:1440,height:900}:{width:1366,height:1024}
await mkdir(OUT,{recursive:true})
const browser=await (CHROME?chromium.launch({channel:'chrome',args:['--mute-audio']}):webkit.launch())
const page=await browser.newPage({viewport:size,...CHROME?{}:{isMobile:true,deviceScaleFactor:2,userAgent:ipad,hasTouch:true}})
page.setDefaultTimeout(60000)
const errors=[],warnings=[],requests=[],samples=[]
const snap=name=>page.screenshot({path:OUT+'/'+name+'.jpg',quality:94,scale:'css'})
const tap=selector=>page.locator(selector)[CHROME?'click':'tap']()
const wait=(fn,arg,timeout=30000)=>page.waitForFunction(fn,arg,{timeout})
const memory=async name=>{
  const sample=await page.evaluate(()=>{
    const {drive,rt:{world:{renderer,scene},profile}}=window.endlessRoad
    // r188 keeps a render object alive until the mesh itself is disposed.
    const rendered=renderer._objects._renderObjects
    let retired=0
    for(const {object} of rendered){
      let root=object
      while(root.parent)root=root.parent
      if(root!==scene)retired++
    }
    const {gl}=renderer.backend,m=renderer.info.memory
    return {s:drive.state.s,frame:profile.frame,backend:renderer.backend.isWebGLBackend,
      resolution:[gl.drawingBufferWidth,gl.drawingBufferHeight],samples:gl.getParameter(gl.SAMPLES),
      total:m.total,geometry:m.geometries,textures:m.textures,targets:m.renderTargets,
      storage:m.storageAttributes,programs:m.programs,bindings:m.uniformBuffers,rendered:rendered.size,
      retired,error:gl.getError(),lost:gl.isContextLost()}
  })
  console.log(name,JSON.stringify(sample))
  assert.ok(sample.backend&&!sample.lost)
  assert.equal(sample.error,0)
  assert.equal(sample.retired,0,'retired meshes must be released from Three’s render cache')
  assert.equal(sample.storage,0)
  assert.equal(sample.targets,0)
  assert.ok(sample.total<80*1024*1024)
  assert.ok(sample.resolution[0]*sample.resolution[1]<=420000)
  samples.push({name,...sample})
  return sample
}
const issue=e=>{errors.push(e);console.log('Error',e)}
page.on('crash',()=>issue('Tab crashed'))
page.on('pageerror',e=>issue(e.message+' '+e.stack?.slice(0,390)))
page.on('console',m=>{
  if(m.type()==='error')issue(m.text().slice(0,600))
  if(m.type()==='warning')warnings.push(m.text().slice(0,500))
})
page.on('response',r=>{
  if(r.status()>=400)issue(r.status()+' '+r.url())
  if(/\/(terrain|models|textures)\//.test(r.url()))requests.push(r.url())
})
try{
  await muteSpeakers(page)
  await page.addInitScript(({ipad,force,old,noWorker})=>{
    if(!force){
      delete Navigator.prototype.gpu
      for(const key of Object.getOwnPropertyNames(window))if(/^GPU/.test(key))Reflect.deleteProperty(window,key)
    }
    if(noWorker)window.Worker=class Worker{constructor(){throw new DOMException('Worker disabled','SecurityError')}}
    if(ipad){
      Object.defineProperty(navigator,'maxTouchPoints',{value:5})
      Object.defineProperty(navigator,'platform',{value:'MacIntel'})
      const match=window.matchMedia.bind(window)
      window.matchMedia=q=>q==='(pointer: coarse)'?{matches:false}:match(q)
    }
    if(old){
      const add=EventTarget.prototype.addEventListener
      EventTarget.prototype.addEventListener=function(name,handle,options){
        if(options?.signal)options={...options,signal:undefined}
        return add.call(this,name,handle,options)
      }
      for(const [target,key] of [[Promise,'withResolvers'],[Array.prototype,'findLastIndex'],
        [window,'OffscreenCanvas'],[Array.prototype,'at'],[AbortSignal,'any'],[AbortSignal.prototype,'throwIfAborted'],
        [CanvasRenderingContext2D.prototype,'roundRect'],[HTMLCanvasElement.prototype,'transferControlToOffscreen']]){
        Object.defineProperty(target,key,{value:undefined,configurable:true})
      }
      Object.defineProperty(navigator,'getGamepads',{value:()=>{throw new DOMException('Blocked','SecurityError')}})
    }
    if(/^https?:/.test(location.protocol)){
      localStorage.setItem('longway.prefs',JSON.stringify({quality:'high',muted:true}))
    }
  },{ipad:!CHROME,force:!!FORCE,old:!!OLD,noWorker:!!NO_WORKER})
  const start=new URL(URL_BASE)
  if(FORCE)start.searchParams.set('renderer','webgl2')
  const response=await page.goto(start.href,{waitUntil:'domcontentloaded'})
  assert.equal(response.status(),200)
  if(!FORCE)assert.ok(await page.evaluate(()=>!('gpu' in navigator)))
  await wait(()=>window.roadIntro||document.querySelector('#problem')?.textContent)
  await wait(()=>window.roadIntro?.ready||document.querySelector('#problem')?.textContent,null,150000)
  assert.equal(await page.locator('#problem').textContent(),'')
  assert.equal(await page.locator('.format select').count(),0)
  await tap('#intro-audio')
  if(WATCH){
    for(const t of [10,24,37,43,51,56]){
      await wait(t=>window.roadIntro.time>=t||window.endlessRoad?.started,t,100000)
      await snap('film-'+t)
      console.log('Intro',await page.evaluate(()=>window.roadIntro.time))
    }
  }else await tap('#intro-skip')
  await wait(()=>window.endlessRoad?.started&&endlessRoad.drive.state.speed>3,null,100000)
  await wait(()=>endlessRoad.sound.ctx?.state==='running')
  assert.equal(await page.evaluate(()=>endlessRoad.quality),'low')
  assert.equal(await page.evaluate(()=>endlessRoad.director.mode),WATCH?2:0)
  const first=await memory('entry')
  assert.ok(requests.some(url=>url.endsWith('/models/webgl/targa.glb')))
  assert.ok(!requests.some(url=>url.endsWith('/models/targa.glb')))
  await wait(s=>endlessRoad.drive.state.s>s+34,first.s)
  await snap('drive')
  if(!CHROME){
    const v=await page.evaluate(()=>endlessRoad.drive.state.speed)
    await page.mouse.move(451,821)
    await page.mouse.down()
    await page.mouse.move(519,946,{steps:10})
    await wait(v=>!endlessRoad.drive.state.cruise&&endlessRoad.drive.state.speed<v-.8,v)
    await page.mouse.up()
  }
  await page.keyboard.press('p')
  await wait(()=>endlessRoad.settled)
  await tap('#settings')
  await wait(()=>document.getElementById('quality-caption').textContent.includes('WebGL 2'))
  assert.equal(await page.locator('[data-quality]:visible').count(),0)
  await tap('#top')
  await tap('[data-colour="1"]')
  await wait(()=>endlessRoad.settled&&endlessRoad.drive.state.open&&endlessRoad.drive.state.color===1)
  assert.equal(await page.evaluate(()=>JSON.parse(localStorage['longway.prefs']).quality),'high')
  await snap('options')
  await tap('#close')
  await page.setViewportSize({width:size.height,height:size.width})
  await wait(()=>endlessRoad.settled&&endlessRoad.rt.profile.height>endlessRoad.rt.profile.width)
  await memory('portrait')
  await snap('portrait')
  await page.setViewportSize(size)
  await wait(()=>endlessRoad.settled&&endlessRoad.rt.profile.width>endlessRoad.rt.profile.height)
  for(let lap=0;lap<Number(LAPS);lap++){
    for(const [s,view] of [[240,1],[2803,3],[6340,1],[9740,6],[12142,2],[13942,4],
      [17676,3],[18904,1],[22580,5],[25238,3],[27100,1],[28260,2],[32397,1],[32401,0]]){
      await page.evaluate(async ([s,view])=>{
        endlessRoad.camera(view)
        await endlessRoad.seek(s)
      },[s+lap*32400,view])
      await wait(()=>endlessRoad.settled)
      await memory('lap'+lap+'-'+s)
      if(!lap){
        await wait(()=>Number(getComputedStyle(document.getElementById('road')).opacity)>.99)
        await snap('view-'+s)
      }
    }
  }
  await tap('#settings')
  await tap('#replay')
  await page.locator('#intro-skip').waitFor()
  await tap('#intro-skip')
  await wait(()=>endlessRoad.started&&endlessRoad.settled)
  await page.keyboard.press('p')
  await wait(()=>!endlessRoad.paused&&endlessRoad.drive.state.speed>5)
  await page.keyboard.press('p')
  await wait(()=>endlessRoad.paused)
  await page.keyboard.press('p')
  await wait(()=>!endlessRoad.paused)
  await memory('resume')
  assert.deepEqual(errors,[])
  assert.deepEqual(warnings.filter(s=>/WebGL|shader|INVALID_|not compiled|interrupted/.test(s)),[])
  console.log('Complete. Errors',errors.length,'Warnings',warnings.length,'Peak sampled bytes',Math.max(...samples.map(m=>m.total)))
}catch(e){
  console.log(await page.evaluate(()=>({text:document.body.innerText.slice(-500),problem:document.querySelector('#problem')?.textContent,
    time:window.roadIntro?.time,ready:window.roadIntro?.ready,started:window.endlessRoad?.started})).catch(()=>null))
  await snap('failed').catch(()=>{})
  throw e
}finally{
  await writeFile(OUT+'/check.json',JSON.stringify({requests,samples,errors,warnings},null,2))
  await browser.close()
}
