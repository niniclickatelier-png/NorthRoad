// Load the shipped geometry in Node for fit and camera tests. Leave
// image decoding to GLTFLoader in the browser checks.
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {MeshoptDecoder} from 'meshoptimizer'
import {BufferGeometry,BufferAttribute,Mesh} from 'three/webgpu'
import {passenger} from '../../src/wishes/outfit.js'

const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
export async function scene(source){
  await MeshoptDecoder.ready
  const doc=typeof source==='string'?await io.read('public/models/'+source+'.glb'):await io.readBinary(source)
  return doc.getRoot()
}
async function readModel(name){
  const node=(await scene(name)).listNodes().find(o=>o.getName()===name)
  const prim=node.getMesh().listPrimitives()[0]
  const geometry=new BufferGeometry()
  for(const [name,key] of Object.entries({position:'POSITION',normal:'NORMAL',uv:'TEXCOORD_0',_bone:'_BONE',_weight:'_WEIGHT'})){
    const a=prim.getAttribute(key)
    geometry.setAttribute(name,new BufferAttribute(a.getArray(),a.getElementSize(),a.getNormalized()))
  }
  geometry.setIndex(new BufferAttribute(prim.getIndices().getArray(),1))
  const o=new Mesh(geometry)
  o.name=name
  Object.assign(o.userData,node.getExtras())
  return o
}
export async function models(){
  const [sofia,labradoodle]=await Promise.all(['sofia','labradoodle'].map(readModel))
  return {sofia,labradoodle,...passenger()}
}

// CPU counterpart of the skin and shadow shaders. Return the position
// actually rendered after the joints, outfit and car have all moved.
export function at(v,mesh,i){
  const {attributes:a,userData:{joints}}=mesh.geometry
  v.fromBufferAttribute(a.position,i)
  if(joints){
    const x=v.x,y=v.y,z=v.z
    v.set(0,0,0)
    for(let j=0;j<4;j++){
      const w=a._weight.array[4*i+j]/255
      if(!w)continue
      const m=joints[a._bone.array[4*i+j]].elements
      v.x+=w*(m[0]*x+m[4]*y+m[8]*z+m[12])
      v.y+=w*(m[1]*x+m[5]*y+m[9]*z+m[13])
      v.z+=w*(m[2]*x+m[6]*y+m[10]*z+m[14])
    }
  }
  return v.applyMatrix4(mesh.matrixWorld)
}
