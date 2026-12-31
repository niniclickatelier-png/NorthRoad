import {ridgeShadow,extent} from './ridge-shadow.js'
import {compactGraphics,picture} from './picture.js'
import {lightRange} from './relief.js'
import {armShader,armSlots} from './grip.js'
// Orthographic reverse-Z cascades. Direct depth passes share GPU buffers per
// shape, with independent transform compaction and update rates per extent.
import * as T from 'three/webgpu'
import {Fn,normalWorld,positionWorld,samplerComparison,texture,uniform,wgslFn} from 'three/tsl'

const depthCode=`
@group(0) @binding(0) var<storage,read> transforms:array<mat4x4f>;
struct Vertex{@builtin(position) clip:vec4f,@location(0) uv:vec2f};
@vertex fn project(@location(0) p:vec3f,@location(1) uv:vec2f,@builtin(instance_index) i:u32)->Vertex{
  var v:Vertex;
  v.clip=transforms[i]*vec4f(p,1.);
  v.uv=uv;
  return v;
}
@vertex fn passenger(@location(0) p:vec3f,@location(2) joint:vec4u,@location(3) w:vec4f,
    @builtin(instance_index) i:u32)->@builtin(position) vec4f{
  let k=joint+vec4u(i+1u);
  let v=vec4f(p,1.);
  let posed=w.x*(transforms[k.x]*v)+w.y*(transforms[k.y]*v)+
            w.z*(transforms[k.z]*v)+w.w*(transforms[k.w]*v);
  return transforms[i]*posed;
}
${armShader}
@vertex fn driver(@location(0) p:vec3f,@location(2) w:vec4f,@location(3) hold:vec4f,
    @location(4) reach:vec4f,@location(5) pinch:vec4f,@builtin(instance_index) i:u32)->@builtin(position) vec4f{
  let flex=transforms[i+${armSlots+1}][0];
  let hand=p+(hold.xyz*flex.x+reach.xyz*flex.y+pinch.xyz*flex.z)*flex.w;
  let arm=driveArm(vec4f(hand,1.),w,${Array.from({length:armSlots},(_,i)=>'transforms[i+'+(i+1)+']').join(',')});
  return transforms[i]*vec4f(arm,1.);
}
@group(1) @binding(0) var leaf:texture_2d<f32>;
@group(1) @binding(1) var leaves:sampler;
@fragment fn cut(v:Vertex){
  if(textureSample(leaf,leaves,v.uv).a<.46){discard;}
}
`
// Match Three's actual depth bindings. On Android even samplerComparison()
// yields an ordinary sampler, which custom WGSL cannot pass to a compare
// instruction. In compatibility mode Three exposes raw depth as a float map.
function sunSampling(renderer){
  const compatibility=renderer.backend.compatibilityMode
  const type=compatibility?'texture_2d<f32>':'texture_depth_2d'
  const read=wgslFn(`
fn sunDepth(d:${type},p:vec2i)->f32{
  return textureLoad(d,p,0)${compatibility?'.x':''};
}`)
  if(compatibility||!renderer.hasCompatibility(T.Compatibility.TEXTURE_COMPARE)){
    // Reverse Z, clamp to edge, compare before interpolating as a linear
    // GreaterCompare sampler would. No extra sampler or texture binding.
    const compare=wgslFn(`
fn sunCompare(d:${type},uv:vec2f,z:f32)->f32{
  let size=vec2f(textureDimensions(d));
  let p=clamp(uv*size-.5,vec2f(0.),size-1.);
  let lo=vec2i(p);
  let hi=min(lo+1,vec2i(size)-1);
  let depths=vec4f(sunDepth(d,lo),sunDepth(d,vec2i(hi.x,lo.y)),
                   sunDepth(d,vec2i(lo.x,hi.y)),sunDepth(d,hi));
  let lit=select(vec4f(0.),vec4f(1.),depths<vec4f(z));
  let w=fract(p);
  let rows=mix(lit.xz,lit.yw,w.x);
  return mix(rows.x,rows.y,w.y);
}`,[read])
    return {type,read,compare,parameter:'',argument:'',samplers:[]}
  }
  // Keep this sampler local to the car. The terrain needs all 16 slots.
  // An integer proxy works without the optional float32-filterable feature.
  const filter=new T.DepthTexture(1,1,T.UnsignedIntType)
  filter.compareFunction=T.GreaterCompare
  filter.minFilter=filter.magFilter=T.LinearFilter
  const compare=wgslFn(`
fn sunCompare(d:texture_depth_2d,uv:vec2f,z:f32,sm:sampler_comparison)->f32{
  return textureSampleCompareLevel(d,sm,uv,z);
}`)
  return {type,read,compare,parameter:',sm:sampler_comparison',argument:',sm',samplers:[samplerComparison(filter)]}
}

