// All shapes of a given material share a resident population across tiles.
// A view (lens, mirror, water, probe or the sun) builds its own compact list
// of matrices immediately before drawing. Nothing travels back to the CPU.
import * as T from 'three/webgpu'
import {compactGraphics} from './picture.js'
import {countIndirect,gpuAttribute,indirect,makeBuffer} from './gpu.js'
import {route,TILE} from './route.js'
import {crownFade} from './scrub.js'
import {pineReach} from './conifers.js'
import {retireMesh} from './warmup.js'

const scatter=(lod,trees)=>`
struct View {
  planes:array<vec4f,6>,
  project:mat4x4f,
  scale:vec4f
}
struct Instance {world:mat4x4f, tint:vec4f}
struct Pool {shape:vec4f, size:vec4u, instances:array<Instance>}
struct Draw {vertices:u32,visible:atomic<u32>,base:u32,offset:u32,first:u32}
@group(0) @binding(0) var<uniform> view:View;
@group(0) @binding(1) var<storage,read> group:Pool;
@group(0) @binding(2) var<storage,read_write> args:Draw;
@group(0) @binding(3) var<storage,read_write> pose:array<mat4x4f>;
${trees?`
@group(0) @binding(4) var<storage,read_write> small:Draw;
@group(0) @binding(5) var<storage,read_write> reduced:array<mat4x4f>;
@group(0) @binding(6) var<storage,read_write> cards:Draw;
@group(0) @binding(7) var<storage,read_write> places:array<vec4f>;
@group(0) @binding(8) var<storage,read_write> species:array<vec4f>;`:`
@group(0) @binding(4) var<storage,read_write> hue:array<vec4f>;`}
${lod&&!trees?`
@group(0) @binding(5) var<storage,read_write> small:Draw;
@group(0) @binding(6) var<storage,read_write> reduced:array<mat4x4f>;
@group(0) @binding(7) var<storage,read_write> shade:array<vec4f>;`:''}
@compute @workgroup_size(128)
fn main(@builtin(global_invocation_id) id:vec3u){
  if(id.x>=group.size.x){return;}
  let item=group.instances[id.x];
  let sun=view.scale.z>0.;
  if(sun&&item.tint.w<.5){return;}
  let m=item.world;
  let centre=m*vec4f(group.shape.xyz,1.);
  let scale=max(dot(m[0],m[0]),max(dot(m[1],m[1]),dot(m[2],m[2])));
  let radius=group.shape.w*sqrt(scale);
  let depth=max(.0,(view.project*centre).w);
  // The woody understory also has a silhouette layer. Keep the
  // separate branches only while the leaves can still be resolved.
  let shrub=group.size.y==1u;
  let pine=group.size.y==2u;
  let detail=group.size.y==3u;
  let helper=view.scale.w>0.;
  let guide=group.size.y==4u&&!helper&&!sun;
  if(!sun&&shrub&&depth>select(${crownFade.end}.+radius,29.,helper)){return;}
  if(!guide&&radius<view.scale.x*depth*select(1.,select(1.34,2.43,helper),detail&&!sun)){return;}
  for(var i=0u;i<6u;i++){
    if(dot(centre,view.planes[i]) < -radius){return;}
  }
  ${trees?`
  // In reflections an entire tree can be smaller than a hubcap.
  // Reuse the canopy atlas baked from these meshes for those crowns.
  // Keep the original root, stature, variety and anisotropic width.
  if(helper&&!sun&&radius<view.scale.y*depth*1.21){
    let slot=atomicAdd(&cards.visible,1u);
    if(slot>=arrayLength(&places)){atomicSub(&cards.visible,1u);return;}
    let width=.288*(length(m[0].xyz)+length(m[2].xyz));
    let height=length(m[1].xyz);
    let kind=group.size.z;
    let seed=fract((width/height-.573)*3.674);
    let shape=select(4u+kind,4u,kind==2u);
    places[slot]=vec4f(m[3].xyz-vec3f(0.,.025*height,0.),width);
    species[slot]=vec4f(height*1.086,f32(shape),seed,.59);
    return;
  }`:''}
  ${lod?`
  // The crown is broad, but the segment whose curvature changes between
  // levels is just a few percent of that radius. Use projected bough size.
  let tree=select(select(9.58,8.5,helper),3.78,sun);
  let limit=view.scale.y*tree*max(depth,.01);
  let branch=view.scale.y*depth*select(2.74,1.89,!helper&&!sun);
  // The two levels agree by this point. Skip the collapsed faces even
  // when the resolution budget has headroom for a more detailed model.
  if(radius<select(select(view.scale.y*depth*select(1.,.62,detail&&!sun&&!helper),branch,shrub),limit,pine)){
    let slot=atomicAdd(&small.visible,1u);
    if(sun){reduced[slot]=view.project*m;}
    else{reduced[slot]=m;${trees?'':'shade[slot]=item.tint;'}}
    return;
  }`:''}
  let j=atomicAdd(&args.visible,1u);
  if(sun){pose[j]=view.project*m;}
  else{
    ${trees?`
    // The affine transform consumes only three rows. Put the amount
    // of bough straightening in an otherwise unused component.
    var crown=m;
    crown[0].w=1.-smoothstep(limit,1.61*limit,radius);
    pose[j]=crown;`:`
    var poseOut=m;
    var tint=item.tint;
    ${lod?`if(shrub&&!helper&&branch>0.){
      poseOut[0].w=1.-smoothstep(branch,1.69*branch,radius);
    }`:`if(guide){
      // The narrow faces of a marker can pass between every sample
      // of a jittered frame. Conserve a thin line at display scale,
      // reducing contrast as it widens. Leave the height and feet fixed.
      let ratio=-view.scale.w*depth;
      let width=mix(1.,clamp(ratio,1.,3.8),smoothstep(.75,1.5,ratio));
      poseOut[0]=m[0]*width;
      // Fall off in perceived brightness. Dividing raw light by the
      // full ratio made white paint match the asphalt at about 100 m.
      tint=vec4f(tint.rgb*inverseSqrt(width),tint.w);
    }`}
    pose[j]=poseOut;
    hue[j]=tint;`}
  }
}`

