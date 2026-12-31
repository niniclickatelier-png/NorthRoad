// Run against the built game. Move between locations with the normal
// navigator and let the drive reach each interaction in real time.
// Check the real switches and displayed pixels on both layouts.
import {chromium,webkit,devices} from 'playwright'
import {muteSpeakers,watchGPU} from './browser-checks.mjs'
import {mkdir} from 'node:fs/promises'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {sites,arrival} from '../src/encounters/visits.js'
import {inks} from '../src/intro/inks.js'
import {dialSeat,instrumentPod,layout} from '../src/instruments.js'

const {URL_BASE='http://127.0.0.1:4180/',OUT='.cache/encounters/check',WEBKIT,PHONE=WEBKIT}=process.env
const prefix=OUT+'/'+(WEBKIT?'webkit':'chrome')+(PHONE?'-touch-':'-')
const landscape={width:932,height:430}
const portrait={width:390,height:844}
const {crossing,meeting}=sites(0)
await mkdir(OUT,{recursive:true})

async function pixelFraction(picture){
  const source=await sharp(picture).removeAlpha().raw().toBuffer()
  const palette=new Set(Object.values(inks).map(h=>parseInt(h.slice(1),16)))
  let count=0,seen=0
  for(let i=0;i<source.length-2;i+=21){
    const rgb=source.readUIntBE(i,3)
    count+=+palette.has(rgb)
    seen++
  }
  return count/seen
}

