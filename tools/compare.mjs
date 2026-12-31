// Private working contact sheets. Reference photos are never bundled in the game.
import sharp from 'sharp'
import fs from 'node:fs'
import { angles } from './angles.mjs'
const [a,b]=process.argv.slice(2)
const w=+(process.env.W||560), h=Math.round(w*9/16)
const refs={front:'elf00',rear:'elf012',side:'elf014',lake:'elf006',snow:'bhc13',cliffs:'bhc12'}
const scenery={lake:'nz1',valley:'nz0',ascent:'nz8',snow:'itur4',cliffs:'nz9'}
const dir='.cache/passes/'
const label=t=>Buffer.from(`<svg width="${w}" height="35"><text font-family="Arial" font-size="18" x="12" y="25" fill="white">${t}</text></svg>`)
const rows=[]
for(let {name} of angles) {
 const base=[dir+a+'/'+name+'.png',dir+b+'/'+name+'.png',refs[name]?'references/period/'+refs[name]+'.jpg':'.cache/reference/drive.jpg']
 const fourth='references/landscapes/'+scenery[name]+'.jpg'
 if(scenery[name]&&fs.existsSync(fourth))base.push(fourth)
 const tiles=[]
 for(let [i,p] of base.entries()){
   if(!fs.existsSync(p))continue
   const input=await sharp(p).resize(w,h,{fit:i>=2?'contain':'cover',background:'#1a1c1d'}).png().toBuffer()
   const left=i*w
   tiles.push({input,label:name,top:35,left},{input:label([name+'  /  '+a,name+'  /  '+b,refs[name]?'1969 Targa reference':'Drive reference','Landscape study'][i]),top:0,left})
 }
 const row=await sharp({create:{width:w*4,height:h+35,channels:3,background:'#1a1c1d'}}).composite(tiles).jpeg({quality:90}).toBuffer()
 rows.push({input:row,top:rows.length*(h+35),left:0})
 fs.writeFileSync(dir+b+'/check-'+name+'.jpg',row)
}
await sharp({create:{width:w*4,height:(h+35)*rows.length,channels:3,background:'#1a1c1d'}}).composite(rows).jpeg({quality:94}).toFile(dir+b+'/review.jpg')
