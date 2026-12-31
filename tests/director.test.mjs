import test from 'node:test'
import assert from 'node:assert/strict'
import {Director,lenses} from '../src/director.js'
import {initial,Drive} from '../src/drive.js'
import {crossings,tunnels,cataracts,LENGTH,route,section,frame} from '../src/route.js'
import {frameCar} from '../src/lens.js'
import {PerspectiveCamera,Vector3} from 'three/webgpu'

test('The opening take holds the central summit and rear tyre contact through the cut',()=>{
  const d=new Director(),drive=new Drive()
  const lens=new PerspectiveCamera(31,16/9,.059,41000)
  const point=new Vector3()
  for(let i=0;i<576;i++){
    const state=drive.state
    const {shot}=d.frame(state,1/24)
    frameCar(lens,state,shot)
    const y=point.set(-84,2877,-11306).project(lens).y
    assert.ok(y>.4&&y<.91,`summit at ${state.s}`)
    const road=frame(state.s-1.12)
    for(const side of [-.68,.68]){
      const rear=point.set(road.x+state.offset+side,road.h,1.12-state.s).project(lens)
      assert.ok(rear.y>-.89,`wheel at ${state.s}`)
    }
    drive.tick(1/24)
  }
})

test('Hold one setup across each bridge, fall and tunnel on every traverse',()=>{
  const dir=new Director()
  for(let lap=0;lap<6;lap++){
    const span=(a,b,check)=>{
      dir.reset()
      for(let s=a;s<=b;s+=3){
        const {cut,shot}=dir.frame(initial(s+lap*LENGTH),1/6)
        assert.equal(cut,s===a,'unexpected cut at '+s)
        check(shot)
      }
    }
    for(const c of crossings)span(c.from-38,c.to+32,shot=>assert.ok(shot.boom&&shot.height>=4))
    for(const c of cataracts)span(c.s-112,c.s+33,shot=>assert.ok(shot.aim<0&&shot.fov>=44))
    for(const [a,b] of tunnels)span(a-66,b+47,shot=>assert.ok(shot.cockpit||shot.height<3.1))
  }
})

test('A full take fits the car and clears the road surface',()=>{
  const dir=new Director(),camera=new PerspectiveCamera()
  const p=new Vector3()
  for(const aspect of [16/9,.51]){
    camera.aspect=aspect
    for(let lap=0;lap<4;lap++){
      let at=0
      dir.reset()
      for(let d=0;d<LENGTH;d+=4){
        const s=d+lap*LENGTH
        const v=initial(s)
        const {cut,shot}=dir.frame(v,4/18,aspect)
        if(cut){
          assert.ok(d===0||d-at>=135,'short cut at '+s)
          at=d
        }
        if(shot.cockpit||shot.forward)continue
        frameCar(camera,v,shot)
        const r=route(s)
        const {x,y,z}=camera.position,road=route(-z)
        const clearance=y-Math.max(road.h,section(road,x-road.x).y)
        assert.ok(clearance>.6,'clearance '+clearance+' at '+s)
        // Test the axle and luggage line at the centre of the vehicle.
        for(const h of [.31,1.62]){
          p.set(r.x+v.offset,r.h+h,-s).project(camera)
          assert.ok(Math.abs(p.y)<1&&Math.abs(p.x)<1,'framing at '+s)
        }
      }
    }
  }
})

test('Camera stepping visits each usable framing once and follows the current manual view',()=>{
  for(let mode=0;mode<lenses.length;mode++){
    const v=initial(28950),dir=new Director(mode)
    assert.equal(dir.active(v),mode)
    assert.equal(dir.next(v),(mode+1)%lenses.length)
    v.cruise=false
    const active=mode===0||mode===5?1:mode
    assert.equal(dir.active(v),active)
    assert.equal(dir.mode,mode)
    const visited=[]
    for(let j=0;j<5;j++){
      dir.set(dir.next(v))
      visited.push(dir.active(v))
    }
    assert.deepEqual(visited.toSorted(),[1,2,3,4,6])
    assert.equal(dir.active(v),active)
  }
})

test('Taking the wheel overrides automatic motion and portrait views',()=>{
  for(const mode of [0,5]){
    const dir=new Director(mode),v=initial(8233)
    assert.ok(dir.frame(v,0).cut)
    v.cruise=false
    assert.equal(dir.frame(v,1/24).id,'Hands')
    v.s=13155
    assert.equal(dir.frame(v,1/24).cut,false)
    v.cruise=true
    assert.ok(dir.frame(v,1/24).cut)
  }
})

const outline=[]
for(const sign of [-1,1]){
  // Outermost edge points in vehicle space, including the corners of
  // both cases and the tyre contact patches on each side of the Targa.
  for(const z of [-1,1])outline.push(
    [sign*.785,-.004,z*1.134],[sign*.785,.32,z*1.44],
    [sign*(z<0?.329:.423),z<0?.367:.441,z<0?-2.032:2.131],[sign*.764,.421,z*1.959],
    [sign*.46,1.544,.3+z*.31],[sign*.405,1.723,.312+z*.271])
}

