// One compute invocation encodes a 4 x 4 block. The storage buffer is a
// scratchpad: each mip is immediately copied into a sampleable compressed
// texture, then the next mip reuses the same memory.
import * as T from 'three/webgpu'
import {reserveDetail} from './gpu.js'

const blocks=`
@group(0) @binding(0) var src:texture_2d<f32>;
@group(0) @binding(1) var<storage,read_write> rgb:array<vec4u>;
@group(0) @binding(2) var<storage,read_write> normal:array<vec4u>;
@group(0) @binding(3) var<storage,read_write> rough:array<vec2u>;

// BC4_UNORM: an eight-step descending ramp. Index 0 is the top, 1
// the bottom, 2..7 the intermediate values. The fifth triplet crosses
// the dword boundary. BC5 is two independent BC4 blocks.
fn bc4(v:array<f32,16>)->vec2u{
  var lo=1.;var hi=0.;
  for(var i=0u;i<16u;i++){lo=min(lo,v[i]);hi=max(hi,v[i]);}
  let a=u32(round(saturate(hi)*255.));
  let b=u32(round(saturate(lo)*255.));
  var head=a|(b<<8u);var tail=0u;
  if(a>b){
    let gain=7./f32(a-b);
    for(var i=0u;i<16u;i++){
      let d=u32(clamp(round((f32(a)-v[i]*255.)*gain),0.,7.));
      let code=select(select(d+1u,1u,d==7u),0u,d==0u);
      let shift=16u+i*3u;
      if(shift<32u){head|=code<<shift;}
      if(shift==31u){tail|=code>>1u;}
      if(shift>=32u){tail|=code<<(shift-32u);}
    }
  }
  return vec2u(head,tail);
}

// BC7 mode 6, one RGBA subset, 7+1-bit endpoints with a shared p-bit
// per endpoint. Fit the line through actual colours from this block.
fn bc7(v:array<vec4f,16>)->vec4u{
  var mean=vec4f(0.);
  for(var i=0u;i<16u;i++){mean+=v[i];}
  mean*=.0625;
  var a=mean;var b=mean;var best=0.;
  for(var i=0u;i<16u;i++){
    let e=v[i]-mean;let d=dot(e,e);
    if(d>best){best=d;a=v[i];}
  }
  best=0.;
  for(var i=0u;i<16u;i++){
    let e=v[i]-a;let d=dot(e,e);
    if(d>best){best=d;b=v[i];}
  }
  // Only three bits are stored for texel zero. It must be on the
  // low-index side of the fit; exchange endpoints before quantising.
  if(dot(v[0]-a,b-a)>.5*best){let t=a;a=b;b=t;}
  let x=vec4u(round(a*255.));
  let y=vec4u(round(b*255.));
  let l=x>>vec4u(1u);let h=y>>vec4u(1u);
  let p0=select(0u,1u,dot(vec4f(x&vec4u(1u)),vec4f(1.))>=2.);
  let p1=select(0u,1u,dot(vec4f(y&vec4u(1u)),vec4f(1.))>=2.);
  let w0=64u|(l.r<<7u)|(h.r<<14u)|(l.g<<21u)|(h.g<<28u);
  let w1=(h.g>>4u)|(l.b<<3u)|(h.b<<10u)|(l.a<<17u)|(h.a<<24u)|(p0<<31u);
  var w2=p1;var w3=0u;
  let slope=(b-a)*(15./max(best,.000001));
  for(var i=0u;i<16u;i++){
    let code=u32(clamp(round(dot(v[i]-a,slope)),0.,15.));
    if(i==0u){w2|=min(code,7u)<<1u;}
    else if(i<8u){w2|=code<<(i*4u);}
    else{w3|=code<<((i-8u)*4u);}
  }
  return vec4u(w0,w1,w2,w3);
}

// Independent two-bit interpolation in mode 5 keeps fine scatter
// separate from the base material. Rotate a high-contrast split or
// patch into the scalar slot when that is a better fit.
fn rotate(c:vec4f,r:u32)->vec4f{
  if(r==1u){return c.wyzx;}
  if(r==2u){return c.xwzy;}
  if(r==3u){return c.xywz;}
  return c;
}
fn wear(v:array<vec4f,16>)->vec4u{
  var lo=vec4f(1.);var hi=vec4f(0.);
  for(var i=0u;i<16u;i++){lo=min(lo,v[i]);hi=max(hi,v[i]);}
  let spread=hi-lo;
  // Green is tar, blue is a resurfaced patch. The alpha channel is
  // independent fine grit. Red (wheel polish) stays with the colour.
  var r=0u;
  if(spread.g>spread.w*1.3||spread.b>spread.w*1.3){r=select(3u,2u,spread.g>=spread.b);}
  let uv=rotate(spread,r);
  var a=rotate(lo,r);var b=rotate(hi,r);
  let axis=select(select(2u,1u,uv.g>=uv.b),0u,uv.r>=max(uv.g,uv.b));
  var f=vec3f(0.);
  for(var i=0u;i<16u;i++){
    let c=rotate(v[i],r);
    let e=c-.5*(a+b);
    f+=e.xyz*e[axis];
  }
  let begin=rotate(v[0],r);
  let start=vec4f(select(b.xyz,a.xyz,f>=vec3f(0.)),a.w);
  let end=vec4f(select(a.xyz,b.xyz,f>=vec3f(0.)),b.w);
  let reverse=dot(begin.xyz-start.xyz,end.xyz-start.xyz)>.5*dot(uv.xyz,uv.xyz);
  let swap=vec4<bool>(vec3<bool>(reverse),begin.w>.5*(a.w+b.w));
  a=select(start,end,swap);b=select(end,start,swap);
  let l=vec4u(round(a*vec4f(127.,127.,127.,255.)));
  let h=vec4u(round(b*vec4f(127.,127.,127.,255.)));
  let w0=32u|(r<<6u)|(l.r<<8u)|(h.r<<15u)|(l.g<<22u)|(h.g<<29u);
  let w1=(h.g>>3u)|(l.b<<4u)|(h.b<<11u)|(l.a<<18u)|(h.a<<26u);
  var w2=h.a>>6u;var w3=0u;
  let scale=vec4f((b.xyz-a.xyz)*(3./max(.000001,dot(uv.xyz,uv.xyz))),3./max(uv.w,.000001)*sign(b.w-a.w));
  for(var i=0u;i<16u;i++){
    let d=rotate(v[i],r)-a;
    let t=vec2u(clamp(round(vec2f(dot(d.xyz,scale.xyz),d.w*scale.w)),vec2f(0.),vec2f(3.)));
    if(i==0u){w2|=min(t.x,1u)<<2u;w3|=min(t.y,1u)<<1u;}
    else{
      let shift=2u*i;
      w2|=t.x<<(shift+1u);
      if(i==15u){w3|=t.x>>1u;}
      w3|=t.y<<shift;
    }
  }
  return vec4u(w0,w1,w2,w3);
}

// Calibrated rise in metres for the resurfaced section, bead of tar,
// and coarse chip. The fine stone normals are applied in the material.
fn rise(p:vec2i,size:vec2i)->f32{
  let c=textureLoad(src,clamp(p,vec2i(0),size-1),0);
  return dot(c,vec4f(.018,.0038,.0056,.0036));
}
fn texel(id:vec3u,i:u32)->vec2i{
  return vec2i(id.xy*4u+vec2u(i%4u,i/4u));
}
@compute @workgroup_size(8,8)
fn main(@builtin(global_invocation_id) id:vec3u){
  let size=textureDimensions(src);
  if(any(id.xy*4u>=size)){return;}
  let offset=id.y*((size.x+63u)/64u*16u)+id.x;
  let small=id.y*((size.x+127u)/128u*32u)+id.x;
  let spacing=vec2f(size)/vec2f(8.,12.);
  var colours:array<vec4f,16>;
  var nx:array<f32,16>;var ny:array<f32,16>;var r:array<f32,16>;
  for(var i=0u;i<16u;i++){
    let p=texel(id,i);
    let c=textureLoad(src,p,0);
    colours[i]=c;
    let dim=vec2i(size);
    let dx=rise(p-vec2i(1,0),dim)-rise(p+vec2i(1,0),dim);
    let dy=rise(p-vec2i(0,1),dim)-rise(p+vec2i(0,1),dim);
    let slope=normalize(vec3f(vec2f(dx,dy)*spacing*.5,1.));
    nx[i]=slope.x*.5+.5;ny[i]=slope.y*.5+.5;
    r[i]=saturate(.824-c.g*.251-c.b*.078+(c.a-.5)*.19);
  }
  rgb[offset]=wear(colours);
  normal[offset]=vec4u(bc4(nx),bc4(ny));
  rough[small]=bc4(r);
}`

