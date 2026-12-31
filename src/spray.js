import * as T from 'three/webgpu'
import {attribute,positionLocal,varying,uv,texture,vec2,vec3,cameraViewMatrix,wgslFn,uniform} from 'three/tsl'
import {gpuAttribute,computeAsync,makeBuffer} from './gpu.js'
import {dropsPass} from './droplets.js'
import {cataracts,route} from './route.js'
import {streams,impact,fallPoint} from './spill.js'

// A persistent pool of droplets. A particle follows a ballistically ejected
// path at the impact zone, then slows and hangs as an expanding mist pocket.
const spray=`
struct Mist {time:vec4f,impacts:array<vec4f,12>,lips:array<vec4f,12>}
@group(0) @binding(0) var<uniform> emitter:Mist;
@group(0) @binding(1) var<storage,read_write> drops:array<vec4f>;
@group(0) @binding(2) var<storage,read_write> mist:array<vec4f>;
@group(0) @binding(3) var<storage,read_write> sweep:array<vec4f>;
fn rand(n:u32)->f32{
  var k=n*0x8da6b343u+0x56ce7719u;
  k=(k^(k>>16))*0x7feb352du;k=(k^(k>>15))*0x846ca68bu;
  return f32(k^(k>>16))*2.3283064e-10;
}
@compute @workgroup_size(128) fn main(@builtin(global_invocation_id) id:vec3u){
  let i=id.x;
  let t=emitter.time.x;
  let profile=rand(i+33u);
  let fog=profile>.776;
  let high=rand(i+887u)>.759;
  let line=i%6u+select(6u,0u,high);
  let source=emitter.impacts[line];
  let span=source.w;
  let start=source.xyz+vec3f(0.,0.,emitter.time.y);
  let theta=rand(i)*6.283185;
  let q=rand(i+401u);
  // Droplets that peel off the column follow the same time of flight
  // as the sheet. Wind broadens the fringe during the descent.
  if(i>=2560u){
    let lip=emitter.lips[line];
    let u=fract(t/lip.w+rand(i+39u));
    let radius=span*(.239+u*u*1.62)*(.411+.73*q);
    let p=start+(lip.xyz-source.xyz)*vec3f(1.-u,1.-u*u,1.-u);
    let r=vec3f(cos(theta)*radius*.749,0.,sin(theta)*radius);
    let fade=smoothstep(.08,.28,u)*(1.-smoothstep(.91,.995,u));
    drops[i]=vec4f(p+r,.021+.085*q*q);
    let v=(source.xyz-lip.xyz)*vec3f(1.,2.*u,1.)/lip.w;
    let outward=3.24*span*u*(.411+.73*q)/lip.w;
    let wind=vec3f(.749*cos(theta),0.,sin(theta))*outward;
    sweep[i]=vec4f(v+wind,0.);
    mist[i]=vec4f(rand(i+731u),q,.401*fade,1.+1.83*u);
    return;
  }
  // Boil and rebound just above the plunge pool.
  if(i>=2048u){
    let duration=.262+.485*q;
    let u=fract(t/duration+rand(i+39u));
    let speed=2.358*duration*u;
    let r=vec3f(cos(theta)*speed,4.905*duration*duration*u*(1.-u),sin(theta)*speed);
    let fade=smoothstep(.0,.18,u)*(1.-smoothstep(.58,1.,u));
    let z=span*(rand(i+17u)-.5);
    drops[i]=vec4f(start+r+vec3f(0.,0.,z),.024+.073*q*q);
    let velocity=vec3f(cos(theta)*2.358,4.905*duration*(1.-2.*u),sin(theta)*2.358);
    sweep[i]=vec4f(velocity,0.);
    mist[i]=vec4f(rand(i+731u),q,.716*fade,1.29);
    return;
  }
  let period=select(.38+.98*rand(i+89u),1.57+2.31*rand(i+121u),fog);
  let a=fract(t/period+rand(i+39u));
  let time=a*period;
  let spread=(rand(i+17u)-.5)*span;
  let dz=spread+sin(theta)*time*1.85;
  let nx=cos(theta)*time*1.45+select(.616,1.57,fog)*time*(1.-a*.37);
  let delta=vec2f(nx*.866,-dz);
  let ballistic=time*(3.61+4.72*q)-4.905*time*time;
  let drift=2.63*q+time*(.46+q)+.67*sin(theta+t*.75+q);
  let h=select(ballistic,drift,fog);
  let p=start+vec3f(delta.x,h,delta.y);
  let size=select(.011+q*q*.084,(.941+q*1.13+time*1.38),fog);
  let fade=smoothstep(.0,.13,a)*(1.-smoothstep(.27,1.,a));
  let opacity=fade*select(.57,.0101,fog)*smoothstep(-.084,.26,h);
  drops[i]=vec4f(p,size);
  let velocity=vec3f((cos(theta)*1.45+.616*(1.-.74*a))*.866,3.61+4.72*q-9.81*time,-sin(theta)*1.85);
  sweep[i]=vec4f(velocity,0.);
  mist[i]=vec4f(rand(i+731u),q,opacity,1.);
}`

