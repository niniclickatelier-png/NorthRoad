// A drop and the rock behind it have different velocities. Sweep
// individual droplets once in camera space, after resolving the opaque
// image and before film development. The primary depth still clips them.
import {makeBuffer} from './gpu.js'

const streaks=/* wgsl */`
struct Camera{
  projection:mat4x4f,previous:mat4x4f,
  pixels:vec2f,focus:f32,shutter:f32,jitter:vec2f,frame:f32,origin:f32
}
struct Vertex{
  @builtin(position) clip:vec4f,
  @location(0) st:vec2f,
  @location(1) @interpolate(flat) values:vec4f
}
@group(0) @binding(0) var<uniform> lens:Camera;
@group(0) @binding(1) var<storage,read> locations:array<vec4f>;
@group(0) @binding(2) var<storage,read> drops:array<vec4f>;
@group(0) @binding(3) var<storage,read> velocities:array<vec4f>;
@group(0) @binding(4) var z:texture_depth_2d;
@vertex fn project(@builtin(instance_index) i:u32,@builtin(vertex_index) j:u32)->Vertex{
  var out:Vertex;
  let site=locations[i];
  let f=drops[i];
  let p=lens.projection*vec4f(site.xyz,1.);
  if(p.w<.086||site.w>.4||f.z<=0.||any(abs(p.xy)>vec2f(1.26*p.w))){
    out.clip=vec4f(-2.,-2.,2.,1.);return out;
  }
  let last=lens.previous*vec4f(site.xyz+vec3f(0.,0.,lens.origin),1.);
  let motion=(p.xy/p.w-last.xy/max(.06,last.w))*lens.frame;
  let delta=lens.projection*vec4f(velocities[i].xyz*lens.shutter,0.);
  let speed=(delta.xy-p.xy*(delta.w/p.w))/p.w;
  let drift=(speed+motion)*.5*lens.pixels;
  let actual=vec2f(1.,f.w)*(site.w*lens.focus/p.w);
  // One output pixel also integrates over space. Keep the energy of
  // a distant bead as its diameter falls below the pixel footprint.
  let size=sqrt(actual*actual+vec2f(2.19));
  let factor=(actual.x*actual.y)/(size.x*size.y);
  let travel=drift/size;
  let q=length(travel);
  let along=select(vec2f(0.,1.),travel/max(.0001,q),q>.0001);
  let side=vec2f(along.y,-along.x);
  let st=vec2f(f32(j&1u),f32(j>>1u))-.5;
  let span=(side*st.x+along*st.y*(1.+q))*size;
  out.clip=vec4f(p.xy+span*p.w*2./lens.pixels,p.zw);
  out.st=st;
  out.values=vec4f(q,f.z*factor,f.x,f.y);
  return out;
}
// Integrate radial coverage over just the part of the shutter during
// which the droplet intersects this pixel (four-point Gauss-Legendre).
fn trail(st:vec2f,q:f32)->f32{
  if(q<.001){return 1.-smoothstep(.044,.497,length(st));}
  let mid=st.y*(1.+q);
  let radius=sqrt(max(0.,.247009-st.x*st.x));
  let lo=max(-radius,mid-.5*q);
  let hi=min(radius,mid+.5*q);
  let halfRange=.5*max(0.,hi-lo);
  let y=.5*(lo+hi)+halfRange*vec4f(-.861136,-.339981,.339981,.861136);
  let r=sqrt(st.x*st.x+y*y);
  let d=vec4f(1.)-smoothstep(vec4f(.044),vec4f(.497),r);
  return dot(d,vec4f(.347855,.652145,.652145,.347855))*halfRange/q;
}
@fragment fn develop(v:Vertex)->@location(0) vec4f{
  let res=vec2i(textureDimensions(z));
  let coord=vec2i((v.clip.xy/lens.pixels)*vec2f(res)-lens.jitter);
  let limit=textureLoad(z,clamp(coord,vec2i(0),res-1),0);
  if(v.clip.z<limit){discard;}
  let density=trail(v.st,v.values.x)*v.values.y;
  let light=.83+.426*v.values.z;
  return vec4f(1.03,1.094,1.18,saturate(density*light));
}
`

export async function dropsPass(device,{count,points}){
  const module=device.createShaderModule({label:'Waterfall / exposure',code:streaks})
  const params=makeBuffer(device,40*4,GPUBufferUsage.UNIFORM)
  const data=new Float32Array(40)
  const pipe=await device.createRenderPipelineAsync({
    label:'Waterfall / exposure',layout:'auto',
    vertex:{module,entryPoint:'project'},
    primitive:{topology:'triangle-strip'},
    fragment:{module,entryPoint:'develop',targets:[{format:'rgba16float',blend:{
      color:{srcFactor:'src-alpha',dstFactor:'one-minus-src-alpha'},
      alpha:{srcFactor:'one',dstFactor:'one-minus-src-alpha'}}}]}
  })
  const bindings=new WeakMap()
  function draw({encoder,z,display,previous,matrix,delta,width,height,focal,jx,jy,seconds,rate}){
    let group=bindings.get(z)
    if(!group){
      const entries=[params,...points].map((buffer,binding)=>({binding,resource:{buffer}}))
      entries.push({binding:4,resource:z})
      group=device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries})
      bindings.set(z,group)
    }
    matrix.toArray(data)
    previous.toArray(data,16)
    data.set([width,height,focal,seconds,jx,jy,rate,delta],32)
    device.queue.writeBuffer(params,0,data)
    const pass=encoder.beginRenderPass({label:'Waterfall / exposure',colorAttachments:[
      {view:display,loadOp:'load',storeOp:'store'}]})
    pass.setPipeline(pipe)
    pass.setBindGroup(0,group)
    pass.draw(4,count)
    pass.end()
  }
  return {draw,dispose(){params.destroy()}}
}
