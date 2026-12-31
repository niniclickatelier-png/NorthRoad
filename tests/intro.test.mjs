import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Euler,PerspectiveCamera,Vector3} from 'three/webgpu'
import {Director,driverView} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {Drive} from '../src/drive.js'
import {warm} from '../src/gearbox.js'
import {frame,LANE} from '../src/route.js'
import {stance} from '../src/stance.js'
import {sealHeight} from '../src/road-profile.js'
import {wakeClock} from '../src/intro/clock.js'
import {projector} from '../src/intro/projector.js'
import {disk} from '../src/intro/terminal.js'
import {atRest,parked,take} from '../src/intro/take.js'
import {layout as meters,dialSeat,instrumentPod,warningLamps} from '../src/instruments.js'
import {activeArea} from '../src/intro/phone.js'
import {layout} from '../src/intro/phone-strip.js'
import {reveal,starter} from '../src/intro/reveal.js'
import {handset,lock} from '../src/intro/grasp.js'
import {targa} from '../src/intro/targa.js'
import {landscape,movingVerge,passing} from '../src/intro/valley.js'
import {resumeOpening} from '../src/intro/timeline.js'
import {assembly,stride,surface} from '../src/intro/mesh.js'
import {carPoint,focus,project,pixels,road,shot,station} from '../src/intro/bend.js'
import {advanceTitle,boot,cabinSeconds,chapter,crank,diskCue,poseTime,prepareAt,projectTitle,projectionLimit,caption,captions,contacts,eras,fps,glass,layer,length,liveFrame,modern,nextExposure,nextTitleDeadline,playhead,pullback,snap,wantsIntro} from '../src/intro/timeline.js'

const near=(a,b,eps=1e-7)=>assert.ok(Math.abs(a-b)<eps,`${a} vs ${b}`)
const aspects=[.42,390/844,9/16,1,4/3,16/9,21/9]
const pose=(t,aspect=16/9,state={})=>{
  const view=reveal(state,t,aspect)
  return {...state,view}
}

test('60 disk frames cut to the bare dot before the 1976 caption',()=>{
  assert.equal(length*fps,1368)
  assert.equal(boot*fps,60)
  assert.equal(disk(0).prompt,'A:\\>')
  assert.ok(disk(0).cursor&&!disk(.25).cursor&&disk(.5).cursor)
  assert.equal(disk(diskCue.enter).prompt,'A:\\>ROAD.EXE')
  assert.ok(disk(diskCue.enter).title&&!disk(diskCue.enter).loading)
  assert.equal(disk(diskCue.read).blocks,0)
  assert.equal(disk(diskCue.ready).blocks,7)
  let blocks=0
  for(let i=0;i<boot*fps;i++){
    const t=i/fps
    assert.equal(chapter(t),-1)
    assert.equal(caption(t).title,'')
    assert.equal(caption(t).opacity,0)
    assert.ok(disk(t).blocks>=blocks)
    blocks=disk(t).blocks
  }
  assert.equal(chapter(boot),0)
  assert.equal(caption(boot).year,'1976')
  assert.equal(caption(boot+.7).opacity,0)
  assert.equal(projectionLimit(boot-.01,100,true),boot-.001)
  near(advanceTitle(.1,.35,0,false,false),.45)
  assert.equal(advanceTitle(1,7,0,false,false),boot)
  assert.ok(prepareAt.lake<prepareAt.live&&prepareAt.live<prepareAt.roll)
  assert.ok(prepareAt.polygons>eras[1].at&&prepareAt.polygons<eras[3].at)
})

