import fs from 'node:fs'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {dequantize} from '@gltf-transform/functions'
import sharp from 'sharp'
import {MeshoptDecoder} from 'meshoptimizer'
import {createRequire} from 'node:module'
import {fileURLToPath} from 'node:url'
import {dirname,resolve} from 'node:path'

const dir=dirname(fileURLToPath(import.meta.resolve('three/addons/libs/basis/basis_transcoder.js')))
const modulePath=resolve('transcode.cjs')
fs.copyFileSync(resolve(dir,'basis_transcoder.js'),modulePath)
const BASIS=createRequire(import.meta.url)(modulePath)
const basis=await BASIS({wasmBinary:fs.readFileSync(resolve(dir,'basis_transcoder.wasm'))})
basis.initializeBasis()
await MeshoptDecoder.ready
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder})
for (const base of process.argv.slice(2)){
 const doc=await io.read(base+'.glb')
 const root=doc.getRoot()
 for(const anim of root.listAnimations())anim.dispose()
 for(const tex of root.listTextures()){
  const ktx=new basis.KTX2File(tex.getImage())
  if(!ktx.isValid()||!ktx.startTranscoding())throw new Error('Invalid KTX2')
  const w=ktx.getWidth(),h=ktx.getHeight()
  const bytes=new Uint8Array(ktx.getImageTranscodedSizeInBytes(0,0,0,13))
  if(!ktx.transcodeImage(bytes,0,0,0,13,0,-1,-1))throw new Error('Decode error')
  const img=await sharp(bytes,{raw:{width:w,height:h,channels:4}}).removeAlpha().resize(Math.min(w,1024)).png().toBuffer()
  tex.setImage(img).setMimeType('image/png')
  console.log(tex.getName(),w,h,img.length)
  ktx.close();ktx.delete()
 }
 await doc.transform(dequantize())
 for(const ext of root.listExtensionsUsed())if(['EXT_meshopt_compression','KHR_mesh_quantization','KHR_texture_basisu'].includes(ext.extensionName))ext.dispose()
 for(const node of root.listSkins()[0].listJoints()){
  if(node.getName().endsWith('_R'))continue
  console.log(node.getName(),node.getWorldTranslation().map(x=>x.toFixed(4)).join(' '))
 }
 await io.write(base+'-rig.glb',doc)
}
