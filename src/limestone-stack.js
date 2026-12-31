import * as T from 'three/webgpu'
import {mergeVertices,toCreasedNormals} from 'three/addons/utils/BufferGeometryUtils.js'
import {noise,rng,smooth,TAU} from './route.js'

// Bedded marine limestone. Start with a stack of joint-bounded sections.
// A hard bed forms a ledge over softer, recessed rock. Carry persistent
// vertical cracks through successive beds before beveling the exposed cap.
export function stack(i){
  const r=rng(81641*(i+37))
  const pos=[],uv=[],index=[]
  const sides=31,steps=[],facets=[]
  for(let k=0;k<8;k++){
    const a=(k+.15*r())*TAU/8
    facets.push([Math.cos(a),Math.sin(a),k%2===0?.387+.067*r():.431+.123*r()])
  }
  const layers=10+i*3
  for(let k=0;k<layers;k++){
    const z=.922*(k+.25*r())/layers
    const shelf=(.43+r()*.57)*(.91+.09*Math.cos(28*z+i*25))
    steps.push([z,.93+.061*r()],[z+.116/layers,.917+.039*shelf],
      [z+.208/layers,1.+.054*shelf],[z+.644/layers,.98+.078*shelf])
  }
  steps.push([.918,.942],[.971,.857],[1.,.663],[1.009,.414],[1.,.21])
  const slope=.02+.16*r(),taper=.148+.396*r()
  const a0=r()*TAU
  for(let j=0;j<steps.length;j++){
    const [t,step]=steps[j]
    for(let k=0;k<sides;k++){
      const a=k*TAU/sides+a0
      const x=Math.cos(a),z=Math.sin(a)
      let section=1
      for(const [nx,nz,radius] of facets){
        const v=nx*x+nz*z
        if(v>.01)section=Math.min(section,radius/v)
      }
      const n=2.37*x+5.187*i,m=1.91*z+3*i
      const grain=noise(n+1.71*t,m+11*t)-.5
      const face=noise(.651*n+t,1.415*m-.829*t)
      const cleft=1.-smooth(.007,.126,Math.abs(noise(n+.54*t,m+.196*t)-.36))
      const joint=1.-smooth(.02,.221,Math.abs(Math.sin(3.*a+.39*t)))
      const s=1.-t*taper+.061*Math.sin(12*t)-.163*smooth(.022,.149,t)*smooth(.416,.244,t)
      const radius=section*step*s*(.831+.273*face+.237*grain-.151*cleft-.137*joint)
      const y=t+slope*(x-.56*z)*radius+.014*grain+.016*face-.037*cleft* Math.min(1.,step)
      const b=pos.length/3
      pos.push(x*radius+t*.118,y,z*radius-.073*t)
      uv.push(k/sides,t)
      if(j){
        const right=k+1===sides?b+1-sides:b+1
        index.push(b-sides,b,right-sides,b,right,right-sides)
      }
    }
  }
  const top=pos.length/3
  pos.push(.118,1.007,-.073,0,0,0)
  uv.push(.5,1,.5,0)
  for(let k=0;k<sides;k++){
    const next=(k+1)%sides
    index.push(top,top-sides+next,top-sides+k,top+1,k,next)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(index)
  geo.computeBoundingBox()
  const size=geo.boundingBox.getSize(new T.Vector3()),center=geo.boundingBox.getCenter(new T.Vector3())
  geo.translate(-center.x,-geo.boundingBox.min.y,-center.z)
  geo.scale(1/size.x,1/size.y,1/size.z)
  return mergeVertices(toCreasedNormals(geo,.833))
}
