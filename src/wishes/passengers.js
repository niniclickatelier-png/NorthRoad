import {allocationFailure} from '../gpu-allocation.js'
import {BufferAttribute,BufferGeometry,Vector3} from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {compactPath,media} from '../media.js'
import {compactGraphics} from '../picture.js'
import {coachLight} from '../coach-light.js'
import {releaseBitmap} from '../assets.js'
import {group,mesh} from '../encounters/shape.js'
import {fabrics} from './materials.js'
import {passenger} from './outfit.js'
import {dress} from './skin.js'
import {rig} from './rig.js'
export {puppyVoice} from './bark.js'

// Some WebKit versions run even asynchronous WebP decode on the UI
// thread. Keep GLTFLoader's sampler, cache and URL handling. For a
// browser without transferable bitmaps, fall back to its normal loader.
function portraits(loader){
  let worker
  const pending=new Map()
  function close(){
    worker?.terminate()
    worker=null
    for(const finish of pending.values())finish()
    pending.clear()
  }
  try{worker=new Worker(new URL('./portrait.worker.js',import.meta.url),{type:'module'})}
  catch{return close}
  worker.onerror=worker.onmessageerror=close
  worker.onmessage=({data:{url,bitmap}})=>{
    const finish=pending.get(url)
    if(!finish)return bitmap?.close()
    pending.delete(url)
    finish(bitmap)
  }
  loader.register(parser=>{
    const native=parser.textureLoader
    if(native.isImageBitmapLoader)parser.textureLoader={
      isImageBitmapLoader:true,
      load(url,ready,...rest){
        if(!worker)return native.load(url,ready,...rest)
        pending.set(url,bitmap=>bitmap?ready(bitmap):native.load(url,ready,...rest))
        worker.postMessage(url)
      }
    }
    return {name:'EndlessRoadPortraits'}
  })
  return close
}

async function models(signal){
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const close=portraits(loader)
  const images=new Set()
  let abandoned=false
  function load(name){
    const path='models/'+name+'.glb'
    return media(compactGraphics?compactPath(path):path,blob=>decode(name,blob),undefined,signal)
  }
  async function decode(name,blob){
    signal?.throwIfAborted()
    const {scene}=await loader.parseAsync(await blob.arrayBuffer(),'')
    // GLTFLoader can finish even when an embedded image failed to
    // decode. Reject here so media() can replace a damaged cache entry.
    const model=scene.getObjectByName(name),g=model?.geometry
    const count=model?.userData.coarse
    for(const map of [model?.material?.map,model?.material?.normalMap]){
      if(!map?.image?.close)continue
      if(abandoned)map.image.close()
      else images.add(map.image)
      map.onUpdate=releaseBitmap
    }
    signal?.throwIfAborted()
    const packed=a=>a?.array instanceof Uint8Array&&a.itemSize===4&&a.normalized&&
      !a.isInterleavedBufferAttribute&&a.array.byteOffset%4===0&&a.count===g.attributes.position.count
    if(!model?.isMesh||!model.material.map?.isTexture||!model.material.normalMap?.isTexture||
      !packed(g.attributes._bone)||!packed(g.attributes._weight)||!(count>0&&count<g.index.count)){
      throw new Error('Incomplete passenger model '+name)
    }
    return model
  }
  try{
    const [sofia,labradoodle]=await Promise.all([load('sofia'),load('labradoodle')])
    signal?.throwIfAborted()
    return {sofia,labradoodle,...passenger()}
  }catch(error){
    // A sibling GLB may still be decoding when its partner fails.
    abandoned=true
    for(const image of images)image.close()
    throw error
  }finally{close()}
}

function surface({p,c,n,idx,count}){
  const g=new BufferGeometry()
  g.setAttribute('position',new BufferAttribute(p,3))
  g.setAttribute('normal',new BufferAttribute(n,3))
  g.setAttribute('color',new BufferAttribute(c,3))
  g.setIndex(new BufferAttribute(idx,1))
  g.userData.fullCount=count
  g.setDrawRange(count,idx.length-count)
  return g
}

const eye=new Vector3(),centre=new Vector3()
function detail(renderer,scene,camera,geometry){
  // The rigs are posed in car space. Their origin is on the floor,
  // well away from the face in a portrait window close-up.
  if(geometry.boundingSphere)centre.copy(geometry.boundingSphere.center).applyMatrix4(this.matrixWorld)
  else centre.setFromMatrixPosition(this.matrixWorld)
  const d2=centre.distanceToSquared(eye.setFromMatrixPosition(camera.matrixWorld))
  const near=d2<Math.max(5,1.55*camera.projectionMatrix.elements[5]**2)
  const n=geometry.userData.fullCount
  if(near)geometry.setDrawRange(n,geometry.index.count-n)
  else geometry.setDrawRange(0,n)
}

// Build once, off the scene. Register the joints with both velocity and
// shadow passes before compiling the driving lens and the mirrors.
export function passengers(body,light,coachwork,signal){
  const root=group()
  root.name="Denis's Daughter's Wishes"
  root.visible=false
  let pending
  function failed(error){
    // The optional transfer or either shader variant may have failed.
    // Release the detached assembly and let a later tap try again.
    pending=null
    root.visible=false
    const resources=new Set()
    root.traverse(o=>{
      if(!o.isMesh)return
      for(const r of [o.geometry,o.material,o.material.map,o.material.normalMap])if(r)resources.add(r)
    })
    root.clear()
    for(const r of resources){
      r.image?.close?.()
      r.dispose()
    }
    if(signal?.aborted)return false
    if(error.name==='AbortError'||allocationFailure(error))throw error
    console.warn('Could not load the passengers',error)
    return false
  }
  async function board(build,compile){
    const parts=await build(signal)
    signal?.throwIfAborted()
    const materials=fabrics(light)
    const shapes=new Map()
    const skins={sofia:dress(parts.sofia,light,2),labradoodle:dress(parts.labradoodle,light,13)}
    function fit(parent,name,finish,x,y,z){
      const skin=skins[name]
      if(!shapes.has(name))shapes.set(name,skin?.geometry??surface(parts[name]))
      const o=mesh(parent,shapes.get(name),skin?.material??materials[finish],x,y,z)
      o.onBeforeRender=detail
      coachwork.add(o)
      return o
    }
    const actors=rig(root,fit,skins)
    if(compactGraphics)coachLight(root,light)
    if(compile){
      root.visible=true
      await compile(root,signal)
      root.visible=false
      signal?.throwIfAborted()
    }
    body.add(root)
    Object.assign(crew,actors)
    return true
  }
  const crew={
    root,
    prepare(compile,build=models){return pending??=board(build,compile).catch(failed)},
    get ready(){return !!this.pose},
    update(v){
      if(!this.ready)return
      const joining=!root.visible
      root.visible=v.wishes===true
      if(!root.visible)return
      this.pose(v)
      // Never blur in from the bind pose or the previous outing.
      if(joining)this.savePose()
    }
  }
  return crew
}
