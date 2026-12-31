import {test} from 'node:test'
import assert from 'node:assert/strict'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer'
import {Matrix4,Vector3,Box3,CatmullRomCurve3,Ray} from 'three'
import {claret,honey,ties,strap,edging,faceAt} from '../src/luggage.js'
import {beltHoles,belting} from '../src/belt.js'

test('A buckle tongue and five spare holes pass through the leather of each tie',()=>{
  for(const side of [-1,1])for(const x of ties){
    const rail=new CatmullRomCurve3(strap(x,side).points.map(p=>new Vector3(...p)))
    const {strip,eyes}=belting(rail,side)
    const pos=strip.getAttribute('position'),idx=strip.index.array
    const ray=new Ray(),hit=new Vector3()
    const points=Array.from({length:pos.count},(_,i)=>new Vector3().fromBufferAttribute(pos,i))
    function closed(eye,dx){
      ray.origin.copy(eye.p).addScaledVector(eye.out,.006)
      ray.origin.x+=dx
      ray.direction.copy(eye.out).negate()
      for(let i=0;i<idx.length;i+=3){
        if(ray.intersectTriangle(points[idx[i]],points[idx[i+1]],points[idx[i+2]],false,hit)&&
          ray.origin.distanceTo(hit)<.012)return true
      }
      return false
    }
    assert.equal(eyes.length,6)
    for(const [i,eye] of eyes.entries()){
      assert.ok(Math.abs(eye.p.y-beltHoles[i])<.001)
      assert.ok(eye.out.z*side>.64)
      for(const dx of [0,-.00225,.00225])assert.equal(closed(eye,dx),false)
      for(const dx of [-.004,.004])assert.equal(closed(eye,dx),true)
    }
  }
})

test('The welt follows the body, lid and lip in each suitcase frame',()=>{
  for(const load of [claret,honey])for(const section of [load.base,load.lid,load.lip]){
    const [x,z,y]=section
    const points=edging(load,section)
    for(const [u,h,v] of points){
      const bowed=load===honey&&section===honey.base&&u>0
      const width=bowed?Math.max(...honey.bow)+x:x
      assert.ok(u>=-x-.00001&&u<=width+.00001&&Math.abs(v-load.centre)<=z+.00001)
      assert.ok(h===y)
      assert.ok(Math.abs(u)>x-.025||Math.abs(v-load.centre)>z-.025)
    }
    assert.ok(Math.abs(points.reduce((s,p)=>s+p[2],0)/points.length-load.centre)<.00001)
  }
})

test('Both belts clear the crossbars and lower case on the trip up to the lid',()=>{
  for(const x of ties)for(const side of [-1,1]){
    const {points,line}=strap(x,side)
    const foot=side>0?.664:-.067
    const spline=new CatmullRomCurve3(points.map(p=>new Vector3(...p)))
    for(const {y,z} of spline.getPoints(240)){
      assert.ok(Math.hypot(z-foot,y-1.349)>.013)
      assert.ok(Math.hypot(z-(side>0?.65:-.055),y-1.417)>.009)
      assert.ok(y>1.375||y<1.359||z<-.071||z>.67,'belt through slat')
    }
    for(const [,,h] of [claret.base,claret.lip,claret.lid]){
      assert.ok(side*(line(claret.y+h)-faceAt(claret,x,side,claret.lid[1]))>.003)
    }
    assert.deepEqual(points.at(-1),strap(x,-side).points.at(-1))
  }
})

// Include the actual scanned hardware. A box around this case is off by
// more than a centimetre in places because of the handle and latch plates.
async function upperCase(){
  await MeshoptDecoder.ready
  const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
  const doc=await io.read('public/models/honey.glb')
  const box=new Box3(),vertices=[],indices=[]
  for(const n of doc.getRoot().listNodes()){
    if(!n.getMesh())continue
    const m=new Matrix4().makeRotationY(Math.PI*.5).multiply(new Matrix4().fromArray(n.getWorldMatrix()))
    for(const prim of n.getMesh().listPrimitives()){
      const first=vertices.length
      for(const index of prim.getIndices().getArray())indices.push(first+index)
      const pos=prim.getAttribute('POSITION')
      for(let i=0;i<pos.getCount();i++){
        const p=new Vector3().fromArray(pos.getElement(i,[])).applyMatrix4(m)
        vertices.push(p)
        box.expandByPoint(p)
      }
    }
  }
  const centre=box.getCenter(new Vector3())
  centre.y=box.min.y
  const scale=new Vector3(honey.width,honey.height,honey.depth).divide(box.getSize(new Vector3()))
  for(const p of vertices)p.sub(centre).multiply(scale)
  return {vertices,indices}
}

test('The seam remains seated and visible across the bowed leather between the corner guards',async()=>{
  const {vertices,indices}=await upperCase()
  const path=edging(honey,honey.base).map(p=>new Vector3(...p))
  const curve=new CatmullRomCurve3(path,true)
  const ray=new Ray(new Vector3(),new Vector3(-1,0,0))
  const hit=new Vector3()
  let n=0
  for(const p of curve.getPoints(360)){
    if(p.x<.332||Math.abs(p.z-honey.centre)>.156)continue
    ray.origin.set(.39,p.y,p.z)
    let surface=-Infinity
    for(let i=0;i<indices.length;i+=3){
      const a=vertices[indices[i]],b=vertices[indices[i+1]],c=vertices[indices[i+2]]
      if(Math.max(a.x,b.x,c.x)<.331)continue
      if(ray.intersectTriangle(a,b,c,false,hit))surface=Math.max(surface,hit.x)
    }
    // The cord has a 3.16 mm radius. At least half crosses the boundary.
    assert.ok(Math.abs(surface-p.x)<.00158,'Welt clearance '+(p.x-surface)+' at '+p.z)
    n++
  }
  assert.ok(n>20)
})

test('The taut leather straps rest on the upper case',async()=>{
  const {vertices}=await upperCase()
  const yaw=new Matrix4().makeRotationY(honey.yaw)
  const origin=new Vector3(honey.x,honey.y,honey.z)
  for(const p of vertices)p.applyMatrix4(yaw).add(origin)
  for(const x of ties)for(const side of [-1,1]){
    const points=strap(x,side).points.map(p=>new Vector3(...p))
    const path=new CatmullRomCurve3(points).getPoints(640).filter(p=>p.y>honey.y+.144)
    let min=Infinity,n=0
    for(const p of vertices){
      if(Math.abs(p.x-x)>.017||p.y<honey.y+.131||side*(p.z-.3)<0)continue
      const tangent=path.filter(k=>Math.abs(k.z-p.z)<.003)
      for(const k of tangent){min=Math.min(min,k.y-p.y);n++}
    }
    assert.ok(n>0)
    assert.ok(min>-.001&&min<.006,'lid clearance '+min+' at '+x+'/'+side)
  }
})
