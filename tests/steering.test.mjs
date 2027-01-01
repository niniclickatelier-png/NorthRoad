import test from 'node:test'
import assert from 'node:assert/strict'
import {Drive,STEP} from '../src/drive.js'
import {curvature,wheelAngle,wheelbase,steeringRatio,gripLimit} from '../src/steering.js'
import {LANE,LENGTH} from '../src/route.js'

test('The two front tyres turn about one point on the rear axle',()=>{
  for(const sign of [-1,1])for(const amount of [.03,.75,gripLimit]){
    const shaft=amount*sign
    const radius=1/curvature(shaft)
    const inner=wheelAngle(shaft,-sign*.687)
    const outer=wheelAngle(shaft,sign*.687)
    assert.ok(Math.abs(inner)>Math.abs(shaft/steeringRatio))
    assert.ok(Math.abs(outer)<Math.abs(shaft/steeringRatio))
    for(const x of [-.687,.687]){
      const centre=wheelbase/Math.tan(wheelAngle(shaft,x))-x
      assert.ok(Math.abs(centre-radius)<1e-9)
    }
  }
  assert.equal(wheelAngle(0,.687),0)
})

test('Tyre curvature drives world heading across bends, braking and countersteer',()=>{
  const drive=new Drive(23780),v=drive.state
  let lock=0
  for(let i=0;i<2880;i++){
    const before=drive.road.yaw+v.steer
    const steering=i<480?-.89:i<960?1:Math.sin(i*STEP*3)
    drive.tick(STEP,{steering,brake:+(i>980&&i<1640)})
    const rotation=drive.road.yaw+v.steer-before
    assert.ok(Math.abs(rotation-STEP*v.speed*curvature(v.wheel))<1e-11)
    assert.ok(Math.abs(v.wheel)<=gripLimit)
    lock=Math.max(lock,Math.abs(v.wheel))
  }
  assert.ok(lock>.95)
})

test('Steering at a standstill changes the rack without moving the car',()=>{
  const d=new Drive(13203),v=d.state
  d.pilot(false)
  for(let n=0;n<24*6;n++)d.tick(1/24,{brake:1})
  assert.equal(v.speed,0)
  const pose=()=>[v.s,v.offset,v.steer,v.travel]
  const stopped=pose()
  for(const steering of [-1,1]){
    for(let n=0;n<48;n++)d.tick(1/24,{brake:1,steering})
    assert.deepEqual(pose(),stopped)
    assert.ok(Math.abs(v.wheel+steering*gripLimit)<1e-6)
  }
})

test('The driver can unwind the rack before the hard road limit',()=>{
  for(const s of [305,12117,16200,17565,19425,26811]){
    const drive=new Drive(s),v=drive.state
    drive.pilot(false)
    v.speed=25
    let left=false,right=false
    for(let i=0;i<20/STEP;i++){
      const t=i*STEP
      drive.tick(STEP,{throttle:.73,steering:t<3?1:t<5?-1:t<13?Math.sin(t*4):-.6})
      assert.ok(Math.abs(v.offset)<2.399,`hard limit at ${v.s}`)
      left||=v.offset< -2.28
      right||=v.offset>2.28
    }
    assert.ok(left&&right)
  }
})

test('A chapter change preserves explicit manual control and its drivetrain',()=>{
  const drive=new Drive(8610)
  drive.pilot(false)
  for(let i=0;i<90;i++)drive.tick(1/24,{throttle:1,steering:.51})
  const v=drive.state,{speed,rpm}=v,gear=drive.gear
  v.open=true
  v.color=1
  drive.seek(LENGTH+12078)
  assert.ok(!v.assistance&&!v.cruise)
  assert.equal(v.speed,speed)
  assert.equal(v.rpm,rpm)
  assert.equal(drive.gear,gear)
  assert.equal(v.offset,LANE)
  assert.equal(v.wheel,0)
  assert.ok(v.open&&v.color===1)
  drive.pilot(true)
  drive.tick(.2,{steering:1})
  assert.ok(v.assistance&&!v.cruise)
  drive.seek(LENGTH+5400)
  assert.ok(v.cruise&&v.assistance)
})


test('Ackermann steering uses the imported vehicle wheelbase when supplied',()=>{
  const importedWheelbase=2.512325
  for(const sign of [-1,1])for(const amount of [.08,.7,gripLimit]){
    const shaft=sign*amount
    const radius=1/curvature(shaft,importedWheelbase)
    for(const x of [-.757942,.757942]){
      const angle=wheelAngle(shaft,x,importedWheelbase)
      const centre=importedWheelbase/Math.tan(angle)-x
      assert.ok(Math.abs(centre-radius)<1e-9)
    }
  }
})
