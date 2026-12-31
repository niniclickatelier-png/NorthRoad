import * as T from 'three/webgpu'
import {mountainGrid} from '../mountain-grid.js'
import {deltaBlocks,deltaSurface} from '../floodplain.js'
import {LENGTH,TILE,tunnels} from '../route.js'
import {surface} from '../materials.js'
import {addBore} from '../portals.js'
import {levels} from '../relief.js'
import {requests} from '../requests.js'
import {corridor} from './budget.js'
import {surfaces,roadside} from './surfaces.js'

// The survey is periodic. Batch adjacent patches for the CPU frustum
// pass and collapse odd edge vertices onto the coarser neighbour, just
// as the WebGPU indirect-index pass does.
export function summitIndex(x,y,mask){
  const foldX=y===0&&mask&1||y===16&&mask&2
  const foldY=x===0&&mask&4||x===8&&mask&8
  return (foldX?x&~1:x)+9*(foldY?y&~1:y)
}
function relief(scene,heights,material){
  const {xyz,boxes,posts,clusters}=mountainGrid(heights,false,4)
  const parts=new Map()
  for(let i=0;i<clusters;i++){
    const side=Math.floor(boxes[i*8]/3600)
    const station=Math.round(-boxes[i*8+2]/1800)*1800
    const key=side+'/'+station
    if(!parts.has(key))parts.set(key,{station,ids:[]})
    parts.get(key).ids.push(i)
  }
  for(const part of parts.values()){
    const count=part.ids.length*posts
    const p=new Float32Array(3*count),uv=new Float32Array(2*count)
    const index=new Uint16Array(8*16*6*part.ids.length)
    let k=0
    part.ids.forEach((id,j)=>{
      const mask=boxes[id*8+3],offset=j*posts
      p.set(xyz.subarray(id*posts*3,(id+1)*posts*3),3*offset)
      for(let i=offset;i<offset+posts;i++){
        uv[2*i]=(p[3*i]+10800)/21600+.5/3072
        uv[2*i+1]=(8100-p[3*i+2])/32400+.5/6144
      }
      const vertex=(x,y)=>offset+summitIndex(x,y,mask)
      for(let y=0;y<16;y++)for(let x=0;x<8;x++){
        const a=vertex(x,y),b=vertex(x+1,y),c=vertex(x,y+1),d=vertex(x+1,y+1)
        index.set([a,b,c,b,d,c],k);k+=6
      }
    })
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.BufferAttribute(p,3))
    geo.setAttribute('uv',new T.BufferAttribute(uv,2))
    geo.setIndex(new T.BufferAttribute(index,1))
    part.mesh=new T.Mesh(geo,material)
    part.mesh.renderOrder=3
    scene.add(part.mesh)
  }
  return (s,origin)=>{
    for(const {station,mesh} of parts.values()){
      const lap=LENGTH*Math.round((s-station)/LENGTH)
      mesh.position.z=origin-lap
      mesh.visible=Math.abs(station+lap-s)<14100
    }
  }
}

function instances(base,mat,data,names){
  if(!data.length)return
  const geo=new T.InstancedBufferGeometry().copy(base)
  const buffer=new T.InstancedInterleavedBuffer(data,4*names.length)
  names.forEach((name,i)=>geo.setAttribute(name,new T.InterleavedBufferAttribute(buffer,4,4*i)))
  geo.instanceCount=buffer.count
  const mesh=new T.Mesh(geo,mat)
  // Positions are supplied by the vertex node, not in the unit mesh.
  mesh.frustumCulled=false
  return mesh
}
function roadTile(group,data,mats){
  const road=surface(data.road,mats.road),ground=surface(data.ground,mats.ground)
  const {index,lod}=levels(data.ground)
  ground.geometry.setIndex(new T.BufferAttribute(index,1))
  group.add(road,ground)
  const items=[]
  const hardware=['east','up','along','seat']
  function add(node,reach){
    if(node){items.push({node,reach});group.add(node)}
  }
  add(instances(new T.BoxGeometry(),mats.posts,data.rail,hardware),1000)
  add(instances(new T.IcosahedronGeometry(.545,0),mats.posts,data.rock,hardware),788)
  const card=new T.PlaneGeometry().translate(0,.5,0)
  for(const [key,reach] of [['grass',125],['shrubs',350],['conifers',900]]){
    add(instances(card,mats.plants,data[key],['root','form']),reach)
  }
  const start=data.id*TILE
  return (s,origin)=>{
    group.position.z=origin-start
    const d=Math.abs(start+TILE*.5-s)-TILE*.5
    const level=lod[d<95?0:d<214?1:d<467?2:3]
    ground.geometry.setDrawRange(level.start,level.count)
    for(const {node,reach} of items)node.visible=d<reach
  }
}