const browser=await (WEBKIT?webkit.launch():chromium.launch({channel:'chrome',args:['--mute-audio']}))
try{
  const page=await browser.newPage(PHONE?
    {...devices['iPhone 15'],viewport:landscape,deviceScaleFactor:2}:
    {viewport:{width:1440,height:810}})
  const errors=[],requests=new Set()
  await watchGPU(page)
  page.setDefaultTimeout(60000)
  await page.routeWebSocket(/./,()=>{})
  page.on('pageerror',e=>errors.push(e.stack||e.message))
  page.on('response',r=>{if(r.status()>=400)errors.push(r.status()+' '+r.url())})
  page.on('request',r=>requests.add(r.url()))
  page.on('console',m=>{
    if(m.type()==='error'||/WebGPU Validation|Skipping optional|Audio unavailable|Sound unavailable/.test(m.text())){
      errors.push(m.text().slice(0,720))
    }
  })
  await muteSpeakers(page)
  await page.addInitScript(()=>{
    // Only count events which actually entered the browser audio graph.
    window.cues=[]
    const original=AudioBufferSourceNode.prototype.start
    AudioBufferSourceNode.prototype.start=function(...args){
      if(this.buffer?.duration>4&&this.buffer.duration<4.5)window.cues.push(args[1]??0)
      return original.apply(this,args)
    }
  })
  const press=k=>page.keyboard.press(k)
  const click=id=>page.locator('#'+id)[PHONE?'tap':'click']()
  const read=(...args)=>page.evaluate(...args)
  const until=(fn,arg,timeout=20000)=>page.waitForFunction(fn,arg,{timeout})
  const settled=()=>until(()=>endlessRoad.settled)
  const seek=async s=>{
    await read(s=>endlessRoad.seek(s),s)
    await settled()
  }
  const view=async i=>{
    await read(i=>endlessRoad.camera(i),i)
    await settled()
  }
  const shot=tag=>page.screenshot({path:prefix+tag+'.png'})
  // The cars close by ~33 m/s. Encoding the previous screenshot can
  // consume the entire wave on a busy host. Use the game's still mode
  // at the actual pose, without seeking, slowing time or posing the car.
  async function passingShot(tag){
    await until(tag=>{
      const car=endlessRoad.drive.state.visits.other
      if(!car)return false
      const ready=tag==='approach'?car.gap<116:tag==='lights'?car.beam>.7:
        car.wave>.97&&car.gap<17
      if(ready)endlessRoad.pause(true)
      return ready
    },tag)
    await settled()
    await shot(tag)
    await press('p')
  }
  const filter=()=>read(()=>getComputedStyle(document.getElementById('road')).imageRendering)
  async function twoThumbs(){
    // Brake with one finger on the road. The second contact doesn't
    // generate a click on mobile Chrome, so verify the live pointer path.
    const session=await page.context().newCDPSession(page)
    const send=(type,...touchPoints)=>session.send('Input.dispatchTouchEvent',{type,touchPoints})
    try{
      const {x,y,width,height}=await page.locator('#signal').boundingBox()
      // The 1984 check rotated the phone. Start in the driving half
      // of the current viewport, clear of the wheel and the tap targets.
      const viewport=page.viewportSize()
      const first={x:86,y:Math.round(viewport.height*.62),id:1}
      const second={x:x+width/2,y:y+height/2,id:2}
      await send('touchStart',first)
      first.y+=83
      await send('touchMove',first)
      await until(()=>endlessRoad.drive.inputsHeld)
      await send('touchStart',first,second)
      await until(()=>!!endlessRoad.drive.state.visits.flock.watched)
      assert.ok(await read(()=>endlessRoad.drive.inputsHeld))
      console.log('brake and simultaneous horn passed')
    }finally{
      await send('touchEnd')
      await session.detach()
    }
  }
  const at=async (name,mode='tap')=>{
    // These independent landmarks use the knob face, the scale's
    // first band and the centre of the wheel. Click through the canvas.
    const {x,y,target}=await read(name=>{
      const {auto,camera}=endlessRoad.rt.world
      const parts={
        horn:[auto.dash.mount,0,0,.052],
        lights:[auto.body,-.631,.668,-.266],
        dial:[auto.body,.12,.656,-.2705],
        lower:[auto.body,.017,.662,-.2773]
      }
      const [node,...point]=parts[name]
      const p=node.position.clone().set(...point).applyMatrix4(node.matrixWorld).project(camera)
      const x=(1+p.x)*innerWidth/2,y=(1-p.y)*innerHeight/2
      return {x,y,target:document.elementFromPoint(x,y)?.tagName}
    },name)
    assert.equal(target,'CANVAS',name+' covered at '+[x,y])
    if(mode==='drag'){
      await page.mouse.move(x,y)
      await page.mouse.down()
      await page.mouse.move(x+12,y)
      await page.mouse.move(x,y)
      await page.mouse.up()
    }else if(PHONE)await page.touchscreen.tap(x,y)
    else await page.mouse.click(x,y)
  }

  try{
    await page.goto(URL_BASE+'?intro=0&view=2&paused&s=6340&quality='+(PHONE?'low':'medium'))
    await until(()=>window.endlessRoad?.started,undefined,120000)
    await settled()
    assert.ok(!Array.from(requests).some(url=>/\/(flock|traveller|kea)(-|\.)|\/1984\.mp3/.test(url)))
    await click('settings')
    await click('visitors')
    assert.equal(await read(()=>JSON.parse(localStorage.getItem('longway.prefs')).encounters),false)
    await shot('preferences')
    await click('visitors')
    await click('close')
    await press('h')
    await shot('controls')
    await at('dial','drag')
    assert.equal(await read(()=>endlessRoad.sound.enabled),false)
    await at('lower')
    await until(()=>endlessRoad.sound.title==='Afterglow')
    await settled()
    await at('dial')
    await until(()=>endlessRoad.drive.state.retro&&endlessRoad.sound.live.source.loop)
    await settled()
    assert.equal(await filter(),'pixelated')
    await shot('dial')
    await view(1)
    const pixelated=await pixelFraction(await shot('retro'))
    console.log('1984 colour fraction',pixelated)
    assert.ok(pixelated>.98,'The browser blended the 1984 palette during display scaling')
    if(PHONE){
      await page.setViewportSize(portrait)
      await until(()=>endlessRoad.rt.profile.width<endlessRoad.rt.profile.height)
      await settled()
      await until(()=>getComputedStyle(document.getElementById('road')).opacity==='1')
      const vertical=await pixelFraction(await shot('portrait'))
      console.log('1984 portrait colour fraction',vertical)
      assert.ok(vertical>.98)
    }
    await press('p')
    await until(()=>endlessRoad.drive.state.s>6358)
    await shot('retro-moving')
    await press('j')
    assert.ok(await read(()=>endlessRoad.sound.retro&&!endlessRoad.sound.radio))
    await press('j')
    await until(()=>endlessRoad.sound.live?.source.loop)
    // The intro renders with its own palette, even when a secret
    // station was playing at the moment the replay key was pressed.
    await press('p')
    await settled()
    await press('i')
    await page.locator('#intro-skip').waitFor({state:'visible',timeout:90000})
    assert.equal(await filter(),'auto')
    await click('intro-skip')
    await until(()=>endlessRoad.started&&endlessRoad.paused&&endlessRoad.settled,undefined,60000)
    assert.ok(await read(()=>endlessRoad.drive.state.retro))
    assert.equal(await filter(),'pixelated')
    await press('Shift+n')
    await until(()=>!endlessRoad.drive.state.retro&&endlessRoad.sound.title==='Afterglow')
    await settled()
    assert.equal(await filter(),'auto')
    assert.ok(await pixelFraction(await shot('restored'))<.06)
    console.log('dashboard, 1984, replay and retune passed')

    // Check the real WebGPU backend. A shader first built in the passing
    // shot can stall the wave even when every still looks right. Ignore
    // terrain materials streamed on the same frames.
    await read(()=>{
      const {renderer,scene}=endlessRoad.rt.world
      const {backend}=renderer
      const visitors=new WeakSet(),parts=new WeakSet()
      const stats=window.visitorShaders={actors:0,late:[]}
      const prepare=renderer.compileAsync,create=backend.createRenderPipeline
      renderer.compileAsync=function(root,eye,lights,...rest){
        if(lights===scene&&root.isGroup&&!root.parent&&!visitors.has(root)){
          visitors.add(root)
          stats.actors++
          root.traverse(object=>parts.add(object))
        }
        return prepare.call(this,root,eye,lights,...rest)
      }
      backend.createRenderPipeline=function(object,pending){
        if(!pending&&parts.has(object.object))stats.late.push(object.material.type)
        return create.call(this,object,pending)
      }
    })
    await view(0)
    await press('g')
    await press('r')
    await page.keyboard.down('s')
    await until(()=>!endlessRoad.drive.state.speed)
    await page.keyboard.up('s')
    await until(()=>endlessRoad.drive.state.visits.parked>17,undefined,35000)
    assert.ok(await read(()=>!endlessRoad.drive.state.visits.kea))
    await until(t=>endlessRoad.drive.state.visits.kea?.age>t,arrival+.34)
    await shot('landing')
    await until(()=>endlessRoad.drive.state.visits.kea?.tug===0)
    await until(()=>endlessRoad.drive.state.visits.kea?.tug===1)
    await shot('tug')
    await page.keyboard.down('w')
    await until(()=>endlessRoad.drive.state.visits.kea?.leaving>0)
    await page.keyboard.up('w')
    // A captured frame can still show the crouch immediately after
    // the key release. Wait until both feet have cleared the rack.
    await until(()=>endlessRoad.drive.state.visits.kea?.offset?.y>.24)
    await shot('takeoff')
    await until(()=>!endlessRoad.drive.state.visits.kea)
    assert.equal(await read(()=>endlessRoad.drive.state.visits.look),0)
    await press('p')
    await press('g')
    await press('r')
    await settled()
    console.log('park, touchdown, both tugs and blip passed')

    await seek(crossing-199)
    await view(2)
    await press('p')
    await until(()=>endlessRoad.drive.state.visits.flock?.walking,undefined,30000)
    await until(()=>endlessRoad.drive.state.speed<1.1)
    await shot('crossing')
    if(PHONE&&!WEBKIT)await twoThumbs()
    else if(PHONE)await click('signal')
    else await at('horn')
    await until(()=>endlessRoad.drive.state.visits.flock?.watched?.look===1)
    await shot('stare')
    assert.ok(await read(()=>endlessRoad.drive.state.visits.flock.sheep.filter(q=>q.look).length===1))
    await until(station=>endlessRoad.drive.state.s>station,crossing+4)
    assert.ok(await read(()=>endlessRoad.drive.state.cruise&&endlessRoad.drive.state.speed>4))
    await press('p')
    console.log('yield, honk, stare and cruise restart passed')

    await seek(meeting-196)
    await view(PHONE?0:2)
    await press('p')
    await passingShot('approach')
    if(PHONE)await click('signal')
    else await at('lights')
    const reply=await read(()=>{
      const car=endlessRoad.drive.state.visits.other
      return {gap:car?.gap,reply:car?.reply}
    })
    console.log('signal at',reply)
    assert.ok(reply.gap>0&&reply.reply!=null)
    await passingShot('lights')
    await passingShot('wave')
    await until(()=>endlessRoad.drive.state.visits.other?.gap< -32)
    assert.equal(await read(()=>Number.isFinite(endlessRoad.drive.state.visits.missed)),false)
    await press('p')
    await seek(meeting-131)
    await view(0)
    await press('p')
    const note=page.locator('#missed-wave.show')
    await note.waitFor()
    assert.equal(await note.textContent(),'You ignored a fellow air-cooled driver.')
    await until(()=>+getComputedStyle(document.getElementById('missed-wave')).opacity>.98)
    await shot('miss')
    if(PHONE){
      // Keep the caption clear of the instruments both during the
      // passing shot and after Cinema returns to the regular cockpit.
      assert.ok(await note.evaluate(el=>el.classList.contains('inside')))
      const pod=instrumentPod()
      const rims=layout.map(([x,r])=>{
        const {y,z}=dialSeat(x)
        return pod.localToWorld(pod.position.clone().set(x,y+r+.003,z+.009)).toArray()
      })
      const clearance=()=>note.evaluate((el,rims)=>{
        const {camera,auto}=endlessRoad.rt.world
        const top=rims.map(rim=>auto.body.position.clone().fromArray(rim)
          .applyMatrix4(auto.body.matrixWorld).project(camera))
          .filter(p=>Math.abs(p.x)<1&&p.z>=0&&p.z<=1)
          .map(p=>(1-p.y)*innerHeight/2)
        return Math.min(...top)-el.getBoundingClientRect().bottom
      },rims)
      const close=await clearance()
      await until(()=>{
        const v=endlessRoad.drive.state
        return v.time-v.visits.missed>2.1
      })
      const wide=await clearance()
      console.log('portrait clearance above gauges (px)',close,wide)
      for(const gap of [close,wide])assert.ok(Number.isFinite(gap)&&gap>=3,'Caption crosses the instruments')
      await shot('miss-wide')
    }
    await note.waitFor({state:'detached'})
    console.log('wave, return signal and missed greeting passed')
    const cues=await read(()=>window.cues)
    console.log('foley',cues)
    for(const offset of [.552,3.423,2.30,0])assert.ok(cues.includes(offset),'audio cue '+offset)
    const shaders=await read(()=>window.visitorShaders)
    console.log('visitor shaders',shaders)
    assert.deepEqual(shaders,{actors:3,late:[]})
    assert.equal(await page.locator('#problem').textContent(),'')
    assert.deepEqual(errors,[])
  }catch(error){
    await shot('failure').catch(()=>{})
    console.log('errors',errors.slice(0,4))
    console.log(await read(()=>{
      const g=window.endlessRoad,v=g?.drive.state,e=v?.visits
      return {s:v?.s,speed:v?.speed,paused:g?.paused,song:g?.sound.title,open:v?.open,
        error:document.querySelector('#problem')?.textContent,parked:e?.parked,bird:e?.kea,
        crossing:e?.flock?.elapsed,approach:e?.other?.gap,cues:window.cues}
    }).catch(()=>null))
    throw error
  }
}finally{await browser.close()}
