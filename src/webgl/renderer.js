import * as T from 'three/webgpu'
import {frame,originAt} from '../route.js'
import {frameCar} from '../lens.js'
import {GraphicsError} from '../graphics.js'
import {assets} from './assets.js'
import {glDimensions} from './budget.js'
import {opening} from './opening.js'
import {daylight} from './surfaces.js'
import {valley} from './valley.js'
import {targa} from './targa.js'

export const dimensions=()=>glDimensions()

export async function realtime(canvas,width,height,loading){
  const {context,onDeviceLost,signal:loadingSignal}=loading
  const life=new AbortController()
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(36,width/height,.059,41000)
  const profile={scale:1,frame:0,gpu:null,cpu:0,ms:0,draws:0,paving:0}
  let renderer,terrain,auto,fault
  function dispose(){
    if(life.signal.aborted)return
    life.abort()
    terrain?.dispose()
    scene.traverse(o=>{
      o.dispose()
      o.geometry?.dispose()
      o.material?.dispose()
    })
    scene.clear()
    renderer?.dispose().catch(error=>console.warn('Renderer cleanup failed',error))
  }
  function resize(w,h){
    Object.assign(profile,{w,h,width:w,height:h})
    camera.aspect=w/h
    camera.updateProjectionMatrix()
    renderer.setSize(w,h,false)
  }
  function check(){
    if(fault)throw fault
    if(context.isContextLost())throw new GraphicsError('The WebGL 2 context was lost.')
  }
  try{
    await loading.stage('webgl')
    renderer=new T.WebGPURenderer({canvas,context,forceWebGL:true,alpha:false,antialias:false,
      logarithmicDepthBuffer:true,outputBufferType:T.UnsignedByteType})
    renderer.outputColorSpace=T.LinearSRGBColorSpace
    renderer.debug.onShaderError=(gl,program,vertex,fragment)=>{
      fault=new GraphicsError([gl.getProgramInfoLog(program),gl.getShaderInfoLog(vertex),
        gl.getShaderInfoLog(fragment)].filter(Boolean).join(' ')||'A WebGL 2 shader failed.')
    }
    renderer.onDeviceLost=info=>{
      if(life.signal.aborted)return
      fault=new GraphicsError('WebGL 2 was interrupted. '+(info.message||''))
      if(loadingSignal.aborted)onDeviceLost(fault)
    }
    await renderer.init()
    // r188 polls KHR_parallel_shader_compile forever when a lost
    // context returns null. Its regular, time-sliced compile path
    // still yields between objects and lets us interrupt on loss.
    renderer.backend.parallel=null
    resize(width,height)
    check()
  }catch(error){
    dispose()
    throw new GraphicsError(error.message)
  }
  const light=daylight()
  try{
    const a=await assets(loading)
    check()
    await loading.stage('landscape')
    terrain=valley(scene,a,light)
    await loading.stage('car')
    auto=targa(scene,a,light)
    await loading.stage('camera')
    check()
  }catch(error){
    dispose()
    throw error
  }

  function aim(v,shot){
    check()
    v.cockpit=!!shot.cockpit
    v.origin=originAt(v.s)
    const r=frame(v.s)
    auto.car.visible=!shot.forward
    auto.update(v,r)
    light.update(r,auto,v)
    frameCar(camera,v,shot)
    terrain.update(v.s,v.origin,camera)
  }
  async function render(v,shot){
    const started=performance.now()
    aim(v,shot)
    renderer.render(scene,camera)
    check()
    profile.frame++
    profile.cpu=profile.ms=performance.now()-started
    profile.draws=renderer.info.render.drawCalls
    return {ms:profile.ms,cpu:profile.cpu,gpu:null}
  }
  async function preflight(v,shot,report){
    await terrain.stream(v.s,(i,n)=>report('chunks',i,n))
    aim(v,shot)
    await report('shaders')
    await renderer.compileAsync(scene,camera,null,({loaded,total})=>{
      check()
      report('shaders',loaded,total)
    })
    check()
    await report('frame')
    await render(v,shot)
    const error=context.getError()
    if(error===context.OUT_OF_MEMORY)throw new GraphicsError('There isn’t enough memory to draw this view.')
    if(error!==context.NO_ERROR)throw new GraphicsError('WebGL 2 could not draw the first frame ('+error+').')
  }
  return {profile,opening,resize,preflight,render,freeze:render,
    stream:terrain.stream,get streaming(){return terrain.streaming},
    suspend:terrain.suspend,resume:terrain.resume,
    world:{auto,scene,camera,renderer,light,dispose,signal:life.signal}}
}
