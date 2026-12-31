import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {Drive,STEP} from '../src/drive.js'
import {Director} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {stance} from '../src/stance.js'
import {frame,LENGTH,LANE} from '../src/route.js'
import {Visits,sites,touchdown,arrival,departure} from '../src/encounters/visits.js'
import {create as kea} from '../src/encounters/kea.js'
import {assemble as flock} from '../src/encounters/flock.js'
import {flockParts} from '../src/encounters/flock-parts.js'
import {openTarga} from '../src/encounters/traveller.js'
import {foley} from '../src/encounters/foley.js'
import {deckCarrier} from '../src/deck.js'
import {Group,MeshStandardMaterial,PerspectiveCamera,Vector3} from 'three/webgpu'
import {vec3} from 'three/tsl'

const carrier=()=>deckCarrier({rail:new MeshStandardMaterial(),brass:new MeshStandardMaterial()})

function setup(s=6340,enabled=true,ready){
  const drive=new Drive(s)
  const v=drive.state
  v.visits=new Visits(s,enabled,ready)
  const tick=(seconds,input)=>{
    const count=Math.round(seconds/STEP)
    for(let i=0;i<count;i++)drive.step(input||{})
  }
  return {drive,v,visits:v.visits,tick}
}
function park(sim){
  sim.drive.pilot(false)
  Object.assign(sim.v,{speed:0,open:true})
  return sim
}
const braking={brake:1}
const first=sites(0)

function checkSurfaces(root){
  root.updateMatrixWorld(true)
  const checked=new Set()
  root.traverse(o=>{
    assert.ok(o.matrixWorld.elements.every(Number.isFinite))
    const g=o.geometry
    if(!g||checked.has(g))return
    checked.add(g)
    const count=g.attributes.position.count
    for(const [name,a] of Object.entries(g.attributes)){
      assert.equal(a.count,count,name+' covers every vertex')
      assert.ok(a.array.every(Number.isFinite))
    }
    assert.ok(g.index.array.every(i=>i<count))
  })
  assert.ok(checked.size)
}

test('The road has one quiet crossing and one greeting site per lap, away from tunnels and bridges',()=>{
  const crossings=new Set(),meetings=new Set()
  for(let i=0;i<40;i++){
    const {crossing,meeting}=sites(i)
    assert.deepEqual(sites(i),{crossing,meeting})
    assert.ok(i*LENGTH<crossing&&crossing+500<meeting&&meeting<(i+1)*LENGTH-500)
    for(const s of [crossing,meeting]){
      const r=frame(s)
      assert.ok(!r.bridge&&!r.lamps)
      const view=new Director().frame({s,offset:LANE,speed:18,steer:0,cruise:true,nod:0},0).shot
      assert.ok(view.cockpit||view.forward||view.back>0)
    }
    crossings.add(crossing-i*LENGTH)
    meetings.add(meeting-i*LENGTH)
  }
  assert.equal(crossings.size,2)
  assert.equal(meetings.size,3)
})

test('Nothing requests optional actors with the setting off or for a bare intro drive',()=>{
  const {drive,visits,tick,v}=setup(first.crossing-200,false,()=>assert.fail())
  const clean=new Drive(first.crossing-200)
  for(const s of [first.crossing-200,first.meeting-200]){
    for(const d of [clean,drive])d.seek(s)
    tick(22)
    for(let i=0;i<22/STEP;i++)clean.step({})
    const {visits:_,...actual}=v
    assert.deepEqual(actual,clean.state)
  }
  park({drive,v})
  tick(27,braking)
  assert.equal(visits.kea,null)
  visits.toggle(v.s)
  assert.equal(visits.parked,0)
})

