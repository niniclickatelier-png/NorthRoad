import {allocationFailure} from '../gpu-allocation.js'
import {Adaptive,ExposureQueue} from '../cadence.js'
import {Drive,initial} from '../drive.js'
import {compileView,drainView,finishWork} from '../gpu.js'
import {compactGraphics} from '../picture.js'
import {crank,cabinSeconds,poseTime,fps,layer,modern,pullback,length} from './timeline.js'
import {shot,station} from './bend.js'
import {reveal,starter} from './reveal.js'

// Only one road, terrain worker, probe and renderer exist. The historic
// scenes play independently while we prepare the actual camera here.
// Reach the same lay-by at 6,532.78 m even when the cut changes.
export const parked=station+192.78
const pace=(parked-station)/(pullback-modern)
// Give the drive the elapsed key time on the cut. Its ignition hook
// owns the selector, clutch and idle state. Never replay a cold start
// or request a shift on the first frame out of the film.
export function atRest(drive,time){
  const v=drive.state
  if(drive.ignite){
    drive.ignite()
    v.ignition=Math.max(0,time-pullback-crank)
  }else{
    // The original automatic has a zero-based first ratio.
    drive.gear=0
  }
  return Object.assign(v,{time,speed:0,rpm:starter(poseTime(time-pullback)).rpm})
}
export function take(rt,{size,restore,start,arrive,origin=0}){
  const {world,profile}=rt
  let moved=false,previous=0,inside=false,strip,cachedAspect,local=false,ignition
  const {handset}=world.auto.dash
  const quality=new Adaptive(size().scale)
  const queue=new ExposureQueue()
  const aspect=()=>profile.width/profile.height
  const resize=()=>{
    const {width,height,scale}=size()
    if(width===profile.width&&height===profile.height)return false
    rt.resize(width,height)
    quality.reset(scale)
    rt.scale(scale)
    return true
  }
  function optics(count){
    const {light}=world
    light.specular.value=count>=2?1:.061
    light.shadows.value=count>=3?1:.18
    light.aerial.value=count>=4?1:.14
    rt.temporal.stock.grade.value=count>=5?1:0
  }
  function chase(s,t){
    const state=initial(s)
    return Object.assign(state,{speed:pace,rpm:1970,time:t,travel:s})
  }
  // Staging poses are private even during a replay over a paused drive.
  const parkedPose=atRest(new Drive(parked),pullback)
  const cabin=(s,t)=>({...parkedPose,s,travel:s,time:t})
  function release(){
    strip?.dispose()
    strip=null
    profile.phoneBytes=0
  }
  async function preload(keepGoing,interval){
    const {renderer}=world
    const ratio=aspect()
    const views=[]
    for(let i=0;;i++){
      const state=cabin(parked,pullback+i/fps)
      const view=reveal(state,poseTime(i/fps),ratio)
      if(!state.intro.device?.power)break
      views.push(view)
    }
    strip=await handset.reserve(renderer,views,profile.height)
    if(!strip)return
    cachedAspect=ratio
    profile.phoneBytes=strip.bytes
    await rt.stream(parked)
    const lens=shot(ratio)
    const pose=chase(parked,pullback)
    world.update(pose,pose.time,undefined,'start')
    world.reflect()
    const {queue}=renderer.backend.device
    for(let i=0;i<views.length;i++){
      if(!keepGoing()||ratio!==aspect()){release();break}
      const due=performance.now()+interval()
      const t=i/fps,state=chase(parked+t*pace,pullback+t)
      const frame=strip.frames[i]
      handset.draw(rt,state,lens,ratio,1/fps,views[i],profile.height,frame.size)
      strip.expose(frame)
      // Pace the insets so the visible scene can share the same GPU.
      // Retire each frame before queuing the next, even on a late load.
      await finishWork(queue,'the phone exposure')
      const rest=due-performance.now()
      if(rest>1)await new Promise(resolve=>setTimeout(resolve,rest))
    }
    await finishWork(queue,'the phone exposure')
    if(strip)profile.phoneFrames=strip.frames.length
  }
  async function paint(t,delta,cut,pending=0,fixed=false){
    const changed=resize()
    if(!fixed){
      // React to confirmed pressure as soon as the drive does. A slow
      // browser callback alone is not evidence for lowering resolution.
      const age=queue.age(performance.now(),profile.gpu)
      if(age)quality.relieve(age,t<modern+1.8)
      if(quality.scale!==profile.scale)rt.scale(quality.scale)
    }
    const count=layer(t)
    const pov=t>=pullback
    const transition=inside!==pov
    inside=pov
    optics(count)
    const s=local?origin:station+Math.min(pullback-modern,Math.max(0,t-modern))*pace
    const state=pov?cabin(s,t):chase(s,t)
    const view=pov?reveal(state,poseTime(t-pullback),aspect()):shot(aspect())
    if(local)state.intro.device=null
    if(pov)view.parked=true
    const reset=cut||changed||transition||previous!==count
    previous=count
    if(cut){
      await rt.streaming
      await rt.stream(s)
    }
    if(strip&&(cachedAspect!==aspect()||pov&&!state.intro.device?.power))release()
    if(state.intro?.device?.power&&!(strip&&handset.project(strip,t-pullback))){
      const moving=chase(s+(t-pullback)*pace,t)
      handset.draw(rt,moving,shot(aspect()),aspect(),delta,view,profile.h)
    }
    const scale=profile.scale
    const retire=queue.submit(performance.now())
    try{
      const frame=await rt.render(state,view,delta,reset,changed||cut,pov?.86:1,pending)
      ignition=state.intro?.ignition
      // Old completions still retire their ticket, but never vote on
      // the next sample size after a resize or a change in density.
      if(!fixed&&!reset&&scale===profile.scale){
        const ms=frame.gpu==null?frame.ms:Math.max(frame.cpu,frame.gpu)
        quality.sample(ms)
        rt.budget.sample(ms)
      }
      return {...frame,scale}
    }finally{retire()}
  }
  function captureLock(s){
    // The key already has a moving reflection from the car probe. A
    // second, key-sized cube would draw the entire cabin six more times,
    // including a single-output pipeline for every piece of interior trim.
    if(compactGraphics)return
    const lock=cabin(s,pullback+cabinSeconds(5.1))
    lock.cockpit=true
    reveal(lock,5.1,aspect())
    if(local)lock.intro.device=null
    world.update(lock,lock.time)
    world.auto.dash.captureLock(world.renderer,world.scene)
  }
  async function ignite(t){
    // Use the already resident starting corridor. No lake, phone
    // framebuffer, secondary view or change of station on this cut.
    local=moved=true
    await rt.suspend()
    await rt.streaming
    captureLock(origin)
    await paint(t,1/fps,false)
  }
  async function prepare(keepGoing,cancelled=()=>false,interval=()=>0,leaving,progress=()=>{}){
    // A slow lake download must not hold Skip hostage. No camera,
    // streaming corridor or live render targets have moved yet.
    try{
      const region=world.requireRegion(station)
      await (leaving?Promise.race([region,leaving]):region)
    }catch(error){
      if(world.signal.aborted||allocationFailure(error))throw error
      // The player's starting corridor is still intact. A missing lake
      // survey can be retried when the drive approaches it.
      console.warn('Skipping the film lake scene',error)
      return false
    }
    if(cancelled())return
    progress(0)
    await rt.suspend()
    await rt.streaming
    if(cancelled())return
    moved=true
    await rt.stream(station)
    if(cancelled())return
    progress(.36)
    resize()
    const pose=initial(station)
    await compileView(world.renderer,async()=>{
      // Share the cold cabin pass with the title. Use the same single
      // probe bounce and separate mirror submissions as preflight.
      const report=compactGraphics?(phase,n,total)=>{
        if(phase==='shaders'&&total)progress(.45+.18*n/total)
        if(n===undefined)return new Promise(resolve=>setTimeout(resolve,8))
      }:false
      await rt.render(pose,{cockpit:true},1/24,true,true,1,0,report)
      if(cancelled())return
      progress(.65)
      if(compactGraphics){
        // Compile the chase view in slices before asking the handset to
        // render it. The two shots reuse the very same motion pipelines.
        await drainView(world.renderer)
        await rt.render(chase(station,modern),shot(aspect()),1/24,true,false,1,0,
          (phase,n,total)=>{if(phase==='shaders'&&total)progress(.65+.16*n/total)})
        await drainView(world.renderer)
        if(cancelled())return
      }
      handset.draw(rt,chase(station,pullback),shot(aspect()),aspect(),1/24)
      for(const pose of [2.3,3.41,5.9,8.5]){
        if(cancelled())return
        if(compactGraphics)await drainView(world.renderer)
        const v=cabin(station,pullback+cabinSeconds(pose))
        await rt.render(v,reveal(v,pose,aspect()),1/fps,true,false)
      }
      if(cancelled())return
      await rt.render(chase(station,modern),shot(aspect()),1/24,true,!compactGraphics)
    })
    if(cancelled())return
    progress(.9)
    captureLock(station)
    // The normal cockpit handoff retains its exposure and therefore
    // bypasses coveredArrival. The pool and mist become visible only
    // metres after pull-away. Compile those passes behind the title.
    if(compactGraphics&&!restore)await rt.preparation.arrival(world,parked)
    if(keepGoing?.())await preload(keepGoing,interval)
    if(!cancelled())await paint(modern,1/fps,true)
  }
  async function roll(cancelled){
    // Measure ordinary work, without the full probe refresh in prepare.
    // One cold frame can include paging. Require two slow measurements
    // before using the existing opening relief. The final exposure holds
    // the exact first picture behind the cut, ready for the lens click.
    let slow=0
    for(let i=4;i>=0&&!cancelled();i--){
      const sample=await paint(modern-i/fps,1/fps,false)
      const ms=sample.gpu??sample.ms
      if(ms>(sample.gpu==null?60:1000/fps)&&++slow===2)quality.relieve(ms,true)
    }
  }
  async function finish(played){
    release()
    if(moved){
      handset.dispose()
      optics(5)
    }
    if(played&&start){
      await start(local?origin:parked,length)
      return
    }
    const changed=resize()
    if(moved||changed||restore){
      await rt.streaming
      await arrive()
    }
  }
  return {prefetch:report=>world.prefetch(station,0,report),prepare,roll,ignite,paint,finish,profile,release,
    get ignition(){return ignition}}
}
