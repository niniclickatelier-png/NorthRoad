import test from 'node:test'
import assert from 'node:assert/strict'
import {Mesh,Group,MeshBasicMaterial} from 'three/webgpu'
import {warmup,warmCar,retireMesh} from '../src/warmup.js'
import {imminent,terrainReach} from '../src/route-assets.js'
import {TILE} from '../src/route.js'

function queue(t,compile,room,canStart,shared){
  const abort=new AbortController()
  const page={hidden:false}
  t.mock.timers.enable({apis:['setTimeout']})
  Object.defineProperty(globalThis,'document',{value:page,configurable:true})
  t.after(()=>{abort.abort();delete globalThis.document})
  const errors=[]
  const q=warmup(compile,abort.signal,e=>errors.push(e),room,canStart,shared)
  const drain=async()=>{
    for(let i=0;i<30&&q.pending;i++){
      t.mock.timers.tick(2000)
      await q.active
    }
    assert.equal(q.pending,0)
  }
  return {q,abort,page,errors,drain}
}

test('An unretired mobile frame blocks even promoted work, however long the callbacks stall',async t=>{
  let pending=true,calls=0
  const {q}=queue(t,()=>{calls++},()=>true,()=>!pending)
  const car=new Group(),dash={group:new Group(),handset:{group:new Group()}}
  car.add(new Mesh())
  q.vehicle({car,dash})
  q.resume()
  for(let i=0;i<8;i++)t.mock.timers.tick(1000)
  assert.equal(calls,0)
  assert.ok(q.expedite())
  for(let i=0;i<8;i++)t.mock.timers.tick(1000)
  assert.equal(calls,0)
  pending=false
  t.mock.timers.tick(100)
  await q.active
  assert.equal(calls,2)
  assert.equal(q.pending,0)
})

test('Preparation is deferred, deduplicated per camera pass and restores the real object hierarchy immediately',async t=>{
  const group=new Group(),mesh=new Mesh(),sliced=new MeshBasicMaterial(),seen=[]
  group.add(mesh)
  const normal=mesh.material
  mesh.visible=false
  const {q,page,drain,errors}=queue(t,(root,mode)=>{
    assert.equal(root.children.length,1)
    assert.equal(root.children[0],mesh)
    assert.ok(mesh.visible)
    assert.equal(mesh.parent,group)
    seen.push([mode,mesh.material===sliced])
  })
  q.enqueue(mesh,true,false)
  q.enqueue(mesh,true,true)
  q.enqueue(mesh,true,false)
  q.enqueue(mesh,false,true,sliced)
  q.enqueue(group)
  t.mock.timers.tick(2000)
  assert.equal(seen.length,0)
  page.hidden=true
  q.resume()
  t.mock.timers.tick(3000)
  assert.equal(seen.length,0)
  page.hidden=false
  t.mock.timers.tick(1000)
  assert.equal(mesh.visible,false)
  assert.equal(mesh.material,normal)
  await q.active
  await drain()
  assert.deepEqual(seen,[[1,false],[2,false],[2,true]])
  assert.equal(mesh.material,normal)
  assert.equal(mesh.parent,group)
  assert.deepEqual(errors,[])
  q.enqueue(mesh)
  assert.equal(q.pending,0)
})

test('A seek drains the active batch, discards stale jobs and allows uncaptured parts to be scheduled again',async t=>{
  const meshes=Array.from({length:5},()=>new Mesh())
  const gate=Promise.withResolvers(),seen=[]
  const {q,drain}=queue(t,async root=>{
    seen.push(...root.children)
    await gate.promise
  })
  for(const m of meshes)q.enqueue(m,true,false)
  q.resume()
  t.mock.timers.tick(2000)
  assert.ok(q.active)
  assert.equal(seen.length,2)
  const pending=q.suspend()
  gate.resolve()
  await pending
  assert.equal(q.pending,0)
  for(const m of meshes)q.enqueue(m,true,false)
  q.resume()
  await drain()
  assert.deepEqual(seen.map(m=>m.id),meshes.map(m=>m.id))
})

test('Background work yields to GPU pressure and a device loss cancels both outstanding passes',async t=>{
  const gate=Promise.withResolvers(),seen=[]
  const {q,abort,errors}=queue(t,async(root,mode)=>{
    seen.push([mode,root.children.length])
    await gate.promise
  },()=>false)
  q.enqueue(new Mesh())
  q.enqueue(new Mesh())
  q.resume()
  t.mock.timers.tick(1600)
  assert.deepEqual(seen,[])
  for(let i=0;i<4;i++)t.mock.timers.tick(100)
  assert.deepEqual(seen,[[1,1]])
  abort.abort()
  gate.reject(Error('Device lost'))
  await q.active
  assert.equal(q.pending,0)
  assert.deepEqual(errors,[])
})

