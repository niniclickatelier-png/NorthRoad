// Broken greywacke along the dry floor of the valley. Cut each block
// into three pieces on the same fracture planes, so a sliver of daylight
// or a dark interior can show as the car passes the split.
import * as T from 'three/webgpu'
import {rng,noise,smooth} from './math.js'

const vector=(x,y,z)=>new T.Vector3(x,y,z)
const plane=(n,d,split=false)=>({n:n.normalize(),d,split})
function face({n,d},limits){
  const centre=n.clone().multiplyScalar(d)
  const side=Math.abs(n.x)<.72?vector(1,0,0):vector(0,0,1)
  const u=side.cross(n).normalize(),v=n.clone().cross(u)
  let points=[[-2,-2],[2,-2],[2,2],[-2,2]].map(([x,y])=>
    centre.clone().addScaledVector(u,x).addScaledVector(v,y))
  for(const other of limits){
    if(n===other.n)continue
    const cut=[]
    let a=points.at(-1),da=other.n.dot(a)-other.d
    for(const b of points){
      const db=other.n.dot(b)-other.d
      if((da>0)!==(db>0))cut.push(a.clone().lerp(b,da/(da-db)))
      if(db<=0)cut.push(b)
      a=b;da=db
    }
    if(cut.length<3)return []
    points=cut
  }
  return points
}

function chipped(edges,seed){
  const bevel=[]
  for(let i=0;i<edges.length;i++){
    const a=edges[i],corners=face(a,edges)
    for(let j=i+1;j<edges.length;j++){
      const b=edges[j]
      const alignment=a.n.dot(b.n)
      if(alignment>.68||alignment<-.74)continue
      const near=corners.filter(p=>Math.abs(p.dot(b.n)-b.d)<1e-5)
      if(near.length<2||near[0].distanceToSquared(near[1])<.003)continue
      const n=a.n.clone().add(b.n)
      const r=(a.split||b.split)?.009+.039*seed():.014+.061*seed()
      bevel.push(plane(n,(a.d+b.d)/n.length()-r))
    }
  }
  return [...edges,...bevel]
}

// Break long edges without folding over a narrow bevel. All copies of
// a point share its movement, including the two sides of a hard edge.
// The signed projected area changes linearly when just one point moves.
function weather(starts,points,normals,indices){
  const shared=new Map()
  const vertices=starts.map((p,i)=>{
    const key=p.toArray().map(x=>Math.round(x*1e6)).join('/')
    if(!shared.has(key))shared.set(key,{p,goal:vector().fromArray(points,i*3),faces:[]})
    return shared.get(key)
  })
  const u=vector(),v=vector(),n=vector(),q=vector()
  const area=(a,b,c)=>u.subVectors(b,a).cross(v.subVectors(c,a))
  for(let j=0;j<indices.length;j+=3){
    const ids=indices.slice(j,j+3)
    for(let m=0;m<3;m++){
      const a=vertices[ids[m]],b=vertices[ids[(m+1)%3]],c=vertices[ids[(m+2)%3]]
      const initial=area(a.p,b.p,c.p).length()
      a.faces.push({b,c,ids,initial})
    }
  }
  for(const {p,goal,faces} of shared.values()){
    let factor=1
    for(const {b,c,ids,initial} of faces){
      // Protect the sign after stretching an instance along its bedding.
      const valid=t=>{
        const cross=area(q.lerpVectors(p,goal,t),b.p,c.p)
        const min=Math.max(initial*.331,cross.length()*.828)
        for(const i of ids)if(cross.dot(n.fromArray(normals,i*3))<min)return false
        return true
      }
      if(!valid(factor)){
        let lo=0,hi=factor
        for(let j=0;j<6;j++){
          const mid=(lo+hi)*.5
          if(valid(mid))lo=mid
          else hi=mid
        }
        factor=lo
      }
    }
    p.lerp(goal,factor)
  }
  vertices.forEach(({p},i)=>p.toArray(points,i*3))
}

// A single fragment from the same rock. At the scale of the roadside
// chips a broad cleavage plane and a few nipped corners are enough to
// catch the light. Close the underside too, for the ground shadows.
export function shard(){
  const seed=rng(30715)
  const bounds=[
    plane(vector(1,.119,.327),.503),plane(vector(-1,-.21,-.153),.394),
    plane(vector(-.11,1,.411),.387),plane(vector(.276,-1,-.173),.419),
    plane(vector(-.245,.252,1),.465),plane(vector(.13,.41,-1),.395),
    plane(vector(-.873,.519,.975),.447),plane(vector(.674,.987,.134),.421),
    plane(vector(.43,-.58,-.981),.426),plane(vector(-.511,.911,-.428),.409)
  ]
  const points=[],normals=[],indices=[]
  const limits=chipped(bounds,seed)
  for(const f of limits){
    const corners=face(f,limits)
    const offset=points.length/3
    for(const p of corners){
      f.n.clone().addScaledVector(p,.14+.22*seed()).normalize().toArray(normals,normals.length)
      p.toArray(points,points.length)
    }
    for(let j=2;j<corners.length;j++)indices.push(offset,offset+j-1,offset+j)
  }
  return normalise(points,normals,indices)
}

