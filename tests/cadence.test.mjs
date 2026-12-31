import {test} from 'node:test'
import assert from 'node:assert/strict'
import {Cadence,DT,Adaptive,pixels,ExposureQueue} from '../src/cadence.js'
import {Drive} from '../src/drive.js'

test('120 Hz input pulses expose 24 equal 1/24 s frames per second',()=>{
  const drive=new Drive(),clock=new Cadence()
  const times=[]
  for(let n=0;n<=120*30;n++)clock.step(n*1000/120,drive,{},dt=>{
    assert.equal(dt,DT)
    times.push(drive.state.time)
  })
  assert.equal(times.length,30*24)
  assert.equal(clock.drops,0)
  assert.ok(Math.abs(clock.fps-24)<.01)
  assert.ok(times.every((t,i)=>Math.abs(t-(i+1)/24)<1e-8))
})
test('A 60 Hz monitor does not introduce alternating travel distances',()=>{
  const drive=new Drive(),clock=new Cadence()
  const times=[]
  for(let n=0;n<=600;n++)clock.step(n*1000/60,drive,{},()=>times.push(drive.state.time))
  assert.equal(times.length,240)
  assert.ok(times.every((t,i)=>Math.abs(t-(i+1)/24)<1e-8))
})
test('A display callback and a timer on one deadline cannot double advance the drive',()=>{
  const drive=new Drive(),clock=new Cadence(),frames=[]
  const wake=t=>clock.step(t,drive,{},dt=>frames.push(dt))
  assert.equal(clock.deadline,Infinity)
  const start=3130
  wake(start)
  for(let i=0;i<480;i++){
    const at=start+(i+1)*1000*DT
    assert.ok(Math.abs(clock.deadline-at)<1e-6)
    wake(at-9)
    assert.ok(Math.abs(clock.deadline-at)<1e-6)
    wake(at-.62)
    wake(at+.03)
    wake(at+1.45)
    assert.equal(frames.length,i+1)
  }
  assert.ok(frames.every(t=>t===DT))
  assert.equal(clock.drops,0)
  clock.reset()
  assert.equal(clock.deadline,Infinity)
  wake(start+432000)
  assert.equal(frames.length,480)
})

test('Adaptive reconstruction retains full display resolution and recovers slowly',()=>{
  const quality=pixels(1920,1080,1,'high')
  assert.deepEqual(quality,{width:1920,height:1080,scale:1})
  const low=pixels(1920,1080,1,'low')
  assert.ok(low.scale<.82&&low.width===1920&&low.height===1080)
  const a=new Adaptive(1)
  for(let i=0;i<300;i++)a.sample(42)
  assert.equal(a.scale,2/3)
  for(let i=0;i<54;i++)a.sample(17)
  assert.equal(a.scale,2/3)
  for(let i=0;i<400;i++)a.sample(22)
  assert.ok(a.scale>.999&&a.scale<=1)
})

test('Back-pressure is reported and input keeps advancing through a late submission',()=>{
  const d=new Drive(),c=new Cadence()
  let calls=0
  for(let n=0;n<=120;n++)c.step(n*1000/120,d,{},()=>++calls!==4)
  assert.equal(c.drops,1)
  assert.equal(calls,24)
  assert.ok(Math.abs(d.state.time-1)<.001)
  assert.ok(Math.abs(c.fps-23)<.02)
})

test('A two-frame backlog gets a short limit, with no false alarm at normal cadence',()=>{
  const q=new ExposureQueue()
  const a=q.submit(0),b=q.submit(42)
  assert.equal(q.age(83),0)
  assert.equal(q.full(83),false)
  assert.equal(q.age(98),0)
  assert.equal(q.age(115),115)
  assert.equal(q.full(115),false)
  assert.equal(q.age(160),160)
  assert.equal(q.full(160),true)
  a()
  assert.equal(q.full(170),false)
  const c=q.submit(172)
  assert.equal(q.full(180),true)
  c()
  assert.equal(q.length,1)
  b()
  assert.equal(q.length,0)
  q.submit(389)
  q.submit(430)
  assert.equal(q.full(471),false)
  assert.equal(q.age(471),0)
})
test('Pressure can reduce the next sample before a delayed timestamp arrives',()=>{
  const a=new Adaptive(.78)
  for(let i=0;i<12;i++)a.sample(26)
  assert.equal(a.relieve(119),.65)
  assert.equal(a.relieve(166),.52)
  assert.equal(a.relieve(180),undefined)
  for(let i=0;i<32;i++)a.sample(21)
  assert.equal(a.scale,.52)
  for(let i=0;i<420;i++)a.sample(17)
  assert.equal(a.scale,.78)
})

test('Confirmed pressure in the opening burst skips a transient intermediate size',()=>{
  const q=new ExposureQueue(),a=new Adaptive(1)
  const release=q.submit(0)
  assert.equal(q.age(40,32),0)
  assert.equal(a.scale,1)
  assert.equal(a.relieve(q.age(40,39),true),2/3)
  assert.equal(a.relieve(125,true),undefined)
  assert.equal(q.until,0)
  release()
  for(let i=0;i<360;i++)a.sample(20)
  assert.equal(a.scale,1)
})

test('An outstanding frame only triggers early relief with confirmed GPU pressure',()=>{
  const q=new ExposureQueue(),a=new Adaptive(1)
  const release=q.submit(5)
  assert.equal(q.age(40,57),0)
  assert.equal(q.age(46,37),0)
  assert.equal(q.age(46,39),41)
  assert.equal(q.age(57,34),0)
  assert.equal(q.age(57,35),52)
  assert.equal(q.age(147,null),0)
  assert.equal(a.relieve(q.age(57,35)),5/6)
  release()
  assert.equal(q.age(185,53),0)
  assert.equal(q.full(185),false)
  for(let i=0;i<310;i++)a.sample(21)
  assert.equal(a.scale,1)
})
