import {allocationFailure} from './gpu-allocation.js'
import {gridView} from './grid-view.js'
import {compactGraphics,picture} from './picture.js'
import {secondaryViews} from './develop.js'
import {coachLight} from './coach-light.js'
import {GraphicsError,graphicsDetail,watchGraphics,requestGraphicsDevice,fullTextureSlots} from './graphics.js'
import {compactUniformWrites,reserveDetail,transientPrograms} from './gpu.js'
import {retireMesh} from './warmup.js'
import {deltaBlocks} from './floodplain.js'
import {BLOCK} from './mountain-grid.js'
import {neighborhood,requests} from './requests.js'
import {terrainLayer,groundView,stageTerrain} from './relief.js'
import {shade} from './shade.js'
import {probes} from './probes.js'
import {portals} from './portals.js'
import {grass} from './grass.js'
import {populations} from './instances.js'
import {pavement} from './pavement.js'
import {radiance} from './irradiance.js'
import {sunMaps} from './sun.js'
import * as T from 'three/webgpu'
import {assets,releaseMaps} from './assets.js'
import {regional,regionsAt,sharedLoad,surveyLayers,nearFalls,waterReach,terrainReach,imminent} from './route-assets.js'
import { lighting } from './light.js'
import { massif } from './massif.js'
import { outcrops,simplifierReady } from './outcrops.js'
import { nature,woodland } from './nature.js'
import { automobile } from './automobile.js'
import { probeHeight } from './finish.js'
import { surface,surfaceMaterials,groundVariant } from './materials.js'
import { water } from './water.js'
import { roadside } from './highway.js'
import { frame,TILE,originAt,mod,LENGTH } from './route.js'

