import {test} from 'node:test'
import assert from 'node:assert/strict'
import {compileView,compileVisitor,drainView,stopwatch,targetLifetime,transientPrograms} from '../src/gpu.js'
import {secondaryViews} from '../src/develop.js'
import {GraphicsError} from '../src/graphics.js'
import {pressSurfaces,surfaceMaps,surfaceSequence} from '../src/press.js'

const image=(name,decode)=>({name,image:{decode}})

test('A queue failure before device.lost keeps its graphics origin on devices without timestamps',async()=>{
  const fault=new DOMException('D3D queue reset','OperationError')
  const start=stopwatch({features:new Set(),queue:{async onSubmittedWorkDone(){throw fault}}})
  await assert.rejects(start()(),error=>error instanceof GraphicsError&&error.cause===fault&&/D3D queue reset/.test(error.message))
})
function sources(){
  return new Map(surfaceMaps.map(name=>[name,Promise.resolve(image(name))]))
}

test('Surface packing can start before the survey arrives and holds the slope source for horizon',async()=>{
  const jobs=sources()
  const slopes=Promise.withResolvers()
  jobs.set('slopes',slopes.promise)
  const primed=[]
  for(const name of ['horizon','ice','karst','gorge','deposition','channels','bars','firn']){
    jobs.set(name,Promise.resolve(image(name,()=>primed.push(name))))
  }
  const it=surfaceSequence(jobs)
  const first=await it.next()
  assert.equal(first.value.name,'asphalt')
  assert.deepEqual(primed,[])
  slopes.resolve(image('slopes',()=>primed.push('slopes')))
  const names=['asphalt']
  for await(const item of it){
    names.push(item.name)
    if(item.name==='horizon')assert.deepEqual(primed,['slopes','horizon','ice'])
    if(item.name==='ice')assert.deepEqual(primed,['slopes','horizon','ice','karst'])
  }
  assert.deepEqual(names,surfaceMaps)
  assert.equal(new Set(names).size,names.length)
  assert.equal(names.indexOf('horizon')+1,names.indexOf('slopes'))
})

test('Only speculative decode failures can fall back to the source texture',async()=>{
  const jobs=sources()
  jobs.set('slopes',Promise.resolve(image('slopes',async()=>{throw Error('Evicted')})))
  const packed=[]
  for await(const map of surfaceSequence(jobs))packed.push(map.name)
  assert.deepEqual(packed,surfaceMaps)
  jobs.set('ice',Promise.reject(new Error('Ice request failed')))
  await assert.rejects(async()=>{
    for await(const map of surfaceSequence(jobs))assert.notEqual(map.name,'ice')
  },/Ice request failed/)
})

test('Without BC the renderer keeps every source and completes the texture stage',async()=>{
  const jobs=sources()
  const device={features:new Set()}
  let steps=0
  assert.equal(await pressSurfaces({backend:{device}},jobs,n=>{steps+=n}),undefined)
  assert.equal(steps,surfaceMaps.length)
  assert.equal((await jobs.get('ice')).name,'ice')
})

function fixture(){
  const backend={
    get:key=>key,
    createRenderPipeline(object,list=null){
      if(list===null){
        object.pipeline.pipeline={}
        return
      }
      list.push(object.job.promise.then(()=>{
        if(object.failed)object.pipeline.error=true
        else object.pipeline.pipeline={}
      }))
    }
  }
  const item=()=>({material:{type:'glass'},pipeline:{},job:Promise.withResolvers()})
  return {backend,item,create:backend.createRenderPipeline}
}

test('Hidden views await both reflected and primary pipelines and restore normal drawing',async()=>{
  const {backend,item,create}=fixture()
  const mirror=item(),primary=item()
  const native=[],drawn=Promise.withResolvers()
  let visible=false
  const ready=compileView({backend},async()=>{
    backend.createRenderPipeline(mirror)
    backend.createRenderPipeline(primary,native)
    await Promise.all(native)
    drawn.resolve()
  }).then(result=>{visible=true;return result})
  assert.equal(native.length,1)
  primary.job.resolve()
  await drawn.promise
  assert.ok(primary.pipeline.pipeline)
  assert.equal(visible,false)
  mirror.job.resolve()
  assert.equal(await ready,2)
  assert.equal(await compileView({backend},()=>{}),0)
  assert.equal(backend.createRenderPipeline,create)
  const next=item()
  backend.createRenderPipeline(next)
  assert.ok(next.pipeline.pipeline)
})

