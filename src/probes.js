import {cloudProfile} from './clouds.js'
import * as T from 'three/webgpu'
import {texture,sampler,wgslFn,positionWorld} from 'three/tsl'
import {COLS,ROWS,PITCH,SLOTS} from './light-grid.js'
import {makeBuffer} from './gpu.js'
import {TILE,mod} from './route.js'

// Unwrap physical rows at the car, avoiding floating-point travel drift.
// The two-bit horizon and hit site for each ray survive until that part of
// the road is recycled. Irradiance, in contrast, changes with moving shadows.
const rows=ROWS*SLOTS, sites=COLS*rows, metres=TILE*SLOTS
const common=`
const width=${COLS}u;
const height=${rows}u;
const lengthM=${metres}.;
const step=${PITCH}.;
const half=(f32(width)-1.)*.5;
struct Parameters{
  near:mat4x4f, far:mat4x4f,
  car:vec4f, sun:vec4f, strength:vec4f, slice:vec4u,
}
struct Site{x:f32,y:f32,centre:f32,surface:u32};
struct Samples{bits:array<u32,8>, hit:array<u32,64>};
struct SH{sum:array<vec4f,9>};
@group(0) @binding(0) var<uniform> field:Parameters;
@group(0) @binding(1) var<storage,read> terrain:array<Site>;
@group(0) @binding(2) var<storage,read_write> horizon:array<Samples>;
@group(0) @binding(3) var<storage,read_write> bounce:array<vec4f>;
@group(0) @binding(4) var<storage,read_write> sky:array<vec4f>;
@group(0) @binding(5) var<storage,read_write> parts:array<SH>;
@group(0) @binding(6) var mid:texture_depth_2d;
@group(0) @binding(7) var far:texture_depth_2d;
@group(0) @binding(8) var spectrum:texture_2d<f32>;
@group(0) @binding(9) var smoothLut:sampler;
@group(0) @binding(10) var coeff:texture_storage_2d<rgba16float,write>;
@group(0) @binding(11) var<storage,read> directions:array<vec4f>;

@group(0) @binding(12) var deck:texture_2d<f32>;
@group(0) @binding(13) var repeatDeck:sampler;
${cloudProfile}
fn wrap(v:f32)->f32{return v-lengthM*floor(v/lengthM+.5);}
fn station(i:u32)->f32{
  let s=f32(i/width)*step;
  return wrap(s+field.car.z)-field.car.z;
}
fn col(x:f32)->f32{return half+4.*sign(x)*log2(1.+.125*abs(x));}
fn at(row:u32,x:f32)->vec2f{
  let t=row*width;
  let u=clamp(col(x-terrain[t].centre),0.,f32(width)-1.01);
  let a=t+u32(u);
  return vec2f(mix(terrain[a].y,terrain[a+1u].y,fract(u)),f32(a)+round(fract(u)));
}
// Return the nearest site index and its signed clearance above the ray.
fn clearance(p:vec3f)->vec2f{
  let v=fract(-p.z/lengthM)*f32(height);
  let row=min(u32(v),height-1u);
  let a=at(row,p.x);
  let b=at((row+1u)%height,p.x);
  return vec2f(select(a.y,b.y,fract(v)>.5),mix(a.x,b.x,fract(v))-p.y);
}
fn check(depth:texture_depth_2d,mx:mat4x4f,p:vec3f,bias:f32)->f32{
  let q=(mx*vec4f(p,1.)).xyz;
  if(max(abs(q.x),abs(q.y))>.997 || q.z<0. || q.z>1.){return 1.;}
  let texel=vec2i((q.xy*vec2f(.5,-.5)+.5)*vec2f(textureDimensions(depth)));
  return select(1.,0.,textureLoad(depth,texel,0)>q.z+bias);
}
`
const trace=`
@compute @workgroup_size(64)
fn trace(@builtin(global_invocation_id) a:vec3u) {
  let i=(a.x/8u+field.slice.z*width)%(width*height);
  if(a.x/8u>=field.slice.w*width){return;}
  let cell=terrain[i];
  let p=vec3f(cell.x,cell.y+.35,-station(i));
  let distances=array<f32,10>(.26,.485,.85,1.37,2.6,5.7,11.8,24.6,51.4,103.);
  let tunnel=f32(cell.surface>>24u)/127.;
  {let h=a.x%8u;
    var bits=0u;
    var pair=0u;
    for(var d=0u;d<16u;d++){
      let j=h*16u+d;
      let dir=directions[j].xyz;
      var code=3u;
      var hit=i;
      if(tunnel>.5){
        code=0u;
      }else{
        for(var k=0u;k<10u;k++){
          let q=p+distances[k]*dir;
          let contact=clearance(q);
          if(contact.y>0.){
            hit=u32(contact.x);
            code=select(select(0u,1u,k==1u),2u,k>1u);
            break;
          }
        }
      }
      bits|=code<<(d*2u);
      pair|=hit<<((d%2u)*16u);
      if(d%2u==1u){horizon[i].hit[j/2u]=pair;pair=0u;}
    }
    horizon[i].bits[h]=bits;
  }
}
`
const relight=`
@compute @workgroup_size(64) fn atmosphere(@builtin(global_invocation_id) a:vec3u){
    let i=a.x;
    let dir=directions[i].xyz;
    let sun=field.sun.xyz;
    let g=field.sun.w;
    let mu=dot(dir,sun);
    let strip=clamp((sun.y-.035)*16.,0.,7.999);
    let uv=vec2f((mu*.5+.5)*.994+.003,(floor(strip)+sqrt(saturate(dir.y))*.9875+.00625)/9.);
    let v0=textureSampleLevel(spectrum,smoothLut,uv,0.).rgb;
    let v1=textureSampleLevel(spectrum,smoothLut,uv+vec2f(0.,1./9.),0.).rgb;
    let radiance=mix(v0,v1,fract(strip))*vec3f(.397,.71,1.13);
    let blue=mix(vec3f(.165,.45,1.),vec3f(.2,.28,.51),g)*.16;
    let pol=(1.-pow(abs(mu),3.))*smoothstep(.005,.319,dir.y)*(1.-g);
    let clear=(radiance+blue)*mix(vec3f(1.1,1.06,1.),vec3f(.214,.416,.745),pol);
    let distanceHaze=smoothstep(-.03,.33,dir.y);
    let range=mix(vec3f(.151,.178,.209),vec3f(.219,.137,.103),g);
    sky[i]=vec4f(min(vec3f(1.8),mix(range,clear,distanceHaze)),0.);
}
@compute @workgroup_size(64) fn direct(@builtin(global_invocation_id) a:vec3u){
  let i=a.x;
  if(i>=width*height){return;}
  let cell=terrain[i];
  let x=i%width;
  let prev=terrain[select(i,i-1u,x>0u)];
  let next=terrain[select(i,i+1u,x+1u<width)];
  let left=terrain[(i+width*height-width)%(width*height)];
  let right=terrain[(i+width)%(width*height)];
  let across=vec3f(next.x-prev.x,next.y-prev.y,0.);
  let along=vec3f(right.x-left.x,right.y-left.y,-2.*step);
  let n=normalize(cross(across,along));
  let p=vec3f(cell.x,cell.y,-station(i))+n*.21;
  let weather=shadowInAir(p,field.sun.xyz,vec2f(field.car.w,field.strength.w),deck,repeatDeck);
  let lit=weather*max(0.,dot(n,field.sun.xyz))*check(mid,field.near,p,.00026)*check(far,field.far,p,.000372);
  let albedo=unpack4x8unorm(cell.surface);
  let indirect=sky[115].rgb*(.48+.36*n.y);
  bounce[i]=vec4f((field.strength.rgb*lit+indirect)*albedo.rgb*(1.-1.78*albedo.a),0.);
}
`
// Each group covers one block of probe points. Sum the 32 new rays once,
// retain the other three blocks and write a bilinear SH atlas for this frame.
const project=`
@compute @workgroup_size(64)
fn project(@builtin(global_invocation_id) a:vec3u){
  let i=a.x;
  if(i>=width*height){return;}
  let px=i%width;
  let py=i/width;
  let q0=field.slice.x;
  let count=field.slice.y;
  var total:SH;
  for(var block=0u;block<4u;block++){
    let addr=block*width*height+i;
    var s:SH;
    if(count==4u || block==q0){
      for(var j=0u;j<32u;j++){
        let k=j*4u+block;
        let dir=directions[k].xyz;
        let state=(horizon[i].bits[k/16u]>>(2u*(k%16u)))&3u;
        let hit=(horizon[i].hit[k/2u]>>((k%2u)*16u))&65535u;
        let w=select(select(0.,.5,state==1u),1.,state>1u);
        let value=select(bounce[hit],sky[k],state==3u);
        let v=(value*w)*(.024543693);
        s.sum[0]+=v;
        s.sum[1]+=v*(2.*dir.x);
        s.sum[2]+=v*(2.*dir.y);
        s.sum[3]+=v*(2.*dir.z);
        s.sum[4]+=v*(3.75*dir.x*dir.y);
        s.sum[5]+=v*(3.75*dir.y*dir.z);
        s.sum[6]+=v*(3.75*dir.z*dir.x);
        s.sum[7]+=v*(.9375*(dir.x*dir.x-dir.z*dir.z));
        s.sum[8]+=v*(.3125*(3.*dir.y*dir.y-1.));
      }
      parts[addr]=s;
    }else{s=parts[addr];}
    for(var c=0u;c<9u;c++){total.sum[c]+=s.sum[c];}
  }
  for(var j=0u;j<9u;j++){
    let val=vec4f(total.sum[j].rgb,terrain[i].centre-field.car.x);
    let base=j*(height+1u);
    textureStore(coeff,vec2u(px,base+py),val);
    if(py==0u){textureStore(coeff,vec2u(px,base+height),val);}
  }
}`
const gather=wgslFn(`
fn gatherLight(tex:texture_2d<f32>,linear:sampler,p:vec3f,car:vec3f,n:vec3f,farLight:vec3f)->vec3f{
  if(abs(p.z-car.z)>295.){return farLight;}
  let h=${rows+1}.;
  let step=1./9.;
  let v=(fract(-p.z/${metres}.)*${rows}.+.5)/(h*9.);
  let x=p.x-car.x-textureSampleLevel(tex,linear,vec2f(.5,v),0.).a;
  if(abs(x)>126.){return farLight;}
  let uv=vec2f(.5+4.*sign(x)*log2(1.+abs(x)*.125)/${COLS}.,v);
  let inc=vec2f(0.,step);
  let dc=textureSampleLevel(tex,linear,uv,0.).rgb;
  let first=textureSampleLevel(tex,linear,uv+inc,0.).rgb*n.x+
    textureSampleLevel(tex,linear,uv+2.*inc,0.).rgb*n.y+
    textureSampleLevel(tex,linear,uv+3.*inc,0.).rgb*n.z;
  let off=textureSampleLevel(tex,linear,uv+4.*inc,0.).rgb*(n.x*n.y)+
    textureSampleLevel(tex,linear,uv+5.*inc,0.).rgb*(n.y*n.z)+
    textureSampleLevel(tex,linear,uv+6.*inc,0.).rgb*(n.z*n.x);
  let diag=textureSampleLevel(tex,linear,uv+7.*inc,0.).rgb*(n.x*n.x-n.z*n.z)+
    textureSampleLevel(tex,linear,uv+8.*inc,0.).rgb*(3.*n.y*n.y-1.);
  let local=max(dc*.27,dc+first*.924+(off+diag)*.772);
  let fade=(1.-smoothstep(148.,295.,abs(p.z-car.z)))*(1.-smoothstep(61.,126.,abs(x)));
  // Multi-bounce diffuse transport returns some of the blue skylight
  // from warm banks and upturned slabs. Preserve the measured energy.
  let spill=dot(local,vec3f(.27,.597,.133));
  return mix(farLight,mix(local,vec3f(spill),.413),.716*fade);
}`)