export function greywacke(index){
  const seed=rng(Math.imul(index+114,70933)),turn=()=>seed()-.5
  const hull=[]
  for(const s of [-1,1]){
    hull.push(plane(vector(s,.61*turn(),.53*turn()),.458+.077*seed()))
    hull.push(plane(vector(.86*turn(),s,.69*turn()),.432+.061*seed()))
    hull.push(plane(vector(.46*turn(),.53*turn(),s),.442+.071*seed()))
  }
  for(let k=0;k<16;k++){
    const a=(k+index*.57)*2.4
    const n=vector(Math.cos(a),.15+turn()*2.76,Math.sin(a))
    hull.push(plane(n,.409+.179*seed()))
  }
  const joints=(n,d,gap)=>{
    n.normalize()
    return [plane(n,d-gap*.5,true),plane(n.clone().negate(),-d-gap*.5,true)]
  }
  const [left,right]=joints(vector(1,.94*turn(),.73*turn()),-.123+.218*turn(),.015+.02*seed())
  const [low,high]=joints(vector(.417+turn(),.878,turn()*1.54),.015+.27*turn(),.012+.021*seed())
  const starts=[],points=[],normals=[],shade=[],indices=[]
  function fragment(seams,bend,roll,sink){
    const limits=chipped(hull.concat(seams),seed)
    const turn=new T.Euler(bend,0,roll)
    for(const f of limits){
      const polygon=face(f,limits)
      if(!polygon.length)continue
      // The chipped planes interrupt a weathered face with thin
      // streaks of lighter quartz. Leave the deep joints occluded.
      const fresh=!f.split&&!hull.includes(f)
      const corners=[],centre=vector(0,0,0)
      for(let i=0;i<polygon.length;i++){
        const a=polygon[i],b=polygon[(i+1)%polygon.length]
        const steps=Math.max(1,Math.ceil(a.distanceTo(b)/.173))
        centre.add(a)
        for(let j=0;j<steps;j++)corners.push(a.clone().lerp(b,j/steps))
      }
      const edge=corners.length
      if(edge>3)corners.push(centre.divideScalar(polygon.length))
      const base=points.length/3
      for(const p of corners){
        const {x,y,z}=p
        const gap=Math.min(...seams.map(a=>a.d-a.n.dot(p)))
        const depth=Math.min(...hull.map(a=>a.d-a.n.dot(p)))
        const dark=smooth(.002,.151,depth)*(1.-smooth(.012,.066,gap))
        const occlusion=(1.-.918*dark)*(f.split?.741:1.)
        const fleck=noise(4.73*x+3.81*z,5.042*y-2.447*z)-.5
        const chip=noise(12.176*y-5.51*x,10.605*z+2.913*x)-.5
        const wear=occlusion*(.925+.227*fleck+.257*chip)
        const lean=.334*fleck+.237*chip
        const tilt=f.n.clone().addScaledVector(p,lean+.076).normalize().applyEuler(turn)
        const q=p.clone().multiplyScalar(1.+.148*fleck+.091*chip)
        q.x+=.047*(noise(4.89*y,7.81*z)-.5)
        q.y+=.042*(noise(8.56*z,7.91*x)-.5)
        q.applyEuler(turn)
        const flat=p.clone().applyEuler(turn)
        flat.y-=sink
        starts.push(flat)
        points.push(q.x,q.y-sink,q.z)
        normals.push(tilt.x,tilt.y,tilt.z)
        const quartz=fresh?1.+(.53+.753*chip)*occlusion:1.
        shade.push(wear*quartz,wear*quartz,wear*quartz)
      }
      if(edge===3)indices.push(base,base+1,base+2)
      else for(let i=0;i<edge;i++)indices.push(base+edge,base+i,base+(i+1)%edge)
    }
  }
  fragment([left],-.028*seed(),.067*seed(),.079*seed())
  fragment([right,low],0,0,0)
  fragment([right,high],.055*turn(),-.187*seed(),.01*seed())
  weather(starts,points,normals,indices)
  return normalise(points,normals,indices,shade)
}

function normalise(points,normals,indices,shade){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(points,3))
  g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  if(shade)g.setAttribute('color',new T.Float32BufferAttribute(shade,3))
  g.setIndex(indices)
  g.computeBoundingBox()
  const size=g.boundingBox.getSize(new T.Vector3())
  const centre=g.boundingBox.getCenter(new T.Vector3())
  g.translate(-centre.x,-g.boundingBox.min.y,-centre.z)
  g.scale(1/size.x,1/size.y,1/size.z)
  return g
}