test('Shared camera outputs compile a reflection-only mesh once, even if it later enters the driving view',async t=>{
  const seen=[]
  const {q,drain}=queue(t,(root,mode)=>seen.push([mode,root.children.length]),undefined,undefined,true)
  const pine=new Mesh()
  q.enqueue(pine,false,true)
  q.resume()
  await drain()
  q.enqueue(pine,true,true)
  await drain()
  assert.deepEqual(seen,[[1,1]])
})

test('Dashboard shaders are primary only and the handset and passengers have their own passes',()=>{
  const car=new Group(),dash={group:new Group(),handset:{group:new Group()}}
  const body=new Mesh(),wheel=new Mesh(),phone=new Mesh()
  const companions={root:new Group()}
  companions.root.add(new Mesh())
  car.add(body,dash.group,companions.root)
  dash.group.add(wheel,dash.handset.group)
  dash.handset.group.add(phone)
  const modes=[]
  warmCar({car,dash,companions},(mesh,primary,reflection)=>modes.push([mesh.id,primary,reflection]))
  assert.deepEqual(modes,[[body.id,true,true],[wheel.id,true,false]])
})

test('A slow compiler leaves unused car views dormant while the upcoming road remains eligible',async t=>{
  const seen=[]
  const {q,drain}=queue(t,root=>seen.push(...root.children),()=>true,()=>true,true)
  const car=new Group(),dash={group:new Group(),handset:{group:new Group()}}
  const gauge=new Mesh(),bridge=new Mesh(),trees=new Mesh()
  car.add(dash.group)
  dash.group.add(gauge)
  q.vehicle({car,dash},true)
  q.leading(bridge)
  q.resume()
  await drain()
  assert.deepEqual(seen,[bridge])
  q.enqueue(trees)
  assert.ok(q.expedite())
  t.mock.timers.tick(1)
  await q.active
  assert.equal(q.expedite(),false)
  assert.deepEqual(seen,[bridge,gauge])
  await drain()
  assert.deepEqual(seen,[bridge,gauge,trees])
})

test('A manual view change promotes only the car and its immediate surroundings through both passes',async t=>{
  const gate=Promise.withResolvers(),seen=[]
  const {q,drain}=queue(t,async(root,mode)=>{
    seen.push([mode,...root.children.map(m=>m.name)])
    if(mode===2)await gate.promise
  },()=>false)
  const car=new Group(),dash={group:new Group(),handset:{group:new Group()}}
  const road=new Mesh(),body=new Mesh(),gauge=new Mesh(),forest=new Mesh()
  road.name='road';body.name='body';gauge.name='gauge';forest.name='forest'
  car.add(body,dash.group)
  dash.group.add(gauge)
  q.enqueue(road)
  q.vehicle({car,dash})
  q.enqueue(forest)
  q.resume()
  assert.ok(q.expedite())
  t.mock.timers.tick(1)
  await Promise.resolve()
  assert.ok(q.expedite())
  gate.resolve()
  await q.active
  assert.equal(q.expedite(),false)
  assert.deepEqual(seen,[[1,'road','body','gauge'],[2,'road','body']])
  assert.equal(q.pending,1)
  await drain()
  assert.deepEqual(seen.at(-1),[2,'forest'])
})

test('Fresh bridge parts preempt a cold cabin after a seek without losing the last car pass',async t=>{
  const car=new Group(),dash={group:new Group(),handset:{group:new Group()}}
  const bridge=new Mesh(),later=new Mesh(),seen=[]
  const parts=Array.from({length:10},()=>new Mesh())
  car.add(...parts)
  const {q,drain}=queue(t,(root,mode)=>{
    if(mode===1)seen.push(...root.children)
  })
  q.vehicle({car,dash})
  q.enqueue(later)
  q.resume()
  t.mock.timers.tick(1601)
  q.leading(bridge)
  q.leading(bridge)
  await q.active
  for(let i=0;i<12&&q.expedite();i++){
    t.mock.timers.tick(2000)
    await q.active
  }
  assert.deepEqual(seen,[...parts.slice(0,2),bridge,...parts.slice(2)])
  assert.equal(q.pending,1)
  await drain()
  assert.equal(seen.at(-1),later)
})

