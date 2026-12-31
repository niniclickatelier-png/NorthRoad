// Exercise the game and actual presentation loop. This intentionally
// uses the page controls, including jumps during a still exposure.
import {chromium} from 'playwright'
import assert from 'node:assert/strict'
import {mkdir} from 'node:fs/promises'
import {LENGTH,chapters} from '../src/route.js'
import {gripLimit,wheelAngle} from '../src/steering.js'

const {W=1920,URL_BASE='http://localhost:4178/',OUT='.cache/controls'}=process.env
const width=Number(W),height=Math.round(width*9/16)
await mkdir(OUT,{recursive:true})
const browser=await chromium.launch({channel:'chrome',args:['--mute-audio']})
try{
  const page=await browser.newPage({viewport:{width,height}})
  const errors=[]
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,550))})
  page.on('pageerror',e=>errors.push(e.stack))
  page.setDefaultTimeout(150000)
  await page.routeWebSocket(/./,()=>{})
  const start=LENGTH+1815
  const state=()=>page.evaluate(()=>{
    const {drive,director,rt,paused,quality,settled}=longway
    const {s,speed,offset,wheel,cruise,assistance,open,color}=drive.state
    const {frame,scale}=rt.profile
    const tyres=rt.world.auto.wheels.map(({steering,front})=>[front,steering.position.x,steering.rotation.y])
    return {s,speed,offset,wheel,cruise,assistance,open,color,frame,scale,view:director.mode,paused,quality,settled,tyres}
  })
  const shot=name=>page.screenshot({path:OUT+'/'+name+'.png',animations:'disabled'})
  const press=key=>page.keyboard.press(key)
  const expectView=async (index,label)=>{
    assert.equal(await page.locator('#lens span').textContent(),label)
    assert.equal(await page.locator('#views [aria-pressed=true]').getAttribute('data-view'),String(index))
  }
  const settle=async name=>{
    await page.waitForFunction(()=>longway.settled||document.querySelector('#problem').textContent)
    const before=await state()
    assert.ok(before.settled)
    assert.equal(before.scale,1)
    await shot(name)
    const after=await state()
    assert.equal(after.frame,before.frame,'a finished still must stop rendering')
    assert.equal(after.s,before.s)
    console.log(name,after.frame,after.s,after.view,after.quality)
    return after
  }
  try{
    await page.goto(URL_BASE+'?view=1&quality=high&paused&s='+start)
    await page.waitForFunction(()=>window.ready!==undefined)
    await page.evaluate(()=>window.ready)
    assert.equal((await settle('chase')).s,start)
    await press('c')
    const cockpit=await settle('driver')
    assert.equal(cockpit.view,2)
    assert.equal(cockpit.s,start)
    await press('r')
    await press('g')
    await page.locator('#settings').click()
    await page.locator('[data-colour="1"]').click()
    await page.locator('[data-quality="low"]').click()
    await press('Escape')
    const tinted=await settle('open')
    assert.ok(tinted.open&&tinted.color===1&&!tinted.assistance)
    assert.equal(tinted.quality,'low')
    await page.locator('[data-chapter="1"]').click()
    await page.waitForFunction(s=>longway.drive.state.s===s,LENGTH+chapters[1].start)
    const lake=await settle('lake')
    assert.ok(!lake.assistance&&!lake.cruise)
    assert.equal(lake.speed,cockpit.speed)
    const rail=await page.locator('#track').boundingBox()
    await page.mouse.move(rail.x+rail.width*.2,rail.y+rail.height*.5)
    await page.mouse.down()
    await page.mouse.move(rail.x+rail.width*.23,rail.y+rail.height*.5,{steps:6})
    await page.mouse.up()
    await page.waitForFunction(s=>Math.abs(longway.drive.state.s-s)<50,1.23*LENGTH)
    const shore=await settle('shore')
    assert.ok(!shore.assistance&&shore.s>LENGTH)
    await press(']')
    await page.waitForFunction(s=>longway.drive.state.s===s,LENGTH+chapters[2].start)
    await press('c')
    await press('c')
    await press('g')
    const switched=await settle('pass')
    assert.ok(switched.view===4&&!switched.open&&!switched.assistance)
    await page.keyboard.down('d')
    await page.waitForFunction(()=>!longway.paused&&longway.drive.state.wheel<-.14)
    const turning=await state()
    assert.ok(Math.abs(turning.wheel)<=gripLimit)
    await press('p')
    await page.keyboard.up('d')
    const stop=await settle('turn')
    for(const [front,x,yaw] of stop.tyres){
      // Node and the browser can round trigonometric functions differently.
      assert.ok(Math.abs(yaw-(front?wheelAngle(stop.wheel,x):0))<1e-12)
    }
    // Start a fresh exposure, then interrupt it after its first sample.
    await press('c')
    await expectView(6,'Drone')
    await press('c')
    await expectView(1,'Chase')
    await press('c')
    await expectView(2,'Driver')
    await page.locator('#lens').click()
    await shot('manual-views')
    const manual=await state()
    await page.locator('[data-view="5"]').click()
    await expectView(1,'Chase')
    assert.equal(await page.locator('[data-view="5"] small').textContent(),'Next cruise')
    await page.waitForFunction(previous=>longway.rt.profile.frame>previous,manual.frame)
    await press('Space')
    await page.waitForFunction(s=>!longway.paused&&longway.drive.state.s>s+2,stop.s)
    const rolling=await state()
    assert.equal(rolling.view,5)
    assert.ok(!rolling.settled&&!rolling.cruise)
    await shot('moving')
    await press('r')
    await expectView(5,'Portrait')
    await press('p')
    const portrait=await settle('portrait')
    assert.ok(portrait.cruise&&portrait.assistance)
    await page.setViewportSize({width:1080,height:760})
    await page.waitForFunction(()=>longway.rt.profile.width===1080&&longway.rt.profile.height===760)
    const resize=await settle('resized')
    assert.equal(resize.s,portrait.s)
    assert.equal(errors.length,0,errors[0])
  }catch(e){
    if(errors.length)console.error(errors[0])
    await shot('failure').catch(()=>{})
    throw e
  }
}finally{await browser.close()}
