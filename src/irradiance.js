// Degree-2 cosine-convolved radiance. The same depth cube that supplies the
// clearcoat sees sunlit rock, asphalt, open sky, and the inside of tunnels.
// 128 equal-area directions, 2 bits per horizon sample, 9 RGB coefficients.
import * as T from 'three/webgpu'
import {normalWorld,positionWorld,texture,wgslFn,uniform} from 'three/tsl'
import {mount} from './bays.js'

// A small overhead fixture is too narrow for the low-frequency environment
// probe. Add its direct irradiance over the moving car, above the road plane.
const overhead=wgslFn(`
fn carriage(p:vec3f,n:vec3f,axle:vec3f,axes:vec2f,grade:vec2f,shade:f32,fitting:vec4f,lining:vec4f)->vec3f{
  if(shade<.0001){return vec3f(0.);}
  let q=p-axle;
  if(dot(q,q)>6.7){return vec3f(0.);}
  let rise=q.y*grade.x+(q.x*axes.y+q.z*axes.x)*grade.y;
  let footprint=smoothstep(.073,.319,rise);
  let delta=fitting.xyz-p;
  let a=delta-vec3f(${mount.x},0.,0.);
  let b=delta+vec3f(${mount.x},0.,0.);
  let inv=inverseSqrt(vec2f(dot(a,a),dot(b,b))+1.);
  let lambert=max(vec2f(.0),vec2f(dot(n,a),dot(n,b))*inv);
  let direct=dot(lambert,inv*inv)*4.68*fitting.w;
  let fill=.077+.034*n.y;
  return mix(lining.rgb,vec3f(.982,.948,.877),.262)*(fill+direct)*shade*footprint;
}`)
// The exterior probe sees the whole blue vault. Inside the Targa much
// of that hemisphere is roof lining. Estimate the diffuse return from
// the sill, road and sunlit upper dash through the side and front panes.
// Bound the correction in the vehicle frame so it never tints the world.
const cabin=wgslFn(`
fn interiorFill(E:vec3f,p:vec3f,n:vec3f,axle:vec3f,axis:vec2f,grade:vec2f,amount:f32)->vec3f{
  let delta=p-axle;
  if(amount<=.001||dot(delta,delta)>3.5){return E;}
  let lateral=dot(delta.xz,vec2f(axis.x,-axis.y));
  let z=dot(delta.xz,axis.yx);
  let h=delta.y*grade.x+z*grade.y;
  let box=vec3f(.732-abs(lateral),.606-abs(h-.742),.92-abs(z-.144));
  let weight=smoothstep(.0,.105,min(min(box.x,box.y),box.z))*amount;
  let left=normalize(vec3f(-axis.x,.71,axis.y));
  let front=normalize(vec3f(-axis.y,.77,-axis.x));
  let side=.5+.5*dot(n,left);
  let glass=.5+.5*dot(n,front);
  // The dash, centre tunnel and front seats cut off the sky at the
  // floor. Let the mat share the warm diffuse return from the doors.
  let sky=clamp(.089+.7*(h-.709)+glass*.16,0.,.46);
  let aperture=smoothstep(.36,.814,h);
  let recess=smoothstep(.08,.27,abs(lateral))*(1.-smoothstep(.453,.64,abs(lateral)));
  let returnLight=(.617+.66*side*side+.336*glass+.296*aperture)*
    mix(.235+.277*recess,1.,smoothstep(.264,.58,h));
  let neutral=dot(E,vec3f(.226,.705,.069))*vec3f(1.082,1.,.906);
  return mix(E,mix(neutral,E,sky)*returnLight,weight);
}`)
const sh=wgslFn(`
fn bounce(sh:texture_2d<f32>,n:vec3f)->vec3f{
  let dc=textureLoad(sh,vec2i(0,0),0).rgb;
  let linear=textureLoad(sh,vec2i(1,0),0).rgb*n.x+textureLoad(sh,vec2i(2,0),0).rgb*n.y+textureLoad(sh,vec2i(3,0),0).rgb*n.z;
  let off=textureLoad(sh,vec2i(4,0),0).rgb*(n.x*n.y)+textureLoad(sh,vec2i(5,0),0).rgb*(n.y*n.z)+textureLoad(sh,vec2i(6,0),0).rgb*(n.z*n.x);
  let diag=textureLoad(sh,vec2i(7,0),0).rgb*(n.x*n.x-n.z*n.z)+textureLoad(sh,vec2i(8,0),0).rgb*(3.*n.y*n.y-1.);
  return max(dc*.401,dc+linear*.917+off*.72+diag*.73);
}`)
// The car spans only a few pixels on a phone. Keep the first four SH
// coefficients and the warm return from the cabin instead of repeating
// the full window, courtesy-light and nine-coefficient evaluation in
// every dashboard, tyre, dial and fastener fragment program.
const lowOrder=wgslFn(`
fn incident(sh:texture_2d<f32>,n:vec3f,inside:f32,tunnel:f32)->vec3f{
  let dc=textureLoad(sh,vec2i(0,0),0).rgb;
  let dx=textureLoad(sh,vec2i(1,0),0).rgb*n.x;
  let dy=textureLoad(sh,vec2i(2,0),0).rgb*n.y;
  let dz=textureLoad(sh,vec2i(3,0),0).rgb*n.z;
  let sky=max(dc*.401,dc+(dx+dy+dz)*.917);
  let warm=dot(sky,vec3f(.226,.705,.069))*vec3f(1.19,1.12,1.01);
  return mix(sky,warm,inside*.74)*.72+tunnel*vec3f(.093,.078,.063);
}`)
const source=`
struct Records {radiance:array<vec4f,128>, visibility:array<u32,8>};
@group(0) @binding(0) var rgb:texture_cube<f32>;
@group(0) @binding(1) var z:texture_depth_cube;
@group(0) @binding(2) var linear:sampler;
@group(0) @binding(3) var nearest:sampler;
@group(0) @binding(4) var result:texture_storage_2d<rgba16float,write>;
@group(0) @binding(5) var<storage,read_write> points:Records;
@group(0) @binding(6) var<uniform> params:vec4u;
var<workgroup> samples:array<vec4f,128>;
var<workgroup> dir:array<vec3f,128>;

@compute @workgroup_size(128) fn main(@builtin(local_invocation_index)i:u32){
  let y=(f32(i)+.5)/64.-1.;
  let r=sqrt(1.-y*y);
  let a=f32(i)*2.39996323;
  let d=vec3f(r*cos(a),y,r*sin(a));
  let c=d*vec3f(-1.,1.,1.);
  dir[i]=d;
  if(params.y==1u || i%4u==params.x){
    let t=textureSampleLevel(z,nearest,c,0);
    let depth=.45/max(.000011,t*max(abs(d.x),max(abs(d.y),abs(d.z))));
    let code=select(select(select(0.,1.,depth>.25),2.,depth>.75),3.,depth>33000.);
    let incoming=min(vec3f(2.45),textureSampleLevel(rgb,linear,c,2.75).rgb);
    let radiance=mix(incoming,vec3f(dot(incoming,vec3f(.26,.56,.18))),.364);
    points.radiance[i]=vec4f(radiance,code);
  }
  samples[i]=points.radiance[i];
  workgroupBarrier();
  if(i<8u){
    var bits=0u;
    for(var j=0u;j<16u;j++){bits|=u32(samples[i*16u+j].a)<<(2u*j);}
    points.visibility[i]=bits;
  }
  storageBarrier();
  if(i>=9u){return;}
  var sum=vec3f(0.);
  for(var j=0u;j<128u;j++){
    let e=dir[j];
    let code=(points.visibility[j/16u]>>(2u*(j%16u)))&3u;
    let w=select(1.,select(.5,.08,code==0u),code<2u);
    let basis=array<f32,9>(1.,2.*e.x,2.*e.y,2.*e.z,3.75*e.x*e.y,3.75*e.y*e.z,3.75*e.z*e.x,.9375*(e.x*e.x-e.z*e.z),.3125*(3.*e.y*e.y-1.));
    sum+=basis[i]*w*samples[j].rgb;
  }
  textureStore(result,vec2i(i32(i),0),vec4f(sum*(3.14159265/128.),1.));
}`