test('Arrival warms just the landmarks with no time left for the background scheduler',async t=>{
  const now=new Mesh(),near=new Mesh(),later=new Mesh(),seen=[]
  near.visible=false
  const world={approach(s,visit){
    assert.equal(s,220)
    for(const [mesh,gap] of [[now,-1],[near,10],[later,230],[new Group(),9]]){
      if(imminent(gap))visit(mesh)
    }
  }}
  const {q}=queue(t,(root,mode)=>{
    assert.equal(root.children.length,1)
    assert.equal(root.children[0],near)
    assert.ok(near.visible)
    seen.push(mode)
  })
  await q.arrival(world,220)
  await q.arrival(world,220)
  assert.deepEqual(seen,[1,2])
  assert.equal(near.visible,false)
  q.enqueue(near)
  assert.equal(q.pending,0)
  q.enqueue(later)
  assert.equal(q.pending,1)
  for(const s of [820,885])assert.ok(imminent(15.5*TILE-s-terrainReach))
  assert.ok(!imminent(11.5*TILE-terrainReach))
})

test('Cold Metal warms the first riverbank under the cover, without preparing the distant lake',async t=>{
  const river=new Mesh(),lake=new Mesh(),seen=[]
  const world={approach(s,visit,cold){
    for(const [mesh,center] of [[river,3420],[lake,7200]]){
      if(imminent(center-3190-s,cold))visit(mesh)
    }
  }}
  const {q}=queue(t,root=>seen.push(...root.children),undefined,undefined,true)
  await q.arrival(world,0)
  assert.deepEqual(seen,[])
  await q.arrival(world,0,true)
  assert.deepEqual(seen,[river])
  q.leading(river)
  assert.equal(q.pending,0)
  assert.ok(!imminent(-1,true))
  assert.ok(!imminent(91+TILE,true))
})

test('A quality change puts invalidated cockpit materials ahead of distant scenery',async t=>{
  const car=new Group(),dash={group:new Group(),handset:{group:new Group()}}
  const gauge=new Mesh(),scenery=new Mesh(),seen=[]
  car.add(dash.group)
  dash.group.add(gauge)
  const {q,drain}=queue(t,async root=>seen.push(root.children[0]))
  q.vehicle({car,dash})
  q.resume()
  await drain()
  assert.ok(!q.expedite())
  q.enqueue(scenery)
  q.invalidate(car,new Set([gauge.material]))
  assert.ok(q.expedite())
  t.mock.timers.tick(2)
  await q.active
  assert.deepEqual(seen,[gauge,gauge])
  assert.equal(q.pending,1)
  assert.ok(!q.expedite())
})

test('An evicted tile survives its captured pass but never starts another or registers stale geometry',async t=>{
  const gate=Promise.withResolvers(),active=new Mesh(),queued=new Mesh()
  const seen=[],released=[]
  const {q,drain}=queue(t,async(root,mode)=>{
    seen.push([mode,root.children.length])
    await gate.promise
  })
  q.enqueue(active)
  q.enqueue(queued)
  retireMesh(queued,()=>released.push('queued'))
  q.resume()
  t.mock.timers.tick(2000)
  retireMesh(active,()=>released.push('active'))
  assert.deepEqual(released,['queued'])
  gate.resolve()
  await drain()
  q.enqueue(active)
  assert.equal(q.pending,0)
  assert.deepEqual(seen,[[1,1]])
  assert.deepEqual(released,['queued','active'])
})

test('An actor can finish its import during a seek but cannot start compilation under the cover',async t=>{
  const a=new Group(),b=new Group(),gate=Promise.withResolvers()
  const seen=[]
  const {q}=queue(t,async group=>{
    seen.push(group)
    if(group===a)await gate.promise
  })
  q.resume()
  const active=q.visitor(a)
  assert.ok(q.active)
  const hold=q.suspend()
  const deferred=q.visitor(b)
  let retired=false
  hold.then(()=>{retired=true})
  await Promise.resolve()
  assert.equal(retired,false)
  gate.resolve()
  await Promise.all([active,hold])
  assert.equal(retired,true)
  assert.deepEqual(seen,[a])
  q.resume()
  await deferred
  assert.deepEqual(seen,[a,b])
})

test('A cancelled passenger request leaves no shader work behind a chapter cut',async t=>{
  const request=new AbortController(),seen=[]
  const {q}=queue(t,async group=>{seen.push(group)})
  const loading=q.visitor(new Group(),request.signal)
  request.abort()
  q.resume()
  await loading
  assert.deepEqual(seen,[])
  assert.equal(q.pending,0)
})

test('A material evicted by a quality change warms only its former passes',async t=>{
  const root=new Group(),a=new Mesh(),b=new Mesh(),seen=[]
  root.add(a,b)
  const {q,drain}=queue(t,async (root,mode)=>seen.push([root.children.map(m=>m.id),mode]))
  q.enqueue(a,true,false)
  q.enqueue(b)
  q.resume()
  await drain()
  seen.length=0
  q.invalidate(root,new Set([a.material]))
  await drain()
  assert.deepEqual(seen,[[[a.id],1]])
})
