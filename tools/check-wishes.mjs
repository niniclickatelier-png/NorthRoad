// Run against the local preview. Use the actual HUD switches and drag
// gestures. Match the paint photos using the game's still renderer.
import {chromium,devices,webkit} from 'playwright'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'
import {swatches} from '../src/paint.js'

const {URL_BASE='http://127.0.0.1:4192/',OUT='recordings/daughter-wishes',WEBKIT,PHONE=WEBKIT,NATIVE}=process.env
const portrait={width:390,height:844}
const url=URL_BASE+'?intro=0&view=5&paused&s=210&quality='+(PHONE?(WEBKIT?'low':'medium'):'high')
const name="Denis's Daughter's Wishes"
const errors=[],requests=[]
await mkdir(OUT,{recursive:true})
const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
const page=await browser.newPage(PHONE?
  {...devices['iPhone 15'],viewport:portrait,deviceScaleFactor:2}:
  {viewport:{width:1920,height:1080}})
page.setDefaultTimeout(180000)
page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)})
page.on('crash',()=>errors.push('Tab crashed'))
page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
page.on('request',r=>requests.push(r.url()))
page.on('console',m=>{
  if(m.type()==='error'||/WebGPU Validation|Sound unavailable/.test(m.text()))errors.push(m.text().slice(0,520))
})
await watchGPU(page)
await muteSpeakers(page)
await page.addInitScript(native=>{
  if(!localStorage.getItem('longway.prefs'))localStorage.setItem('longway.prefs',JSON.stringify({muted:true}))
  window.portraits={started:0,decoded:0}
  window.Worker=class extends Worker{
    constructor(url,...options){
      const portrait=/\/portrait\.worker[.-]/.test(url)
      if(portrait&&native)throw new DOMException('No bitmap transfers','NotSupportedError')
      super(url,...options)
      if(portrait){
        portraits.started++
        this.addEventListener('message',e=>{if(e.data.bitmap)portraits.decoded++})
      }
    }
  }
  // Observe the real buffer, stereo pan and Road bus. Mute only the
  // speakers so this also exercises decoding, engine and radio playback.
  window.woofs={starts:[],stops:[]}
  const routes=new WeakMap(),barks=new WeakSet()
  const connect=AudioNode.prototype.connect
  AudioNode.prototype.connect=function(...args){
    // The master later branches off to a clock with no audio outputs.
    // Follow its first connection through the fader to the limiter.
    if(!routes.has(this))routes.set(this,args[0])
    return connect.apply(this,args)
  }
  const {start,stop}=AudioBufferSourceNode.prototype
  AudioBufferSourceNode.prototype.start=function(...args){
    const result=start.apply(this,args)
    if(!woofs.recording||this.buffer!==woofs.recording)return result
    if(args[2]!==.35)throw Error('Wrong bark length')
    const {drive,sound}=endlessRoad
    const level=routes.get(this),pan=routes.get(level)
    const peak=this.buffer.getChannelData(0).reduce((a,b)=>Math.max(a,Math.abs(b)),0)
    barks.add(this)
    woofs.starts.push({t:drive.state.wishTime,offset:args[1],peak,gain:level.gain.value,
      road:routes.get(pan)===sound.env.road,radio:!!sound.live,moving:drive.state.speed})
    const cut=woofs.cut
    if(cut)queueMicrotask(()=>endlessRoad.action(cut))
    else{
      const meter=this.context.createAnalyser()
      meter.fftSize=32768
      const output=routes.get(routes.get(sound.master))
      if(!(output instanceof WaveShaperNode))throw Error('Missing master limiter')
      connect.call(output,meter)
      setTimeout(()=>{
        const data=new Float32Array(meter.fftSize)
        meter.getFloatTimeDomainData(data)
        woofs.mixedPeak=data.reduce((peak,sample)=>Math.max(peak,Math.abs(sample)),0)
        output.disconnect(meter)
      },380)
    }
    return result
  }
  AudioBufferSourceNode.prototype.stop=function(at){
    if(barks.has(this))woofs.stops.push(at-this.context.currentTime)
    return stop.apply(this,arguments)
  }
},!!NATIVE)