test('Every historical and modern caption has a clear interval in the sub-minute master',()=>{
  assert.equal(eras.length,7)
  assert.equal(glass.length,5)
  assert.equal(caption(0).opacity,0)
  assert.equal(caption(2).opacity,0)
  assert.equal(new Set(captions.map(c=>c.title)).size,12)
  for(const [index,card] of captions.entries()){
    const peak=caption((card.ink??card.at)+1)
    assert.equal(peak.index,index)
    assert.ok(peak.title.length<=20)
    assert.equal(peak.opacity,1)
    assert.equal(caption((captions[index+1]?.at??pullback)-.05).opacity,0)
    if(index>=eras.length)assert.equal(peak.number,index-eras.length+1)
  }
  assert.equal(caption(pullback).opacity,0)
  assert.equal(caption(length).opacity,0)
  assert.ok(length<=60)
  assert.equal(length-pullback,8.5)
  for(const {at} of [...captions,{at:pullback}])assert.ok(Number.isInteger(at*fps))
})

test('The transferred canvas runs at film speed through timer jitter and rebases after a stall',()=>{
  let due=1000
  for(let i=0;i<fps*7;i++)due=nextTitleDeadline(Math.ceil(due)+i%4,due)
  near(due,8000)
  near(nextTitleDeadline(8037,due),8037+500/fps)
  near(nextTitleDeadline(8311,due),8311+1000/fps)
  near(nextTitleDeadline(10000,0),10000+1000/fps)
})

test('The wireframe cut reuses the submitted preview, while seeks and rotations wait for fresh pixels',async t=>{
  const previous=globalThis.requestAnimationFrame
  const queue=[],frames=[]
  globalThis.requestAnimationFrame=fn=>queue.push(fn)
  t.after(()=>{
    if(previous)globalThis.requestAnimationFrame=previous
    else delete globalThis.requestAnimationFrame
  })
  const plot={getContext:()=>({})},solid={}
  const make=()=>projector(plot,solid,async()=>({
    resize(){},draw(...args){frames.push(args)}
  }))
  const hot=make(),cut=eras[3].at
  hot.resize(1920,1080)
  assert.equal(hot.prepare(prepareAt.polygons-1/fps),undefined)
  await hot.prepare(prepareAt.polygons)
  const pending=hot.presented(solid,false)
  assert.equal(queue.length,1)
  const flush=async promise=>{
    assert.equal(queue.length,1)
    queue.shift()()
    assert.equal(queue.length,1)
    queue.shift()()
    await promise
    assert.equal(queue.length,0)
  }
  await flush(pending)
  assert.equal(await hot.render(cut,cut),solid)
  assert.deepEqual(frames[0],frames[1])
  assert.equal(hot.presented(solid,false),pending)
  assert.equal(queue.length,0)
  await flush(hot.presented(solid,true))
  hot.resize(390,844)
  await hot.render(cut,cut)
  await flush(hot.presented(solid,false))
  const cold=make()
  cold.resize(1280,720)
  await cold.render(cut,cut)
  await flush(cold.presented(solid,false))
})

test('The supplemental clock sleeps on pause and falls back once if nested workers fail',t=>{
  for(const key of ['Worker','crossOriginIsolated']){
    const saved=Object.getOwnPropertyDescriptor(globalThis,key)
    t.after(()=>saved?Object.defineProperty(globalThis,key,saved):delete globalThis[key])
  }
  const workers=[]
  let pulses=0
  globalThis.crossOriginIsolated=true
  globalThis.Worker=class {
    constructor(){workers.push(this)}
    postMessage(gate){this.gate=gate}
    terminate(){this.stopped=true}
  }
  const enable=wakeClock(()=>pulses++)
  enable(true)
  enable(true)
  assert.equal(workers.length,1)
  const [first]=workers
  assert.equal(Atomics.load(first.gate,0),0)
  first.onmessage()
  assert.equal(pulses,1)
  enable(false)
  assert.equal(Atomics.load(first.gate,0),1)
  assert.equal(first.onmessage,null)
  assert.ok(first.stopped)
  globalThis.crossOriginIsolated=false
  enable(true)
  assert.equal(workers[1].gate,true)
  workers[1].onerror({preventDefault(){}})
  assert.ok(workers[1].stopped)
  enable(true)
  assert.equal(workers.length,2)
})

