import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {Group,PerspectiveCamera,Vector3} from 'three/webgpu'
import {vec3} from 'three/tsl'
import {Drive,initial} from '../src/drive.js'
import {Director} from '../src/director.js'
import {frameCar} from '../src/lens.js'
import {frame} from '../src/route.js'
import {stance} from '../src/stance.js'
import {available,paintwork,swatches} from '../src/paint.js'
import {passengers} from '../src/wishes/passengers.js'
import {puppyVoice} from '../src/wishes/bark.js'
import {models,at,scene} from '../tools/wishes/read.mjs'
import {compactModel} from '../tools/compact-model.mjs'
import {play} from '../src/wishes/play.js'
import {Sound} from '../src/audio.js'

const codes=v=>swatches.filter((_,i)=>available(i,v.wishes)).map(s=>s.code)
function tab(){
  const store=new Map()
  return {sessionStorage:{getItem:k=>store.get(k),setItem:(k,v)=>store.set(k,v)}}
}

test('Wishes default off, upgrade old saves and ignore hidden or invalid paint choices',()=>{
  for(const prefs of [{},{wishes:'true',color:2},{color:3},{color:-1},{color:'1'},{color:76}]){
    const v=initial(),paint=paintwork(v,prefs,tab())
    assert.equal(v.wishes,false)
    assert.deepEqual(codes(v),['6804','6807'])
    paint.choose(3)
    assert.equal(v.color,0)
  }
  const v=initial()
  paintwork(v,{color:1},tab())
  assert.equal(v.color,1)
})

test('Rubystone and Ultraviolet unlock immediately and restore the last ordinary paint across sessions',()=>{
  const d=new Drive(),v=d.state,window=tab(),paint=paintwork(v,{color:1},window)
  paint.toggle()
  assert.equal(v.wishes,true)
  assert.deepEqual(codes(v),['6804','6807','82N','M4A'])
  assert.equal(swatches[v.color].name,'Rubystone Red (Ruby Star)')
  paint.choose(3)
  d.tick(.25)
  d.seek(5800)
  assert.ok(v.wishTime>.24&&v.wishes)
  assert.equal(swatches[v.color].name,'Ultraviolet')
  const restored=initial(),saved=JSON.parse(JSON.stringify(paint.prefs()))
  const next=paintwork(restored,saved,window)
  assert.deepEqual(next.prefs(),{wishes:true,color:3,ordinaryColor:1})
  next.toggle()
  assert.deepEqual(next.prefs(),{wishes:false,color:1,ordinaryColor:1})
  assert.deepEqual(codes(restored),['6804','6807'])
  const reload=paintwork(restored,next.prefs(),window)
  reload.toggle()
  assert.equal(restored.color,1)
  reload.choose(0)
  reload.choose(2)
  reload.toggle()
  assert.equal(restored.color,0)
})

test('An explicit colour selection wins over auto-pink, even without browser storage',()=>{
  for(const window of [tab(),{get sessionStorage(){throw new Error('Private')}}]){
    const v=initial(),paint=paintwork(v,{},window)
    paint.choose(1)
    paint.toggle()
    assert.equal(v.color,1)
    paint.choose(0)
    paint.toggle()
    assert.equal(v.color,0)
  }
})

test('Phone passengers keep every triangle, joint, UV and LOD with smaller embedded textures',async()=>{
  for(const name of ['sofia','labradoodle']){
    const bytes=await readFile('public/models/'+name+'.glb')
    const small=await compactModel(bytes)
    assert.ok(small.byteLength<bytes.byteLength)
    const [full,mobile]=await Promise.all([scene(bytes),scene(small)])
    const actor=root=>root.listNodes().find(o=>o.getName()===name)
    const primitive=root=>actor(root).getMesh().listPrimitives()[0]
    const a=primitive(full),b=primitive(mobile),mat=b.getMaterial()
    assert.deepEqual(mat.getBaseColorTexture().getSize(),[1024,1024])
    assert.deepEqual(mat.getNormalTexture().getSize(),[512,512])
    assert.equal(actor(mobile).getExtras().coarse,actor(full).getExtras().coarse)
    assert.deepEqual(b.getIndices().getArray(),a.getIndices().getArray())
    for(const key of a.listSemantics()){
      assert.equal(b.getAttribute(key).getNormalized(),a.getAttribute(key).getNormalized())
      assert.deepEqual(b.getAttribute(key).getArray(),a.getAttribute(key).getArray())
    }
  }
})

