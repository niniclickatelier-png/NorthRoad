// Exercise the interactive entry point, including its real adaptive budget.
// WEBKIT selects the engine. PHONE selects mobile gestures and GPU budgets.
// By default WebKit uses an iPhone viewport and Chrome uses desktop.
import assert from 'node:assert/strict'
import {mkdir,writeFile} from 'node:fs/promises'
import {chromium,webkit,devices} from 'playwright'
import {watchGPU} from './browser-checks.mjs'
import {pixels} from '../src/cadence.js'
import {picture} from '../src/picture.js'

const {URL_BASE='http://127.0.0.1:4192/',OUT='.cache/camera',WEBKIT,PHONE=WEBKIT}=process.env
const engine=WEBKIT?'webkit':'chrome'
const viewport=PHONE?{width:844,height:390}:{width:1280,height:720}
const {width:w,height:h}=viewport
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  await mkdir(OUT,{recursive:true})
  const page=await browser.newPage({...PHONE&&devices['iPhone 16 Pro Max'],viewport})
  await watchGPU(page)
  const errors=[],tiers=[]
  page.on('pageerror',e=>errors.push(e.message))
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,520))})
  page.on('crash',()=>errors.push('Tab crashed'))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  page.setDefaultTimeout(25000)
  await page.addInitScript(()=>localStorage.setItem('longway.prefs',JSON.stringify({muted:true})))
  const shot=name=>page.screenshot({path:OUT+'/'+engine+'-'+name+'.jpg',quality:94,scale:'css'})
  const click=selector=>page.locator(selector)[PHONE?'tap':'click']()
  const wake=()=>PHONE?page.touchscreen.tap(119,126):page.mouse.move(318,210)
  const frames=async n=>{
    const next=await page.evaluate(n=>endlessRoad.rt.profile.frame+n,n)
    await page.waitForFunction(n=>endlessRoad.rt.profile.frame>=n,next)
    assert.deepEqual(errors,[])
  }
  const roof=async open=>{
    await click('#top')
    await page.waitForFunction(open=>endlessRoad.drive.state.open===open,open)
    await frames(3)
    assert.deepEqual(await page.evaluate(()=>{
      const {deck,rack,bags,panel}=endlessRoad.rt.world.auto
      return [endlessRoad.drive.state.open,deck.visible,rack.visible,bags.visible,panel.visible]
    }),[open,open,!open,!open,!open])
  }
  const view=async i=>{
    await wake()
    await click('#lens')
    if(i===6){
      await frames(7)
      assert.ok(await page.locator('#views').evaluate(e=>e.scrollHeight<=e.clientHeight+1))
      await shot('views')
    }
    await click('[data-view="'+i+'"]')
    await frames(4)
    assert.equal(await page.evaluate(()=>endlessRoad.director.mode),i)
  }
  // Playwright WebKit supports native taps and captured pointer drags.
  // The separate touch check also runs multi-pointer events via CDP.
  const look=async (name,direction)=>{
    const x=w*(direction>0?.29:.68),y=h*.36
    await page.mouse.move(x,y)
    await page.mouse.down()
    await page.mouse.move(x+direction*w*.256,y-h*.048,{steps:10})
    await page.waitForFunction(sign=>endlessRoad.director.look.yaw*sign>1.42,direction)
    await frames(4)
    assert.ok(await page.evaluate(()=>endlessRoad.drive.state.cruise&&!endlessRoad.drive.inputsHeld))
    await shot(name)
    await page.mouse.up()
    await page.waitForFunction(()=>endlessRoad.director.look.yaw===0)
    assert.ok(await page.evaluate(()=>endlessRoad.drive.state.cruise))
  }
  try{
    await page.goto(URL_BASE+'?view=1&quality=medium&s=210',{waitUntil:'domcontentloaded'})
    await page.waitForFunction(()=>window.endlessRoad?.started||document.querySelector('#problem')?.textContent||
      document.querySelector('#recover')?.open,null,{timeout:180000})
    assert.equal(await page.locator('#problem').textContent(),'')
    await frames(6)
    await page.locator('#loader').waitFor({state:'detached'})
    assert.ok(await page.evaluate(()=>endlessRoad.drive.state.offset>1.2))
    await shot('chase')
    await wake()
    await click('#settings')
    await roof(true)
    await roof(false)
    await roof(true)
    await click('#about summary')
    await frames(5)
    assert.match(await page.locator('#about').innerText(),/fan-made, non-commercial.*no affiliation, sponsorship, or business relationship with Porsche AG/s)
    await shot('about')
    await click('#about summary')
    for(const quality of ['low','medium','high']){
      await click('[data-quality="'+quality+'"]')
      const dpr=await page.evaluate(()=>devicePixelRatio)
      const {width,height,scale}=pixels(w,h,dpr,quality,!!PHONE)
      const {cube}=picture(quality,!!PHONE)
      await page.waitForFunction(cube=>endlessRoad.rt.world.cube.width===cube&&!endlessRoad.rt.world.needsProbe,cube)
      await frames(3)
      const record=await page.evaluate(()=>{
        const {rt,quality}=endlessRoad
        const {width,height,w,h,frame,scale}=rt.profile
        return {quality,width,height,w,h,frame,scale,cube:rt.world.cube.width}
      })
      assert.equal(record.quality,quality)
      assert.equal(record.width,width)
      assert.equal(record.height,height)
      assert.ok(record.scale<=scale+.001)
      assert.ok((await page.locator('#quality-caption').innerText()).length>10)
      console.log(engine,record.quality,'display',width,height,'draw',record.w,record.h,'cap',scale.toFixed(3))
      tiers.push(record)
      await shot(quality)
    }
    for(const [i,tier] of tiers.entries())if(i>0){
      assert.ok(tier.cube>tiers[i-1].cube)
      if(PHONE)assert.ok(tier.width>tiers[i-1].width)
    }
    await writeFile(OUT+'/'+engine+'.json',JSON.stringify(tiers,null,2))
    await click('#close')
    await look('orbit',-1)
    await shot('recentered')
    await view(2)
    await look('driver',1)
    await shot('mirror')
    await view(6)
    await shot('drone')
    await look('sweep',-1)
    if(PHONE){
      await page.setViewportSize({width:390,height:844})
      await page.waitForFunction(()=>endlessRoad.rt.profile.width<endlessRoad.rt.profile.height)
      await frames(7)
      await shot('vertical')
    }else{
      await view(1)
      await page.keyboard.down('Shift')
      await page.mouse.move(356,372)
      await page.mouse.down()
      await page.mouse.move(456,250)
      await page.waitForFunction(()=>endlessRoad.drive.state.steering>.1&&endlessRoad.drive.state.throttle>.25)
      await page.mouse.up()
      await page.keyboard.up('Shift')
      await page.waitForFunction(()=>endlessRoad.drive.state.cruise)
      await page.keyboard.press('p')
      await page.waitForFunction(()=>endlessRoad.settled)
      await page.mouse.move(420,330)
      await page.mouse.down()
      await page.mouse.move(602,308)
      await page.mouse.up()
      await page.waitForFunction(()=>endlessRoad.settled&&endlessRoad.director.look.yaw>.7)
      await page.keyboard.press('Escape')
      await page.waitForFunction(()=>endlessRoad.settled&&endlessRoad.director.look.yaw===0)
      await page.keyboard.press('p')
      await frames(7)
    }
    assert.deepEqual(errors,[])
    console.log(engine,'right lane, roof assemblies, about, presets, orbit, driver, drone and recenter passed without errors')
  }catch(e){
    if(errors.length)console.error(errors[0])
    await shot('failure').catch(()=>{})
    throw e
  }
}finally{await browser.close()}