test('A released queue slot can recover one late frame without building a backlog',()=>{
  const t=modern+3,dt=1/fps
  near(nextExposure(t,t-dt,1),t)
  near(nextExposure(t+.24*dt,t-2*dt,1),t-dt)
  near(nextExposure(t+.91*dt,t-2*dt,1),t)
  near(nextExposure(t+.91*dt,t-2*dt,0),t-dt)
  near(nextExposure(t,t-3*dt,0),t)
  near(nextExposure(t,t,0),t)
})

test('The five detents are on exact film frames and each optical pull settles before its caption fades',()=>{
  for(const [i,{at}] of glass.entries()){
    assert.equal(layer(at-1/fps),i)
    assert.equal(layer(liveFrame(at)),i+1)
    assert.equal(snap(at-.2).blur,0)
    assert.equal(snap(at).blur,1)
    assert.ok(snap(at).zoom>1&&snap(at).zoom<1.03)
    assert.ok(snap(at+.23).zoom<1)
    assert.deepEqual(snap(at+.5),{zoom:1,blur:0})
  }
})

test('A stalled download keeps the historic drive alive and never reveals an unprepared world',()=>{
  for(let percent=0;percent<=100;percent++){
    const t=playhead(length,percent)
    assert.ok(t>=eras[2].at&&t<modern-.17)
    assert.ok(t>=playhead(length,percent-1))
    assert.equal(playhead(14,percent),14)
  }
  assert.equal(playhead(length,100,true),modern)
  for(const refresh of [24,30,50,60,90,120,144]){
    const frames=new Set()
    for(let i=0;i<(length-modern)*refresh;i++)frames.add(liveFrame(modern+i/refresh))
    assert.equal(frames.size,(length-modern)*24,'refresh '+refresh)
  }
})

test('A stalled display cannot consume an era or let the worker cut ahead of its caption',()=>{
  let t=0
  const durations=new Map()
  while(t<modern){
    const era=chapter(t)
    const previous=t
    const missed=t>=eras[4].at+2&&t<eras[4].at+2.1
    t=advanceTitle(t,missed?12.36:1/60,100,true,true)
    assert.ok(t>previous&&t-previous<.2)
    const horizon=projectionLimit(previous,100,true)
    assert.equal(chapter(horizon),era)
    const card=caption(t)
    if(card.opacity>.9)durations.set(card.title,(durations.get(card.title)||0)+1/60)
  }
  for(const {title} of eras)assert.ok(durations.get(title)>=3,title)
  const waiting=playhead(length,100)
  assert.equal(advanceTitle(waiting,21,100,false,false),waiting)
  assert.equal(advanceTitle(modern-.4,4,100,true,false),modern-.4)
  assert.equal(projectionLimit(modern-.5,100,true,false),modern-.4)
  assert.equal(projectionLimit(eras[2].at+2,0,false),eras[2].at+2.5)
})

test('A late caption message never unwinds the vector drawing or cuts the wireframe early',()=>{
  const at=(t,motion,ms)=>({t,motion,at:ms,limit:projectionLimit(t,100,true)})
  const start=boot+1,wire=eras[3].at
  const a=projectTitle(at(start,start,0),1100)
  const b=projectTitle(at(advanceTitle(start,1.11,100,true,true),start+1.11,1110),1120,a)
  near(b.t,start+1.12)
  const edge=projectTitle(at(wire-.8,wire,2000),4100,b)
  assert.equal(chapter(edge.t),2)
  const next=projectTitle(at(wire,wire+2.11,4110),4130,edge)
  near(next.t,wire+.02)
  assert.equal(chapter(next.t),3)
  assert.ok(next.motion>edge.motion)
})

