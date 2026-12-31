// Three and our compute passes use the very same buffers. Keep this small
// r188 adapter in one place. Indirect draw arguments are always uint32.
import * as T from 'three/webgpu'
import {AttributeType} from 'three/src/renderers/common/Constants.js'
import {GraphicsError,graphicsDetail} from './graphics.js'

// On compact devices keep the WGSL until a pipeline actually needs a
// module. Metal can free the compiler's copy as soon as the pipeline is
// ready. Reuse it for other layouts while the weak reference is live.
export function transientPrograms(backend,signal){
  if(typeof WeakRef!=='function')return
  backend.createProgram=function(program){
    const device=this.device
    const label=program.stage+(program.name?'_'+program.name:'')
    let ref
    this.get(program).module={
      entryPoint:'main',
      get module(){
        let handle=ref?.deref()
        if(!handle){
          handle=device.createShaderModule({label,code:program.code})
          ref=new WeakRef(handle)
        }
        return handle
      }
    }
  }

  // Three collects up to 16 async pipelines at once, plus all the
  // reflection cameras. Queue the small JS records, not native modules.
  // r188 reuses its render context and can switch sides between draws.
  // Snapshot the layout and winding while the intended view is bound.
  const create=backend.createRenderPipeline
  let tail=Promise.resolve()
  backend.createRenderPipeline=function(item,jobs){
    // Only the preflight and asynchronous warmup calls may wait. A
    // synchronous draw must always receive its pipeline immediately.
    if(!jobs)return create.call(this,item,jobs)
    const {object,geometry,material,pipeline,context}=item
    const bindings=item.getBindings(),attributes=item.getAttributes()
    const captured={object,geometry,pipeline,context:{...context},
      material:Object.assign(Object.create(material),{side:material.side}),
      getBindings:()=>bindings,getAttributes:()=>attributes}
    const job=tail.then(()=>{
      if(signal?.aborted)return
      const work=[]
      create.call(this,captured,work)
      return Promise.all(work)
    })
    jobs.push(job)
    tail=job.catch(()=>{})
  }
}

// Extra terrain detail is optional. Scope only synchronous allocations,
// never a frame, a worker message or a download. Other device errors keep
// their normal recovery path. Inspect the result *before* writing pixels.
export async function reserveDetail(device,allocate){
  device.pushErrorScope('out-of-memory')
  let failure
  try{allocate()}finally{failure=await device.popErrorScope()}
  if(failure){
    const error=new Error(failure.message||'Insufficient graphics memory for the full survey')
    error.name='GPUOutOfMemoryError'
    throw error
  }
}

// Keep the cube faces, mirrors and optional lake view in the same async
// pipeline queue as compileAsync's main view. They have their own targets,
// depth state and clipping planes. r188 skips draws with unfinished
// pipelines, so this is only safe under the loading cover. Return the
// number created so the caller knows whether it must redraw the view.
const compilingViews=new WeakMap()
// On iOS an asynchronous pipeline request can outlive every command
// using its target. A queue fence alone does not bound this overlap.
export async function drainView(renderer){
  const jobs=compilingViews.get(renderer)
  if(jobs?.length)await Promise.all(jobs.splice(0))
  await finishWork(renderer.backend.device.queue,'the camera pass')
}
export async function compileView(renderer,draw){
  const {backend}=renderer
  const create=backend.createRenderPipeline
  const pending=[],entries=[]
  compilingViews.set(renderer,pending)
  backend.createRenderPipeline=function(object,list){
    create.call(this,object,list??pending)
    entries.push({state:this.get(object.pipeline),material:object.material.type})
  }
  try{
    await draw()
    await Promise.all(pending)
    // r188 reports shader errors on the pipeline and resolves the batch.
    // Keep the cover up if even one of the required views failed.
    const failed=entries.find(({state})=>state.error||!state.pipeline)
    if(failed)throw new GraphicsError('Could not compile '+failed.material)
    return entries.length
  }finally{
    compilingViews.delete(renderer)
    backend.createRenderPipeline=create
  }
}