test('Compact cameras release the current batch before compiling the next view',async()=>{
  const {backend,item}=fixture()
  const renderer={backend},first=item(),second=item(),events=[]
  backend.device={queue:{onSubmittedWorkDone(){events.push('fence')}}}
  const submitted=Promise.withResolvers()
  const ready=compileView(renderer,async()=>{
    backend.createRenderPipeline(first)
    await drainView(renderer)
    events.push('next')
    backend.createRenderPipeline(second)
    submitted.resolve()
  })
  await Promise.resolve()
  assert.deepEqual(events,[])
  first.job.resolve()
  await submitted.promise
  assert.ok(first.pipeline.pipeline)
  assert.ok(!second.pipeline.pipeline)
  second.job.resolve()
  assert.equal(await ready,2)
  assert.deepEqual(events,['fence','next'])
})

test('An auxiliary camera restores the original target and layout on a failed draw',()=>{
  let image='main',layout='current'
  const renderer={
    getRenderTarget:()=>image,setRenderTarget:t=>{image=t},
    getMRT:()=>layout,setMRT:t=>{layout=t}
  }
  for(const shared of [true,false]){
    const views=secondaryViews(renderer,shared)
    if(shared)views.channels='motion'
    const reflected=views.target(128,72)
    assert.equal(reflected.textures.length,shared?2:1)
    if(shared)assert.deepEqual(reflected.textures.map(t=>t.name),['output','path'])
    assert.throws(()=>views.draw(()=>{
      assert.equal(layout,shared?'motion':null)
      renderer.setRenderTarget(reflected)
      throw Error('lost camera')
    }),/lost camera/)
    assert.equal(image,'main')
    assert.equal(layout,'current')
    reflected.dispose()
  }
})

test('A reclaimed GPU module is rebuilt only for a new pipeline, with the same shader source',t=>{
  const modules=[]
  const device={createShaderModule(d){modules.push(d);return {id:modules.length}}}
  const backend={device,get:p=>p,createProgram(p){
    p.module={module:device.createShaderModule(p),entryPoint:'main'}
  }}
  transientPrograms(backend)
  const program={stage:'fragment',code:'@fragment fn main() {}'}
  backend.createProgram(program)
  assert.equal(modules.length,0,'An unsubmitted material allocated a native module')
  const first={...program.module}
  assert.equal(first.module,program.module.module)
  assert.equal(first.entryPoint,'main')
  // Simulate collection without relying on the host's GC or its timing.
  t.mock.method(WeakRef.prototype,'deref',()=>undefined,{times:1})
  const next={...program.module}
  assert.notEqual(first.module,next.module)
  assert.equal(next.module,program.module.module)
  assert.deepEqual(modules[1],{label:program.stage,code:program.code})
  assert.equal(modules.length,2)
})

test('Compact preflight bounds native compiles across cameras and captures the correct view',async()=>{
  const seen=[],gate=Promise.withResolvers(),cancel=new AbortController()
  let active=0,max=0
  const backend={
    createRenderPipeline(item,list){
      const {material,pipeline,context}=item
      seen.push([pipeline,material.side,context.mrt,item.getBindings(),item.getAttributes()])
      if(!list)return
      max=Math.max(max,++active)
      list.push(gate.promise.finally(()=>active--))
    }
  }
  transientPrograms(backend,cancel.signal)
  const draw={pipeline:'wing',material:{side:0},context:{mrt:'mirror'},
    getBindings(){return this.context.mrt},getAttributes(){return this.pipeline}}
  const a=[],b=[]
  backend.createRenderPipeline(draw,a)
  draw.pipeline='cabin'
  draw.material.side=1
  draw.context.mrt='motion'
  backend.createRenderPipeline(draw,b)
  await Promise.resolve()
  assert.deepEqual(seen,[['wing',0,'mirror','mirror','wing']])
  draw.pipeline='live'
  backend.createRenderPipeline(draw,null)
  assert.equal(seen[1][0],'live')
  gate.resolve()
  await Promise.all([...a,...b])
  assert.equal(max,1)
  assert.deepEqual(seen[2],['cabin',1,'motion','motion','cabin'])
  const discarded=[]
  backend.createRenderPipeline(draw,discarded)
  cancel.abort()
  await Promise.all(discarded)
  assert.equal(seen.length,3)
})

test('Failed preflight keeps the image covered and restores the renderer on every path',async()=>{
  const {backend,item,create}=fixture()
  const glass=item()
  glass.failed=true
  glass.job.resolve()
  await assert.rejects(compileView({backend},()=>backend.createRenderPipeline(glass)),error=>{
    assert.match(error.message,/glass/)
    return error instanceof GraphicsError
  })
  assert.equal(backend.createRenderPipeline,create)
  await assert.rejects(compileView({backend},()=>{throw Error('Viewer lost')}),/Viewer lost/)
  assert.equal(backend.createRenderPipeline,create)
})

