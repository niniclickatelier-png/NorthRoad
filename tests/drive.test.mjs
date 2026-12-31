import test from 'node:test'
import assert from 'node:assert/strict'
import {Drive,IDLE_RETURN,STEP} from '../src/drive.js'
import {TILE,LENGTH,LANE,frame,route,chapters,section,chapterAt} from '../src/route.js'
import {Director,lenses} from '../src/director.js'
import {makeTile} from '../src/tiles.js'

function seconds(d,t,input,rate=24) {
  for(let i=0;i<Math.round(t*rate);i++)d.tick(1/rate,input)
}
test('Physics is independent of presentation cadence',()=>{
  const cars=[24,30,60,120,240].map(rate=>{
    const drive=new Drive()
    seconds(drive,3,{steering:.4,throttle:.6},rate)
    seconds(drive,1,{steering:-.9,brake:.93},rate)
    seconds(drive,10,{},rate)
    return drive.state
  })
  for(const c of cars)assert.deepEqual(c,cars[0])
  assert.equal(STEP,1/240)
})
test('Hands-on overrides and releases back into scenic cruise',()=>{
  const car=new Drive()
  const v=car.state
  assert.equal(v.offset,LANE)
  seconds(car,1.5,{steering:-1,throttle:1})
  assert.equal(v.cruise,false)
  assert.ok(v.offset<-.75&&v.speed>20&&v.speed<22)
  seconds(car,IDLE_RETURN-.25)
  assert.equal(v.cruise,false)
  seconds(car,7)
  assert.equal(v.cruise,true)
  assert.ok(Math.abs(v.offset-LANE)<.135)
  assert.ok(Math.abs(v.speed-18)<.06)
  car.pilot(false)
  seconds(car,6,{steering:-1,brake:1})
  assert.ok(v.offset>=-2.4&&v.speed===0)
  const stop=v.s
  seconds(car,4)
  assert.ok(!v.cruise&&v.s===stop)
  car.pilot(true)
  seconds(car,12)
  assert.ok(v.cruise&&v.s>stop+112&&v.speed>17)
})
test('The first 30 minutes, repeat joins and all five chapters',()=>{
  const car=new Drive(),v=car.state
  const director=new Director(),seen=new Set()
  for(let i=0;i<24*1840;i++){
    car.tick(1/24)
    assert.ok(v.offset>1.3&&v.offset<1.9)
    assert.ok(v.speed>15&&v.speed<25)
    assert.ok(Math.abs(v.bob)<.022&&Math.abs(v.nod)<.06&&Math.abs(v.roll)<.035)
    if(i%6===0){
      const {id,shot}=director.frame(v,1/4)
      assert.ok(shot.cockpit||shot.forward||shot.height>.54)
      seen.add(id)
    }
  }
  assert.ok(seen.size>=10)
  assert.equal(chapterAt(v.s),0)
  assert.ok(Math.abs(v.s-1840*18)<52,v.s)
  for(const {start} of chapters){
    car.seek(start+LENGTH)
    assert.equal(chapterAt(car.state.s),chapterAt(start))
  }
  assert.ok(Math.abs(route(5500).x-route(5500+LENGTH).x)>1)
  for(let j=0;j<20;j++){
    const a=frame(j*LENGTH-.001),b=frame(j*LENGTH+.001)
    for(const k of ['x','h','yaw','pitch'])assert.ok(Math.abs(a[k]-b[k])<.00025)
  }
})
test('Driver, bonnet and external rigs remain finite at the portals and on mobile',()=>{
  const car=new Drive(),director=new Director()
  for(const s of [0,6111,12151,17733,26911,32461])for(let j=0;j<lenses.length;j++){
    car.seek(s)
    director.set(j)
    const {cut,shot}=director.frame(car.state,.04,.475)
    assert.ok(cut&&shot.fov<=86)
    assert.ok(Object.values(shot).every(x=>typeof x==='boolean'||Number.isFinite(x)))
    assert.ok(!director.frame(car.state,.04,.475).cut)
  }
})
test('Generated road and cliff strips share exact boundary samples',()=>{
  for (const idx of [0,37,101,LENGTH/TILE-1]){
    const one=makeTile(idx),two=makeTile(idx+1)
    for(const key of ['road','ground']){
      const {p,idx:indices}=one[key]
      assert.ok(p.length/3<65536)
      assert.ok(indices.every(n=>n<p.length/3))
      const z=p.at(-1)
      const end=p.findIndex((n,i)=>i%3===2&&n===z)-2
      assert.deepEqual(p.slice(end),two[key].p.slice(0,p.length-end))
    }
  }
  for(let s=0;s<LENGTH;s+=7){
    const r=route(s)
    if(r.bridge<.008)assert.ok(section(r,3.4).y<=r.h+.05)
  }
})

import {tunnels,crossings,cataracts,originAt} from '../src/route.js'
import {basinData,lakes} from '../src/basin.js'
test('Every repeat aligns with the tunnels, bridges and lip of each fall',()=>{
  const fixed=[
    ...tunnels,
    ...crossings.map(r=>[r.from,r.to]),
    ...cataracts.map(r=>[r.s-85,r.s+85])
  ]
  for(let lap=1;lap<=12;lap++){
    for(const [a,b] of fixed)for(let s=a-10;s<b+10;s+=5){
      const base=frame(s),visit=frame(s+lap*LENGTH)
      for(const k of ['x','h','yaw','pitch'])assert.equal(visit[k],base[k])
    }
  }
})
test('Shore patches follow the route and use a bounded local datum',()=>{
  for(const [index,[start,,side]] of lakes.entries()){
    for(const lap of [-1,0,1,52]){
      const {p,depth}=basinData(index,lap)
      assert.ok(p.every(Number.isFinite)&&depth.every(Number.isFinite))
      assert.ok(p.every(n=>Math.abs(n)<35000))
      if(!side)continue
      const r=route(start+lap*LENGTH)
      assert.ok(Math.abs(p[0]-r.x)<.001)
      assert.equal(p[2],-start)
    }
  }
})
test('Local tile geometry keeps millimetres even after a long drive',()=>{
  for(const id of [0,5,35,132,59120]){
    const tile=makeTile(id,true)
    const origin=originAt(id*TILE)
    assert.ok(Math.abs(tile.base-origin)<=900)
    for(const buffer of [tile.road.p,tile.ground.p]){
      for(let j=2;j<buffer.length;j+=3)assert.ok(Math.abs(buffer[j])<=TILE)
    }
  }
})
