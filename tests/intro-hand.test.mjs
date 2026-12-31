import {test} from 'node:test'
import assert from 'node:assert/strict'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer'
import {Box3,Group,Matrix4,Quaternion,Vector3} from 'three/webgpu'
import {gripPose,armSlots} from '../src/grip.js'
import {reveal} from '../src/intro/reveal.js'
import {lock,propGrip} from '../src/intro/grasp.js'
import {door} from '../src/upholstery.js'
import {contacts,fps,length,pullback,poseTime} from '../src/intro/timeline.js'

await MeshoptDecoder.ready
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
const coat=(await io.read('public/models/coat.glb')).getRoot().listNodes().find(n=>n.getName()==='Coat')
const primitive=coat.getMesh().listPrimitives()[0],matrix=new Matrix4().fromArray(coat.getWorldMatrix())
const local=matrix.clone().invert()
const position=new Vector3(),scale=new Vector3(),rotation=new Quaternion()
matrix.decompose(position,rotation,scale)
const userData=coat.getExtras(),mesh={position,scale,userData}
const turn=gripPose(mesh),hold=propGrip(mesh)
const pose=Array.from({length:armSlots},()=>new Matrix4())
const [shoulder,elbow,wrist]=userData.arms[0].map(p=>new Vector3(...p).applyMatrix4(local))
const mapped=(p,m)=>p.clone().applyMatrix4(pose[m]).applyMatrix4(matrix)

// Check consecutive frames in each edit separately. The spring return
// falls between the original sample times after the speed change.
const authored=Array.from({length:15*fps+1},(_,i)=>i/fps)
const displayed=Array.from({length:(length-pullback)*fps+1},(_,i)=>poseTime(i/fps))

for(const [edit,times] of Object.entries({authored,displayed}))
test('The arm stays connected and the right hand stays on the wheel in every '+edit+' frame',()=>{
  turn(pose,rotation,0,true)
  const atRest=pose.map(m=>m.clone())
  let previous
  for(const t of times){
    const state={}
    reveal(state,t,16/9)
    const grasp=state.intro.leftHand
    turn(pose,rotation,0,true,state)
    if(grasp)hold(pose,grasp,0)
    assert.ok(mapped(shoulder,0).distanceTo(shoulder.clone().applyMatrix4(matrix))<1e-7)
    assert.ok(mapped(elbow,0).distanceTo(mapped(elbow,1))<1e-7)
    assert.ok(mapped(wrist,1).distanceTo(mapped(wrist,4))<1e-7,'wrist at '+t)
    if(grasp){
      const {x,y,z}=grasp.flex
      assert.ok(Math.min(x,y,z)>=0&&x+y+z<=1.000001)
      if(grasp.strength===1)assert.ok(mapped(wrist,4).distanceTo(grasp.wrist)<1e-7)
    }
    for(const i of [2,3,5])assert.ok(pose[i].equals(atRest[i]))
    const q=new Quaternion()
    pose[4].decompose(new Vector3(),q,new Vector3())
    const current={hand:mapped(wrist,4),sleeve:mapped(elbow,1),q}
    if(previous){
      // Measure in the original wrist solver's units per pose second.
      const step=(t-previous.time)*fps
      assert.ok(current.hand.distanceTo(previous.hand)<=.014*step)
      assert.ok(current.sleeve.distanceTo(previous.sleeve)<=.014*step)
      assert.ok(current.q.angleTo(previous.q)<=.32*step+1e-6)
    }
    previous={...current,time:t}
  }
  assert.ok(pose[4].equals(atRest[4]))
})

test('The prop solve preserves the steering shaft, right grip and any additional joints',()=>{
  const extra=new Matrix4().makeRotationX(.23).setPosition(.01,-.016,.33)
  const state={}
  reveal(state,6.51,16/9)
  for(const angle of [-.83,.22,.78]){
    turn(pose,rotation,angle,true,state)
    const shaft=rotation.clone()
    const full=[...pose,extra],before=full.map(m=>m.clone())
    hold(full,state.intro.leftHand,angle)
    assert.ok(!full[4].equals(before[4]))
    for(const i of [2,3,5,full.length-1])assert.ok(full[i].equals(before[i]))
    assert.ok(rotation.equals(shaft))
  }
})