test('An unloaded crossing never causes braking, even if the mesh arrives too late',()=>{
  const {visits,tick,v}=setup(first.crossing-138,true,()=>false)
  tick(4)
  assert.ok(first.crossing-v.s<81)
  visits.ready=()=>true
  tick(4)
  assert.ok(v.s>first.crossing)
  assert.equal(visits.flock,null)
  const jump=setup(first.crossing-87)
  jump.v.speed=27.5
  jump.tick(.01)
  assert.equal(jump.visits.flock,null)
})

test('An open-roof stop gets a visitor at 20 s. A blip alone sends it away, and closed cars and tunnels are quiet',()=>{
  for(const [s,open,expect] of [[6340,true,true],[6340,false,false],[12134,true,false]]){
    const {visits,v,tick}=park(setup(s))
    v.open=open
    tick(touchdown-arrival-.05,braking)
    assert.equal(visits.kea,null)
    tick(arrival+.05,braking)
    if(!expect){
      assert.equal(visits.kea,null)
      continue
    }
    assert.ok(Math.abs(visits.kea.age-arrival)<=STEP+.00001)
    tick(4,braking)
    assert.equal(visits.look,1)
    const cinema=new Director()
    assert.equal(cinema.frame(v,0).shot.rack,1)
    assert.ok(new Director(2).frame(v,0).shot.cockpit)
    assert.equal(new Director(1).frame(v,0).shot.rack,undefined)
    tick(STEP,{throttle:.3,brake:1})
    assert.equal(v.speed,0)
    assert.equal(visits.kea.leaving,visits.kea.age)
    tick(.5,braking)
    assert.ok(visits.look>0&&visits.look<1)
    tick(departure,braking)
    assert.equal(visits.kea,null)
    assert.equal(visits.look,0)
    assert.ok(visits.parked<1)
  }
})

test('Cinema stays on the first wingbeat, then eases back to Chase on a wide or tall display',()=>{
  const body=new Group()
  const bird=kea({auto:{deck:carrier()},light:{indirect:()=>vec3(1),dir:vec3(0,1,0)}})
  body.add(bird.group)
  for(const aspect of [16/9,390/844]){
    const {v,tick,visits}=park(setup())
    const cinema=new Director(),camera=new PerspectiveCamera(45,aspect,.05,41000)
    tick(touchdown+5.3,braking)
    const previous=camera.quaternion.clone()
    for(let i=0;i<=33;i++){
      const {shot}=cinema.frame(v,1/24,aspect)
      frameCar(camera,v,shot)
      if(i){
        const degrees=previous.angleTo(camera.quaternion)*180/Math.PI
        assert.ok(degrees<3,'camera turned '+degrees+' degrees in one exposure')
      }
      previous.copy(camera.quaternion)
      if(i<=8){
        const r=frame(v.s),plane=stance(r,v.offset,v.steer)
        body.position.set(r.x+v.offset,plane.base,(v.origin||0)-v.s)
        body.rotation.set(plane.pitch,plane.yaw,plane.bank,'YXZ')
        bird.pose(visits.kea)
        const breast=bird.group.localToWorld(new Vector3(0,.143,0)).project(camera)
        assert.ok(Math.abs(breast.x)<.25&&Math.abs(breast.y)<.25)
      }
      tick(1/24,{throttle:1})
    }
    assert.equal(visits.look,0)
    assert.equal(cinema.frame(v,0,aspect).shot.rack,undefined)
  }
})

test('Rolling away, closing the roof, switching off or seeking interrupts the arrival',()=>{
  for(const action of ['move','blip','close','toggle','seek']){
    const {visits,v,drive,tick}=park(setup())
    tick(19,braking)
    assert.equal(visits.kea.leaving,null)
    if(action==='move')v.speed=1
    if(action==='close')v.open=false
    if(action==='toggle')visits.toggle(v.s)
    if(action==='seek')drive.seek(1815)
    // When the bird leaves early the lens should start backing off.
    const look=visits.look
    tick(.27,action==='blip'?{throttle:.4,brake:1}:{})
    assert.ok(visits.look<=look)
    tick(departure)
    assert.equal(visits.kea,null)
    assert.equal(visits.look,0)
  }
})

