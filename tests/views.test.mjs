import {test} from 'node:test'
import assert from 'node:assert/strict'
import {ViewBudget} from '../src/budget.js'
import {WaterView} from '../src/reflection-meter.js'

test('Driver mirrors, water and body reflections take turns at the lowest scale',()=>{
  const budget=new ViewBudget()
  budget.next(.5,0,true,true,true)
  const faces=new Set()
  for(let i=0;i<24;i++){
    const shot=budget.next(.5,0,false,false,true)
    assert.equal(shot.work,3)
    assert.equal(shot.mirror,!!(i%2))
    assert.notEqual(shot.wing,shot.mirror)
    assert.equal(Number(shot.mirror)+Number(shot.water)+Number(shot.face!==null),1)
    if(shot.face!==null)faces.add(shot.face)
  }
  assert.equal(faces.size,6)
})

test('A hidden inlet can reuse a mirror until the water reappears',()=>{
  const view=new WaterView()
  const reuse=(i,speed=18,cut=false)=>view.reuse(i,cut,speed,1/24)
  assert.equal(reuse(1),false)
  view.drawn=1
  for(let i=2;i<=8;i++){
    view.accept(i-1,0,512)
    assert.equal(reuse(i),true)
  }
  assert.equal(reuse(9),false)
  view.drawn=9
  view.accept(10,1,262)
  assert.equal(reuse(11),false)
  view.drawn=11
  view.accept(11,120,164)
  assert.equal(reuse(12),true)
  view.accept(12,1700,10)
  assert.equal(reuse(13),false)
})

test('Reflection feedback respects travel, cuts and late GPU completions',()=>{
  const view=new WaterView()
  view.drawn=7
  view.accept(8,1400,58)
  assert.ok(view.reuse(9,false,16,1/24))
  assert.ok(!view.reuse(9,false,32,1/24))
  assert.ok(!view.reuse(9,true,0,1/24))
  view.accept(8,0,512)
  assert.ok(!view.reuse(10,false,0,1/24))
  view.drawn=10
  view.accept(10,1033,35)
  view.accept(9,0,512)
  assert.equal(view.near,35)
  assert.ok(view.reuse(11,false,0,1/24))
  assert.ok(!view.reuse(15,false,0,1/24))
  assert.ok(!view.reuse(12,false,0,.13))
})

for(const scale of [1,.89,.68,.5])test('Reflections keep all six faces and both mirrors at '+scale+'×',()=>{
  const cost=new ViewBudget()
  let slots=new Set(),mirror=0,wing=0,water=0
  for(let j=0;j<73;j++){
    const plan=cost.next(scale,0,false,false,true)
    if(!j)assert.ok(plan.full)
    if(plan.face!==null)slots.add(plan.face)
    mirror+=+plan.mirror;wing+=+plan.wing;water+=+plan.water
    assert.ok(plan.wing||plan.mirror)
    if(j>0&&j%24===0){
      assert.equal(slots.size,6)
      slots.clear()
    }
  }
  assert.ok(mirror>=36&&wing>=24&&water>=18)
})

test('Screen cuts refresh reflected views even with a queue backlog',()=>{
  const cost=new ViewBudget()
  cost.next(1,0,false,true,true)
  for(let i=0;i<13;i++){
    cost.sample(83)
    const plan=cost.next(1,2,true,false,true)
    assert.ok(plan.work===3&&plan.mirror&&plan.wing&&plan.water)
  }
  const afterSeek=cost.next(.5,1,true,true,false)
  assert.ok(afterSeek.full&&afterSeek.water&&!afterSeek.mirror)
  for(let i=0;i<122;i++){
    cost.sample(14)
    cost.next(1,0,false,false,false)
  }
  assert.equal(cost.work,0)
})

test('A cut to the driver defers the next cube face without losing it',()=>{
  const b=new ViewBudget()
  b.next(1,0,true,true,false)
  assert.equal(b.next(1,0,false,false,false).face,0)
  const cut=b.next(1,0,true,false,true)
  assert.ok(cut.mirror&&cut.wing&&cut.water)
  assert.equal(cut.face,null)
  assert.equal(b.next(1,0,false,false,true).face,1)
})

test('Mirror detail stays current through changes in helper cadence',()=>{
  const b=new ViewBudget()
  let lastRear=-1,lastWing=-1
  for(let i=0;i<600;i++){
    const scale=[.5,.69,.89,1][(i*17+Math.floor(i/9))%4]
    const plan=b.next(scale,i%19===0?2:0,false,false,true)
    if(plan.mirror)lastRear=i
    if(plan.wing)lastWing=i
    assert.ok(plan.wing||plan.mirror)
    assert.ok(i-lastRear<3)
    assert.ok(i-lastWing<4)
  }
})

test('After the sampling floor the main lens recovers ahead of helper views',()=>{
  const b=new ViewBudget()
  b.next(1,0,true,true,false)
  b.next(.5,0,false,false,false)
  for(let i=0;i<40;i++){
    const shot=b.next(.6,0,false,false,true)
    assert.equal(shot.work,3)
    assert.equal(shot.detail,2)
  }
  assert.equal(b.next(.6,0,false,false,true).work,2)
  assert.equal(b.next(1,0,true,true,true).work,0)
})

test('Warmup runs and tiny isolated spikes leave the full lens available',()=>{
  const cost=new ViewBudget()
  for(let i=0;i<124;i++){
    const start=cost.next(1,0,false,false,false)
    cost.sample(i%40===11?48:20)
    assert.equal(start.work,0)
    if(i>0)assert.notEqual(start.face,null)
    assert.ok(!start.mirror)
  }
})

test('Backlogged reflection views leave the primary silhouettes stable',()=>{
  const cost=new ViewBudget()
  cost.next(1,0,true,true,true)
  for(let i=0;i<23;i++){
    cost.sample(62)
    const plan=cost.next(1,i%3,false,false,true)
    assert.ok(plan.work>=2)
    assert.equal(plan.detail,0)
  }
  assert.equal(cost.next(.6,0,false,false,false).detail,2)
  for(let i=0;i<39;i++)assert.equal(cost.next(.92,0,false,false,false).detail,2)
  assert.equal(cost.next(.92,0,false,false,false).detail,0)
  assert.equal(cost.next(.75,0,false,false,false).detail,1)
  assert.equal(cost.next(1,0,true,true,false).detail,0)
})