// r188 compiles a render list in slices. Each item refers to the target
// captured on entry AND a render context shared by all draws with the
// same MRT. A draw between slices can rebind its depth texture. Keep both
// alive across adaptive scale changes and whole viewport replacements.
// Unused intermediate sizes can still be released immediately on phones.
export function targetLifetime(){
  const compiling=new Map(),retired=new Set()
  let bound=null
  function collect(){
    for(const target of retired){
      if(compiling.has(target)||target===bound)continue
      retired.delete(target)
      target.dispose()
    }
  }
  function submitted(target){
    if(!compiling.size||target===bound)return
    bound=target
    collect()
  }
  function retire(target){
    if(compiling.has(target)||target===bound)retired.add(target)
    else target.dispose()
  }
  async function compile(target,begin){
    compiling.set(target,(compiling.get(target)??0)+1)
    try{
      const work=begin()
      submitted(target)
      return await work
    }finally{
      const remaining=compiling.get(target)-1
      if(remaining)compiling.set(target,remaining)
      else compiling.delete(target)
      if(!compiling.size)bound=null
      collect()
    }
  }
  return {compile,submitted,retire}
}

// The approaching actor is still detached, often behind the current
// camera. Include all of its parts, including the unlit headlamp flares.
// With the initialized r188 standard pipeline, compileAsync collects
// visible meshes and captures its target synchronously. Restore both
// before yielding so the driver can draw while compilation continues.
export function compileVisitor(renderer,group,scene,camera,target,channels=null){
  const previous=renderer.getRenderTarget(),mrt=renderer.getMRT()
  const culled=[],meshes=new Set()
  try{
    group.traverse(node=>{
      if(node.isMesh)meshes.add(node)
      if(node.frustumCulled){
        culled.push(node)
        node.frustumCulled=false
      }
    })
    renderer.setMRT(channels)
    renderer.setRenderTarget(target)
    return renderer.compileAsync(group,camera,scene).then(()=>{
      // r188 logs a rejected GPU pipeline and fulfils compileAsync.
      // Inspect just this detached list without intercepting any of
      // the live view's pipeline calls while the camera is moving.
      for(const item of renderer._objects?._renderObjects??[]){
        if(meshes.has(item.object)&&item.pipeline&&renderer.backend.get(item.pipeline).error)
          throw new Error('Could not compile '+item.material.type)
      }
    })
  }finally{
    renderer.setMRT(mrt)
    renderer.setRenderTarget(previous)
    for(const node of culled)node.frustumCulled=true
  }
}

// Three r188 keeps an authoritative CPU copy of every node uniform
// group. Its backend normally sends the modified ranges separately.
// Our light and camera matrices leave many short islands of changes.
// For a small group, one complete write costs far less than a dozen
// browser-to-device messages. Never widen a geometry or storage update.
export function compactUniformWrites(backend){
  const update=backend.updateBinding
  backend.updateBinding=function(binding){
    if(binding.isNodeUniformsGroup&&binding.updateRanges.length>1&&binding.buffer.byteLength<=4096){
      // No explicit ranges is Three's request to upload the group once.
      binding.clearUpdateRanges()
    }
    return update.call(this,binding)
  }
}

export function gpuAttribute(renderer,attribute,kind='STORAGE'){
  renderer._attributes.update(attribute,AttributeType[kind])
  return renderer.backend.get(attribute).buffer
}
// The mountain compute pass overwrites every index before drawing. The
// default r188 upload would retain a 57 MiB zero-filled CPU copy and send
// it through the GPU process. Give Three the buffer directly, retaining
// its normal registration/disposal and uint32 draw count.
export function generatedIndex(renderer,count){
  const index=new T.StorageBufferAttribute(0,1,Uint32Array)
  index.count=count
  index.array=null
  const {backend}=renderer
  backend.get(index).buffer=backend.device.createBuffer({
    label:'Massif / visible triangles',size:count*4,
    usage:GPUBufferUsage.INDEX|GPUBufferUsage.STORAGE
  })
  return index
}
// Normally r188 registers a geometry at first draw. A prefetched tile
// could be evicted by a chapter jump without ever reaching a draw.
// Register it first so its dispose handler also releases staged buffers.
export function* primeGeometry(renderer,geo,index=true){
  if(!renderer._geometries.has(geo))renderer._geometries.initGeometry(geo)
  if(!geo.boundingSphere)geo.computeBoundingSphere()
  yield
  if(index&&geo.index){
    gpuAttribute(renderer,geo.index,'INDEX')
    yield
  }
  for(const attribute of Object.values(geo.attributes)){
    gpuAttribute(renderer,attribute,'VERTEX')
    yield
  }
}
export function indirect(renderer,geometry,indexCount,instanceCount=0){
  const info=new T.IndirectStorageBufferAttribute(new Uint32Array([indexCount,instanceCount,0,0,0]),1)
  geometry.setIndirect(info)
  return gpuAttribute(renderer,info,'INDIRECT')
}
function computeDescriptor(device,label,code){
  const module=device.createShaderModule({label,code})
  return {label,layout:'auto',compute:{module,entryPoint:'main'}}
}
export function computeKernel(device,label,code){
  const pipeline=device.createComputePipeline(computeDescriptor(device,label,code))
  return buffers=>bindCompute(device,label,pipeline,buffers)
}
export function compute(device,label,code,buffers){
  return computeKernel(device,label,code)(buffers)
}
export async function computeAsync(device,label,code,buffers){
  const pipeline=await device.createComputePipelineAsync(computeDescriptor(device,label,code))
  return bindCompute(device,label,pipeline,buffers)
}
function bindCompute(device,label,pipeline,buffers){
  const group=device.createBindGroup({label,layout:pipeline.getBindGroupLayout(0),
    entries:buffers.map((buffer,binding)=>({binding,resource:{buffer}}))})
  return function run(enc,count,numY=1,numZ=1){
    const pass=enc.beginComputePass({label})
    pass.setPipeline(pipeline);pass.setBindGroup(0,group)
    pass.dispatchWorkgroups(count,numY,numZ)
    pass.end()
  }
}
export function makeBuffer(device,size,usage=GPUBufferUsage.STORAGE){
  return device.createBuffer({size,usage:usage|GPUBufferUsage.COPY_DST})
}