test('Takeoff cancels a landing or strap cue without cutting the horn off',async()=>{
  for(const time of [18.6,21.54]){
    const {visits,v,tick}=park(setup())
    const cues=[],sound={nature:1,enabled:false,decode:async()=>({}),ctx:{
      createBufferSource(){
        const source={playbackRate:{},connect(){},start(now,from){this.from=from;cues.push(this)},stop(at){this.end=at}}
        return source
      },
      createGain(){return {connect(){},gain:{setValueAtTime(){},linearRampToValueAtTime(){}}}}
    }}
    const deck=foley(sound)
    v.open=true
    sound.enabled=true
    deck.update(v,0)
    await Promise.resolve()
    tick(time,braking)
    visits.honk(v)
    deck.update(v,time)
    tick(STEP,{throttle:1})
    deck.update(v,time+STEP)
    deck.update(v,time+STEP)
    assert.deepEqual(cues.map(q=>q.from),[0,time<20?.552:3.423,2.3])
    assert.ok(cues[1].end<time+.05)
    assert.equal(cues[0].end,undefined)
    assert.equal(cues[2].end,undefined)
  }
})

test('The bill tugs the visible cream case belt and restores every strap and normal exactly',()=>{
  const deck=carrier()
  const {x,y,z}=deck.userData.grip
  const {position:p,normal:n}=deck.children.find(o=>o.geometry?.userData.strap).geometry.attributes
  const grip=Array.from({length:p.count},(_,i)=>i).find(i=>
    Math.abs(p.getX(i)-x-.018)<1e-6&&Math.abs(p.getY(i)-y)<1e-6&&Math.abs(p.getZ(i)-z)<1e-6)
  assert.notEqual(grip,undefined)
  const before=p.array.slice(),normals=n.array.slice()
  const bird=kea({auto:{deck},light:{indirect:()=>vec3(1),dir:vec3(0,1,0)}})
  const head=bird.group.getObjectByName('Kea head')
  checkSurfaces(bird.group)
  const {v,visits,tick}=park(setup())
  v.open=true
  tick(touchdown,braking)
  for(const [i,t,amount] of [[0,1.67,.68],[1,3.15,1]]){
    tick(arrival+t-visits.kea.age,braking)
    assert.equal(visits.kea.tug,i)
    bird.pose(Object.freeze({...visits.kea}))
    const tip=head.localToWorld(new Vector3(-.093,-.044,0))
    const bite=new Vector3(x+.014,y,p.getZ(grip)+.0015).applyMatrix4(deck.matrix)
    assert.ok(tip.distanceTo(bite)<1e-6)
    assert.ok(Math.abs(p.getZ(grip)-before[3*grip+2]-.022*amount)<1e-6)
    const rail=new Vector3(...deck.userData.rail).applyMatrix4(deck.matrix)
    assert.ok(rail.y>.78-.01&&rail.z>1.95)
    rail.y+=.0095
    assert.ok(bird.group.position.distanceTo(rail)<1e-6)
    for(let j=0;j<p.count;j++){
      // The opposite belt, top, buckle and bottom return stay put.
      if(p.getX(j)<.19||p.getY(j)>.13||p.getY(j)<.01||p.getZ(j)<.18)
        assert.equal(p.getZ(j),before[3*j+2])
    }
    assert.notDeepEqual(n.array,normals)
    bird.rest()
    assert.deepEqual(p.array,before)
    assert.deepEqual(n.array,normals)
  }
})

