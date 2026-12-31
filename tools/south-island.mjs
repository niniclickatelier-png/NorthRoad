// Pair each photographic target with the corresponding 3D camera. Preserve
// the full frame and EXIF orientation, including each source's aspect ratio.
import fs from 'node:fs/promises'
import sharp from 'sharp'
import {angles,trip} from './angles.mjs'

export const southIsland=[
  ...['road','terrace','shore','river','tussock'].map(id=>trip.find(({name})=>name===id)),
  ...angles.slice(0,3)
]

const refs=['nz_01_mt_cook_road','nz_02_glacial_river_lake','nz_03_tussock_glaciers']
const title=['Mount Cook Road','Hooker Valley','Tussock and glaciers']
const shots={road:0,terrace:1,shore:1,river:1,tussock:2,valley:0,ascent:2,lake:1}
const bg='#141815'
export async function compareNZ(sets,w=720,out='.cache/passes/'+sets.at(-1)[0],keys=Object.keys(shots)){
 const h=Math.round(w*9/16),g=5,pad=39
 const frames=[],width=Math.round(.75*w)+sets.length*(w+g)
 await fs.mkdir(out,{recursive:true})
 for (const name of keys){
   const n=shots[name]
   const row=[]
   let x=0
   for(const [j,[src,caption]] of [
     ['references/nz_south_island/'+refs[n]+'.jpg',title[n]+'   /   Denis'],
     ...sets.map(([dir,label])=>['.cache/passes/'+dir+'/'+name+'.png',label+'   /   '+name])
   ].entries()){
     const cw=j?w:Math.round(.75*w)
     const input=await sharp(src).rotate().resize(cw,h,{fit:'contain',background:bg}).png().toBuffer()
     const text=Buffer.from(`<svg width="${cw}" height="${pad}"><text x="8" y="26" font-family="Arial" font-size="18" fill="#eeeae1">${caption}</text></svg>`)
     row.push({input:text,top:0,left:x},{input,top:pad,left:x})
     x+=cw+g
   }
   const input=await sharp({create:{width,height:h+pad,channels:3,background:bg}}).composite(row).jpeg({quality:97,chromaSubsampling:'4:4:4'}).toBuffer()
   frames.push({input,top:frames.length*(h+pad+g),left:0})
   await fs.writeFile(out+'/nz-'+name+'.jpg',input)
 }
 await sharp({create:{width,height:(h+pad+g)*keys.length,channels:3,background:bg}}).composite(frames).jpeg({quality:95,chromaSubsampling:'4:4:4'}).toFile(out+'/new-zealand.jpg')
}
if(import.meta.main)await compareNZ(process.argv.slice(2).map(d=>[d,d.replace('nz','Film ').replace('rt','Play ')]))