// r188 omits the info update for draw*Indirect, whose final triangle
// count is only available on the GPU. Still count the submitted command.
export function countIndirect(renderer){
  renderer.info.update(this,0,0)
}

// Queue completion can reject before the browser reports device.lost.
export async function finishWork(queue,step){
  try{await queue.onSubmittedWorkDone()}
  catch(error){throw new GraphicsError('WebGPU couldn’t finish '+step+'. '+graphicsDetail(error),{cause:error})}
  return null
}

// Measure the span of the actual frame on the device timeline. A delayed
// main-thread callback from the browser is not a signal to cut resolution.
export function stopwatch(device){
  const {queue}=device
  const fallback=()=>finishWork(queue,'the frame')
  if(!device.features.has('timestamp-query'))return ()=>fallback
  const querySet=device.createQuerySet({type:'timestamp',count:2})
  const output=device.createBuffer({size:16,usage:GPUBufferUsage.QUERY_RESOLVE|GPUBufferUsage.COPY_SRC})
  // Metal can elide a pass without dispatches, including its timestamps.
  // Issue one four-byte store at either end to keep both markers alive.
  const mark=device.createComputePipeline({layout:'auto',compute:{
    entryPoint:'main',module:device.createShaderModule({code:`
    @group(0) @binding(0) var<storage,read_write> tick:u32;
    @compute @workgroup_size(1) fn main(){tick+=1u;}`})
  }})
  const group=device.createBindGroup({layout:mark.getBindGroupLayout(0),
    entries:[{binding:0,resource:{buffer:makeBuffer(device,4)}}]})
  function submit(enc,write){
    const pass=enc.beginComputePass({timestampWrites:{querySet,...write}})
    pass.setPipeline(mark);pass.setBindGroup(0,group);pass.dispatchWorkgroups(1);pass.end()
  }
  // The final eight bytes can carry a visibility measurement. Share
  // the frame's readback and completion signal, even at a camera cut.
  const ring=Array.from({length:4},()=>device.createBuffer({size:24,usage:GPUBufferUsage.COPY_DST|GPUBufferUsage.MAP_READ}))
  let index=0
  return function start(){
    const slot=ring[index++%ring.length]
    if(slot.mapState!=='unmapped')return fallback
    const begin=device.createCommandEncoder()
    submit(begin,{beginningOfPassWriteIndex:0})
    queue.submit([begin.finish()])
    return async function finish(measure){
      const end=device.createCommandEncoder()
      const receive=measure?.(end,slot,16)
      submit(end,{endOfPassWriteIndex:1})
      end.resolveQuerySet(querySet,0,2,output,0)
      end.copyBufferToBuffer(output,0,slot,0,16)
      queue.submit([end.finish()])
      // A driver reset can reject the timing readback with an ordinary
      // OperationError before device.lost arrives. Keep its GPU origin.
      try{await slot.mapAsync(GPUMapMode.READ)}
      catch(error){throw new GraphicsError('WebGPU frame readback failed. '+graphicsDetail(error),{cause:error})}
      const data=slot.getMappedRange()
      const [a,b]=new BigUint64Array(data)
      receive?.(new Uint32Array(data,16,2))
      slot.unmap()
      return b>a?Number(b-a)*1e-6:null
    }
  }
}
