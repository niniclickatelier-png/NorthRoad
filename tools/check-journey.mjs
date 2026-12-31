// Visit the normal homepage and cross the boundaries between film, manual
// drive and Scenic Cruise. Read the state, but use only player controls to
// change it. The phone layout combines touch navigation with a keyboard.
import {chromium,webkit,devices} from 'playwright'
import {watchGPU,muteSpeakers} from './browser-checks.mjs'
import {mkdir,writeFile} from 'node:fs/promises'
import assert from 'node:assert/strict'

const {URL_BASE='http://127.0.0.1:4192/',WEBKIT,PHONE=WEBKIT,WISHES}=process.env
const paint=WISHES?3:1
const {OUT='.cache/journey/'+(WEBKIT?'webkit':'chrome')+(PHONE?'-touch':'-desktop')}=process.env
const watch=process.argv.includes('--watch')
await mkdir(OUT,{recursive:true})
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const p=await browser.newPage(PHONE?{...devices['iPhone 15'],viewport:{width:932,height:430},deviceScaleFactor:2}:{viewport:{width:1920,height:1080}})
  p.setDefaultTimeout(90000)
  await watchGPU(p)
  await muteSpeakers(p)
  const errors=[],warnings=[]
  p.on('crash',()=>errors.push('Tab crashed'))
  p.on('pageerror',e=>errors.push(e.message))
  p.on('console',m=>{
    if(m.type()==='error')errors.push(m.text().slice(0,400))
    if(m.type()==='warning')warnings.push(m.text().slice(0,400))
  })
  p.on('response',r=>{if(r.status()>=400)errors.push(r.url()+' '+r.status())})
  const until=(fn,arg,timeout=24000)=>p.waitForFunction(fn,arg,{timeout})
  const press=key=>p.keyboard.press(key)
  const tap=selector=>p.locator(selector)[PHONE?'tap':'click']()
  const subscribe=p.getByRole('link',{name:'Subscribe for updates',exact:true})
  const canSubscribe=()=>subscribe.evaluate(a=>{
    const r=a.getBoundingClientRect()
    return r.height>=44&&a.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
  })
  const view=async i=>{
    await tap('#lens')
    await tap('[data-view="'+i+'"]')
    await until(i=>endlessRoad.director.mode===i,i)
  }
  const snap=async id=>p.screenshot({path:OUT+'/'+id+'.jpg',quality:92})
  const summary=()=>p.evaluate(()=>{
    const g=endlessRoad,{drive:{state:v},rt:{world:{auto}},sound}=g
    return {s:v.s,offset:v.offset,gear:v.gear,cruise:v.cruise,open:v.open,paint:v.color,deck:auto.deck.visible,
      wishes:v.wishes,passengers:!!auto.companions?.root.visible,wishTime:v.wishTime,
      case:auto.bags.visible,selector:auto.dash.lever.ball.visible,lens:g.director.mode,quality:g.quality,
      retro:v.retro,tune:sound.title,muted:!sound.enabled,paused:g.paused}
  })
  try{
    const home=await p.goto(URL_BASE,{waitUntil:'domcontentloaded'})
    assert.equal(home.status(),200)
    await until(()=>window.roadIntro)
    const button=p.locator('#intro-audio')
    if(await button.getAttribute('aria-pressed')!=='true')await tap('#intro-audio')
    await until(()=>document.getElementById('intro-audio').getAttribute('aria-pressed')==='true')
    if(!watch)await tap('#intro-skip')
    await until(()=>window.endlessRoad?.started,undefined,220000)
    await until(()=>endlessRoad.sound.ctx?.state==='running'&&endlessRoad.drive.state.gear>=1)
    const initial=await summary()
    console.log('Entry',initial.lens,initial.s,initial.gear,initial.tune)
    assert.equal(initial.lens,watch?2:0)
    assert.ok(initial.offset>1&&initial.cruise&&!initial.muted&&initial.tune==='First Light')
    await press('p')
    await until(()=>endlessRoad.settled)
    if(!watch)await view(2)
    await tap('#settings')
    assert.ok(await subscribe.isVisible())
    assert.equal(await subscribe.getAttribute('href'),'https://x.com/NekDenis')
    assert.equal(await subscribe.getAttribute('target'),'_blank')
    assert.match(await subscribe.getAttribute('rel'),/noopener/)
    assert.ok(await canSubscribe())
    await tap('#top')
    if(WISHES)await tap('#wishes')
    await tap('[data-colour="'+paint+'"]')
    await tap('[data-quality="medium"]')
    await tap('#about summary')
    assert.match(await p.locator('#about').innerText(),/fan-made, non-commercial/)
    assert.ok(await canSubscribe())
    await until(()=>endlessRoad.quality==='medium'&&endlessRoad.settled&&endlessRoad.rt.world.auto.deck.visible)
    await snap('options')
    await tap('#close')
    await press('p')
    await until(()=>!endlessRoad.paused&&endlessRoad.drive.state.speed>=4&&endlessRoad.drive.state.shift===1)
    // A neutral gate followed by second leaves the cruise controller
    // and exposes the new transmission to the replay path.
    await press('0')
    await until(()=>endlessRoad.drive.state.shift===1&&endlessRoad.drive.state.gear===0)
    await press('2')
    await until(()=>endlessRoad.drive.state.shift>.24&&endlessRoad.drive.state.shift<.8)
    await snap('gate')
    await until(()=>endlessRoad.drive.state.shift===1&&endlessRoad.drive.state.gear===2)
    await press('p')
    await until(()=>endlessRoad.settled)
    await press('Shift+n')
    await until(()=>endlessRoad.sound.title==='Afterglow')
    await press('n')
    await until(()=>endlessRoad.settled&&endlessRoad.drive.state.retro)
    // Check all state together. The replay uses a different body finish,
    // luggage setup, camera, gearbox and radio from this paused view.
    const held=await summary()
    console.log('Before replay',held)
    assert.ok(!held.cruise&&held.open&&held.deck&&!held.case&&held.gear===2&&held.paint===paint&&held.selector&&held.lens===2)
    assert.equal(held.wishes,!!WISHES)
    assert.equal(held.passengers,!!WISHES)
    assert.ok(held.retro&&held.quality==='medium'&&!held.muted)
    await snap('retro')
    await tap('#settings')
    await tap('#replay')
    await p.locator('#intro-skip').waitFor({state:'visible'})
    await tap('#intro-skip')
    await until(()=>endlessRoad.started&&endlessRoad.paused&&endlessRoad.settled,undefined,70000)
    const restored=await summary()
    assert.deepEqual(restored,held)
    await press('n')
    await until(()=>endlessRoad.settled&&!endlessRoad.drive.state.retro)
    await press('r')
    await view(6)
    await press('p')
    await until(s=>endlessRoad.drive.state.s>s+28&&endlessRoad.drive.state.cruise,held.s)
    await snap('drone')
    const final=await summary()
    console.log('Restored gear, camera, roof, paint, position, radio. Drone',final.s,final.lens,final.tune)
    assert.ok(final.open&&final.paint===paint&&final.gear>0&&final.deck&&!final.muted&&final.cruise&&final.offset>1&&final.lens===6)
    assert.equal(final.passengers,!!WISHES)
    if(WISHES)assert.ok(final.wishTime>held.wishTime)
    assert.equal(await p.locator('#problem').textContent(),'')
    await writeFile(OUT+'/journey.json',JSON.stringify({initial,held,restored,final,warnings,errors},null,2))
    assert.deepEqual(errors,[])
    assert.ok(!warnings.some(s=>/validation|webgpu|lost|unavailable|unhandled|interrupt/i.test(s)),warnings.join(' '))
    console.log('Journey passed with',warnings.length,'warnings and',errors.length,'errors')
  }catch(e){
    await snap('failure').catch(()=>{})
    console.log(await summary().catch(()=>null),warnings.slice(0,4),errors.slice(0,4))
    throw e
  }
}finally{await browser.close()}