test('Roadside motion continues at a download ceiling without skipping the shot on release',()=>{
  const cut=eras[2].at+2.5
  const held={t:cut,motion:23,at:1000,limit:cut}
  const a=projectTitle(held,16000)
  assert.equal(a.t,cut)
  assert.equal(a.motion,38)
  const b=projectTitle({...held,motion:38,at:16000,limit:eras[3].at-.001},16040,a)
  near(b.t,cut+.04)
  const fresh=projectTitle({...held,t:cut-1,motion:18,at:16000},16040,null)
  near(fresh.t,cut-1+.04)
})

test('The covered run into the live cut retires one frame at a time and stops on skip',async()=>{
  async function run(costs,stop=Infinity){
    const log=[]
    const profile={width:1920,height:1080,scale:1}
    const world={auto:{dash:{}},light:{specular:{},shadows:{},aerial:{}}}
    let drawing=false
    const movie=take({world,profile,temporal:{stock:{grade:{}}},budget:{sample(){}},
      scale(q){profile.scale=q},
      async render(state,view,dt,reset,refresh){
        assert.ok(!drawing&&!refresh&&!view.cockpit)
        drawing=true
        const gpu=costs[log.length]??20
        log.push({s:state.s,t:state.time,scale:profile.scale})
        await Promise.resolve()
        drawing=false
        return {ms:gpu+10,cpu:10,gpu}
      }
    },{size:()=>({width:1920,height:1080,scale:1})})
    await movie.roll(()=>log.length>=stop)
    return log
  }
  const cold=await run([108,21,22])
  assert.equal(cold.length,5)
  assert.deepEqual(cold.at(-1),{s:station,t:modern,scale:1})
  const slow=await run([108,59,33])
  // High's relief floor is two thirds of its primary sample budget.
  assert.equal(slow.at(-1).scale,2/3)
  assert.equal((await run([],1)).length,1)
})

test('First visits, saved views, motion preferences and explicit replay have separate routes',()=>{
  const show=(query,reduced=false)=>wantsIntro(new URLSearchParams(query),reduced)
  assert.ok(show('')&&show('quality=low'))
  assert.ok(!show('',true)&&show('intro=1',true))
  for(const q of ['s=7602','view=2','paused','clean','debug','intro=0'])assert.equal(show(q),false)
  assert.ok(show('rehearse',true))
})

test('A graphics retry never starts the opening film again, even on an explicit intro link',()=>{
  for(const query of ['gpuRetry=1','gpuRetry=low-power&intro=1','gpuRetry=default&rehearse'])
    assert.equal(wantsIntro(new URLSearchParams(query)),false)
})

test('Only unfinished normal starts resume at the key',()=>{
  const route=(query='',phase,reduced=false)=>resumeOpening(new URLSearchParams(query),reduced,phase)
  assert.equal(route(),'key')
  assert.equal(route('intro=1&gpuRetry=1',undefined,true),'key')
  assert.equal(route('',undefined,true),'drive')
  for(const phase of ['running','skip'])assert.equal(route('',phase),phase)
  for(const query of ['s=0','s=6050','intro=0','view=1','rolling','paused','clean','debug'])
    assert.equal(route(query),'drive')
})

test('Roadside motion stays on the surveyed curve without resending HD geometry every frame',()=>{
  const verge=movingVerge()
  let writes=0,mesh,ids
  function upload(batch,indices){writes++;mesh=batch.values;ids=indices}
  assert.ok(verge.shifts.byteLength<=16384)
  for(const era of [3,4,5,6]){
    const origin=37.687
    verge.update(era,origin,true,upload)
    const expected=writes
    verge.update(era,origin+.002,true,upload)
    const fresh=passing(era,origin+.002).values
    assert.equal(fresh.length,mesh.length)
    assert.equal(ids.length,mesh.length/stride)
    let drift=0
    for(let i=0;i<ids.length;i++){
      for(let j=0;j<3;j++){
        const at=i*stride+j
        drift=Math.max(drift,Math.abs(mesh[at]+verge.shifts[4*ids[i]+j]-fresh[at]))
      }
    }
    assert.ok(drift<.00005,'Vertex drift '+drift+' m')
    for(let i=1;i<24;i++)verge.update(era,origin+i*.6,true,upload)
    assert.equal(writes,expected)
    verge.update(era,origin+16,true,upload)
    assert.equal(writes,expected+1)
    verge.update(era,origin+17,false,upload)
    assert.equal(writes,expected+2)
  }
})