const stride=20,header=8
function output(renderer,scene,o,capacity,original,sunLayout){
  const {device}=renderer.backend
  // An indirect command belongs to its geometry. The underlying vertex and
  // index attributes can still be shared with the other material batches.
  const geometry=new T.BufferGeometry()
  geometry.index=original.index
  geometry.attributes={...original.attributes}
  geometry.boundingSphere=original.boundingSphere
  const mesh=new T.InstancedMesh(geometry,o.material,0)
  mesh.name=(o.name??o.material.type)+(original===o.proxy?"/small":"")
  mesh.count=capacity
  mesh.frustumCulled=false
  mesh.receiveShadow=o.shadow
  mesh.userData.bakedOrigin=true
  mesh.userData.noSun=true
  mesh.instanceMatrix=new T.StorageInstancedBufferAttribute(capacity,16)
  const paint=new T.StorageInstancedBufferAttribute(capacity,3)
  if(o.tint)mesh.instanceColor=paint
  mesh.onAfterRender=countIndirect
  scene.add(mesh)
  const args=indirect(renderer,geometry,original.index?.count??original.attributes.position.count)
  const pose=gpuAttribute(renderer,mesh.instanceMatrix)
  const hue=gpuAttribute(renderer,paint)
  const depth=device.createBindGroup({layout:sunLayout,entries:[{binding:0,resource:{buffer:pose}}]})
  function dispose(){
    mesh.removeFromParent()
    // The base shape remains shared. Drop this batch's private streams.
    retireMesh(mesh,()=>{
      geometry.attributes={};geometry.index=null
      renderer._attributes.delete(geometry.indirect)
      geometry.dispose();mesh.dispose()
      if(!mesh.instanceColor)paint.dispose()
    })
  }
  return {mesh,geometry,depth,args,streams:[args,pose,hue],dispose}
}

