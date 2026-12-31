import {test} from 'node:test'
import assert from 'node:assert/strict'
import {streams,fallPoint,waterLevel,wetRoad,impact} from '../src/spill.js'
import {cataracts,route,TILE,LENGTH} from '../src/route.js'
import {makeTile} from '../src/tiles.js'
import * as T from 'three/webgpu'

// A height query on the route function misses the overhangs. Shoot
// down at the precise scene coordinate through both displaced triangles.
const cache=new Map(),a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),d=new T.Vector3(),p=new T.Vector3()
const ray=new T.Ray(new T.Vector3(),new T.Vector3(0,-1,0))
function surface(s,depth){
  const id=Math.floor(s/TILE),r=route(s)
  if(!cache.has(id))cache.set(id,makeTile(id,true))
  const {p:pos,uv}=cache.get(id).ground
  let cols=1
  while(uv[2*cols+1]===uv[1])cols++
  const rows=pos.length/3/cols-1
  const j=Math.floor((s-id*TILE)*rows/TILE)
  let y=-1000
  ray.origin.set(r.x-depth,r.h+340,id*TILE-s)
  for(let i=0;i<cols-1;i++){
    const k=3*(j*cols+i)
    a.fromArray(pos,k);b.fromArray(pos,k+3);c.fromArray(pos,k+3*cols);d.fromArray(pos,k+3*cols+3)
    if(ray.intersectTriangle(a,b,c,false,p))y=Math.max(y,p.y)
    if(ray.intersectTriangle(b,c,d,false,p))y=Math.max(y,p.y)
  }
  return y-r.h
}
test('Each jet leaves solid rock and meets the next ledge or pool',()=>{
  for(const site of cataracts)for(const tier of [0,1]){
    for(const flow of streams(site,tier)){
      const heightAbove=(t)=>{
        const f=fallPoint(flow,t,0)
        const ground=surface(site.s+f.z,f.x)
        return f.y-(tier?Math.max(ground,waterLevel(f.z,f.x)):ground)
      }
      const where=site.s+' tier '+tier+' line '+flow.from.toFixed(2)
      assert.ok(heightAbove(0)<0,'release '+where)
      assert.ok(heightAbove(.8)>2,'flight '+where)
      assert.ok(heightAbove(1)<0,'landing '+where)
      const point=impact(flow,site)
      if(tier){
        assert.ok(point.x>=5&&point.x<=8&&Math.abs(point.z)<7,'inside basin '+where)
        assert.ok(Math.abs(point.y-waterLevel(point.z,point.x))<.22,'plume at surface '+where)
      }else assert.ok(Math.abs(point.y/site.height-.324)<1e-4,'mist at ledge '+where)
    }
  }
})

test('No scrub, trees or tufts emerge through the plunge pool',()=>{
  for(const site of cataracts){
    const id=Math.floor(site.s/TILE)
    const tile=cache.get(id)??makeTile(id,true)
    for(const [key,step] of Object.entries({pine:6,scrub:6,shrubs:8,grass:8,conifers:8})){
      const buf=tile[key]
      for(let i=0;i<buf.length;i+=step){
        const s=tile.base-buf[i+2]
        if(Math.abs(s-site.s)>12)continue
        const off=route(s).x-buf[i]
        assert.ok(off<4.63||off>8.7,key+' by '+site.s)
      }
    }
  }
})

test('Waterfall spray damps the near lane locally and follows the road on later laps',()=>{
  for(const site of cataracts){
    const sample=(s,x)=>wetRoad(route(site.s+s),x)
    assert.ok(sample(0,-2.9)>.9)
    assert.ok(sample(0,2.9)<.2)
    assert.equal(sample(-47,-3),0)
    assert.equal(sample(57,-3),0)
    for(let i=-55;i<61;i++){
      const w=sample(i,-1.6)
      assert.ok(w>=0&&w<=1)
      assert.equal(w,sample(i+LENGTH,-1.6))
    }
  }
})