function sunShaders({type,read,compare,parameter,argument}){
  const pcss=wgslFn(`
fn lookupSun(depth:${type},projection:mat4x4f,point:vec3f,normal:vec3f,sun:vec3f,radius:f32,quality:f32)->f32{
  let res=f32(textureDimensions(depth).x);
  let pitch=radius*2./res;
  let range=select(6.*radius,128.,radius<10.);
  let nl=abs(dot(normal,sun));
  let shift=normal*sign(dot(normal,sun))*(pitch*(1.27-.98*nl));
  let projected=(projection*vec4f(point+shift,1.)).xyz;
  let edge=max(abs(projected.x),abs(projected.y));
  if(edge>.993 || projected.z<.005 || projected.z>.99){return 1.;}
  let xy=(projected.xy*vec2f(.5,-.5)+.5)*res;
  let plane=projected.z+(.27+1.5*(1.-nl))*pitch/range;
  // Blocker search on the centre and two concentric rings. Estimate
  // penumbra in light space from the 0.27-degree apparent solar radius.
  var distance=0.;
  var count=0.;
  let reach=select(3.,1.6,radius>32.);
  // Successive points of a Vogel spiral are separated by a constant
  // angle. Rotate the previous direction instead of evaluating two
  // transcendental functions at each tap, for each cascade.
  let golden=mat2x2f(-.737368723,.675490464,-.675490464,-.737368723);
  var unit=vec2f(reach,0.);
  for(var k=0;k<9;k++){
    let stepDir=unit*sqrt(f32(k)*.125);
    unit=golden*unit;
    let sample=sunDepth(depth,vec2i(xy+stepDir));
    let height=clamp((sample-plane)*range,0.,217.);
    distance+=height;
    count+=select(0.,1.,height>0.);
  }
  if(count==0.){return 1.;}
  let soft=clamp(.00471*distance/(count*pitch),.92,18.);
  let samples=select(8,16,quality>.5);
  var visible=0.;
  // Preserve the pattern's phase when cropping the vehicle map.
  let grid=floor(xy)+select(0.,res/6.,radius<10.);
  let phase=fract(52.982*fract(dot(grid,vec2f(.06711,.00583))))*6.283;
  unit=vec2f(cos(phase),sin(phase))*soft;
  for(var i=0;i<samples;i++){
    let offs=unit*sqrt((f32(i)+.5)/f32(samples));
    unit=golden*unit;
    let occ=sunDepth(depth,vec2i(xy+offs));
    let bias=length(offs)*.54*(1.-nl)*pitch/range;
    visible+=select(0.,1.,occ<plane+bias);
  }
  return mix(1.,mix(visible/f32(samples),1.,smoothstep(.863,.993,edge)),smoothstep(.005,.075,projected.z));
}`,[read])
  const cascades=wgslFn(`
fn sunlight(p:vec3f,n:vec3f,l:vec3f,d0:${type},d1:${type},d2:${type},
   a:mat4x4f,b:mat4x4f,c:mat4x4f)->vec2f{
  let vehicle=lookupSun(d0,a,p,n,l,3.2625,1.);
  var surroundings=lookupSun(d1,b,p,n,l,49.,0.);
  if(surroundings>.01){surroundings=min(surroundings,lookupSun(d2,c,p,n,l,325.,0.));}
  let lit=min(surroundings,vehicle);
  return vec2f(lit,surroundings-lit);
}`,[pcss])

  // At chase distance a single forest-shadow texel can cover a hundred
  // pixels on the car. The branch shadow moves through the body frame
  // even when the projected velocity of the paint itself is zero.
  const chase=wgslFn(`
fn chaseLight(p:vec3f,n:vec3f,l:vec3f,travel:vec3f${parameter},d0:${type},d1:${type},d2:${type},
   a:mat4x4f,b:mat4x4f,c:mat4x4f)->f32{
  let vehicle=lookupSun(d0,a,p,n,l,3.2625,1.);
  if(vehicle<.01){return vehicle;}
  let res=f32(textureDimensions(d1).x);
  let q=(b*vec4f(p,1.)).xyz;
  let trail=(b*vec4f(travel,0.)).xyz;
  let pitch=vec2f(.5,-.5)*res;
  let centre=q.xy*pitch+.5*res;
  // No car geometry in this map. The receiver needs no slope bias.
  let z=q.z+.018/294.;
  var distance=0.;
  var count=0.;
  var arc=vec2f(1.,0.);
  let golden=mat2x2f(-.737368723,.675490464,-.675490464,-.737368723);
  for(var j=0;j<9;j++){
    let t=(f32(j)-4.)*.125;
    let xy=centre+t*trail.xy*pitch+arc*1.89;
    let height=sunDepth(d1,vec2i(xy))-z-t*trail.z;
    distance+=max(0.,height);
    count+=select(0.,1.,height>0.);
    arc=golden*arc;
  }
  // Continuous bilinear comparisons, stratified over both the projected
  // 0.27 degree solar disc and the path during a 180 degree shutter.
  let radius=clamp(.00471*3.*res*distance/max(1.,count),.78,16.);
  var lit=0.;
  for(var i=0;i<16;i++){
    let t=(f32((i*5)%16)-7.5)*.0625;
    let xy=centre+t*trail.xy*pitch+arc*radius*sqrt((f32(i)+.5)*.0625)-.5;
    arc=golden*arc;
    lit+=sunCompare(d1,(xy+.5)/res,z+t*trail.z${argument});
  }
  // The finer map covers all casters up to 185 m along the solar ray.
  // Beyond this point retain the mountains and spurs from the wide map.
  return min(min(vehicle,lit*.0625),lookupSun(d2,c,p+146.*l,n,l,325.,0.));
}`,[pcss,compare])

  // A blade or spray covers a few pixels and is itself stochastic in the
  // temporal filter. Use a bilinear depth comparison here. The car, ground,
  // rock and film path retain blocker search and variable penumbra.
  const leafFilter=wgslFn(`
fn leafShade(depth:${type},projection:mat4x4f,p:vec3f,n:vec3f,l:vec3f,r:f32)->f32{
  let res=f32(textureDimensions(depth).x);
  let nl=dot(n,l);
  let pitch=2.*r/res;
  let q=(projection*vec4f(p+n*sign(nl)*(pitch*(1.27-.98*abs(nl))),1.)).xyz;
  let edge=max(abs(q.x),abs(q.y));
  if(edge>.993 || q.z<.005 || q.z>.99){return 1.;}
  let uv=(q.xy*vec2f(.5,-.5)+.5)*res-.5;
  let origin=vec2i(uv);
  let z=q.z+(.27+1.5*(1.-abs(nl)))*pitch/select(6.*r,128.,r<10.);
  let d=vec4f(sunDepth(depth,origin),sunDepth(depth,origin+vec2i(1,0)),
              sunDepth(depth,origin+vec2i(0,1)),sunDepth(depth,origin+vec2i(1)));
  let w=fract(uv);
  let lit=select(vec4f(0.),vec4f(1.),d<vec4f(z));
  let y=mix(lit.xz,lit.yw,w.x);
  return mix(mix(y.x,y.y,w.y),1.,smoothstep(.863,.993,edge));
}`,[read])
  const foliage=wgslFn(`
fn foliageSun(p:vec3f,n:vec3f,l:vec3f,d0:${type},d1:${type},d2:${type},
   a:mat4x4f,b:mat4x4f,c:mat4x4f)->f32{
  var lit=leafShade(d0,a,p,n,l,3.2625);
  if(lit>.01){lit=min(lit,leafShade(d1,b,p,n,l,49.));}
  if(lit>.01){lit=min(lit,leafShade(d2,c,p,n,l,325.));}
  return lit;
}`,[leafFilter])

  // All points on the Targa lie inside the nearest map. Use filtered
  // comparisons for the car and for its immediate surroundings.
  const coachShadow=wgslFn(`
fn coachShadow(p:vec3f,n:vec3f,l:vec3f${parameter},
               d0:${type},d1:${type},a:mat4x4f,b:mat4x4f)->f32{
  let pitch=6.525/f32(textureDimensions(d0).x);
  let q=(a*vec4f(p+n*pitch*(1.21-.92*saturate(dot(n,l))),1.)).xyz;
  let u=(b*vec4f(p,1.)).xyz;
  let clip=vec2f(.5,-.5);
  let car=sunCompare(d0,q.xy*clip+.5,q.z+pitch*.006${argument});
  let bank=sunCompare(d1,u.xy*clip+.5,u.z+.00010${argument});
  return min(car,bank);
}`,[compare])
  return {cascades,chase,foliage,coachShadow}
}

