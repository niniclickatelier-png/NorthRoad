import {BufferGeometry,Float32BufferAttribute,Vector3} from 'three'

// Punch each hole normal to the curved belt. The first one receives the
// buckle tongue. Two half-strips share a centreline except at a punch.
export const buckleHeight=1.462
export const beltHoles=[buckleHeight,...Array.from({length:5},(_,i)=>1.502+i*.0195)]
export function belting(rail,side){
  const radius=.00306
  const front=(t,dx=0)=>{
    const p=rail.getPoint(t),dir=rail.getTangent(t)
    const out=new Vector3(0,-dir.z*side,dir.y*side)
    p.x+=dx
    return {p:p.addScaledVector(out,.00116*(1-dx*dx/.000289)),out}
  }
  const eyes=beltHoles.map(y=>{
    let a=.33,b=.67
    for(let j=0;j<21;j++){
      const t=(a+b)*.5
      if(rail.getPoint(t).y>y)b=t
      else a=t
    }
    const t=.5*(a+b)
    const span=.002*radius/rail.getPoint(t-.001).distanceTo(rail.getPoint(t+.001))
    return {t,span,...front(t)}
  })
  const rows=[]
  for(let j=0;j<=66;j++){
    const t=j/66
    if(eyes.every(e=>Math.abs(t-e.t)>e.span*1.11))rows.push({t,gap:0})
  }
  for(const e of eyes)for(let j=0;j<=8;j++){
    const a=Math.PI*j/8
    rows.push({t:e.t-Math.cos(a)*e.span,gap:radius*Math.sin(a)})
  }
  rows.sort((a,b)=>a.t-b.t)
  const pos=[],uv=[],index=[],rolled=[[],[]]
  let prev=null,arc=0
  for(let i=0;i<rows.length;i++){
    const {t,gap}=rows[i],mid=rail.getPoint(t)
    if(prev)arc+=prev.distanceTo(mid)
    prev=mid
    for(const dx of [-.017,-.0085,-gap,gap,.0085,.017]){
      const {p}=front(t,dx)
      pos.push(...p)
      uv.push(dx*4,arc*4)
      if(Math.abs(dx)===.017)rolled[dx>0?1:0].push(p.toArray())
    }
    if(i)for(const k of [0,1,3,4]){
      const q=(i-1)*6+k
      index.push(q,q+1,q+6,q+1,q+7,q+6)
    }
  }
  const strip=new BufferGeometry()
  strip.setAttribute('position',new Float32BufferAttribute(pos,3))
  strip.setAttribute('uv',new Float32BufferAttribute(uv,2))
  strip.setIndex(index)
  strip.computeVertexNormals()
  // Blend both sides across the shallow rolled crown, leaving the
  // punched edges independent so they catch a thin line of light.
  const normals=strip.attributes.normal,n=new Vector3(),other=new Vector3()
  for(let i=0;i<rows.length;i++)if(rows[i].gap<1e-7){
    const a=i*6+2
    n.fromBufferAttribute(normals,a).add(other.fromBufferAttribute(normals,a+1)).normalize()
    normals.setXYZ(a,...n)
    normals.setXYZ(a+1,...n)
  }
  return {strip,rolled,eyes}
}
