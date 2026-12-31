import test from 'node:test'
import assert from 'node:assert/strict'
import {Euler,PerspectiveCamera,Vector3} from 'three/webgpu'
import {Drive,STEP} from '../src/drive.js'
import {Director} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {stance} from '../src/stance.js'
import {drivetrain,gate,ratios,redline,shaftRPM,speedLimit,warm} from '../src/gearbox.js'
import {knobPosition,pivot,length,radius} from '../src/selector.js'

function run(d,seconds,input,rate=24){
  const samples=[]
  for(let i=0;i<Math.round(seconds*rate);i++)samples.push({...d.tick(1/rate,input)})
  return samples
}
function manual(speed,gear){
  const d=new Drive()
  d.pilot(false)
  Object.assign(d.state,drivetrain(speed,gear),{speed})
  return d
}
const full={throttle:1}

test('An explicit ignition cranks, catches, settles at idle and never races on an assisted launch',()=>{
  const d=new Drive()
  assert.equal(d.state.ignition,warm)
  d.ignite()
  assert.equal(d.state.rpm,0)
  const cold=run(d,4.5)
  assert.ok(cold.every(v=>v.speed===0&&v.gear===0))
  assert.ok(cold[11].rpm>155&&cold[11].rpm<280)
  assert.ok(cold[52].rpm>1900)
  assert.ok(Math.abs(cold.at(-1).rpm-900)<45)
  assert.ok(cold.some(v=>Math.abs(v.tremor)>.65))
  d.ignite()
  const launch=run(d,6.5,full)
  assert.ok(launch.every(v=>v.rpm<2250))
  assert.ok(launch.at(-1).speed>2&&d.gear===1)
  assert.deepEqual([...new Set(run(d,17,full).map(v=>v.gear).filter(Boolean))],[1,2,3,4,5])
  assert.ok(d.state.speed>speedLimit-.2&&Math.abs(d.state.accel)<.09&&d.state.load<.5)
})

test('The 902/16 has five distinct ratios, a dog-leg first and a shared neutral rail',()=>{
  assert.deepEqual(ratios,[0,34/11,32/18,28/23,25/26,23/29])
  assert.ok(Math.abs(shaftRPM(4,18)-2544)<2)
  const slots=ratios.map((_,gear)=>knobPosition({gear},new Vector3()))
  const [neutral,one,two,three,four,five]=slots
  assert.ok(one.x<two.x&&two.x===three.x&&three.x<four.x&&four.x===five.x)
  assert.ok(one.z===three.z&&one.z===five.z&&one.z>neutral.z)
  assert.ok(two.z===four.z&&two.z<neutral.z)
  for(let from=0;from<=5;from++)for(let to=0;to<=5;to++){
    if(from===to)continue
    for(let i=0;i<=100;i++){
      const shift=i/100
      const ball=knobPosition({shift,shiftFrom:from,shiftTo:to,gear:to},new Vector3())
      assert.ok(Math.abs(ball.distanceTo(pivot)-length)<1e-8)
      if(shift<=gate.grip)assert.ok(ball.distanceTo(slots[from])<1e-8)
      if(shift>=gate.in)assert.ok(ball.distanceTo(slots[to])<1e-8)
      if(slots[from].x!==slots[to].x&&shift>=gate.out&&shift<=gate.across)
        assert.equal(ball.z,neutral.z)
    }
  }
})

test('The driver unloads, clears the gate, selects the next ratio and re-engages under load',()=>{
  const d=manual(5,1)
  run(d,1,full)
  const v=d.state
  assert.ok(v.load>.9&&v.nod>.01)
  assert.ok(d.shift(1))
  assert.ok(!d.shift(1)&&!d.shift(-1))
  const change=run(d,1,full,120)
  const neutral=change.filter(v=>v.shift>=gate.out&&v.shift<gate.in)
  assert.ok(neutral.length>18)
  assert.ok(neutral.every(v=>!v.gear&&!v.clutch&&v.load<.06&&v.accel<.2))
  assert.ok(change.some(v=>v.kick<-.09)&&change.some(v=>v.kick>.12))
  assert.ok(change.every(v=>Math.abs(v.surge)<.009&&Math.abs(v.nod)<.025))
  assert.equal(v.gear,2)
  assert.ok(v.clutch===1&&v.rpm<v.shiftRPM*.8&&v.load>.8)
  const held=run(d,12,full)
  assert.ok(held.every(v=>v.gear===2&&v.rpm<=redline&&shaftRPM(2,v.speed)<redline))
  run(d,1)
  assert.ok(v.overrun>.9&&v.accel<0&&v.nod<0)
})

