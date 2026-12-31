import {NodeIO} from '@gltf-transform/core'
import {EXTMeshoptCompression,EXTTextureWebP,KHRMeshQuantization} from '@gltf-transform/extensions'
import {simplify} from '@gltf-transform/functions'
import {MeshoptDecoder,MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer'
import sharp from 'sharp'
import {Vector3} from 'three'

// Shrink the embedded maps before transfer. Leave the meshes, material
// assignments, skin weights and texture formats intact.
const io=new NodeIO().registerExtensions([EXTMeshoptCompression,EXTTextureWebP,KHRMeshQuantization])
  .registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder})

export async function compactModel(bytes){
  await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready])
  const doc=await io.readBinary(bytes)
  for(const map of doc.getRoot().listTextures()){
    const [w,h]=map.getSize()
    const image=sharp(map.getImage()).resize(Math.max(1,w>>1),Math.max(1,h>>1))
    if(map.getMimeType()==='image/jpeg')image.jpeg({quality:94,chromaSubsampling:'4:4:4'})
    else if(map.getMimeType()==='image/webp')image.webp({quality:93,smartSubsample:true})
    map.setImage(await image.toBuffer())
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
  return io.writeBinary(doc)
}

// Keep the pivots, named trim, panel boundaries and material slots. Only
// the WebGL drive uses this shell. The original stays intact for WebGPU.
export async function webGLCar(bytes){
  await Promise.all([MeshoptDecoder.ready,MeshoptEncoder.ready,MeshoptSimplifier.ready])
  const doc=await io.readBinary(bytes)
  await doc.transform(simplify({simplifier:MeshoptSimplifier,ratio:.18,error:.002,lockBorder:true}))
  // Edge collapses on rolled trim can leave a zero-area or inverted
  // triangle. Check the final quantized positions against the normals.
  const a=new Vector3(),u=new Vector3(),v=new Vector3(),n=new Vector3(),tmp=new Vector3()
  for(const mesh of doc.getRoot().listMeshes())for(const part of mesh.listPrimitives()){
    const pos=part.getAttribute('POSITION').getArray()
    const norm=part.getAttribute('NORMAL').getArray()
    const ix=part.getIndices().getArray()
    let dst=0
    for(let j=0;j<ix.length;j+=3){
      const x=ix[j],y=ix[j+1],z=ix[j+2]
      a.fromArray(pos,3*x)
      u.fromArray(pos,3*y).sub(a)
      v.fromArray(pos,3*z).sub(a)
      n.fromArray(norm,3*x).add(tmp.fromArray(norm,3*y)).add(tmp.fromArray(norm,3*z))
      const facing=u.cross(v).dot(n)
      if(!facing)continue
      ix[dst++]=x
      ix[dst++]=facing>0?y:z
      ix[dst++]=facing>0?z:y
    }
    if(dst!==ix.length)part.getIndices().setArray(ix.slice(0,dst))
  }
  doc.createExtension(EXTMeshoptCompression).setRequired(true)
  return io.writeBinary(doc)
}