function bytes(name){
  const data=readFileSync(new URL('../src/intro/'+name+'.bin',import.meta.url))
  return data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength)
}
test('A seek partway through staging finishes the same HD terrain and Targa exactly once',()=>{
  for(const [mesh,data] of [[landscape,bytes('divide')],[targa,bytes('touring')]]){
    const job=assembly(mesh(6,data))
    for(let step=0;step<4;step++)assert.equal(job.step(),false)
    const baked=job.finish()
    assert.equal(job.step(),true)
    assert.equal(job.finish(),baked)
    const live=assembly(mesh(6,data))
    let steps=0
    while(!live.step())steps++
    assert.ok(steps>=4&&steps<120)
    assert.deepEqual(live.finish().bytes(),baked.bytes())
  }
})

test('The low poly Targa has true flat faces. Later mesh batches keep the luggage and the same chase framing',()=>{
  const coach=bytes('touring'),atlas=bytes('divide')
  const cars=[3,4,5,6].map(i=>assembly(targa(i,coach)).finish())
  assert.ok(cars[0].triangles>=185&&cars[0].triangles<=240)
  assert.ok(cars[1].triangles>cars[0].triangles*2&&cars[2].triangles>8000)
  const flat=cars[0].bytes()
  for(let i=0;i<flat.length;i+=3*stride){
    for(const n of [stride,2*stride])assert.deepEqual(flat.slice(i+3,i+10),flat.slice(i+n+3,i+n+10))
  }
  const lens=pixels(1920,1080)
  for(let i=0;i<4;i++){
    const car=cars[i].bytes()
    const appearances=new Set()
    const xs=[],ys=[]
    for(let k=0;k<car.length;k+=stride){
      appearances.add(car[k+9])
      const [x,y]=project(car.subarray(k,k+3),lens)
      xs.push(x);ys.push(y)
    }
    for(const m of ['paint','tyre','chrome','tail','hide','glass'])assert.ok(appearances.has(surface[m]))
    assert.ok(Math.abs((Math.min(...xs)+Math.max(...xs))/3840-.427)<.025)
    assert.ok(Math.abs(Math.min(...ys)/1080-.55)<.024)
    const land=assembly(landscape(3+i,atlas)).finish()
    assert.ok(land.triangles>400)
    assert.ok(land.values.every(Number.isFinite))
  }
  for(const aspect of aspects){
    const {fov}=shot(aspect)
    near(.5/Math.tan(fov*Math.PI/360),focus(aspect))
    const lens=pixels(900*aspect,900)
    const [x,y]=project(road(100,0),lens)
    assert.ok(x>0&&x<900*aspect&&y>0&&y<900)
  }
})

test('The live cut keeps the historic tyre contacts, centre stripe and road edges in the same pixels',()=>{
  const {state:v}=new Drive(station)
  assert.equal(v.offset,LANE)
  const r=frame(station),plane=stance(r,v.offset)
  const body=new Euler(plane.pitch,plane.yaw,plane.bank,'YXZ')
  const axle=new Vector3(r.x+v.offset,plane.base,-v.s)
  for(const aspect of [390/844,16/9]){
    const height=1080,width=height*aspect
    const live=new PerspectiveCamera(45,aspect,.05,41000)
    frameCar(live,v,shot(aspect))
    function check(historic,p){
      const [x,y]=project(historic,pixels(width,height))
      p.project(live)
      near(x,(1+p.x)*width/2)
      near(y,(1-p.y)*height/2)
    }
    for(const x of [-.67,.67])for(const z of [-1.13,1.13]){
      check(carPoint(x,0,z),new Vector3(x,0,z).applyEuler(body).add(axle))
    }
    for(const d of [0,20,70])for(const x of [-3.25,0,3.25]){
      const at=frame(station+d)
      check(road(d,x),new Vector3(at.x+x,at.h+sealHeight(x),-station-d))
    }
  }
})

