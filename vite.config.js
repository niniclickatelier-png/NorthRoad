import {defineConfig} from 'vite'
import {createHash} from 'node:crypto'
import {readdirSync,readFileSync,statSync} from 'node:fs'
import sharp from 'sharp'
import {gzipSync} from 'node:zlib'
import {packPosts} from './src/elevation.js'
import {compactModel,webGLCar} from './tools/compact-model.mjs'
import {surveyMaps} from './src/route-assets.js'
import {mediaPath} from './src/media.js'

// Isolate the local, entirely self-hosted game for the dedicated high-
// resolution simulation clock. Static hosts can also use timer mode.
const headers={
  'Cross-Origin-Opener-Policy':'same-origin',
  'Cross-Origin-Embedder-Policy':'require-corp'
}
// Use physical filenames for immutable media, including mobile variants.
// An old URL can never return new bytes, even if a cache drops the query.
function fingerprint(data){
  return {bytes:data.length,version:createHash('sha256').update(data).digest('hex').slice(0,16)}
}
// Reduce before download and decode. A full-size survey plus its resized
// copy would otherwise coexist in Safari's image cache. Halving both axes
// preserves the atlas layout and keeps compression blocks aligned.
async function compactImage(path,bytes,limit=path.startsWith('terrain/')?768:512){
  const image=sharp(bytes)
  const {width,height,channels}=await image.metadata()
  let divisor=1
  while(Math.max(width,height)/divisor>limit)divisor*=2
  if(divisor===1)return
  image.resize(width/divisor,height/divisor)
  // Preserve independent channels (normal maps and masks) at full
  // chroma resolution. Alpha-tested foliage needs its exact edges.
  if(channels===3&&path.startsWith('textures/')){
    return [path.replace(/\.webp$/,'.jpg'),await image.jpeg({quality:96,chromaSubsampling:'4:4:4'}).toBuffer()]
  }
  if(path.endsWith('.jpg'))return [path,await image.jpeg({quality:94,chromaSubsampling:'4:4:4'}).toBuffer()]
  return [path,await image.webp({lossless:true,effort:2}).toBuffer()]
}
export default defineConfig(async({command,isPreview})=>{
  const basePath=process.env.GITHUB_PAGES==='true'?'/NorthRoad/':'/'
  const basePath=process.env.GITHUB_PAGES==='true'?'/NorthRoad/':'/'
  if(isPreview)return {
    plugins:[{
      // The static preview middleware normally omits headers on a 304.
      // WebKit checks worker isolation even when reusing its cached body.
      name:'preview-worker-isolation',
      configurePreviewServer(server){
        server.middlewares.use((req,res,next)=>{
          for(const [key,value] of Object.entries(headers))res.setHeader(key,value)
          next()
        })
      }
    }]
  }
  const media={},variants=new Map()
  for(const folder of ['terrain','models','textures','sound']){
    for(const name of readdirSync('public/'+folder)){
      if(name.startsWith('.'))continue
      const path=folder+'/'+name,data=readFileSync('public/'+path)
      media[path]=fingerprint(data)
      if(path==='terrain/massif.bin'||path==='terrain/needles.bin'){
        const posts=new Uint16Array(data.buffer,data.byteOffset,data.byteLength/2)
        const packed=gzipSync(packPosts(posts,name==='massif.bin'?1:3))
        const variant='terrain/packed/'+name
        variants.set(variant,packed)
        media[variant]=fingerprint(packed)
        continue
      }
      if(path==='models/targa.glb'){
        const variant='models/webgl/targa.glb'
        const car=await webGLCar(data)
        variants.set(variant,car)
        media[variant]=fingerprint(car)
        continue
      }
      const model=folder==='models'&&name.endsWith('.glb')
      if(!model&&!/\.(jpg|webp)$/.test(path))continue
      // Desktop streams the full survey over a medium-detail first
      // exposure. Keep the smaller, permanent phone atlas independent.
      if(folder==='terrain'&&surveyMaps.has(name.split('.')[0])){
        const initial=await compactImage(path,data,1536)
        if(initial){
          const [first,source]=initial
          const preview=first.replace('/','/preview/')
          variants.set(preview,source)
          media[preview]=fingerprint(source)
          media[path].preview=preview
        }
      }
      const small=model?[path,await compactModel(data)]:await compactImage(path,data)
      if(!small)continue
      const [file,bytes]=small
      const variant=file.replace('/','/mobile/')
      variants.set(variant,bytes)
      media[variant]=fingerprint(bytes)
      media[path].compact=variant
    }
  }
  const cover=readFileSync('public/cover.webp')
  const artworkPath=mediaPath('cover.webp',fingerprint(cover).version)
  const artwork=readdirSync('src/intro').filter(file=>/\.(jpg|bin)$/.test(file))
    .reduce((n,file)=>n+statSync('src/intro/'+file).size,0)
  return {
    base:basePath,
    server:{headers},
    preview:{headers},
    define:{__LONGWAY_MEDIA__:JSON.stringify(media),__LONGWAY_TITLE_BYTES__:artwork},
    plugins:[{
      name:'versioned-media',
      buildStart(){
        if(command!=='build')return
        for(const [path,{version}] of Object.entries(media)){
          const source=variants.get(path)??readFileSync('public/'+path)
          this.emitFile({type:'asset',fileName:mediaPath(path,version),source})
        }
        this.emitFile({type:'asset',fileName:artworkPath,source:cover})
        for(const fileName of ['mark.svg','CREDITS.txt','THIRD-PARTY.txt']){
          this.emitFile({type:'asset',fileName,source:readFileSync('public/'+fileName)})
        }
      },
      configureServer(server){
        server.middlewares.use((req,res,next)=>{
          const path=req.url.slice(1).split('?')[0]
          if(!variants.has(path))return next()
          res.setHeader('Content-Type',path.endsWith('.bin')?'application/octet-stream':path.endsWith('.glb')?'model/gltf-binary':path.endsWith('.jpg')?'image/jpeg':'image/webp')
          res.setHeader('Cache-Control','no-cache')
          res.end(variants.get(path))
        })
      },
      transformIndexHtml(html){
        return command==='build'?html.replaceAll('/cover.webp',basePath+artworkPath):html
      }
    }],
    build:{
      // Safari 15 introduced WebGL 2, years before WebGPU.
      target:['safari15','ios15','chrome96','firefox97'],
      copyPublicDir:false,
      chunkSizeWarningLimit:1150,
      // Optional chunks share the media cache with the running entry
      // module. WebKit can fetch that entry again for a late preload.
      modulePreload:{
        resolveDependencies(_file,deps,{hostType}){
          return hostType==='js'?deps.filter(file=>!/^assets\/index-.*\.js$/.test(file)):deps
        }
      },
      rolldownOptions:{output:{
        codeSplitting:{groups:[{name:'three',test:/[\\/]node_modules[\\/]three[\\/]/}]}
      }}
    }
  }
})
