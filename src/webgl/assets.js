import * as T from 'three/webgpu'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js'
import {media,mediaSize,compactPath,hasMedia} from '../media.js'
import {peugeot207} from '../peugeot207.js'

// Use the existing content-addressed cache, including the small mobile
// atlases. The unpacked survey works without DecompressionStream.
export async function assets(loading){
  const gltf=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const files=[]
  function add(name,path,decode,virtual=false){files.push({name,path,decode,virtual,bytes:0})}
  add('heights','terrain/massif.bin',async blob=>new Uint16Array(await blob.arrayBuffer()))
  if(hasMedia('models/NorthRoad-Peugeot-207-European.glb')){
    const path=compactPath('models/NorthRoad-Peugeot-207-European.glb')
    add('targa',path,async blob=>{
      const model=(await gltf.parseAsync(await blob.arrayBuffer(),'')).scene
      model.userData.northroadPeugeot=true
      return model
    })
  }else add('targa',null,peugeot207,true)
  for(const name of ['coat','portrait','claret','honey']){
    const path=compactPath('models/'+name+'.glb')
    add(name,path,async blob=>(await gltf.parseAsync(await blob.arrayBuffer(),'')).scene)
  }
  const maps=['asphalt','rock','grass','meadow','clouds','flora','scrub','contact']
  for(const file of ['slopes.jpg','ice.jpg','horizon.webp',...maps.map(name=>name+'.webp')]){
    const name=file.split('.')[0],terrain=!maps.includes(name)
    add(name,compactPath((terrain?'terrain/':'textures/')+file),async blob=>{
      const url=URL.createObjectURL(blob)
      try{
        const map=await new T.TextureLoader().loadAsync(url)
        map.flipY=!terrain
        if(name!=='contact')map.wrapS=map.wrapT=T.RepeatWrapping
        map.anisotropy=name==='asphalt'?4:2
        return map
      }finally{URL.revokeObjectURL(url)}
    })
  }
  const progress={loaded:0,cached:0,decoded:0,count:files.length,lakeBytes:0,
    total:files.reduce((n,file)=>n+(file.virtual?0:mediaSize(file.path)),0)}
  const result={hide:null}
  async function next(){
    for(let f; (f=files.shift());){
      result[f.name]=f.virtual?f.decode():await media(f.path,f.decode,(bytes,cached)=>{
        progress.loaded+=bytes-f.bytes
        progress.cached+=(cached?bytes:0)-(f.cached||0)
        f.bytes=bytes
        f.cached=cached?bytes:0
        loading.download(progress)
      },loading.signal)
      progress.decoded++
      loading.download(progress)
    }
  }
  await Promise.all([next(),next(),next()])
  return result
}
