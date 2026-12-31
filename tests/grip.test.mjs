import {test} from 'node:test'
import assert from 'node:assert/strict'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer'
import {BufferAttribute,BufferGeometry,Matrix4,Quaternion,Vector3} from 'three/webgpu'
import {gripPose,fingerWeights,cockpitHub,hub,rimRadius,columnTilt} from '../src/grip.js'
import {gripLimit} from '../src/steering.js'
import {gate} from '../src/gearbox.js'
import {knobPosition,radius} from '../src/selector.js'

await MeshoptDecoder.ready
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
const coat=(await io.read('public/models/coat.glb')).getRoot().listNodes().find(n=>n.getName()==='Coat')
const primitive=coat.getMesh().listPrimitives()[0],matrix=new Matrix4().fromArray(coat.getWorldMatrix())
const position=new Vector3(),scale=new Vector3(),rotation=new Quaternion()
matrix.decompose(position,rotation,scale)
const userData=coat.getExtras(),turn=gripPose({position,scale,userData})
const poseArray=()=>Array.from({length:7},()=>new Matrix4())
const local=p=>new Vector3(...p).sub(position).divideScalar(scale.x)
const xyz=primitive.getAttribute('POSITION'),grip=primitive.getAttribute('_ARM')
const verts=Array.from({length:xyz.getCount()},(_,i)=>{
  const v=new Vector3().fromArray(xyz.getElement(i,[]))
  const p=v.clone().applyMatrix4(matrix),[a,f,h,s]=grip.getElement(i,[])
  return {v,p,a,f,h,index:2*s,g:.03*a+.36*f+h}
})

test('Both gloved hands keep their contact with the wooden rim throughout a turn',()=>{
  assert.ok(scale.x===scale.y&&scale.y===scale.z&&Math.abs(rotation.w)>.99999)
  const start=poseArray(),pose=poseArray(),shaft=new Quaternion()
  const axis=new Vector3(0,.46,1).normalize()
  for(const inside of [true,false]){
    turn(start,shaft,0,inside)
    const pivot=inside?cockpitHub:hub
    const axle=inside?new Vector3(0,Math.sin(columnTilt),Math.cos(columnTilt)):axis
    const radius=inside?rimRadius:.188
    for(const angle of [-gripLimit,-.3,.6,gripLimit]){
      turn(pose,shaft,angle,inside)
      const contacts=[0,0]
      for(const {v,h,index} of verts){
        if(h<.99999)continue
        const rest=v.clone().applyMatrix4(start[4+index/2]).applyMatrix4(matrix).sub(pivot)
        const moved=v.clone().applyMatrix4(pose[4+index/2]).applyMatrix4(matrix).sub(pivot)
        const depth=rest.dot(axle)
        const radial=rest.clone().addScaledVector(axle,-depth).length()
        if(Math.hypot(radial-radius,depth)<.018)contacts[+(rest.x>0)]++
        assert.ok(rest.applyAxisAngle(axle,angle).distanceTo(moved)<1e-8)
      }
      assert.ok(Math.min(...contacts)>=20,contacts.join(','))
    }
  }
})

test('Both arm chains remain connected without stretching to reach the wheel',()=>{
  const pose=poseArray(),shaft=new Quaternion()
  for(const inside of [false,true])for(let i=-32;i<=32;i++){
    turn(pose,shaft,i*gripLimit/32,inside)
    for(const [side,[shoulder,elbow,wrist]] of userData.arms.entries()){
      const upper=pose[2*side],fore=pose[2*side+1]
      const match=(p,a,b)=>assert.ok(local(p).applyMatrix4(a).distanceTo(local(p).applyMatrix4(b))<1e-7)
      assert.ok(Math.abs(upper.determinant()-1)<1e-8)
      assert.ok(Math.abs(fore.determinant()-1)<1e-8)
      match(shoulder,upper,new Matrix4())
      match(elbow,upper,fore)
      match(wrist,fore,pose[4+side])
    }
  }
})

test('The glove and sleeve blends stay continuous on the final packed mesh',()=>{
  const ix=primitive.getIndices().getArray(),pose=poseArray(),shaft=new Quaternion()
  for(const {a,f,h} of verts)assert.ok(a>=0&&f>=0&&h>=0&&a+f+h<=1.00001)
  for(const sign of [1,-1])for(const [angle,limit] of [[.3,1.21],[.6,1.35],[gripLimit,1.54]]){
    turn(pose,shaft,sign*angle,true)
    const moved=verts.map(({v,a,f,h,index})=>{
      const p=v.clone().multiplyScalar(1-a-f-h)
      for(const [k,w] of [[index,a],[index+1,f],[4+index/2,h]])if(w)p.addScaledVector(v.clone().applyMatrix4(pose[k]),w)
      return p.applyMatrix4(matrix)
    })
    const stretch=[]
    for(let i=0;i<ix.length;i+=3)for(let j=0;j<3;j++){
      const a=ix[i+j],b=ix[i+(j+1)%3],u=verts[a],v=verts[b]
      if(Math.min(u.g,v.g)<.19||Math.max(u.g,v.g)>.99)continue
      const rest=u.p.distanceTo(v.p)
      if(rest>.003)stretch.push(moved[a].distanceTo(moved[b])/rest)
    }
    assert.ok(stretch.length>12000)
    stretch.sort((a,b)=>a-b)
    const tail=stretch[Math.floor(stretch.length*.98)]
    assert.ok(stretch.at(-1)<1.9)
    assert.ok(stretch[Math.floor(stretch.length*.02)]>.6)
    assert.ok(tail<limit,`98th percentile at ${angle*sign} rad is ${tail}`)
  }
})

