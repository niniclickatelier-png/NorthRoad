import {quads} from './quads.js'
import {reefs,reefDistance} from './reefs.js'
import {shoreline} from './tide.js'
import {riverFlow} from './current.js'
import {LENGTH,route,crossings,section,bend,smooth} from './route.js'

// An inflow belongs to its receiving water. Its delta and lake shelf must
// share vertices so that small waves never expose a second, flat surface.
const basins=[
  [3560,11000,1,3530,4.1,-1],
  [18800,34100,-1,22200,-.6,1]
]
export const lakes=[
  ...basins,
  ...crossings.filter(c=>!basins.some(b=>c.water===b[4])).map(c=>[c.from-7,c.to+7,0,c.span,c.water,c.flow])
]
function channel(span,side=131){
  return Array.from({length:2*side+1},(_,i)=>{
    const t=i/side-1
    return t*(.24+.76*Math.abs(t))*span
  })
}

// The water mesh measures the actual cross-section of the valley. The bed
// samples are concentrated by the bank, where a few cm change the colour.
export function basinData(id,lap,compact=false) {
  const [from,to,sign,size,h,mode]=lakes[id]
  const base=lap*LENGTH
  const groups=sign<0?reefs(lap):[],distances=[]
  const cells=[],positions=[],coords=[],depth=[],index=[],reaches=[],shore=[]
  function ribbon(start,end,steps,pitch,delta){
    const rows=Math.ceil((end-start)/pitch),cols=steps.length
    const offset=depth.length
    for(let i=0;i<=rows;i++){
      const s=base+start+(end-start)*i/rows,r=route(s)
      const land=groups.filter(g=>Math.abs(g.s-s)<207)
      for(let j=0;j<cols;j++){
        const off=steps[j]
        const station=sign?s:s+bend(off*mode,from+7)
        const landform=sign?r:route(station)
        const q=section(landform,off)
        if(sign<0)distances.push(reefDistance(landform.x+off,station,land))
        const course=sign?off*sign:off*mode
        let pool=sign?1:0
        if(delta){
          // Side channels slow as they leave the bar. Extend the tongue
          // of silty water along the deeper arm and lose it into the lake.
          const distance=course+12*Math.sin(station*.083+course*.045)
          const field=smooth(.012,.761,q.river)*smooth(231,16,distance)
          pool=1-field
        }
        positions.push(landform.x+off,h,base-station)
        coords.push(course,mode*pool)
        depth.push(Math.min(62,h-q.y+pool*Math.max(0,course-r.shore-(sign<0?179:22))*.147))
        if(i<rows&&j+1<cols){
          const k=offset+i*cols+j,l=k+cols
          index.push(k,k+1,l,l,k+1,l+1)
        }
      }
    }
    // Include the full envelope of both surf and hydraulic jumps.
    quads(positions,offset,cols,rows,1.45,cells)
    if(sign<0)shoreline(steps,rows,(end-start)/rows,offset,depth,shore)
    if(delta||!sign){
      const flow=riverFlow(start,end,base,steps,rows,sign,mode,offset,depth,h)
      reaches.push({offset,flow})
    }
  }
  const samples=compact?68:131
  if(!sign)ribbon(from,to,channel(size,samples),compact?1.24:.79,false)
  else{
    const widths=[0,4,5,6,7,8,9,10,11,12,13,14,15,17,19,22,25,30,35,40,46,52,58,64,70,78,86,95,105,117,132,151,173,201,240,308,500,900,1500,size]
    const usual=widths.map(v=>sign*v)
    let start=from
    for(const c of crossings){
      if(c.water!==h)continue
      const join=c.from-151,exit=c.to+164
      const delta=[...new Set([...channel(c.span,samples),...widths])].sort((a,b)=>a-b).map(v=>sign*v)
      ribbon(start,join,usual,compact?10:6,false)
      ribbon(join,exit,delta,compact?2.2:1.24,true)
      start=exit
    }
    ribbon(start,to,usual,compact?10:6,false)
  }
  const current=new Float32Array(4*depth.length)
  for(const {offset,flow} of reaches)current.set(flow,offset*4)
  const tide=new Float32Array(depth.length*2)
  if(sign<0)for(let k=0;k<depth.length;k++){
    tide[k*2]=shore[k];tide[k*2+1]=distances[k]
  }
  return {id,lap,cells:new Float32Array(cells),current,shore:tide,p:new Float32Array(positions),uv:new Float32Array(coords),
    depth:new Float32Array(depth),index:new Uint32Array(index)}
}