test('The camera runs at double speed and the starter catches on the recorded stroke',()=>{
  const seconds=[0,1,3,5,contacts.touch,contacts.unlock,contacts.ignition,contacts.crank,
    contacts.fire,contacts.release,10,13.7,15]
  for(const t of seconds)near(poseTime(cabinSeconds(t)),t)
  near(cabinSeconds(contacts.fire)-crank,1.255)
  near(cabinSeconds(contacts.release)-crank,1.42)
  near(poseTime(1),2)
  near(poseTime(6.5)-poseTime(6),1)
  assert.ok(cabinSeconds(13.7)<length-pullback-.75)
  assert.equal(parked,6532.78)
})

test('The cut gives a stationary car the final gauge reading without moving its steering or camera',()=>{
  const drive=new Drive(parked)
  const v=drive.state
  v.cockpit=true
  v.wheel=.078
  assert.equal(atRest(drive,length),v)
  assert.equal(v.time,length)
  assert.equal(v.speed,0)
  assert.equal(v.s,parked)
  assert.equal(v.cockpit,true)
  assert.equal(v.wheel,.078)
  assert.equal(v.rpm,starter(poseTime(length-pullback)).rpm)
  assert.ok(v.ignition>=warm)
  assert.ok(v.cruise)
  drive.tick(.2)
  assert.ok(v.rpm>0)
})
test('The drive owns gear selection and receives the time already spent starting on screen',()=>{
  const car={
    state:{},get gear(){return this.state.gear},
    ignite(){this.state.gear=0;this.state.ignition=0;this.state.rpm=0}
  }
  const incoming=atRest(car,pullback)
  assert.equal(incoming.ignition,0)
  assert.equal(incoming.rpm,0)
  const outgoing=atRest(car,length)
  assert.equal(outgoing.ignition,length-pullback-crank)
  assert.equal(car.gear,0)
  assert.ok(outgoing.rpm>0)
})
test('The handset starts at optical fill, retreats into the cabin and leaves the normal driver lens',()=>{
  for(const aspect of aspects){
    const {intro,view}=pose(0,aspect)
    const {device}=intro
    const ray=device.centre.clone().sub(new Vector3(view.side,view.height,view.back))
    const local=ray.clone().applyQuaternion(view.gaze.clone().invert())
    near(local.x,0)
    near(local.y,0)
    near(view.gaze.angleTo(device.axes),0)
    near(-2*local.z*Math.tan(Math.PI*view.fov/360),Math.min(handset.height,handset.width/aspect)*handset.crop)
    assert.ok(activeArea(view,1080,26)>activeArea(pose(2.9,aspect).view,1080,26))
    const key=pose(6,aspect).view
    const location=lock.centre.clone().sub(new Vector3(key.side,key.height,key.back)).applyQuaternion(key.gaze.clone().invert())
    assert.ok(location.z<0&&Math.hypot(location.x,location.y)<.006)
    const final=pose(poseTime(length-pullback),aspect)
    assert.equal(final.intro.device,null)
    assert.equal(final.intro.leftHand,undefined)
    assert.deepEqual(final.view,driverView(aspect))
  }
})