test('Fingers curled around the timber receive less sky light than the back of the gloves',()=>{
  const cavity=primitive.getAttribute('_CAVITY')
  const axis=new Vector3(0,.46,1).normalize()
  const mean=a=>a.reduce((x,y)=>x+y,0)/a.length
  const near=[],far=[]
  for(const [i,{p,h}] of verts.entries()){
    if(h<.99)continue
    const v=p.clone().sub(hub),depth=v.dot(axis)
    const distance=Math.hypot(depth,v.addScaledVector(axis,-depth).length()-.188)
    if(distance<.022)near.push(cavity.getScalar(i))
    if(distance>.04)far.push(cavity.getScalar(i))
  }
  assert.ok(near.length>80&&far.length>80)
  assert.ok(mean(near)<mean(far)-.14)
})

test('Wrist, elbow and shoulder stay connected at every gate and steering lock',()=>{
  const shaft=new Quaternion(),pose=poseArray(),start=poseArray()
  const [shoulder,elbow,wrist]=userData.arms[1]
  const diff=(p,a,b)=>local(p).applyMatrix4(a).distanceTo(local(p).applyMatrix4(b))*scale.x
  for(const inside of [true,false])for(const angle of [-gripLimit,0,gripLimit]){
    turn(start,shaft,angle,inside)
    for(let shiftFrom=0;shiftFrom<=5;shiftFrom++)for(let shiftTo=0;shiftTo<=5;shiftTo++){
      if(shiftFrom===shiftTo)continue
      for(let i=0;i<=120;i++){
        const shift=i/120
        turn(pose,shaft,angle,inside,{shift,shiftFrom,shiftTo})
        assert.ok(pose[4].equals(start[4]),'left glove left the rim')
        assert.ok(diff(shoulder,pose[2],new Matrix4())<1e-7)
        assert.ok(diff(elbow,pose[2],pose[3])<1e-7)
        const gap=diff(wrist,pose[3],pose[5])
        assert.ok(gap<1e-7,`${gap}m gap at ${shiftFrom}→${shiftTo}, phase ${shift}, angle ${angle}`)
        if(shift===1||shift===0)assert.ok(pose[5].equals(start[4]))
      }
    }
  }
})

// Match the shader's palm/finger blend, including the rounding to
// seven bits in the packed side byte.
const geometry=new BufferGeometry()
const weights=new BufferAttribute(grip.getArray().slice(),4,true)
geometry.setAttribute('position',new BufferAttribute(xyz.getArray(),3,xyz.getNormalized()))
geometry.setAttribute('_arm',weights)
fingerWeights({geometry,scale,position})
const glove=verts.map(({v,h,index},i)=>({v,h,index,curl:(weights.getW(i)*255-128)/127}))
  .filter(({h,index})=>index===2&&h>.9999)
const q=new Vector3(),point=new Vector3()
function vertex({v,curl},pose){
  return point.copy(v).applyMatrix4(pose[5]).lerp(q.copy(v).applyMatrix4(pose[6]),curl).applyMatrix4(matrix)
}

test('The glove cups the moving knob across the neutral rail and every gear',()=>{
  const shaft=new Quaternion(),pose=poseArray()
  for(let gear=1;gear<=5;gear++)for(const shift of [gate.grip,gate.out,.47,gate.across,gate.in,.69]){
    const v={shift,shiftFrom:gear-1,shiftTo:gear}
    turn(pose,shaft,.79,true,v)
    const centre=knobPosition(v,new Vector3())
    const distances=glove.map(p=>vertex(p,pose).distanceTo(centre))
    assert.ok(Math.min(...distances)>=radius-.0025)
    assert.ok(distances.filter(d=>d<=radius+.002).length>24)
  }
})

test('The fingers clear the rim and the ball on the way out and back at steering lock',()=>{
  const shaft=new Quaternion(),pose=poseArray(),ball=new Vector3()
  assert.ok(glove.some(p=>p.curl===1)&&glove.some(p=>p.curl===0))
  for(const inside of [true,false]){
    const centre=inside?cockpitHub:hub,r=inside?rimRadius:.188
    const tilt=inside?columnTilt:Math.atan(.46)
    const c=Math.cos(tilt),s=Math.sin(tilt)
    for(const angle of [-gripLimit,-.5,0,gripLimit])for(const from of [1,2,4]){
      for(let i=0;i<=50;i++){
        if(i>15&&i<36)continue
        const state={gear:from+1,shift:i/50,shiftFrom:from,shiftTo:from+1}
        turn(pose,shaft,angle,inside,state)
        knobPosition(state,ball)
        let rim=1,knob=1
        for(const v of glove){
          const p=vertex(v,pose)
          knob=Math.min(knob,p.distanceTo(ball)-radius)
          p.sub(centre)
          rim=Math.min(rim,Math.hypot(Math.hypot(p.x,p.y*c-p.z*s)-r,p.z*c+p.y*s)-.0131)
        }
        assert.ok(rim>=0&&knob>=-.0025,`wheel ${angle}, gear ${from}, phase ${state.shift}, rim ${rim}, knob ${knob}`)
      }
    }
  }
})
