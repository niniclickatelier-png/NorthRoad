// Alpine outcrops exposed by glacial scour. Clip the ridge between two
// sets of joints and use the same displaced schist as the road cuts.
// The six patches share the exact same positions along common edges.
import * as T from 'three/webgpu'
import {mergeVertices,toCreasedNormals} from 'three/addons/utils/BufferGeometryUtils.js'
import {rng,noise,smooth} from './math.js'
import {layers} from './strata.js'

export function spur(index){
  const random=rng(309511+174761*index)
  const {sin,abs,min,max,cos,PI}=Math
  const pos=[],uv=[],faces=[]
  const planes=[]
  const dip=(index===1?-1:1)*(.18+.237*random())
  const across=random()*.56-.29
  const slope=random()*.71-.4
  const clip=(x,y,z,d)=>planes.push(new T.Vector3(x,y,z).normalize().divideScalar(d))
  for(const side of [-1,1]){
    clip(side,-dip*side,.148,.95)
    clip(.234,.35*random()-.28,side,.82)
    clip(-slope,side,across,.904)
  }
  for(let j=0;j<15;j++){
    const a=(j+.155*random())*2.*PI/15
    clip(cos(a),2.04*random()-.704,sin(a),.687+.399*random())
  }
  const n=19,p=new T.Vector3()
  for(let f=0;f<6;f++){
    const base=pos.length/3,side=f<3?1:-1
    for(let i=0;i<=n;i++)for(let j=0;j<=n;j++){
      const v=[side,j*2/n-1,i*2/n-1]
      p.set(v[f%3],v[(f+1)%3],v[(f+2)%3])
      let edge=.01
      for(const plane of planes)edge=max(edge,plane.dot(p))
      p.divideScalar(edge)
      const {x,y,z}=p
      const along=x*13.681+z*6.191+27.731*index
      const height=y*11.82+2.7*z-x*3.384+index*9.3
      const shelf=layers(along,height)
      const ridge=layers(z*11.258-y*4.831+index*7.89,along*.821)
      const joint=x-y*dip+z*(.397-index*.216)+index*.36
      const bedding=height*.466+sin(x*2.11+z*1.47)
      const rift=abs(sin(5.914*joint+.721*sin(2.851*joint)+.187*shelf))
      const broken=smooth(.238,.551,noise(1.073*height,1.72*joint))
      const split=(.121-.087*broken)*smooth(.42,.018,rift)
      const seam=.041*smooth(.45,.07,abs(sin(bedding+.261*ridge)))*broken
      const lip=.059*smooth(-.22,.21,cos(bedding))*(.37+.68*ridge)
      const grit=.034*(noise(14*x+6*z,17.73*y)-.5)
      const factor=1+grit+min(.118,max(-.154,.047*shelf+.026*ridge))-split-seam
      const q=1-(1-factor)*.616
      const bevel=.188*x*x+.157*z*z
      pos.push(x*factor+.486*lip+.124*y,y*q-bevel+(.126-.094*index)*x,z*factor+lip-.218*y+.16*x)
      uv.push(x+.239*z,y-.177*z)
      if(i&&j){
        const a=base+(i-1)*(n+1)+j-1,b=a+1,c=b+n,d=c+1
        if(side>0)faces.push(a,b,c,b,d,c)
        else faces.push(a,c,b,b,c,d)
      }
    }
  }
  const source=new T.BufferGeometry()
  source.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  source.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  source.setIndex(faces)
  const geo=mergeVertices(toCreasedNormals(mergeVertices(source,1.e-6),.71))
  geo.computeBoundingBox()
  const size=geo.boundingBox.getSize(new T.Vector3())
  const mid=geo.boundingBox.getCenter(new T.Vector3())
  geo.translate(-mid.x,-geo.boundingBox.min.y,-mid.z)
  geo.scale(1/size.x,1/size.y,1/size.z)
  return geo
}