test('The compressed passengers have intact LOD ranges and four normalized influences per vertex',async()=>{
  const {sofia,labradoodle}=await models()
  for(const [o,joints] of [[sofia,2],[labradoodle,13]]){
    const g=o.geometry,{_bone,_weight,position,uv,normal}=g.attributes
    const used=new Set()
    assert.ok(o.userData.coarse>0&&o.userData.coarse%3===0&&o.userData.coarse<g.index.count/2)
    for(const a of [_bone,_weight,uv,normal])assert.equal(a.count,position.count)
    for(const a of [_bone,_weight]){
      assert.equal(a.itemSize,4)
      assert.ok(a.normalized&&a.array instanceof Uint8Array)
    }
    for(let i=0;i<position.count;i++){
      let total=0
      for(let k=i*4;k<i*4+4;k++){
        const bone=_bone.array[k],w=_weight.array[k]
        assert.ok(bone<joints)
        if(w)used.add(bone)
        total+=w
      }
      assert.equal(total,255)
    }
    assert.equal(used.size,joints)
  }
})

test('The distant meshes retain the colour and normal atlas seams',async()=>{
  const {sofia,labradoodle}=await models()
  for(const o of [sofia,labradoodle]){
    const {attributes:{uv},index:{array:indices}}=o.geometry
    // The two atlases have small islands. An edge spanning a fifth of
    // the map would interpolate across unrelated parts of the face.
    let longest=0
    for(let i=0;i<o.userData.coarse;i++){
      const a=indices[i],b=indices[i%3===2?i-2:i+1]
      const d=Math.hypot(uv.getX(a)-uv.getX(b),uv.getY(a)-uv.getY(b))
      longest=Math.max(longest,d)
    }
    assert.ok(longest<.2,o.name+' UV edge '+longest)
  }
})

test('Both passengers board and leave together, independent of the camera, roof and other encounters',async()=>{
  const body=new Group(),members=new WeakSet()
  const crew=passengers(body,{indirect:()=>vec3(1)},members)
  const v=initial(),paint=paintwork(v,{},tab())
  function visible(){
    crew.update(v)
    body.updateMatrixWorld(true)
    const seen=new Set()
    body.traverseVisible(o=>{if(o.name)seen.add(o.name)})
    return seen
  }
  assert.equal(visible().size,0)
  assert.equal(crew.root.children.length,0)
  paint.toggle()
  await crew.prepare(null,models)
  v.visits={enabled:false}
  for(const open of [false,true])for(const cockpit of [false,true]){
    Object.assign(v,{open,cockpit})
    const names=visible()
    assert.ok(names.has('Sofia')&&names.has('Labradoodle'))
    assert.ok(crew.girl.head.position.x>0&&crew.puppy.head.position.x>0)
  }
  const lens=new PerspectiveCamera(50,1)
  let near=0,far=0
  crew.root.traverse(o=>{
    if(!o.isMesh)return
    assert.ok(members.has(o)&&o.castShadow&&o.receiveShadow)
    const g=o.geometry
    assert.ok(g.attributes.position.array.every(Number.isFinite))
    assert.ok(g.index.array.every(i=>i<g.attributes.position.count))
    for(const z of [1,10]){
      lens.position.z=z
      lens.updateMatrixWorld()
      o.onBeforeRender(null,null,lens,g)
      const {start,count}=g.drawRange
      assert.ok(count>0&&start+count<=g.index.count)
      if(z===1)near+=count
      else far+=count
    }
  })
  assert.ok(near>2*far&&far>0)
  const first=crew.puppy
  paint.toggle()
  assert.equal(visible().size,0)
  paint.toggle()
  visible()
  assert.equal(crew.puppy,first)
  assert.equal(crew.root.children.length,2)
})