function batch(renderer,scene,o,capacity,views,pipelines,sunLayout,cards){
  const {device}=renderer.backend
  const data=new Float32Array(header+stride*capacity)
  const count=new Uint32Array(data.buffer,16,1)
  const source=makeBuffer(device,data.byteLength)
  const original=o.geometry
  if(!original.boundingSphere)original.computeBoundingSphere()
  const {center,radius}=original.boundingSphere
  data.set([center.x,center.y,center.z,radius])
  const kind=o.name==='scrub'?1:o.name.startsWith('pine')?2:o.name.startsWith('stone')?3:o.guide?4:0
  new Uint32Array(data.buffer,20,1)[0]=kind
  if(kind===2)new Uint32Array(data.buffer,24,1)[0]=Number(o.name.slice(4))
  const pipeline=pipelines[kind===2?2:o.proxy?1:0]
  // One culling dispatch writes both levels. No instance can disappear
  // between levels, be drawn twice, or be split across frame boundaries.
  const levels=[output(renderer,scene,o,capacity,original,sunLayout)]
  if(o.proxy)levels.push(output(renderer,scene,o,capacity,o.proxy,sunLayout))
  // Conifers do not use instance colour. Omit those streams to fit
  // both mesh outputs and the shared silhouettes in eight storage slots.
  const streams=kind===2?[...levels.flatMap(l=>l.streams.slice(0,2)),...cards]:levels.flatMap(l=>l.streams)
  const bindings=views.map(v=>device.createBindGroup({
    layout:pipeline.getBindGroupLayout(0),
    entries:[v,source,...streams].map((buffer,binding)=>({binding,resource:{buffer}}))
  }))
  let stamp
  function upload(list,key){
    for(const {mesh} of levels)mesh.visible=list.length>0
    if(key===stamp)return
    stamp=key
    count[0]=0
    for(const {values,id,origin} of list){
      const offset=header+count[0]*stride
      const dz=origin-id*TILE
      data.set(values,offset)
      for(let i=offset+14;i<offset+values.length;i+=stride)data[i]+=dz
      count[0]+=values.length/stride
    }
    if(count[0])device.queue.writeBuffer(source,0,data,0,header+count[0]*stride)
  }
  function dispose(){
    for(const level of levels)level.dispose()
    source.destroy()
  }
  return {levels,pipeline,bindings,capacity,count,upload,dispose,shape:o}
}

// The opposite shore is visible across the inlet. Keep the strand
// and skyline rocks until the projected size test removes them one
// by one. A woodland cut-off drops a whole 180 m slope at once.
export function populationRange(range,token,values,lakeside){
  if(range!=='woods'||!token.startsWith('stone'))return range
  if(lakeside)return 'cape'
  for(let j=5;j<values.length;j+=stride){
    if(values[j]>15)return 'cape'
  }
  return range
}

// The three squared column lengths give the dimensions independently
// of tilt and strike. At the farthest road lenses small chips are
// already below the projected-size test before they reach this range.
export function bankBlocks(rows,minSpan=1.1){
  const dst=new Float32Array(rows.length)
  let n=0
  for(let j=0;j<rows.length;j+=stride){
    for(let axis=j;axis<j+12;axis+=4){
      const x=rows[axis],y=rows[axis+1],z=rows[axis+2]
      if(x*x+y*y+z*z<minSpan*minSpan)continue
      dst.set(rows.subarray(j,j+stride),n)
      n+=stride
      break
    }
  }
  return dst.slice(0,n)
}