test('The crossing always clears safely, including full throttle and a honk, and never steals the cruise switch',()=>{
  for(const lap of [0,1]){
    for(const manual of [false,true]){
      const s=sites(lap).crossing
      const {visits,v,drive}=setup(s-130)
      if(manual){drive.pilot(false);v.speed=27.75}
      let flock,closest=Infinity,stopped=false
      for(let i=0;i<32/STEP;i++){
        drive.step(manual?{throttle:1}:{})
        if(visits.flock?.yielding){
          flock=visits.flock
          if(flock.elapsed>=6&&!flock.watched)visits.honk(v)
          closest=Math.min(closest,s-v.s)
          if(!stopped&&v.speed===0){
            stopped=true
            // When the manual gearbox is installed, the driver still
            // has to choose a starting gear before moving off.
            if(manual)drive.select?.(1)
          }
        }
      }
      assert.ok(flock?.watched&&stopped&&closest>8)
      assert.ok(flock.sheep.every(sheep=>sheep.x< -4.5))
      assert.equal(visits.flock,null)
      assert.ok(v.s>s+50&&v.speed>7)
      assert.equal(v.cruise,!manual)
      assert.equal(v.assistance,!manual)
    }
  }
})

test('The flock transfers its indexed meshes and culling bounds once, sharing the leg shapes',()=>{
  const {parts,transfer}=flockParts()
  const received=structuredClone(parts,{transfer})
  assert.ok(transfer.length>0&&transfer.every(buffer=>buffer.byteLength===0))
  const animals=flock(received)
  const distinct=new Set()
  let triangles=0
  animals.group.traverse(object=>{
    if(!object.isMesh||!object.castShadow)return
    const g=object.geometry
    assert.ok(g.boundingSphere?.radius>0)
    const sphere=g.boundingSphere.clone()
    g.computeBoundingSphere()
    assert.ok(sphere.equals(g.boundingSphere))
    distinct.add(g)
    triangles+=g.index.count/3
  })
  assert.equal(distinct.size,27)
  assert.equal(triangles,114564)
  assert.ok([...distinct].some(g=>g.attributes.position.array===received.sheep[0].body.arrays[0]))
})

test('The facing ewe sights the driver from either side of the centre stripe and all five contact patches are valid',()=>{
  const animals=flock(flockParts().parts)
  for(const lap of [0,1]){
    const {v,tick,visits}=setup(sites(lap).crossing-127)
    tick(11.3)
    visits.honk(v)
    tick(1)
    const group=visits.flock
    const face=animals.group.children[group.sheep.indexOf(group.watched)].getObjectByName('Ewe head')
    const r=frame(v.s)
    v.origin=Math.floor(v.s/100)*100
    for(const offset of [-2.4,2.4]){
      v.offset=offset
      animals.pose(group,v)
      checkSurfaces(animals.group)
      const eye=new Vector3(r.x+offset,r.h+1.087,v.origin-v.s)
      const toCar=eye.sub(face.getWorldPosition(new Vector3())).normalize()
      const gaze=new Vector3(-1,0,0).transformDirection(face.matrixWorld)
      assert.ok(gaze.dot(toCar)>.97)
    }
  }
})

test('One sheep looks straight at the car for two seconds. Honking again cannot keep it there',()=>{
  const {visits,v,tick}=setup(first.crossing-127)
  tick(11.3)
  const group=visits.flock
  assert.ok(group.walking)
  assert.equal(visits.honk(v),true)
  assert.equal(visits.honk(v),false)
  tick(.5)
  const watching=group.watched
  const x=watching.x
  assert.equal(watching.look,1)
  const others=group.sheep.filter(q=>q!==watching)
  const [a,b]=others.map(q=>q.x)
  tick(1)
  assert.equal(visits.honk(v),true)
  tick(.97)
  assert.equal(watching.look,1)
  assert.equal(watching.x,x)
  assert.ok(others[0].x<a-1.9&&others[1].x<b-1.9)
  assert.equal(others[0].look+others[1].look,0)
  tick(1.1)
  assert.equal(watching.look,0)
  assert.ok(watching.x<x-.5)
  assert.equal(group.watched,watching)
  tick(4.5)
  assert.equal(group.yielding,false)
})