test('A failed passenger transfer can be retried without attaching half a rig',async t=>{
  const warn=t.mock.method(console,'warn',()=>{})
  const body=new Group(),crew=passengers(body,{indirect:()=>vec3(1)},new WeakSet())
  assert.equal(await crew.prepare(null,async()=>{throw new Error('Offline')}),false)
  assert.equal(warn.mock.callCount(),1)
  assert.equal(crew.ready,false)
  assert.equal(body.children.length,0)
  assert.equal(await crew.prepare(null,models),true)
  assert.equal(body.children.length,1)
  assert.equal(crew.root.children.length,2)
})

test('A rejected mirror compile releases the detached rig and allows a fresh attempt',async t=>{
  t.mock.method(console,'warn',()=>{})
  const body=new Group(),crew=passengers(body,{indirect:()=>vec3(1)},new WeakSet())
  let released=0
  const fail=async root=>{
    root.getObjectByName('Sofia').geometry.addEventListener('dispose',()=>released++)
    throw new Error('Compile failed')
  }
  assert.equal(await crew.prepare(fail,models),false)
  assert.equal(released,1)
  assert.equal(crew.root.visible,false)
  assert.equal(crew.root.children.length,0)
  assert.equal(body.children.length,0)
  assert.equal(await crew.prepare(null,models),true)
  assert.equal(crew.root.children.length,2)
})

test('Cancelling a passenger pickup during transfer or compilation never installs a stale rig',async()=>{
  for(const step of ['transfer','compile']){
    const cancel=new AbortController(),body=new Group()
    const crew=passengers(body,{indirect:()=>vec3(1)},new WeakSet(),cancel.signal)
    let compiled=false,transferSignal
    const ready=await crew.prepare(async()=>{
      compiled=true
      cancel.abort()
    },async signal=>{
      transferSignal=signal
      const parts=await models()
      if(step==='transfer')cancel.abort()
      return parts
    })
    assert.equal(transferSignal,cancel.signal)
    assert.equal(compiled,step==='compile')
    assert.equal(ready,false)
    assert.equal(crew.root.children.length,0)
    assert.equal(body.children.length,0)
  }
})

test('Disabling before the first frame is ready cannot bring the passengers back or advance the cue clock',async()=>{
  const d=new Drive(),v=d.state,paint=paintwork(v,{},tab())
  const body=new Group(),crew=passengers(body,{indirect:()=>vec3(1)},new WeakSet())
  let done
  paint.toggle()
  v.boarding=true
  const parts=await models()
  const opening=crew.prepare(()=>new Promise(resolve=>{done=resolve}),()=>parts)
  assert.equal(crew.prepare(),opening)
  await Promise.resolve()
  crew.update(v)
  assert.equal(body.children.length,0)
  d.tick(.25)
  assert.equal(v.wishTime,0)
  paint.toggle()
  done()
  await opening
  v.boarding=false
  crew.update(v)
  assert.equal(crew.root.visible,false)
  paint.toggle()
  crew.update(v)
  assert.ok(crew.root.visible)
})

function onRoad(body,s){
  const v=initial(s),r=frame(s),plane=stance(r,v.offset)
  body.position.set(r.x+v.offset,plane.base,-s)
  body.rotation.set(plane.pitch,plane.yaw,plane.bank,'YXZ')
  return v
}