export function radiance(renderer,scene,light,cube){
  const {device}=renderer.backend
  const field=new T.StorageTexture(9,1)
  field.type=T.HalfFloatType
  field.generateMipmaps=false
  field.minFilter=field.magFilter=T.NearestFilter
  field.name='Passing light / SH'
  renderer.initTexture(field)
  const table=texture(field)
  light.indirect=n=>sh(table,n)
  const sky=new T.AmbientLight()
  sky.name='LGT_Fill_Valley'
  const direct=overhead(positionWorld,normalWorld,light.axle,light.axes,light.grade,light.shade,light.fixture,light.lining)
  light.cabinFill=uniform(0)
  sky.colorNode=cabin(light.indirect(normalWorld),positionWorld,normalWorld,
    light.axle,light.axes,light.grade,light.cabinFill).mul(.72).add(direct)
  light.coachFill=lowOrder(table,normalWorld,light.cabinFill,light.shade)
  scene.add(sky)
  const module=device.createShaderModule({label:'Irradiance / 128 directions',code:source})
  const pipeline=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'main'}})
  const points=device.createBuffer({size:128*16+32,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
  const params=device.createBuffer({size:16,usage:GPUBufferUsage.UNIFORM|GPUBufferUsage.COPY_DST})
  const gpu=t=>renderer.backend.get(t).texture
  let bind,index=0,sourceCube
  function project(all=false){
    if(!bind||sourceCube!==gpu(cube.texture)){
      sourceCube=gpu(cube.texture)
      bind=device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries:[
        gpu(cube.texture).createView({dimension:'cube'}),
        gpu(cube.depthTexture).createView({dimension:'cube'}),
        device.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear'}),
        device.createSampler({}),gpu(field).createView({mipLevelCount:1}),{buffer:points},{buffer:params}
      ].map((resource,binding)=>({resource,binding}))})
    }
    device.queue.writeBuffer(params,0,new Uint32Array([index%4,all||!index?1:0,0,0]))
    const enc=device.createCommandEncoder()
    const pass=enc.beginComputePass()
    pass.setPipeline(pipeline);pass.setBindGroup(0,bind);pass.dispatchWorkgroups(1);pass.end()
    device.queue.submit([enc.finish()])
    index++
  }
  return {field,project,points}
}