function upload(device,data,usage){
  const buffer=device.createBuffer({size:(data.byteLength+3)&~3,usage,mappedAtCreation:true})
  new data.constructor(buffer.getMappedRange(),0,data.length).set(data)
  buffer.unmap()
  return buffer
}

function depthBindings(device,renderer) {
  const geometryCache=new WeakMap(),alphaCache=new WeakMap()
  const shader=device.createShaderModule({label:'Sun / depth and foliage',code:depthCode})
  const transformLayout=device.createBindGroupLayout({entries:[
    {binding:0,visibility:GPUShaderStage.VERTEX,buffer:{type:'read-only-storage'}}
  ]})
  const alphaLayout=device.createBindGroupLayout({entries:[
    {binding:0,visibility:GPUShaderStage.FRAGMENT,texture:{}},
    {binding:1,visibility:GPUShaderStage.FRAGMENT,sampler:{}}
  ]})
  const data=new Float32Array(32768*16)
  const transforms=device.createBuffer({label:'Sun / compacted transforms',size:data.byteLength,usage:GPUBufferUsage.STORAGE|GPUBufferUsage.COPY_DST})
  const stream=device.createBindGroup({layout:transformLayout,entries:[{binding:0,resource:{buffer:transforms}}]})
  const descriptor={
    label:'Sun / opaque',
    layout:device.createPipelineLayout({bindGroupLayouts:[transformLayout]}),
    vertex:{module:shader,entryPoint:'project',buffers:[{arrayStride:20,attributes:[
      {format:'float32x3',offset:0,shaderLocation:0},{format:'float32x2',offset:12,shaderLocation:1}
    ]}]},
    primitive:{topology:'triangle-list',cullMode:'none'},
    depthStencil:{depthWriteEnabled:true,depthCompare:'greater',format:'depth32float'}
  }
  const opaque=device.createRenderPipeline(descriptor)
  let posed
  const passenger=()=>posed??=device.createRenderPipeline({...descriptor,label:'Sun / passengers',
    vertex:{module:shader,entryPoint:'passenger',buffers:[descriptor.vertex.buffers[0],
      {arrayStride:8,attributes:[
        {format:'uint8x4',offset:0,shaderLocation:2},{format:'unorm8x4',offset:4,shaderLocation:3}
      ]}]}
  })
  const driver=device.createRenderPipeline({...descriptor,label:'Sun / driver',
    vertex:{module:shader,entryPoint:'driver',buffers:[descriptor.vertex.buffers[0],
      {arrayStride:4,attributes:[{format:'unorm8x4',offset:0,shaderLocation:2}]},
      {arrayStride:24,attributes:[3,4,5].map(i=>({format:'snorm16x4',offset:(i-3)*8,shaderLocation:i}))}]}
  })
  const leaves=device.createRenderPipeline({...descriptor,label:'Sun / foliage',
    layout:device.createPipelineLayout({bindGroupLayouts:[transformLayout,alphaLayout]}),
    fragment:{module:shader,entryPoint:'cut',targets:[]}
  })
  const sampler=device.createSampler({minFilter:'linear',magFilter:'linear',mipmapFilter:'linear',addressModeU:'repeat',addressModeV:'repeat'})
  function alpha(texture){
    let group=alphaCache.get(texture)
    if(!group){
      renderer.initTexture(texture)
      const view=renderer.backend.get(texture).texture.createView()
      group=device.createBindGroup({layout:alphaLayout,entries:[{binding:0,resource:view},{binding:1,resource:sampler}]})
      alphaCache.set(texture,group)
    }
    return group
  }
  function bind(geo) {
    const cached=geometryCache.get(geo)
    if(cached){
      if(cached.strap&&cached.version!==geo.attributes.position.version){
        const p=geo.attributes.position
        for(let i=0;i<p.count;i++)cached.strap[5*i+2]=p.getZ(i)
        device.queue.writeBuffer(cached.base,0,cached.strap)
        cached.version=p.version
      }
      return cached
    }
    const {position,uv}=geo.attributes
    const vertices=new Float32Array(position.count*5)
    for(let i=0;i<position.count;i++){
      vertices[i*5]=position.getX(i);vertices[i*5+1]=position.getY(i);vertices[i*5+2]=position.getZ(i)
      if(uv){vertices[i*5+3]=uv.getX(i);vertices[i*5+4]=uv.getY(i)}
    }
    const strap=geo.userData.strap
    const base=upload(device,vertices,GPUBufferUsage.VERTEX|(strap?GPUBufferUsage.COPY_DST:0))
    const indices=geo.userData.shadowIndices||geo.index?.array
    const index=indices?upload(device,indices.subarray(0,geo.userData.fullCount),GPUBufferUsage.INDEX):null
    const format=indices?.BYTES_PER_ELEMENT===4?'uint32':'uint16'
    const size=geo.userData.fullCount||geo.index?.count||position.count
    let arm,fingers
    if(geo.userData.armPose){
      const w=geo.attributes._arm,v=new Uint8Array(w.count*4)
      for(let i=0;i<w.count;i++)for(let k=0;k<4;k++)v[i*4+k]=Math.round(w.getComponent(i,k)*255)
      arm=upload(device,v,GPUBufferUsage.VERTEX)
      fingers=upload(device,geo.attributes._hold.data.array,GPUBufferUsage.VERTEX)
    }
    let skin
    if(geo.userData.joints){
      // The two normalized byte attributes already contain the exact
      // uint8x4 and unorm8x4 payloads. Interleave one word at a time.
      const words=({array:a})=>new Uint32Array(a.buffer,a.byteOffset,a.byteLength/4)
      const joints=words(geo.attributes._bone),weights=words(geo.attributes._weight)
      const packed=new Uint32Array(joints.length*2)
      for(let i=0;i<joints.length;i++){
        packed[2*i]=joints[i]
        packed[2*i+1]=weights[i]
      }
      skin=upload(device,packed,GPUBufferUsage.VERTEX)
    }
    const info={base,index,format,size,arm,fingers,skin}
    if(strap){info.strap=vertices;info.version=position.version}
    geometryCache.set(geo,info)
    geo.addEventListener('dispose',()=>{base.destroy();index?.destroy();arm?.destroy();fingers?.destroy();skin?.destroy();geometryCache.delete(geo)})
    return info
  }
  return {data,transforms,stream,bind,opaque,driver,passenger,leaves,alpha,transformLayout}
}