function retire(group){
  group.removeFromParent()
  group.traverse(o=>{
    // r188 keeps strong render-object references after geometry
    // disposal. Retire the mesh as well as its owned vertex buffers.
    o.dispose()
    if(!o.userData.shared)o.geometry?.dispose()
  })
}
// Some embedded browsers allow drawing but disallow module workers.
// Keep a copy of just the delta survey for a local retry in that case.
function survey(delta,install){
  let send,failed=false,local,closed=false
  try{
    const worker=new Worker(new URL('./scenery.worker.js',import.meta.url),{type:'module'})
    worker.addEventListener('error',e=>{failed=true;e.preventDefault()})
    worker.addEventListener('messageerror',()=>{failed=true})
    send=requests(worker,install)
    worker.postMessage({delta})
  }catch{failed=true}
  async function request(job){
    if(!failed)try{return await send(job)}catch(error){if(!failed)throw error}
    const {scenery}=await import('./scenery.js')
    await new Promise(done=>setTimeout(done,0))
    if(closed)throw new DOMException('Drive closed.','AbortError')
    install(scenery(job,local??=deltaSurface(delta)))
  }
  request.stop=()=>{closed=true;send?.stop('Drive closed.')}
  return request
}
export function valley(scene,a,light){
  // One 1 MiB contact atlas. Station UVs wrap every 16 tiles, longer
  // than the active corridor, so an upload never replaces a visible tile.
  const contact=new T.DataTexture(new Uint8Array(512*1024*2),512,1024,T.RGFormat)
  contact.minFilter=contact.magFilter=T.LinearFilter
  const mats={...surfaces(a,light,contact),...roadside(a,light)}
  const sky=new T.Mesh(new T.SphereGeometry(37000,36,22),mats.sky)
  sky.renderOrder=8
  scene.add(sky)
  const mountains=relief(scene,a.heights,mats.mountain)
  const delta=deltaBlocks(a.heights)
  a.heights=null
  const terrain=new Map()
  function install(data){
    const group=new T.Group()
    let move
    if(data.water!==undefined){
      const geo=new T.BufferGeometry()
      geo.setAttribute('position',new T.BufferAttribute(data.p,3))
      geo.setIndex(new T.BufferAttribute(data.index,1))
      group.add(new T.Mesh(geo,mats.lake))
      move=(s,origin)=>{group.position.z=origin-data.lap*LENGTH}
    }else if(data.bore!==undefined){
      const [start,end]=tunnels[data.bore]
      addBore(group,start,end,mats.lining,mats.ground,data.roof,null)
      move=(s,origin)=>{group.position.z=origin-Math.round((s-(start+end)/2)/LENGTH)*LENGTH}
    }else{
      const slot=data.id&15,offset=(slot%4*128+(slot>>2)*256*512)*2
      for(let row=0;row<256;row++)contact.image.data.set(data.sod.subarray(row*256,row*256+256),offset+row*1024)
      contact.needsUpdate=true
      move=roadTile(group,data,mats)
    }
    terrain.set(data.key??data.id,{group,move})
    scene.add(group)
  }
  const request=survey(delta,install)
  // At most one corridor and one worker job at a time. Crucially, a
  // chapter jump releases the old GPU buffers before building new ones.
  let pending,centre,live=false,failure
  const key=job=>job.key??job
  async function load(s,progress){
    const jobs=corridor(s),keep=new Set(jobs.map(key))
    centre=Math.floor(s/TILE)
    for(const [id,part] of terrain){
      if(keep.has(id))continue
      retire(part.group)
      terrain.delete(id)
    }
    let n=0
    progress?.(n,jobs.length)
    for(const job of jobs){
      if(!terrain.has(key(job)))await request(job)
      progress?.(++n,jobs.length)
    }
  }
  function stream(s,progress){
    pending=load(s,progress).finally(()=>{pending=null})
    return pending
  }
  return {
    stream,get streaming(){return pending},
    suspend(){live=false;return pending},
    resume(){live=true},
    update(s,origin,camera){
      if(failure)throw failure
      if(live&&!pending&&centre!==Math.floor(s/TILE))stream(s).catch(e=>{failure=e})
      sky.position.copy(camera.position)
      mountains(s,origin)
      for(const tile of terrain.values())tile.move(s,origin)
    },
    dispose(){
      live=false
      request.stop()
      contact.dispose()
      for(const m of Object.values(mats))m.dispose()
      for(const part of terrain.values())retire(part.group)
      terrain.clear()
    }
  }
}