export async function prepare(canvas,width,height,loading,quality='film'){
  loading?.stage('webgpu')
  let gpu
  try{gpu=navigator.gpu}
  catch(error){throw new GraphicsError('WebGPU access failed. '+graphicsDetail(error),{cause:error})}
  const device=await requestGraphicsDevice(gpu,loading?.recovering,loading?.onAdapter)
  const manager=new T.LoadingManager()
  const {signal}=manager.abortController
  let renderer,worker,configured=false,disposed=false
  function dispose(){
    if(disposed)return
    disposed=true
    manager.abort()
    worker?.terminate()
    // Three leaves externally supplied devices alive. Abort first so our
    // own destruction cannot turn an unrelated failure into a restart.
    if(!renderer)return device.destroy()
    renderer.dispose().finally(()=>device.destroy()).catch(error=>console.warn('Renderer cleanup failed',error))
  }
  try{
    const context=canvas.getContext('webgpu')
    if(!context)throw new Error('The browser did not provide a WebGPU canvas context.')
    renderer=new T.WebGPURenderer({canvas,context,device,reversedDepthBuffer:true,antialias:false,alpha:false})
    // We need compute pipelines. Keep the original initialization error
    // instead of allowing r188 to silently switch this canvas to WebGL.
    renderer._getFallback=null
    if(loading?.onDeviceLost)watchGraphics(renderer,info=>{
      if(signal.aborted)return
      manager.abort()
      // Firefox can stop painting and dispatching clicks while the
      // canvas waits for a frame from the lost device. Release that
      // surface before showing Resume, even if the driver has reset.
      try{context.unconfigure()}catch{}
      loading.onDeviceLost(info)
    },device,loading.signal)
    renderer.setSize(width,height,false)
    // Alpha stores scene coverage up to the sky draw in light.js.
    renderer.setClearAlpha(0)
    renderer.outputColorSpace=T.LinearSRGBColorSpace
    renderer.toneMapping=T.NoToneMapping
    renderer.shadowMap.enabled=true
    renderer.shadowMap.type=T.PCFShadowMap
    await renderer.init()
    signal.throwIfAborted()
    // Three configures the surface lazily on first use. Fail before the
    // terrain worker and model downloads if this driver rejects it.
    let invalid
    device.pushErrorScope('validation')
    try{renderer.getContext()}finally{invalid=await device.popErrorScope()}
    signal.throwIfAborted()
    if(invalid)throw invalid
    configured=true
    worker=new Worker(new URL('./tiles.worker.js',import.meta.url),{type:'module'})
    const world=await assemble(renderer,worker,manager,width,height,loading,quality)
    world.dispose=dispose
    return world
  }catch(error){
    dispose()
    if(!configured)throw new GraphicsError('WebGPU couldn’t initialize the display. '+graphicsDetail(error),{cause:error})
    throw error
  }
}
async function assemble(renderer,worker,manager,width,height,loading,quality){
  const request=requests(worker,buf=>{
    if(buf.bore!==undefined){
      if(!a['powder-n'])return regions.pass().then(()=>cuttings.install(buf))
      return cuttings.install(buf)
    }
    if(buf.key!==undefined)return reflection.install(buf)
    // At a lap seam a trailing tile can straddle the last stand.
    if(!shapes.pine0&&(buf.snowy||Object.keys(buf.placements).some(k=>k.startsWith('pine')||k==='windfall')))
      return regions.pass().then(()=>addTile(buf))
    addTile(buf)
  })
  const {signal}=manager.abortController
  const stop=()=>request.stop('The graphics device disconnected.')
  if(loading?.onDeviceLost)signal.addEventListener('abort',stop,{once:true})
  else renderer.backend.device.lost.then(stop)
  // Generate just the opening corridor while its media are in flight.
  const compact=compactGraphics&&quality!=='film'
  const views=secondaryViews(renderer,compact)
  if(compact){
    transientPrograms(renderer.backend,signal)
    worker.postMessage({compact:true})
  }
  if(loading)for(const job of neighborhood(loading.start,true))request.prefetch(job)
  const compression=!new URLSearchParams(location.search).has('rawRoad')
  function onSurvey(data){
    if(!data.length||data.length%BLOCK)throw new Error('Incomplete terrain survey.')
    const delta=deltaBlocks(data)
    worker.postMessage({delta},[delta.buffer])
  }
  const ready=assets({progress:loading?.download,film:quality==='film',compact,start:loading?.start,
    renderer,compression,manager,onSurvey})
  const [library]=await Promise.all([ready,simplifierReady]).catch(error=>{
    request.stop(error.message)
    throw error
  })
  const a=library.maps
  compactUniformWrites(renderer.backend)
  await loading?.stage('landscape')
  quality=loading?.quality||quality
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,width/height,.06,41000)
  const light=lighting(scene,a,renderer,quality),sun=sunMaps(renderer,light,quality),peaks=massif(scene,a,light,renderer,compact)
  await loading?.stage('lighting')
  const cubeSize=q=>picture(q).cube
  const edge=cubeSize(quality)
  const cube=new T.CubeRenderTarget(edge,{depthTexture:new T.CubeDepthTexture(edge,T.FloatType),type:T.HalfFloatType,generateMipmaps:true,minFilter:T.LinearMipmapLinearFilter})
  if(compact){
    const path=cube.texture.clone()
    path.name='path'
    path.generateMipmaps=false
    path.minFilter=T.LinearFilter
    path.renderTarget=cube
    cube.texture.name='output'
    cube.textures.push(path)
  }
  const changedFaces=new Set()
  const probe=new T.CubeCamera(.45,41000,cube)
  const bounce=radiance(renderer,scene,light,cube)
  const crowns=shade(renderer,light)
  const volume=probes(renderer,light,sun)
  const pavementCache=pavement(renderer,compression,compact)
  a.wear=pavementCache.pages
  a.bead=pavementCache.normal
  a.roughness=pavementCache.roughness
  await loading?.stage('road')
  const limited=renderer.backend.device.limits.maxSampledTexturesPerShaderStage<fullTextureSlots
  const mats=surfaceMaterials(a,light,cube.texture,limited)
  const shapes=nature(a,light)
  if(a.sprays)Object.assign(shapes,Object.fromEntries(woodland(a,light)))
  const regions={}
  for(const [key,files] of Object.entries(regional)){
    regions[key]=sharedLoad(async report=>{
      if(a[files[0]])return
      const maps=await library.load(files,report)
      try{
        signal.throwIfAborted()
        if(key==='pass'){
          const trees={}
          for(const [name,tree] of woodland(maps,light)){
            trees[name]=tree
            await new Promise(resolve=>setTimeout(resolve,32))
            signal.throwIfAborted()
          }
          Object.assign(shapes,trees)
        }
        if(key==='cirque')peaks.install({...a,...maps})
        Object.assign(a,maps)
      }catch(error){
        releaseMaps(maps)
        throw error
      }
    })
  }
  let cascade
  const falls=sharedLoad(async()=>{
    const {waterfalls}=await import('./cascades.js')
    signal.throwIfAborted()
    cascade=await waterfalls(scene,a,light,renderer,quality==='film')
  })
  function prerequisites(s,lead=0,report){
    const work=[]
    for(const key of regionsAt(s,lead))if(!a[regional[key][0]])work.push(regions[key](report))
    if(!cascade&&nearFalls(s,lead))work.push(falls())
    return work
  }
  const requireRegion=s=>Promise.all(prerequisites(s))
  function prefetch(s,lead,report){
    // A speculative failure will retry at the next tile. Only required
    // regions can surface a connection error to the driver.
    return Promise.all(prerequisites(s,lead,report)).catch(()=>{})
  }
  async function refine(priority){
    await new Promise(resolve=>setTimeout(resolve,2750))
    // A full-size slopes layer alone can be larger than the entire lake
    // survey. Give an active title transfer first use of a slow link.
    await priority?.()
    for(const layer of surveyLayers){
      await new Promise(resolve=>setTimeout(resolve,320))
      if(signal.aborted)return
      let maps
      try{
        maps=await library.upgrade(layer)
        signal.throwIfAborted()
        await reserveDetail(renderer.backend.device,()=>{
          for(const map of Object.values(maps))renderer.initTexture(map)
        })
        await renderer.backend.device.queue.onSubmittedWorkDone()
        signal.throwIfAborted()
        peaks.upgrade(maps)
      }catch(error){
        if(maps)releaseMaps(maps)
        if(signal.aborted)return
        console.warn('Keeping reduced terrain detail for '+layer.join(', '),error)
        if(allocationFailure(error))return
      }
    }
  }
  await loading?.yieldForInput()
  Object.assign(shapes,outcrops(a,light))
  await loading?.yieldForInput()
  Object.assign(shapes,roadside(a,light))
  const cuttings=portals(scene,a,light,mats)
  const reflection=water(scene,a,light,cube.texture,renderer,quality==='film',views)
  await loading?.stage('car')
  const auto=automobile(scene,a,cube.texture,light,views)
  if(compact)coachLight(auto.car,light,renderer.library)
  await loading?.stage('plants')
  const meadow=grass(renderer,scene,light,a)
  const props=populations(renderer,scene,sun,shapes,meadow.cards)
  const corridor=new Map()
  const grids=gridView(renderer)
  const stage=stageTerrain(renderer,grids)
  const terrain=groundView(corridor)
  scene.onBeforeRender=(_,root,camera,target)=>{
    // A detached visitor borrows the scene lights for compilation.
    // Only a world view should rebuild the terrain visibility lists.
    if(root!==scene)return
    const device=renderer.backend.device
    const encoder=device.createCommandEncoder({label:'View / visibility'})
    grids.begin(camera)
    terrain(camera,target,grids,light.detail)
    if(reflection.group.visible){
      for(const w of reflection.group.children)if(w.visible)grids.submit(w,w.position.z)
    }
    grids.finish(encoder)
    peaks.cull(camera,target,encoder)
    // Far trees append to the meadow silhouettes for this view.
    meadow.cull(camera,target,encoder)
    props.camera(camera,target,encoder,light.detail)
    device.queue.submit([encoder.finish()])
  }
  function addTile(buf){
    const group=new T.Group()
    // The next world update places the tile relative to the car and
    // opens it only when it has entered the visible corridor.
    group.visible=false
    const material=mats[groundVariant(buf)]
    const ground=terrainLayer(surface(buf.ground,material),buf.ground)
    const road=surface(buf.road,mats.road)
    road.userData.damp=buf.road.state.some((v,i)=>i%4===0&&v>0)
    if(road.userData.damp)road.material=mats.damp
    group.add(road,ground)
    scene.add(group)
    const items=props.collect(buf)
    corridor.set(buf.id,{group,ground,road,items,grass:buf.grass,tussocks:buf.tussocks,sward:buf.sward,
      shrubs:buf.shrubs,highCrowns:buf.highCrowns,conifers:buf.conifers,points:buf.points,sod:buf.sod})
  }
  function missing(job){
    if(typeof job==='number')return !corridor.has(job)
    if(job.bore!==undefined)return !cuttings.has(job.bore)
    return !reflection.has(job.water,job.lap)
  }
  function stream(s,arrival=true,progress) {
    const id=Math.floor(s/TILE)
    if(compact)reflection.trim(s)
    const pending=prerequisites(s)
    for(const job of neighborhood(s,arrival)){
      if(missing(job))pending.push(request(job))
    }
    for(const [key,{group}] of corridor){
      if(key<id-5||key>id+12){
        group.removeFromParent()
        group.traverse(m=>{
          // r188 caches each mesh in RenderObjects, even after removal
          // from the scene. Release those references and the separate
          // geometry buffers. Ground and road materials stay shared.
          if(!m.isMesh)return m.dispose()
          retireMesh(m,()=>{
            m.dispose()
            if(!m.userData.shared)m.geometry.dispose()
          })
        })
        corridor.delete(key)
      }
    }
    if(!progress)return Promise.all(pending)
    let done=0
    progress(0,pending.length)
    return Promise.all(pending.map(job=>job.then(()=>progress(++done,pending.length))))
  }
  function landmarks(s,visit){
    const station=mod(s,LENGTH)
    peaks.prepare(station,visit)
    cuttings.prepare(station,visit)
    cascade?.prepare(station,visit)
    for(const w of reflection.group.children){
      const {middle,half,lap}=w.userData
      visit(w,middle+lap*LENGTH-half-waterReach-s)
    }
  }
  function approach(s,enqueue,cold){
    landmarks(s,(mesh,distance)=>{if(imminent(distance,cold))enqueue(mesh)})
    for(const [id,{ground,road,items}] of corridor){
      if(!imminent((id+.5)*TILE-s-terrainReach))continue
      enqueue(ground)
      enqueue(road)
      if(road.userData.damp)enqueue(road,false,true,mats.road)
      props.prepare(items,enqueue,true)
    }
  }
  const representatives=new Map()
  const rearReach=630
  function prepareAhead(s,{enqueue,leading,vehicle},departure){
    prefetch(s,1550)
    landmarks(s,(mesh,distance)=>distance>=0?leading(mesh):enqueue(mesh))
    // The first rear-view mirror can see the inlet behind the car.
    // Include these passes in the camera-change barrier before queuing
    // the rest of the corridor, which need not delay a camera cut.
    if(departure)vehicle(auto,departure.cold)
    // Three uploads every vertex attribute of a compile target, even
    // with a cached pipeline. Keep one resident tile per material and
    // leave the other leading tiles to stageTerrain's paced uploads.
    for(const [material,mesh] of representatives)if(!mesh.parent?.parent)representatives.delete(material)
    for(const [id,{ground,road,items}] of corridor){
      // The trailing tile at station zero belongs to the previous
      // coastline. Its shaders can never enter the travelling view.
      const distance=(id+.5)*TILE-s
      if(distance<=-rearReach)continue
      if(distance>=terrainReach)props.prepare(items,leading,true)
      props.prepare(items,enqueue)
      if(!representatives.has(ground.material))representatives.set(ground.material,ground)
      if(!representatives.has(mats.road))representatives.set(mats.road,road)
      if(road.userData.damp&&!representatives.has(mats.damp))representatives.set(mats.damp,road)
    }
    for(const [material,mesh] of representatives){
      const queue=mesh.parent.visible?enqueue:leading
      queue(mesh,true,true,material)
    }
  }
  function update(state,time,jitter,arrival){
    const preflight=arrival==='preflight'
    const s=state.s,r=frame(s),origin=originAt(s)
    state.origin=origin
    light.origin.value=origin
    if(!preflight)pavementCache.update(s)
    // Start the full cloud atlas before the native compiler fills up.
    // The first visible view can then advance a single strip at a time.
    light.update(r,s,time,jitter,preflight&&!compact)
    light.cabinFill.value=state.cockpit?(state.open?.28:1):0
    auto.update(state,r)
    auto.visitors?.update(state)
    // A late worker or a seek can land anywhere in a tile. Keep
    // staging plants until ready, even in the second half. On arrival
    // close to a boundary, do the remaining uploads behind the cover.
    const centre=Math.floor(s/TILE)
    const live=quality!=='film'&&!preflight
    const offset=s-centre*TILE
    // Even a full planting buffer takes at most 30 upload frames
    // (35 m at maximum speed). Leave some headroom for a missed frame.
    const complete=arrival==='start'&&TILE-offset<40
    meadow.roots(s,corridor,live&&(complete?'complete':true))
    crowns(s,corridor)
    reflection.update(s,origin)
    cuttings.update(s,origin)
    cascade?.update(s,time,origin)
    for(const [id,{group,ground}] of corridor){
      ground.visible=true
      const dist=(id+.5)*TILE-s
      group.position.z=origin-id*TILE
      group.visible=dist> -rearReach&&dist<terrainReach
    }
    props.update(corridor,origin,s)
    if(live&&offset>=82){
      const future=corridor.get(centre+11)
      stage(future?.group.visible?null:future,complete)
    }
    sun.stats=sun.render(scene,auto,!!jitter,props,meadow,peaks)
    volume.update(s,corridor,!!jitter)
    return r
  }
  let refreshCube=false
  function preset(q){
    if(q===quality)return
    quality=q
    // Standard materials do not observe the raw texture bindings in the
    // custom shadow node. Evict only their compiled object records so the
    // first newly sized exposure cannot bind a previous shadow view.
    const changed=new Set()
    scene.traverse(m=>{
      if(m.isMesh&&m.material.isMeshStandardMaterial&&!m.material.isNodeMaterial)changed.add(m.material)
    })
    for(const finish of changed)finish.dispose()
    sun.preset(q)
    light.preset(q)
    const edge=cubeSize(q)
    cube.setSize(edge,edge)
    refreshCube=true
    return changed
  }
  function positionProbe(){
    probe.position.copy(auto.car.position)
    probe.position.y+=probeHeight
    probe.updateMatrixWorld()
    if(probe.coordinateSystem!==renderer.coordinateSystem){
      probe.coordinateSystem=renderer.coordinateSystem
      probe.updateCoordinateSystem()
    }
  }
  function probing(active){
    if(auto.visitors)auto.visitors.roadside.visible=!active&&auto.visitors.roadside.children.some(o=>o.visible)
    auto.car.visible=reflection.group.visible=!active
    // The road can reflect this probe, so it must use its uncoated
    // chip seal while the sky and the waterfall are being captured.
    for(const {road} of corridor.values())if(road.userData.damp)road.material=active?mats.road:mats.damp
  }
  function reflect(face=-1){
    if(refreshCube){face=-1;refreshCube=false}
    positionProbe()
    probing(true)
    try{
      views.draw(()=>{
        if(face<0)return probe.update(renderer,scene)
        // In r188 the default mip builder refreshes every array layer.
        // Restrict it to the one face that has changed this exposure.
        changedFaces.clear()
        changedFaces.add(face)
        renderer.backend.get(cube.texture).mipmapLayers=changedFaces
        renderer.setRenderTarget(cube,face)
        renderer.render(scene,probe.children[face])
      })
    }finally{
      probing(false)
    }
    bounce.project(face<0)
  }
  return {preset,scene,props,camera,renderer,views,light,sun,auto,pavementCache,volume,cube,probe,bounce,reflection,reflect,stream,update,peaks,corridor,assets:a,prepareAhead,signal,
    refine:library.upgrade&&refine,requireRegion,prefetch,approach,get mist(){return cascade?.mist},get needsProbe(){return refreshCube}}
}