test('Resizing during a visitor compile protects its original and most recently drawn depth buffers',async()=>{
  const targets=targetLifetime(),released=[]
  const [a,b,c,d,e]='abcde'.split('').map(id=>({dispose:()=>released.push(id)}))
  const one=Promise.withResolvers(),two=Promise.withResolvers()
  const first=targets.compile(a,()=>one.promise)
  const second=targets.compile(a,()=>two.promise)
  targets.retire(a)
  targets.submitted(b)
  targets.retire(b)
  targets.retire(c) // intermediate phone size, never drawn
  assert.deepEqual(released,['c'])
  one.resolve()
  await first
  assert.deepEqual(released,['c'])
  targets.submitted(d)
  targets.retire(d)
  assert.deepEqual(released,['c','b'])
  two.reject(Error('interrupted'))
  await assert.rejects(second,/interrupted/)
  assert.deepEqual(released,['c','b','a','d'])
  targets.submitted(e)
  targets.retire(e)
  assert.deepEqual(released,['c','b','a','d','e'])
})

test('Overlapping compiles on successive targets drain even when a compiler throws synchronously',async()=>{
  const targets=targetLifetime(),released=[]
  const a={dispose:()=>released.push('a')},b={dispose:()=>released.push('b')}
  const one=Promise.withResolvers(),two=Promise.withResolvers()
  const first=targets.compile(a,()=>one.promise)
  targets.retire(a)
  const second=targets.compile(b,()=>two.promise)
  targets.retire(b)
  two.resolve()
  await second
  assert.deepEqual(released,[]) // a is still compiling against b's context
  one.resolve()
  await first
  assert.deepEqual(released,['a','b'])
  const c={dispose:()=>released.push('c')}
  await assert.rejects(targets.compile(c,()=>{
    targets.retire(c)
    assert.deepEqual(released,['a','b'])
    throw Error('lost')
  }),/lost/)
  assert.deepEqual(released,['a','b','c'])
})

test('A visitor compiles off camera and restores the renderer before the GPU replies',async()=>{
  const culled={frustumCulled:true},unculled={frustumCulled:false}
  const group={traverse:fn=>[culled,unculled].forEach(fn)}
  const scene={},camera={},mirror={},history={},screen={},pending=Promise.withResolvers()
  const renderer={
    target:screen,channels:history,
    getRenderTarget(){return this.target},
    setRenderTarget(value){this.target=value},
    getMRT(){return this.channels},
    setMRT(value){this.channels=value},
    compileAsync(object,eye,lights){
      assert.equal(object,group)
      assert.equal(eye,camera)
      assert.equal(lights,scene)
      assert.equal(this.channels,null)
      assert.equal(this.target,mirror)
      assert.ok(!culled.frustumCulled&&!unculled.frustumCulled)
      return pending.promise
    }
  }
  function restored(){
    assert.equal(renderer.channels,history)
    assert.equal(renderer.target,screen)
    assert.ok(culled.frustumCulled&&!unculled.frustumCulled)
  }
  const loading=compileVisitor(renderer,group,scene,camera,mirror)
  restored()
  pending.resolve()
  await loading
  renderer.compileAsync=()=>{throw Error('Interrupted compile')}
  assert.throws(()=>compileVisitor(renderer,group,scene,camera,mirror),/Interrupted compile/)
  restored()
})

test('Detached camera compilation catches a cached shader rejection even if Three resolves',async()=>{
  const mesh={isMesh:true},group={traverse:fn=>fn(mesh)}
  const renderer={
    getRenderTarget(){},getMRT(){},setMRT(){},setRenderTarget(){},
    async compileAsync(){},
    backend:{get:object=>object},
    _objects:{_renderObjects:new Set([{object:{},pipeline:{error:true}}])}
  }
  await compileVisitor(renderer,group,{}, {}, {})
  renderer._objects._renderObjects.add({object:mesh,pipeline:{error:true},material:{type:'Windscreen'}})
  await assert.rejects(compileVisitor(renderer,group,{}, {}, {}),/Could not compile Windscreen/)
})

test('A failed optional allocation releases the GPU error scope before awaiting any response',async()=>{
  const {reserveDetail}=await import('../src/gpu.js')
  const gate=Promise.withResolvers(),order=[]
  const device={
    pushErrorScope(kind){order.push(kind)},
    popErrorScope(){order.push('pop');return gate.promise}
  }
  const attempt=reserveDetail(device,()=>order.push('allocate'))
  assert.deepEqual(order,['out-of-memory','allocate','pop'])
  gate.resolve({message:'No space'})
  await assert.rejects(attempt,{name:'GPUOutOfMemoryError',message:'No space'})
  await assert.rejects(reserveDetail(device,()=>{throw Error('Dropped device')}),/Dropped device/)
  assert.equal(order.at(-1),'pop')
})
