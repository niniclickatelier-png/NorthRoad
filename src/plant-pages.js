// Vegetation is read by the main camera, reflection and shadow passes.
// Prepare the next contiguous set off to one side and switch them all
// at the same tile boundary, even when the floating origin moves.
import {TILE,originAt} from './route.js'
// A riding camera needs the current meadow and its two neighbours.
export const meadowCapacity=116000
export const meadowPerTile=Math.floor(meadowCapacity/3)
const chunk=65536 // words, a multiple of both record sizes
const group=128*4

// The top storey of coastal bush still spans several pixels across a
// bay. Pull just these records another four tiles ahead of the car.
export function highCrowns(plants){
  const words=[]
  for(let i=0;i<plants.length;i+=8){
    if(plants[i+5]!==6||plants[i+4]<=2.6)continue
    for(let k=0;k<8;k++)words.push(plants[i+k])
  }
  return new Float32Array(words)
}

function signature(centre,corridor){
  let mask=0
  for(let i=centre-5;i<=centre+5;i++)mask=2*mask+Number(corridor.has(i))
  for(let i=centre+6;i<=centre+9;i++)mask=2*mask+Number(!!corridor.get(i)?.highCrowns?.length)
  return centre*32768+mask
}

function plan(centre,corridor,max,rootSize,swardSize){
  const origin=originAt(centre*TILE)
  const tasks=[]
  let offset=0
  function collect(field,from,to,stride,end=Infinity){
    for(let id=centre+from;id<=centre+to;id++){
      const data=corridor.get(id)?.[field]
      if(!data?.length)continue
      // Packed fescue seeds contain arbitrary bit patterns. A float
      // round trip could canonicalize NaNs in the fourth component.
      const n=Math.min(end-offset,data.length)
      if(n<=0)break
      const words=new Uint32Array(data.buffer,data.byteOffset,n)
      tasks.push({words,offset,stride,dz:origin-id*TILE})
      offset+=words.length
    }
  }
  collect('grass',-1,1,8)
  const meadow=offset/8
  collect('shrubs',-5,5,8)
  // Give the full local vegetation priority on unusually dense laps.
  // Use only spare capacity for the additional distant foliage.
  let spare=Math.floor(rootSize/32)*8
  for(let i=centre-5;i<=centre+5;i++)spare-=corridor.get(i)?.conifers?.length||0
  collect('highCrowns',6,9,8,spare)
  // The larger snow tussocks are still legible on the opposite side
  // of the glacial flats. Only the outer two pages need this view of
  // the root buffer. Neighbouring meadows already contain them.
  collect('tussocks',2,2,8,spare)
  collect('tussocks',-2,-2,8,spare)
  const trees=offset/8
  collect('conifers',-5,5,8)
  const size=offset/8
  if(meadow>max||offset*4>rootSize)throw new Error('Grass buffer capacity')
  offset=rootSize/4
  collect('sward',-1,1,4)
  const last=offset-rootSize/4
  const groups=Math.ceil(last/group)
  if(groups*group*4>swardSize)throw new Error('Fescue buffer capacity')
  return {tasks,meadow,trees,size,groups,padding:groups*group-last}
}

export function plantPages(device,roots,verge,max){
  const stage=device.createBuffer({label:'Pasture / next tile',size:roots.size+verge.source.size,
    usage:GPUBufferUsage.COPY_SRC|GPUBufferUsage.COPY_DST})
  const scratch=new Uint32Array(chunk),coords=new Float32Array(scratch.buffer)
  function* fill({tasks,padding}){
    let budget=chunk
    for(const {words,offset,stride,dz} of tasks){
      for(let start=0;start<words.length;){
        const n=Math.min(budget,words.length-start)
        scratch.set(words.subarray(start,start+n))
        for(let j=2;j<n;j+=stride)coords[j]+=dz
        device.queue.writeBuffer(stage,(offset+start)*4,scratch,0,n)
        start+=n
        budget-=n
        if(!budget){yield;budget=chunk}
      }
    }
    if(padding){
      const {words,offset}=tasks.at(-1)
      scratch.fill(0,0,padding)
      device.queue.writeBuffer(stage,(offset+words.length)*4,scratch,0,padding)
    }
  }
  function prepare(key,centre,corridor){
    const layout=plan(centre,corridor,max,roots.size,verge.source.size)
    return {key,steps:fill(layout),layout}
  }
  let active,ready
  return (s,corridor,prefetch)=>{
    const centre=Math.floor(s/TILE)
    const key=signature(centre,corridor)
    if(key!==active?.key){
      // A jump, a late worker reply or a change of direction must
      // always have the complete new population on this exposure.
      active=ready?.key===key?ready:prepare(key,centre,corridor)
      ready=null
      if(active.steps)while(!active.steps.next().done){}
      active.steps=null
      const {size,groups}=active.layout
      active.layout.tasks=null
      if(size||groups){
        const enc=device.createCommandEncoder({label:'Pasture / change tiles'})
        if(size)enc.copyBufferToBuffer(stage,0,roots,0,size*32)
        if(groups)enc.copyBufferToBuffer(stage,roots.size,verge.source,0,groups*group*4)
        device.queue.submit([enc.finish()])
      }
      verge.groups=groups
      if(prefetch!=='complete')return active.layout
    }
    if(prefetch){
      const next=signature(centre+1,corridor)
      if(ready?.key!==next)ready=prepare(next,centre+1,corridor)
      while(ready.steps){
        if(ready.steps.next().done)ready.steps=null
        if(prefetch!=='complete')break
      }
    }
    return active.layout
  }
}
