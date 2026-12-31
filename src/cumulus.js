// Finite-distance fair-weather clouds. Trace the atmosphere once in world
// directions so a mirror, the water, paint and the windscreen see the same
// cloud. All positions in the integration are kilometres, in a moving chart.
import * as T from 'three/webgpu'
import {texture,uniform} from 'three/tsl'
import {makeBuffer} from './gpu.js'
import {compactGraphics,picture} from './picture.js'
import {weatherX,weatherZ,windX,windZ} from './clouds.js'

const cells=`
@group(0) @binding(0) var volume:texture_storage_3d<rgba8unorm,write>;
fn randomPoint(cell:vec3i,repeat:i32)->vec3f{
  let q=vec3u((cell+repeat)%repeat);
  var h=q*vec3u(324079u,724223u,883827u)+35u;
  h=(h^(h.zxy>>vec3u(11)))*0x7feb352du;
  h=(h^(h.yzx>>vec3u(16)))*0x846ca68bu;
  return vec3f(h^(h>>vec3u(16)))*2.3283064e-10;
}
fn billows(p:vec3f,period:i32)->f32{
  let cell=vec3i(floor(p));
  let unit=fract(p);
  var d=2.;
  for(var i=-1;i<=1;i++){for(var j=-1;j<=1;j++){for(var k=-1;k<=1;k++){
    let q=vec3i(i,j,k);
    let shift=vec3f(q)+(.04+.92*randomPoint(q+cell,period))-unit;
    d=min(d,dot(shift,shift));
  }}}
  return saturate(1.-sqrt(d));
}
@compute @workgroup_size(4,4,4)
fn make(@builtin(global_invocation_id) id:vec3u){
  let p=(vec3f(id)+.5)/vec3f(textureDimensions(volume));
  let v=vec4f(billows(p*4.,4),billows(p*8.,8),billows(p*16.,16),billows(p*32.,32));
  textureStore(volume,id,v);
}`

const trace=`
struct Dome { eye:vec4f, sun:vec4f, window:vec4u }
@group(0) @binding(0) var sky:texture_storage_2d<rgba8unorm,write>;
@group(0) @binding(1) var weather:texture_2d<f32>;
@group(0) @binding(2) var shapes:texture_3d<f32>;
@group(0) @binding(3) var periodic:sampler;
@group(0) @binding(4) var<uniform> view:Dome;
fn front(p:vec3f)->f32{
  let at=p.xz/32.4;
  let low=textureSampleLevel(weather,periodic,at,5.71).rgb;
  let cover=dot(low,vec3f(.807,.344,.139));
  return saturate((cover-.649)*3.13);
}
fn density(p:vec3f,cover:f32,fine:bool)->f32{
  let h=p.y-2.119;
  let base=smoothstep(-.045,.351,h+cover*.11);
  let taper=1.-smoothstep(.33*cover,1.164+cover*1.728,h);
  let shear=p+vec3f(-.274*h,.0,.113*h);
  let big=textureSampleLevel(shapes,periodic,shear*vec3f(.131,.158,.131),0.);
  let bank=dot(big,vec4f(.677,.375,.211,.142));
  var wall=bank+(cover-.59)*.904-.768-.563*(1.-taper)-.43*(1.-base);
  if(fine&&wall>-.223){
    let broken=textureSampleLevel(shapes,periodic,shear*.547+big.bgr*.073,0.);
    let curl=broken.grb-vec3f(.503);
    let flakes=textureSampleLevel(shapes,periodic,p*1.725+curl*.158,0.);
    wall+=dot(broken-.47,vec4f(.197,.143,.102,.078))+
          dot(flakes-.471,vec4f(.078,.056,.043,.031));
  }
  return base*taper*smoothstep(-.018,.18,wall);
}
fn lightTransmission(p:vec3f,sun:vec3f,cover:f32)->vec2f{
  // Short probes resolve scallops. The longest sees a neighbouring turret.
  let d0=density(p+.063*sun,cover,true);
  let d1=density(p+.176*sun,cover,true);
  let q=p+.47*sun;
  let d2=density(q,front(q),false);
  let q3=p+1.02*sun;
  let d3=density(q3,front(q3),false);
  let tau=d0*.158+d1*.214+d2*.418+d3*.655;
  return vec2f(exp(-tau*10.49),exp(-tau*2.31));
}
@compute @workgroup_size(8,8)
fn march(@builtin(global_invocation_id) id:vec3u){
  let dim=vec2f(view.window.zw);
  let pixel=id.xy+vec2u(view.window.x,0);
  let uv=(vec2f(pixel)+.5)/dim;
  let dst=pixel+vec2u(0,view.window.y);
  let az=6.283185*(uv.x-.5);
  let angle=.031+uv.y*.94;
  let dir=vec3f(sin(az)*cos(angle),sin(angle),-cos(az)*cos(angle));
  let eye=view.eye.xyz;
  let sun=view.sun.xyz;
  let near=(1.964-eye.y)/dir.y;
  let far=min(36.,(4.93-eye.y)/dir.y);
  if(far<near){textureStore(sky,dst,vec4f(0.));return;}
  let step=clamp((far-near)/72.,.039,.118);
  let jitter=fract(52.982*fract(dot(vec2f(pixel),vec2f(.06711056,.00583715))));
  var t=near+step*(.423+jitter*.135);
  var trans=1.;
  var field=vec3f(0.);
  // Integrate direct and multiply scattered energy, plus first distance
  // for view parallax. All samples are premultiplied by their opacity.
  for(var i=0u;i<246u;i++){
    if(t>far||trans<.0078){break;}
    let p=eye+dir*t;
    let cover=front(p);
    if(cover<.081){t+=max(.264,step);continue;}
    let rho=density(p,cover,true);
    let interval=select(step,step*.524,rho>.002);
    if(rho>.001){
      let dt=exp(-rho*interval*12.03);
      let light=lightTransmission(p,sun,cover);
      let rim=1.-exp(-rho*4.);
      let up=smoothstep(1.91,4.38,p.y);
      let skyLight=.081+.288*up+.519*light.y;
      let diffuse=light.x*(.716+.273*rim);
      field+=trans*(1.-dt)*vec3f(diffuse,skyLight,clamp(t/36.,.031,1.));
      trans*=dt;
    }
    t+=interval;
  }
  // Suppress isolated wisps smaller than the ray sample spacing.
  let packetWeight=smoothstep(.047,.214,1.-trans);
  textureStore(sky,dst,vec4f(field,1.-trans)*packetWeight);
}`

