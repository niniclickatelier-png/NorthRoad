// Check the deformed figures in car coordinates. Both index ranges are
// tested, including the coarser triangles cast into the sun map.
import {Box3,CubeTexture,Group,Matrix4,MeshStandardMaterial,Ray,Texture,Triangle,Vector3} from 'three/webgpu'
import {vec3} from 'three/tsl'
import {sweep} from '../../src/automobile.js'
import {cabinLight} from '../../src/cabin-light.js'
import {dashTop} from '../../src/dash-top.js'
import {upholstery} from '../../src/upholstery.js'
import {passengers} from '../../src/wishes/passengers.js'
import {at,models,scene} from './read.mjs'

const cabin=new Box3(new Vector3(.06,.29,-.4),new Vector3(.99,1.24,.42))
// Index nearby triangles once. Each coordinate spans fewer than
// 128 cells across the car, including the triangles crossing this box.
const cells=new Map(),grid=x=>Math.floor(x/.024)
// The winding pane is a convex cut. Skip wholly lowered triangles,
// then check the actual contact point along the raked vent divider.
const lowered=({x,y,z})=>x>=.5&&z<=.67&&z>=(y-.863)*.11/.346-.095
function visit({min,max},fn){
  const x0=grid(min.x),x1=grid(max.x),y0=grid(min.y),y1=grid(max.y),z0=grid(min.z),z1=grid(max.z)
  for(let z=z0;z<=z1;z++)for(let y=y0;y<=y1;y++)for(let x=x0;x<=x1;x++){
    fn(x+128*(y+128*z))
  }
}
function index(name,p,idx){
  for(let i=0;i<idx.length;i+=3){
    const tri=new Triangle(p[idx[i]],p[idx[i+1]],p[idx[i+2]])
    const box=new Box3().setFromPoints([tri.a,tri.b,tri.c])
    if(!box.intersectsBox(cabin))continue
    if(name==='shell_windows'&&lowered(tri.a)&&lowered(tri.b)&&lowered(tri.c))continue
    const item={name,tri,box}
    visit(box,key=>{
      if(!cells.has(key))cells.set(key,[])
      cells.get(key).push(item)
    })
  }
}

const car=await scene('targa')
for(const node of car.listNodes()){
  const basis=new Matrix4().fromArray(node.getWorldMatrix())
  for(const prim of node.getMesh()?.listPrimitives()??[]){
    const xyz=prim.getAttribute('POSITION')
    const p=Array.from({length:xyz.getCount()},(_,i)=>new Vector3().fromArray(xyz.getElement(i,[])).applyMatrix4(basis))
    index(node.getName(),p,prim.getIndices().getArray())
  }
}
const trim=new Group(),light=cabinLight(trim,new CubeTexture())
const textures={hide:new Texture(),grass:new Texture()},pad=new MeshStandardMaterial()
trim.add(upholstery(trim,textures,light,{pad,bakelite:pad,metal:pad}))
dashTop(trim,textures,pad,light)
sweep(trim,pad,[[.676,.84,-.405],[.655,.839,-.29],[.651,.841,.09],[.654,.838,.31]],.027,25)
trim.updateMatrixWorld(true)
trim.traverse(o=>{
  if(!o.geometry)return
  const {attributes:{position},index:idx}=o.geometry
  const p=Array.from({length:position.count},(_,i)=>new Vector3().fromBufferAttribute(position,i).applyMatrix4(o.matrixWorld))
  index('interior trim',p,idx?.array??p.map((_,i)=>i))
})

const ray=new Ray(),hit=new Vector3(),face=new Triangle(),bounds=new Box3()
function crossing(edge,tri,name){
  for(const [a,b] of [[edge.a,edge.b],[edge.b,edge.c],[edge.c,edge.a]]){
    ray.origin.copy(a)
    ray.direction.subVectors(b,a)
    if(!ray.intersectTriangle(tri.a,tri.b,tri.c,false,hit)||hit.distanceToSquared(a)>ray.direction.lengthSq())continue
    // Match the per-fragment cut at the fixed vent in finish.js.
    if(name==='shell_windows'&&lowered(hit))continue
    return true
  }
}
const state={wishes:true}
const crew=passengers(new Group(),{indirect:()=>vec3(1)},new WeakSet())
if(!await crew.prepare(null,models))throw new Error('Missing passengers')
function check(mesh){
  const {attributes:{position},index:{array:idx},userData}=mesh.geometry
  const p=Array.from({length:position.count},()=>new Vector3())
  let previous
  function compare(key){
    const entries=cells.get(key)
    if(!entries)return
    for(const {name,box,tri} of entries){
      if(!bounds.intersectsBox(box))continue
      if(crossing(face,tri,name)||crossing(tri,face,name)){
        throw new Error((mesh.name||mesh.parent.name)+' touches '+name+' at '+hit.toArray()+
          ', '+state.speed+' m/s, time '+state.wishTime)
      }
    }
  }
  return ()=>{
    if(!userData.joints){
      if(previous?.equals(mesh.matrixWorld))return
      previous=mesh.matrixWorld.clone()
    }
    for(let i=0;i<p.length;i++)at(p[i],mesh,i)
    if(!cabin.containsBox(bounds.setFromPoints(p)))throw new Error('Widen the cabin check for '+(mesh.name||mesh.parent.name))
    for(let i=0;i<idx.length;i+=3){
      face.a=p[idx[i]];face.b=p[idx[i+1]];face.c=p[idx[i+2]]
      bounds.min.copy(face.a).min(face.b).min(face.c)
      bounds.max.copy(face.a).max(face.b).max(face.c)
      visit(bounds,compare)
    }
  }
}
const checks=[]
crew.root.traverse(o=>{if(o.isMesh)checks.push(check(o))})
const full=process.argv.includes('--full')
const speeds=full?[0,2.65,3.5,4.1,4.55,4.95,5.2,5.6,7,11,18.3,26,42]:[0,4.55,26]
const steps=full?160:16
for(let i=0;i<=steps;i++){
  // Vary the trip to sample the different lengths, bark cues and gusts.
  const t=i*13.8/steps
  state.wishTime=t+22*(Math.floor(t*1e6)%256)
  for(const speed of speeds){
    state.speed=speed
    crew.update(state)
    crew.root.updateMatrixWorld(true)
    for(const test of checks)test()
  }
  if(full&&i%20===0)console.log((i+1)*speeds.length,'poses checked')
}
console.log('Cabin clear across',(steps+1)*speeds.length,'poses')
