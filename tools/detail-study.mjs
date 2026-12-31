// Matched crops, anchored to the fixed cameras in angles.mjs. Sources and
// their composites stay outside the game bundle. Example after capture
// and lab runs: node tools/detail-study.mjs previous film live
import path from 'node:path'
import sharp from 'sharp'

const road='nz_south_island/nz_01_mt_cook_road'
const lake='nz_south_island/nz_02_glacial_river_lake'
const ice='nz_south_island/nz_03_tussock_glaciers'
const front='period/elf019'
const rear='period/elf006'

// Left, top and width in a 1920 x 1080 capture, or in the original photo.
// A shared aspect ratio keeps the loupe from stretching any one sample.
const studies=[
  ['Chip seal','road',[460,748,438],road,[62,1060,504]],
  ['Valley floor','tussock',[118,765,527],ice,[94,909,627]],
  ['Hanging ice','tussock',[404,230,274],ice,[796,315,507]],
  ['Scree','road',[1317,378,413],road,[1286,585,526]],
  ['Lateral moraine','shore',[1466,188,326],lake,[507,688,466]],
  ['Riverbed','river',[9,365,489],lake,[141,946,681]],
  ['Alpine scrub','lake',[303,244,532],lake,[1427,729,583]],
  ['Headlamp','front',[784,608,247],front,[1227,572,282]],
  ['Rear lenses','rear',[817,743,324],rear,[434,715,240]]
]
const root='.cache/passes'
const bg='#191c1d'
const width=504,height=298,pad=33,gap=4
const title=text=>Buffer.from(`<svg width="${width}" height="${pad}"><text font-family="Arial" font-size="17" fill="#faf7f1" x="9" y="23">${text}</text></svg>`)
async function detail(file,[x,y,w],reference){
  const source=sharp(file)
  const {width:cols,height:rows}=await source.metadata()
  const scale=reference?1:cols/1920
  const left=Math.round(x*scale),top=Math.round(y*scale)
  const cut={left,top,width:Math.round(w*scale),height:Math.round(w*height*scale/width)}
  if(left+cut.width>cols||top+cut.height>rows)throw Error('Crop outside '+file)
  return source.extract(cut).resize(width,height).png().toBuffer()
}

export async function compareDetails(previous,film,live){
  const dir=path.join(root,live)
  const passes=[[previous,'Previous'],[film,'Film'],[live,'In motion']]
  const panels=[]
  for(const [i,[label,shot,frame,photo,crop]] of studies.entries()){
    const top=i*(pad+height+gap)
    const tiles=[['Photograph','references/'+photo+'.jpg',crop],
      ...passes.map(([folder,name])=>[name,path.join(root,folder,shot+'.png'),frame])]
    for(const [j,[name,file,region]] of tiles.entries()){
      const left=j*(width+gap)
      panels.push({left,top,input:title(name+'   /   '+label)})
      panels.push({left,top:top+pad,input:await detail(file,region,j===0)})
    }
  }
  const create={width:4*(width+gap)-gap,height:studies.length*(pad+height+gap)-gap,channels:3,background:bg}
  return sharp({create}).composite(panels).jpeg({quality:96,chromaSubsampling:'4:4:4'}).toFile(path.join(dir,'details.jpg'))
}
if(import.meta.main){
  if(process.argv.length!==5)throw Error('Supply a previous, film and live pass directory name')
  await compareDetails(...process.argv.slice(2))
}
