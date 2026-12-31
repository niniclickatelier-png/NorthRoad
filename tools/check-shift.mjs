// A real WebGPU drive. The device runs the production graph, including
// the loading-radio handoff. Mute only the final speaker output.
import {chromium,webkit} from 'playwright'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'

const {URL_BASE='http://127.0.0.1:4217/',OUT='.cache/shift',TOUCH='',WEBKIT}=process.env
const mobile=!!TOUCH
await mkdir(OUT,{recursive:true})
const browser=WEBKIT?await webkit.launch():await chromium.launch({channel:'chrome',args:['--mute-audio','--autoplay-policy=no-user-gesture-required']})
try{
  const viewport=mobile?{width:390,height:844}:{width:1440,height:900}
  const page=await browser.newPage({viewport,hasTouch:mobile,isMobile:mobile,deviceScaleFactor:mobile?2:1,
    reducedMotion:mobile?'reduce':'no-preference'})
  const errors=[]
  await watchGPU(page)
  page.on('console',m=>{if(m.type()==='error'||m.text().includes('Sound unavailable'))errors.push(m.text())})
  page.on('pageerror',e=>errors.push(e.stack))
  await page.routeWebSocket(/./,()=>{})
  page.setDefaultTimeout(180000)
  if(WEBKIT)await muteSpeakers(page,true)
  await page.addInitScript(()=>{
    const starts=window.starts=[]
    const start=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      starts.push([this.loop,this.buffer?.duration,this.context.currentTime])
      return start.apply(this,args)
    }
  })
  const screen=name=>page.screenshot({path:OUT+'/'+name+'.jpg',quality:92})
  const press=key=>page.keyboard.press(key)
  const wait=predicate=>page.waitForFunction(predicate,undefined,{timeout:16000})
  const click=id=>mobile?page.locator('#'+id).tap():page.locator('#'+id).click()
  // Chrome can hold two independent fingers. Playwright WebKit supports
  // taps, so hold the accelerator key while tapping a shift there.
  const cdp=mobile&&!WEBKIT&&await page.context().newCDPSession(page)
  const finger={x:103,y:458,id:1}
  const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints})
  try{
    await page.goto(URL_BASE+'?view=2&quality=low',{waitUntil:'domcontentloaded'})
    if(WEBKIT)await click('listen')
    await page.waitForFunction(()=>window.longway?.started)
    const launch=await page.evaluate(async()=>{
      const {sound,drive}=longway
      await sound.ready
      const meter=window.meter=sound.ctx.createAnalyser()
      meter.fftSize=2048
      sound.master.connect(meter)
      window.sampling=[]
      const b=new Float32Array(meter.fftSize)
      window.sampleTimer=setInterval(()=>{
        if(longway.paused||drive.state.ignition<.2)return
        meter.getFloatTimeDomainData(b)
        let peak=0
        for(const n of b)peak=Math.max(peak,Math.abs(n))
        const {gear,rpm,shift,clutch,shake,kick}=drive.state
        sampling.push({gear,rpm,shift,clutch,shake,kick,peak})
      },24)
      const {car,dash,occupant}=longway.rt.world.auto
      return {age:drive.state.ignition,speed:drive.state.speed,ctx:sound.ctx.state,shake:drive.state.shake,
        direct:typeof drive.select==='function',joints:occupant.jacket.geometry.userData.armPose.length,
        lever:dash.lever.ball.visible&&!car.getObjectByName('shell_wood')?.visible}
    })
    console.log('Ignition',launch)
    assert.ok(launch.age<4.6&&launch.speed===0)
    assert.equal(launch.ctx,'running')
    assert.equal(launch.shake,+!mobile)
    assert.ok(launch.direct&&launch.lever&&launch.joints===7)
    await press('j')
    await click('pilot')
    await screen('manual')
    await wait(()=>longway.drive.state.ignition===4.6)
    await screen('idle')
    assert.equal(await page.locator('#gear').textContent(),'N')
    if(mobile)await click('higher')
    else await press('e')
    await wait(()=>longway.drive.state.shift>.31&&longway.drive.state.shift<.68)
    await screen('gate')
    await wait(()=>longway.drive.state.gear===1&&longway.drive.state.shift===1)
    await screen('first')
    if(cdp){
      await touch('touchStart',{...finger,y:606})
      await touch('touchMove',finger)
    }else await page.keyboard.down('w')
    await wait(()=>longway.drive.state.rpm>3250)
    if(cdp){
      const {x,y,width,height}=await page.locator('#higher').boundingBox()
      const thumb={x:x+width/2,y:y+height/2,id:2}
      await touch('touchStart',finger,thumb)
      await touch('touchEnd',thumb)
    }else if(mobile)await click('higher')
    else await press('e')
    await wait(()=>longway.drive.state.shift>.32&&longway.drive.state.shift<.66)
    await screen('second')
    await wait(()=>longway.drive.state.gear===2&&longway.drive.state.shift===1)
    if(mobile){
      assert.ok(await page.evaluate(()=>longway.drive.state.throttle>.9))
      if(cdp)await touch('touchEnd')
      else await page.keyboard.up('w')
    }else{
      await page.keyboard.up('w')
      await page.keyboard.down('x')
      await wait(()=>longway.drive.state.pedal>.8&&longway.drive.state.clutch<.2)
      await page.keyboard.up('x')
    }
    await wait(()=>longway.drive.state.rpm<2400)
    if(mobile)await click('lower')
    else await press('q')
    await wait(()=>longway.drive.state.gear===1&&longway.drive.state.shift===1)
    if(mobile){
      for(let gear=2;gear<=5;gear++){
        await click('higher')
        await page.waitForFunction(g=>longway.drive.state.gear===g&&longway.drive.state.shift===1,gear,{timeout:12000})
      }
      await screen('fifth')
      assert.ok(await page.locator('#higher').isDisabled())
    }else{
      // Exercise the standard gamepad mapping without a USB device.
      // Hold up through the end of the shift to test edge triggering.
      await page.evaluate(()=>{
        const buttons=window.buttons=Array.from({length:16},()=>({value:0}))
        Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[{connected:true,axes:[0],buttons}]})
        buttons[12].value=buttons[1].value=1
      })
      await wait(()=>longway.drive.state.gear===2&&longway.drive.state.shift===1)
      await page.waitForTimeout(210)
      assert.ok(await page.evaluate(()=>longway.drive.state.shift===1&&longway.drive.state.clutch<.01))
      await page.evaluate(()=>{buttons[12].value=buttons[1].value=0;buttons[13].value=1})
      await wait(()=>longway.drive.state.gear===1&&longway.drive.state.shift===1)
      await page.evaluate(()=>{delete navigator.getGamepads})
      // Select a slot directly. Third to first must be one throw
      // across the neutral rail, without pausing in second.
      await press('0')
      await wait(()=>longway.drive.state.gear===0&&longway.drive.state.shift===1)
      await press('3')
      await wait(()=>longway.drive.state.gear===3&&longway.drive.state.shift===1)
      await press('Numpad1')
      await wait(()=>longway.drive.state.gear===1&&longway.drive.state.shift===1)
      assert.equal(await page.evaluate(()=>longway.drive.state.shiftFrom),3)
    }
    await press('r')
    await wait(()=>longway.drive.state.cruise)
    await press('c')
    await press('c')
    await press('c')
    await screen('exterior')
    await press('p')
    await wait(()=>longway.settled&&longway.sound.ctx.state==='suspended')
    const stats=await page.evaluate(()=>{
      clearInterval(sampleTimer)
      return {starters:starts.filter(([loop,s])=>!loop&&Math.abs(s-4.6)<.001).length,
        hits:starts.filter(([loop,s])=>!loop&&s<.6).length,
        peak:Math.max(...sampling.map(x=>x.peak)),cut:sampling.some(x=>x.shift>.4&&x.shift<.59&&x.clutch<.01),
        kick:Math.max(...sampling.map(x=>Math.abs(x.kick))),
        silent:sampling.filter(x=>x.peak<.00001).length,samples:sampling.length}
    })
    console.log('Real-time Web Audio and transmission',stats)
    assert.equal(stats.starters,1)
    assert.ok(stats.hits>=10&&stats.peak>.01&&stats.peak<1&&stats.cut)
    assert.equal(stats.silent,0)
    assert.ok(mobile?stats.kick===0:stats.kick>.1)
    assert.deepEqual(errors,[])
  }catch(error){
    console.error(errors,await page.evaluate(()=>window.longway?.drive.state))
    await screen('failure').catch(()=>{})
    throw error
  }
}finally{await browser.close()}
