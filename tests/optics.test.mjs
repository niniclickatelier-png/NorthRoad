import {test} from 'node:test'
import assert from 'node:assert/strict'
import {PerspectiveCamera,Vector3} from 'three'
import {exposure,optics,pupilSample,focusDisc,shadowTravel} from '../src/optics.js'
import {angles,trip} from '../tools/angles.mjs'

test('Close inserts focus on the framed part and allow deliberate focus pulls',()=>{
  const door={side:-1.576,height:1.162,back:-1.612,fov:16.5,target:[-.762,.94,-.427]}
  const eye=new Vector3(door.side,door.height,door.back)
  const ray=new Vector3(...door.target).sub(eye)
  assert.equal(optics(door).distance,Math.hypot(...ray.toArray()))
  const subject=[-.61,.735,-.39]
  const plane=new Vector3(...subject).sub(eye).dot(ray.normalize())
  assert.ok(Math.abs(optics({...door,subject}).distance-plane)<1e-12)
  assert.equal(optics({...door,subject,focus:1.02}).distance,1.02)
})

test('Forest shadows cross the paint in the direction of travel for one exposure',()=>{
  const car=new PerspectiveCamera(),path=new Vector3()
  assert.equal(24*exposure,.5)
  shadowTravel(path,car.quaternion,18)
  assert.equal(path.z,-.375)
  car.rotation.set(.078,-.36,0,'YXZ')
  shadowTravel(path,car.quaternion,25)
  assert.ok(path.distanceTo(car.getWorldDirection(new Vector3()).multiplyScalar(25/48))<1e-12)
  shadowTravel(path,car.quaternion,25,0)
  assert.equal(path.length(),0)
})

test('The pupil samples cover equal areas without following shutter time',()=>{
  for(const n of [8,11,17,24,32,40,48,64]){
    const samples=Array.from({length:n},(_,i)=>focusDisc(i,n))
    const sum=samples.reduce(([x,y],[u,v])=>[x+u,y+v],[0,0])
    assert.ok(Math.hypot(...sum)/n<.115)
    assert.equal(new Set(samples.map(([x,y])=>Math.floor((x*x+y*y)*n))).size,n)
  }
})
test('The thin lens gives the predicted circle of confusion and holds the focal plane fixed',()=>{
  const w=1920,h=1080,shot={focus:5.4,fov:24,aperture:4}
  const lens=optics(shot,w/h)
  assert.ok(lens.spread*w>2.5&&lens.spread*w<3)
  const plane=lens.distance
  for(let i=0;i<40;i++){
    const camera=new PerspectiveCamera(shot.fov,w/h,.025,9000)
    camera.position.set(1,2,6)
    camera.lookAt(-2,1,.36)
    camera.updateMatrixWorld()
    const world=camera.matrixWorld.clone()
    const depths=[1.93,plane,41,1800]
    const points=depths.map(d=>new Vector3(.27,-.07,-d).applyMatrix4(world))
    const projected=points.map(p=>p.clone().project(camera))
    const [u,v]=focusDisc(i,40)
    pupilSample(camera,lens,w,h,i,40,.22,-.18)
    for(const [j,p] of points.entries()){
      const delta=p.clone().project(camera).sub(projected[j])
      const r=lens.spread*w*(1-plane/depths[j])
      assert.ok(Math.abs(delta.x*w*.5+.22-u*r)<1e-8)
      assert.ok(Math.abs(delta.y*h*.5+.18-v*r)<1e-8)
    }
  }
})
test('Keep the approach, cabin, high pass and distant ranges in deep focus',()=>{
  for(const {name,shot} of [...angles,...trip]){
    const {pupil,spread,distance}=optics(shot)
    if(['valley','ascent','lake','cliffs','snow','road','cockpit','opening','dashboard'].includes(name)){
      assert.equal(pupil,0,name)
    }
    if(['front','rear','side','beige','lamp','luggage'].includes(name)){
      assert.ok(pupil>0&&spread>0&&distance>1,name)
    }
  }
})
