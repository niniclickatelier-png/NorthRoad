import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import sharp from 'sharp'
import {NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {prune,meshopt,simplify,textureCompress,getBounds} from '@gltf-transform/functions'
import {MeshoptEncoder,MeshoptSimplifier} from 'meshoptimizer'
await Promise.all([MeshoptEncoder.ready,MeshoptSimplifier.ready])
const loader=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder})
const list=[['boulder_01','granite',460,1024],['coast_land_rocks_03','gravel',1800,1024],['rock_09','basalt',630,1024]]
for(const [name,alias,tri,size] of list){
  if(process.argv[2]&&alias!==process.argv[2])continue
  const raw='.cache/raw/'+name
  fs.mkdirSync(raw+'/textures',{recursive:true})
  if(!fs.existsSync(raw+'/source.gltf')){
  const files=JSON.parse(execFileSync('curl',['-fsSL','https://api.polyhaven.com/files/'+name]))
  const asset=files.gltf[size>1024?'2k':'1k'].gltf
  for(const [key,entry] of Object.entries({...asset.include,'source.gltf':asset})){
    if(!fs.existsSync(raw+'/'+key))execFileSync('curl',['-fsSL','--retry','3',entry.url,'-o',raw+'/'+key])
  }
  }
  const doc=await loader.read(raw+'/source.gltf')
  const root=doc.getRoot(),scene=root.listScenes()[0]
  console.log(name,getBounds(scene),root.listMeshes().map(mesh=>[mesh.getName(),mesh.listPrimitives().map(p=>p.getIndices().getCount()/3)]))
  const total=root.listMeshes().map(m=>m.listPrimitives().reduce((s,p)=>s+p.getIndices().getCount(),0)).reduce((a,b)=>a+b,0)/3
  const simplifier=alias==='granite'?{
    ...MeshoptSimplifier,
    simplify:(i,p,stride,count)=>MeshoptSimplifier.simplify(i,p,stride,count,1,['Permissive','Regularize'])
  }:MeshoptSimplifier
  await doc.transform(prune(),simplify({simplifier,ratio:Math.min(1,tri/total),error:.035}),textureCompress({encoder:sharp,targetFormat:'webp',resize:[size,size],quality:89}),meshopt({encoder:MeshoptEncoder,level:'medium',quantizePosition:15,quantizeNormal:10}))
  const count=root.listMeshes().reduce((n,m)=>n+m.listPrimitives().reduce((n,p)=>n+p.getIndices().getCount()/3,0),0)
  console.log(alias,count)
  if(count>tri*2)throw new Error('Mesh reduction failed')
  root.setExtras({source:'https://polyhaven.com/a/'+name,license:'CC0'})
  await loader.write('public/models/'+alias+'.glb',doc)
}
