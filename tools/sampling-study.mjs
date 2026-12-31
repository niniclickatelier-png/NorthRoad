// Compare film against two controlled live exposures. Label the actual
// primary size from the render trace and show 1:1 crops in output pixels.
import {copyFile,mkdir,readFile} from 'node:fs/promises'
import path from 'node:path'
import sharp from 'sharp'

const regions=[
  ['opening','Opening shot',451,560],
  ['valley','Distant ice',736,5],
  ['ascent','Tussock',14,525],
  ['front','Glass',561,257],
  ['rear','Chrome',196,620],
  ['cockpit','Instruments',630,733],
  ['lake','Shore',1276,344],
  ['cliffs','Rock cut',208,79],
  ['snow','Snowline',586,83],
  ['forest','Canopy',1125,170],
  ['ocean','Near shore',6,388],
  ['dusk','Late light',564,489]
]
export const samplingShots=regions.map(r=>r[0])
const width=576,height=324,gap=6,pad=36,bg='#151719'
const header=label=>Buffer.from(`<svg width="${width}" height="${pad}"><text font-family="Arial" font-size="16" fill="#f2efeb" x="11" y="24">${label}</text></svg>`)
const root='.cache/passes'
const folder=name=>path.join(root,name)
const traces=async dir=>new Map(JSON.parse(await readFile(path.join(folder(dir),'times.json'),'utf8'))
  .map(({name,steps})=>[name,steps.at(-1)]))

export async function samplingStudy(film,live,reduced,gallery=false){
  const names=[film,live,reduced]
  const logs=[null,await traces(live),await traces(reduced)]
  const pieces=[],frames=[]
  for(const [row,[shot,label,left,top]] of regions.entries()){
    const y=row*(height+pad+gap)
    for(const [col,name] of names.entries()){
      const x=col*(width+gap)
      const im=sharp(path.join(folder(name),shot+'.png'))
      const info=await im.metadata()
      if(info.width!==1920||info.height!==1080)throw Error('Expected 1080p image for '+name+'/'+shot)
      let title='Film'
      if(col){
        const frame=logs[col].get(shot)
        if(!frame||frame.width!==info.width||frame.height!==info.height)throw Error('Missing trace for '+name+'/'+shot)
        if(col===1&&(frame.w!==info.width||frame.h!==info.height)||
          col===2&&(frame.w>=info.width||frame.h>=info.height))throw Error('Unexpected primary size for '+name+'/'+shot)
        if(col===2&&Math.abs(frame.s-logs[1].get(shot).s)>.0001)throw Error('Unmatched stations for '+shot)
        title='Live at '+frame.w+' × '+frame.h
      }
      if(gallery){
        const thumbnail=await im.clone().resize(width,height).png().toBuffer()
        frames.push({left:x,top:y,input:header(shot+'.jpg   /   '+title)},{left:x,top:y+pad,input:thumbnail})
      }
      const crop=await im.extract({left,top,width,height}).png().toBuffer()
      pieces.push({left:x,top:y,input:header(label+'   /   '+title)},{left:x,top:y+pad,input:crop})
    }
  }
  const create={width:3*(width+gap)-gap,height:regions.length*(pad+height+gap)-gap,channels:3,background:bg}
  const output=path.join(folder(reduced),'sampling.jpg')
  await sharp({create}).composite(pieces).jpeg({quality:96,chromaSubsampling:'4:4:4'}).toFile(output)
  if(gallery){
    await mkdir('film',{recursive:true})
    await sharp({create}).composite(frames).jpeg({quality:94,chromaSubsampling:'4:4:4'}).toFile('film/frames.jpg')
    await copyFile(output,'film/sampling.jpg')
  }
}
if(import.meta.main){
  const gallery=process.argv.includes('--gallery')
  const folders=process.argv.slice(2).filter(x=>x!=='--gallery')
  if(folders.length!==3)throw Error('Supply film, native live and reduced live folders')
  await samplingStudy(...folders,gallery)
}