// Three chart rows form a small ring. A complete image is always available
// while the next one advances in strips. No strip boundaries are displayed.
export function cumulus(renderer,density,quality){
  const {device}=renderer.backend
  const film=quality==='film',N=compactGraphics&&!film?64:128
  const resolution=q=>picture(q).sky
  let width=resolution(quality),height=width*5/32
  // Hold the angular width computed per exposure at 128 columns
  // for the two larger live charts. Each strip is 16 workgroups.
  let parts=film?1:Math.max(32,width/128)
  const volume=device.createTexture({label:'Clouds / folded cells',size:[N,N,N],dimension:'3d',
    format:'rgba8unorm',usage:GPUTextureUsage.TEXTURE_BINDING|GPUTextureUsage.STORAGE_BINDING})
  const program=(code,entryPoint)=>device.createComputePipeline({label:'Weather / '+entryPoint,layout:'auto',
    compute:{module:device.createShaderModule({code}),entryPoint}})
  const shape=program(cells,'make'),sky=program(trace,'march')
  const volumeView=volume.createView()
  const first=device.createCommandEncoder()
  const pass=first.beginComputePass({label:'Clouds / turbulence'})
  pass.setPipeline(shape)
  pass.setBindGroup(0,device.createBindGroup({layout:shape.getBindGroupLayout(0),entries:[{binding:0,resource:volumeView}]}))
  pass.dispatchWorkgroups(N/4,N/4,N/4);pass.end()
  device.queue.submit([first.finish()])
  function allocate(){
    const chart=new T.StorageTexture(width,height*(film?1:3))
    chart.name='Troposphere'
    chart.wrapS=T.RepeatWrapping
    chart.minFilter=chart.magFilter=T.LinearFilter
    chart.generateMipmaps=false
    renderer.initTexture(chart)
    return chart
  }
  const samples=texture(allocate())
  renderer.initTexture(density)
  const params=makeBuffer(device,48,GPUBufferUsage.UNIFORM)
  const repeat=device.createSampler({addressModeU:'repeat',addressModeV:'repeat',addressModeW:'repeat',
    magFilter:'linear',minFilter:'linear',mipmapFilter:'linear'})
  const bind=()=>device.createBindGroup({layout:sky.getBindGroupLayout(0),entries:[
    renderer.backend.get(samples.value).texture.createView(),renderer.backend.get(density).texture.createView(),
    volumeView,repeat,{buffer:params}].map((resource,binding)=>({binding,resource}))})
  let binding=bind()
  const state=uniform(new T.Vector4(0,0,0,film?1:1/3)),a=uniform(new T.Vector3()),b=uniform(new T.Vector3())
  const inputs=new Float32Array(12),ints=new Uint32Array(inputs.buffer)
  const base=new T.Vector3(),centres=[new T.Vector3(),new T.Vector3(),new T.Vector3()]
  let lastX=Infinity,lastZ=Infinity,block=0,prev=0,current=0,next=1
  function draw(target,offset,full,dir){
    if(!offset){
      centres[target].copy(base)
      base.toArray(inputs)
      dir.toArray(inputs,4)
      ints.set([0,target*height,width,height],8)
    }else ints[8]=offset*width/parts
    device.queue.writeBuffer(params,0,inputs)
    const encoder=device.createCommandEncoder()
    const pass=encoder.beginComputePass({label:'Clouds / volume and shadows'})
    pass.setPipeline(sky);pass.setBindGroup(0,binding)
    pass.dispatchWorkgroups(width/8/(full?1:parts),height/8)
    pass.end()
    device.queue.submit([encoder.finish()])
  }
  let fraction=0
  function update(r,time,dir,work){
    // Keep the chart continuous at the origin shifts and over many laps.
    base.set(weatherX+.001*(r.x+windX*time),r.h*.001,weatherZ+.001*(windZ*time-r.s))
    const jump=Math.abs(base.x-lastX)+Math.abs(base.z-lastZ)
    lastX=base.x;lastZ=base.z
    if(film||jump>.079){
      if(film&&jump<.0001)return
      fraction=block=prev=current=0;next=1
      draw(0,0,true,dir)
    }else{
      // Continue interpolating every exposure while the next atlas builds.
      fraction+=work===0?1:work<=1?.5:.25
      if(fraction>=1){
        fraction-=1
        draw(next,block,false,dir)
        if(++block===parts){
          prev=current;current=next;next=(next+1)%3;block=0
        }
      }
    }
    state.value.set(prev,current,(block+fraction)/parts,film?1:1/3)
    a.value.subVectors(base,centres[prev])
    b.value.subVectors(base,centres[current])
  }
  function preset(q){
    if(resolution(q)===width)return
    width=resolution(q)
    height=width*5/32
    parts=Math.max(32,width/128)
    const prev=samples.value
    prev.dispose()
    samples.value=allocate()
    binding=bind()
    lastX=Infinity
  }
  return {samples,state,a,b,update,preset}
}