function layer(renderer,res,r,anchor){
  function allocate(){
    const map=new T.DepthTexture(res,res,T.FloatType)
    // Standalone depth maps need their own disposal listener. A texture
    // owned by a RenderTarget relies on disposal of that target instead.
    map.name='Sun '+r+' m'
    renderer.initTexture(map)
    return map
  }
  const node=texture(allocate())
  let view=renderer.backend.get(node.value).texture.createView()
  function resize(n){
    if(n===res)return
    res=n
    const map=node.value
    map.dispose()
    map.image.width=map.image.height=n
    map.needsUpdate=true
    renderer.initTexture(map)
    view=renderer.backend.get(map).texture.createView()
    axis.set(0,0,0)
  }
  const projected=uniform(new T.Matrix4())
  const pos=new T.Vector3(),axis=new T.Vector3(),u=new T.Vector3(),v=new T.Vector3()
  const frustum=new T.Frustum()
  function set(origin,direction){
    const texel=2*r/res
    u.set(direction.z,0,-direction.x).normalize()
    v.crossVectors(direction,u)
    pos.copy(origin);axis.copy(direction)
    const snap=d=>Math.round(d/texel)*texel
    // A low sun can cast a 30 m luggage shadow. The contact layer
    // only holds the vehicle. Keep its transverse texel pitch while
    // providing enough depth for a receiver on the downhill grade.
    const depth=r<10?128:6*r,originDepth=r<10?.88:.35
    const mx=projected.value.set(
      u.x/r,u.y/r,u.z/r,-snap(u.dot(origin))/r,
      v.x/r,v.y/r,v.z/r,-snap(v.dot(origin))/r,
      axis.x/depth,axis.y/depth,axis.z/depth,originDepth-axis.dot(origin)/depth,
      0,0,0,1)
    frustum.setFromProjectionMatrix(mx,T.WebGPUCoordinateSystem,true)
    return mx
  }
  return {get view(){return view},node,resize,projected,r,set,pos,axis,anchor,frustum}
}