test('The entire knob remains in the driver frame, including fifth on narrow phones',()=>{
  const d=new Drive(),v=d.state,r=d.road,dir=new Director(2)
  const plane=stance(r,v.offset,v.steer)
  const rotation=new Euler(plane.pitch,plane.yaw,plane.bank,'YXZ')
  const body=new Vector3(r.x+v.offset,plane.base,-v.s)
  for(const aspect of [.42,390/844,9/16,.75,1,4/3,1.5,16/9,21/9]){
    const camera=new PerspectiveCamera(60,aspect)
    const {shot}=dir.frame(v,0,aspect)
    frameCar(camera,v,shot)
    for(let gear=0;gear<=5;gear++){
      const ball=knobPosition({gear},new Vector3()).applyEuler(rotation).add(body)
      camera.worldToLocal(ball)
      for(const [x,y] of [[radius,0],[-radius,0],[0,radius],[0,-radius]]){
        const p=new Vector3(x,y,0).add(ball).applyMatrix4(camera.projectionMatrix)
        assert.ok(Math.max(Math.abs(p.x),Math.abs(p.y))<1,`gear ${gear}, aspect ${aspect}`)
      }
    }
  }
})

test('Manual downshifts reject an impending over-rev, and blip before engagement',()=>{
  for(const [speed,n] of [[12.5,2],[19,2],[22,3],[26,3]]){
    const d=manual(speed,n)
    assert.equal(d.shift(-1),false)
    assert.ok(d.state.shift===1&&d.gear===n)
  }
  const d=manual(9,2)
  assert.ok(d.shift(-1))
  const frames=run(d,1.25)
  assert.ok(frames.some(v=>!v.gear&&v.blip>.7&&v.load>.4&&v.clutch===0))
  assert.ok(frames.some(v=>v.rpm>shaftRPM(1,v.speed)&&!v.clutch))
  assert.equal(d.gear,1)
  assert.ok(Math.abs(d.state.rpm-shaftRPM(1,d.state.speed))<35)
  assert.ok(d.state.overrun>.8)
  assert.ok(!manual(12,5).shift(1)&&!manual(0,0).shift(-1))
  const coasting=manual(24,0)
  assert.ok(coasting.shift(1))
  assert.equal(coasting.state.shiftTo,3)
})

test('Holding the pedal unloads the drivetrain, including during an automatic clutch cycle',()=>{
  const d=manual(14,3),v=d.state
  run(d,1,{throttle:.84,clutch:1})
  assert.ok(v.rpm>4550&&v.load<.4&&v.clutch<.001&&v.speed<14)
  assert.ok(d.shift(1))
  assert.ok(run(d,1.25,{clutch:1}).every(v=>v.clutch<.001&&Math.abs(v.kick)<.001))
  const bite=run(d,.5)
  assert.ok(bite.some(v=>v.kick>.12)&&v.clutch>.99)
  const stopped=manual(0,5)
  run(stopped,4,full)
  assert.equal(stopped.state.speed,0)
  assert.equal(stopped.state.clutch,0)
})

test('Direct selection can skip slots, coast in neutral and match the shaft on the way back in',()=>{
  const d=new Drive(),v=d.state
  assert.ok(!d.select(1)&&v.assistance) // First would over-rev.
  for(const n of [-1,6,.5,NaN])assert.equal(d.select(n),false)
  assert.ok(d.select(4)&&!v.assistance&&v.shift===1)
  assert.ok(d.select(2)&&!d.select(3))
  const skip=run(d,1.1)
  assert.deepEqual([...new Set(skip.map(v=>v.gear))],[4,0,2])
  assert.ok(skip.some(v=>v.blip>.7&&v.clutch===0))
  assert.ok(d.select(0))
  run(d,2)
  assert.ok(!v.gear&&v.rpm<970&&v.speed>15)
  assert.ok(!d.select(1))
  assert.ok(d.select(3))
  const back=run(d,1.1)
  assert.ok(back.some(v=>v.blip>.7&&!v.clutch))
  assert.ok(v.gear===3&&v.clutch===1)
})

test('Manual takeover during a nudge and a seek across neutral preserve the selected gear',()=>{
  const d=new Drive(),v=d.state
  run(d,.5,full)
  assert.ok(!v.cruise&&v.assistance)
  d.pilot()
  assert.ok(!v.assistance&&d.shift(-1))
  run(d,.5)
  assert.equal(v.gear,0)
  const {speed,rpm,shiftId}=v
  d.seek(6111)
  assert.equal(v.gear,3)
  assert.ok(!v.assistance&&v.speed===speed&&v.rpm===rpm&&v.shift===1&&v.shiftId===shiftId)
  run(d,3)
  assert.ok(!v.cruise&&v.gear===3)
  d.pilot()
  assert.ok(v.cruise&&v.assistance)
})

test('Mount motion respects the vibration setting without changing traction or frame cadence',()=>{
  const drive=(rate,shake)=>{
    const d=new Drive()
    d.ignite()
    d.state.shake=shake
    return run(d,16,full,rate)
  }
  const film=drive(24,1),quiet=drive(24,0)
  assert.deepEqual(film.at(-1),drive(1/STEP,1).at(-1))
  assert.ok(film.some(v=>v.kick>.15&&v.surge>.001))
  for(const [i,v] of quiet.entries()){
    assert.ok(!v.kick&&!v.surge&&!v.tremor)
    for(const key of ['s','speed','rpm','gear','shift','clutch','load'])assert.equal(v[key],film[i][key])
  }
})