export function probes(renderer,light,sun){
  const {device}=renderer.backend
  const map=new T.StorageTexture(COLS,(rows+1)*9)
  map.type=T.HalfFloatType
  map.minFilter=map.magFilter=T.LinearFilter
  map.generateMipmaps=false
  map.name='Roadside light / SH'
  renderer.initTexture(map)
  renderer.initTexture(light.lut)
  renderer.initTexture(light.clouds)
  const atlas=texture(map)
  light.local=(n,p=positionWorld)=>gather(atlas,sampler(atlas),p,light.axle,n,light.indirect(n))
  const uniform=makeBuffer(device,192,GPUBufferUsage.UNIFORM)
  const heights=makeBuffer(device,sites*16)
  const dirs=new Float32Array(128*4)
  for(let i=0;i<128;i++){
    const y=(i+.5)/64-1,r=Math.sqrt(1-y*y),theta=i*2.39996323
    dirs.set([r*Math.cos(theta),y,r*Math.sin(theta)],i*4)
  }
  const basis=makeBuffer(device,dirs.byteLength)
  device.queue.writeBuffer(basis,0,dirs)
  const data=new Float32Array(48),slice=new Uint32Array(data.buffer,44*4,4)
  const gpuView=t=>renderer.backend.get(t).texture.createView()
  const buffers=[uniform,heights,makeBuffer(device,sites*288),makeBuffer(device,sites*16),
    makeBuffer(device,128*16),makeBuffer(device,sites*4*9*16)]
  const resources=[...buffers.map(buffer=>({buffer})),sun.levels[1].view,sun.levels[2].view,
    gpuView(light.lut),device.createSampler({minFilter:'linear',magFilter:'linear'}),gpuView(map),{buffer:basis},gpuView(light.clouds),
    device.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear',addressModeU:'repeat',addressModeV:'repeat'})]
  const label='Light grid'
  const module=device.createShaderModule({label,code:common+trace+relight+project})
  const pipeline=(entryPoint,bindings)=>{
    const pipe=device.createComputePipeline({label:label+' / '+entryPoint,layout:'auto',compute:{module,entryPoint}})
    const group=device.createBindGroup({layout:pipe.getBindGroupLayout(0),entries:bindings.map(binding=>({binding,resource:resources[binding]}))})
    return (pass,count)=>{
      pass.setPipeline(pipe)
      pass.setBindGroup(0,group)
      pass.dispatchWorkgroups(Math.ceil(count/64))
    }
  }
  const traceRays=pipeline('trace',[0,1,2,11])
  const atmosphere=pipeline('atmosphere',[0,4,8,9,11])
  const incoming=()=>pipeline('direct',[0,1,3,4,6,7,12,13])
  let incident=incoming()
  const convolve=pipeline('project',[0,1,2,3,4,5,10,11])
  const cached=new Array(SLOTS)
  let phase=0,begin=0,todo=0
  function update(s,corridor,jitter){
    if(resources[6]!==sun.levels[1].view){
      resources[6]=sun.levels[1].view
      incident=incoming()
    }
    const tile=Math.floor(s/TILE)
    let changes=0
    for(let id=tile-2;id<=tile+2;id++){
      const slot=mod(id,SLOTS)
      const points=corridor.get(id)?.points
      if(!points||points===cached[slot])continue
      device.queue.writeBuffer(heights,slot*ROWS*COLS*16,points)
      cached[slot]=points
      changes++
      // Retrace the adjacent reach that could see into a recycled section.
      begin=mod(slot*ROWS-36,rows)
      todo=ROWS+72
    }
    const immediate=changes>1||phase===0
    if(immediate){begin=0;todo=rows}
    const batch=immediate?todo:Math.min(todo,12)
    sun.levels[1].projected.value.toArray(data)
    sun.levels[2].projected.value.toArray(data,16)
    light.axle.value.toArray(data,32)
    light.dir.value.toArray(data,36)
    data[39]=light.gold.value
    data[35]=light.wind.value.x
    data[43]=light.wind.value.y
    light.sunColor.value.toArray(data,40)
    slice.set([phase%4,immediate||jitter?4:1,begin,batch])
    device.queue.writeBuffer(uniform,0,data)
    const encoder=device.createCommandEncoder({label})
    const pass=encoder.beginComputePass({label})
    if(batch){
      traceRays(pass,batch*COLS*8)
      begin=(begin+batch)%rows
      todo-=batch
    }
    atmosphere(pass,128)
    incident(pass,sites)
    convolve(pass,sites)
    pass.end()
    device.queue.submit([encoder.finish()])
    phase++
  }
  return {map,update}
}
