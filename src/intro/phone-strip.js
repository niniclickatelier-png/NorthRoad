import {fps} from './timeline.js'

// With two simultaneous views the GPU would need to re-stage the world,
// cast its shadows, reflect the lake and render the car twice per frame.
// Instead expose the moving handset in advance on this GPU. Only the
// part of the screen still visible in the shot pays for high resolution.
export function layout(sizes,limit,cap=Infinity){
  const bytes=n=>n*n*72*34*4
  // Fit the uncropped projected sizes first. Capping a close-up before
  // distributing the budget starves it and over-resolves the retreat.
  const fit=(n,q)=>Math.max(1,Math.min(cap,Math.floor(n*q)))
  const fits=q=>sizes.reduce((sum,n)=>sum+bytes(fit(n,q)),0)<=limit
  let scale=1
  if(!fits(1)){
    let lo=0,hi=1
    for(let i=0;i<18;i++){
      const q=(lo+hi)*.5
      if(fits(q))lo=q
      else hi=q
    }
    scale=lo
  }
  let offset=0
  const frames=sizes.map(n=>{
    const size=fit(n,scale)
    const frame={offset:offset/4,size}
    offset+=bytes(size)
    return frame
  })
  return {frames,bytes:offset}
}

// One positive HDR triplet per word, equivalent to R11G11B10F. The camera
// target remains RGBA16F as the atmosphere uses destination alpha. Never
// expose the data to CPU memory and never grade the phone picture twice.
const shader=`
@group(0) @binding(0) var<uniform> frame:vec4u;
@group(0) @binding(1) var<storage,read_write> reel:array<u32>;
@group(0) @binding(2) var source:texture_2d<f32>;
@group(0) @binding(3) var display:texture_storage_2d<rgba16float,write>;
fn index(p:vec2u)->u32{return frame.z+p.y*frame.x+p.x;}
fn pixel(p:vec2u)->vec2u{return p+vec2u(36u,17u)*frame.w;}
@compute @workgroup_size(8,8)
fn expose(@builtin(global_invocation_id) id:vec3u){
  if(any(id.xy>=frame.xy)){return;}
  let rgb=clamp(textureLoad(source,pixel(id.xy),0).rgb,vec3f(0.),vec3f(60000.));
  let rg=pack2x16float(rgb.rg);
  let blue=pack2x16float(vec2f(rgb.b,0.));
  let r=((rg&65535u)+8u)>>4u;
  let g=((rg>>16u)+8u)>>4u;
  let b=(blue+16u)>>5u;
  reel[index(id.xy)]=r|(g<<11u)|(b<<22u);
}
@compute @workgroup_size(8,8)
fn play(@builtin(global_invocation_id) id:vec3u){
  if(any(id.xy>=frame.xy)){return;}
  let raw=reel[index(id.xy)];
  let rg=unpack2x16float(((raw&2047u)<<4u)|(((raw>>11u)&2047u)<<20u));
  let b=unpack2x16float((raw>>22u)<<5u).x;
  textureStore(display,pixel(id.xy),vec4f(rg,b,1.));
}`

export async function phoneStrip(renderer,target,sizes,budget){
  const {device}=renderer.backend
  const texture=renderer.backend.get(target.texture).texture
  if(!texture||!(texture.usage&GPUTextureUsage.STORAGE_BINDING))return null
  const max=Math.min(budget,device.limits.maxStorageBufferBindingSize,device.limits.maxBufferSize)
  const {frames,bytes}=layout(sizes,max,target.height/34)
  if(bytes>max)return null
  const label='Endless Road / phone'
  // This cache is an optimization. A device can draw the live lens even
  // when the storage pipeline or the extra allocation is unavailable.
  let strip,params
  function dispose(){params?.destroy();strip?.destroy()}
  try{
    const module=device.createShaderModule({code:shader,label})
    const pipeline=entryPoint=>device.createComputePipelineAsync({label,layout:'auto',compute:{module,entryPoint}})
    const [capture,restore]=await Promise.all([pipeline('expose'),pipeline('play')])
    device.pushErrorScope('out-of-memory')
    let error
    try{
      strip=device.createBuffer({label,size:bytes,usage:GPUBufferUsage.STORAGE})
      params=device.createBuffer({label,size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
    }finally{error=await device.popErrorScope()}
    if(error){dispose();return null}
    return bind(capture,restore)
  }catch(e){
    dispose()
    console.warn('Using the live phone camera',e)
    return null
  }
  function bind(capture,restore){
    const data=new Uint32Array(4),view=texture.createView()
    const unit=target.height/34
    function stage(pipe,binding){
      const group=device.createBindGroup({label,layout:pipe.getBindGroupLayout(0),entries:[
        {binding:0,resource:{buffer:params}},{binding:1,resource:{buffer:strip}},{binding,resource:view}
      ]})
      return frame=>{
        const {size,offset}=frame
        data.set([72*size,34*size,offset,unit-size])
        device.queue.writeBuffer(params,0,data)
        const enc=device.createCommandEncoder({label})
        const pass=enc.beginComputePass({label})
        pass.setPipeline(pipe)
        pass.setBindGroup(0,group)
        pass.dispatchWorkgroups(Math.ceil(data[0]/8),Math.ceil(data[1]/8))
        pass.end()
        device.queue.submit([enc.finish()])
      }
    }
    const expose=stage(capture,2),play=stage(restore,3)
    return {bytes,frames,expose,play(time){
      const frame=frames[Math.round(time*fps)]
      if(!frame)return 0
      play(frame)
      return frame.size
    },dispose}
  }
}
