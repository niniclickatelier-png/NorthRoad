import test from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three/webgpu'
import {Director,lenses} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {initial} from '../src/drive.js'
import {route,frame,section,tunnels,LENGTH} from '../src/route.js'

test('The drone sees the car over the winding road, stays under the arches and returns through the lap seam',()=>{
  const drone=lenses.indexOf('Drone')
  assert.equal(drone,6)
  const director=new Director(drone),camera=new PerspectiveCamera(),p=new Vector3(),prior=new Vector3()
  let left=0,right=0,high=0
  for(let s=0;s<=2*LENGTH;s+=6){
    const v=initial(s),base=route(s)
    const {shot,cut}=director.frame(v,1/3,16/9)
    assert.equal(cut,s===0)
    camera.aspect=16/9
    frameCar(camera,v,shot)
    const eye=camera.position
    const x=base.x+v.offset,y=base.h+.83
    if(s)assert.ok(prior.distanceTo(eye)<13,'camera jump at '+s)
    prior.copy(eye)
    for(const [a,b] of tunnels)if(base.d>=a-8&&base.d<=b+10){
      const r=route(-eye.z)
      assert.ok(eye.y-r.h<3.2&&Math.abs(eye.x-r.x)<2)
    }
    if(eye.y-base.h>20)high++
    if(shot.side>16)right++
    if(shot.side< -16)left++
    for(let j=1;j<=8;j++){
      const t=j/8
      const r=route(s+(-eye.z-s)*t)
      const h=section(r,x+(eye.x-x)*t-r.x).y
      assert.ok(y+(eye.y-y)*t>h+.44,'terrain at '+s+' along '+t)
    }
    for(const aspect of [16/9,.46]){
      camera.aspect=aspect
      frameCar(camera,v,director.frame(v,0,aspect).shot)
      p.set(x,y,-s).project(camera)
      assert.ok(Math.abs(p.x)<.15&&Math.abs(p.y)<.69&&p.z<=1,'car framed at '+s)
    }
  }
  assert.ok(high>4600&&left>600&&right>600)
})

test('Drag orbits an exterior view without steering, turns the cockpit and eases home at any frame rate',()=>{
  for(const mode of [1,2,3,4,5,6]){
    const v=initial(24491),camera=new PerspectiveCamera()
    const final=[]
    for(const rate of [24,60,120]){
      const dir=new Director(mode)
      const step=()=>{
        const {shot}=dir.frame(v,1/rate)
        frameCar(camera,v,shot)
        return {q:camera.quaternion.clone(),eye:camera.position.clone()}
      }
      const from=step()
      dir.look.begin()
      dir.look.drag(.31,-.17)
      for(let i=0;i<rate/2;i++)step()
      const moved=step(),distance=from.eye.distanceTo(moved.eye)
      assert.ok(from.q.angleTo(moved.q)>.4)
      assert.ok(mode===2||mode===3?distance<.16:distance>2)
      dir.look.release()
      const next=step()
      assert.ok(next.q.angleTo(moved.q)<.27)
      for(let i=1;i<rate/2;i++)step()
      final.push(dir.look.yaw)
      for(let i=0;i<2*rate;i++)step()
      assert.ok(step().q.angleTo(from.q)<.001)
      assert.equal(v.cruise,true)
    }
    assert.ok(Math.max(...final)-Math.min(...final)<.002)
  }
})

test('A paused drag keeps the final touch even if it ended before the next still exposure',()=>{
  const dir=new Director(2),v=initial(305)
  dir.frame(v,0)
  dir.look.begin()
  dir.look.drag(.25,0)
  dir.look.release()
  const head=dir.frame(v,0).shot.turn
  assert.ok(Math.abs(head)>1)
  assert.equal(dir.frame(v,0).shot.turn,head)
  assert.ok(Math.abs(dir.frame(v,1/24).shot.turn-head)<.12)
  assert.equal(Math.abs(dir.frame(v,2).shot.turn),0)
})

test('Changing view and seeking clear old drag angles, including with a paused shutter',()=>{
  const dir=new Director(2),v=initial(11900)
  dir.frame(v,0)
  dir.look.begin();dir.look.drag(-.46,.5)
  assert.ok(Math.abs(dir.frame(v,0).shot.turn)>1)
  dir.set(1)
  assert.equal(dir.look.yaw,0)
  dir.look.begin();dir.look.drag(.62,.1);dir.frame(v,0)
  dir.reset()
  assert.equal(dir.look.yaw,0)
})

test('Turning under an arch preserves distance and keeps the camera inside the curved bore',()=>{
  for(const aspect of [.46,1.78])for(const mode of [1,4,5,6])for(const offset of [1.63,2.4,-2.4]){
    const v={...initial(12151),offset},dir=new Director(mode)
    const camera=new PerspectiveCamera(42,aspect),r=frame(v.s)
    for(const dx of [.02,.05,.225,.44,-.25,-.45])for(const dy of [0,.19,-.34]){
      dir.reset();dir.look.begin();dir.look.drag(dx,dy)
      const {shot}=dir.frame(v,0,aspect)
      frameCar(camera,v,shot)
      const eye=camera.position,road=route(-eye.z)
      const radius=Math.hypot(eye.x-road.x,Math.max(0,eye.y-road.h-1.47))
      assert.ok(radius<4.23&&eye.y-road.h>.5,'bore clearance '+radius)
      assert.ok(Math.hypot(shot.back,shot.side)>6,'foreshortened arm')
      for(const z of [-2,2])for(const x of [-.81,.81]){
        const p=new Vector3(x,.76,z).applyAxisAngle(new Vector3(0,1,0),r.yaw)
        p.add(new Vector3(r.x+offset,r.h,-v.s)).project(camera)
        assert.ok(Math.abs(p.x)<1,'bumper clipped at '+p.x)
      }
    }
  }
})

test('A drone looking uphill clears the road beneath the lens during a drag',()=>{
  const v=initial(24830),dir=new Director(6)
  dir.look.begin();dir.look.drag(-.45,.4)
  const camera=new PerspectiveCamera()
  frameCar(camera,v,dir.frame(v,0).shot)
  const eye=camera.position
  assert.ok(eye.y-route(-eye.z).h>.55)
})

test('Looking around holds the current Cinema shot through a cut until recentred',()=>{
  const v=initial(431),dir=new Director(0)
  const first=dir.frame(v,.04)
  dir.look.begin();dir.look.drag(-.14,-.01)
  v.s=433
  assert.equal(dir.frame(v,.04).id,first.id)
  dir.look.release()
  for(let i=0;i<60;i++)dir.frame(v,1/24)
  assert.ok(dir.frame(v,.04).shot.cockpit)
})

test('A portrait orbit keeps both bumpers visible as tree cover closes in',()=>{
  for(const [s,mode,dx,dy] of [[22032,1,.44,.4],[14688,5,-.5,0],[21978,0,.44,.4]]){
    const camera=new PerspectiveCamera(40,.46),dir=new Director(mode)
    const v=initial(s),r=frame(s)
    dir.look.begin();dir.look.drag(dx,dy)
    frameCar(camera,v,dir.frame(v,0,camera.aspect).shot)
    for(const z of [-2,2])for(const x of [-.81,.81]){
      const p=new Vector3(x,.76,z).applyAxisAngle(new Vector3(0,1,0),r.yaw)
      p.add(new Vector3(r.x+v.offset,r.h,-v.s)).project(camera)
      assert.ok(Math.abs(p.x)<1,'bumper cropped at '+s)
    }
  }
})
