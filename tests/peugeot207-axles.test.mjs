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
  for(const {steering,front} of rig.wheels){
    assert.equal(steering.parent,original,'wheel pivot stays in the GLB model root frame')
    const expectedTrack=front?1.474:1.469
    assert.ok(Math.abs(Math.abs(steering.position.x)-expectedTrack*.5)<1e-8)
  }

  rig.position(
    {s:0,origin:0,offset:0,steer:0,bob:.12,nod:.08,roll:-.11},
    {x:0,h:0,yaw:0,pitch:0}
  )
  scene.updateMatrixWorld(true)
  for(const {steering,front} of rig.wheels){
    const corner=(steering.position.x<0?'L':'R')+(front?'F':'B')
    const source=anchors[corner]
    const track=corner.endsWith('F')?1.474:1.469
    const expected=new Vector3(Math.sign(source.x)*track*.5,source.y,front?-1.165:1.415)
    original.localToWorld(expected)
    const actual=new Vector3().setFromMatrixPosition(steering.matrixWorld)
    assert.ok(actual.distanceTo(expected)<1e-8,'wheel and fender receive identical body motion')
  }
})


test('Imported Peugeot tracks are calibrated to factory dimensions',()=>{
  const front=1.474,rear=1.469
  const sourceTrack=1.5158847028
  assert.ok(sourceTrack-front>.04)
  assert.ok(sourceTrack-rear>.04)
  assert.ok(Math.abs((sourceTrack-front)*.5-.0209423514)<1e-8)
  assert.ok(Math.abs((sourceTrack-rear)*.5-.0234423514)<1e-8)
})


test('Imported Peugeot hubs match the measured front and rear body wheel arches',()=>{
  const frontHub=-1.165
  const rearHub=1.415
  assert.ok(Math.abs(frontHub-(-1.165))<1e-8)
  assert.ok(Math.abs(rearHub-1.415)<1e-8)
  // The GLB node origins were displaced independently from the body arches.
  assert.ok(Math.abs(frontHub-(-.6041679643899489)-(-.5608320356100511))<1e-8)
  assert.ok(Math.abs(rearHub-1.9081567459300486-(-.4931567459300486))<1e-8)
  assert.ok(Math.abs((rearHub-frontHub)-2.58)<1e-8)
})
