import test from 'node:test'
import assert from 'node:assert/strict'
import {BoxGeometry,Group,Mesh,Vector3} from 'three/webgpu'
import {chassis} from '../src/automobile.js'
import {axleGeometry,wheelHubHeight,uprightHeight} from '../src/stance.js'

test('European Peugeot 207 uses the measured GLB wheel anchors',()=>{
  const anchors={
    LF:new Vector3(-.7579423514,.3212019474,-.6041679644),
    RF:new Vector3(.7579423514,.3212019474,-.6041679644),
    LB:new Vector3(-.7579423514,.3212019474,1.9081567459),
    RB:new Vector3(.7579423514,.3212019474,1.9081567459)
  }
  const geometry=axleGeometry(anchors,.3212019474)
  assert.ok(Math.abs(geometry.frontTrack-1.5158847028)<1e-8)
  assert.ok(Math.abs(geometry.rearTrack-1.5158847028)<1e-8)
  assert.ok(Math.abs(geometry.wheelbase-2.5123247103)<1e-8)
  assert.ok(Math.abs(geometry.hub-.3212019474)<1e-8)
  assert.ok(Math.abs(geometry.tread-.3212019474)<1e-8)
  assert.ok(Math.abs(geometry.rollingRadius-.3212019474)<1e-8)
  assert.ok(Math.abs(geometry.longitudinalExtent-1.25616235515)<1e-8)
})

test('Imported axle geometry rejects incomplete or overlapping wheel anchors',()=>{
  assert.throws(()=>axleGeometry({}),/Missing or invalid/)
  const invalid={
    LF:new Vector3(-.7,.32,-1),RF:new Vector3(.7,.32,-1),
    LB:new Vector3(-.7,.32,-1),RB:new Vector3(.7,.32,-1)
  }
  assert.throws(()=>axleGeometry(invalid),/Invalid imported vehicle axle geometry/)
})


test('The imported Peugeot keeps its authored wheel hub height during updates',()=>{
  const geometry=axleGeometry({
    LF:new Vector3(-.757942,.321202,-.604168),
    RF:new Vector3(.757942,.321202,-.604168),
    LB:new Vector3(-.757942,.321202,1.908157),
    RB:new Vector3(.757942,.321202,1.908157)
  },.321202)
  const plane={dx:.08,dh:.11,offset:.12,lift:.01}
  const contact=new Vector3(.758,.0,1.908)
  const authoredY=.321202
  const locked=wheelHubHeight(authoredY,plane,contact,geometry,true)
  const suspended=wheelHubHeight(authoredY,plane,contact,geometry,false)
  assert.equal(locked,authoredY)
  assert.equal(suspended,uprightHeight(plane,contact,geometry))
  assert.notEqual(suspended,authoredY)
})


test('Imported Peugeot wheel pivots inherit body bob, pitch and roll',()=>{
  const scene=new Group()
  const original=new Group()
  original.userData.northroadPeugeot=true
  const anchors={
    LF:new Vector3(-.7579423514,.3212019474,-.6041679644),
    RF:new Vector3(.7579423514,.3212019474,-.6041679644),
    LB:new Vector3(-.7579423514,.3212019474,1.9081567459),
    RB:new Vector3(.7579423514,.3212019474,1.9081567459)
  }
  for(const [corner,anchor] of Object.entries(anchors)){
    const wheel=new Group()
    wheel.name='wheel'+corner
    wheel.position.copy(anchor)
    wheel.add(new Mesh(new BoxGeometry(.2017,.6424,.6424)))
    original.add(wheel)
    const upright=new Group()
    upright.name='upright'+corner
    upright.position.copy(anchor)
    original.add(upright)
  }
  const rig=chassis(scene,original)
  assert.equal(rig.wheels.length,4)
  for(const {steering} of rig.wheels){
    assert.equal(steering.parent,rig.body,'GLB wheel pivot shares the body transform')
  }

  rig.position(
    {s:0,origin:0,offset:0,steer:0,bob:.12,nod:.08,roll:-.11},
    {x:0,h:0,yaw:0,pitch:0}
  )
  scene.updateMatrixWorld(true)
  for(const {steering} of rig.wheels){
    const corner=Object.keys(anchors).find(key=>Math.abs(anchors[key].x-steering.position.x)<1e-8&&
      Math.abs(anchors[key].z-steering.position.z)<1e-8)
    const expected=anchors[corner].clone()
    rig.body.localToWorld(expected)
    const actual=new Vector3().setFromMatrixPosition(steering.matrixWorld)
    assert.ok(actual.distanceTo(expected)<1e-8,'wheel and fender receive identical body motion')
  }
})
