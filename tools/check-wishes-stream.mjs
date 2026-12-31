// An opted-in return visit on a cold cache. Keep both model requests
// pending through Skip and the first stretch of road, then cancel the
// transfer, simulate a damaged download and retry in the same drive.
import {chromium,devices,webkit} from 'playwright'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/wishes-stream',WEBKIT,PHONE=WEBKIT}=process.env
await mkdir(OUT,{recursive:true})
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
const holding=Promise.withResolvers()
try{
  const page=await browser.newPage(PHONE?{...devices['iPhone 15'],viewport:{width:844,height:390}}:
    {viewport:{width:1280,height:720}})
  page.setDefaultTimeout(90000)
  const errors=[],requests=[],warnings=[],navigations=[]
  const models=/\/models\/(?:mobile\/)?(?:sofia|labradoodle)\.glb\b/
  const bark=/\/sound\/bark\.mp3\b/
  const module=/\/(?:assets\/(?:passengers-|portrait\.worker-)|src\/wishes\/)/
  page.on('crash',()=>errors.push('Tab crashed'))
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{
    if(m.type()==='error')errors.push(m.text().slice(0,420))
    if(m.type()==='warning')warnings.push(m.text().slice(0,420))
  })
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  page.on('request',r=>{
    if(r.isNavigationRequest())navigations.push(r.url())
    if([models,bark,module].some(re=>re.test(r.url())))requests.push(r.url())
  })
  await watchGPU(page)
  await muteSpeakers(page)
  await page.addInitScript(()=>{
    localStorage.setItem('longway.prefs',JSON.stringify({wishes:true,ordinaryColor:1,color:3,muted:true}))
    window.pickup={aborted:0,shadows:0}
    const open=XMLHttpRequest.prototype.open
    XMLHttpRequest.prototype.open=function(method,url,...rest){
      if(/\/(sofia|labradoodle)\.glb\b/.test(url))this.addEventListener('abort',()=>pickup.aborted++)
      return open.call(this,method,url,...rest)
    }
    const create=GPUDevice.prototype.createRenderPipeline
    GPUDevice.prototype.createRenderPipeline=function(descriptor){
      if(descriptor.label==='Sun / passengers')pickup.shadows++
      return create.call(this,descriptor)
    }
  })
  let phase='hold'
  await page.route(models,async route=>{
    if(phase==='hold'){
      await holding.promise
      return route.abort().catch(()=>{})
    }
    if(phase==='broken')return route.fulfill({status:200,contentType:'model/gltf-binary',body:'truncated'}).catch(()=>{})
    await route.continue()
  })
  const wait=(fn,arg)=>page.waitForFunction(fn,arg)
  const read=fn=>page.evaluate(fn)
  const toggle=()=>read(()=>endlessRoad.action('wishes'))
  const shot=name=>page.screenshot({path:OUT+'/'+name+'.jpg',scale:'css',quality:91})
  try{
    await page.goto(new URL('?intro=1&quality=low&s=210',URL_BASE).href,{waitUntil:'domcontentloaded'})
    await wait(()=>window.roadIntro?.ready||document.querySelector('#problem').textContent)
    assert.equal(await page.locator('#percent').textContent(),'100%')
    assert.deepEqual(requests,[],'The intro pulled optional models, code or audio')
    assert.equal(await read(()=>pickup.shadows),0)
    await page.locator('#intro-skip')[PHONE?'tap':'click']()
    await wait(()=>window.endlessRoad?.started)
    const first=await read(()=>endlessRoad.drive.state.s)
    await wait(s=>endlessRoad.drive.state.s>s+32,first)
    assert.equal(requests.filter(url=>models.test(url)).length,2)
    assert.equal(requests.filter(url=>bark.test(url)).length,0)
    assert.deepEqual(await read(()=>{
      const {drive:{state:v},rt:{world:{auto}},sound}=endlessRoad
      return [v.wishes,v.color,v.boarding,v.wishTime,!!auto.companions,!!sound.bark,pickup.shadows]
    }),[true,3,true,0,false,false,0])
    await shot('driving-during-download')
    console.log('No optional requests through 100%. Drove over 32 metres with both GLBs held.')
    await toggle()
    assert.deepEqual(await read(()=>[pickup.aborted,endlessRoad.drive.state.color]),[2,1])
    holding.resolve()
    phase='broken'
    await toggle()
    await wait(()=>!endlessRoad.drive.state.wishes)
    assert.ok(warnings.some(m=>m.includes('Could not load the passengers')))
    assert.deepEqual(await read(()=>{
      const v=endlessRoad.drive.state,p=JSON.parse(localStorage.getItem('longway.prefs'))
      return [v.boarding,v.color,p.wishes,p.color,!!endlessRoad.rt.world.auto.companions]
    }),[false,1,false,1,false])
    phase='retry'
    await read(()=>{
      const g=endlessRoad
      g.action('wishes')
      g.action('paint',3)
      g.action('KeyG')
      g.camera(2)
      g.preset('medium')
    })
    await wait(()=>endlessRoad.drive.state.wishTime>.5&&endlessRoad.rt.world.auto.deck.visible)
    await page.keyboard.press('p')
    await wait(()=>endlessRoad.settled)
    const seated=await read(()=>{
      const {rt:{world:{auto}},drive:{state:v},quality}=endlessRoad
      return {color:v.color,quality,open:v.open,pair:auto.companions.root.visible,
        groups:auto.body.children.filter(o=>o===auto.companions.root).length,shadows:pickup.shadows}
    })
    assert.deepEqual(seated,{color:3,quality:'medium',open:true,pair:true,groups:1,shadows:1})
    assert.equal(requests.filter(url=>bark.test(url)).length,0)
    await shot('retry')
    const before=requests.length
    await toggle()
    await wait(()=>endlessRoad.settled)
    assert.equal(await read(()=>endlessRoad.rt.world.auto.companions.root.visible),false)
    await toggle()
    await wait(()=>endlessRoad.settled)
    assert.equal(await read(()=>endlessRoad.rt.world.auto.companions.root.visible),true)
    assert.equal(requests.length,before)
    assert.equal(navigations.length,1)
    assert.equal(await page.locator('#problem').textContent(),'')
    assert.deepEqual(errors,[])
    assert.deepEqual(warnings.filter(m=>!m.includes('Could not load the passengers')),[])
    await writeFile(OUT+'/stream.json',JSON.stringify({requests,navigations,errors,warnings,seated},null,2))
    console.log('Cancelled both requests. Recovered from a truncated GLB. Reused one pair.',browser.version(),seated)
  }catch(e){
    console.log({phase,requests,errors,warnings})
    await shot('failure').catch(()=>{})
    throw e
  }
}finally{
  holding.resolve()
  await browser.close()
}
