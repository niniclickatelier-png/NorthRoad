// Camera metering and two-radius optical diffusion, all before tone mapping.
// The meter stays on the GPU. The previous reading survives a change of the
// rendering resolution, even while the display resolution stays constant.
import * as T from 'three/webgpu'

const film=`
@group(0) @binding(0) var image:texture_2d<f32>;
@group(0) @binding(1) var result:texture_storage_2d<rgba16float,write>;
@group(0) @binding(2) var<storage,read_write> iris:array<f32>;
@group(0) @binding(3) var<uniform> frame:vec4f;
@group(0) @binding(4) var filterScene:sampler;
var<workgroup> moments:array<vec3f,128>;

fn read(p:vec2f) -> vec3f{return textureSampleLevel(image,filterScene,p,0.).xyz;}

@compute @workgroup_size(128) fn meter(@builtin(local_invocation_index) i:u32){
  var sum=vec3f(0.);
  for(var j=0u;j<18u;j++){
    let k=i+j*128u;
    let u=(vec2f(f32(k%64u),f32(k/64u))+.5)/vec2f(64.,36.);
    let d=u-vec2f(.48,.49);
    let w=exp(-dot(d,d)*5.8);
    let value=dot(read(u),vec3f(.211,.717,.072));
    // Centre-weight the subject. Include the whole frame when measuring
    // the bright tail. One chrome reflection must not stop down the lens.
    let bright=min(value,2.65);
    sum+=vec3f(log2(clamp(value,.008,1.2))*w,w,bright*bright);
  }
  moments[i]=sum;
  workgroupBarrier();
  for(var n=64u;n>0u;n/=2u){
    if(i<n){ moments[i]+=moments[i+n]; }
    workgroupBarrier();
  }
  if(i>0u){return;}
  let grey=moments[0].x/moments[0].y;
  // A graduated response keeps snow luminous, and retains the difference
  // between the cool shade of the pines and an open glacial valley.
  let bias=log2(.161)-grey;
  let sunny=.127*smoothstep(.2,.851,bias)*(1.-smoothstep(1.11,1.92,bias));
  let stops=clamp(bias*.59+.937*smoothstep(1.38,3.635,bias),-.34,2.78)-sunny;
  let k=select(1.-exp(-frame.x*mix(1.87,3.55,step(stops,iris[0]))),1.,frame.y>.5);
  let ev=mix(iris[0],stops,k);
  iris[0]=ev;
  // The stop at the bright end changes independently of the iris. Track
  // lighting in scene space, then apply the current iris to both readings.
  let energy=log2(max(.0001,1.122*sqrt(moments[0].z/2304.)));
  let rate=select(1.-exp(-frame.x*mix(2.17,4.91,step(iris[1],energy))),1.,frame.y>.5);
  iris[1]=mix(iris[1],energy,rate);
  let shoulder=clamp(.179*(iris[1]+ev+.521),0.,.456);
  textureStore(result,vec2i(0),vec4f(exp2(ev),grey,ev,shoulder));
}

@compute @workgroup_size(8,8) fn shine(@builtin(global_invocation_id) p:vec3u){
  let dims=textureDimensions(result);
  if(any(p.xy>=dims)){return;}
  let u=(vec2f(p.xy)+.5)/vec2f(dims);
  let sz=.293/vec2f(dims);
  var sum=vec3f(0.);
  for(var i=0;i<4;i++){
    let c=read(u+vec2f(select(-1.,1.,(i&1)==0),select(-1.,1.,i<2))*sz);
    let lum=max(max(c.x,c.y),c.z);
    let soft=smoothstep(.398,1.31,lum);
    sum+=c*(.027+.50*soft)*min(1.,6./max(.01,lum));
  }
  textureStore(result,p.xy,vec4f(sum*.25,1.));
}

@compute @workgroup_size(8,8) fn diffuse(@builtin(global_invocation_id) p:vec3u){
  let dims=textureDimensions(result);
  if(any(p.xy>=dims)){return;}
  let u=(vec2f(p.xy)+.5)/vec2f(dims);
  let step=frame.xy/vec2f(dims);
  var halo=read(u)*.122;
  for(var i=1;i<9;i++){
    let f=f32(i);
    let delta=step*(f*1.87-.67);
    let w=.106*exp(-.063*f*f)+.013;
    halo+=(read(u+delta)+read(u-delta))*w;
  }
  textureStore(result,p.xy,vec4f(halo,1.));
}
`
function storage(width,height){
  const t=new T.StorageTexture(width,height)
  t.type=T.HalfFloatType;t.generateMipmaps=false
  t.minFilter=t.magFilter=T.LinearFilter
  return t
}

export function stock(image,w,h){
  const light=storage(1,1), W=Math.ceil(w/4), H=Math.ceil(h/4)
  const glow=storage(W,H), temp=storage(W,H)
  const buffers=[]
  let jobs,params
  function prepare(renderer) {
    const device=renderer.backend.device
    const buffer=(usage=GPUBufferUsage.UNIFORM)=>{
      const b=device.createBuffer({size:16,usage:usage|GPUBufferUsage.COPY_DST})
      buffers.push(b)
      return b
    }
    const iris=buffer(GPUBufferUsage.STORAGE)
    const sampler=device.createSampler({magFilter:'linear',minFilter:'linear'})
    const program=device.createShaderModule({label:'Negative / emulsion',code:film})
    const texture=t=>renderer.backend.get(t).texture.createView({mipLevelCount:1})
    for(const t of [light,glow,temp])renderer.initTexture(t)
    params=buffer()
    const x=buffer(),y=buffer()
    device.queue.writeBuffer(x,0,new Float32Array([1,0,0,0]))
    device.queue.writeBuffer(y,0,new Float32Array([0,1,0,0]))
    const job=(entryPoint,input,output,param)=>{
      const pipeline=device.createComputePipeline({label:entryPoint,layout:'auto',compute:{module:program,entryPoint}})
      const entries=[texture(input),texture(output),entryPoint==='meter'?{buffer:iris}:null,param?{buffer:param}:null,sampler]
        .map((resource,binding)=>({binding,resource})).filter(e=>e.resource)
      const group=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries})
      return encoder=>{
        const pass=encoder.beginComputePass({label:'Stock / '+entryPoint})
        pass.setPipeline(pipeline);pass.setBindGroup(0,group)
        if(entryPoint==='meter')pass.dispatchWorkgroups(1)
        else pass.dispatchWorkgroups(Math.ceil(W/8),Math.ceil(H/8))
        pass.end()
      }
    }
    jobs=[job('meter',image,light,params),job('shine',image,glow),job('diffuse',glow,temp,x),job('diffuse',temp,glow,y)]
  }
  const data=new Float32Array(4)
  return {glow,light,dispose(){
    temp.dispose();glow.dispose();light.dispose()
    for(const b of buffers)b.destroy()
    buffers.length=0
  },render(renderer,dt,cut){
    if(!jobs)prepare(renderer)
    const device=renderer.backend.device
    data[0]=dt;data[1]=cut?1:0
    device.queue.writeBuffer(params,0,data)
    const batch=device.createCommandEncoder({label:'Stock / meter and bloom'})
    for(let j of jobs)j(batch)
    device.queue.submit([batch.finish()])
  }}
}
