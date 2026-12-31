import {MathUtils,Vector3} from 'three'
import {handset,lock} from '../../src/intro/grasp.js'
import {gloveLight,refineHands} from './gloves.mjs'

// Successive targets of the proximal, middle and distal phalanges, mm in
// prop space. Keep the bone lengths from the scan. The fingertips curl
// over the top rail, while the thumb bears on the left side of the phone.
const hold={
  index:[[-63,39,-12],[-57,46,4],[-55,34,12]],
  middle:[[-43,38,-12],[-36,47,4],[-35,34,10]],
  ring:[[-30,23,-16],[-23,39,-14],[-19,45,2]],
  pinky:[[-14,-4,-15],[-5,9,-14],[5,16,-14]],
  thumb:[[-103,-28,7],[-84,-7,9],[-70,3,2]]
}
const pinch={
  index:[[-23,7,-13],[-5,4,-4],[-7.5,2,7]],
  middle:[[-34,-10,-14],[-26,-10,1],[-24,-9,11]],
  ring:[[-24,-26,-17],[-11,-26,-6],[-11,-23,11]],
  pinky:[[-27,-42,-9],[-13,-42,0],[-9,-38,12]],
  thumb:[[8,8,45],[10.5,3,16],[8,2,-3]]
}
// Hold the other fingers in a loose fan while reaching across the gap.
const reach={
  index:[[-38,15,-32],[-32,14,-50],[-27,14,-63]],
  middle:[[-35,-7,-30],[-24,-7,-48],[-13,-7,-57]],
  ring:[[-32,-27,-25],[-19,-27,-41],[-7,-26,-47]],
  pinky:[[-29,-48,-12],[-18,-49,-24],[-4,-48,-29]],
  thumb:[[8,24,44],[21,26,20],[25,28,7]]
}
export const range=.137
export function fingerPoses(wrist,basis,pose){
  return Object.entries({hold,reach,pinch}).map(([name,targets])=>{
    const grip=name==='hold'?handset:lock
    const orient=basis.clone().multiply(grip.axes.clone().invert())
    const finger=name=>targets[name].map(coord=>new Vector3(...coord).multiplyScalar(.001)
      .sub(grip.wrist).applyQuaternion(orient).add(wrist))
    const inverse=orient.clone().invert()
    function fit(v){
      const mm=v.clone().sub(wrist).applyQuaternion(inverse).add(grip.wrist).multiplyScalar(1000)
      if(name==='hold')phone(mm)
      if(name==='pinch')ignition(mm)
      return mm.multiplyScalar(.001).sub(grip.wrist).applyQuaternion(orient).add(wrist)
    }
    return {name,pose:pose(finger),fit}
  })
}

// Compress the soft leather against the hard props before evaluating
// final normals and occlusion. Distances here are in prop millimetres.
const {smoothstep}=MathUtils
const high=(x,limit,k)=>Math.max(x,limit)+Math.max(0,k-Math.abs(x-limit))**2/(4*k)
function phone(p){
  const {x,y,z}=p
  if(z<-24||x < -104||y < -57)return
  const top=smoothstep(y,24,31)*smoothstep(z,-15,-8)
  const back=(1-top)*smoothstep(x,-83,-73)*smoothstep(y,-44,-35)
  if(y>18)p.y+=(high(y,37.68,3.5)-y)*top*(1-smoothstep(z,1,9))
  // Keep the pad of each distal phalanx round as it comes over the
  // rail. The first finger curls a little less than the second.
  if(z>0&&y>24){
    for(const [cx,contact,roll] of [[-57,35.7,3.13],[-36.7,34.9,.34]]){
      const d=x-cx
      const influence=(1-smoothstep(Math.abs(d),5.7,9.5))*smoothstep(z,1.1,6.2)
      const target=high(y-roll,contact+.046*d*d,3.05)
      p.y+=influence*(target-y)
    }
  }
  if(y<18&&z>-5&&x < -55)p.z+=(high(z,.46,2.6)-z)*smoothstep(x,-81,-72)*smoothstep(z,-5,-2)
  if(z<-5||x>=-55)p.z+=(-high(-z,8.47,2.3)-z)*back
  // Compress around the rear chamfer where the fingernail meets it.
  if(x> -65&&y>22&&p.z< -5.5){
    p.z+=(-high(-p.z,8.5,1.7)-p.z)*(1-smoothstep(p.y,36.85,37.9))
  }
}
function ignition(p){
  const {x,y,z}=p,r=Math.hypot(x,y)
  if(r>44||z>22)return
  // End of the barrel is 20 mm behind the key bow. The upper and
  // lower faces of the pinch meet opposite sides of the 2.2 mm bow.
  p.z+=(high(z,-19.1,6.5)-z)*(1-smoothstep(r,25,39))
  const side=z<2?-1:1
  const pressure=1-smoothstep(Math.abs(z),10,16)
  p.x+=side*(high(x*side,1.06,1.14)-x*side)*pressure*(1-smoothstep(Math.abs(x),2.8,5))*(1-smoothstep(Math.abs(y),10,15))
}