test('Looking right frames both faces on a phone and a desktop while leaving forward driving unchanged',async()=>{
  const body=new Group(),crew=passengers(body,{indirect:()=>vec3(1)},new WeakSet())
  await crew.prepare(null,models)
  for(const aspect of [16/9,844/390,390/844,320/768]){
    const v=onRoad(body,5370)
    const camera=new PerspectiveCamera(60,aspect),dir=new Director(2)
    const forward=dir.frame(v,0,aspect).shot
    v.wishes=true
    assert.deepEqual(dir.frame(v,0,aspect).shot,forward)
    crew.update(v)
    body.updateMatrixWorld(true)
    dir.look.begin()
    dir.look.drag(.36,0)
    frameCar(camera,v,dir.frame(v,0,aspect).shot)
    for(const {head} of [crew.girl,crew.puppy])for(const side of [-1,1])for(const top of [-1,1]){
      const p=new Vector3(side*.057,top*.07,-.07).applyMatrix4(head.matrix).applyMatrix4(body.matrixWorld).project(camera)
      assert.ok(Math.abs(p.x)<.99&&Math.abs(p.y)<.99&&p.z<1,head.name+' at '+aspect)
    }
  }
})

test('Only pulling down on the passenger side in Portrait moves in, keeping both ears in frame',async()=>{
  const body=new Group(),crew=passengers(body,{indirect:()=>vec3(1)},new WeakSet())
  await crew.prepare(null,models)
  const p=new Vector3()
  const {dog}=crew.puppy
  const {position,_bone}=dog.geometry.attributes
  const ears=Array.from({length:position.count},(_,i)=>i).filter(i=>[5,6,11,12].includes(_bone.array[4*i]))
  assert.ok(ears.length>500)
  for(const aspect of [16/9,1,390/844,320/768])for(const dx of [-.09,-.16,-.21]){
    const v=onRoad(body,5370),dir=new Director(5),camera=new PerspectiveCamera(60,aspect)
    const shot=dt=>dir.frame(v,dt,aspect).shot
    const rest=shot(0)
    dir.look.begin()
    dir.look.drag(dx,0)
    const orbit=shot(0)
    v.wishes=true
    assert.deepEqual(shot(0),orbit)
    dir.look.drag(0,.26)
    const close=shot(0)
    assert.ok(Math.hypot(close.side,close.back)<2.2)
    frameCar(camera,v,close)
    for(const t of [6.12,6.28,7.1]){
      v.wishTime=t
      crew.update(v)
      body.updateMatrixWorld(true)
      dog.onBeforeRender(null,null,camera,dog.geometry)
      assert.equal(dog.geometry.drawRange.start,dog.geometry.userData.fullCount)
      for(const i of ears){
        at(p,dog,i).project(camera)
        assert.ok(Math.abs(p.x)<1&&Math.abs(p.y)<1&&p.z<1)
      }
    }
    v.wishes=false
    assert.equal(shot(0).target,undefined)
    v.wishes=true
    dir.look.release()
    assert.deepEqual(shot(2),rest)
  }
})

test('The puppy rises behind the fixed quarterlight and the ears flutter only in moving air',async()=>{
  const crew=passengers(new Group(),{indirect:()=>vec3(1)},new WeakSet())
  await crew.prepare(null,models)
  const v={...initial(),wishes:true}
  function pose(wishTime,speed){
    crew.update(Object.assign(v,{wishTime,speed}))
    crew.root.updateMatrixWorld(true)
    return crew.puppy.ears.map(o=>o.rotation.x)
  }
  const still=pose(7,0)
  assert.ok(still.every(x=>x===0))
  assert.ok(crew.puppy.head.position.x<.45)
  const slow=pose(7,9),fast=pose(7,18),gust=pose(7.13,18)
  assert.ok(crew.puppy.head.position.x>.72)
  for(let i=0;i<2;i++){
    assert.ok(Math.abs(2*slow[i]-fast[i])<1e-6)
    assert.ok(Math.abs(gust[i]-fast[i])>.04)
  }
  assert.ok(pose(15,18).every(x=>x===0))
  assert.ok(crew.puppy.head.position.x<.45)

  // Sample actual coat and ear vertices in the coachwork frame.
  // greenhouse.py gives the two ends of the raked vent post.
  const p=new Vector3()
  let vent=Infinity,sill=Infinity,roof=0
  for(const t of [0,3.8,4,4.16,4.3,4.48,4.6,4.8,5,5.5,6.35,7,8.44,11.7,12.3,13]){
    pose(t,27)
    crew.root.traverseVisible(o=>{
      if(!o.isMesh)return
      const a=o.geometry.attributes.position
      for(let i=0;i<a.count;i++){
        const {x,y,z}=at(p,o,i)
        if(x>.625&&x<.704)sill=Math.min(sill,y)
        if(x<.6)roof=Math.max(roof,y)
        const h=(y-.863)/.346
        if(h>0&&h<1&&Math.abs(x-(.69-.125*h))<.016)vent=Math.min(vent,z-(-.092+.11*h))
      }
    })
  }
  assert.ok(Number.isFinite(vent)&&vent>.011,'stay aft of the vent')
  assert.ok(Number.isFinite(sill)&&sill>.868,'clear the door cap')
  assert.ok(roof<1.18,'clear the closed roof')
})