test('The oncoming Targa leaves the roof and the waving arm clear of glass',()=>{
  const data=readFileSync(new URL('../src/intro/touring.bin',import.meta.url))
  const parts=openTarga(data.buffer.slice(data.byteOffset,data.byteOffset+data.length))
  assert.ok(!parts.some(p=>p.name==='top'))
  const g=parts.find(p=>p.name==='windows').geometry
  const {position:p}=g.attributes
  let opposite=0,opening=0
  for(const i of g.index.array){
    if(p.getZ(i)<.13||p.getZ(i)>.48||p.getY(i)<.87||p.getY(i)>1.116)continue
    if(p.getX(i)<-.6)opening++
    if(p.getX(i)>.6)opposite++
  }
  assert.ok(opposite>0)
  assert.equal(opening,0)
})

test('A greeting gets a double dip and a wave at close range, even after a very early flash and a stop',()=>{
  for(const stop of [false,true]){
    const {visits,v,drive,tick}=setup(first.meeting-100)
    tick(.22)
    const other=visits.other
    assert.ok(other.gap>150)
    assert.ok(visits.flash(v))
    assert.ok(!visits.flash(v))
    tick(.27)
    assert.equal(other.beam,1)
    assert.equal(visits.beam,1)
    assert.equal(other.wave,0)
    const at=other.reply
    let flashed=false,waved=false
    for(let i=0;i<25/STEP;i++){
      visits.observe(STEP,true)
      drive.step(stop?braking:{})
      if(other.gap<31&&other.gap>18&&other.beam>.8)flashed=true
      if(other.gap<13&&other.gap>4&&other.wave>.99)waved=true
    }
    assert.equal(other.reply,at)
    assert.ok(waved&&flashed)
    assert.equal(visits.missed,-Infinity)
    assert.equal(visits.other,null)
    assert.equal(visits.left,-2.4)
  }
})

test('A missed wave requires a visible approach. Seeking and switching encounters off clear it',()=>{
  for(const seen of [true,false]){
    const {drive,visits,v}=setup(first.meeting-100)
    for(let i=0;i<24*7;i++){
      drive.tick(1/24)
      visits.observe(1/24,seen)
    }
    assert.equal(Number.isFinite(visits.missed),seen)
    assert.equal(visits.other.reply,null)
    visits.flash(v)
    assert.equal(visits.other.reply,null)
    if(seen)drive.seek(330)
    else visits.toggle(v.s)
    assert.equal(visits.missed,-Infinity)
    assert.equal(visits.other,null)
    assert.equal(visits.flashed,-Infinity)
  }
})

test('The approaching 911 leaves both mirrors room on traverses even when steering towards it',()=>{
  const {cos,sin,abs,min}=Math
  for(const lap of [0,1,3,5]){
    const {drive,visits,v}=setup(sites(lap).meeting-102)
    drive.pilot(false)
    v.speed=27.75
    let nearest=Infinity
    for(let i=0;i<11/STEP;i++){
      drive.step(visits.other?{steering:-1,throttle:1}:{})
      const other=visits.other
      if(!other)continue
      const r=frame(v.s),angle=r.yaw+v.steer
      const dx=frame(other.s).x+other.offset-r.x-v.offset
      const side=dx*cos(angle)+other.gap*sin(angle)
      const gap=dx*sin(angle)-other.gap*cos(angle)
      if(abs(gap)<1.25)nearest=min(nearest,-side-1.9)
    }
    assert.ok(Number.isFinite(nearest)&&nearest>.26,'clearance '+nearest)
    assert.equal(visits.left,-2.4)
  }
})

test('Identical steering and signal timing are independent of the display cadence',()=>{
  const result=hz=>{
    const {drive,v,visits}=setup(first.crossing-127)
    for(let i=0;i<16*hz;i++){
      if(i===11*hz)visits.honk(v)
      drive.tick(1/hz)
    }
    return {...v,visits:{...visits,ready:null}}
  }
  assert.deepEqual(result(60),result(24))
})