export function sunMaps(renderer,light,quality='film'){
  const device=renderer.backend.device
  const ctx=depthBindings(device,renderer)
  const resolution=q=>picture(q).sun
  const far=compactGraphics&&quality!=='film'?1024:2048
  const size=resolution(quality)
  // The Targa, including rack and suspension movement, fits a 2.26 m
  // sphere. Crop the prior 4.35 m projection to its central 75% on both
  // axes. Texel pitch and the 128 m low-sun depth range stay unchanged.
  const levels=[layer(renderer,size*.75,3.2625,0),layer(renderer,Math.min(3072,size),49,1.7),layer(renderer,far,325,12)]
  const nodes=levels.map(l=>l.node),maps=levels.map(l=>l.projected)
  const sampling=sunSampling(renderer)
  const {cascades,chase,foliage,coachShadow}=sunShaders(sampling)
  const horizon=ridgeShadow(renderer,light,layer(renderer,far,extent,142),sampling)
  const daylight=p=>light.direct(p).mul(horizon.factor(p))
  const visibility=(p,n)=>cascades(p,n,light.dir,...nodes,...maps)
  const primary=visibility(positionWorld,normalWorld).toVar()
  const filtered=v=>light.shadows.mix(1,v)
  const sample=(p,n)=>filtered(visibility(p,n).x.mul(daylight(p)))
  light.visibility=sample
  // The road follows only the part of the shadow cast by the car.
  // Where a mountain or the tunnel roof already blocks the light the
  // aggregate must keep moving through the exposure, even under the car.
  const sunlight=daylight(positionWorld).toVar()
  light.carShade=primary.y.mul(sunlight).mul(light.shadows)
  light.foliage=quality==='film'?sample:(p,n)=>filtered(foliage(p,n,light.dir,...nodes,...maps).mul(daylight(p)))
  const travel=uniform(new T.Vector3())
  let passengers
  const coach=chase(positionWorld,normalWorld,light.dir,travel,...sampling.samplers,...nodes,...maps)
  if(compactGraphics&&quality!=='film'){
    const nearby=coachShadow(positionWorld,normalWorld,light.dir,...sampling.samplers,nodes[0],nodes[1],maps[0],maps[1])
    light.coachSun=filtered(nearby.mul(light.direct(light.axle)).mul(horizon.atCar()))
  }
  const key=Fn(builder=>passengers?.has(builder.object)?coach:primary.x)()
  light.sun.shadow.shadowNode=filtered(key.mul(sunlight))
  const sphere=new T.Sphere(),local=new T.Matrix4(),clip=new T.Matrix4()
  const inverse=new T.Matrix4(),bounds=new T.Box3(),tile=new T.Box3()
  const unit=new T.Box3(new T.Vector3(-1,-1,0),new T.Vector3(1,1,1))
  let visitorShadow=false
  function render(scene,vehicle,force=false,populations,meadow,peaks){
    if(quality!=='film')passengers=vehicle.coachwork
    const enc=device.createCommandEncoder({label:'Sun / scene'})
    const {stream,data,bind,transforms,leaves,opaque}=ctx
    let used=0,draws=0,triangles=0
    scene.updateMatrixWorld()
    const origin=vehicle.car.position
    draws+=horizon.draw(enc,origin,peaks,force)
    for(const [i,l] of levels.entries()){
      const hold=1+light.work*.61
      // Refresh the 49 m map while the flock or the other car moves,
      // and once more after it leaves. Never bake a visitor into a
      // distant map which can remain stationary for seconds.
      const moving=i===1&&(visitorShadow||vehicle.visitors?.shadow)
      if(i>0&&!force&&!moving&&l.pos.distanceTo(origin)<l.anchor*hold&&
        l.axis.dot(light.dir.value)>1-.000002*hold*hold)continue
      const proj=l.set(origin,light.dir.value)
      bounds.copy(unit).applyMatrix4(inverse.copy(proj).invert()).expandByScalar(.02)
      if(i)populations.light(enc,i,l,proj)
      const pass=enc.beginRenderPass({label:'Sun / '+l.r+' m',colorAttachments:[],
        depthStencilAttachment:{view:l.view,depthLoadOp:'clear',depthClearValue:0,depthStoreOp:'store'}})
      pass.setBindGroup(0,stream)
      let pipeline
      function draw(o){
        if(!o.isMesh||!o.castShadow||o.isSkinnedMesh)return
        const geo=o.geometry
        // A 3.86 km wide ground strip will almost always pass a sphere
        // test. Intersect all eight corners of the light volume first.
        let range
        if(geo.userData.lod){
          tile.copy(geo.boundingBox).applyMatrix4(o.matrixWorld)
          if(!bounds.intersectsBox(tile)||!l.frustum.intersectsBox(tile))return
          range=lightRange(geo.userData.lod[0],tile.max.z,bounds)
          if(!range.count)return
        }
        if(!geo.boundingSphere)geo.computeBoundingSphere()
        const alpha=o.material.alphaTest>.1&&o.material.map
        const first=used
        if(o.isInstancedMesh){
          if(!o.boundingSphere)o.computeBoundingSphere()
          if(!l.frustum.intersectsSphere(sphere.copy(o.boundingSphere).applyMatrix4(o.matrixWorld)))return
          for(let k=0;k<o.count;k++){
            o.getMatrixAt(k,local)
            local.premultiply(o.matrixWorld)
            sphere.copy(geo.boundingSphere).applyMatrix4(local)
            if(sphere.radius<l.r*.00165||!l.frustum.intersectsSphere(sphere))continue
            clip.multiplyMatrices(proj,local).toArray(data,16*used++)
          }
        }else{
          if(!l.frustum.intersectsSphere(sphere.copy(geo.boundingSphere).applyMatrix4(o.matrixWorld)))return
          clip.multiplyMatrices(proj,o.matrixWorld).toArray(data,16*used++)
        }
        if(first===used)return
        const {base,index,format,size,arm,fingers,skin}=bind(geo)
        const count=used-first
        // Joint transforms follow the model matrix. Keep their storage
        // out of the instance count.
        if(arm){
          pass.setVertexBuffer(1,arm)
          pass.setVertexBuffer(2,fingers)
          for(const matrix of geo.userData.armPose)matrix.toArray(data,16*used++)
          geo.userData.flex.toArray(data,16*used)
          data[16*used+3]=geo.userData.extent
          used++
        }
        if(skin){
          pass.setVertexBuffer(1,skin)
          for(const matrix of geo.userData.joints)matrix.toArray(data,16*used++)
        }
        if(used*16>data.length)throw new Error('Sun transform buffer exceeded')
        const next=skin?ctx.passenger():arm?ctx.driver:alpha?leaves:opaque
        if(pipeline!==next){pass.setPipeline(next);pipeline=next}
        if(alpha)pass.setBindGroup(1,ctx.alpha(alpha))
        const length=range?.count??size
        pass.setVertexBuffer(0,base)
        if(index){
          pass.setIndexBuffer(index,format)
          pass.drawIndexed(length,count,range?.start??0,0,first)
        }else pass.draw(size,count,0,first)
        draws++
        triangles+=length/3*count
      }
      if(i===0)vehicle.car.traverseVisible(draw)
      else for(const group of scene.children){
        if(group===vehicle.car||!group.visible||group.userData.noSun)continue
        if(group===vehicle.visitors?.roadside&&(i!==1||!vehicle.visitors.shadow))continue
        group.traverseVisible(draw)
      }
      if(i)draws+=populations.draw(pass,ctx)
      if(i)draws+=meadow.shadow(pass,l,i)
      pass.end()
    }
    visitorShadow=!!vehicle.visitors?.shadow
    device.queue.writeBuffer(transforms,0,data,0,used*16)
    device.queue.submit([enc.finish()])
    return {draws,triangles}
  }
  function preset(q){
    levels[0].resize(resolution(q)*.75)
    levels[1].resize(Math.min(3072,resolution(q)))
  }
  return {render,levels,preset,travel:travel.value,layout:ctx.transformLayout}
}