// Subdivide in each endpoint pose with the same edge and UV splits.
// Store only local finger displacement, the new normal and the change
// in light lost between fingers. All unused values compress to zero.
export function gestures(doc,prim,targets){
  const pos='POSITION',norm='NORMAL'
  const attr=k=>prim.getAttribute(k)
  const buffer=attr(pos).getBuffer()
  const count=attr(pos).getCount()
  for(const gesture of targets){
    const p=prim.clone()
    for(const k of [pos,norm,'_ARM','TEXCOORD_0'])p.setAttribute(k,attr(k).clone())
    p.setIndices(prim.getIndices().clone())
    const point=p.getAttribute(pos),normal=p.getAttribute(norm)
    for(let i=0;i<count;i++){
      const moved=gesture.points[i]
      if(!moved)continue
      point.setElement(i,moved.p.toArray())
      normal.setElement(i,moved.n.normalize().toArray())
    }
    refineHands(p)
    refineHands(p,true,gesture.name==='reach'?null:gesture.fit)
    gesture.prim=p
    gesture.occlusion=gloveLight(p,new Vector3(0,8,0),new Vector3(0,0,1))
  }
  refineHands(prim)
  refineHands(prim,true)
  const light=gloveLight(prim,new Vector3(-.322,.79,-.151),new Vector3(0,.46,1).normalize())
  const n=attr(pos).getCount()
  function add(k,type,array){
    prim.setAttribute(k,doc.createAccessor().setType(type).setArray(array).setNormalized(true).setBuffer(buffer))
  }
  for(const {name,prim:p,occlusion} of targets){
    if(p.getAttribute(pos).getCount()!==n)throw Error('Pose lost correspondence')
    const d=new Int16Array(n*4),g=new Int8Array(n*4)
    for(let i=0;i<n;i++){
      const [,,glove,right]=attr('_ARM').getElement(i,[])
      if(!glove||right)continue
      const q=p.getAttribute(pos).getElement(i,[]),v=attr(pos).getElement(i,[])
      const N=p.getAttribute(norm).getElement(i,[]),normal=attr(norm).getElement(i,[])
      for(let j=0;j<3;j++){
        const u=(q[j]-v[j])/range
        if(Math.abs(u)>1)throw Error('Finger outside quantisation range '+u)
        d[i*4+j]=Math.round(32767*u)
        g[i*4+j]=Math.round(63.5*(N[j]-normal[j]))
      }
      g[i*4+3]=Math.round(127*(occlusion[i]-light[i])/255)
    }
    add('_'+name.toUpperCase(),'VEC4',d)
    add('_'+name.toUpperCase()+'N','VEC4',g)
    p.dispose()
  }
  return light
}
