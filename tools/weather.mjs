import sharp from 'sharp'
import fs from 'node:fs'
import {execFileSync} from 'node:child_process'
import {HDRLoader} from 'three/addons/loaders/HDRLoader.js'
import {FloatType} from 'three'
for(const dir of ['.cache/raw','.cache/shots'])fs.mkdirSync(dir,{recursive:true})
const path='.cache/raw/cirrus.hdr'
if(!fs.existsSync(path))execFileSync('curl',['-fsSL','https://dl.polyhaven.org/file/ph-assets/HDRIs/hdr/4k/kloofendal_38d_partly_cloudy_puresky_4k.hdr','-o',path])
const file=fs.readFileSync(path)
const hdr=new HDRLoader().setDataType(FloatType).parse(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength))
const {width,height,data}=hdr
const out=Buffer.alloc(width*height*.5*3)
for(let j=0;j<height/2;j++){
 const values=[]
 for(let i=0;i<width;i++)values.push(data[4*(j*width+i)])
 values.sort((a,b)=>a-b)
 const dark=values[Math.round(width*.065)],bright=values[Math.round(width*.92)]
 for(let i=0;i<width;i++){
  const a=j*width+i
  const r=data[a*4],g=data[a*4+1],b=data[a*4+2]
  const chroma=(r+.005)/(b+.005)
  const density=Math.max(0,Math.min(1,(chroma-.38)*1.7))
  const energy=Math.max(0,Math.min(1,(r-dark)/(bright-dark+.01)))
  out[a*3]=Math.round(255*density)
  out[a*3+1]=Math.round(255*Math.sqrt(energy))
  out[a*3+2]=Math.round(255*Math.min(1,Math.log2(1.0+g)*.69))
 }
}
await sharp(out,{raw:{width,height:height/2,channels:3}}).webp({quality:95}).toFile('public/textures/cirrus.webp')
await sharp('public/textures/cirrus.webp').resize(1152).jpeg().toFile('.cache/shots/cirrus.jpg')
