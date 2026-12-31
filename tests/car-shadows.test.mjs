import {test} from 'node:test'
import assert from 'node:assert/strict'
import * as T from 'three/webgpu'
import {uniform,float,vec3} from 'three/tsl'
import {coachLight} from '../src/coach-light.js'

// Use the real WGSL builder and its platform-specific sampler selection.
// Stub only resource allocation and the empty depth passes in Node.
function renderer(compatibility){
  const r=new T.WebGPURenderer({canvas:{width:200,height:300}})
  r._initialized=true
  r._bindings={getSharedBindGroup:g=>g}
  r.backend.renderer=r
  r.backend.compatibilityMode=compatibility
  r.backend.device={
    features:new Set(compatibility?[]:['core-features-and-limits']),queue:{writeBuffer(){},submit(){}},
    createShaderModule(){},createBindGroupLayout(){},createBuffer(){},createBindGroup(){},
    createPipelineLayout(){},createSampler(){},createRenderPipeline(){return {getBindGroupLayout(){}}},
    createCommandEncoder:()=>({beginRenderPass:()=>({setPipeline(){},setBindGroup(){},end(){}}),finish(){}})
  }
  r.initTexture=m=>{r.backend.get(m).texture={createView(){}}}
  return r
}

for(const agent of ['Android','iPhone','Compatibility'])for(const quality of ['low','medium','high']){
  test(`${agent} ${quality} car and coach shadow samplers match the generated WGSL`,async t=>{
    const compatibility=agent==='Compatibility'
    const globals={navigator:{userAgent:agent},location:{search:'?gpuRetry'},
      GPUShaderStage:{VERTEX:1,FRAGMENT:2},GPUBufferUsage:{UNIFORM:64,STORAGE:128,COPY_DST:8}}
    for(const [name,value] of Object.entries(globals)){
      const previous=Object.getOwnPropertyDescriptor(globalThis,name)
      Object.defineProperty(globalThis,name,{value,configurable:true})
      t.after(()=>previous?Object.defineProperty(globalThis,name,previous):delete globalThis[name])
    }
    const {sunMaps}=await import('../src/sun.js')
    const r=renderer(compatibility),scene=new T.Scene()
    const light={dir:uniform(new T.Vector3(.5,.5,.5)),chart:float(0),work:0,sun:new T.DirectionalLight(),
      sunColor:vec3(1),coachFill:vec3(1),axle:vec3(0),direct:()=>float(1),shadows:float(1)}
    const sun=sunMaps(r,light,quality)
    const car=new T.Mesh(new T.BoxGeometry(),new T.MeshStandardNodeMaterial())
    const coat=new T.Mesh(car.geometry,new T.MeshPhysicalNodeMaterial())
    coachLight(car,light)
    sun.render(scene,{car,coachwork:new Set([coat])},true,
      {light(){},draw(){return 0}},{shadow(){return 0}},{cull(){},parts:[]})
    coat.material.fragmentNode=light.sun.shadow.shadowNode
    for(const mesh of [car,coat]){
      const builder=r.backend.createNodeBuilder(mesh,r)
      builder.scene=scene
      builder.camera=new T.PerspectiveCamera()
      builder.build()
      const code=builder.fragmentShader
      assert.match(code,mesh===car?/fn coachLight\b/:/fn chaseLight\b/)
      if(mesh===car){
        assert.match(code,/fn coachShadow\b/)
        assert.match(code,/fn ridgeAtCar\b/)
      }
      if(compatibility){
        assert.match(code,/var \w+\s*:\s*texture_2d<f32>/)
        assert.doesNotMatch(code,/\btexture_depth_2d\b/)
      }else assert.match(code,/var \w+\s*:\s*texture_depth_2d\b/)
      if(agent==='Android'||compatibility){
        assert.match(code,/\btextureLoad\b/)
        assert.doesNotMatch(code,/\bsampler_comparison\b|\btextureSampleCompareLevel\b/)
      }else{
        assert.match(code,/var \w+\s*:\s*sampler_comparison\b/)
        assert.match(code,/\btextureSampleCompareLevel\b/)
      }
    }
  })
}
