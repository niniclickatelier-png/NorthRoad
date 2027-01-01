import test from 'node:test'
import assert from 'node:assert/strict'
import {Vector3} from 'three/webgpu'
import {axleGeometry} from '../src/stance.js'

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
  assert.ok(Math.abs(geometry.longitudinalExtent-1.9081567459)<1e-8)
})

test('Imported axle geometry rejects incomplete or overlapping wheel anchors',()=>{
  assert.throws(()=>axleGeometry({}),/Missing or invalid/)
  const invalid={
    LF:new Vector3(-.7,.32,-1),RF:new Vector3(.7,.32,-1),
    LB:new Vector3(-.7,.32,-1),RB:new Vector3(.7,.32,-1)
  }
  assert.throws(()=>axleGeometry(invalid),/Invalid imported vehicle axle geometry/)
})