const read=(...args)=>page.evaluate(...args)
const wait=(fn,arg)=>page.waitForFunction(fn,arg)
const press=k=>page.keyboard.press(k)
const click=s=>page.locator(s)[PHONE?'tap':'click']()
const toggle=page.getByRole('switch',{name,exact:true})
const settled=async()=>{
  await wait(()=>window.endlessRoad?.settled||document.querySelector('#problem')?.textContent||document.querySelector('#recover')?.open)
  assert.deepEqual(errors,[])
  assert.ok(await read(()=>endlessRoad?.settled))
}
async function ready(){
  await page.goto(url,{waitUntil:'domcontentloaded'})
  await page.locator('#loader').waitFor({state:'detached'})
  await settled()
}
async function photo(tag){
  await page.screenshot({path:OUT+'/'+tag+'.png'})
  console.log('Saved',tag)
}
async function hide(){
  await press('h')
  await wait(()=>getComputedStyle(document.querySelector('#ui')).opacity==='0'&&
    getComputedStyle(document.querySelector('#notice')).opacity==='0')
}
async function state(on,index){
  await settled()
  const actual=await read(()=>{
    const a=endlessRoad,v=a.drive.state,{body,companions,paintColor}=a.rt.world.auto
    const paint=body.getObjectByName('shell_ivory').material
    const prefs=JSON.parse(localStorage.getItem('longway.prefs'))
    const meshes=[]
    body.traverseVisible(o=>{
      if(o.name!=='Sofia'&&o.name!=='Labradoodle')return
      if(!o.material.map?.isTexture||!o.material.normalMap?.isTexture||
         !o.geometry.attributes._bone||!o.geometry.attributes._weight)throw Error('Incomplete rig for '+o.name)
      meshes.push(o.name)
    })
    return [v.wishes,v.color,paintColor.value.getHex(),paint.metalness,!!companions?.root.visible,meshes,prefs.wishes,prefs.color]
  })
  assert.deepEqual(actual,[on,index,swatches[index].rgb,swatches[index].wishes?0:.018,on,on?['Sofia','Labradoodle']:[],on,index])
}
async function options(on){
  assert.equal(await toggle.getAttribute('aria-checked'),String(on))
  assert.equal(await page.locator('.swatches button:visible').count(),on?4:2)
  if(on)for(const label of ['Rubystone Red (Ruby Star), paint code 82N','Ultraviolet, paint code M4A']){
    assert.ok(await page.getByRole('button',{name:label,exact:true}).isVisible())
  }
}
async function camera(index){
  await read(i=>endlessRoad.camera(i),index)
  await settled()
}
async function drag(dx,dy){
  const {width:w,height:h}=page.viewportSize()
  const x=w*.3,y=h*.36
  await page.mouse.move(x,y)
  await page.mouse.down()
  await page.mouse.move(x+w*dx,y+h*dy,{steps:8})
}
async function look(dx,dy=0){
  await drag(dx,dy)
  await page.mouse.up()
  await settled()
  assert.ok(await read(dx=>Math.abs(endlessRoad.director.look.yaw-dx*2*Math.PI)<.025,dx))
}
async function frame(t){
  await read(t=>{endlessRoad.drive.state.wishTime=t;endlessRoad.redraw()},t)
  await settled()
}
async function closeUp(tag,shot){
  await read(async shot=>{
    const a=endlessRoad
    for(let i=1;i<=12;i++)await a.rt.freeze(a.drive.state,shot,i,12)
  },shot)
  await photo(tag)
}
async function phone(){
  for(const [tag,width,height] of [['portrait',390,844],['compact',568,320],['landscape',844,390]]){
    await page.setViewportSize({width,height})
    await wait(([width,height])=>innerWidth===width&&innerHeight===height,[width,height])
    await page.waitForTimeout(650)
    await settled()
    for(const control of ['#wishes','[data-colour="2"]','[data-colour="3"]']){
      assert.ok(await page.locator(control).evaluate(b=>{
        const p=b.closest('#panel').getBoundingClientRect(),r=b.getBoundingClientRect()
        return r.top>p.top&&r.bottom<=p.bottom&&r.left>p.left&&r.right<p.right&&b.scrollWidth<=b.clientWidth+1
      }),control+' clipped on '+tag)
    }
    await photo('01-settings-'+tag)
  }
  await click('[data-colour="3"]')
  await state(true,3)
  await click('#close')
  await hide()
  await read(()=>endlessRoad.seek(5370))
  await page.setViewportSize(portrait)
  await page.waitForTimeout(750)
  await camera(2)
  await look(.36)
  await photo('04-cockpit-phone')
  await camera(5)
  await frame(6.28)
  await look(-.12,.26)
  assert.ok(await read(()=>{
    const g=endlessRoad.rt.world.auto.companions.puppy.dog.geometry
    return g.drawRange.start===g.userData.fullCount
  }),'The phone window shot must use the close-up mesh')
  await photo('05-at-the-window-phone')
}
async function drive(){
  // Start muted. Let a full excursion run in real time, including
  // the first bark window, with the driver and the road both moving.
  await camera(5)
  await frame(0)
  const s=await read(()=>endlessRoad.drive.state.s)
  await read(()=>endlessRoad.pause(false))
  await wait(()=>endlessRoad.drive.state.wishTime>4.7)
  await drag(-.11,.26)
  await press('h')
  await wait(()=>endlessRoad.drive.state.wishTime>6.53)
  await photo('05-in-motion')
  await page.mouse.up()
  assert.ok(await read(s=>endlessRoad.drive.state.s>s+60&&!endlessRoad.paused,s))
  assert.equal(await read(()=>woofs.starts.length),0)
  assert.ok(!requests.some(s=>s.includes('/bark.mp3')))
  // Match the actual decoded recording. WebKit retains some MP3
  // padding, so buffer.duration is different across browsers.
  await read(()=>{
    const {sound}=endlessRoad,decode=sound.decode
    sound.decode=async function(name,...rest){
      const data=await decode.call(this,name,...rest)
      if(name==='bark')woofs.recording=data
      return data
    }
  })
  await press('m')
  await wait(()=>endlessRoad.sound.enabled&&endlessRoad.sound.live&&!!endlessRoad.sound.ready)
  await read(()=>endlessRoad.sound.ready)
  // Advance to the next three calls. Exercise a real, uninterrupted
  // woof first, then mute and turn off during the other two.
  for(const [i,cut] of [null,'KeyM','wishes'].entries()){
    if(!await read(()=>endlessRoad.sound.enabled))await press('m')
    await read(([t,cut])=>{woofs.cut=cut;endlessRoad.drive.state.wishTime=t},[[49,93,180][i],cut])
    await wait(n=>woofs.starts.length>=n,i+1)
    assert.deepEqual(errors,[])
    if(cut)await wait(n=>woofs.stops.length>=n,i)
    else await wait(()=>woofs.mixedPeak!=null)
  }
  await read(()=>endlessRoad.pause(true))
  await state(false,1)
  const {starts,stops,mixedPeak}=await read(()=>({starts:woofs.starts,stops:woofs.stops,mixedPeak:woofs.mixedPeak}))
  console.log('Bark events',starts,'fade time',stops,'mixed peak',mixedPeak)
  assert.ok(mixedPeak>.001&&mixedPeak<1)
  assert.deepEqual(starts.map(c=>c.offset),[.35,.7,.35])
  assert.ok(starts.every(c=>c.peak>.2&&c.peak<.9&&c.gain<.2&&c.road&&c.radio&&c.moving>5))
  assert.equal(stops.length,2)
  assert.ok(stops.every(t=>t<=.025))
  assert.equal(requests.filter(s=>s.includes('/bark.mp3')).length,1)
}
async function desktop(){
  await photo('01-settings')
  await click('#close')
  await hide()
  const exterior={back:-5.1,side:4.95,height:1.34,target:[.15,.84,.07],fov:23.3,aperture:0}
  await frame(6.28)
  await closeUp('02-rubystone-red-82n',exterior)
  await press('h')
  await click('#settings')
  await click('[data-colour="1"]')
  await click('[data-colour="3"]')
  await state(true,3)
  await ready()
  await state(true,3)
  await hide()
  await press('g')
  await frame(6.28)
  await closeUp('03-ultraviolet-m4a',exterior)
  await press('g')
  await frame(0)
  await read(()=>endlessRoad.seek(5370))
  await camera(2)
  await look(.36,.01)
  await photo('04-cockpit-closed')
  await press('g')
  await settled()
  await photo('04-cockpit-open')
  await frame(8.13)
  await photo('04-after-the-bark')
  await camera(5)
  await look(-.09,.26)
  for(const [i,t] of [6.12,6.28].entries()){
    await frame(t)
    await photo('05-ears-'+(i+1))
  }
  await closeUp('05-together',{back:-1.74,side:1.08,height:1.355,target:[.56,.991,.08],fov:23,aperture:0})
  await camera(5)
  await frame(7.1)
  await press('g')
  await settled()
  await look(-.16,.26)
  await photo('05-at-the-window')
  await camera(1)
  for(const roof of ['closed','open']){
    if(roof==='open')await press('g')
    await settled()
    await photo('06-chase-'+roof)
  }
  await read(()=>endlessRoad.seek(17712))
  await camera(6)
  for(const roof of ['open','closed']){
    if(roof==='closed')await press('g')
    await settled()
    await photo('07-drone-'+roof)
  }
  await read(()=>endlessRoad.seek(5210))
  await settled()
  await drive()
  await click('#settings')
  await options(false)
  await photo('08-restored')
  await click('#close')
  await hide()
  await camera(2)
  await look(.36,.01)
  await photo('08-empty-seat')
}

try{
  await ready()
  await click('#settings')
  await options(false)
  assert.equal(await read(()=>endlessRoad.drive.state.wishes),false)
  assert.equal(await read(()=>portraits.started),0)
  assert.ok(!requests.some(url=>/\/(?:assets\/(?:passengers-|portrait\.worker-)|src\/wishes\/)/.test(url)))
  const figures=['/sofia.glb','/labradoodle.glb']
  for(const path of [...figures,'/bark.mp3'])assert.ok(!requests.some(s=>s.includes(path)))
  await click('#wishes')
  await options(true)
  await state(true,2)
  assert.deepEqual(await read(()=>portraits),NATIVE?{started:0,decoded:0}:{started:1,decoded:4})
  for(const path of figures){
    const files=requests.filter(s=>s.includes(path))
    assert.equal(files.length,1)
    assert.equal(files[0].includes('/models/mobile/'),!!PHONE)
  }
  if(PHONE)await phone()
  else await desktop()
  assert.deepEqual(errors,[])
  console.log('Wishes passed on',WEBKIT?'WebKit':'Chrome',browser.version(),PHONE?'touch':'desktop')
}catch(error){
  console.error(errors)
  await photo('failure')
  throw error
}finally{await browser.close()}
