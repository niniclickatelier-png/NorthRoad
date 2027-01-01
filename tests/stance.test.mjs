import test from 'node:test'
import assert from 'node:assert/strict'
import {Euler,Ray,Vector3} from 'three/webgpu'
import {makeTile} from '../src/tiles.js'
import {TILE,frame} from '../src/route.js'
import {wheelbase} from '../src/steering.js'
import {axleGeometry,hub,tread,stance,uprightHeight,frontTrack,rearTrack} from '../src/stance.js'

test('Each tyre stays seated on the triangles across banked bends and the crown',()=>{
  const ray=new Ray(new Vector3(),new Vector3(0,-1,0))
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),hit=new Vector3(),p=new Vector3()
  const rotation=new Euler()
  let count=0
  for(const id of [1,54,64,65,118,119,137,139,153]){
    const {base,road:{idx,p:xyz}}=makeTile(id,true)
    const row=idx.length/90
    for(let dist=3;dist<TILE-3;dist+=9.7){
      const s=base+dist,r=frame(s)
      // Include the controller's margin and exaggerated angles just
      // inside the bevel. Full lock at 2.4 m would put a wheel off-road.
      for(const [offset,steer] of [[-1.63,0],[0,.29],[.1,-.22],[-2.4,.248],[2.4,-.248],[-2.33,.08],[2.33,-.08]]){
        const plane=stance(r,offset,steer)
        rotation.set(plane.pitch,plane.yaw,plane.bank,'YXZ')
        for(const z of [-wheelbase*.5,wheelbase*.5])for(const side of [-1,1]){
          const x=side*(z<0?frontTrack:rearTrack)*.5
          p.set(x,hub-tread,z).applyEuler(rotation)
          const y=uprightHeight(plane,p)
          assert.ok(y-hub<.018&&y-hub>-.049,'Excess wheel travel at '+s)
          p.set(x,y-tread,z).applyEuler(rotation)
          p.add(a.set(r.x+offset,plane.base,-dist))
          ray.origin.copy(p)
          ray.origin.y+=1
          let found=false
          const first=Math.floor(-p.z/2)*row
          for(let i=first;i<first+row;i+=3){
            a.fromArray(xyz,3*idx[i])
            b.fromArray(xyz,3*idx[i+1])
            c.fromArray(xyz,3*idx[i+2])
            if(!ray.intersectTriangle(a,b,c,false,hit))continue
            const compression=hit.y-p.y
            assert.ok(compression>.004&&compression<.012,'Tyre compression '+compression+' at '+s)
            found=true
            count++
            break
          }
          assert.ok(found,'Tyre left the seal at '+s)
        }
      }
    }
  }
  assert.ok(count>3000)
})


test('Imported wheel anchors define their own suspension footprint',()=>{
  const anchors={
    LF:new Vector3(-.757942,.321202,-.604168),
    RF:new Vector3(.757942,.321202,-.604168),
    LB:new Vector3(-.757942,.321202,1.908157),
    RB:new Vector3(.757942,.321202,1.908157)
  }
  const geometry=axleGeometry(anchors)
  assert.ok(Math.abs(geometry.frontTrack-1.515884)<1e-5)
  assert.ok(Math.abs(geometry.rearTrack-1.515884)<1e-5)
  assert.ok(Math.abs(geometry.wheelbase-2.512325)<1e-5)
  assert.ok(Math.abs(geometry.hub-.321202)<1e-6)
  assert.ok(Math.abs(geometry.longitudinalExtent-1.908157)<1e-5)

  const plane=stance({x:0,h:0,yaw:0,pitch:0},0,0,geometry)
  for(const anchor of Object.values(anchors)){
    const contact=new Vector3(anchor.x,geometry.hub-geometry.tread,anchor.z)
    const corrected=uprightHeight(plane,contact,geometry)
    assert.ok(Math.abs(corrected-geometry.hub)<1e-10)
  }
})