export function populations(renderer,scene,sun,registry,cards){
  const {device}=renderer.backend
  const views=Array.from({length:3},()=>makeBuffer(device,176,GPUBufferUsage.UNIFORM))
  const pipelines=[0,1,2].map(lod=>device.createComputePipeline({label:'Pass / cull objects',layout:'auto',
    compute:{module:device.createShaderModule({code:scatter(lod>0,lod===2)}),entryPoint:'main'}}))
  const groups=new Map(),active=[],shadow=[]
  const replaced=[]
  let submitted=0
  function reserve(bucket,count,first=count){
    const n=count/stride
    // Each slot also reserves transforms and colours for every LOD.
    // On phones round up in smaller increments and size to the visible
    // population, avoiding six copies of one unusually dense lake tile.
    const capacity=compactGraphics?Math.max(256,256*Math.ceil(n*1.25/256)):
      2**Math.ceil(Math.log2(Math.max(1024,n*1.6,first/stride*6)))
    if(bucket.pool){
      // Growing an instance buffer does not change its shader. r188
      // drops the pipeline if its last mesh is disposed before the
      // replacement draws. Hide the old batch immediately, retaining
      // its records through the next main and reflected exposures.
      for(const {mesh} of bucket.pool.levels)mesh.removeFromParent()
      replaced.push(bucket.pool)
      submitted=0
    }
    bucket.pool=batch(renderer,scene,bucket.shape,capacity,views,pipelines,sun.layout,cards)
  }
  // Props in a newly delivered leading tile will be visible in the
  // next few seconds. Allocate their real instanced buffers now, while
  // the indirect counts are zero, for the correct vertex layout.
  function prepare(items,enqueue,unseenOnly=false){
    for(const {bucket,values} of items){
      if(!bucket.pool){
        reserve(bucket,compactGraphics?0:values.length)
        for(const {mesh} of bucket.pool.levels)mesh.visible=false
      }
      for(const {mesh} of bucket.pool.levels){
        if(unseenOnly&&mesh.visible)continue
        enqueue(mesh,true,true,bucket.shape.material)
        if(bucket.shape.sliced)enqueue(mesh,false,true,bucket.shape.sliced)
      }
    }
  }
  function collect({id,placements}){
    const records=[]
    const lakeside=route((id+.5)*TILE).lake>.15
    for(const [token,values] of Object.entries(placements)){
      const shape=registry[token]
      if(!shape)throw new Error('Unrecognised placement '+token)
      shape.name=token
      if(!groups.has(token))groups.set(token,{members:[],pool:null,shape})
      const range=populationRange(shape.range,token,values,lakeside)
      const bucket=groups.get(token)
      // Talus and river gravel share batches. Keep large pieces until
      // their individual projected-size test, without sending every
      // centimetre of shingle through all the distant camera passes.
      const stone=token.startsWith('stone')
      const tier=stone&&lakeside&&shape.range==='woods'?'woods':range
      const middle=stone&&tier==='detail'?{id,key:id+'m',values:bankBlocks(values,.32),bucket}:null
      const remote=stone&&tier!=='cape'?{id,key:id+'b',values:bankBlocks(middle?.values||values),bucket}:null
      records.push({id,values,range:tier,middle,remote,bucket})
    }
    return records
  }
  function update(corridor,origin,s){
    if(submitted===3){
      for(const pool of replaced)pool.dispose()
      replaced.length=0
      submitted=0
    }
    active.length=0
    shadow.length=0
    for(const b of groups.values())b.members.length=0
    for(const [id,{group,items}] of corridor){
      if(!group.visible)continue
      const dist=(id+.5)*TILE-s
      for(let item of items){
        if(item.range==='canopy'&&dist>pineReach.ahead+TILE)continue
        const detail=item.range==='detail'
        if((detail||item.range==='woods')&&(dist<=-540||dist>=930)){
          if(!item.remote?.values.length)continue
          item=item.remote
        }else if(detail&&(dist<=-300||dist>=420)){
          if(!item.middle?.values.length)continue
          item=item.middle
        }
        item.origin=origin
        item.bucket.members.push(item)
      }
    }
    for(const bucket of groups.values()){
      const list=bucket.members
      if(!list.length){
        if(bucket.pool)for(const {mesh} of bucket.pool.levels)mesh.visible=false
        continue
      }
      const count=list.reduce((sum,item)=>sum+item.values.length,0)
      if(!bucket.pool||bucket.pool.capacity*stride<count)reserve(bucket,count,list[0].values.length)
      const pool=bucket.pool
      pool.upload(list,origin+'/'+list.map(item=>item.key??item.id).join(','))
      active.push(pool)
      if(bucket.shape.shadow)shadow.push(pool)
    }
    return active.length
  }
  const params=new Float32Array(44),projection=new T.Matrix4(),frustum=new T.Frustum()
  function cull(enc,slot,mat,planes,threshold,proxy,list,lens=0){
    if(!list.length)return
    for(let i=0;i<6;i++){
      planes[i].normal.toArray(params,4*i)
      params[4*i+3]=planes[i].constant
    }
    mat.toArray(params,24)
    params[40]=threshold;params[41]=proxy;params[42]=slot;params[43]=lens
    device.queue.writeBuffer(views[slot],0,params)
    for(const g of list)for(const l of g.levels)enc.clearBuffer(l.args,4,4)
    const pass=enc.beginComputePass({label:'Pass / compact instances'})
    let pipeline
    for(const g of list){
      if(pipeline!==g.pipeline){pipeline=g.pipeline;pass.setPipeline(pipeline)}
      pass.setBindGroup(0,g.bindings[slot])
      pass.dispatchWorkgroups(Math.ceil(g.count[0]/128))
    }
    pass.end()
  }
  function camera(view,target,enc,work){
    projection.multiplyMatrices(view.projectionMatrix,view.matrixWorldInverse)
    frustum.setFromProjectionMatrix(projection,T.WebGPUCoordinateSystem,true)
    const reflected=target?.isCubeRenderTarget||target?.isPlanar
    if(replaced.length)submitted|=reflected?2:1
    // The oblique near plane in the water reflection can cut through
    // a closed rock and expose its rear facets below the waterline.
    for(const {shape,levels} of active)if(shape.sliced){
      for(const {mesh} of levels)mesh.material=target?.isPlanar?shape.sliced:shape.material
    }
    const scale=1/(Math.max(1,view.projectionMatrix.elements[5])*(reflected?target.height:1080))
    // Adaptive resolution must not redraw an entire bank in one frame.
    // Only offscreen views change their object budget under pressure.
    const pixel=(reflected?2+work*.315:2)*scale
    const lens=reflected?1:-2*1.96/(renderer.domElement.height*view.projectionMatrix.elements[5]*.127)
    cull(enc,0,projection,frustum.planes,pixel*(reflected ? 1.32:.49),pixel*(reflected?34:21),active,lens)
  }
  function light(enc,i,layer,proj){
    cull(enc,i,proj,layer.frustum.planes,layer.r*.00165,layer.r*.009,shadow)
  }
  function draw(pass,ctx){
    let draws=0
    for(const bucket of shadow)for(const pool of bucket.levels){
      draws++
      const {geometry,mesh}=pool
      const map=mesh.material.alphaTest>.1&&mesh.material.map
      pass.setPipeline(map?ctx.leaves:ctx.opaque)
      pass.setBindGroup(0,pool.depth)
      if(map)pass.setBindGroup(1,ctx.alpha(map))
      const buffers=ctx.bind(geometry)
      pass.setVertexBuffer(0,buffers.base)
      if(buffers.index){
        pass.setIndexBuffer(buffers.index,buffers.format)
        pass.drawIndexedIndirect(pool.args,0)
      }else pass.drawIndirect(pool.args,0)
    }
    return draws
  }
  return {collect,update,camera,light,draw,prepare,active}
}