test('Both ear tips flex in the wind, settle inside and stay in sync with the head and bark',async()=>{
  const crew=passengers(new Group(),{indirect:()=>vec3(1)},new WeakSet())
  await crew.prepare(null,models)
  const {dog,head,jaw}=crew.puppy
  const {joints}=dog.geometry.userData
  const v={wishes:true}
  function move(wishTime,speed=23){
    crew.update(Object.assign(v,{wishTime,speed}))
    for(const m of [...joints,crew.girl.head.matrix])assert.ok(m.elements.every(Number.isFinite))
    // Compare the tips to their own ear roots in head space. A rigid
    // flap of the entire ear would keep this angle at zero.
    return [0,1].map(i=>joints[5+i].clone().invert().multiply(joints[11+i]).elements[6])
  }
  const settled=flex=>flex.every(x=>Math.abs(x)<1e-6)
  assert.ok(settled(move(6.3,0)))
  assert.ok(head.position.x<.45&&Math.abs(jaw.rotation.x)<.05)
  const samples=Array.from({length:13},(_,i)=>move(5.8+i/24))
  for(const side of [0,1]){
    const flex=samples.map(pair=>pair[side])
    assert.ok(Math.max(...flex)-Math.min(...flex)>.35)
  }
  assert.ok(jaw.rotation.x<-.15&&crew.girl.head.rotation.y<0)
  move(8.13)
  assert.ok(crew.girl.head.rotation.y>1&&head.position.x>.7)
  assert.ok(settled(move(15)))
})

test('Woofs coincide with a fully extended pose and leave long quiet intervals',()=>{
  const calls=[]
  let active=false
  for(let i=0;i<24*180;i++){
    const v={wishTime:i/24,speed:18},pose=play(v)
    if(pose.call){
      assert.equal(pose.lean,1)
      assert.equal(play({...v,speed:0}).call,false)
      if(!active)calls.push(pose)
    }
    active=pose.call
  }
  assert.deepEqual(calls.map(p=>p.take),[0,1,2])
  assert.ok(calls.slice(1).every((p,i)=>p.time-calls[i].time>40))
})

function mix(){
  const sound=new Sound(),decoded=[],starts=[],stops=[]
  sound.bark=puppyVoice(sound)
  const param=()=>({setTargetAtTime(){},setValueAtTime(){},linearRampToValueAtTime(){}})
  const node=()=>({gain:param(),pan:param(),connect(target){this.target=target},disconnect(){}})
  sound.ctx={currentTime:0,createGain:node,createStereoPanner:node,
    createBufferSource:()=>({...node(),start(...args){starts.push({source:this,args})},stop(t){stops.push(t)}})}
  sound.master=node()
  sound.music=node()
  sound.bus=sound.speaker={frequency:param()}
  sound.env={road:node(),gain:param(),drive(){}}
  sound.decode=async name=>{decoded.push(name);return {duration:1.05}}
  const v={wishes:true,cockpit:true,speed:18}
  function tick(t){
    v.wishTime=t
    sound.ctx.currentTime=t
    sound.update(v,{})
  }
  return {sound,v,tick,decoded,starts,stops}
}