test('The final head movement and the driving camera project the same image on wide and narrow screens',()=>{
  for(const aspect of aspects)for(const shift of [undefined,0,.5,1]){
    const state=atRest(new Drive(parked),length)
    state.shift=shift
    const live=new Director(2).frame(state,0,aspect).shot
    assert.ok(live.fov<=86,`Driver lens at ${aspect} with phase ${shift}`)
    const eye=shot=>{
      const camera=new PerspectiveCamera(60,aspect)
      frameCar(camera,state,shot)
      return camera
    }
    const reference=eye(live)
    if(shift!=null)assert.deepEqual(driverView(aspect,state),driverView(aspect,{shift:1}))
    for(const t of [13.7-1e-6,13.7,poseTime(length-pullback)]){
      const camera=eye(pose(t,aspect,{shift}).view)
      near(camera.position.distanceTo(reference.position),0)
      near(camera.quaternion.angleTo(reference.quaternion),0)
      assert.ok(camera.projectionMatrix.equals(reference.projectionMatrix))
    }
  }
})

test('The portrait handoff keeps both main VDO faces inside the frame with a moving selector',()=>{
  // Check the full circles on the glass plane in body coordinates. The
  // small end of the aspect range has the least space beyond the tach.
  const camera=new PerspectiveCamera(),point=new Vector3()
  const pod=instrumentPod()
  pod.updateMatrix()
  const dials=meters.filter(([,,name])=>name==='rpm'||name==='speed')
  assert.equal(dials.length,2)
  for(let width=420;width<=1000;width++){
    const aspect=width/1000
    const eye=driverView(aspect,{shift:1})
    camera.aspect=aspect
    camera.fov=eye.fov
    camera.position.set(eye.side,eye.height,eye.back)
    camera.rotation.set(eye.tilt,eye.turn,0,'YXZ')
    camera.updateProjectionMatrix()
    camera.updateMatrixWorld()
    for(const [x,r,name] of dials){
      const {y,z}=dialSeat(x)
      for(let i=0;i<48;i++){
        const angle=i*Math.PI/24
        point.set(x+r*Math.cos(angle),y+r*Math.sin(angle),z+.014)
        point.applyMatrix4(pod.matrix).project(camera)
        assert.ok(Math.max(Math.abs(point.x),Math.abs(point.y))<1,`${name} at ${aspect}`)
      }
    }
  }
})

test('The moving phone cache fits its device budget with no overlap or offscreen pixels',()=>{
  for(const [units,height,mib] of [[26,1080,96],[15,844,26],[26,2160,96],[15,1920,26]]){
    for(const aspect of aspects){
      const sizes=[]
      for(let i=0;i<fps*(length-pullback);i++){
        const {intro,view}=pose(poseTime(i/fps),aspect)
        if(!intro.device?.power)break
        sizes.push(activeArea(view,height))
      }
      const limit=mib*1024*1024
      const {frames,bytes}=layout(sizes,limit,units)
      assert.equal(frames.length,43)
      assert.ok(bytes<=limit)
      assert.ok(frames[0].size>frames.at(-1).size)
      let address=0
      for(const [i,{offset,size}] of frames.entries()){
        assert.equal(offset,address)
        assert.ok(size>0&&size<=sizes[i]&&size<=units)
        address+=72*size*34*size
      }
      assert.equal(bytes,address*4)
    }
  }
})

test('The key turns in sequence, the barrel springs back and warning lamps extinguish independently',()=>{
  const {touch,unlock,ignition,crank,fire,release}=contacts
  const angles=[touch,unlock,ignition,crank].map(t=>starter(t).angle)
  assert.ok(angles.every((v,i)=>!i||v<angles[i-1]))
  assert.ok(starter(release).angle>starter(crank).angle)
  near(starter(ignition+.1).angle,starter(14).angle)
  assert.deepEqual(warningLamps({}),[0,0,0])
  assert.deepEqual(warningLamps(pose(ignition-.01)),[0,0,0])
  assert.deepEqual(warningLamps(pose(ignition+.02)),[1,1,1])
  assert.deepEqual(warningLamps(pose(fire+.4)),[0,1,1])
  assert.deepEqual(warningLamps(pose(fire+1)),[0,0,1])
  assert.deepEqual(warningLamps(pose(15)),[0,0,0])
})
