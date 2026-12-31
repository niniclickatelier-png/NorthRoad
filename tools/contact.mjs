import sharp from 'sharp'
import fs from 'node:fs'
const keys=process.argv.slice(2)
const width=+(process.env.CELL||400),cols=+(process.env.COLS||3),height=Math.round(width*9/16)
const layers=[]
for(let i=0;i<keys.length;i++){
 const name=keys[i]
 const path=(process.env.ROOT||'.cache/shots/')+name+'.png'
 if(!fs.existsSync(path))continue
 const input=await sharp(path).resize(width,height).jpeg({quality:93}).toBuffer()
 const top=Math.floor(i/cols)*height,left=i%cols*width
 layers.push({input,top,left},{top,left,input:Buffer.from('<svg width="100" height="22"><rect width="100" height="22" fill="#14191e" opacity=".76"/><text x="5" y="16" fill="white" font-family="Arial" font-size="15">'+name+'</text></svg>')})
}
await sharp({create:{width:width*cols,height:Math.ceil(keys.length/cols)*height,channels:3,background:'#232323'}}).composite(layers).jpeg({quality:93}).toFile('.cache/shots/contact.jpg')