test('A muted or disabled drive never fetches a bark, and unmute cannot replay an old cue',async()=>{
  const {sound,v,tick,decoded,starts}=mix()
  tick(0)
  tick(6.25)
  sound.enabled=true
  v.wishes=false
  tick(6.26)
  assert.deepEqual(decoded,[])
  v.wishes=true
  tick(6.27)
  await Promise.resolve()
  tick(6.28)
  assert.equal(starts.length,0)
  tick(7)
  sound.enabled=false
  tick(52.5)
  sound.enabled=true
  tick(52.55)
  assert.equal(starts.length,0)
  assert.deepEqual(decoded,['bark'])
})

test('Barks wait for boarding and a cancelled decode cannot replace a retry',async()=>{
  const {sound,v,tick,starts}=mix(),requests=[]
  sound.enabled=true
  sound.decode=(_,signal)=>{
    const pending=Promise.withResolvers()
    requests.push({signal,...pending})
    return pending.promise
  }
  v.boarding=true
  tick(0)
  assert.equal(requests.length,0)
  v.boarding=false
  tick(.1)
  v.wishes=false
  tick(.2)
  assert.ok(requests[0].signal.aborted)
  v.wishes=true
  tick(.3)
  const fresh={duration:1.05}
  requests[1].resolve(fresh)
  requests[0].resolve({duration:1.05})
  await Promise.resolve()
  tick(6.26)
  assert.equal(starts.length,1)
  assert.equal(starts[0].source.buffer,fresh)
})

test('The Road mix plays a single short bark and fades it on mute, zero volume, pause, replay or mode off',async()=>{
  for(const gate of ['enabled','gain','nature','stopped','screening','wishes']){
    const {sound,v,tick,starts,stops}=mix()
    sound.enabled=true
    tick(0)
    await Promise.resolve()
    tick(6.26)
    tick(6.29)
    assert.equal(starts.length,1)
    const {source,args}=starts[0]
    assert.deepEqual(args,[6.26,0,.35])
    const volume=source.target,pan=volume.target
    assert.equal(pan.target,sound.env.road)
    assert.ok(pan.pan.value>0&&volume.gain.value<.2)
    if(gate==='wishes')v.wishes=false
    else if(gate==='gain'||gate==='nature')sound[gate]=0
    else sound[gate]=gate!=='enabled'
    sound.adjust()
    tick(6.32)
    assert.equal(stops.length,1,gate)
    assert.ok(stops[0]<6.35,gate)
    tick(7)
    tick(52.5)
    assert.equal(starts.length,1,gate)
  }
})

test('Braking and accelerating through the lean threshold cannot double the same woof',async()=>{
  const {sound,v,tick,starts,stops}=mix()
  sound.enabled=true
  tick(0)
  await Promise.resolve()
  for(const [i,speed] of [5.30,5.20,5.21,5.23,5.25].entries()){
    v.speed=speed
    tick(6.25+i/24)
  }
  v.wishes=false
  tick(6.43)
  assert.equal(starts.length,1)
  assert.equal(stops.length,1)
})

test('A missing optional sound retries on the next outing without a flood of requests',async()=>{
  const {sound,tick,starts}=mix()
  sound.enabled=true
  let attempts=0
  sound.decode=async()=>{
    if(++attempts===1)throw new Error('Offline')
    return {duration:1.05}
  }
  tick(0)
  await new Promise(resolve=>setImmediate(resolve))
  for(let t=1;t<22;t+=.05)tick(t)
  assert.equal(attempts,1)
  assert.equal(starts.length,0)
  tick(23)
  await Promise.resolve()
  tick(52.5)
  assert.equal(attempts,2)
  assert.equal(starts.length,1)
  assert.equal(starts[0].args[1],.35)
})