const facing=wgslFn(`
fn sprayPoint(p:vec3f,site:vec4f,v:mat4x4f,elongate:f32)->vec3f{
  let right=vec3f(v[0].x,v[1].x,v[2].x);
  let up=vec3f(v[0].y,v[1].y,v[2].y);
  return site.xyz+(right*p.x+up*p.y*elongate)*site.w;
}`)
export async function sprayPool(renderer,scene,a,l,film) {
  const device=renderer.backend.device,count=4096
  const geo=new T.InstancedBufferGeometry()
  geo.copy(new T.PlaneGeometry(1,1))
  const origin=new T.StorageInstancedBufferAttribute(count,4),body=new T.StorageInstancedBufferAttribute(count,4)
  geo.setAttribute('droplet',origin);geo.setAttribute('spray',body)
  geo.instanceCount=count
  const data=new Float32Array(4+24*4)
  const buf=makeBuffer(device,data.byteLength,GPUBufferUsage.UNIFORM)
  const particles=[gpuAttribute(renderer,origin),gpuAttribute(renderer,body),makeBuffer(device,count*16)]
  const [run,rain]=await Promise.all([
    computeAsync(device,'Falls / plume',spray,[buf,...particles]),
    !film&&dropsPass(device,{count,points:particles})
  ])
  const m=new T.MeshBasicNodeMaterial({transparent:true,fog:false,depthWrite:false,side:T.DoubleSide,forceSinglePass:true})
  const locus=attribute('droplet','vec4'),fibre=attribute('spray','vec4'),wave=varying(fibre)
  // The mist stays in the colour pass. Resolve fast beads separately
  // only in the moving primary view. Film stills sample their full
  // flight over the shutter and mirrors still receive the complete plume.
  const separate=uniform(0)
  const hidden=separate.greaterThan(.5).and(locus.w.lessThan(.4))
  m.positionNode=hidden.select(locus.xyz,facing(positionLocal,locus,cameraViewMatrix,fibre.w))
  const st=uv().sub(.5)
  const fall=st.length().smoothstep(.044,.497).oneMinus()
  const tex=texture(a.clouds,st.mul(.12).add(wave.xy).add(vec2(l.t.mul(.016),0)))
  m.colorNode=vec3(.997,1.044,1.118).mul(tex.g.mul(.549).add(.77))
  m.opacityNode=wave.z.mul(fall).mul(tex.r.mul(1.62).add(.23))
  const plume=new T.Mesh(geo,m)
  plume.visible=false
  plume.frustumCulled=false;plume.userData.noSun=true;plume.userData.bakedOrigin=true
  plume.renderOrder=13
  scene.add(plume)
  const impacts=new Map()
  for(const site of cataracts){
    const points=[],lips=[]
    for(const tier of [0,1])for(const flow of streams(site,tier)){
      const pos=impact(flow,site)
      const r=route(site.s+pos.z)
      points.push(r.x-pos.x,r.h+pos.y,-pos.z,flow.span*1.19)
      const lip=fallPoint(flow,0,0),head=route(site.s+lip.z)
      lips.push(head.x-lip.x,head.h+lip.y,-lip.z,Math.sqrt(2*(lip.y-pos.y)/9.81))
    }
    impacts.set(site,[...points,...lips])
  }
  function update(site,z,time){
    plume.visible=!!site
    if(!site)return
    data[0]=time;data[1]=z
    data.set(impacts.get(site),4)
    device.queue.writeBuffer(buf,0,data)
    const enc=device.createCommandEncoder()
    run(enc,count/128)
    device.queue.submit([enc.finish()])
  }
  return {update,separate,count,rain,plume,get active(){return plume.visible}}
}
