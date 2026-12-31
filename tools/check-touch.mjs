// Exercise the production build with a full-height 3× phone viewport.
// Use real touch taps in both engines and native touch drags in Chrome.
// Playwright WebKit exposes tap only, so use a captured pointer for drags.
import {chromium,webkit,devices} from 'playwright'
import {watchGPU} from './browser-checks.mjs'
import {mkdir,mkdtemp,rm} from 'node:fs/promises'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/touch',WEBKIT=''}=process.env
const name=WEBKIT?'webkit':'chrome'
const portrait={width:440,height:956},landscape={width:956,height:440}
await mkdir(OUT,{recursive:true})
// An ephemeral WebKit session can drop Cache Storage on navigation.
// Use an isolated profile to exercise a real restart with warm media.
const profile=await mkdtemp(resolve(OUT,'touch-profile-'))
let context
try{
  context=await (WEBKIT?webkit:chromium).launchPersistentContext(profile,{
    ...devices['iPhone 16 Pro Max'],viewport:portrait,
    ...(WEBKIT?{}:{channel:'chrome',args:['--mute-audio']})
  })
  const page=await context.newPage()
  await watchGPU(page)
  const errors=[],requests=[]
  page.setDefaultTimeout(20000)
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,320))})
  page.on('crash',()=>errors.push('Tab crashed'))
  page.on('pageerror',e=>errors.push(e.message))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  page.on('request',r=>{if(/\/(terrain|models|textures|sound)\//.test(r.url()))requests.push(r.url())})
  await page.addInitScript(()=>{
    if(!/^https?:/.test(location.protocol))return
    if(!localStorage.getItem('longway.prefs'))localStorage.setItem('longway.prefs',JSON.stringify({muted:true}))
  })
  const shot=tag=>page.screenshot({path:OUT+'/'+name+'-'+tag+'.jpg',quality:92,scale:'css'})
  const tap=selector=>page.locator(selector).tap()
  const wake=()=>page.touchscreen.tap(165,265)
  const ready=async()=>{
    await page.waitForFunction(()=>!document.querySelector('#loader')&&window.endlessRoad?.started||
      document.querySelector('#problem').textContent||document.querySelector('#recover').open,null,{timeout:180000})
    assert.equal(await page.locator('#problem').textContent(),'')
    assert.ok(await page.evaluate(()=>endlessRoad.started))
  }
  const verify=async quality=>{
    const edge={low:128,medium:192,high:256}[quality]
    await page.waitForFunction(edge=>endlessRoad.rt.world.cube.width===edge&&!endlessRoad.rt.world.needsProbe,edge)
    const metrics=await page.evaluate(()=>{
      const {rt,quality}=endlessRoad
      const {width,height,frame}=rt.profile
      const {cube,sun}=rt.world
      return {quality,width,height,frame,cube:cube.width,sun:sun.levels[0].node.value.image.width}
    })
    assert.equal(metrics.quality,quality)
    assert.equal(metrics.sun,{low:576,medium:1152,high:1536}[quality])
    assert.ok(metrics.width*metrics.height<=1450000)
    await page.waitForFunction(frame=>endlessRoad.rt.profile.frame>=frame+4,metrics.frame)
    console.log(name,JSON.stringify(metrics))
    return metrics.width*metrics.height
  }
  // The boot card hides the quality picker, and a fast connection can
  // finish loading before it fades. Keep one cold transfer in flight
  // until the player has actually selected High. Don't slow the retry.
  const car=Promise.withResolvers()
  await page.route(/\/models\/targa\.glb\b/,async route=>{
    await car.promise
    await route.continue()
  },{times:1})
  try{
    await page.goto(URL_BASE,{waitUntil:'domcontentloaded'})
    assert.equal(await page.title(),'Endless Road — Southern Alps')
    await page.locator('#ui').waitFor({state:'attached'})
    const format=page.locator('#screening .format select')
    assert.equal(await format.inputValue(),'low')
    await format.selectOption('high')
    car.resolve()
    assert.equal(await page.locator('#picture select').inputValue(),'high')
    await page.locator('#intro-skip').waitFor({state:'visible',timeout:180000})
    await tap('#intro-skip')
    await ready()
    assert.ok(requests.some(url=>url.includes('/terrain/mobile/ice.jpg')))
    assert.ok(!requests.some(url=>url.includes('/terrain/ice.jpg')))
    assert.equal(await page.locator('#ui h1').textContent(),'Endless Road')
    await page.locator('#touch-hint.show').waitFor()
    await shot('intro')
    const high=await verify('high')
    if(WEBKIT){
      await page.mouse.move(190,540)
      await page.mouse.down()
      await page.mouse.move(262,410)
    }else{
      const cdp=await page.context().newCDPSession(page)
      const touch=(type,x,y,look)=>cdp.send('Input.dispatchTouchEvent',{type,
        touchPoints:x?[{id:1,x,y},...look?[{id:2,x:look,y:220}]:[]]:[]})
      await touch('touchStart',190,540)
      await touch('touchMove',262,410)
      await page.waitForFunction(()=>endlessRoad.drive.state.steering>.2&&endlessRoad.drive.state.throttle>.25)
      await page.locator('#touch-point.show').waitFor()
      await page.locator('#touch-hint').waitFor({state:'hidden'})
      await shot('steer')
      await touch('touchMove',100,666)
      await page.waitForFunction(()=>endlessRoad.drive.state.steering<-.2&&endlessRoad.drive.state.brake>.25)
      await touch('touchStart',100,666,138)
      await touch('touchMove',100,666,277)
      await page.waitForFunction(()=>endlessRoad.director.look.yaw>1&&
        endlessRoad.drive.state.steering<-.2&&endlessRoad.drive.state.brake>.25)
      await shot('two-fingers')
      await touch('touchEnd')
    }
    if(WEBKIT){
      await page.waitForFunction(()=>endlessRoad.drive.state.steering>.2&&endlessRoad.drive.state.throttle>.25)
      await page.mouse.move(100,666)
      await page.waitForFunction(()=>endlessRoad.drive.state.steering<-.2&&endlessRoad.drive.state.brake>.25)
      await page.mouse.up()
    }
    await page.waitForFunction(()=>!endlessRoad.drive.inputsHeld&&endlessRoad.drive.state.cruise)
    await page.waitForFunction(()=>endlessRoad.director.look.yaw===0)
    await page.locator('#touch-hint').waitFor({state:'hidden'})
    await page.waitForFunction(()=>!document.querySelector('#ui').classList.contains('visible'))
    await wake()
    await tap('#guide')
    assert.equal(await page.locator('#panel h2').innerText(),'Touch controls')
    assert.ok(await page.locator('.touch-help').isVisible())
    assert.match(await page.locator('.touch-help').innerText(),/upper half/)
    await shot('help')
    await tap('#close')
    await tap('#pilot')
    await page.waitForFunction(()=>!endlessRoad.drive.state.assistance)
    await tap('#pilot')
    await page.waitForFunction(()=>endlessRoad.drive.state.cruise)
    await tap('#lens')
    await tap('[data-view="2"]')
    await page.waitForFunction(()=>endlessRoad.director.mode===2)
    await tap('#settings')
    const preset=async q=>{
      await tap('[data-quality="'+q+'"]')
      return verify(q)
    }
    const low=await preset('low'),medium=await preset('medium')
    assert.ok(low*1.35<medium&&medium*1.35<high)
    await preset('high')
    await preset('low')
    await preset('high')
    await tap('#close')
    await tap('#playing')
    await page.waitForFunction(()=>endlessRoad.paused)
    await tap('#settings')
    await tap('[data-quality="medium"]')
    await tap('[data-quality="low"]')
    await tap('[data-quality="high"]')
    await page.waitForFunction(()=>endlessRoad.settled&&endlessRoad.rt.world.cube.width===256)
    await tap('#close')
    await tap('#playing')
    await page.setViewportSize(landscape)
    await page.waitForFunction(()=>endlessRoad.rt.profile.width>endlessRoad.rt.profile.height)
    await verify('high')
    await shot('landscape')
    await page.setViewportSize(portrait)
    await page.waitForFunction(()=>endlessRoad.rt.profile.width<endlessRoad.rt.profile.height)
    await verify('high')
    const s=await page.evaluate(()=>{
      const {drive,rt}=endlessRoad
      rt.world.renderer.backend.device.destroy()
      return drive.state.s
    })
    await page.locator('#recover').waitFor({state:'visible'})
    await shot('recovery')
    requests.length=0
    await Promise.all([page.waitForURL('**/*quality=low*'),tap('#recover button')])
    assert.ok(Math.abs(+new URL(page.url()).searchParams.get('s')-s)<8)
    await ready()
    await verify('low')
    await page.waitForFunction(s=>endlessRoad.drive.state.s>s+30,s)
    assert.deepEqual(errors,[])
    assert.deepEqual(requests,[])
    console.log(name,'High, steering, acceleration, braking, cruise, help, camera, preset changes, pause and rotation passed.')
    console.log(name,'Resumed at',Math.round(s),'m after device loss,',requests.length,'new media requests. No console or page errors.')
    // Some WebKit hosts expose the API but cannot make an adapter.
    // Verify the player sees a reason and a retry before spending data.
    requests.length=0
    await page.addInitScript(()=>{
      if(navigator.gpu)Object.getPrototypeOf(navigator.gpu).requestAdapter=async()=>null
    })
    await page.goto(URL_BASE,{waitUntil:'domcontentloaded'})
    await page.locator('#retry').waitFor()
    assert.equal(await page.locator('#journal h2').textContent(),'Graphics unavailable')
    assert.match(await page.locator('#problem').textContent(),/adapter/i)
    assert.deepEqual(requests,[])
    assert.deepEqual(errors,[])
    console.log(name,'Unavailable adapter handled before scene downloads.')
  }catch(error){
    console.log(name,errors,await page.locator('body').innerText({timeout:2500}).catch(()=>''))
    await shot('error').catch(()=>{})
    throw error
  }finally{car.resolve()}
}finally{
  await context?.close()
  await rm(profile,{recursive:true,force:true})
}
