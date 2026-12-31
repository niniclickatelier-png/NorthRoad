// A set of fractured blocks for the exposed shoulders. Construct the stone
// as an intersection of half spaces, bevel the exposed arrises, then split
// it along a shared dipping plane. Each of the six patches meets exactly.
import * as T from 'three/webgpu'
import {mergeVertices,toCreasedNormals} from 'three/addons/utils/BufferGeometryUtils.js'
import {rng,noise,smooth} from './route.js'

export function blockStone(index){
  const rand=rng(1777+index*312138)
  const {abs,sin,cos,PI,max,min,exp,log}=Math
  const N=12,pos=[],uv=[],tri=[]
  const planes=[]
  function plane(x,y,z,r){
    const n=new T.Vector3(x,y,z).normalize().divideScalar(r)
    planes.push(n)
  }
  const r=()=>rand()-.5
  for(const side of [-1,1]){
    plane(1.17*side,r()*.91,r()*.793,1)
    plane(.27+r()*.58,side,.241+r()*.83,.962)
    plane(.392+r()*.913,r()*.681,side,1)
  }
  for(let i=0;i<19;i++){
    const t=i*PI*.79
    plane(cos(t),.16+r()*2.78,sin(t),.746+rand()*.446)
  }
  const a=.17+r()*.43,b=-.24+r()*.49,c=r()*.81
  const point=new T.Vector3()
  for(let k=0;k<6;k++){
    const start=pos.length/3
    const direction=k<3?1:-1
    for(let i=0;i<=N;i++)for(let j=0;j<=N;j++){
      const q=[direction,j*2/N-1,i*2/N-1]
      point.set(q[k%3],q[(k+1)%3],q[(k+2)%3])
      let d=-10
      for(const n of planes){
        const dist=n.dot(point)
        if(dist>d-.09)d=max(d,dist)+.023*log(1+exp(-abs(d-dist)/.023))
      }
      point.divideScalar(max(.1,d))
      const {x,y,z}=point
      const shear=y+a*x+b*z-c
      const channel=abs(.786*x-.43*y+.31*z+c*.661)
      const split=.173*smooth(.204,.014,abs(shear))+.081*smooth(.19,.0,channel)
      const sparkle=.138*(noise(x*4+y*3,z*4-x)-.46)+.064*(noise(y*13-x*5,z*11)-.5)
      const fac=1+sparkle-split-.103*abs(y)
      const lip=.137*smooth(-.17,.024,shear)
      pos.push(.5*(x*fac+x*abs(x)*.087+lip+.19*y),.49*(y*(.967+sparkle)+.93-.191*z+.063*x),.5*(z*fac-.79*lip-.174*y))
      uv.push(x+z*.463,y-z*.226)
      if(i&&j){
        const here=start+i*(N+1)+j
        const a=here-N-2,b=a+1,c=here-1
        if(direction>0)tri.push(a,b,c,b,here,c)
        else tri.push(a,c,b,b,c,here)
      }
    }
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(tri)
  const shape=mergeVertices(geo,1e-5)
  const finished=toCreasedNormals(shape,.95)
  finished.computeBoundingBox()
  const base=finished.boundingBox
  const size=base.getSize(new T.Vector3())
  const centre=base.getCenter(new T.Vector3())
  finished.translate(-centre.x,-base.min.y,-centre.z)
  finished.scale(1/size.x,1/size.y,1/size.z)
  return mergeVertices(finished)
}