export function blockPress(renderer,input,levels,rows) {
  const {device}=renderer.backend
  const {width,height}=input
  const module=device.createShaderModule({label:'Road / BC7, BC5, BC4',code:blocks})
  const pipeline=device.createComputePipeline({layout:'auto',compute:{module,entryPoint:'main'}})
  const specs=[
    ['Dry mix',T.RGBA_BPTC_Format,16],
    ['Slope',T.RED_GREEN_RGTC2_Format,16],
    ['Roughness',T.RED_RGTC1_Format,8]
  ]
  let bytes=0
  const maps=specs.map(([label,format,stride])=>{
    const mips=Array.from({length:levels},(_,i)=>{
      const w=width>>i,h=(height>>i)*rows
      bytes+=w*h/16*stride
      return {width:w,height:h}
    })
    const texture=new T.CompressedTexture(mips,width,height*rows,format)
    // Three creates the BC image; all bytes come directly from the GPU.
    texture.source.dataReady=false
    texture.needsUpdate=true
    texture.name='Road / '+label
    texture.wrapS=texture.wrapT=T.RepeatWrapping
    texture.minFilter=T.LinearMipmapLinearFilter
    texture.anisotropy=8
    renderer.initTexture(texture)
    const gpu=renderer.backend.get(texture).texture
    const pitch=w=>Math.ceil(w/4*stride/256)*256
    const buffer=device.createBuffer({size:pitch(width)*height/4,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
    return {texture,gpu,buffer,pitch}
  })
  const groups=Array.from({length:levels},(_,i)=>device.createBindGroup({
    layout:pipeline.getBindGroupLayout(0),
    entries:[{binding:0,resource:input.createView({baseMipLevel:i,mipLevelCount:1})},
      ...maps.map(({buffer},idx)=>({binding:idx+1,resource:{buffer}}))]
  }))
  function encode(enc,level,row,stamps){
    const w=width>>level,h=height>>level
    const pass=enc.beginComputePass({label:'Road / compress',timestampWrites:stamps})
    pass.setPipeline(pipeline)
    pass.setBindGroup(0,groups[level])
    pass.dispatchWorkgroups(Math.ceil(w/32),Math.ceil(h/32))
    pass.end()
    for(const {buffer,pitch,gpu} of maps){
      enc.copyBufferToTexture({buffer,bytesPerRow:pitch(w)},
        {texture:gpu,mipLevel:level,origin:[0,row*h,0]},[w,h,1])
    }
  }
  const [pages,normal,roughness]=maps.map(m=>m.texture)
  return {pages,normal,roughness,bytes,encode}
}

// The finer level comes from photographed aggregate. Retain the full
// resolution close to the wheels (0.85 and 2.1 mm / texel) without keeping
// the large 32-bit source images resident.
const detail=['asphalt','chip','seal','asphalt-n','chip-n','shale-n','powder-n','rock','shale','powder',
  'grass','ground','scree','talus','beds','splits','meadow']
const survey=['ice','karst','gorge','deposition','channels','bars','firn']
export const surfaceMaps=[...detail,'horizon','slopes',...survey]

// Hint just one large JPEG ahead. Load errors still propagate through the
// original promise. A browser can discard speculative decodes under memory
// pressure, in which case initTexture will do the normal synchronous upload.
export async function* surfaceSequence(jobs){
  const hint=name=>jobs.get(name)?.then(map=>map.image.decode?.()).catch(()=>{})
  const layers=survey.filter(name=>jobs.has(name))
  const first=hint('slopes')
  for(const name of detail)if(jobs.has(name))yield await jobs.get(name)
  await first
  await hint('horizon')
  let pending=hint(layers[0])
  // The green channel of horizon comes from the blue channel of slopes.
  // Keep the source alive until both textures have been packed.
  if(jobs.has('horizon'))yield await jobs.get('horizon')
  if(jobs.has('slopes'))yield await jobs.get('slopes')
  for(const [i,name] of layers.entries()){
    await pending
    if(i+1<layers.length)pending=hint(layers[i+1])
    yield await jobs.get(name)
  }
}

// All regions and progressive levels share the device's four encoders.
const presses=new WeakMap()
function surfacePress(device){
  if(presses.has(device))return presses.get(device)
  const code=blocks+`
@compute @workgroup_size(8,8)
fn aggregate(@builtin(global_invocation_id) id:vec3u){
  let size=textureDimensions(src);
  if(any(id.xy*4u>=size)){return;}
  let offset=id.y*((size.x+63u)/64u*16u)+id.x;
  var colours:array<vec4f,16>;
  for(var i=0u;i<16u;i++){colours[i]=textureLoad(src,texel(id,i),0);}
  rgb[offset]=bc7(colours);
}
@compute @workgroup_size(8,8)
fn mineral(@builtin(global_invocation_id) id:vec3u){
  let size=textureDimensions(src);
  if(any(id.xy*4u>=size)){return;}
  let offset=id.y*((size.x+63u)/64u*16u)+id.x;
  var u:array<f32,16>;var v:array<f32,16>;
  for(var i=0u;i<16u;i++){
    let n=textureLoad(src,texel(id,i),0);
    u[i]=n.x;v[i]=n.y;
  }
  rgb[offset]=vec4u(bc4(u),bc4(v));
}
@group(0) @binding(4) var topo:texture_2d<f32>;
@compute @workgroup_size(8,8)
fn occlusion(@builtin(global_invocation_id) id:vec3u){
  let size=textureDimensions(src);
  if(any(id.xy*4u>=size)){return;}
  let offset=id.y*((size.x+63u)/64u*16u)+id.x;
  var u:array<f32,16>;var v:array<f32,16>;
  for(var i=0u;i<16u;i++){
    u[i]=textureLoad(src,texel(id,i),0).r;
    v[i]=textureLoad(topo,texel(id,i),0).b;
  }
  rgb[offset]=vec4u(bc4(u),bc4(v));
}
@compute @workgroup_size(8,8)
fn masks(@builtin(global_invocation_id) id:vec3u){
  let size=textureDimensions(src);
  if(any(id.xy*4u>=size)){return;}
  let offset=id.y*((size.x+63u)/64u*16u)+id.x;
  var colours:array<vec4f,16>;
  for(var i=0u;i<16u;i++){
    let c=textureLoad(src,texel(id,i),0);
    colours[i]=vec4f(c.r,c.g,.5,c.b);
  }
  rgb[offset]=wear(colours);
}`
  const module=device.createShaderModule({label:'Film / surfaces',code})
  const pipe=entryPoint=>device.createComputePipeline({layout:'auto',compute:{module,entryPoint}})
  const colour=pipe('aggregate'),relief=pipe('mineral'),masks=pipe('masks'),occlusion=pipe('occlusion')
  const press={colour,relief,masks,occlusion}
  presses.set(device,press)
  return press
}

export async function pressSurfaces(renderer,jobs,step,signal,background=false){
  signal?.throwIfAborted()
  const {device}=renderer.backend
  if(!device.features.has('texture-compression-bc')){
    step(surfaceMaps.filter(name=>jobs.has(name)).length)
    return
  }
  const {colour,relief,masks,occlusion}=surfacePress(device)
  const result={}
  let buffer,tick=performance.now()
  async function pack(map,topo){
    const {name,image:{width,height}}=map
    // The next source can still be in flight. Grow the staging buffer
    // only when necessary, including WebGPU's 256-byte row padding.
    const bytes=Math.ceil(width/64)*256*(height/4)
    const normal=name.endsWith('-n')||['slopes','horizon','gorge','talus'].includes(name)
    const pipeline=name==='horizon'?occlusion:['ice','firn','channels'].includes(name)?masks:normal?relief:colour
    const mips=[]
    for(let w=width,h=height;w>=4&&h>=4&&w%4===0&&h%4===0;w>>=1,h>>=1)mips.push({width:w,height:h})
    const compressed=new T.CompressedTexture(mips,width,height,normal?T.RED_GREEN_RGTC2_Format:T.RGBA_BPTC_Format)
    compressed.source.dataReady=false
    compressed.needsUpdate=true
    compressed.name=map.name
    compressed.wrapS=compressed.wrapT=T.RepeatWrapping
    compressed.minFilter=T.LinearMipmapLinearFilter
    compressed.anisotropy=map.anisotropy
    result[name]=compressed
    function allocate(){
      if(!buffer||buffer.size<bytes){
        buffer?.destroy()
        buffer=device.createBuffer({size:bytes,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_SRC})
      }
      renderer.initTexture(map)
      renderer.initTexture(compressed)
    }
    if(background)await reserveDetail(device,allocate)
    else allocate()
    signal?.throwIfAborted()
    const source=renderer.backend.get(map).texture
    const texture=renderer.backend.get(compressed).texture
    const enc=device.createCommandEncoder({label:'Film / surfaces'})
    for(const [i,size] of mips.entries()){
      const pass=enc.beginComputePass()
      pass.setPipeline(pipeline)
      const view={baseMipLevel:i,mipLevelCount:1}
      const entries=[{binding:0,resource:source.createView(view)},{binding:1,resource:{buffer}}]
      if(name==='horizon')entries.push({binding:4,resource:topo.createView(view)})
      pass.setBindGroup(0,device.createBindGroup({layout:pipeline.getBindGroupLayout(0),entries}))
      pass.dispatchWorkgroups(Math.ceil(size.width/32),Math.ceil(size.height/32))
      pass.end()
      enc.copyBufferToTexture({buffer,bytesPerRow:Math.ceil(size.width/64)*256},{texture,mipLevel:i},size)
    }
    device.queue.submit([enc.finish()])
    map.dispose()
    map.image.close?.()
    map.image=null
  }
  try{
    for await(const map of surfaceSequence(jobs)){
      signal?.throwIfAborted()
      let topo
      if(map.name==='horizon'){
        const slopes=await jobs.get('slopes')
        signal?.throwIfAborted()
        if(background)await reserveDetail(device,()=>renderer.initTexture(slopes))
        else renderer.initTexture(slopes)
        topo=renderer.backend.get(slopes).texture
      }
      await pack(map,topo)
      step()
      if(background)await device.queue.onSubmittedWorkDone()
      else if(performance.now()-tick>=65){
        await new Promise(resolve=>setTimeout(resolve,0))
        tick=performance.now()
      }
    }
    return result
  }catch(error){
    for(const map of Object.values(result))map.dispose()
    throw error
  }finally{
    buffer?.destroy()
  }
}