// Use the final quantised data and the exact shader blend, measured in
// the local frame of the prop in mm. Door hardware stays in car metres.
const get=(name,i)=>primitive.getAttribute(name).getElement(i,[])
const vertex=(name,i)=>new Vector3().fromArray(get(name,i))
const fingers=[],sleeve=[]
for(let i=0;i<primitive.getAttribute('POSITION').getCount();i++){
  const [a,b,c,side]=get('_ARM',i)
  if(side||b+c<.01)continue
  const delta=['_HOLD','_REACH','_PINCH'].map(n=>vertex(n,i).multiplyScalar(userData.fingerRange/scale.x))
  const point={v:vertex('POSITION',i),a,b,c,delta}
  sleeve.push(point)
  if(c>=.01)fingers.push(point)
}
function relative(t,prop){
  const state={}
  reveal(state,t,16/9)
  const {leftHand,ignition,device}=state.intro
  turn(pose,rotation,0,true,state)
  hold(pose,leftHand,0)
  const grip=prop==='phone'?device:lock
  const inverse=grip===device?device.axes.clone().invert():new Quaternion().setFromAxisAngle(new Vector3(0,0,1),-ignition.angle)
  const weights=leftHand.flex.toArray()
  return (prop==='door'?sleeve:fingers).map(({v,a,b,c,delta})=>{
    const p=v.clone()
    for(let i=0;i<3;i++)p.addScaledVector(delta[i],weights[i])
    const q=p.clone().multiplyScalar(1-a-b-c)
    for(const [k,w] of [[0,a],[1,b],[4,c]])if(w)q.addScaledVector(p.clone().applyMatrix4(pose[k]),w)
    q.applyMatrix4(matrix)
    return prop==='door'?q:q.sub(grip.centre).applyQuaternion(inverse).multiplyScalar(1000)
  })
}
test('Fingers wrap the phone rail and the palm rests on the back through the pullback',()=>{
  for(const t of [0,1.71,2.83,3.57]){
    const points=relative(t,'phone')
    const top=points.filter(({x,y,z})=>Math.abs(x)<60&&z>-6&&z<0&&y>20)
    const pad=points.filter(({x,y,z})=>Math.abs(x)<66&&Math.abs(y)<28&&z<0)
    assert.ok(top.length>75)
    const edge=Math.min(...top.map(v=>v.y))
    assert.ok(edge>=37&&edge<38)
    assert.ok(pad.filter(v=>v.z>-10).length>200)
    assert.ok(Math.max(...pad.map(v=>v.z))< -8.25)
  }
})
test('The glove withdraws from under the dark handset before it reaches for the key',()=>{
  for(let frame=86;frame<123;frame++){
    const p=relative(frame/fps,'phone')
    const through=p.filter(({x,y,z})=>Math.abs(x)<70&&Math.abs(y)<31&&z>-7.9&&z<-.45)
    assert.equal(through.length,0,'penetration at frame '+frame)
  }
})
test('The glove and cuff clear the closed driver door, latch and manual winder',()=>{
  const group=new Group(),parts=[]
  door(group,-1,{})
  group.updateMatrixWorld()
  group.traverse(o=>{
    if(!o.isMesh)return
    const box=new Box3().setFromObject(o,true)
    // Do not visit stitching and pocket trim far below the hand.
    if(box.max.y>.54)parts.push(box.expandByScalar(.002))
  })
  assert.ok(parts.length>0)
  for(const t of new Set([...authored,...displayed])){
    if(t<3||t>=10.95)continue
    const points=relative(t,'door')
    for(const p of points){
      if(p.x>-.53)continue
      for(const part of parts){
        if(part.containsPoint(p))assert.fail('hand at '+p.toArray()+' at pose '+t)
      }
    }
  }
})

test('Two opposing fingertips turn the 2.2 mm key bow without sinking into the barrel',()=>{
  for(const t of [6.11,contacts.unlock,contacts.ignition,contacts.crank,contacts.fire,contacts.release,8.82]){
    const p=relative(t,'key')
    const core=p.filter(v=>Math.hypot(v.x,v.y)<25)
    const pinch=p.filter(v=>Math.abs(v.y)<10&&Math.abs(v.z)<8)
    assert.ok(core.length>30&&Math.min(...core.map(v=>v.z))> -19.51)
    for(const s of [-1,1]){
      const distance=Math.min(...pinch.filter(v=>v.x*s>0).map(v=>v.x*s))
      assert.ok(distance>1&&distance<1.45,'finger at '+distance+' mm')
    }
  }
})
