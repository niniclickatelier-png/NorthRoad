import { NodeIO,Document } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { meshopt } from '@gltf-transform/functions'
import { MeshoptEncoder } from 'meshoptimizer'
import fs from 'node:fs'
const doc=new Document(),scene=doc.createScene(),buf=doc.createBuffer()
const root='.cache/coach/', data=fs.readFileSync(root+'vertices.bin')
const groups=new Map()
let offset=0
function read(type,count,arr,normalized=false){
  const a=new arr(data.buffer,data.byteOffset+offset,count)
  offset+=a.byteLength
  return doc.createAccessor().setBuffer(buf).setType(type).setArray(a).setNormalized(normalized)
}
for(const {mat,group,vertices:v,indices:i} of JSON.parse(fs.readFileSync(root+'meshes.json'))){
  if(!groups.has(group)){
    const g=doc.createNode(group)
    groups.set(group,g)
    scene.addChild(g)
  }
  const prim=doc.createPrimitive()
    .setAttribute('POSITION',read('VEC3',v*3,Float32Array))
    .setAttribute('NORMAL',read('VEC3',v*3,Float32Array))
    .setAttribute('TEXCOORD_0',read('VEC2',v*2,Float32Array))
    .setAttribute('COLOR_0',read('VEC4',v*4,Uint8Array,true))
    .setIndices(read('SCALAR',i,Uint32Array))
    .setMaterial(doc.createMaterial(mat))
  groups.get(group).addChild(doc.createNode(group+'_'+mat).setMesh(doc.createMesh().addPrimitive(prim)))
}
await MeshoptEncoder.ready
await doc.transform(meshopt({encoder:MeshoptEncoder,level:'medium',quantizePosition:16,quantizeNormal:14,quantizeTexcoord:16}))
const out='public/models/targa.glb'
await new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder}).write(out,doc)
console.log(out,Math.round(fs.statSync(out).size/1024)+' KiB')
