import {ViewBudget} from './budget.js'
import {waterMeter} from './reflection-meter.js'
import {finishWork,stopwatch,compileView,compileVisitor,drainView} from './gpu.js'
import {motion,temporal} from './temporal.js'
import {prepare} from './world.js'
import {frameCar} from './lens.js'
import {sealFilter,optics,shadowTravel} from './optics.js'
import {sunSample} from './develop.js'
import {pixels} from './cadence.js'
import {TILE} from './route.js'
import {warmup} from './warmup.js'
import {vehicleView} from './director.js'
import {compactGraphics} from './picture.js'

const faces=[5,0,4,1,2,3]
export function dimensions(quality){
  return pixels(Math.max(1,innerWidth),Math.max(1,innerHeight),devicePixelRatio||1,quality)
}
export async function realtime(canvas,width,height,loading,quality='high'){
  const world=await prepare(canvas,width,height,loading,quality)
  try{
    await loading?.stage('camera')
    if(loading){
      // A reset while uploading the scene can arrive one GPU poll
      // after the last submission. Drain those uploads and let the
      // loss handler run before allocating the camera pipelines.
      loading.signal.throwIfAborted()
      await finishWork(world.renderer.backend.device.queue,'the scene uploads')
      await loading.yieldForInput()
      loading.signal.throwIfAborted()
      const size=dimensions(loading.quality)
      width=size.width
      height=size.height
      world.renderer.setSize(width,height,false)
      world.camera.aspect=width/height
    }
    return createView(world,width,height)
  }catch(error){
    world.dispose()
    throw error
  }
}
function createView(world,width,height){
  const {renderer,camera,scene}=world
  const timer=stopwatch(renderer.backend.device)
  const budget=new ViewBudget()
  const meter=waterMeter(renderer)
  renderer.info.autoReset=false
  renderer.frameAutoUpdate=false
  camera.coordinateSystem=renderer.coordinateSystem
  camera._reversedDepth=true
  // Three keys render contexts on MRT identity. Keep this node (and
  // thus every mesh binding) across display and dynamic size changes.
  const history=motion(world.auto.coachwork)
  if(world.views.compact)world.views.channels=history.channels
  let temporalPass=temporal(renderer,width,height,world.auto,history,world),previousTile=-Infinity,frame=0
  const profile={cpu:0,ms:0,draws:0,width,height,w:width,h:height,paving:0,frame:0,scale:1}
  let streaming=null,fault=null
  function resize(w,h){
    if(profile.width===w&&profile.height===h)return
    temporalPass.dispose()
    renderer.setSize(w,h,false)
    camera.aspect=w/h
    temporalPass=temporal(renderer,w,h,world.auto,history,world)
    Object.assign(profile,{width:w,height:h,w,h,scale:1})
  }
  function scale(factor=1){
    const w=Math.round(profile.width*factor),h=Math.round(profile.height*factor)
    if(profile.w===w&&profile.h===h)return
    temporalPass.size(w,h)
    Object.assign(profile,{scale:factor,w,h})
  }
  async function stream(s,arrival=true,progress){
    previousTile=Math.floor(s/TILE)
    await world.stream(s,arrival,progress)
    if(!arrival&&travelling)world.prepareAhead(s,preparation)
  }
  // Hidden views need every pipeline, including mirrors and the probe.
  // Leave view-dependent texture synthesis and the second reflection
  // bounce for the actual starting station under the loading screen.
  async function preflight(v,shot,report=()=>{}){
    await stream(v.s,true,(n,total)=>report('chunks',n,total))
    await report('probe')
    const start=performance.now()
    const count=await compileView(renderer,()=>render(v,shot,1/24,true,true,1,0,report))
    // Even an async pipeline can block WebKit's GPU process for several
    // frames on a cold Metal cache. Measure compilation, not the download.
    profile.cold=compactGraphics&&count>0&&performance.now()-start>count*150
    return count
  }
  // Compact views share the driving lens's velocity layout. Desktop
  // reflections still have their own single-output variant.
  async function prepareVisitor(group,mode=3){
    const {mirror}=world.reflection
    const target=temporalPass.image
    if(mode&1)await history.targets.compile(target,()=>compileVisitor(renderer,group,scene,camera,target,history.channels))
    if(!world.views.compact&&mode&2)await compileVisitor(renderer,group,scene,mirror.view,mirror.image)
  }
  let travelling=false
  let lastExposure=0,pendingFrames=0,presented=0
  const idle=()=>performance.now()-lastExposure>145
  function canStart(promoted){
    // Give Skip two seconds of submitted AND retired pictures before
    // warming optional views. A paused camera can use the idle device.
    if(pendingFrames)return false
    return promoted||presented>=48||idle()
  }
  const preparation=warmup(prepareVisitor,world.signal,e=>{fault=e},()=>
    idle()||Math.max(profile.cpu,profile.gpu??profile.ms)<34,compactGraphics?canStart:null,world.views.compact)
  function resume(s){
    if(travelling)return
    travelling=true
    presented=0
    // The first cinematic cut, the mirrors and the next roadside
    // batches can compile between driving frames.
    world.prepareAhead(s,preparation,profile)
    preparation.resume()
  }
  function suspend(){
    travelling=false
    return preparation.suspend()
  }
  const preparedViews=new Set()
  function waitForCamera(shot){
    return !preparedViews.has(vehicleView(shot))&&preparation.expedite()
  }
  function preset(quality){
    const changed=world.preset(quality)
    if(!changed?.size)return
    preparedViews.clear()
    preparation.invalidate(world.scene,changed)
  }
  async function render(v,shot,dt=1/24,cut=false,refresh=false,shutter=1,pending=0,preflight=false,still){
    const start=performance.now()
    lastExposure=start
    const tile=Math.floor(v.s/TILE)
    if(fault)throw fault
    if(previousTile!==tile){
      streaming=stream(v.s,false)
      streaming.catch(e=>{fault=e})
    }
    const stop=timer()
    renderer.updateFrame(dt)
    renderer.info.reset()
    v.cockpit=!!shot.cockpit
    if(!v.intro){
      const view=vehicleView(shot)
      preparedViews.add(view)
      if(view==='exterior')preparedViews.add('bonnet')
    }
    // A paused exposure uses one fixed set of reflections and its own
    // sample count. Leave the moving view's budget and cadence intact.
    const plan=still?
      {full:refresh,work:0,detail:0,face:null,mirror:refresh&&v.cockpit,wing:refresh,water:refresh}:
      budget.next(profile.scale,pending,cut,refresh,v.cockpit)
    // A parked camera can pan without moving the vehicle, the probe
    // or either mirror. The cut has already populated all three. Keep
    // drawing the lake through the moving lens once the driver looks up.
    if(shot.parked&&!plan.full&&!cut&&!still){
      plan.face=null
      plan.mirror=plan.wing=false
      if(shot.enclosed)plan.water=false
    }
    profile.work=world.light.work=plan.work
    world.light.detail=plan.detail
    // A new corridor fills all twelve pavement pages. On a phone,
    // retire those mip passes before the first sky, shadows and camera
    // programs, while the loading surface is still inexpensive.
    if(compactGraphics&&preflight){
      world.pavementCache.update(v.s)
      await drainView(renderer)
    }
    world.update(v,v.time,still&&sunSample(still.index),preflight?'preflight':refresh?'start':null)
    // A short exposure catches the passing driver's hand or the
    // orange lining of the first upstroke. Ease back to the 180°
    // shutter as the lens returns to the road.
    if(v.visits?.other?.wave)shutter*=1-.67*v.visits.other.wave
    if(shot.follow)shutter*=1-.69*shot.follow
    shadowTravel(world.sun.travel,world.auto.car.quaternion,v.speed,shutter)
    camera.far=shot.enclosed?2.85:41000
    frameCar(camera,v,shot)
    const primary=frame
    // A quality switch allocates a new probe. Even a cabin cut that
    // would skip cube faces must populate it before painting the dash.
    const staging=compactGraphics&&(preflight||refresh)
    if(staging)await drainView(renderer)
    if(plan.full||world.needsProbe){
      world.reflect()
      if(staging)await drainView(renderer)
      if(!preflight&&!compactGraphics)world.reflect()
    }else if(plan.face!==null)world.reflect(faces[plan.face])
    if((preflight||staging)&&v.cockpit){
      // Let the loader report the actual work for each hidden mirror
      // view. Running frames still share a single visibility change.
      if(preflight)await preflight('rear')
      world.auto.dash.reflect(renderer,scene,false,true)
      if(staging)await drainView(renderer)
      if(preflight)await preflight('wing')
      world.auto.dash.reflect(renderer,scene,true,false)
      if(staging)await drainView(renderer)
    }else if(plan.mirror||plan.wing)world.auto.dash.reflect(renderer,scene,plan.wing,plan.mirror)
    const reuse=!still&&meter.view.reuse(frame,plan.full||cut,v.speed,dt)
    // Only terrain and sky are reflected at eye level on the road.
    // Avoid compiling the whole cockpit for the distant water plane.
    const car=world.auto.car,visible=car.visible
    let water
    try{
      if(compactGraphics)car.visible=false
      water=still&&!refresh?undefined:world.reflection.draw(camera,!plan.water||reuse)
    }finally{car.visible=visible}
    if(water&&staging)await drainView(renderer)
    if(water&&!still)meter.view.drawn=frame
    profile.water=water
    profile.surface=meter.view.area
    profile.nearest=meter.view.near
    const previews=renderer.info.render.drawCalls
    // The integration grid has display resolution even when its newest
    // stratum is coarse. Keep the land and asphalt sampled at that scale.
    world.light.sampleBias.value=Math.log2(profile.scale)-.153
    // The aggregate passes through several pixels during one exposure.
    // Widen its filter gradually with shutter travel, leaving the painted
    // lines, binder repairs, mirrors and stopped car at their own scales.
    world.light.sealBlur.value=sealFilter(v.speed,shutter)
    const {shell}=world.auto.dash
    const cropped=shell.primary(camera,shot)
    try{
      if(preflight){
        await temporalPass.compile(scene,camera,(n,total)=>preflight('shaders',n,total))
        await preflight('frame')
      }
      temporalPass.draw(scene,camera,dt,cut,shutter,v.speed,v.origin,optics(shot,camera.aspect),still,v.retro)
    }finally{
      if(cropped)shell.restore()
      world.light.sampleBias.value=0
      world.light.sealBlur.value=0
    }
    profile.draws=renderer.info.render.drawCalls+world.sun.stats.draws
    profile.views=previews
    profile.paving=world.pavementCache.perf.ms
    const complete=stop(still||water===undefined?null:meter.read(temporalPass.image,frame))
    const cpu=profile.cpu=performance.now()-start
    profile.frame=++frame
    pendingFrames++
    try{
      const gpu=await complete
      const ms=performance.now()-start
      profile.ms=ms
      profile.gpu=gpu
      presented++
      return {frame:primary,ms,cpu,gpu}
    }finally{pendingFrames--}
  }
  function freeze(v,shot,index,count){
    if(index===1)scale(1)
    return render(v,shot,1/24,index===1,index===1,0,0,false,{index,count})
  }
  return {world,budget,stream,preflight,prepareVisitor:preparation.visitor,preparation,waitForCamera,preset,resume,suspend,render,freeze,resize,scale,profile,get temporal(){return temporalPass},get streaming(){return streaming}}
}