test('Moving parallel to the car keeps tyres, bumper ends and both cases in shot',()=>{
  const cam=new PerspectiveCamera(),p=new Vector3(),euler=cam.rotation.clone()
  let count=0
  for(const aspect of [16/9,1.52,4/3,1,.5625,.49]){
    cam.aspect=aspect
    for(const offset of [-2.4,-1.63,0,1.63,2.4]){
      const dir=new Director()
      for(const [from,to] of [[1026,1170],[3300,3470],[6480,6730],[19430,19620],[26400,26610]]){
        for(let s=from;s<to;s+=6){
          const state=initial(s),r=frame(s)
          state.offset=offset
          const {shot}=dir.frame(state,6/18,aspect)
          assert.ok(shot.tracking)
          frameCar(cam,state,shot)
          euler.set(r.pitch,r.yaw,0,'YXZ')
          for(const corner of outline){
            p.fromArray(corner).applyEuler(euler)
            p.x+=r.x+offset;p.y+=r.h+.061-Math.abs(offset)*.012;p.z-=s
            p.project(cam)
            assert.ok(p.z<1&&Math.max(Math.abs(p.x),Math.abs(p.y))<.95,'tracking at '+[s,offset,aspect,p.x,p.y])
            count++
          }
        }
      }
    }
  }
  assert.ok(count>30000)
})

test('Only an imminent automatic change of vehicle visibility needs a second lens on arrival',()=>{
  for(const [s,kind] of [[0,'none'],[431,'driver'],[718,'outside'],[720,'none'],[1024,'none'],[1625,'outside'],[LENGTH-1,'outside']]){
    const d=new Director(),v=initial(s)
    const current=d.frame(v,0).id
    const shot=d.imminent(v,16/9)
    assert.equal(!shot?'none':shot.cockpit?'driver':'outside',kind,s+' m')
    assert.equal(d.previous,current)
    assert.equal(v.s,s)
    assert.equal(d.frame(v,1/24).cut,false)
    d.set(1)
    d.frame(v,0)
    assert.equal(d.imminent(v),undefined)
  }
})

test('A cold Driver cut keeps the current pose and exterior mix until both mirrors are prepared',()=>{
  const d=new Director(1),v=initial(0)
  const chase=d.frame(v,0)
  d.set(2)
  for(const dt of [0,1/24,1/24]){
    v.s+=dt*18
    const waiting=d.frame(v,dt,16/9,()=>true)
    assert.ok(waiting.pending)
    assert.equal(waiting.shot,chase.shot)
    assert.equal(waiting.cut,false)
    assert.equal(v.cockpit,false)
  }
  const driver=d.frame(v,1/24,16/9,()=>false)
  assert.ok(driver.cut&&driver.shot.cockpit&&v.cockpit)
  assert.equal(d.frame(v,1/24).cut,false)
})

test('Re-selecting an available view takes effect immediately and cancels the previous request',()=>{
  const d=new Director(1),v=initial(720)
  d.frame(v,0)
  d.set(2)
  assert.ok(d.frame(v,0,16/9,()=>true).pending)
  d.set(6)
  const latest=d.frame(v,0,16/9,()=>true)
  assert.ok(latest.cut&&latest.shot.drone&&!latest.pending)
  const after=d.frame(v,1/24,16/9,()=>false)
  assert.ok(after.shot.drone&&!after.cut&&!v.cockpit)
})

test('An initial Bonnet shot does not imply that the whole exterior was in the render list',()=>{
  const d=new Director(3),v=initial(0)
  const hood=d.frame(v,0)
  d.set(1)
  const held=d.frame(v,1/24,16/9,shot=>!shot.cockpit&&!shot.forward)
  assert.ok(held.pending&&held.shot.forward)
  assert.equal(held.shot,hood.shot)
  const exterior=d.frame(v,1/24,16/9,()=>false)
  assert.ok(exterior.cut&&!exterior.shot.forward&&!exterior.shot.cockpit)
})

test('A late Cinema cut holds only the transition that needs a new camera pass',()=>{
  const d=new Director(),v=initial(431)
  d.frame(v,0)
  v.s=433
  assert.ok(d.frame(v,1/24,16/9,()=>true).pending)
  assert.ok(d.frame(v,1/24,16/9,()=>false).cut)
  assert.ok(v.cockpit)
  v.s=721
  assert.ok(d.frame(v,1/24,16/9,()=>true).pending)
  assert.ok(v.cockpit)
  assert.ok(d.frame(v,1/24,16/9,()=>false).cut)
  assert.equal(v.cockpit,false)
})
