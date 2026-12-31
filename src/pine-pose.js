import {route,hash} from './route.js'
import {pineModel} from './pine.js'

// Keep the roadside crowns out of the carriageway. Use the lower
// envelope of both sets of triangles, including long spans that could
// cross the lane even when their tips are above the clearance plane.
const envelopes=[]
function crown(type){
  if(envelopes[type])return envelopes[type]
  const {pos,index,far}=pineModel(type)
  const floor=new Float32Array(pos.length/3).fill(Infinity)
  for(const set of [index,far]){
    for(let i=0;i<set.length;i+=3){
      const a=set[i],b=set[i+1],c=set[i+2]
      const y=Math.min(pos[a*3+1],pos[b*3+1],pos[c*3+1])
      for(const j of [a,b,c])floor[j]=Math.min(floor[j],y)
    }
  }
  const points=[]
  for(let i=0;i<floor.length;i++){
    const x=pos[i*3],z=pos[i*3+2],y=pos[i*3+1]
    if(x*x+z*z>.0005)points.push({x,y,z,floor:floor[i]})
  }
  return envelopes[type]=points.sort((a,b)=>a.floor-b.floor)
}

export function pinePose(x,y,station,h,k,type){
  const seed=k*4294967296
  const width=h*(.909+hash(seed)*.47)
  const depth=h*(.911+.483*hash(seed+2))
  const bank=(hash(seed+1)-.5)*(.039+.097*hash(seed+3))
  const yaw=k*6.283
  const r=route(station),off=x-r.x,side=Math.sign(off)
  const boom=r.crossing?.gorge&&r.d>r.crossing.from-147&&r.d<r.crossing.to+106
  const margin=Math.abs(off)-(boom&&side>0?5.25:4.42)
  if(margin>.51*h)return [width,h,depth,yaw,bank]

  const grade=route(station+.5).x-route(station-.5).x
  const height=(r.h+(boom?7.21:5.14)-y)/h+.047
  const outline=crown(type)
  let best=0,turn=yaw
  for(let i=0;i<19;i++){
    // Spend the extra orientations only on trees hemmed in by a bend.
    // Find a gap between boughs before narrowing the entire crown.
    if(i>=7&&Math.min(width,depth)*best>.537*h)break
    const angle=yaw+i*2.39996
    const c=Math.cos(angle),s=Math.sin(angle)
    const nx=side*(c-grade*s),nz=side*(s+grade*c)
    let reach=0
    for(const p of outline){
      if(p.floor>height)break
      const u=p.x*width,v=p.z*depth
      const b=p.y*h*bank
      const dz=c*(v+b)-s*u
      reach=Math.max(reach,-nx*u-nz*v+Math.abs(nz*b)+.009*dz*dz)
    }
    if(reach<margin)return [width,h,depth,angle,bank]
    if(margin>reach*best){best=margin/reach;turn=angle}
  }
  return [width*best,h,depth*best,turn,bank*best]
}
