import {Object3D} from 'three/webgpu'

// An eviction is immediate for visibility, but Three may still be
// reading a render list in slices. Never compile a freed mesh or
// re-register disposed geometry on the second camera pass.
const retired=new WeakSet(),captured=new WeakMap()
export function retireMesh(mesh,dispose){
  retired.add(mesh)
  const use=captured.get(mesh)
  if(use)use.dispose=dispose
  else dispose()
}

// Keep the drawables in their real hierarchy. Three captures its render
// list synchronously, then compiles those exact objects in time slices.
// Compiling a clone instead loses the car's shadow and motion branches.
function batch(list,compile){
  const root=new Object3D()
  root.matrixWorldAutoUpdate=false
  root.children=list.map(item=>item.mesh)
  const saved=list.map(({mesh})=>[mesh.visible,mesh.material])
  try{
    for(const {mesh,material} of list){
      mesh.visible=true
      mesh.material=material
    }
    return compile(root)
  }finally{
    for(const [i,{mesh}] of list.entries()){
      [mesh.visible,mesh.material]=saved[i]
    }
  }
}

// Reflections can share the motion target’s fragment outputs. Submit only a
// handful of parts per opportunity. The visible view keeps its normal
// synchronous fallback, never the loader's global async override.
export function warmup(prepare,signal,onError,room=()=>true,canStart,shared=false){
  const known=new WeakMap(),vehicleParts=new WeakSet(),jobs=[],visitors=new Set()
  let ready=Promise.withResolvers()
  let active=null,timer,enabled=false,skips=0
  let throughCar=0,expedited=false,standby
  function schedule(delay=expedited?4:56){
    if(!enabled||timer||active||!jobs.length||signal.aborted)return
    timer=setTimeout(pump,delay)
  }
  function claim(mesh,primary=true,reflected=true,material=mesh.material){
    if(!mesh.isMesh||retired.has(mesh))return
    let done=known.get(mesh)
    if(!done)known.set(mesh,done=new Map())
    const bits=(primary?1:0)|(reflected?(shared?1:2):0)
    if((done.get(material)&bits)===bits)return
    const prior=done.get(material)||0
    done.set(material,prior|bits)
    return {mesh,material,bits:bits&~prior}
  }
  function enqueue(...args){
    const item=claim(...args)
    if(!item)return
    jobs.push(item)
    schedule()
  }
  // A new leading tile may arrive immediately after a seek. At full
  // speed there are only a few seconds before the first bridge pieces
  // become visible. Don't strand them behind the entire cockpit.
  function leading(...args){
    const item=claim(...args)
    if(!item)return
    jobs.unshift(item)
    if(throughCar)throughCar++
    schedule()
  }
  // The head of the queue covers the immediate scenery, the driver and
  // both mirror passes. A player requesting a different view right after
  // Skip can promote that prefix without promoting the rest of the route.
  function vehicle(auto,onDemand=false){
    if(onDemand){
      standby=auto
      return
    }
    const before=jobs.length
    warmCar(auto,(mesh,primary,reflected)=>{
      vehicleParts.add(mesh)
      enqueue(mesh,primary,reflected)
    })
    if(jobs.length>before)throughCar=jobs.length
  }
  function expedite(){
    if(standby){
      // A slow phone waits for a camera or roof request. Give the car
      // priority without enrolling all the queued scenery in that cut.
      const later=jobs.splice(0)
      vehicle(standby)
      standby=null
      jobs.push(...later)
    }
    if(!throughCar)return false
    if(!expedited){
      expedited=true
      clearTimeout(timer)
      timer=null
      schedule(0)
    }
    return true
  }
  // A direct link or a seek can land a metre before a new material
  // appears. Cover only that narrow window during the arrival, with
  // the rest of the queue still suspended. Never move the real camera.
  async function arrival(world,s,cold=false){
    const list=[]
    world.approach(s,(...args)=>{
      const item=claim(...args)
      if(item)list.push(item)
    },cold)
    while(list.length){
      signal.throwIfAborted()
      await run(slice(list,12))
    }
  }
  // A sliced reflection may reuse the same mesh with another material.
  // Never capture two different materials in the same render list.
  function slice(queue,limit){
    const list=[]
    while(list.length<limit&&queue.length&&!list.some(item=>item.mesh===queue[0].mesh))list.push(queue.shift())
    return list
  }
  async function run(list){
    for(const mode of [1,2]){
      const parts=list.filter(item=>item.bits&mode&&!retired.has(item.mesh))
      if(!parts.length||signal.aborted)continue
      for(const {mesh} of parts)captured.set(mesh,{})
      try{
        await batch(parts,root=>prepare(root,mode))
      }finally{
        for(const {mesh} of parts){
          const use=captured.get(mesh)
          captured.delete(mesh)
          use.dispose?.()
        }
      }
    }
  }
  function pump(){
    timer=null
    if(!enabled||signal.aborted)return
    if(document.hidden)return schedule(500)
    if(visitors.size)return schedule()
    // A full device queue is not idle time. Neither a long stall nor
    // a promoted camera change can override this admission check.
    if(canStart&&!canStart(expedited))return schedule(17)
    // Yield to an expensive exposure but don't starve a slower device.
    // Even the busiest drive can afford a single part on the approach.
    const spare=room()
    if(!expedited&&!spare&&skips++<3)return schedule()
    skips=0
    const limit=canStart?(expedited?Math.min(throughCar,2):1):
      expedited?Math.min(throughCar,6):spare?2:1
    const list=slice(jobs,limit)
    active=run(list).catch(e=>{
      if(!signal.aborted)onError(e)
    }).finally(()=>{
      throughCar=Math.max(0,throughCar-list.length)
      if(!throughCar)expedited=false
      active=null
      schedule()
    })
  }
  // An actor module can finish loading while a chapter jump, resize or
  // film owns the renderer. Let it wait without blocking that operation.
  async function visitor(group,request){
    while(!signal.aborted&&!request?.aborted&&(!enabled||active))await (!enabled?ready.promise:active)
    signal.throwIfAborted()
    if(request?.aborted)return
    const job=prepare(group)
    visitors.add(job)
    try{return await job}finally{visitors.delete(job)}
  }
  function invalidate(root,materials){
    const priority=[]
    root.traverse(mesh=>{
      const {material}=mesh
      if(!materials.has(material))return
      const done=known.get(mesh),bits=done?.get(material)
      if(!bits||jobs.some(job=>job.mesh===mesh&&job.material===material))return
      done.delete(material)
      const item=claim(mesh,bits&1,bits&2)
      if(item)(vehicleParts.has(mesh)?priority:jobs).push(item)
    })
    jobs.unshift(...priority)
    throughCar+=priority.length
    schedule()
  }
  function suspend(){
    if(enabled)ready=Promise.withResolvers()
    enabled=false
    if(signal.aborted)ready.resolve()
    clearTimeout(timer)
    timer=null
    for(const {mesh} of jobs)known.delete(mesh)
    jobs.length=0
    standby=null
    throughCar=0
    expedited=false
    return visitors.size?Promise.allSettled([active,...visitors]):active
  }
  signal.addEventListener('abort',suspend,{once:true})
  return {enqueue,leading,vehicle,expedite,arrival,suspend,visitor,invalidate,resume(){
    enabled=true
    ready.resolve()
    schedule(1600)
  },get active(){return active||visitors.values().next().value},get pending(){return jobs.length+Number(!!active)+visitors.size}}
}

export function warmCar({car,dash,companions},enqueue){
  // The handset and optional passengers each prepare their own passes.
  // Mirrors hide the dashboard. Include both sets of luggage.
  function collect(object,inside=false){
    if(object===dash.handset.group||object===companions?.root)return
    if(object===dash.group)inside=true
    if(object.isMesh)enqueue(object,true,!inside)
    for(const child of object.children)collect(child,inside)
  }
  collect(car)
}
